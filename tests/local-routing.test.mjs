import test from 'node:test';
import assert from 'node:assert/strict';
import { Brain } from '../src/ui/autobrain.js';
import { Hero } from '../src/sim/hero.js';
import { QuestBook } from '../src/folk/quests.js';
import { SEALS } from '../src/core/sites.js';

const me = { x: 0, z: 0, lvl: 25 };
function planner(jobs, awake = new Set()) {
  return Object.assign(Object.create(Brain.prototype), {
    o: { lands: { awake }, townUI: { quests: { state: id => jobs[id] && { stage: 'active', step: 1 } }, whereOf: i => jobs[i] } },
    skipping: () => false, questJob: id => ({ ...jobs[id], quest: id }), holdHere: () => null, offerJob: () => null,
  });
}

test('a nearer turn-in and a local hunt beat a distant low-level errand', () => {
  const jobs = { pines: { kind: 'talk', who: 'pines', x: 7400, z: 0 },
    toll_of_bell: { kind: 'talk', who: 'toll_of_bell', x: 720, z: 0 } };
  const b = planner(jobs);
  assert.equal(b.questRound(me).job.quest, 'toll_of_bell');
  jobs.iron_from_dead = { kind: 'hunt', spots: [[84, 0]] };
  assert.equal(b.questRound(me).near.quest, 'iron_from_dead');
  delete jobs.iron_from_dead;
  delete jobs.toll_of_bell;
  const round = b.questRound(me);
  assert.equal(b.beforeLongWalk(me, round).quest, 'pines');
  b.offerJob = () => ({ offer: 'local' });
  assert.equal(b.beforeLongWalk(me, round).offer, 'local');
});

test('only unlocked seal pairs shorten the estimated walk', () => {
  const a = SEALS[0], z = SEALS.find(s => Math.hypot(a.x - s.x, a.z - s.z) > 2000);
  const jobs = { pines: { kind: 'go', x: z.x, z: z.z }, letter: { kind: 'go', x: a.x + 800, z: a.z } };
  const awake = new Set([a.key]), b = planner(jobs, awake);
  assert.equal(b.questRound({ ...me, ...a }).job.quest, 'letter');
  awake.add(z.key);
  assert.equal(b.questRound({ ...me, ...a }).job.quest, 'pines');
  b.skipping = k => k === 'seals';
  assert.equal(b.questRound({ ...me, ...a }).job.quest, 'letter');
});

test('picking up work respects the selected trail and the off switch', () => {
  const q = new QuestBook({ change() {}, toast() {}, done() {} });
  q.begin('pines'); q.begin('letter');
  assert.equal(q.followed(), 'pines');
  q.pick('letter'); q.begin('iron_from_dead');
  assert.equal(q.followed(), 'letter');
  q.pick('letter'); q.begin('bed_and_bell');
  assert.equal(q.followed(), null);
});

test('a step sideways does not reset recovery at the same wall', () => {
  const b = planner({});
  b.o.game = {}; b.o.shared = { input: new Float32Array(1024) };
  b.stuck = { n: 0, x: 0, z: 0, t: 0 };
  b.unstick(1.5, me, true); b.unstick(1.5, me, true);
  b.unstick(1.5, { ...me, x: 2 }, true);
  b.unstick(1.5, { ...me, x: 2 }, true);
  assert.equal(b.stuck.n, 3);
  assert.equal(b.stuck.act, 3);
  b.unstick(1.5, { ...me, x: 12 }, true);
  assert.equal(b.stuck.n, 0);
});

test('a hero goes around a blockage on its open side and rechecks a changed goal', () => {
  const h = Object.assign(Object.create(Hero.prototype), {
    cls: { walk: 1 }, x: 0, z: 0, lastX: 0, lastZ: 0, goal: { x: 0, z: 10, speed: 3 },
    steer() {}, losT: 0, stuckT: 0,
  });
  const world = { clearance: (x, z, dx) => dx > 0.5 ? 3 : 0, updateField() {}, flow(out) { out[0] = out[1] = 0; } };
  for (let i = 0; i < 32; i++) h.walk(0.1, { world });
  assert.ok(h.roundX > 0 && h.roundT > 0);
  h.goal = { x: -8, z: 1, speed: 3 };
  h.walk(0.1, { world });
  assert.equal(h.roundT, 0);
  assert.equal(h.gaveUp, 0);
  assert.equal(h.fieldAt.x, -8);
});

test('map recommends only a discovered, useful pair of seals to a surface pin', async () => {
  const { pinBearing } = await import('../src/ui/map.js');
  const a = SEALS[0], b = SEALS.find(s => Math.hypot(a.x - s.x, a.z - s.z) > 2000);
  const known = [[a.x, a.z], [b.x, b.z]];
  const pin = { x: a.x, z: a.z, at: () => b };
  assert.equal(pinBearing([pin], a.x, a.z, known.slice(0, 1)).to, undefined);
  assert.equal(pinBearing([pin], a.x, a.z, known).to, b);
  assert.equal(pinBearing([pin, a], a.x, a.z, known).metres, 0);
  assert.equal(pinBearing([{ ...pin, below: true }], a.x, a.z, known), null);
});
