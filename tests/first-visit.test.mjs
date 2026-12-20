// Your first visit to City State Phobos (src/folk/first-visit.js, words in src/folk/lines/first-visit.js, the Redoubt in
// src/core/delve-redoubt.js; docs/FIRST-VISIT.md): it comes straight after Bram's first errand, at a level a new player has;
// Wenna stands by the drawbridge, clear of the city's lairs and in reach of Lisandra's door; every quest has its words and
// somewhere to go that's there; nothing of Tessariel's is said inside his walls or down his Redoubt; and each quest can
// be walked through to the end.
import test from 'node:test';
import assert from 'node:assert/strict';
import { QuestBook, RULES, areaAt, hasArea, placeSpot } from '../src/folk/quests.js';
import { DOOR_DUE, DOOR_STEP, FIRST_VISIT, FIRST_VISIT_LEVELS, FIRST_VISIT_RULES, SILL_DOOR } from '../src/folk/first-visit.js';
import { QUESTS } from '../src/folk/lines/quests.js';
import { LINES, QUESTS as FV_QUESTS } from '../src/folk/lines/first-visit.js';
import { FOLK, POSTED } from '../src/folk/people.js';
import { BEYOND } from '../src/folk/lines/beyond.js';
import { LISANDRA } from '../src/folk/lines/lisandra.js';
import { FOLK_MAX } from '../src/folk/layout.js';
import { LAIRS } from '../src/core/tripo-monsters.js';
import { REDOUBT } from '../src/core/delve-redoubt.js';
import { WARNINGS, delveByKey, toWorld } from '../src/core/dungeon.js';
import { REDOUBT_FIGHTS } from '../src/sim/redoubt-fights.js';
import { FIGHTS } from '../src/sim/delve-fights.js';
import { Brain, questLevel } from '../src/ui/autobrain.js';
import { describe as describeWho } from '../src/ui/questlog.js';
import { terrainHeight } from '../src/core/terrain.js';

const IDS = Object.keys(FIRST_VISIT_RULES);
const WHO = new Set([...FOLK, ...BEYOND, LISANDRA].map((p) => p.id));
const WENNA = POSTED.find((p) => p.id === 'fv_wenna');
const spotIn = (k) => { const d = delveByKey(k); if (!d) return placeSpot(k); const r = d.rooms[1], [x, z] = toWorld(r.x, r.z, d); return { x, z }; };
const book = () => new QuestBook({ change() {}, toast() {}, done() {} });
const T = /Tessariel|Bell Tower|Four Watches|\bseals?\b|sunburst|abbey|chapel|shrine|Bellwright|Anselm|\bbells?\b|cross/i;
const each = (o, f, path = '') => { if (typeof o === 'string') f(o, path); else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) each(v, f, `${path}.${k}`); };

test('the first visit follows Bram\'s first errand, and stays at a new player\'s levels', () => {
  assert.equal(FIRST_VISIT_RULES.the_door_east.needs, 'bed_and_bell');
  assert.equal(QUESTS.the_door_east.giver, 'lisandra');
  assert.equal(FIRST_VISIT_RULES.the_door_east.door, 'sill');
  assert.equal(FIRST_VISIT_RULES.fv_home.door, 'home');
  assert.deepEqual(FIRST_VISIT, FIRST_VISIT_LEVELS.map(([id]) => id));
  for (const id of IDS) { assert.equal(RULES[id], FIRST_VISIT_RULES[id], id); assert.ok(questLevel(id) <= 5, `${id}: level ${questLevel(id)}`); }
  // (The three lairs it sends you to are of its levels: the city's own are of twenty and more.)
  for (const k of ['ph_toll_runners', 'ph_chain_thieves', 'ph_gutter_nest']) { const l = LAIRS.find((q) => q.key === k); assert.ok(l && l.lvl <= 5, `${k}: level ${l?.lvl}`); }
  assert.ok(REDOUBT.level <= 6 && REDOUBT.party === false);
  assert.equal(DOOR_STEP.length > 0, true);
});

test("Lisandra's door is due at twelve minutes played, Bram's errand done or not", () => {
  assert.ok(DOOR_DUE <= 12 * 60);
  const b = book();
  b.begin('lisandra_work');
  assert.ok(!b.offers('lisandra').includes('the_door_east'), 'offered before its time');
  b.flags.add(FIRST_VISIT_RULES.the_door_east.due);
  assert.ok(b.offers('lisandra').includes('the_door_east'), 'not offered once due');
  b.follow = 'door';
  assert.equal(b.followed(), 'door');
});

