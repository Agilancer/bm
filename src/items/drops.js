// What's on the ground, where it fell. This is the render thread's: the sim only says something died, and what's taken up
// goes to the pack. Everything hangs in the air, a small copy of the thing itself, slowly turning and glowing the colour of its rarity.
import { groundAt as terrainHeight } from '../core/interior.js';
import { GEMS, MATS, RARITIES, hands, makeRng, rollLoot, setFind } from './items.js';
import { inChurch } from '../core/church.js';
import { velscourGround } from '../core/velscour-ground.js';
import { caveFloorY, delveOf, inDungeon } from '../core/dungeon.js';
import { groundModelOf, partyDrops } from './partygear.js';
// The floor under a point: down a party dungeon its own (the land's height there is the hills a long way over it, and what
// fell there used to come to rest up in the air, out of reach), else the land's, a house's or the cathedral's.
export const floorUnder = (x, z, y) => (inDungeon(x, z) ? caveFloorY(x, z) : terrainHeight(x, z, y));

const MAX = 64;
const GRAB = 2.8;   // coins and orbs come to you, for walking near them: there's no stopping in a fight
const VACUUM = 0.18;  // seconds such a thing takes to fly to your waist, once it's started to come
const WAIST = 0.95;   // how far over your feet it flies to
// Epic and up (rarity 3+) stand under a pillar of light while they lie there, and come down with a deep bell, so you know it
// from across a fight. Its colour by rarity, a particle kind of the renderer's (16 + an element: arcane's violet, fire's
// amber); on Velscour's ground a pale one (bone), nothing like Tessariel's gold there: src/core/velscour-ground.js.
const BEACON_RARITY = 3, BEACON_EVERY = 0.11;
const BEACON_KIND = { 3: 16 + 2, 4: 16 + 0, 5: 16 + 2 }, BEACON_PLAIN = 16 + 7;
const REACH = 1.8;
const FALL = 0.55;
const TIP = { 1: 0.5, 2: 0.7, 3: -0.5 };   // how far along its length a sword's middle is from its fist. (A staff's fist is above its middle.)
const HOVER = 0.62;                        // the height of a thing's middle over the ground
const SPIN = 0.9;                          // radians a second
const BOB = 0.035;
const SCALE = { weapon: 0.5, shield: 0.55, armor: 0.72, robe: 0.8, skull: 1.5 };  // of the model. A suit's piece comes half a metre long: tools/gear/atlas.py
const BOARD_LIFT = 0.09;                   // a ridden shield's face stands this far off its grip

function groundNormal(x, z) {
  if (inDungeon(x, z)) return [0, 1, 0];
  const e = 0.3;
  const nx = terrainHeight(x - e, z) - terrainHeight(x + e, z), nz = terrainHeight(x, z - e) - terrainHeight(x, z + e), ny = 2 * e;
  const l = 1 / Math.hypot(nx, ny, nz);
  return [nx * l, ny * l, nz * l];
}

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// The shield being ridden: on the ground's slope, face down, its point the way it's going. (hx, hz): a unit heading.
export function boardPose(m, x, y, z, hx, hz, grounded) {
  const n = grounded ? groundNormal(x, z) : [0, 1, 0];
  const along = hx * n[0] + hz * n[2];
  const f = [hx - n[0] * along, -n[1] * along, hz - n[2] * along], l = 1 / Math.hypot(f[0], f[1], f[2]);
  const Y = [-f[0] * l, -f[1] * l, -f[2] * l], X = cross(Y, n);
  m.set([...X, 0, ...Y, 0, ...n, 0, x, y + BOARD_LIFT, z, 1]);
}

