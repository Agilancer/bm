// Auto-play's walking map of City State Phobos and Castle Velscour (assets/game/nav/east.bin, src/sim/east-nav.js; made by
// tools/paths/bake.mjs and graph.mjs): from the road before the Drawbridge Gate, a way to every delve's door on the streets
// (the sewers' grates, the castle's portals), every gate, every castle tower's deck and every bridge between them; and the
// near way walked out over a stair, not through its wall. (tools/paths/trips.mjs walks every one of them as the sim moves
// the player; tools/paths/map.mjs checks every place it gets to it can get back from.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Brain } from '../src/ui/autobrain.js';
import { QuestBook } from '../src/folk/quests.js';
import { FOLK } from '../src/folk/people.js';
import { SILL_DOOR } from '../src/folk/first-visit.js';
import { footbridges, moatLevel } from '../src/core/phobos-build.js';
import { leatBridges } from '../src/core/outskirts-build.js';
import { World } from '../src/sim/world.js';
import { EAST_DOOR, EastNav } from '../src/sim/east-nav.js';
import { targets } from '../tools/paths/targets.mjs';

const R = (p) => readFileSync(new URL(`../${p}`, import.meta.url));
const world = new World(JSON.parse(R('assets/game/village.json')), JSON.parse(R('assets/game/interior/interior.json')));
world.setPhobosDoors(new Set(world.phDoors.keys()));
const nav = new EastNav(R('assets/game/nav/east.bin'), world);
const T = targets();
const [dx, dz] = EAST_DOOR, dy = nav.ground(dx, dz, -100);
const from = nav.nodesNear(dx, dz, dy, 7, 4);

// (Every target's nodes, got to over the map's long way from the gate road's.)
const gets = (t) => {
  // (Only places got to from the gate are a way's end, as EastNav.route has it: a spire's crown over its deck isn't.)
  const ends = nav.nodesNear(t.x, t.z, t.y, Math.max(4, Math.min(t.r + 2, 30)), t.y === null ? 1e9 : 3).filter((n) => nav.live[n]);
  return ends.length > 0 && nav.coarse(from.slice(0, 4).map((n) => [n, 0]), new Set(ends.slice(0, 64)), t.x, t.z) !== null
    // (And back: a place got to and not left is a trap, not a place to send anyone. Known one way, docs/PHOBOS-PATHS.md: the
    // Blood Spire's deck, its stair's head under the deck and its bridge down to the Keep no way back.)
    && (ONE_WAY.has(`${t.kind} ${t.name}`) || nav.coarse(ends.slice(0, 4).map((n) => [n, 0]), new Set(from.slice(0, 64)), dx, dz) !== null);
};
const ONE_WAY = new Set(['castle tower deck the Blood Spire']);
test('the places known to be one way still are (take them off ONE_WAY once fixed)', () => {
  for (const k of ONE_WAY) {
    const t = T.find((q) => `${q.kind} ${q.name}` === k), ends = nav.nodesNear(t.x, t.z, t.y, Math.max(4, Math.min(t.r + 2, 30)), t.y === null ? 1e9 : 3).filter((n) => nav.live[n]);
    assert.equal(nav.coarse(ends.slice(0, 4).map((n) => [n, 0]), new Set(from.slice(0, 64)), dx, dz), null, `${k} has a way back now`);
  }
});

test('the gate road is on the map', () => {
  assert.ok(from.length > 0, 'no node by the Drawbridge Gate road');
});

for (const kind of ['portal', 'way in', 'gate', 'castle tower deck', 'bridge']) {
  test(`a way to every ${kind}`, () => {
    const L = T.filter((t) => t.kind === kind);
    assert.ok(L.length > 0, `no ${kind}s to look for`);
    const miss = L.filter((t) => !gets(t)).map((t) => `${t.name} (${t.x.toFixed(0)}, ${t.z.toFixed(0)})`);
    assert.deepEqual(miss, [], `no way to: ${miss.join('; ')}`);
  });
}

