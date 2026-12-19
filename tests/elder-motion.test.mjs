import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ELDER_FIGHTS } from '../src/sim/elder-fights.js';
import { Warrens } from '../src/sim/dungeon.js';
import { prepareRig, TripoMonster } from '../src/sim/tripo.js';
import { withVariants } from '../src/core/tripo-monsters.js';

const files = new URL('../assets/monsters/tripo/', import.meta.url);
const roster = withVariants(JSON.parse(readFileSync(new URL('roster.json', files))));
const dt = 1 / 120;

for (const god of ['thyrraxis', 'kaldurra', 'morvekh', 'nihvaroth']) {
  test(god + ' lands on the damage cue, recovers and keeps its planted feet', () => {
    const model = 'ed_' + god, meta = roster[model];
    const b = readFileSync(new URL(meta.src + '.glb', files));
    const rig = prepareRig(model, meta, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    for (const key of ['rake', 'tail', ...(god === 'kaldurra' ? ['smash'] : [])]) {
      const mv = ELDER_FIGHTS[god].moves[key], clip = rig.clips[mv.clip];
      const m = new TripoMonster(0, rig, { model, spawn: [0, 0], yaw: 0, radius: 4, scale: 1, hp: 500, damage: 40 });
      const marks = [], sim = { player: { x: 0, z: 10, y: 0 }, gameState: 1, time: 0,
        world: { groundFor: () => 0, resolve() {} }, perils: { mark(o) { marks.push(sim.time + o.fuse); } } };
      const W = { sim, mark: () => sim.player, warn() {} };
      assert.ok(Warrens.prototype.play.call(W, { boss: { key: god } }, m, mv));
      while (sim.time < mv.contact - dt / 2) {
        sim.time += dt;
        m.update(dt, sim);
      }
      assert.ok(Math.abs(marks[0] - sim.time) <= dt * 1.1, key + ' damage');
      assert.equal(m.clip, mv.clip);
      assert.ok(Math.abs(m.t - (mv.strike ?? clip.hit)) < 0.025, key + ' contact');
      assert.ok(m.act.secs > sim.time + 0.5);
      const r = m.rig, out = new Float32Array(r.count * 8);
      r.solve(r.clips.idle, 2, 1, out, 0);
      assert.ok(out.every(Number.isFinite));
      const before = r.wt.slice();
      r.elder = null;
      r.solve(r.clips.idle, 2, 1, out, 0);
      for (const name of ['hand_L', 'hand_R', 'foot_L', 'foot_R']) {
        const j = r.index.get(name) * 3;
        assert.deepEqual(before.slice(j, j + 3), r.wt.slice(j, j + 3));
      }
      assert.notDeepEqual(before, r.wt);
    }
    assert.equal(rig.elder, undefined, 'shared animation data is untouched');
  });
}
test('the gale keeps beating through the second half', () => {
  const mv = ELDER_FIGHTS.thyrraxis.moves.gale;
  let act;
  const m = { rig: { clips: { wing_buffet: { dur: 3.8 } } }, pace: 0.8, perform(o) { act = o; return true; } };
  const f = { boss: { key: 'thyrraxis' } };
  mv.go({ sim: { time: 0 }, warn() {} }, f, m);
  assert.equal(act.cycles, 2);
  assert.equal(act.secs, f.gale.until);
});
