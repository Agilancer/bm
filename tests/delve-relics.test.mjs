import test from 'node:test';
import assert from 'node:assert/strict';
import { DELVES, caveFloorY, caveRoofY } from '../src/core/dungeon.js';
import { hangRelics, relicSites } from '../src/core/delve-relics.js';

test('every dungeon has an overhead landmark and the floor stays clear', () => {
  for (const d of DELVES) {
    const sites = relicSites(d);
    assert.ok(sites.length && sites.length <= 4, d.key);
    assert.ok(Math.hypot(sites[0].x - d.x - d.entry.x, sites[0].z - d.z - d.entry.z) < 6, d.key);
    let faces = 0;
    const K = {
      fires: [],
      quad(mat, ...points) {
        assert.ok(points.flat().every(Number.isFinite), d.key);
        faces++;
      },
      drum(mat, x, y, z, r, h, sides, opts) {
        assert.equal(opts.collide, false);
        assert.ok([x, y, z, r, h, opts.r2].every(Number.isFinite), d.key);
        faces += sides * 2;
      },
    };
    hangRelics(K, d);
    assert.equal(K.fires.length, sites.length, d.key);
    assert.ok(faces > 0 && faces < 800 * sites.length, d.key);
    for (const { x, y, z, scale } of sites) {
      assert.ok(y - 1.12 * scale > caveFloorY(x, z) + 2.9, d.key);
      assert.ok(y + 1.12 * scale < caveRoofY(x, z), d.key);
    }
  }
});
