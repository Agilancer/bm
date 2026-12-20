import test from 'node:test';
import assert from 'node:assert/strict';
import { Brain } from '../src/ui/autobrain.js';
import { WAYS, delveWay, doWarrens, warrensJob } from '../src/ui/autowarrens.js';
import { PartyUI } from '../src/ui/party.js';
import { BOSSES, DELVE, DELVES, bossPullRadius, cachedCaveNav, delveByKey, roomOf, roomSpot } from '../src/core/dungeon.js';

const spot = id => {
  const [x, y, z] = roomSpot(id);
  return { x, y, z, lvl: 120, hpf: 1, mana: 100, maxMana: 100 };
};
function brain() {
  return Object.assign(Object.create(Brain.prototype), {
    o: { game: { party: { fit: () => true, warrens: { down: [] } }, worldMap: { isSeen: () => true } } },
    t: 10, bump: {}, laps: 0, skipping: () => false, gateOpen: () => true, party: () => [], say() {},
    board() {}, door: () => false, steer(x,z) { this.dir = [x,z]; }, halt() { this.stopped = true; },
  });
}

test('a run to the Ossuary keeps its destination through three intervening wards', () => {
  const b = brain();
  b.runKey = 'ossuary';
  b.gateOpen = k => k === 'gatecaptain' || k === 'key:archive';
  for (const room of ['cl_gate', 'cm_gate', 'ch_sanct', 'oc_nave']) {
    const m = spot(room);
    b.job = b.dungeonJob(m);
    assert.equal(b.job.delve, 'ossuary');
    b.room = 34; b.partyWait = 6;
    doWarrens(b, m, []);
    assert.ok(b.room <= 1 && !b.partyWait);
    if (room !== 'oc_nave') assert.deepEqual([b.goal.x,b.goal.z], delveWay(roomOf(room).delve, delveByKey('ossuary'), b.gateOpen));
  }
  b.gateOpen = () => false;
  assert.equal(b.dungeonJob(spot('cl_gate')).delve, 'lowerward');
});

test('a shut portal or locked chain is never assigned outdoors', () => {
  const b = brain(), m = { x: 0, z: 0, lvl: 120 };
  for (const key of ['clockworks', 'menagerie', 'mirrors']) {
    b.gateOpen = () => false;
    assert.equal(warrensJob(b, m, [key]), null);
    assert.equal(b.runJob(m, delveByKey(key)), null);
    b.gateOpen = () => true;
    assert.equal(warrensJob(b, m, [key]).delve, key);
  }
});

test('room objectives survive the Gate Captain and small boss pulls are reached', () => {
  const b = brain();
  b.o.game.party.warrens.down = ['gatecaptain'];
  b.delveWants = () => ['lowerward'];
  b.roomDelve = 'lowerward'; b.room = 1;
  doWarrens(b, spot('cl_yard'), []);
  assert.equal(b.room, 2);
  assert.ok(!b.warrensDone);
  for (const boss of BOSSES.filter(q => q.key === 'distiller' || q.key === 'glazier')) {
    const r = roomOf(boss.room), m = spot(boss.room);
    b.roomDelve = boss.delve;
    b.room = WAYS[boss.delve].indexOf(boss.room);
    doWarrens(b, m, []);
    assert.ok(b.goal.near < bossPullRadius(boss,r));
  }
});

test('only the two last dungeon grids stay resident and a return visit can route', () => {
  const cache = new Map(), [a,b,c] = DELVES;
  const nav = cachedCaveNav(cache,a);
  cachedCaveNav(cache,b);
  assert.equal(cachedCaveNav(cache,a), nav);
  cachedCaveNav(cache,c);
  assert.deepEqual([...cache.keys()], [a,c]);
  const q = cachedCaveNav(cache,b), m = spot('bv_gate');
  assert.ok(Number.isFinite(q.walkDist(m.x,m.z,m.x+1,m.z,1)));
});

test('a pending local path and its probe cannot reverse the next road leg', async () => {
  const b = brain(), m = { x: 1500, y: 7, z: 1200, vx: 1, vz: 0 };
  const replies = [];
  b.nav = { inGrid: () => false, ask: (type, arg) => new Promise(resolve => replies.push({type, arg, resolve})) };
  b.goTo(1600,1200);
  b.macro = [{ x: 1480, z: 1200 }, b.goal];
  b.walk(.1, m);
  m.x = 1480;
  b.walk(.1, m);
  assert.deepEqual(replies.map(p => p.type), ['local','probe','local','probe']);
  replies[3].resolve([1,0,1]);
  replies[0].resolve([[1400,1200]]);
  replies[1].resolve([-1,0,1]);
  await Promise.resolve();
  b.walk(.1,m);
  assert.ok(b.dir[0] > .9);
  assert.equal(b.loc.leg,b.goal);
});

test('standing under a known Phobos landing is not arrival', () => {
  const b = brain(), m = { x: 9834, y: 60, z: -114, vx: 0, vz: 0 };
  b.nav = { inGrid: () => false, ask: (type, arg) => { b.request = arg; return new Promise(() => {}); } };
  b.goTo(m.x,m.z,1,true,false,false,null,70);
  b.macro = [b.goal];
  b.walk(.1,m);
  assert.equal(b.macro[0], b.goal);
  b.stopped = false;
  assert.equal(b.request.to[2],70);
  m.y = 70;
  b.walk(.1,m);
  assert.ok(b.stopped);
});

test('a new encounter clears old calls without losing warnings on health updates', () => {
  let cleared = 0;
  const ui = { ticker: { clear() { cleared++; } }, showBoss() {}, hideBoss() {}, warn() {}, clearsBy: {} };
  for (const code of [DELVE.ENTER, DELVE.BOSS, DELVE.BARS, DELVE.BOSS_DOWN, DELVE.CLEAR, DELVE.RESET])
    PartyUI.prototype.onDelve.call(ui, code, 0, 0, 0);
  assert.equal(cleared,4);
  const send = (code, a, b) => PartyUI.prototype.onDelve.call(ui, code, a, b, 0);
  send(DELVE.ENTER, 0, 2);
  send(DELVE.BOSS, 0, 2);
  ui.call = () => {};
  send(DELVE.WARN, 1);
  send(DELVE.RESET, 1);
  assert.equal(cleared, 6);
  send(DELVE.RESET, 2);
  send(DELVE.RESET, -1);
  assert.equal(cleared, 8);
});
