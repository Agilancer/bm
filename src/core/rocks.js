// Stones and boulders, all over the land: where they lie, worked out the same on every thread, for the renderer to draw
// (src/gfx/rocks.js) and the sim to walk into (src/sim/world.js). Two grids: stones on a fine one, close round you, and
// boulders on a coarse one, out as far as you can see.
//
// Where: a scatter everywhere, thicker in outcrops. Lining every road and path, kerb stones and broken bits along its edges
// and a little gravel on it. In the woods, mossy boulders between the trunks. On the steeps and the far map's bare rock,
// slabs and scree. In open snow, crags and slabs jutting out of it. Never in the town, on a place, in water, or on a road.
import { nearFlight } from './roadbed.js';
import { oldChurchGround } from './town.js';
import { CAVE_PATH, PATHS, PLOTS, ROADS, fbm, hash2, nearest, openingTerrain, segDist2, sstep, terrainHeight } from './terrain.js';
import { forestAmount } from './forest.js';
import { inCaveBox, onWay } from './opening.js';
import { CLIFF, COUNTRY_KEYS, MOUNT, WATERS, countryWeights, groundCover, routeDist, siteAt } from './lands.js';
import { CRAG as CASTLE_CRAG, cityIn } from './east.js';
import { outskirtsYard } from './outskirts.js';
import { churchSite } from './church.js';
import { PORTAL } from './dungeon.js';
import { REDOUBT } from './delve-redoubt.js';
import { huntEdge } from './hunts.js';

export const STONE_CELL = 4, BOULDER_CELL = 12;
// (x, y, z, size, cos, sin, how tall for its size, tone) and which of the meshes: src/gfx/rocks.js ROCK_VARIANTS.
export const ROCK_FLOATS = 9;
// The meshes: eight round boulders, four slabs, four crags; then what else lies on the ground: fallen logs, stumps, reeds, a
// fern, a tuft of grass, and a puddle.
export const ROUND = [0, 1, 2, 3, 4, 5, 6, 7], SLAB = [8, 9, 10, 11], CRAG = [12, 13, 14, 15];
export const LOG = [16, 17], STUMP = [18, 19], REED = [20, 21, 22], FERN = 23, TUFT = 24, PUDDLE = 25;
export const ROCK_VARIANTS = 16, ALL_VARIANTS = 26;
// How far round you the renderer lays each.
export const STONE_REACH = 150, BOULDER_REACH = 640;

const TOWN = 72;