test('Wenna stands by the drawbridge by the door, clear of the city\'s lairs, with all her words', () => {
  assert.ok(FOLK.length <= FOLK_MAX, `${FOLK.length} bodies for ${FOLK_MAX} places`);
  assert.ok(WENNA, 'no Wenna');
  assert.ok(Math.hypot(WENNA.post[0] - SILL_DOOR.x, WENNA.post[1] - SILL_DOOR.z) < 12, 'Wenna is far from the door');
  assert.ok(Math.hypot(WENNA.post[0] - 9350, WENNA.post[1]) < 100);
  assert.ok(Math.abs(terrainHeight(WENNA.post[0], WENNA.post[1]) - terrainHeight(SILL_DOOR.x, SILL_DOOR.z)) < 3);
  for (const l of LAIRS) if (l.lvl > 5) assert.ok(Math.hypot(l.x - WENNA.post[0], l.z - WENNA.post[1]) > 150, `Wenna is ${Math.hypot(l.x - WENNA.post[0], l.z - WENNA.post[1]) | 0} m from ${l.key} (level ${l.lvl})`);
  const L = LINES.fv_wenna;
  assert.ok(L.first?.length && L.about?.length && L.bye?.length);
  for (const part of ['morning', 'day', 'evening', 'night']) assert.ok(L.greet[part]?.length, part);
  for (const k of Object.keys(L.topics || {})) assert.ok(L.ask[k]?.length, `nothing to say about ${k}`);
  assert.doesNotMatch(describeWho('fv_wenna'), /_/);
});

test('every first-visit quest names someone, somewhere and something that is there', () => {
  const tooLong = (l, max, where) => assert.ok(String(l).length <= max, `${where}: ${String(l).length} letters: ${l}`);
  for (const id of IDS) {
    const R = FIRST_VISIT_RULES[id], q = QUESTS[id];
    assert.ok(q && q === FV_QUESTS[id], `${id} has no words`);
    assert.ok(WHO.has(q.giver), `${id}: no such giver ${q.giver}`);
    for (const k of ['title', 'accept', 'acceptLine', 'decline', 'declineLine']) assert.ok(q[k], `${id}.${k}`);
    assert.equal(q.journal.length, R.steps.length, `${id}: journal lines`);
    assert.ok(q.offer.length >= 2 && q.progress.length && q.done.length >= 1, id);
    for (const l of [...q.offer, q.acceptLine, q.declineLine, ...q.progress, ...q.done, ...(q.after || []), ...Object.values(q.others || {}).flat()]) tooLong(l, 280, id);
    for (const l of [q.accept, q.decline]) tooLong(l, 70, id);
    for (const st of R.steps) {
      for (const k of [st.enter, st.kill, ...(st.visit || [])].filter(Boolean)) {
        assert.ok(hasArea(k), `${id}: no such place ${k}`);
        const at = spotIn(k);
        assert.ok(at && areaAt(k, at.x, 30, at.z), `${id}: ${k} can't be stood in`);
      }
      if (st.kill?.startsWith('lair:')) { const l = LAIRS.find((q2) => q2.key === st.kill.slice(5)); assert.ok(l && st.n <= l.n + (l.boss ? 1 : 0), `${id}: ${st.kill} holds fewer than ${st.n}`); }
      if (st.talk) { assert.ok(WHO.has(st.talk), `${id}: nobody called ${st.talk}`); assert.ok(q.others?.[st.talk]?.length, `${id}: ${st.talk} has nothing to say`); }
      if (st.talk || st.back) assert.ok(st.say && st.say.length <= 70, `${id}: ${st.say}`);
    }
  }
});

test('the Redoubt is his: nothing of Tessariel\'s said down it or by the city\'s folk, and its bosses all have fights', () => {
  each(REDOUBT.names || {}, (l, p) => assert.doesNotMatch(l, T, `names${p}`));
  each(REDOUBT.words || {}, (l, p) => assert.doesNotMatch(l, T, `words${p}`));
  for (const k of Object.keys(WARNINGS)) if (/^(pen|car|rot)_/.test(k)) assert.doesNotMatch(String(WARNINGS[k]), T, k);
  each(FV_QUESTS.fv_the_way_down.others?.ph_penny, (l) => assert.doesNotMatch(l, T, 'ph_penny'));
  each(FV_QUESTS.fv_the_way_down.heard || {}, (l, p) => assert.doesNotMatch(l, T, `heard${p}`));
  for (const b of REDOUBT.bosses) { assert.ok(FIGHTS[b.key] && FIGHTS[b.key] === REDOUBT_FIGHTS[b.key], `${b.key} has no fight`); }
  assert.deepEqual(REDOUBT.bosses.find((b) => b.key === 'rothgar').needs, ['penwarden', 'carrow']);
});

