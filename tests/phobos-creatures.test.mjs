import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SIGNATURES } from '../src/core/encounter-cast.js';
import { LAIRS, PACK_CREATURES, MODEL_STATS, armIds, lairFor, withVariants } from '../src/core/tripo-monsters.js';
import { TripoWorld, prepareRig } from '../src/sim/tripo.js';
import { LOCAL_TRICKS, MOVES, tryTrick } from '../src/sim/moves.js';
import { Perils } from '../src/sim/perils.js';

const file = id => readFileSync(new URL('../assets/monsters/tripo/' + id, import.meta.url));
const roster = withVariants(JSON.parse(file('roster.json')));
const land = { roster, ids: Object.keys(roster), palNames: Object.keys(JSON.parse(file('palettes.json'))), arms: armIds(roster) };
const packs = LAIRS.filter(p => p.locals);
test('new enemies have a home and take ordinary slots without displacing the leader', () => {
  const ids = [...new Set([...packs.flatMap(p => p.locals), ...Object.values(PACK_CREATURES)])];
  assert.equal(ids.length, 36);
  assert.deepEqual([...ids, ...SIGNATURES.map(([id]) => id)].sort(), Object.keys(LOCAL_TRICKS).sort());
  const old = Object.fromEntries(Object.entries(roster).filter(([id]) => !ids.includes(id)));
  for (const p of packs) {
    assert.ok(p.locals.length <= p.n);
    const before = lairFor(p, old), after = lairFor(p, roster);
    assert.deepEqual(before.locals, []);
    assert.deepEqual(before.boss, after.boss);
    assert.equal(before.n, p.n);
    assert.equal(after.n, p.n);
    assert.deepEqual(after.locals, p.locals);
  }
});

for (const pack of packs) for (const id of pack.locals) test(id + ' can act in ' + pack.key, () => {
  const meta = roster[id], bytes = file(id + '.glb');
  assert.equal(meta.bytes, bytes.byteLength);
  assert.ok(meta.bytes < 3000000);
  const rig = prepareRig(id, meta, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const opts = TripoWorld.prototype.optsFor.call(land, id, pack, pack.x, pack.z, false);
  assert.equal(opts.name, MODEL_STATS[id].name);
  assert.ok(opts.hp > 0 && opts.damage > 0 && opts.modelIndex >= 0);
  assert.equal(opts.tricks, LOCAL_TRICKS[id]);
  const move = opts.tricks[0];
  for (const clip of ['walk', 'run', 'idle', 'death', move.clip]) assert.ok(rig.clips[clip], clip);
  const player = { x: 0, y: 0, z: (move.near + move.far) / 2 };
  const sim = { player, world: { sees: () => true, height: () => 0 }, event() {} };
  const P = sim.perils = new Perils(sim);
  const enemy = { opts, meta, x: 0, y: 0, z: 0, yaw: 0, rig, perform(a) { a.fn(); return true; } };
  assert.ok(tryTrick(enemy, sim, player));
  assert.ok(enemy.trickCd > 0);
  assert.ok(P.marks.length + P.arcs.length + P.shots.length + P.jobs.length > 0);
});

test('the Stitcher leaves a seam for a second and kiln vents follow a fixed bearing', () => {
  const m = { x: 0, z: 0 }, t = { x: 0, z: 8 }, marks = [], P = { mark: a => marks.push(a) };
  MOVES.suture(P, m, t, 10);
  assert.ok(marks.slice(0, 2).every(a => Math.abs(a.x) > a.w + .5));
  assert.equal(marks[2].x, 0);
  assert.equal(marks[2].fuse - marks[0].fuse, 1);
  marks.length = 0;
  MOVES.kilnTrail(P, m, t, 10);
  t.x = 8;
  assert.equal(marks.length, 5);
  assert.ok(marks.every((a, i) => !a.x && (!i || a.z > marks[i-1].z && a.fuse > marks[i-1].fuse)));
});