// How far each rock mesh reaches across the ground, at size 1, in sixteen directions round it (its own frame, from +x towards +z):
// written by tools/world/rock-reach.mjs from src/gfx/rocks.js's shapes. A boulder is kept off a road by this, not by its middle.
export const REACH = [
  [0.58, 0.73, 0.77, 0.7, 0.69, 0.75, 0.69, 0.57, 0.62, 0.65, 0.59, 0.61, 0.72, 0.8, 0.75, 0.59],
  [0.81, 0.74, 0.79, 0.84, 0.94, 1.07, 1.05, 0.99, 0.93, 0.76, 0.57, 0.63, 0.75, 0.89, 0.94, 0.92],
  [0.68, 0.74, 0.75, 0.74, 0.84, 0.96, 0.96, 0.85, 0.68, 0.67, 0.64, 0.67, 0.88, 0.95, 0.9, 0.72],
  [1.1, 1.09, 0.93, 0.68, 0.66, 0.69, 0.73, 0.78, 0.9, 0.93, 0.89, 0.8, 0.72, 0.84, 1.02, 1.08],
  [0.92, 0.85, 0.72, 0.76, 0.8, 0.78, 0.78, 0.7, 0.79, 0.84, 0.77, 0.58, 0.7, 0.94, 1.05, 1.03],
  [0.87, 0.79, 0.6, 0.65, 0.85, 0.93, 0.87, 0.77, 0.74, 0.66, 0.66, 0.8, 0.88, 0.84, 0.71, 0.81],
  [0.76, 0.69, 0.67, 0.71, 0.75, 0.82, 0.77, 0.63, 0.72, 0.8, 0.81, 0.7, 0.66, 0.73, 0.83, 0.83],
  [0.97, 1.11, 1.18, 1.07, 0.81, 0.81, 0.85, 0.85, 0.73, 0.81, 0.81, 0.76, 0.7, 0.7, 0.83, 0.85],
  [1.07, 1.01, 1.13, 1.13, 1.12, 1.17, 1.19, 1.12, 1.07, 1.07, 0.98, 0.99, 0.92, 0.72, 0.75, 0.97],
  [1.29, 1.5, 1.49, 1.37, 1.1, 0.8, 1.15, 1.47, 1.62, 1.64, 1.58, 1.4, 1.3, 1.15, 0.9, 0.89],
  [0.81, 0.88, 0.98, 1.08, 1.11, 1.12, 1.14, 1.12, 1.07, 1.14, 1.19, 1.16, 1.12, 1.13, 0.99, 0.75],
  [1.15, 1.16, 1.04, 0.95, 0.9, 1.05, 1.18, 1.21, 1.12, 0.99, 0.97, 0.96, 0.83, 0.69, 0.9, 1.05],
  [0.51, 0.6, 0.6, 0.5, 0.55, 0.64, 0.77, 0.79, 0.75, 0.74, 0.67, 0.71, 0.71, 0.67, 0.6, 0.5],
  [0.61, 0.57, 0.54, 0.59, 0.56, 0.53, 0.61, 0.7, 0.8, 0.88, 0.87, 0.72, 0.58, 0.64, 0.72, 0.72],
  [0.85, 0.82, 0.69, 0.49, 0.48, 0.55, 0.54, 0.46, 0.5, 0.49, 0.43, 0.36, 0.38, 0.4, 0.59, 0.77],
  [0.68, 0.62, 0.53, 0.56, 0.57, 0.71, 0.77, 0.72, 0.64, 0.69, 0.75, 0.76, 0.68, 0.63, 0.64, 0.65],
];
// How far a boulder of this variant and turn (cos, sin) reaches towards world direction (dx, dz), at size 1.
export function reachToward(variant, c, s, dx, dz) {
  const row = REACH[variant] || REACH[0];
  const lx = c * dx + s * dz, lz = -s * dx + c * dz;
  let f = Math.atan2(lz, lx) / (2 * Math.PI) * 16;
  if (f < 0) f += 16;
  const i = Math.floor(f) % 16, t = f - Math.floor(f);
  return row[i] * (1 - t) + row[(i + 1) % 16] * t;
}
// The direction (its own frame, radians) a variant reaches furthest along, both ways: its long axis.
export function longAxis(variant) {
  const row = REACH[variant] || REACH[0];
  let best = 0, at = 0;
  for (let d = 0; d < 8; d++) { const both = row[d] + row[d + 8]; if (both > best) { best = both; at = d; } }
  return at / 16 * 2 * Math.PI;
}

// How far outside the nearest road's edge (x, z) is (negative: on it), and that road's half-width.
const EDGE = { d: 0, w: 0 };
export function roadEdge(x, z) {
  let d = 1e9, w = 0;
  const r = Math.hypot(x, z);
  if (r < 300) {
    for (const p of PATHS) {
      if (p === CAVE_PATH && !openingTerrain) continue;
      for (let i = 0; i + 1 < p.pts.length; i++) {
        const [ax, az] = p.pts[i], [bx, bz] = p.pts[i + 1];
        const e = Math.sqrt(segDist2(x, z, ax, az, bx, bz)) - p.w;
        if (e < d) { d = e; w = p.w; }
      }
    }
  }
  if (x < -10) {
    for (const road of ROADS) {
      if (x < road.x0 || x > road.x1 || z < road.z0 || z > road.z1) continue;
      const e = nearest(road, x, z).d - road.w;
      if (e < d) { d = e; w = road.w; }
    }
  }
  // (The roads out to the countries and the ways laid between everything, from the town's edge on: src/core/roads.js.)
  if (r > 70) {
    const rd = routeDist(x, z);
    if (rd.road && rd.d - rd.road.w < d) { d = rd.d - rd.road.w; w = rd.road.w; }
  }
  EDGE.d = d; EDGE.w = w;
  return EDGE;
}

// Nowhere a stone may lie: the town, the church's ground, the houses' plots, the cave, the places, the water, the cliff's face.
function barred(x, z) {
  if (x > 9200 && x < 10900 && cityIn(x, z) < 1.105) return true;
  if (x > 9100 && outskirtsYard(x, z)) return true;   // (nor in the Outwall's yards and grounds: src/core/outskirts.js)   // (nothing lies about in Phobos's streets: src/core/phobos-build.js dresses them; nor in its moat, under the water, nor on its lip)
  // (Nor on the castle's crag, among its wards and under its Keep: paved yards and bare rock, his. src/core/east.js CRAG.)
  if (x > 10700 && ((x - CASTLE_CRAG.x) / (CASTLE_CRAG.a + 20)) ** 2 + ((z - CASTLE_CRAG.z) / (CASTLE_CRAG.b + 20)) ** 2 < 1) return true;
  if (Math.hypot(x, z) < TOWN) return true;
  // (And the town's east end, built since on the ground the church stood on: the manor, the bakehouse and the herbalist's. A boulder
  // lay against the herbalist's wall, and stones in the manor's forecourt.)
  if (oldChurchGround(x, z) < 6) return true;
  if (churchSite(x, z) < 10) return true;
  for (const p of PLOTS) if (Math.max(Math.abs(x - p[0]) - p[2], Math.abs(z - p[1]) - p[3]) < 5) return true;
  if (openingTerrain && inCaveBox(x, z, 9)) return true;
  if (openingTerrain && onWay(x, z, 1.2)) return true;
  if (siteAt(x, z, 6)) return true;
  // (The Warrens' portal, its platform and the steps down from it, on the hillside: src/core/sites.js portalWall.)
  if ((x - PORTAL.x) ** 2 + (z - PORTAL.z) ** 2 < 18 ** 2) return true;
  for (const wt of WATERS) if ((x - wt.x) ** 2 + (z - wt.z) ** 2 < (wt.r + 4) ** 2) return true;
  if (Math.abs(x - CLIFF.x) < 16 && z > CLIFF.z0 && z < CLIFF.z1) return true;
  return false;
}