// What the dead leave to be made into something (items.js MATS): far more of it down in the catacombs, where they were
// buried in it, than out in the fields. kind as rollLoot has it: 5 the dead, 6 an ogre, 7 a caster, 8 a champion.
const MAT_ODDS = {
  deep: { 5: [['bone', 0.65, 1, 2], ['silk', 0.35, 1, 1], ['iron', 0.3, 1, 1], ['wax', 0.12, 1, 1], ['ember', 0.015, 1, 1]],
    6: [['bone', 1, 2, 3], ['iron', 0.6, 1, 2], ['ember', 0.15, 1, 1]],
    7: [['wax', 0.55, 1, 2], ['bone', 0.4, 1, 1], ['silk', 0.3, 1, 1], ['ember', 0.1, 1, 1]],
    8: [['bone', 1, 2, 2], ['iron', 0.7, 1, 2], ['silk', 0.4, 1, 2], ['ember', 0.35, 1, 1]] },
  out: { 5: [['bone', 0.3, 1, 1], ['iron', 0.08, 1, 1], ['ember', 0.005, 1, 1]],
    6: [['bone', 1, 1, 2], ['iron', 0.4, 1, 1], ['ember', 0.08, 1, 1]],
    7: [['wax', 0.35, 1, 1], ['bone', 0.3, 1, 1], ['ember', 0.05, 1, 1]],
    8: [['bone', 0.8, 1, 2], ['iron', 0.4, 1, 1], ['ember', 0.25, 1, 1]],
    20: [['iron', 1, 2, 4], ['bone', 1, 2, 3], ['ember', 1, 1, 2]], 21: [['iron', 1, 4, 6], ['silk', 1, 2, 3], ['ember', 1, 3, 4]],
    0: [['iron', 1, 2, 3], ['ember', 1, 1, 1]], 3: [['bone', 1, 3, 4], ['ember', 1, 2, 2]], 4: [['bone', 1, 3, 4], ['ember', 1, 1, 2]] },
};
// (And down Phobos's sewers, src/core/delve-sewers.js: drain caps grow on everything that dies there. The keepers want them.)
const CAP_ODDS = { 5: [0.55, 1, 2], 6: [0.8, 1, 2], 7: [0.8, 1, 2], 8: [1, 2, 3], 20: [1, 4, 6], 21: [1, 6, 8] };
export function capsOf(rng, kind) { const o = CAP_ODDS[kind]; return o && rng() < o[0] ? [{ type: 'mat', kind: 'cap', n: o[1] + Math.floor(rng() * (o[2] - o[1] + 1)), rarity: 0 }] : []; }
export function matsOf(rng, kind, deep) {
  const out = [];
  for (const [k, p, lo, hi] of (deep ? MAT_ODDS.deep[kind] : null) || MAT_ODDS.out[kind] || []) if (rng() < p) out.push({ type: 'mat', kind: k, n: lo + Math.floor(rng() * (hi - lo + 1)), rarity: 0 });
  return out;
}

export class Drops {
  constructor(renderer, audio) {
    this.renderer = renderer;
    this.audio = audio;
    this.list = [];
    renderer.ground = this.list;
    this.rng = makeRng((Math.random() * 4294967296) >>> 0);
  }

  clear() { this.list.length = 0; }

  // from: where it starts, in the air. It comes to rest at (x, z), about its middle.
  spawn(item, x, z, from) {
    if (this.list.length >= MAX) this.list.shift();
    const gem = item.type === 'gem';
    const d = {
      item, x, z, y: floorUnder(x, z, from?.[1]), from, t: 0, glintT: Math.random(), spin: Math.random() * 6.28, mat: new Float32Array(16),
      n: groundNormal(x, z), turn: 2.5 + Math.random() * 2.5,
    };
    if (gem) d.gem = GEMS[item.kind].color;
    else if (item.type === 'orb') { d.gem = item.kind === 'life' ? GEMS.ruby.color : (GEMS.sapphire || GEMS.ruby).color; d.auto = true; }
    else if (item.type === 'spell') d.gem = (GEMS.amethyst || GEMS.ruby).color;
    else if (item.type === 'gold') { d.coins = true; d.auto = true; }
    else if (item.type === 'mat') { d.stuff = item.kind; d.gem = MATS[item.kind].color; d.auto = true; }
    else if (item.type === 'hgear') Object.assign(d, groundModelOf(item), { glow: RARITIES[item.rarity].color });
    else {
      d.sword = item.base;
      d.glow = RARITIES[item.rarity].color;
      d.scale = SCALE[item.type];
      d.center = item.type === 'weapon' ? TIP[hands(item.base)] * d.scale : 0;
    }
    this.pose(d);
    this.list.push(d);
    return d;
  }

