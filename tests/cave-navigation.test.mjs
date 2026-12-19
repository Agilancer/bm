import test from 'node:test';
import assert from 'node:assert/strict';
import { CaveNav, DELVES, caveKeep, caveRoom } from '../src/core/dungeon.js';

test('cave fields distinguish adjacent cells and recycle at most ten grids', () => {
  const nav = new CaveNav();
  const x = nav.x0 + 2, z = nav.z0 + 5;
  assert.notEqual(nav.field(x - 0.2, z, 1), nav.field(x + 0.2, z, 1));
  const refs = new Set();
  for (let i = 0; i < 32; i++) refs.add(nav.field(x + i, z, i));
  assert.equal(refs.size, 10);
  assert.equal(nav.field(x + 31, z, 32), nav.field(x + 31, z, 100));
});

test('a follower can take the Glass Maze route without scraping the rock', () => {
  const d = DELVES.find(t => t.key === 'mirrors');
  const nav = new CaveNav(d);
  const a = d.rooms.find(r => r.id === 'hm_work');
  const b = d.rooms.find(r => r.id === 'hm_maze');
  const pos = [d.x + a.x, 0, d.z + a.z], out = [0, 0];
  const tx = d.x + b.x, tz = d.z + b.z;
  for (let i = 0; i < 1200; i++) {
    if (Math.hypot(tx - pos[0], tz - pos[2]) < 1.2) return;
    nav.flow(out, pos[0], pos[2], tx, tz, i / 30);
    pos[0] += out[0] * 0.18;
    pos[2] += out[1] * 0.18;
    assert.ok(caveRoom(pos[0], pos[2]) >= 0.45);
    assert.ok(!caveKeep(pos, 0.45));
  }
  assert.fail('Did not reach the maze');
});