// The lie of the land at (x, z): height, steepness (0 flat), and the far map's snow and bare rock.
function lie(x, z) {
  const h = terrainHeight(x, z), g = 2;
  const dx = (terrainHeight(x + g, z) - terrainHeight(x - g, z)) / (2 * g), dz = (terrainHeight(x, z + g) - terrainHeight(x, z - g)) / (2 * g);
  const slope = 1 - 1 / Math.hypot(dx, 1, dz);
  const [snow, rock] = groundCover(x, z, h, slope * 3);
  return { h, slope, snow, rock, dx, dz };
}

// How stony each country is, over the scatter everywhere gets (src/core/lands.js COUNTRIES).
const STONY = { darkwood: 0.12, downs: 0.35, fen: 0.1, rustwood: 0.25, ashen: 0.6, barrow: 0.45, rimeholt: 0.45, gallows: 0.3, deepwood: 0.3, marches: 0.4, phobos: 0.5 };
const STONY_OF = COUNTRY_KEYS.map((k) => STONY[k] ?? 0.1);
const CW = new Float32Array(COUNTRY_KEYS.length);
function stony(x, z) {
  if (Math.hypot(x, z) < 1000) return 0.18;
  countryWeights(x, z, CW);
  let t = 0;
  for (let c = 0; c < CW.length; c++) t += CW[c] * STONY_OF[c];
  return t;
}

// How close a boulder's stone may come to a way's edge (or a flight of steps').
const KERB = 0.3;
// Whether a boulder at (x, z), turned (c, s), lies over a way or a flight of steps, going round its outline: or, with m, comes
// within m of one.
function rockOverWay(x, z, size, variant, c, s, m) {
  const row = REACH[variant], far = size * Math.max(...row);
  const e = roadEdge(x, z);
  if (e.d > far + KERB + m + 1) return false;
  for (let d = 0; d < 16; d++) {
    const t = d / 16 * 2 * Math.PI, r = row[d] * size, lx = Math.cos(t) * r, lz = Math.sin(t) * r;
    const px = x + c * lx - s * lz, pz = z + s * lx + c * lz;
    if (roadEdge(px, pz).d < KERB + m || nearFlight(px, pz, KERB + m)) return true;
  }
  return false;
}
// Which way is away from the nearest way at (x, z): the slope of the distance to it.
function awayFromWay(x, z) {
  const g = 0.6;
  const dx = roadEdge(x + g, z).d - roadEdge(x - g, z).d, dz = roadEdge(x, z + g).d - roadEdge(x, z - g).d, l = Math.hypot(dx, dz);
  return l > 1e-4 ? [dx / l, dz / l] : null;
}
// Where a boulder lying over a way goes: turned with its long side along the way, and rolled off the side it mostly lies on
// till its stone is just clear of the edge (a little further for some); if that side's no good (another way, a house's plot,
// water), the other side; failing both, a little smaller. { x, z, a, size } or null.
function clearOfWays(x, z, size0, variant, qi, qj) {
  const n0 = awayFromWay(x, z) || [Math.cos(hash2(qi + 5, qj - 9) * 6.2832), Math.sin(hash2(qi + 5, qj - 9) * 6.2832)];
  const flip = hash2(qi - 37, qj + 41) > 0.5 ? Math.PI : 0, wob = (hash2(qi + 43, qj - 47) - 0.5) * 0.3;
  const gap = hash2(qi - 53, qj + 59) ** 2 * 0.8;
  const e0 = roadEdge(x, z), across = e0.d + e0.w;
  for (let shrink = 0; shrink < 4; shrink++) {
    const size = size0 * 0.85 ** shrink;
    for (const side of [1, -1]) {
      // (The other side: from where it lies mirrored across the way.)
      let px = side > 0 ? x : x - n0[0] * 2 * across, pz = side > 0 ? z : z - n0[1] * 2 * across;
      for (let it = 0; it < 14; it++) {
        const n = awayFromWay(px, pz) || n0;
        const a = Math.atan2(n[0], -n[1]) - longAxis(variant) + flip + wob, c = Math.cos(a), s = Math.sin(a);
        if (!rockOverWay(px, pz, size, variant, c, s, gap)) {
          if (barred(px, pz) || huntEdge(px, pz) < 3) break;
          // (Off the east's cliffs, where it would hang in the air: a little further out.)
          if (!(px > 7000 && lie(px, pz).slope > 0.42)) return { x: px, z: pz, a, size };
          px += n[0] * 0.75; pz += n[1] * 0.75;
          continue;
        }
        // Roll it out by what its near side still lies over, from where its stone reaches towards the way.
        const reach = reachToward(variant, c, s, -n[0], -n[1]) * size, e = roadEdge(px, pz);
        const step = Math.max(0.25, reach + KERB + gap - e.d);
        px += n[0] * step; pz += n[1] * step;
      }
    }
  }
  return null;
}