test('each first-visit quest can be taken, walked through as the game reports it, and handed in', () => {
  const inside = (k) => { const p = spotIn(k); return [p.x, 30, p.z]; };
  for (const id of IDS) {
    const Q = book(), R = FIRST_VISIT_RULES[id], q = QUESTS[id];
    const owe = (need) => { for (const n of [need].flat()) if (n && !Q.q[n]) { Q.q[n] = { stage: 'done' }; owe(RULES[n].needs); } };
    owe(R.needs);
    assert.ok(Q.offers(q.giver).includes(id), `${id} isn't offered`);
    Q.begin(id);
    for (let k = 0; k < R.steps.length; k++) {
      const st = R.steps[k];
      assert.equal(Q.state(id).step, k, `${id} step ${k}`);
      if (st.enter) Q.where(...inside(st.enter), 12);
      else if (st.visit) for (const v of st.visit) Q.where(...inside(v), 12);
      else if (st.kill) {
        Q.kill(0, 20, 0, 5, 'Goblins');
        assert.equal(Q.state(id).n, 0, `${id}: a kill outside its lair counted`);
        for (let i = 0; i < st.n; i++) Q.kill(...inside(st.kill), 5, 'Goblins');
      } else if (st.boss) { Q.boss('nobody'); assert.equal(Q.state(id).step, k); Q.boss(st.boss); }
      else if (st.talk) {
        assert.equal(Q.mark(st.talk, {}, 0), 'ready', `${id}: no ? over ${st.talk}`);
        if (st.end) { Q.finish(id); assert.ok(Q.done(id)); continue; }
        Q.advance(id);
      } else if (st.back) assert.equal(Q.mark(q.giver, {}, 0), 'ready', `${id}: no ? over ${q.giver}`);
      if (!st.back) assert.equal(Q.state(id).step, k + 1, `${id}: step ${k} (${Object.keys(st)[0]}) didn't finish`);
    }
  }
});

test("the visit's kills don't count as Bellmourn's woods, so Corran's pines are still to do back home", () => {
  for (const l of LAIRS.filter((q) => ['sill_gibbets', 'sill_carrion', 'redoubt_gate'].includes(q.key))) {
    assert.ok(!areaAt('woods', l.x, terrainHeight(l.x, l.z), l.z), `${l.key} is not the woods`);
  }
  assert.ok(!areaAt('woods', SILL_DOOR.x, terrainHeight(SILL_DOOR.x, SILL_DOOR.z), SILL_DOOR.z), 'the gate is not the woods');
  // (The woods the pines quest and auto-play's grinding mean, outside Bellmourn: still the woods.)
  assert.ok(areaAt('woods', -45, terrainHeight(-45, 150), 150), 'the pines by Bellmourn are the woods');
  const q = book();
  q.begin('pines');
  for (const l of LAIRS.filter((k) => k.key === 'sill_gibbets')) for (let i = 0; i < 5; i++) q.kill(l.x, terrainHeight(l.x, l.z), l.z, 0, 'The Possessed');
  assert.equal(q.q.pines.n, 0, 'five kills on the Sill move nothing');
  q.kill(-45, terrainHeight(-45, 150), 150, 0, 'The Possessed');
  assert.equal(q.q.pines.n, 1, 'one in the pines does');
});

