import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BOSS_BODIES, LAIR_CHAMPIONS, PACK_SPECIALISTS } from '../src/core/encounter-cast.js';
import { parseGLB } from '../src/core/glb.js';
import { DELVES } from '../src/core/dungeon.js';
import { withVariants } from '../src/core/tripo-monsters.js';
import { TripoWorld, prepareRig } from '../src/sim/tripo.js';
import { LOCAL_TRICKS, tryTrick } from '../src/sim/moves.js';
import { Perils } from '../src/sim/perils.js';

const file = id => readFileSync(new URL('../assets/monsters/tripo/' + id, import.meta.url));
const raw = JSON.parse(file('roster.json'));
const palettes = JSON.parse(file('palettes.json'));
const land = new TripoWorld({}, '', withVariants({ ...raw }), palettes, 0, 0);
const older = new TripoWorld({}, '', withVariants(Object.fromEntries(
  Object.entries(raw).filter(([id]) => !id.startsWith('dawn_'))
)), palettes, 0, 0);

test('named encounters keep their identity and work with both asset sets', () => {
  assert.equal(new Set(Object.values(BOSS_BODIES)).size, 15);
  for (const [alias, id] of Object.entries(BOSS_BODIES)) {
    const current = land.roster[alias], old = older.roster[alias];
    assert.equal(current.id, alias);
    assert.equal(current.src, id);
    assert.ok(raw[old.src] && old.src !== id);
    assert.equal(current.height, old.height);
    assert.equal(current.group, old.group);
  }
});

test('each dungeon gains one specialist without adding spawns', () => {
  const areas = [];
  for (const [key, [id]] of Object.entries(PACK_SPECIALISTS)) {
    const lair = land.lairs.find(l => l.key === key);
    const old = older.lairs.find(l => l.key === key);
    areas.push(lair.delve);
    assert.deepEqual(lair.locals, [...old.locals, id]);
    assert.ok(lair.locals.length <= lair.n);
    assert.equal(lair.n, old.n);
    assert.deepEqual(lair.boss, old.boss);
  }
  assert.deepEqual(areas.sort(), DELVES.map(d => d.key).sort());
});

test('surface champions take over an existing leader slot', () => {
  assert.equal(Object.keys(LAIR_CHAMPIONS).length, 24);
  for (const [key, [id]] of Object.entries(LAIR_CHAMPIONS)) {
    const lair = land.lairs.find(l => l.key === key);
    const old = older.lairs.find(l => l.key === key);
    assert.ok(old.boss?.length && !old.all, key);
    assert.deepEqual(lair.boss, [id]);
    assert.equal(lair.n, old.n);
    assert.deepEqual(lair.locals, old.locals);
  }
});

for (const [key, [id, template, name]] of Object.entries({ ...PACK_SPECIALISTS, ...LAIR_CHAMPIONS })) {
  test(id + ' can open with a special attack at ' + key, () => {
    const lair = land.lairs.find(l => l.key === key);
    const meta = raw[id], bytes = file(id + '.glb');
    assert.equal(bytes.length, meta.bytes);
    assert.equal(meta.group, raw[template].group);
    const rig = prepareRig(id, meta, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    const opts = land.optsFor(id, lair, lair.x, lair.z, !!LAIR_CHAMPIONS[key]);
    if (lair.ai === 'melee') assert.equal(opts.ai, 'melee');
    assert.equal(opts.name, name);
    assert.equal(opts.tricks, LOCAL_TRICKS[id]);
    const [move] = opts.tricks;
    assert.ok(move.opening);
    for (const clip of ['walk', 'run', 'idle', 'death', move.clip]) assert.ok(rig.clips[clip], clip);
    const player = { x: 0, y: 0, z: (move.near + move.far) / 2 };
    const sim = { player, world: { sees: () => true, height: () => 0 }, event() {} };
    sim.perils = new Perils(sim);
    const enemy = { opts, meta, x: 0, y: 0, z: 0, yaw: 0, rig, perform(a) { a.fn(); return true; } };
    assert.ok(tryTrick(enemy, sim, player));
    assert.ok(enemy.trickCd > 0);
  });
}

test('the 21 dedicated weapons and shields resolve to their owners in game', () => {
  const arms = JSON.parse(readFileSync(new URL('../assets/game/weapons/weapons.json', import.meta.url)));
  const items = JSON.parse(readFileSync(new URL('../tools/monsters/dawn.json', import.meta.url))).assets;
  const gear = items.filter(t => t.owner);
  assert.equal(gear.length, 21);
  for (const { id, owner } of gear) {
    const alias = Object.keys(BOSS_BODIES).find(key => BOSS_BODIES[key] === owner) || owner;
    const w = arms[id], left = w.kind === 'kite';
    const opts = land.optsFor(alias, { pal: ['Base'], r: 4 }, 0, 0, true);
    assert.equal(land.arms[(left ? opts.armL : opts.armR) - 1], id);
    const data = readFileSync(new URL('../' + w.file, import.meta.url));
    const { json } = parseGLB(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
    assert.equal(json.meshes.length, 1);
    const mesh = json.meshes[0].primitives[0];
    const pos = json.accessors[mesh.attributes.POSITION];
    assert.ok(pos.min[0] < 0 && pos.max[0] > 0 && pos.min[2] < 0 && pos.max[2] > 0, id);
    assert.ok(left ? pos.min[1] < 0 : Math.abs(pos.min[1]) < .001, id);
    assert.ok(Math.abs(pos.max[1] - pos.min[1] - w.size[1]) < .001, id);
    assert.equal(json.accessors[mesh.indices].count, 3 * w.tris);
    assert.ok(json.images.length && data.length < 750000, id);
  }
});