// (The Redoubt under the Sill's gate, cut into the foot of the Sill's cliff: the ground before its steps kept clear. A boulder
// that lay there is rolled aside, out of the way, as one over a road is; never taken away. src/core/delve-redoubt.js.)
const GATE_CLEAR = 11;
function offGate(x, z, size) {
  const p = REDOUBT.portal, cx = p.x + Math.sin(p.yaw) * 6, cz = p.z + Math.cos(p.yaw) * 6, d = Math.hypot(x - cx, z - cz), need = GATE_CLEAR + size * 0.9;
  if (d >= need) return null;
  const nx = d > 0.01 ? (x - cx) / d : Math.cos(p.yaw), nz = d > 0.01 ? (z - cz) / d : -Math.sin(p.yaw);
  return [cx + nx * need, cz + nz * need];
}

// Where a round rock of radius r put down at (x, z) by a place (src/core/places.js PIECES.rock) lies, rolled off any way or
// flight of steps it would lie over, just clear of the edge: [x, z].
export function offWay(x, z, r) {
  for (let it = 0; it < 10; it++) {
    const e = roadEdge(x, z), need = r + KERB - e.d;
    if (need <= 0 && !nearFlight(x, z, r + KERB)) break;
    const n = awayFromWay(x, z);
    if (!n) break;
    const step = Math.max(0.25, need);
    x += n[0] * step; z += n[1] * step;
  }
  return [x, z];
}

const pickOf = (list, u) => list[Math.min(list.length - 1, Math.floor(u * list.length))];