  // A death's worth, scattered about where it fell.
  fromKill(x, y, z, kind) {
    // The deeper and further out, the better it runs.
    setFind(y < -2 ? 2.4 : Math.hypot(x, z) > 150 ? 1.6 : 1);
    const orbs = [];
    if ((kind | 0) >= 2 && Math.random() < (this.low ? 0.45 : 0.2)) orbs.push({ type: 'orb', kind: 'life', rarity: 0 });
    if ((kind | 0) >= 2 && Math.random() < (this.dry ? 0.24 : 0.12)) orbs.push({ type: 'orb', kind: 'mana', rarity: 0 });
    // (And now and then something for your party, if you've one: src/items/partygear.js. party: main.js.)
    // (Never in Velscour's church: their gear is Tessariel's own. CLAUDE.md.)
    const theirs = inChurch(x, y + 1, z) ? [] : partyDrops(this.rng, kind | 0, this.party?.() || [], y < -2 ? 1.6 : 1);
    for (const item of [...rollLoot(this.rng, kind | 0), ...orbs, ...matsOf(this.rng, kind | 0, y < -6 && inChurch(x, y + 1, z)), ...(delveOf(x, z)?.sewer ? capsOf(this.rng, kind | 0) : []), ...theirs]) {
      // (A boss's hoard is a heap: it's thrown wider, so each thing in it can be seen and taken.)
      const a = Math.random() * 6.28, r = (kind | 0) >= 20 ? 1 + Math.random() * 2.6 : 0.7 + Math.random() * 0.8;
      this.spawn(item, x + Math.cos(a) * r, z + Math.sin(a) * r, [x, y + 1.1, z]);
    }
  }

  // Let go of by the player, a pace ahead.
  fromPlayer(item, x, y, z, yaw) {
    const a = yaw + (Math.random() - 0.5) * 0.7, r = 1 + Math.random() * 0.3;
    this.spawn(item, x + Math.sin(a) * r, z + Math.cos(a) * r, [x, y + 1.2, z]);
  }

  pose(d) {
    this.place(d);
    if (d.pull > 0) this.drawIn(d);
  }

  place(d) {
    const m = d.mat;
    const k = Math.min(d.t, 1);
    const arc = Math.sin(k * Math.PI) * 0.7;
    if (d.coins) {
      const c = Math.cos(d.spin), s = Math.sin(d.spin);
      m.set([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, d.from[0] + (d.x - d.from[0]) * k, d.from[1] + (d.y + 0.01 - d.from[1]) * k + arc, d.from[2] + (d.z - d.from[2]) * k, 1]);
      return;
    }
    if (d.gem) {
      // Hangs at knee height, turning, to catch the eye in the grass.
      const px = d.from[0] + (d.x - d.from[0]) * k, pz = d.from[2] + (d.z - d.from[2]) * k;
      const rest = d.y + 0.34 + Math.sin(d.spin * 1.7) * 0.025;
      const py = d.from[1] + (rest - d.from[1]) * k + arc;
      const c = Math.cos(d.spin), s = Math.sin(d.spin);
      m.set([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, px, py, pz, 1]);
      return;
    }
    // Upright, turning about its middle, which rises and falls a little. (tilt: tipped back that far as it turns, so its
    // front's seen from above, as a coat's must be: partygear.js groundModelOf.)
    const S = d.scale, c = Math.cos(d.spin), sn = Math.sin(d.spin);
    const rest = d.y + HOVER + Math.sin(d.spin * 1.7) * BOB;
    const px = d.from[0] + (d.x - d.from[0]) * k, pz = d.from[2] + (d.z - d.from[2]) * k;
    const py = d.from[1] + (rest - d.from[1]) * k + arc - d.center;
    if (d.tilt) {
      const ct = Math.cos(d.tilt) * S, st = Math.sin(d.tilt) * S;
      m.set([c * S, 0, -sn * S, 0, sn * st, ct, c * st, 0, sn * ct, -st, c * ct, 0, px, py, pz, 1]);
      return;
    }
    m.set([c * S, 0, -sn * S, 0, 0, S, 0, 0, sn * S, 0, c * S, 0, px, py, pz, 1]);
  }

  // On its way to you: drawn from where it hung to your waist, quicker as it comes, and smaller.
  drawIn(d) {
    const m = d.mat, k = Math.min(1, d.pull), e = k * k, sc = 1 - 0.55 * e;
    for (let i = 0; i < 11; i++) if (i % 4 !== 3) m[i] *= sc;
    m[12] += (this.wx - m[12]) * e; m[13] += (this.wy - m[13]) * e; m[14] += (this.wz - m[14]) * e;
  }

