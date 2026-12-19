import assert from 'node:assert/strict';
import test from 'node:test';
import { BOSSES, WARN, roomSpot } from '../src/core/dungeon.js';
import { FIGHTS } from '../src/sim/delve-fights.js';

function encounter(key) {
  const f = { boss: BOSSES.find(b => b.key === key), t: 10, weighed: true };
  const [x, y, z] = roomSpot(f.boss.room);
  const m = { x, y, z, hp: 1000, maxHp: 1000, cooldown: 0, opts: { damage: 50 }, shrug: 1 };
  const guards = [], calls = [], marks = [];
  const W = { fight: f, warn: id => calls.push(id), adds: () => guards, sim: { casting: { burst() {} } } };
  const P = { mark: q => marks.push(q), rings: (x, z, radii) => marks.push(...radii), later: (t, fn) => { P.impact = fn; } };
  const spec = FIGHTS[key];
  return { W, f, m, P, guards, calls, marks, spec };
}

test('a dropped portcullis hits only those still underneath when it lands', () => {
  const { W, f, m, P, guards, marks, spec } = encounter('gatecaptain');
  spec.moves.gate.go(W, f, m, null, P);
  assert.equal(marks.length, 3);
  const g = { garrison: true, hp: 500, x: m.x, z: marks[0].z };
  guards.push(g, { ...g, z: g.z + 3 });
  m.z = marks[1].z;
  P.impact();
  spec.step(W, f, [m]);
  assert.deepEqual(guards.map(a => a.hp), [0, 500]);
  assert.equal(m.shrug, 1.75);
  f.t += 4;
  spec.step(W, f, [m]);
  assert.equal(m.shrug, .33);
});

test('the Abbot can be interrupted and the vulnerability expires', () => {
  const { W, f, m, P, calls, marks, spec } = encounter('drownedabbot');
  spec.moves.bell.go(W, f, m, null, P);
  m.hp -= 18; P.impact();
  assert.equal(calls[0], WARN.dab_crack);
  assert.ok(Number.isFinite(calls[0]));
  assert.equal(m.shrug, 2);
  assert.deepEqual(marks, []);
  f.t += 4; spec.step(W, f, [m]);
  assert.equal(m.shrug, 1);
  spec.moves.bell.go(W, f, m, null, P);
  P.impact();
  assert.deepEqual(marks, [5, 10, 16]);
});

test('a reset cancels delayed effects of both encounters', () => {
  for (const [key, move] of [['gatecaptain', 'gate'], ['drownedabbot', 'bell']]) {
    const { W, f, m, P, marks, spec } = encounter(key);
    spec.moves[move].go(W, f, m, null, P);
    if (marks.length) m.z = marks[0].z;
    const n = marks.length;
    W.fight = null;
    P.impact();
    assert.equal(marks.length, n);
    assert.equal(f.pinnedUntil, undefined);
  }
});