// One cell's stone or boulder, or nothing. big: the boulder grid.
function rockInCell(i, j, big, out) {
  const cell = big ? BOULDER_CELL : STONE_CELL, s0 = big ? 211 : 17;
  const pick = hash2(i * 5 + s0, j * 3 - s0);
  if (pick > 0.92) return;
  const x = (i + 0.1 + 0.8 * hash2(i + 3 * s0, j - 41)) * cell, z = (j + 0.1 + 0.8 * hash2(i - 59, j + 2 * s0)) * cell;
  if (barred(x, z)) return;
  const e = roadEdge(x, z);
  // Not on a road, but for the odd stone of its gravel; boulders stand back from one, and out of a hunting ground's open
  // middle, where they'd hide what you're fighting (src/core/hunts.js).
  if (big && (e.d < 2 || huntEdge(x, z) < 3)) return;
  const on = e.d < -0.35;
  if (on && e.d < -e.w * 0.55) return;
  // (Nor on a flight of steps, nor against its cheeks or up its banks, a boulder well back: src/core/stairs.js.)
  if (e.d < 6 && nearFlight(x, z, big ? 6 : 2)) return;
  const L = lie(x, z);
  // (Nothing lies on the east's cliffs, the Chasm's walls and the basin's: it would hang in the air off them.)
  if (x > 7000 && L.slope > 0.42) return;
  const forest = forestAmount(x, z);
  // Outcrops: the land's stone comes up in patches.
  const clump = fbm(x * 0.017 + 5.3, z * 0.017 - 2.1, 2);
  const crop = 0.45 + 1.6 * sstep(0.42, 0.68, clump);
  const steep = sstep(0.12, 0.45, L.slope);
  const land = stony(x, z);
  let p;
  if (big) {
    p = (0.16 + land * 1.3 + 0.45 * forest + 0.9 * steep + 1.0 * L.rock + 0.9 * L.snow) * crop;
    p += e.d < 6 ? 0.08 : 0;
  } else {
    // A road's shoulder: stones all along it.
    const shoulder = on ? 0.2 : 1 - sstep(0.6, 3.4, e.d);
    // (And within an outcrop, in heaps round its boulders, with bare turf between.)
    const heap = 0.55 + 1.1 * sstep(0.38, 0.66, fbm(x * 0.07 - 1.7, z * 0.07 + 8.9, 2));
    p = (0.2 + land * 1.3 + 0.3 * forest + 0.5 * steep + 0.8 * L.rock + 0.4 * L.snow) * crop * heap + 1.2 * shoulder;
  }
  if (pick > Math.min(0.92, p)) return;
  // Stones lie in little heaps: up to six round the cell's point, more where there are more of them.
  if (!big) {
    const n = 1 + Math.floor(Math.min(5, p * 3.5) * hash2(i - 211, j + 307));
    for (let q = 0; q < n; q++) {
      const qa = hash2(i + q * 17, j - q * 31) * 6.2832, qr = q ? 0.35 + 1.1 * hash2(i - q * 7, j + q * 11) : 0;
      const sx = x + Math.cos(qa) * qr, sz = z + Math.sin(qa) * qr;
      const se = q ? roadEdge(sx, sz) : e;
      if (q && se.d < -se.w * 0.55) continue;
      const son = se.d < -0.35;
      stone(i * 7 + q * 3, j * 5 - q, sx, sz, q ? terrainHeight(sx, sz) : L.h, L.slope, son, out);
    }
    return;
  }
  // Boulders lie in groups: the big one, and up to four smaller ones round it, more where the land's stonier.
  let gx = x, gz = z;
  const md = Math.hypot(x - MOUNT.x, z - MOUNT.z), flank = md < MOUNT.R ? sstep(0.15, 0.55, 1 - md / MOUNT.R) : 0;
  const n = 1 + Math.floor(Math.min(flank > 0.25 ? 6 : 4, p * 4) * hash2(i - 211, j + 307));
  let lead = 0;
  for (let q = 0; q < n; q++) {
    const qi = i * 7 + q * 13, qj = j * 3 - q * 5;
    let bx = gx, bz = gz, bh = L.h, slope = L.slope;
    if (q) {
      const qa = hash2(qi + 17, qj - 31) * 6.2832, qr = lead * (1.3 + 1.6 * hash2(qi - 7, qj + 11));
      const ox = x + Math.cos(qa) * qr, oz = z + Math.sin(qa) * qr;
      if (barred(ox, oz) || roadEdge(ox, oz).d < 1.5) continue;
      // (Round the big one where it lies now, if it was rolled off a way; or where it would have been, if that's no place.)
      bx = gx + Math.cos(qa) * qr; bz = gz + Math.sin(qa) * qr;
      if (barred(bx, bz)) { bx = ox; bz = oz; }
      bh = terrainHeight(bx, bz);
    }
    const u = hash2(qi - 7, qj + 13), v = hash2(qi + 29, qj - 3);
    let a = hash2(qi + 101, qj + 7) * 6.2832;
    let variant;
    // In open snow and on bare rock: crags and slabs breaking out of it. On the steeps: slabs. In the woods and fields: round boulders.
    if ((L.snow > 0.4 || L.rock > 0.5 || land > 0.4) && u < 0.5) variant = pickOf(CRAG, v);
    else if ((steep > 0.5 && flank < 0.2) || u > 0.72) variant = pickOf(SLAB, v);
    else variant = pickOf(ROUND, v);
    // (On the Sorrowhorn, only its own rock broken out of the slope, never a field boulder: round and slab ones up there read
    // as grey clay lumps lying on it. Round 2, the owner.)
    if (flank > 0.25) variant = pickOf(CRAG, v);
    let size = 0.75 + 1.9 * hash2(qi + 61, qj + 67) ** 1.5;
    // Now and then a great one, out where the land's wild.
    if (!q && hash2(i - 97, j - 89) > 0.78 && (L.rock > 0.3 || L.snow > 0.3 || steep > 0.4 || forest > 0.5 || land > 0.1)) size *= 1.9 + 1.2 * hash2(i + 13, j - 5);
    // On the Sorrowhorn's flanks, crags of the mountain itself standing out of the slope, with scree round their feet.
    // (Not too great, nor too many: the mountain's own crags are its rock now, and a slope of great smooth stones reads as rubble.)
    if (!q && flank > 0.25 && steep > 0.25 && hash2(i + 71, j - 19) > 0.82) { variant = pickOf(CRAG, v); size = 1.8 + 1.4 * hash2(i - 3, j + 41); }
    else if (!q && flank > 0.25) size = Math.min(size, 1.8);
    if (q) size = Math.max(0.3, lead * (0.3 + 0.45 * hash2(qi + 61, qj + 67)));
    else lead = size;
    const tall = variant >= CRAG[0] ? (size > 2.9 ? 1.1 + 0.4 * hash2(qi + 3, qj + 77) : 0.8 + 0.45 * hash2(qi + 3, qj + 77)) : variant >= SLAB[0] ? 0.75 + 0.35 * hash2(qi + 3, qj + 77) : 0.75 + 0.3 * hash2(qi + 3, qj + 77);
    const og = offGate(bx, bz, size);
    if (og) { [bx, bz] = og; bh = terrainHeight(bx, bz); slope = lie(bx, bz).slope; }
    // Never across a road, a path or a flight of steps: one whose stone would lie over a way is turned to lie along it and
    // rolled off to its side, close by the edge, as if it had been levered out of the way when the road was laid.
    if (rockOverWay(bx, bz, size, variant, Math.cos(a), Math.sin(a), 0)) {
      const off = clearOfWays(bx, bz, size, variant, qi, qj);
      if (!off) continue;
      bx = off.x; bz = off.z; a = off.a; size = off.size;
      if (q) size = Math.min(size, lead);
      bh = terrainHeight(bx, bz);
      slope = lie(bx, bz).slope;
    }
    if (!q) { gx = bx; gz = bz; lead = size; }
    // Sunk into the ground, more on a slope, so the uphill side is buried and nothing floats; and never so high that the low side
    // of a big one stands clear of the ground, its earthy underside showing.
    const fr = size * 0.75, lo = Math.min(terrainHeight(bx + fr, bz), terrainHeight(bx - fr, bz), terrainHeight(bx, bz + fr), terrainHeight(bx, bz - fr));
    // (On the mountain, deeper: an outcrop's top, not a stone set down on it.)
    const y = Math.min(bh - size * tall * (0.2 + 0.3 * fenAt(bx, bz) + (flank > 0.25 ? 0.3 : 0)) - size * Math.min(0.9, slope * 2.2), lo - size * tall * (flank > 0.25 ? 0.35 : 0.1));
    out.push(bx, y, bz, size, Math.cos(a), Math.sin(a), tall, hash2(qi + 13, qj + 101), variant);
  }
}

