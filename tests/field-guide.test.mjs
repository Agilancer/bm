import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { ALL_PACKS, BOSSES, DELVES } from '../src/core/dungeon.js';
import { LAIRS, PACK_CREATURES, withVariants } from '../src/core/tripo-monsters.js';
import { WORLD_BOSSES } from '../src/core/wilds.js';
import { LOCAL_TRICKS, MOVES } from '../src/sim/moves.js';
import { TripoWorld, prepareRig } from '../src/sim/tripo.js';

const file = path => readFileSync(new URL('../' + path, import.meta.url));
const entries = JSON.parse(file('tools/monsters/field-guide.json'));
const base = JSON.parse(file('assets/monsters/tripo/roster.json'));
const full = withVariants({ ...base });
const old = withVariants(Object.fromEntries(Object.entries(base).filter(([id]) => !entries.some(e => e.model === id))));

test('all sixteen bosses have distinct bodies and keep their encounter and fallback', () => {
  const bosses = entries.filter(e => e.key);
  assert.equal(new Set(bosses.map(e => e.model)).size, 16);
  for (const { id, key, model, base } of bosses) {
    assert.ok(BOSSES.some(b => b.key === id && b.models.includes(key)) ||
      WORLD_BOSSES.some(b => b.key === id && b.id === key), id);
    assert.equal(full[key].src, model);
    assert.equal(old[key].src, base);
  }
});

test('the twelve local creatures have room in all 25 delves and 15 outdoor lairs', () => {
  const world = new TripoWorld({}, '', full, {}, 0, 0);
  const fallback = new TripoWorld({}, '', old, {}, 0, 0);
  const packs = ALL_PACKS.filter(p => PACK_CREATURES[p.key]);
  assert.equal(packs.length, 25);
  assert.deepEqual(new Set(packs.map(p => p.delve)), new Set(DELVES.map(d => d.key)));
  const locals = entries.filter(e => !e.key).map(e => e.model);
  assert.deepEqual(new Set(Object.values(PACK_CREATURES)), new Set(locals));
  const outdoors = LAIRS.filter(p => p.locals?.some(id => locals.includes(id)));
  assert.equal(outdoors.length, 15);
  for (const p of [...packs, ...outdoors]) {
    const get = w => w.lairs.find(l => l.key === p.key);
    const l = get(world), before = get(fallback);
    const id = PACK_CREATURES[p.key] || p.locals.find(k => locals.includes(k));
    assert.ok(l.locals.includes(id) && l.locals.length <= l.n && !l.all, p.key);
    assert.ok(!before.locals.includes(id) && before.pick.length > 0);
    assert.equal(l.n, before.n);
    assert.deepEqual(l.boss, before.boss);
    const opts = world.optsFor(id, l, l.x, l.z, false);
    assert.ok(opts.hp > 0 && opts.damage > 0 && opts.tricks === LOCAL_TRICKS[id]);
    for (const trick of opts.tricks) assert.ok(full[id].clips[trick.clip] && MOVES[trick.move]);
  }
});

test('all field guide assets match the recorded exports and animate in the game solver', () => {
  assert.equal(new Set(entries.map(e => e.genModel)).size, 28);
  for (const { model, sha256 } of entries) {
    const bytes = file('assets/monsters/tripo/' + model + '.glb');
    assert.equal(bytes.length, base[model].bytes);
    assert.ok(bytes.length < 3000000);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), sha256);
    if (base[model].kind === 'humanoid') continue; // Covered in tripo-posture.
    const rig = prepareRig(model, base[model], bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    const out = new Float32Array(rig.count * 8);
    for (const name of ['idle', 'walk', 'run', 'atk1', 'hit', 'death']) assert.ok(rig.clips[name], model);
    if (model === 'legend_spiderqueen') assert.equal(rig.names.filter(n => /Foot/.test(n)).length, 8);
    if (model === 'legend_greatworm') assert.ok(rig.mouth !== null && rig.clips.burrow && rig.clips.emerge);
    for (const [name, clip] of Object.entries(rig.clips)) {
      let prior;
      for (let f = 0; f < clip.frames; f++) {
        rig.solve(clip, clip.dur * f / (clip.frames - 1), 1, out, 0);
        assert.ok(out.every(Number.isFinite), model + ' ' + name);
        if (prior) for (let j = 0; j < rig.pq.length; j += 4) {
          let dot = 0;
          for (let k = 0; k < 4; k++) dot += prior[j+k] * rig.pq[j+k];
          assert.ok(Math.abs(dot) > .94, model + ' ' + name + ' snapped at frame ' + f);
        }
        prior = rig.pq.slice();
      }
    }
  }
});

test('interrupts, flanking and recovery windows give counterplay', () => {
  const m = { x: 0, z: 0, y: 0, hp: 100, lair: { state: 'awake' } };
  const ally = { ...m, trickCd: 8 }, outsider = { ...m, lair: {}, trickCd: 8 };
  const target = { x: 0, y: 0, z: 4 };
  const sim = { time: 0, knights: [m, ally, outsider] };
  const jobs = [], arcs = [];
  const P = { sim, mark() {}, later: (_, fn) => jobs.push(fn), lob: (_, o) => arcs.push(o) };
  for (const interrupt of [true, false]) {
    MOVES.rally(P, m);
    MOVES.saltPearl(P, m, target, 5);
    if (interrupt) m.hp--;
    for (const job of jobs.splice(0)) job();
    assert.equal(ally.trickCd, interrupt ? 8 : .35);
    assert.equal(outsider.trickCd, 8);
    assert.equal(arcs.length, interrupt ? 0 : 1);
  }
  MOVES.mirrorGuard(P, m, target, 5);
  assert.equal(m.take(sim, 0, 4), .2);
  assert.equal(m.take(sim, 4, 0), 1);
  sim.time = 1.2;
  assert.equal(m.take(sim, 0, 4), 1);
  MOVES.pendulum(P, m, target, 5);
  assert.equal(m.take(sim), 1);
  sim.time += 1.5;
  assert.equal(m.take(sim), 1.65);
  sim.time += 1.2;
  assert.equal(m.take(sim), 1);
});
