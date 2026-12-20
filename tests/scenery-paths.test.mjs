// Keep the streamed sculptures off both the authored passage and the path
// the autopilot actually takes around furniture. Some legs require a leap
// or a gate action. Probe the floor approach up to that action as well.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DELVES, roomOf, CaveNav } from '../src/core/dungeon.js';
import { ROOM_PIECES } from '../src/core/scenery.js';
import { WAYS } from '../src/ui/autowarrens.js';

test('delve displays leave a metre around the walking line and tunnel centres', () => {
  for (const d of DELVES) {
    const nav = new CaveNav(d), way = WAYS[d.key];
    const sculptures = ROOM_PIECES.filter(([room]) => roomOf(room).delve === d);
    for (const [, id, x, z, size] of sculptures) {
      for (const t of d.tunnels) {
        if (t.dead || t.niche) continue;
        for (let i = 1; i < t.pts.length; i++) {
          const [a,b] = t.pts[i-1], dx = t.pts[i][0]-a, dz = t.pts[i][1]-b;
          const k = Math.min(1, Math.max(0, ((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz || 1)));
          assert.ok(Math.hypot(x-a-dx*k, z-b-dz*k) >= size*.49+1, id);
        }
      }
    }
    for (let i = 1; i < way.length; i++) {
      const a = roomOf(way[i-1]), b = roomOf(way[i]);
      let x = d.x+a.x, z = d.z+a.z;
      const tx = d.x+b.x, tz = d.z+b.z, out = [];
      for (let t = 0; Math.hypot(x-tx, z-tz) > 1.5 && t < 160; t += .2) {
        nav.flow(out, x, z, tx, tz, t);
        x += .2*out[0];
        z += .2*out[1];
        for (const [, id, u, v, size] of sculptures) {
          assert.ok(Math.hypot(x-d.x-u, z-d.z-v) >= size*.49+1, id + ' on ' + a.id + ' to ' + b.id);
        }
      }
    }
  }
});