// Fennick Lowe's three (the owner: "a few quests to kill enemies in certain parts of Phobos during the initial questing
// before returning to Bellmourn"): offered once you've found him, each a yard inside the wall in a district you walked
// through, well clear of the city's own haunts; and the door home waits on them.
test("Fennick's three yards: inside the wall, in the districts on the way in, clear of the haunts, before the door home", async () => {
  const { HAUNTS, cityIn } = await import('../src/core/east.js');
  const { PHOBOS } = await import('../src/core/phobos-data.js');
  const want = { fv_toll_runners: 'barbican', fv_chain_thieves: 'market', fv_gutter_nest: 'rookeries' };
  for (const [id, district] of Object.entries(want)) {
    assert.equal(QUESTS[id].giver, 'ph_penny', id);
    assert.equal(FIRST_VISIT_RULES[id].needs, 'fv_the_way_down', id);
    assert.ok([FIRST_VISIT_RULES.fv_home.needs].flat().includes(id), `the door home doesn't wait on ${id}`);
    const l = LAIRS.find((q) => q.key === FIRST_VISIT_RULES[id].steps[0].kill.slice(5));
    assert.ok(cityIn(l.x, l.z) < 0.9, `${l.key} isn't inside the wall`);
    const d = PHOBOS.districts.find((q) => q.key === district);
    assert.ok(Math.hypot(l.x - d.x, l.z - d.z) < d.r, `${l.key} isn't in ${district}`);
    for (const h of HAUNTS) assert.ok(Math.hypot(l.x - h.x, l.z - h.z) > h.clear + 60, `${l.key} is ${Math.hypot(l.x - h.x, l.z - h.z) | 0} m from ${h.key}`);
    assert.ok(l.xpScale && l.lvl <= 5, l.key);
  }
  const b = book();
  b.q.the_door_east = { stage: 'done' };
  assert.ok(!b.offers('fv_wenna').includes('fv_home'), 'home offered before the way down and Fennick\'s yards');
  b.q.fv_the_way_down = { stage: 'done' };
  assert.deepEqual(b.offers('ph_penny').sort(), Object.keys(want).sort());
  for (const id of Object.keys(want)) b.q[id] = { stage: 'done' };
  assert.ok(b.offers('fv_wenna').includes('fv_home'), 'home not offered with all done');
});

test('old journals retire the outside errands and keep the city visit in progress', () => {
  const Q = book();
  Q.load({
    q: {
      the_door_east: { stage: 'done' }, fv_gibbet_field: { stage: 'active', step: 0 },
      fv_the_redoubt: { stage: 'active', step: 1 }, white_ash: { stage: 'active', step: 0 },
      fv_the_way_down: { stage: 'active', step: 0, seen: ['ph:barbican'] },
    },
    follow: 'fv_gibbet_field', watch: ['fv_the_redoubt', 'fv_the_way_down', 'white_ash'],
    flags: ['quest:fv_gibbet_field', 'quest:the_door_east:done'], dropped: { fv_carrion: Date.now() },
  });
  assert.deepEqual(Q.active(), ['fv_the_way_down']);
  assert.deepEqual(Q.watch, Q.active());
  assert.equal(Q.followed(), 'fv_the_way_down');
  assert.deepEqual([...Q.flags], ['quest:the_door_east:done']);
  assert.deepEqual(Q.dropped, {});
  const market = placeSpot('ph:market');
  Q.where(market.x, 30, market.z, 12);
  assert.equal(Q.step('fv_the_way_down').talk, 'ph_penny');
});

test('Phobos has no Sill or Outwall fetches or hunts, and the visit stays in the city', () => {
  for (const [id, r] of Object.entries(RULES)) for (const st of r.steps) {
    assert.doesNotMatch(st.gather || st.kill || '', /^lair:(out_|sill_|redoubt_gate)/, id);
    if (IDS.includes(id)) {
      assert.ok(!st.gather && !st.boss && !st.enter, id);
      if (st.kill) assert.match(st.kill, /^lair:ph_/, id);
    }
  }
});

test('an interrupted visit takes the missing offer and finishes the last yard before any payment', () => {
  const Q = book();
  const m = { x: 9614, z: -289, lvl: 1 };
  const whereOf = (i) => { const [x, z] = FOLK[i].post; return { x, z, beyond: true }; };
  const b = Object.assign(Object.create(Brain.prototype), {
    t: 0, mode: 'quests', skip: new Map(), o: { townUI: { quests: Q, people: FOLK, whereOf } },
  });
  Q.q.the_door_east = Q.q.fv_the_way_down = { stage: 'done' };
  Q.begin('fv_chain_thieves');
  Q.begin('fv_toll_runners');
  assert.equal(b.choose(m).offer, 'fv_gutter_nest');
  Q.begin('fv_gutter_nest');
  Q.advance('fv_chain_thieves');
  Q.advance('fv_gutter_nest');
  b.giveUp('q:fv_toll_runners', 30);
  assert.equal(b.choose(m).kind, 'hunt');
  assert.equal(b.choose(m).quest, 'fv_toll_runners');
  Q.advance('fv_toll_runners');
  assert.equal(FOLK[b.choose(m).who].id, 'fv_wenna');
});