test('a near way is walked out, each step one the body can take', () => {
  // (From the gate road toward the first castle tower deck: the first stretch walked out, the rest by the long way.)
  const t = T.find((q) => q.kind === 'castle tower deck');
  const P = nav.route([dx, dy, dz], [t.x, t.z, t.y], t.r);
  assert.ok(P?.length > 1, 'no way');
  for (let i = 1; i < P.length; i++) {
    if (P[i][2] === 2 || P[i - 1][2] === 2) continue;
    assert.ok(nav.walkable([P[i - 1][0], P[i - 1][1], P[i - 1][4]], [P[i][0], P[i][1], P[i][4]]) || Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]) < 0.8,
      `a step it can't take at ${P[i].slice(0, 2).map((v) => v.toFixed(1))}`);
  }
});

// A body on the street, with the same steering and worker replies used in play.
const playerAt = (x, z) => ({ x, z, y: nav.ground(x, z, -100), lvl: 1 });
function step(m, dx, dz) {
  const p = [m.x + dx, 0, m.z + dz];
  world.resolve(p, 0.36, m.y + 0.2, true);
  m.x = p[0]; m.z = p[2];
  m.y = Math.max(world.heightFor(m.x, m.z, m.y), world.topUnder(m.x, m.z, m.y + 0.2));
  assert.ok(m.y > moatLevel(m.x, m.z), 'under water at ' + p);
}

test('each gate, Slough footbridge and Leat bridge carries a player and a dry route both ways', () => {
  const spans = [[9350, 0, Math.PI / 2, -84, 20], [9900, -800, 0, -84, 20],
    [9950, 800, Math.PI, -84, 20], [10750, 0, -Math.PI / 2, -84, 20]];
  assert.equal(footbridges().length, 2);
  assert.equal(leatBridges().length, 2);
  for (const { x, z, th, half } of [...footbridges(), ...leatBridges()]) spans.push([x, z, th, -half - 1, half + 1]);
  for (const [x, z, th, a, b] of spans) for (const [start, end] of [[a, b], [b, a]]) {
    const ux = Math.sin(th), uz = Math.cos(th), m = playerAt(x + ux * start, z + uz * start);
    const to = [x + ux * end, z + uz * end, null], n = Math.ceil(Math.abs(end - start) / 0.2);
    const path = nav.route([m.x, m.y, m.z], to, 0.7);
    assert.ok(path?.length > 1, 'no crossing at ' + [x, z]);
    for (const [px, pz, , , y] of path) {
      assert.ok(y > moatLevel(px, pz), 'route under water at ' + [px, pz]);
      assert.ok(Math.abs((px - x) * uz - (pz - z) * ux) < (a === -84 ? 5 : 2), 'detour at ' + [px, pz]);
    }
    for (let k = 1; k <= n; k++) {
      const y0 = m.y;
      step(m, ux * (end - start) / n, uz * (end - start) / n);
      assert.ok(Math.abs(m.y - y0) <= 0.71, 'high step at ' + [m.x, m.z]);
    }
    assert.ok(Math.hypot(m.x - to[0], m.z - to[1]) < 0.05, 'obstructed crossing at ' + [m.x, m.z]);
  }
});