// One small stone: on a road, a bit of its gravel; off it, anything up to a knee high.
function stone(i, j, x, z, h, slope, on, out) {
  const u = hash2(i - 7, j + 13), v = hash2(i + 29, j - 3), a = hash2(i + 101, j + 7) * 6.2832;
  const variant = u < 0.7 ? pickOf(ROUND, v) : pickOf(SLAB, v);
  const size = on ? 0.06 + 0.1 * hash2(i + 5, j + 9) : 0.14 + 0.55 * hash2(i + 5, j + 9) ** 1.7;
  // (A knee-high one by the road lies on its verge, not out on its stones: nudged back off the edge.)
  if (!on && size > 0.3) {
    const e = roadEdge(x, z), need = size * 1.1 - 0.1 - e.d;
    if (need > 0) {
      const n = awayFromWay(x, z);
      if (n) { x += n[0] * need; z += n[1] * need; h = terrainHeight(x, z); }
    }
  }
  const tall = variant >= SLAB[0] ? 0.7 + 0.4 * hash2(i + 3, j + 77) : 0.7 + 0.35 * hash2(i + 3, j + 77);
  const y = h - size * tall * (0.22 + 0.3 * fenAt(x, z)) - size * Math.min(0.9, slope * 2.2);
  out.push(x, y, z, size, Math.cos(a), Math.sin(a), tall, hash2(i + 13, j + 101), variant);
}

const FEN = COUNTRY_KEYS.indexOf('fen'), ASHEN = COUNTRY_KEYS.indexOf('ashen');
// How much (x, z) is the fen's: its stones lie half sunk in the mud.
function fenAt(x, z) {
  if (Math.hypot(x, z) < 1500) return 0;
  countryWeights(x, z, CW);
  return CW[FEN];
}