  // Moves what's still falling and glints what's down. Returns the nearest within reach of the player, or null.
  update(dt, px, py, pz) {
    let best = null, bestD = REACH;
    this.wx = px; this.wy = py + WAIST; this.wz = pz;
    for (const d of this.list) {
      if (d.t < 1) {
        d.t += dt / FALL;
        if (d.t >= 1) {
          if (d.coins) this.audio.play('coinLand', d.x, d.y, d.z, 0.5);
          else if (d.gem) this.audio.play('gemLand', d.x, d.y, d.z, 0.3, 1.1);
          else this.audio.play('land', d.x, d.y, d.z, 0.5, 1.7);
          this.renderer.emit(3, 4, d.x, d.y + 0.05, d.z, 0, 0.5, 0, 1, 0.15, 0.5, 0.04, 0.09, 0.4, 0.8);
          if (!d.auto && (d.item.rarity ?? 0) >= BEACON_RARITY) {
            d.beacon = velscourGround(d.x, d.z) ? BEACON_PLAIN : BEACON_KIND[Math.min(5, d.item.rarity)];
            d.beaconT = 0;
            this.audio.accent?.('beacon', d.x, d.y + 1, d.z, d.item.rarity >= 4 ? 1 : 0.75);
            this.renderer.emit(d.beacon, 40, d.x, d.y + 0.1, d.z, 0, 0.1, 0, 2.6, 1.5, 4, 0.016, 0.03, 0.4, 0.8);
          }
        }
        d.spin += dt * 2.5;
        this.pose(d);
      } else {
        d.spin += dt * (d.gem ? 1.3 : SPIN);
        // (Being drawn in: there in VACUUM seconds, and taken.)
        if (d.pull > 0) { d.pull += dt / VACUUM; this.pose(d); if (d.pull >= 1) (this.grabbed ||= []).push(d); continue; }
        this.pose(d);
        const dist = Math.hypot(d.x - px, d.z - pz);
        if (d.auto) { if (dist < GRAB && Math.abs(d.y - py) < 2.5) { d.pull = 1e-4; this.pose(d); } continue; }
        if (dist < bestD && Math.abs(d.y - py) < 2.5) { bestD = dist; best = d; }
        // (The pillar: a thread of motes rising from where it lies, four metres and more.)
        if (d.beacon && (d.beaconT -= dt) <= 0) {
          d.beaconT = BEACON_EVERY;
          this.renderer.emit(d.beacon, 3, d.x, d.y + 0.1, d.z, 0, 1, 0, 0.04, 2.6, 4.2, 0.02, 0.045, 0.9, 1.4);
        }
      }
      // The rarer it is, the more often it catches the light.
      d.glintT -= dt;
      if (d.glintT <= 0 && d.t >= 1) {
        const rank = d.item.rarity ?? 1;
        d.glintT = 1.7 - rank * 0.35 + Math.random() * 0.6;
        this.renderer.emit(2, 1 + rank, d.x, d.y + (d.gem ? 0.34 : HOVER), d.z, 0, 1, 0, 1.8, 0.1, 0.5, 0.004, 0.008, 0.15, 0.35);
      }
    }
    if (this.grabbed?.length) { for (const d of this.grabbed) { this.onGrab?.(d); this.take(d); } this.grabbed.length = 0; }
    return best;
  }

  take(d) {
    const i = this.list.indexOf(d);
    if (i < 0) return;
    this.list.splice(i, 1);
    // What it is, by its sound: coin, a life or mana orb, a scroll, a gem or a stone, a robe, a skull, a staff or a shield.
    const t = d.item.type;
    const bank = d.coins ? 'coin' : t === 'orb' ? 'orb' : t === 'spell' ? 'scroll' : d.gem ? 'gem' : t === 'robe' ? 'takeRobe' : t === 'skull' ? 'takeThing' : 'takeGear';
    this.audio.play(bank, null, 0, 0, d.coins ? 0.45 : t === 'orb' ? 0.5 : d.gem ? 0.4 : 0.7, t === 'orb' && d.item.kind === 'mana' ? 1.15 : 1, false);
  }
}
