import test from 'node:test';
import assert from 'node:assert/strict';
import { Warrens } from '../src/sim/dungeon.js';
import { covers, wayOut } from '../src/core/perils.js';

test('a single available boss move can repeat, and a phase change retires old attacks', () => {
  const hits = [], m = { state: 0, id: 42 };
  const w = Object.assign(Object.create(Warrens.prototype), { dt: 3, play: (_, __, move) => hits.push(move) });
  const f = { spec: { moves: { a: 'a', b: 'b', c: 'c' } } };
  w.deck(f, m, 1, ['a', 'b', 'b']);
  w.deck(f, m, 1, []);
  for (let i = 0; i < 3; i++) w.deck(f, m, 1, ['c']);
  assert.deepEqual(hits.slice(1), ['c', 'c', 'c']);
  for (let i = 0; i < 6; i++) w.deck(f, m, 1, ['a', 'b', 'a']);
  assert.equal(hits.filter((v, i) => i >= 4 && v === 'a').length, 4);
});

test('a reachable dodge beats clear ground behind a pillar', () => {
  const hazard = { x: 0, z: 0, r: 4, shape: 'circle' };
  const open = (x, z) => !(x >= 2 && x <= 3 && Math.abs(z) <= 1.25);
  const to = wayOut([hazard], 1, 0, 0.8, open);
  assert.ok(to && !covers(hazard, ...to));
  for (let i = 0; i <= 50; i++) assert.ok(open(1 + (to[0] - 1) * i / 50, to[1] * i / 50));
  assert.equal(wayOut([hazard], 1, 0, 0.8, () => false), null);
});