// A road's own bits: its gravel, the kerb stones along both edges, and tufts of grass where the verge meets it. Tried at points
// all over the cell, and each kept only where it belongs.
function roadBits(i, j, plants, out) {
  for (let q = 0; q < 12; q++) {
    const x = (i + hash2(i * 13 + q * 7, j - q * 3)) * STONE_CELL, z = (j + hash2(i - q * 11, j * 17 + q * 5)) * STONE_CELL;
    const e = roadEdge(x, z);
    if (e.d < 1.4 && nearFlight(x, z, 1.4)) continue;   // (a flight's swept, and edged in its own stone)
    const u = hash2(i + q * 29, j - q * 37), v = hash2(i - q * 41, j + q * 43), a = hash2(i + q * 3, j + q * 53) * 6.2832;
    if (e.d < -0.3 && e.d > -e.w * 0.9) {
      if (u > 0.7) continue;
      const variant = v < 0.75 ? pickOf(ROUND, v / 0.75) : pickOf(SLAB, (v - 0.75) / 0.25), size = 0.07 + 0.13 * hash2(i + q, j - q) ** 1.6;
      out.push(x, terrainHeight(x, z) - size * 0.15, z, size, Math.cos(a), Math.sin(a), 0.55 + 0.3 * u, 0.6 + 0.39 * v, variant);
    } else if (e.d >= -0.3 && e.d < 1.4) {
      if (u < 0.5) {
        const variant = v < 0.6 ? pickOf(ROUND, v / 0.6) : pickOf(SLAB, (v - 0.6) / 0.4), size = 0.15 + 0.38 * hash2(i - q, j + q) ** 1.4;
        out.push(x, terrainHeight(x, z) - size * 0.2, z, size, Math.cos(a), Math.sin(a), 0.65 + 0.35 * u, v, variant);
      } else if (u < 0.85 && plants) {
        out.push(x, terrainHeight(x, z) - 0.02, z, 0.45 + 0.4 * v, Math.cos(a), Math.sin(a), 0.8 + 0.5 * u, v, TUFT);
      }
    }
  }
}

// Whatever else lies in a stone cell: the fen's puddles and reeds, the woods' fallen logs, stumps and ferns, the meadow's tufts.
function debrisInCell(i, j, out) {
  const x = (i + 0.1 + 0.8 * hash2(i + 401, j - 77)) * STONE_CELL, z = (j + 0.1 + 0.8 * hash2(i - 83, j + 419)) * STONE_CELL;
  if (barred(x, z)) return;
  const e = roadEdge(x, z);
  const L = lie(x, z);
  const cold = L.snow > 0.35 || L.rock > 0.6;
  let fen = 0, ash = 0;
  if (Math.hypot(x, z) > 1500) { countryWeights(x, z, CW); fen = CW[FEN]; ash = CW[ASHEN]; }
  const plants = !cold && ash < 0.5;
  if (e.d < 4) roadBits(i, j, plants, out);
  if (e.d < 1.2 || cold) return;
  const forest = forestAmount(x, z);
  const u = hash2(i * 3 + 71, j * 7 - 13), v = hash2(i - 29, j * 5 + 3), a = hash2(i + 7, j - 61) * 6.2832;
  const h = L.h;
  const put = (variant, px, pz, py, size, tall, tone) => out.push(px, py, pz, size, Math.cos(a), Math.sin(a), tall, tone, variant);
  // A few round the cell's point.
  const some = (n, spread, f) => {
    for (let q = 0; q < n; q++) {
      const qa = hash2(i + q * 19, j - q * 23) * 6.2832, qr = q ? spread * (0.4 + 0.6 * hash2(i - q * 13, j + q * 29)) : 0;
      f(x + Math.cos(qa) * qr, z + Math.sin(qa) * qr, q);
    }
  };
  if (fen > 0.35) {
    // Standing water in the flats, reeds round it and everywhere wet, and the odd drowned stump or trunk.
    const reed = (px, pz, q, s) => put(REED[Math.floor(hash2(i + q * 5, j - q * 3) * 3)], px, pz, terrainHeight(px, pz) - 0.05, s * (0.75 + 0.5 * hash2(i + q, j)), 0.6 + 0.85 * hash2(i, j + q), hash2(i - q, j - q));
    if (L.slope < 0.03 && u < 0.16 * fen) {
      // A pool, and reeds standing round its edge, where reeds grow.
      const size = 1.4 + 2.4 * v;
      put(PUDDLE, x, z, h + 0.01, size, 1, v);
      const n = 3 + Math.floor(5 * hash2(i - 5, j + 9));
      for (let q = 0; q < n; q++) {
        const qa = (q + hash2(i + q, j - q) * 0.7) / n * 6.2832, qr = size * (1.0 + 0.3 * hash2(i - q * 3, j + q * 7));
        reed(x + Math.cos(qa) * qr, z + Math.sin(qa) * qr, q + 11, 1);
      }
      return;
    }
    // Elsewhere in beds, thick in some stretches and none in others.
    const bed = sstep(0.38, 0.62, fbm(x * 0.045 + 3.1, z * 0.045 - 1.3, 2));
    if (u < 0.62 * fen * (0.25 + 1.3 * bed)) {
      some(1 + Math.floor((2 + 3 * bed) * v), 1.6, (px, pz, q) => reed(px, pz, q, 1));
      return;
    }
    if (u > 0.965) { put(pickOf(STUMP, v), x, z, h - 0.12, 0.6 + 0.4 * v, 0.7 + 0.5 * u, v); return; }
    if (u > 0.94) { put(pickOf(LOG, v), x, z, h - 0.1, 0.7 + 0.5 * v, 1, v); return; }
  }
  // About a hunting ground (src/core/hunts.js), where the pines were thinned and the floor lies open: the stumps of what was
  // felled, and low cover over nearly all of it, rough grass in the glade and ferns with it under what's left standing.
  // Nothing of it stands over the knee.
  const glade = fen > 0.35 || !plants ? 1e9 : huntEdge(x, z);
  if (glade < 30) {
    const near = 1 - sstep(14, 30, glade);
    if (u < 0.08 * near) { put(pickOf(STUMP, v), x, z, h - 0.1 - L.slope * 0.4, 0.8 + 0.6 * v, 0.45 + 0.4 * hash2(i, j), v); return; }
    if (u < 0.9 * near) {
      const open = glade < 3;
      some(3 + Math.floor(4 * v), 1.7, (px, pz, q) => {
        if (q && roadEdge(px, pz).d < 0.4) return;
        if (!open && (q + i + j) % 2) put(FERN, px, pz, terrainHeight(px, pz) - 0.03, 0.7 + 0.6 * hash2(i + q, j - q), 0.8 + 0.4 * hash2(i - q, j), hash2(i + q, j + q));
        else put(TUFT, px, pz, terrainHeight(px, pz) - 0.02, 0.55 + 0.6 * hash2(i - q, j + q), 0.8 + 0.5 * hash2(i + q, j), hash2(i, j - q));
      });
      return;
    }
  }
  if (forest > 0.08 && ash < 0.5) {
    // The woods: fallen trunks, old stumps, ferns in the shade.
    if (u < 0.045 * forest) { put(pickOf(LOG, v), x, z, h - 0.08 - L.slope * 0.6, 0.8 + 0.7 * v, 1, v); return; }
    if (u < 0.11 * forest) { put(pickOf(STUMP, v), x, z, h - 0.1 - L.slope * 0.4, 0.8 + 0.6 * v, 0.7 + 0.6 * hash2(i, j), v); return; }
    if (u < Math.min(0.75, 0.9 * forest)) {
      some(1 + Math.floor(3 * v), 1.4, (px, pz, q) => put(FERN, px, pz, terrainHeight(px, pz) - 0.03, 0.7 + 0.6 * hash2(i + q, j - q), 0.8 + 0.4 * hash2(i - q, j), hash2(i + q, j + q)));
      return;
    }
  }
  // Rough tufts in the open grass.
  if (plants && u > 0.42) some(2 + Math.floor(5 * v), 1.5, (px, pz, q) => put(TUFT, px, pz, terrainHeight(px, pz) - 0.02, 0.55 + 0.6 * hash2(i - q, j + q), 0.8 + 0.5 * hash2(i + q, j), hash2(i, j - q)));
  // In the Ashen Waste, the black stumps of what burned.
  if (ash > 0.5 && u > 0.975) put(pickOf(STUMP, v), x, z, h - 0.1, 0.8 + 0.5 * v, 0.6 + 0.4 * u, 0.02 + 0.1 * v);
}