test('first visit walks into Phobos, clears the three yards and returns across the bridge once', async () => {
  const Q = new QuestBook({ change() {}, toast() {}, done() {} });
  const m = playerAt(SILL_DOOR.x, SILL_DOOR.z);
  const whereOf = (i) => { const p = FOLK[i]?.post; return p && { x: p[0], z: p[1], beyond: true }; };
  const input = { yaw: SILL_DOOR.yaw, pitch: 0, look(dx, dy) { this.yaw -= dx; this.pitch -= dy; } };
  m.stam = 100;
  const brain = Object.assign(Object.create(Brain.prototype), {
    mode: 'quests', o: { townUI: { people: FOLK, quests: Q, whereOf }, game: {}, input, shared: { input: [] } },
    auto: {}, t: 0, nav: { ask: async (kind, q) => nav.route(q.from, q.to, q.r) },
    lost: () => assert.fail('lost at ' + [m.x, m.z]),
  });
  brain.reset();
  Q.begin('the_door_east');
  const hunts = [];
  let crossings = 0;
  for (let leg = 0; leg < 20; leg++) {
    const job = brain.choose(m);
    const dest = job.kind === 'talk' ? whereOf(job.who) : job.spots ? { x: job.spots[0][0], z: job.spots[0][1] } : job;
    const g = { x: dest.x, z: dest.z, near: job.kind === 'talk' ? 1.7 : 3, run: true };
    brain.macro = [g];
    const distance = () => Math.hypot(m.x - g.x, m.z - g.z);
    for (let i = 0; distance() > g.near && i < 6000; i++) {
      brain.t += 1 / 30;
      brain.eastWalk(1 / 30, m, g, g, distance());
      await Promise.resolve();
      brain.prevPos = { ...m };
      brain.motor(1 / 30, m);
      brain.keepDry(m);
      const { mx, mz, run } = brain.auto, speed = (run ? 6.2 : 3.2) / 30;
      const c = Math.cos(input.yaw), s = Math.sin(input.yaw);
      step(m, (s * mz - c * mx) * speed, (c * mz + s * mx) * speed);
      if ((m.x < 9314) !== (brain.prevPos.x < 9314)) { crossings++; assert.ok(Math.abs(m.z) < 4.7); }
      Q.where(m.x, m.y, m.z, 12);
      if (job.kind === 'go' && Q.step(job.quest)?.talk) break;
    }
    assert.ok(distance() <= g.near || (job.kind === 'go' && Q.step(job.quest)?.talk), 'stalled on ' + job.say + ' at ' + [m.x, m.z]);
    if (job.offer) {
      assert.ok(Q.offers(FOLK[job.who].id).includes(job.offer));
      if (job.offer === 'fv_home') break;
      Q.begin(job.offer);
    } else if (job.kind === 'talk') {
      assert.equal(Q.step(job.quest).talk, FOLK[job.who].id);
      Q.finish(job.quest);
    } else if (job.kind === 'hunt') {
      hunts.push(job.quest);
      const { n } = Q.step(job.quest);
      for (let i = 0; i < n; i++) Q.kill(m.x, m.y, m.z, 5, 'Goblins');
    }
  }
  assert.ok(Q.offers('fv_wenna').includes('fv_home'));
  assert.deepEqual(hunts, ['fv_chain_thieves', 'fv_gutter_nest', 'fv_toll_runners']);
  assert.equal(crossings, 2);
});

test('a slow route, combat strafe or shortcut cannot send the player under the drawbridge', () => {
  const deck = nav.ground(9314, 0, 22), bed = world.landAt(9314, 0);
  assert.ok(deck > moatLevel(9314, 0) && bed < moatLevel(9314, 0));
  assert.ok(nav.fits(9314, 0, deck));
  assert.ok(!nav.fits(9314, 0, bed));
  assert.ok(!nav.walkable([9309, 0, bed], [9319, 0, bed]));
  const g = { x: 9375, z: 0, near: 1, run: true };
  const brain = Object.assign(Object.create(Brain.prototype), {
    t: 0, o: { input: { yaw: Math.PI / 2 } }, auto: {}, macro: [g],
    nav: { ask: () => new Promise(() => {}) },
  });
  const m = playerAt(9285, 22);
  for (const t of [0, 6, 12]) {
    brain.t = t;
    assert.equal(brain.eastWalk(1 / 30, m, g, g, 90), true);
    assert.equal(brain.want, null);
  }
  let stopped = false;
  for (let x = 9285; x < 9314; x += 0.2) {
    brain.auto.mz = 1;
    const p = playerAt(x, 22);
    brain.keepDry(p);
    if (!brain.auto.mz) {
      assert.ok(p.y > moatLevel(p.x, p.z));
      stopped = true;
      break;
    }
  }
  assert.ok(stopped, 'stepped off the bank');
  brain.auto.mz = 1;
  brain.keepDry({ x: 9314, z: 0, y: deck });
  assert.equal(brain.auto.mz, 1, 'stopped on the deck');
});