// The stones (or boulders) of cells [i0, i1) x [j0, j1), ROCK_FLOATS each: the same whichever square they're asked for in.
export function rocksInCells(i0, i1, j0, j1, big) {
  const out = [];
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) { rockInCell(i, j, big, out); if (!big) debrisInCell(i, j, out); }
  return new Float32Array(out);
}

// Stones within sreach and boulders within breach of (cx, cz).
export function rocksAround(cx, cz, sreach = STONE_REACH, breach = BOULDER_REACH) {
  const sc = STONE_CELL, bc = BOULDER_CELL;
  const stones = rocksInCells(Math.floor((cx - sreach) / sc), Math.ceil((cx + sreach) / sc), Math.floor((cz - sreach) / sc), Math.ceil((cz + sreach) / sc), false);
  const boulders = rocksInCells(Math.floor((cx - breach) / bc), Math.ceil((cx + breach) / bc), Math.floor((cz - breach) / bc), Math.ceil((cz + breach) / bc), true);
  return { stones, boulders };
}

// How wide a boulder is where you'd walk into it, or 0 for one you'd step over. (The mesh is about a unit round; see src/gfx/rocks.js.)
export const rockRadius = (size, tall, variant) => (variant >= ROCK_VARIANTS || size * tall < 0.55 ? 0 : size * (variant >= CRAG[0] ? 0.55 : variant >= SLAB[0] ? 0.9 : 0.78));
