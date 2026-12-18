// Spells on the sim's side: the hands, the mana, everything in the air and on the ground, and what it does to whoever is there.
// Each tick it writes what's alive as a list of shapes (FX in spells.js) into the snapshot, for src/gfx/spellfx.js to draw.
import { CUE, EV, FX_FLOATS, FX_START, H, INPUT, MAX_FX, SPELL_PALETTE, WEAPONS } from '../core/layout.js';
import { velscourGround } from '../core/velscour-ground.js';
import { SHIELD_FACE_POINT, shieldRise, shieldX, shieldY } from '../core/shield-pose.js';
import { EYE } from './player.js';
import { struck } from './ragdoll.js';
import { CALM_AFTER, CALM_REGEN, DRY_BITE, STAFF_GIVE, ELEM, FX, MANA_REGEN, MAX_MANA, REACH, REGEN_HOLD, SPELLS } from './spells.js';
import { DMG_FIELDS, effectiveAll } from './skills.js';
import { STAFFS2 } from '../items/staffs2.js';
import { STAFF_GRAND, STAFF_SHOTS, installStaffShots } from './staffshots.js';
import { BUFFS, installTreeSpells } from './treespells.js';
// The frame's shapes kept back from bursts for the marks and what comes after (stepBursts).
const BURST_SPARE = 160;

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hash = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
const smooth = (v) => { const t = clamp(v, 0, 1); return t * t * (3 - 2 * t); };
const SUFFIX = { R: 'r', L: 'l', both: 'both' };
const RESUME = 0.16;   // after a hold, the cast picks up this long past its hit
const TICK = 0.18;     // how often a held spell bites
const MOTE_O = { alpha: 0.85, light: 4, lightR: 2.5 };
const tmp = [0, 0, 0], out3 = [0, 0, 0], aimF = [0, 0, 0], aimE = [0, 0, 0], lockF = [0, 0, 0], lockE = [0, 0, 0];
// How far either side of the crosshair a staff's shot or a bolt finds a body by itself (Casting.aim): on a desk, and on a
// touch screen. Radians: 3.5 and 5.5 degrees.
export const AIM_DESK = 3.5 * Math.PI / 180, AIM_TOUCH = 5.5 * Math.PI / 180;
// What each staff fires, a spell's bolt from its head. It costs what the spell costs.
const STAFF_BOLT = { crystal_staff: 'frost', greenwood_staff: 'plague', skullhorn_staff: 'firebolt', gnarled_crook: 'lightning' };
// The eight elemental staffs fire these, not a spell. mana is the cost of a shot; the rest is each one's own, in land() and the zones.
const { FIRE, FROST, HEAL, DRAIN, VOID, POISON, SPIRIT, STONE } = ELEM;
const STAFF_SHOT = {
  vine_staff: { key: 'vine', elem: POISON, mana: 8, speed: 30, size: 0.16, dmg: 34, reach: 10, grab: 5 },
  wind_staff: { key: 'gale', elem: SPIRIT, mana: 10, dmg: 16, life: 5 },
  fire_staff: { key: 'comet', elem: FIRE, mana: 8, speed: 30, size: 0.42, dmg: 48, radius: 2.5, embers: 6 },
  ice_staff: { key: 'rime', elem: FROST, mana: 8, speed: 38, size: 0.2, dmg: 30, freeze: 1.4, spray: 8 },
  earth_staff: { key: 'boulder', elem: STONE, mana: 9, speed: 21, size: 0.42, dmg: 40, radius: 2.5, lift: 0.22, grav: 15, life: 6, bounces: 3 },
  dark_staff: { key: 'shade', elem: VOID, mana: 6, speed: 26, size: 0.3, dmg: 32, reach: 13, hops: 4, drink: 3 },
  death_staff: { key: 'doom', elem: DRAIN, mana: 8, speed: 44, size: 0.2, dmg: 62, fuse: 1.3, leaps: 2 },
  life_staff: { key: 'bloom', elem: HEAL, mana: 7, speed: 30, size: 0.24, dmg: 34, radius: 2.5, heal: 4 },
};
// A staff fights from far off, so it bites for far less than a blade up close: what a bolt's spell does, times this, times the staff's roll against a sword of 20.
const STAFF_BITE = 0.55, STAFF_MANA = 2, STAFF_THRIFT = 0.5, STAFF_BLAST = 2.5;   // (Raised when the swords went: this is the left click now, the thing you do between spells.)
const SPELL_BITE = 0.6;   // every spell against the quicker dying of the overhaul: a firebolt takes a zombie, ten take a knight
// The reactions (Casting.react): one element on what another has left on a body. Each body can be set off once every
// REACT_CD seconds, so a held beam's every bite doesn't. REACT_BONUS: what the blow that sets it off does more, by REACT.
export const REACT = { NONE: 0, THERMAL: 1, SUPER: 2, DETONATE: 3 };
export const REACT_CD = 1.5;
const REACT_BONUS = [1, 1.35, 1.25, 1];
const REACT_ARC = 6, REACT_ARC_SHARE = 0.4, REACT_STUN = 0.35, REACT_BLAST = 3.2, REACT_ROT = 8;
// Which, if any, this blow sets off: fire on the cold (frozen or chilled) is a Thermal Shock; lightning on the cold or the rot
// is a Superconduct; fire on the rot, a Detonate. A blow of next to nothing (a tick of a burn) sets off none. Marks the body.
export function reactionOf(elem, a, dmg, now) {
  if (!(dmg > 1) || now < (a.reactAt ?? -1e9)) return REACT.NONE;
  const cold = a.freeze > 0 || a.slow > 0;
  let r = REACT.NONE;
  if (elem === ELEM.FIRE && cold) r = REACT.THERMAL;
  else if (elem === ELEM.FIRE && a.rot > 0) r = REACT.DETONATE;
  else if (elem === ELEM.STORM && (cold || a.rot > 0)) r = REACT.SUPER;
  if (r) a.reactAt = now + REACT_CD;
  return r;
}
const STAFF_AHEAD = 0.85;   // how far along the head's ray a bolt starts, as a palm's does
// What hangs in the air of its own nature, and at the end of its reach stops there and hangs out its time (spend()).
const HANG = new Set(['lightning', 'orb', 'well', 'singularity']);

// The hands' camera is wider than the world's: this turns a slope from one into the slope under the same pixel in the other.
const WORLD_HALF_TAN = Math.tan(32 * Math.PI / 180);
const TO_WORLD = WORLD_HALF_TAN / Math.tan(38 * Math.PI / 180);

// (5 is a zombie or a caster, 6 the ogre.)
const chestOf = (k) => k.y + (k.crawling ? 0.35 : k.opts?.height ? k.opts.height * 0.6 : [1.25, 1.25, 0.55, 1.3, 1.4, 1.2, 1.9][k.kind]);
const radiusOf = (k) => k.opts?.radius ?? [0.55, 0.55, 1.15, 1.5, 1.7, 0.5, 0.8][k.kind];
const heightOf = (k) => (k.crawling ? 0.7 : k.opts?.height ?? [2, 2, 1.2, 2.2, 3.1, 1.9, 2.9][k.kind]);

// What a staff fires: the old twelve by their own tables, the new ones by the kind of shot their row names.
const SHOT_OF = Object.fromEntries(STAFFS2.map((s) => [s.id, s.shot]));
const OLD_SHOT = Object.fromEntries(Object.values(STAFF_SHOT).map((d) => [d.key, d]));
function staffShot(id) {
  if (STAFF_SHOT[id]) return STAFF_SHOT[id];
  if (STAFF_BOLT[id]) return SPELLS.find((d) => d.key === STAFF_BOLT[id]);
  const shot = SHOT_OF[id];
  if (STAFF_GRAND[id]) return { ...STAFF_SHOTS[shot], ...STAFF_GRAND[id] };
  return STAFF_SHOTS[shot] || OLD_SHOT[shot] || SPELLS.find((d) => d.key === shot) || SPELLS.find((d) => d.key === 'frost');
}

export class Casting {
  constructor(rigs) {
    this.rigs = rigs;
    this.data = new Float32Array(MAX_FX * FX_FLOATS);
    this.n = 0;
    this.castSeen = -1;
    // Every spell as it's cast: its row in SPELLS grown by the ranks and branches bought (setSkills; src/sim/skills.js).
    this.defs = effectiveAll(null);
    this.reset();
  }

  // What's been bought in the six trees, from the page (src/items/skillbook.js): { node id: rank }.
  setSkills(ranks) { this.defs = effectiveAll(ranks || null); }

  reset() {
    Object.assign(this, {
      waves: [], power: 1, maxMana: MAX_MANA, regen: 1, thrift: 0, leechT: 0, mana: MAX_MANA, state: 'idle', def: null, rig: null, clip: null, t: 0, fade: 1, fadeRate: 10, side: 'R', keep: false, lower: 0, armOnly: false, armLower: 0, asked: 0,
      gathered: false, charge: 0, held: 0, tickT: 0, fizzleT: 0, selected: 0, summonT: 0, launchT: 0, heldNow: false, flip: false,
      bolts: [], zones: [], bursts: [], missiles: [], spikes: [], blades: null, wisp: null,
      // clock: time as you live it (the world's own can be slowed: Stillness). cool: when each spell is ready again, by that clock.
      // buffs: what's on you, by name (BUFFS in src/sim/treespells.js): { t, life, def, ... }.
      clock: 0, regenAt: 0, spentAt: -99, cool: new Float32Array(SPELLS.length), buffs: {}, sparkN: 0, beamOn: null, beamT: 0, ramp: 0, font: 0,
    });
    this.aff = new Map();
  }

  get busy() { return this.state !== 'idle'; }
  // How far the sword arm alone has gone down, for a shield that stays up.
  get armDown() { return smooth(this.armLower); }
  // What a spell does to how fast its target runs: frozen stops, chilled drags.
  rate(k) { const a = this.aff.get(k); return !a || k.keeper ? 1 : a.freeze > 0 || a.stun > 0 ? 0 : a.slow > 0 ? 0.5 : 1; }
  // And to how fast you walk: slower with your hands up, faster with the wind at your back (Fleetfoot and the rest: haste()).
  get drag() {
    const hands = this.state === 'hold' || this.state === 'gather' ? 0.68 : this.state === 'idle' ? 1 : 0.85;
    return (this.buffs.haste?.def.slip ? 1 : hands) * (1 + this.haste());
  }

  affOf(k) {
    let a = this.aff.get(k);
    if (!a) { a = { burn: 0, freeze: 0, slow: 0, rot: 0, stun: 0, shock: 0, vx: 0, vz: 0, h: 0, vh: 0, tickT: 0, frozeT: 0 }; this.aff.set(k, a); }
    return a;
  }

  update(dt, tdt, input, sim) {
    this.n = 0;
    this.stepGhosts(tdt, input, sim);
    if (this.castSeen < 0) this.castSeen = input[INPUT.CAST_N];
    const tapped = input[INPUT.CAST_N] !== this.castSeen;
    this.castSeen = input[INPUT.CAST_N];
    // (A press made mid-swing waits for the swing, a moment.)
    this.asked = tapped ? 0.35 : Math.max(0, this.asked - dt);
    // (No spell learned yet: a staff's bolt is another matter. And none of yours while you're one of your party: heroplay.js.)
    const none = input[INPUT.SPELL] < 0 || !!sim.heroPlay?.on;
    if (none) this.asked = 0;
    const held = input[INPUT.CAST] > 0.5 && !none;
    this.selected = clamp(input[INPUT.SPELL] | 0, 0, SPELLS.length - 1);
    this.clock += dt;
    // Nothing comes back while a spell's held or for a moment after one's begun; once you've stopped spending, it comes fast.
    if (this.state === 'hold') { this.spentAt = this.clock; this.regenAt = Math.max(this.regenAt, this.clock + 0.6); }
    else if (this.clock >= this.regenAt) this.mana = Math.min(this.maxMana, this.mana + (this.clock - this.spentAt > CALM_AFTER ? Math.max(MANA_REGEN * 3, this.maxMana * CALM_REGEN) : MANA_REGEN) * this.regen * (1 + this.font) * dt);
    this.fizzleT -= dt;
    this.stepBuffs(dt, tdt, sim);
    this.stepHands(dt, held || this.asked > 0, held, sim);
    // (Stillness slows the world and not you: what you've cast keeps your time, not the world's.)
    const mine = this.buffs.still ? dt : tdt;
    this.stepBolts(mine, sim);
    this.stepZones(mine, sim);
    this.stepMissiles(mine, sim);
    this.stepSpikes(mine, sim);
    this.stepBlades(mine, sim);
    this.stepWisp(tdt, sim);
    this.stepAfflictions(tdt, sim);
    this.stepBursts(tdt);
  }

  write(snap) {
    snap[H.MANA] = this.mana; snap[H.MAX_MANA] = this.maxMana;
    snap[H.SPELL] = this.selected;
    snap[H.VM_LOWER] = smooth(this.lower);
    snap[H.SKULL_LOWER] = smooth(this.skullLower || 0);
    snap[H.CAST_HELD] = this.state === 'hold' ? this.def.elem + 1 : 0;
    snap[H.SPELL_RIG] = 0;
    if (this.rig) {
      this.rig.solve(this.rig.clips[this.clip], this.t, this.fade, snap, SPELL_PALETTE);
      snap[H.SPELL_RIG] = this.rig === this.rigs.attack ? 1 : 2;
    }
    snap[H.FX_N] = this.n;
    snap.set(this.data.subarray(0, this.n * FX_FLOATS), FX_START);
    // For the bar: how long till each spell is ready, and how much is left of whatever's on you.
    for (let i = 0; i < SPELLS.length; i++) snap[H.COOL + i] = Math.max(0, this.cool[i] - this.clock);
    for (let i = 0; i < BUFFS.length; i++) { const b = this.buffs[BUFFS[i]]; snap[H.BUFFS + i] = b ? Math.max(0.01, b.life - b.t) : 0; }
  }

  // One shape. alpha < 0 draws it over the hands, not behind them. `extra` is the shape's own: a beam's far width, a bolt's jaggedness.
  fx(shape, elem, x, y, z, size, ax = 0, ay = 1, az = 0, len = 0, alpha = 1, light = 0, lightR = 0, age = 0, seed = 0, extra = 0) {
    if (this.n >= MAX_FX) return;
    const d = this.data, o = this.n++ * FX_FLOATS;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = size;
    d[o + 4] = ax; d[o + 5] = ay; d[o + 6] = az; d[o + 7] = len;
    d[o + 8] = shape; d[o + 9] = elem; d[o + 10] = seed; d[o + 11] = age;
    d[o + 12] = alpha; d[o + 13] = light; d[o + 14] = lightR; d[o + 15] = extra;
  }

  // Something that runs its course and is gone: size goes from s0 to s1 over its life.
  burst(shape, elem, x, y, z, s0, s1, life, o = {}) {
    this.bursts.push({ shape, elem, x, y, z, s0, s1, life, age: -(o.delay || 0), ax: o.ax ?? 0, ay: o.ay ?? 1, az: o.az ?? 0, len: o.len ?? 0, alpha: o.alpha ?? 1, light: o.light ?? 0, lightR: o.lightR ?? 0, seed: Math.random(), extra: o.extra ?? 0, ease: o.ease ?? 2.2 });
  }

  stepBursts(dt) {
    const keep = [];
    for (const b of this.bursts) {
      b.age += dt;
      if (b.age < 0) { keep.push(b); continue; }   // (not begun yet: o.delay)
      const k = b.age / b.life;
      if (k >= 1) continue;
      const grow = 1 - (1 - k) ** b.ease;
      const a = (1 - k) ** 1.5;
      // (Puffs and sparks never take the last of the frame's room: what's drawn after them is the warnings on the ground,
      // src/sim/perils.js, and those must show. Past it they go on unseen.)
      if (this.n < MAX_FX - BURST_SPARE) this.fx(b.shape, b.elem, b.x, b.y, b.z, b.s0 + (b.s1 - b.s0) * grow, b.ax, b.ay, b.az, b.len, b.alpha * a, b.light * a, b.lightR, b.style || k, b.seed, b.extra);
      keep.push(b);
    }
    this.bursts = keep;
  }

  // ---- the hands ----

  clipName(prefix) { return `${prefix}_${SUFFIX[this.side]}`; }

  setClip(name, t, fadeRate) {
    if (this.rig && this.clip) { this.rig.capture(); this.fade = 0; this.fadeRate = fadeRate; } else this.fade = 1;
    this.clip = name; this.t = t;
  }

  begin(sim) {
    const def = this.defs[this.selected], p = sim.player;
    // Not ready yet (a cooldown), or not the mana for it.
    if (this.cool[def.i] > this.clock || this.mana < def.mana * this.cost()) {
      if (this.fizzleT <= 0) { sim.event(EV.SPELL_FIZZLE); this.fizzleT = 0.8; }
      return;
    }
    this.mana -= def.mana * this.cost();
    this.spentAt = this.clock; this.regenAt = this.clock + REGEN_HOLD;
    // (A spell that lasts isn't ready again until that long after it's over.)
    if (def.cd) this.cool[def.i] = this.clock + def.cd + (def.cast === 'buff' ? def.duration : 0);
    this.asked = 0;
    const swordHands = WEAPONS[p.weapon]?.hands || 0, shield = swordHands === 1 && p.hasShield;
    // A free hand beside a one-handed sword casts, and the sword stays up. With a shield on the other arm the sword goes away and the sword hand casts,
    // and the shield stays where it is. Otherwise whatever's held goes down.
    this.side = def.hands === 2 ? 'both' : swordHands === 1 && !shield ? 'L' : 'R';
    this.keep = def.hands === 1 && swordHands === 1 && !shield;
    this.armOnly = def.hands === 1 && shield;
    this.def = this.empowered(def);
    this.rig = this.rigs[def.rig];
    this.clip = null;
    this.setClip(this.clipName('cast'), 0, 10);
    this.state = 'wind';
    this.gathered = false; this.charge = 0; this.held = 0; this.tickT = 0; this.summonT = 0;
    // (One solve, so the palms are where they are from the first tick.)
    this.rig.solve(this.rig.clips[this.clip], 0, 1, this.data, 0);
    sim.event(EV.SPELL_CAST, def.elem, this.selected, p.x, p.y + EYE, p.z);
  }

  stepHands(dt, want, held, sim) {
    const p = sim.player;
    if (this.state === 'idle') {
      if (p.stance.shoots) this.stepStaff(sim);
      this.lower = Math.max(0, this.lower - dt * 3.2);
      this.skullLower = Math.max(0, (this.skullLower || 0) - dt * 3.2);
      this.armLower = Math.max(0, this.armLower - dt * 3.2);
      if (sim.unarmed) this.asked = 0;      // (No spells in Lisandra's cave, until you're out of it.)
      else if (want && !p.dead && !p.swinging && !p.guard && p.clip === p.stance.idle && sim.gameState === 0) this.begin(sim);
      if (this.state === 'idle') return;
    }
    const def = this.def;
    const clip = this.rig.clips[this.clip];
    this.lower = this.keep || this.armOnly ? Math.max(0, this.lower - dt * 5) : Math.min(1, this.lower + dt * 6);
    if (this.armOnly) this.armLower = Math.min(1, this.armLower + dt * 6);
    // The skull's hand is free of a one-handed spell, and only goes down for one that needs both.
    this.skullLower = def.hands === 2 ? Math.min(1, (this.skullLower || 0) + dt * 6) : Math.max(0, (this.skullLower || 0) - dt * 5);
    if (this.fade < 1) this.fade = Math.min(1, this.fade + dt * this.fadeRate);
    if (p.dead) { this.endCast(); return; }
    switch (this.state) {
      case 'wind':
        this.t += dt;
        this.palmGlow(def, smooth(this.t / clip.hit) * 0.55, sim);
        if (def.gather && !this.gathered && this.t >= clip.wind) { this.t = clip.wind; this.state = 'gather'; sim.event(EV.SPELL_CAST, def.elem, this.selected, p.x, p.y + EYE, p.z, 1); } else if (this.t >= clip.hit) {
          if (def.channel) {
            this.setClip(this.clipName('hold'), 0, 10);
            this.state = 'hold';
            this.channel(def, dt, sim, true);
          } else {
            this.fire(def, sim);
            this.state = 'out';
          }
        }
        break;
      case 'gather':
        this.charge += dt;
        this.palmGlow(def, 0.55 + 0.45 * Math.min(1, this.charge / def.gather), sim);
        // (Banked: a full gather waits in the hand a while.)
        if (this.charge >= def.gather + (def.bank || 0) || (!held && this.charge >= def.minGather)) { this.gathered = true; this.state = 'wind'; }
        break;
      case 'hold':
        this.t += dt;
        this.held += dt;
        // A full fan of missiles costs little to keep.
        this.mana = Math.max(0, this.mana - this.cost() * def.drain * dt * (def.cast === 'swarm' && this.waiting() >= def.max ? 0.15 : 1));
        // (Empowered: a held spell spends one of its strengthened casts every second and a half.)
        if (this.amped && (this.ampT -= dt) <= 0) { const m = this.buffs.might; if (m && m.charges > 0) { m.charges--; this.ampT = 1.5; } else { this.def = this.defs[def.i]; this.amped = false; } }
        if ((!held && this.held >= def.minHold) || this.mana <= 0) {
          this.setClip(this.clipName('cast'), this.rig.clips[this.clipName('cast')].hit + RESUME, 10);
          this.state = 'out';
        } else {
          this.palmGlow(def, 0.8, sim);
          this.channel(def, dt, sim, false);
        }
        break;
      default:
        this.t += dt;
        if (def.rig === 'raise') this.palmLift(def, clip, sim);
        if (this.t >= clip.dur) this.endCast();
    }
  }

  endCast() { this.state = 'idle'; this.rig = null; this.clip = null; this.def = null; this.beamOn = null; this.ramp = 0; }

  // What a cast costs of its listed mana: gear's thrift, and Empower's Clear Mind while a strengthened cast is left.
  cost() { const m = this.buffs.might; return (1 - this.thrift) * (1 - (m && m.charges > 0 ? m.def.surge || 0 : 0)); }

  // Empower: the next few spells bite harder. Each takes one of its casts as it begins.
  empowered(def) {
    const m = this.buffs.might;
    this.amped = false;
    if (!m || m.charges <= 0 || def.cast === 'buff' || !DMG_FIELDS.some((f) => typeof def[f] === 'number')) return def;
    m.charges--; this.amped = true; this.ampT = 1.5;
    const out = { ...def };
    for (const f of DMG_FIELDS) if (typeof out[f] === 'number') out[f] *= 1 + m.def.might;
    return out;
  }

  // Where a palm is on screen, as a point in the world this far along the ray under that pixel.
  palm(side, dist, sim, out) {
    if (sim.third) return this.bodyPalm(side, sim, out);
    const r = this.rig, p = sim.player, w = r.wt;
    let vx, vy, vz;
    if (side === 'both') {
      const a = r.index.get('palm_R') * 3, b = r.index.get('palm_L') * 3;
      vx = (w[a] + w[b]) / 2; vy = (w[a + 1] + w[b + 1]) / 2; vz = (w[a + 2] + w[b + 2]) / 2;
    } else {
      const a = r.index.get(`palm_${side}`) * 3;
      vx = w[a]; vy = w[a + 1]; vz = w[a + 2];
    }
    const d = Math.max(-vz, 0.05), sx = vx / d * TO_WORLD, sy = vy / d * TO_WORLD;
    const s = Math.sin(p.yaw), c = Math.cos(p.yaw), sp = Math.sin(p.pitch), cp = Math.cos(p.pitch);
    const x = -c * sx - s * sp * sy + s * cp, y = cp * sy + sp, z = s * sx - c * sp * sy + c * cp, L = dist / Math.hypot(x, y, z);
    out[0] = p.x + x * L; out[1] = p.y + EYE + y * L; out[2] = p.z + z * L;
    return out;
  }

  // In the third-person view a spell leaves the body you can see: the staff's head (it's what the right hand casts with), the
  // left palm, or between them for one that takes both.
  bodyPalm(side, sim, out) {
    const b = sim.body, R = sim.player.stance.shoots ? b.staffTip : b.palmR, L = b.palmL;
    if (side === 'both') { out[0] = (R[0] + L[0]) / 2; out[1] = (R[1] + L[1]) / 2; out[2] = (R[2] + L[2]) / 2; }
    else { const h = side === 'L' ? L : R; out[0] = h[0]; out[1] = h[1]; out[2] = h[2]; }
    return out;
  }

  // Where the crosshair's line starts: your eye, or in the third-person view the point beside it the camera looks along.
  eye(sim, out) {
    const p = sim.player;
    if (sim.third && sim.sight) { out[0] = sim.sight[0]; out[1] = sim.sight[1]; out[2] = sim.sight[2]; }
    else { out[0] = p.x; out[1] = p.y + EYE; out[2] = p.z; }
    return out;
  }

  // Use the staff tip's screen ray on foot, or the off-screen hand at the lower-right corner when surfing.
  staffOrigin(p, aspect, out, sim) {
    if (sim?.third) { const t = sim.body.staffTip; out[0] = t[0]; out[1] = t[1]; out[2] = t[2]; return out; }
    let sx, sy, eyeY = p.y + EYE;
    if (p.surfing) {
      const edge = 1.1 * WORLD_HALF_TAN;
      sx = edge * aspect;
      sy = -edge;
      eyeY -= p.surfLow + p.landKick;
    } else {
      const a = p.arms.tip * 3, w = p.arms.wt;
      const d = Math.max(-w[a + 2], 0.05);
      sx = w[a] / d * TO_WORLD;
      sy = w[a + 1] / d * TO_WORLD;
    }
    const s = Math.sin(p.yaw), c = Math.cos(p.yaw), sp = Math.sin(p.pitch), cp = Math.cos(p.pitch);
    const x = -c * sx - s * sp * sy + s * cp, y = cp * sy + sp, z = s * sx - c * sp * sy + c * cp, L = STAFF_AHEAD / Math.hypot(x, y, z);
    out[0] = p.x + x * L; out[1] = eyeY + y * L; out[2] = p.z + z * L;
    return out;
  }

  // A cast in the staff's arm: the head gathers light on the lift, and on the hit a bolt leaves it for what's under the crosshair.
  stepStaff(sim) {
    const p = sim.player;
    const t = p.clip === 'staff_cast' ? p.t : null;
    if (t === null) return;
    const id = WEAPONS[p.weapon].id, def = staffShot(id), info = p.rigs[3].clips.staff_cast;
    const from = this.staffOrigin(p, sim.input[INPUT.VIEW_ASPECT] || 16 / 9, out3, sim);
    if (t < info.hit) {
      const k = smooth(t / info.hit);
      this.fx(FX.FLARE, def.elem, from[0], from[1], from[2], 0.015 + 0.035 * k, 0, 1, 0, 0, -(0.2 + 0.5 * k), 0, 0, 0, 0.3);
      this.fx(FX.LIGHT, def.elem, from[0], from[1], from[2], 0, 0, 1, 0, 0, 1, 0.1 + 0.3 * k, 1.5);
      return;
    }
    if (p.fired) return;
    p.fired = true;
    this.castAt = sim.time; this.castN = (this.castN || 0) + 1;
    // (A staff is what you fight with between spells, and when there's no mana for one: it costs little.)
    const cost = (def.mana && !SPELLS.includes(def) ? def.mana * STAFF_THRIFT : STAFF_MANA) * (1 - this.thrift);
    // With no mana for it the shot still goes, for nothing and weaker (DRY_BITE): out of mana is never out of things to do.
    // And a staff shot doesn't count as spending, for how soon the mana comes back fast: it's what you do while it does.
    const dry = this.mana < cost;
    if (!dry) this.mana -= cost;
    // (Heard: a dry click under the shot, so you know it's the weak one. EV.CUE.)
    else sim.event(EV.CUE, CUE.DRY, from[0], from[1], from[2]);
    // The staff's head as it looses: a flash, a ring thrown off it, and its light on everything near.
    this.burst(FX.FLARE, def.elem, from[0], from[1], from[2], 0.12, 0.42, 0.16, { alpha: sim.third ? 1 : -1, light: 14, lightR: 7 });
    this.burst(FX.SHOCK, def.elem, from[0], from[1], from[2], 0.05, 0.4, 0.2, { alpha: sim.third ? 0.8 : -0.8, ease: 2.6 });
    this.star(def.elem, from[0], from[1], from[2], 5, 0.5, 0.14);
    this.charge = def.gather || 0;
    const k = STAFF_BITE * p.bite() * (dry ? DRY_BITE : 1);
    // (Every staff builds: what a hit gives back is always two more than the shot cost, and never less than STAFF_GIVE.)
    const give = Math.max(STAFF_GIVE, cost + 2);
    const scaled = { give };
    for (const f of def.scaled || []) scaled[f] = def[f] * k;
    if (def.key === 'gale') this.loose_gale({ ...def, dmg: def.dmg * k }, sim, from);
    else if (def.loose) this[`loose_${def.key}`]({ ...def, ...scaled, staff: true, dmg: def.dmg * k }, sim, [from[0], from[1], from[2]]);
    else this.cast_bolt({ ...def, ...scaled, staff: true, radius: Math.min(def.radius ?? STAFF_BLAST, STAFF_BLAST), dmg: def.dmg * k, lash: def.lash * k, dps: def.dps * k }, sim, [from[0], from[1], from[2]]);
    sim.event(EV.SPELL_CAST, def.elem, SPELLS.indexOf(def), p.x, p.y + EYE, p.z);
  }

  // The hands are lit from where they're drawn, which is further off than they look: this is that place.
  palmShading(side, sim, out) {
    if (sim.third) return this.bodyPalm(side === 'both' ? 'R' : side, sim, out);
    const r = this.rig, p = sim.player, w = r.wt, a = r.index.get(`palm_${side}`) * 3;
    const s = Math.sin(p.yaw), c = Math.cos(p.yaw), sp = Math.sin(p.pitch), cp = Math.cos(p.pitch);
    const px = w[a], py = w[a + 1], pz = -w[a + 2] + 0.03;
    out[0] = p.x - c * px - s * sp * py + s * cp * pz;
    out[1] = p.y + EYE + cp * py + sp * pz;
    out[2] = p.z + s * px - c * sp * py + c * cp * pz;
    return out;
  }

  palmGlow(def, k, sim) {
    const sides = this.side === 'both' ? ['R', 'L'] : [this.side];
    for (const side of sides) {
      this.palm(side, 0.85, sim, out3);
      const size = def.key === 'firebolt' ? 0.05 + 0.16 * k : 0.03 + 0.07 * k;
      this.fx(def.key === 'firebolt' ? FX.ORB : FX.FLARE, def.elem, out3[0], out3[1], out3[2], size, 0, 1, 0, 0, -(0.35 + 0.65 * k), 0, 0, 0, 0.3);
      this.palmShading(side, sim, out3);
      // (A palm turned to the eye shows all it lights, and the whole arm below it: it wants far less.)
      this.fx(FX.LIGHT, def.elem, out3[0], out3[1], out3[2], 0, 0, 1, 0, 0, 1, (0.5 + 1.3 * k) * (def.rig === 'raise' ? 0.08 : 0.12), 1.5);
    }
  }

  // Once a spell has been raised, what's left of it lifts off the palms and away.
  palmLift(def, clip, sim) {
    const after = this.t - clip.hit, fade = smooth(after / 0.06) * smooth((0.55 - after) / 0.3);
    if (fade <= 0) return;
    for (const side of this.side === 'both' ? ['R', 'L'] : [this.side]) {
      this.palm(side, 0.85, sim, out3);
      for (let i = 0; i < 7; i++) {
        const u = (after * 1.5 + i / 7) % 1, a = i * 2.4 + after * 5;
        this.fx(FX.FLARE, def.elem, out3[0] + Math.cos(a) * 0.03 * (1 + u), out3[1] + u * 0.3, out3[2] + Math.sin(a) * 0.03 * (1 + u), 0.035 * (1.2 - u), 0, 1, 0, 0, -fade * (1 - u), 0, 0, 0.5, i * 0.13);
      }
    }
  }

  // ---- looking at things ----

  forward(p, out) {
    const cp = Math.cos(p.pitch);
    out[0] = Math.sin(p.yaw) * cp; out[1] = Math.sin(p.pitch); out[2] = Math.cos(p.yaw) * cp;
    return out;
  }

  // How far a ray goes before the walls or the ground stop it.
  trace(sim, ox, oy, oz, dx, dy, dz, maxT) {
    const w = sim.world;
    let end = maxT;
    const b = w.rayBoxes(ox, oy, oz, dx, dy, dz, maxT);
    if (b > 0 && b < end) end = b;
    const steps = Math.ceil(end / 0.5);
    let last = 0;
    for (let i = 1; i <= steps; i++) {
      const s = end * i / steps;
      if (oy + dy * s < w.height(ox + dx * s, oz + dz * s)) {
        let lo = last, hi = s;
        for (let j = 0; j < 5; j++) { const m = (lo + hi) / 2; if (oy + dy * m < w.height(ox + dx * m, oz + dz * m)) hi = m; else lo = m; }
        return lo;
      }
      last = s;
    }
    return end;
  }

  // The first body on a line. Spells miss nothing for being a shield's width off: they fly at a body's own shape, an upright capsule.
  foeOn(sim, ox, oy, oz, dx, dy, dz, len, rad, skip) {
    let best = null, bestT = len;
    const xz2 = dx * dx + dz * dz;
    for (const k of sim.foes) {
      if (k.dead || (skip && skip.has(k))) continue;
      const R = radiusOf(k) + rad;
      const fx = k.x - ox, fz = k.z - oz;
      let t = xz2 > 1e-6 ? clamp((fx * dx + fz * dz) / xz2, 0, len) : 0;
      const cx = ox + dx * t - k.x, cz = oz + dz * t - k.z, c2 = cx * cx + cz * cz;
      if (c2 > R * R) continue;
      if (xz2 > 1e-6) t = Math.max(0, t - Math.sqrt((R * R - c2) / xz2));
      const y = oy + dy * t;
      if (y < k.y - rad - 0.1 || y > k.y + heightOf(k) + rad) continue;
      if (t <= bestT) { bestT = t; best = k; }
    }
    return best ? { k: best, t: bestT } : null;
  }

  // The foe nearest the line of sight, within so many radians. (hostile: only what's turned on you, however near the line:
  // aim's assist, which mustn't wake a sleeping jelly or monster (aggro false: a jelly is always `hostile`), nor a knight
  // minding his own business.)
  lockOn(sim, range, angle, hostile = false) {
    const p = sim.player, f = this.forward(p, lockF), e = this.eye(sim, lockE), ey = p.y + EYE;
    let best = null, bestA = angle;
    for (const k of sim.foes) {
      if (k.dead) continue;
      const dx = k.x - e[0], dy = chestOf(k) - e[1], dz = k.z - e[2], d = Math.hypot(dx, dy, dz);
      if (d > range || d < 0.01) continue;
      const a = Math.acos(clamp((dx * f[0] + dy * f[1] + dz * f[2]) / d, -1, 1));
      // A knight who hasn't turned on you isn't sought out, unless you're looking right at him.
      if (hostile ? !k.hostile || k.aggro === false : !k.hostile && a > 0.08) continue;
      if (a < bestA && sim.world.sees(p.x, ey, p.z, k.x, chestOf(k), k.z)) { bestA = a; best = k; }
    }
    return best;
  }

  nearestFoe(sim, x, y, z, range, skip) {
    let best = null, bestD = range;
    for (const k of sim.foes) {
      if (k.dead || !k.hostile || (skip && skip.has(k))) continue;
      const d = Math.hypot(k.x - x, chestOf(k) - y, k.z - z);
      if (d < bestD && sim.world.sees(x, y, z, k.x, chestOf(k), k.z)) { bestD = d; best = k; }
    }
    return best;
  }

  // Where the crosshair lands, a little kindly: on a body if one's right there. assist (a staff's shot, a bolt thrown at one
  // body): kinder, AIM_DESK either side of the crosshair, AIM_TOUCH on a touch screen where a thumb aims, and within the reach;
  // but a body the crosshair is on is what's hit, never one beside it.
  aim(sim, range, out, assist = false) {
    const p = sim.player, f = this.forward(p, aimF), e = this.eye(sim, aimE);
    if (assist) {
      const t = this.trace(sim, e[0], e[1], e[2], f[0], f[1], f[2], range);
      const on = this.foeOn(sim, e[0], e[1], e[2], f[0], f[1], f[2], t, 0, null);
      if (on && !on.k.keeper) { out[0] = e[0] + f[0] * on.t; out[1] = e[1] + f[1] * on.t; out[2] = e[2] + f[2] * on.t; return on.k; }
      const lock = this.lockOn(sim, Math.min(range, REACH), sim.touchAssist ? AIM_TOUCH : AIM_DESK, true);
      if (lock) { out[0] = lock.x; out[1] = chestOf(lock); out[2] = lock.z; return lock; }
      out[0] = e[0] + f[0] * t; out[1] = e[1] + f[1] * t; out[2] = e[2] + f[2] * t;
      return null;
    }
    const lock = this.lockOn(sim, range, 0.06);
    if (lock) { out[0] = lock.x; out[1] = chestOf(lock); out[2] = lock.z; return lock; }
    const t = this.trace(sim, e[0], e[1], e[2], f[0], f[1], f[2], range);
    out[0] = e[0] + f[0] * t; out[1] = e[1] + f[1] * t; out[2] = e[2] + f[2] * t;
    return null;
  }

  // Where the crosshair meets the ground, or the ground under the end of its reach.
  groundAim(sim, range, out) {
    this.aim(sim, range, out);
    out[1] = sim.world.height(out[0], out[2]);
    return out;
  }

  // ---- what they do to whoever's there ----

  // Returns whether that killed it.
  hurt(sim, k, dmg, elem, x, y, z, fromX, fromZ, poise = dmg * 0.7, kind = 'gash') {
    // (Nothing of yours harms Tessariel's town guard: src/sim/town-watch.js.)
    if (k.dead || k.keeper) return false;
    // A knight's raised shield takes most of a spell from the front.
    if (k.spellGuard) { const through = k.spellGuard(sim, fromX, fromZ, dmg); dmg *= through; poise *= through; }
    // (take: a set piece's own say in how much of this gets through, by where it came from and what it's made of: a
    // lancer's shield, a ward. src/sim/setpieces.js.)
    if (k.take) { const through = k.take(sim, fromX, fromZ, elem, dmg); dmg *= through; poise *= through; }
    // (A jelly's own make-up: amber shrugs off fire, pitch burns: src/sim/slimes.js SPECIES resist.)
    const res = k.sp?.resist?.[elem];
    if (res !== undefined) { dmg *= res; poise *= res; }
    const a = this.affOf(k);
    // (Charged, by a Spark or a Storm Seed: every spell finds it a little easier.)
    if (a.shock > 0) dmg *= 1.1;
    // Frozen, it takes half again; the first blow on something a Brittle nova froze does double.
    const iced = a.freeze > 0 ? (a.brittle ? 2 : 1.5) : 1;
    const shatter = a.freeze > 0 && a.brittle && dmg > 1;
    if (shatter) a.brittle = false;
    // What one element does to what another has left on it (reactionOf): its bonus is on this blow; what else it does, below.
    const react = this.reacting ? REACT.NONE : reactionOf(elem, a, dmg, sim.time);
    // (shrug: the share of it the body takes, less than all as a twin does while his brother's hurt worse: src/sim/dungeon.js.
    // Not `ward`: that's a wizard's or a necromancer's pane of light, a count of the blows it has left, and nought with none up.)
    const dealt = dmg * iced * REACT_BONUS[react] * SPELL_BITE * this.power * (1 + (this.buffs.still?.def.sight || 0)) * (k.shrug ?? 1);
    k.hp -= dealt;
    k.playerHitT = sim.time;     // (The player had a hand in it: src/sim/sim.worker.js, whose kill it is.)
    // (What struck it last, and a fight's own answer to being struck: src/sim/setpieces.js.)
    k.hitElem = elem;
    if (k.onSpell) k.onSpell(sim, dealt, elem, fromX, fromZ, x, z);
    // What a blow feels like: a white flash on what it struck, the view kicked a little, and for a heavy one or a kill the
    // world held for a twentieth of a second. (A held spell's bites are small, and don't stop anything.) The flash is each
    // body's own, so a blast that takes six lights all six; the kick and the hold are the view's, and come once for the lot.
    const heavy = dealt >= k.maxHp * 0.3 || dealt >= k.hp + dealt;
    if (dealt > 1 && sim.time > (a.flashAt || 0)) {
      a.flashAt = sim.time + 0.07;
      this.burst(FX.FLARE, ELEM.LIGHT, x, y, z, 0.16, heavy ? 0.62 : 0.34, heavy ? 0.1 : 0.07, { alpha: 0.9 });
    }
    if (dealt > 1 && sim.time > (this.flashT || 0)) {
      this.flashT = sim.time + 0.07;
      const far = Math.hypot(sim.player.x - x, sim.player.z - z);
      sim.player.trauma = Math.min(1, sim.player.trauma + (heavy ? 0.16 : 0.05) / (1 + far * 0.08));
      if (heavy && poise > 12 && sim.time > (this.stopAt || 0)) { this.stopAt = sim.time + 0.35; sim.hitStop?.(k.hp <= 0 ? 0.06 : 0.04); }
    }
    // Leech: a drink for each hit, but a held spell's ticks don't add up to a fountain.
    if (sim.time > this.leechT) { this.leechT = sim.time + 0.25; sim.player.drink(); }
    struck(k, sim, fromX, fromZ, poise);
    k.onHit(sim, kind, fromX, fromZ, poise);
    // (e: what it really took, for the number that leaps off it: src/ui/dmgnums.js. g: a reaction, and 8 for a blow that
    // shattered a brittle freeze or took a third of its life or the last of it, for the number to stand out.)
    sim.event(EV.SPELL_HIT, elem, x, y, z, dealt, sim.mobIndex ? sim.mobIndex(k) : -1, react | (shatter || (heavy && dealt > 4) ? 8 : 0));
    if (react) this.react(sim, k, a, react, dmg, x, y, z);
    // Lightning into something that bears a Storm Seed, or stands on one, leaps on from it (src/sim/treespells.js).
    if (elem === ELEM.STORM && !this.relaying) this.relay(sim, k, dmg);
    return k.dead || k.hp <= 0;
  }

  // What a reaction does past its bonus on the blow that set it off (REACT, reactionOf). Nothing it does sets off another.
  //   Thermal Shock   fire on the cold: the cold's gone in a burst of steam, and the struck one reels from it a moment.
  //                   (The reel matters: the first staff chills with every shot, so its Firebolts thaw what it chilled
  //                   at every turn, and without it that rotation was worse off than before: tools/setpieces/play.mjs at
  //                   the Wayhouse Dead won 2 in 11 against 6 in 9.)
  //   Superconduct    lightning through the cold or the rot: it arcs on to the two nearest within 6 paces, and the struck
  //                   one's held a moment.
  //   Detonate        fire in the rot: what was left of the rot goes up at once, a blast round it.
  react(sim, k, a, react, dmg, x, y, z) {
    this.reacting = true;
    try {
      if (react === REACT.THERMAL) {
        a.freeze = 0; a.slow = 0; a.brittle = false;
        this.stunFor(sim, k, REACT_STUN);
        const tall = heightOf(k);
        for (let i = 0; i < 4; i++) this.burst(FX.PUFF, ELEM.FROST, k.x + (Math.random() - 0.5) * 0.6, k.y + tall * (0.3 + i * 0.18), k.z + (Math.random() - 0.5) * 0.6, 0.3, 1.5, 0.9 + Math.random() * 0.4, { alpha: 0.6, ease: 2.4 });
        this.burst(FX.FLARE, ELEM.FIRE, x, y, z, 0.3, 1.1, 0.18, { light: 14, lightR: 6 });
      } else if (react === REACT.SUPER) {
        this.stunFor(sim, k, REACT_STUN);
        // (The two nearest, without a list: held in two variables.)
        let b1 = null, b2 = null, d1 = REACT_ARC, d2 = REACT_ARC;
        for (const f of sim.foes) {
          if (f === k || f.dead || !f.hostile || f.keeper) continue;
          const d = Math.hypot(f.x - k.x, f.z - k.z);
          if (d < d1) { b2 = b1; d2 = d1; b1 = f; d1 = d; } else if (d < d2) { b2 = f; d2 = d; }
        }
        if (b1) this.arcTo(sim, k, b1, dmg, x, y, z);
        if (b2) this.arcTo(sim, k, b2, dmg, x, y, z);
      } else if (react === REACT.DETONATE) {
        const left = a.rot;
        a.rot = 0;
        const c = chestOf(k);
        this.explode(sim, k.x, c, k.z, REACT_BLAST, left * REACT_ROT, ELEM.POISON, 5, 1);
        this.burst(FX.SHOCK, ELEM.FIRE, k.x, c, k.z, 0.4, REACT_BLAST * 1.2, 0.36, { alpha: 0.9, light: 18, lightR: 8 });
      }
    } finally { this.reacting = false; }
  }

  // A Superconduct's arc from k (struck at x, y, z) to f: a share of the blow, and a moment held.
  arcTo(sim, k, f, dmg, x, y, z) {
    const c = chestOf(f), L = Math.hypot(f.x - x, c - y, f.z - z) || 1;
    this.burst(FX.BOLT, ELEM.STORM, x, y, z, 0.3, 0.2, 0.22, { ax: (f.x - x) / L, ay: (c - y) / L, az: (f.z - z) / L, len: L, extra: 0.9, light: 10, lightR: 6 });
    this.hurt(sim, f, dmg * REACT_ARC_SHARE, ELEM.STORM, f.x, c, f.z, k.x, k.z, 10);
    this.stunFor(sim, f, REACT_STUN);
  }

  // Stopped where it stands: frozen (and so taking half again) or stunned. One rule for every spell that does it, so a fight
  // can be slowed by them and not held still. Which kind a spell's is, is the spell's own (the caller says), not its length:
  //   a stagger   the passing kind (a shard, a hailstone, a clap on the ear). Nothing on something already held for longer;
  //               within three seconds of the last stagger only what it has over that one's length lands.
  //   a hold      the kind a spell is cast for (Frost Nova, Deadwinter, a Ray held on, Vines, Thunderclap, Stasis, a Binding
  //               Rune). 35% as long within six seconds of the last hold's end.
  //   and either is 40% as long on the great ones (400 life and up).
  // Returns whether anything landed.
  holdFor(sim, f, secs, ice, hold = false) {
    // (Nor is the town guard stopped by anything of yours.)
    if (!(secs > 0) || f.dead || f.keeper) return false;
    const a = this.affOf(f), big = f.maxHp >= 400 ? 0.4 : 1, held = Math.max(a.freeze, a.stun);
    let s = secs * big;
    if (hold) {
      if ((a.thawAt ?? -1e9) > sim.time - 6) s *= 0.35;
      if (s <= held) return false;
      a.thawAt = sim.time + s;
    } else {
      const recent = (a.stagAt ?? -1e9) > sim.time - 3;
      if (recent) { const more = s - a.stagLen; if (more <= 0) return false; a.stagLen = s; s = more + held; } else a.stagLen = s;
      if (s <= held) return false;
      a.stagAt = sim.time + s;
    }
    if (ice) a.freeze = Math.max(a.freeze, s); else a.stun = Math.max(a.stun, s);
    return true;
  }
  stunFor(sim, f, secs, hold = false) { return this.holdFor(sim, f, secs, false, hold); }

  shove(k, vx, vz, up = 0) {
    if (k.keeper) return;
    const a = this.affOf(k);
    a.vx += vx; a.vz += vz;
    if (up > 0) a.vh = Math.max(a.vh, up);
  }

  // The shove made visible, after Bellmourn's shovewave.js: a see-through, rim-lit ghost of the shield leaves its face and flies out across
  // the shove's box, swelling to the box's width and fading at the far end.
  ghostShield(reach, half) {
    this.waves.push({ reach, half, t: 0, from: null, travel: null });
  }

  stepGhosts(tdt, input, sim) {
    const WAVE_TIME = 0.36;
    const p = sim.player;
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      if (w.from) w.t += tdt;
      else {
        if (!p.hasShield || p.hasSkull || p.surfing || p.dead) { this.waves.splice(i, 1); continue; }
        // Let the board rise into the view. A quick tap still launches on release.
        if (p.guard && p.blockHeld && p.shieldUp < 0.5) continue;
        const rise = shieldRise(p.shieldUp);
        const [x, y, z] = SHIELD_FACE_POINT;
        const sx = (x + shieldX(rise, input[INPUT.VIEW_ASPECT] || 16 / 9)) * TO_WORLD;
        const sy = (y + shieldY(rise)) * TO_WORLD;
        const s = Math.sin(p.yaw), c = Math.cos(p.yaw), sp = Math.sin(p.pitch), cp = Math.cos(p.pitch);
        w.from = [p.x - c * sx - s * sp * sy - s * cp * z, p.y + EYE + cp * sy - sp * z, p.z + s * sx - c * sp * sy - c * cp * z];
        const fx = s * cp, fy = sp, fz = c * cp;
        const distance = Math.max(-z + 0.05, this.trace(sim, p.x, p.y + EYE, p.z, fx, fy, fz, w.reach));
        w.travel = [p.x + fx * distance - w.from[0], p.y + EYE + fy * distance - w.from[1], p.z + fz * distance - w.from[2]];
        const length = Math.hypot(...w.travel);
        w.dir = w.travel.map((d) => d / length);
      }
      const k = Math.min(1, w.t / WAVE_TIME), e = 1 - (1 - k) * (1 - k);
      const a = 0.9 * (k < 0.15 ? 1 : ((1 - k) / 0.85) ** 1.6);
      const [x, y, z] = w.from, [dx, dy, dz] = w.travel;
      this.fx(FX.KITE, ELEM.SPIRIT, x + dx * e, y + dy * e, z + dz * e, 0.27 + (w.half - 0.27) * e, ...w.dir, 0, a, 8 * a, 6, k, 0);
      if (k >= 1) this.waves.splice(i, 1);
    }
  }

  // A blast: hurts and throws everything within radius, by how near it is.
  // The spikes of a burst: thin streaks thrown out every way from where it went off, gone in a blink. What makes a blast
  // read as a blow and not a glow.
  star(elem, x, y, z, n, len, life = 0.2) {
    for (let i = 0; i < n; i++) {
      const a = (i + Math.random()) / n * TAU, e = Math.random() * 1.3 - 0.35, c = Math.sqrt(Math.max(0, 1 - Math.min(1, e * e)));
      const L = len * (0.55 + Math.random() * 0.6);
      this.burst(FX.BEAM, elem, x, y, z, 0.05, 0.012, life * (0.7 + Math.random() * 0.6), { ax: Math.cos(a) * c, ay: clamp(e, -0.4, 1), az: Math.sin(a) * c, len: L, extra: 0.02, alpha: 1, ease: 1 });
    }
  }

  explode(sim, x, y, z, radius, dmg, elem, force, up = 0, skip = null) {
    const p = sim.player;
    for (const k of sim.foes) {
      if (k.dead || (skip && (skip === k || skip.has?.(k)))) continue;
      // Measured from a knight's width in, so a blast on the flank of something huge isn't a near miss.
      const dx = k.x - x, dz = k.z - z, d = Math.max(0, Math.hypot(dx, dz, chestOf(k) - y) - (radiusOf(k) - 0.55));
      if (d > radius + 0.55) continue;
      const f = clamp(1 - d / (radius + 0.55), 0.25, 1);
      this.hurt(sim, k, dmg * f, elem, k.x, chestOf(k), k.z, x, z, 60 * f, f > 0.55 ? 'puncture' : 'gash');
      const L = Math.hypot(dx, dz) || 1;
      this.shove(k, dx / L * force * f, dz / L * force * f, up * f);
    }
    const near = Math.hypot(p.x - x, p.y + EYE - y, p.z - z);
    p.trauma = Math.min(1, p.trauma + clamp(radius * 0.22 / (1 + near * 0.16), 0, 0.8));
    sim.event(EV.SPELL_BOOM, elem, x, y, z, radius);
    const R = radius;
    this.burst(FX.FLARE, elem, x, y, z, R * 1.2, R * 2.2, 0.32, { alpha: 1.4, light: 26 + R * 8, lightR: R * 5 });
    this.burst(FX.ORB, elem, x, y, z, R * 0.45, R * 0.95, 0.42, { alpha: 1.1, ease: 3 });
    this.star(elem, x, y, z, 7 + Math.min(7, Math.round(R * 2)), R * 1.25, 0.2);
    this.burst(FX.SHOCK, elem, x, y, z, R * 0.3, R * 1.3, 0.48, { alpha: 0.9, ease: 3.2 });
    this.burst(FX.RING, elem, x, sim.world.height(x, z), z, R * 0.3, R * 1.5, 0.62, { alpha: 1, ease: 2.6 });
    this.burst(FX.DISC, elem, x, sim.world.height(x, z), z, R * 0.7, R * 0.9, 2.2, { alpha: 0.9, ease: 6 });
    for (let i = 0; i < 4; i++) {
      const a = Math.random() * TAU, r = Math.random() * R * 0.4;
      this.burst(FX.PUFF, elem, x + Math.cos(a) * r, y + Math.random() * R * 0.3, z + Math.sin(a) * r, R * 0.35, R * 0.95, 1.1 + Math.random() * 0.5, { alpha: 0.55, ease: 2 });
    }
  }

  freezeFor(sim, f, secs, hold = false) { return this.holdFor(sim, f, secs, true, hold); }

  stepAfflictions(dt, sim) {
    for (const [k, a] of this.aff) {
      // (A body that's dead and still: forgotten, or every slime and lair monster ever touched stays in here for good.)
      if (k.dead && !(a.h > 0) && Math.abs(a.vx) + Math.abs(a.vz) <= 0.02) { this.aff.delete(k); continue; }
      // Thrown about: a slide on the ground and a flight off it. (Not an Elder God its fight is flying over the void: the
      // ground would take it back to the edge it flew from. src/sim/elder-fights.js.)
      if (k.free) { a.vx = 0; a.vz = 0; }
      if (Math.abs(a.vx) + Math.abs(a.vz) > 0.02) {
        out3[0] = k.x + a.vx * dt; out3[1] = 0; out3[2] = k.z + a.vz * dt;
        sim.world.resolve(out3, radiusOf(k), k.y + 0.2);
        k.x = out3[0]; k.z = out3[2];
        const drag = Math.max(0, 1 - 3.6 * dt);
        a.vx *= drag; a.vz *= drag;
      }
      if (a.vh !== 0 || a.h > 0) {
        a.h += a.vh * dt; a.vh -= 16 * dt;
        if (a.h <= 0) { a.h = 0; a.vh = 0; }
      }
      k.y += a.h;
      if (k.dead) { a.freeze = 0; a.slow = 0; a.rot = 0; a.stun = 0; a.shock = 0; }
      a.stun = Math.max(0, a.stun - dt);
      a.shock = Math.max(0, a.shock - dt);
      a.freeze = Math.max(0, a.freeze - dt);
      a.slow = Math.max(0, a.slow - dt);
      a.burn = Math.max(0, a.burn - dt);
      a.rot = Math.max(0, a.rot - dt);
      a.tickT -= dt;
      if (a.tickT <= 0 && (a.burn > 0 || a.rot > 0) && !k.dead) {
        a.tickT = 0.5;
        // (What's rotting burns twice as fast: dry rot.)
        if (a.burn > 0) this.hurt(sim, k, a.rot > 0 ? 7 : 3.5, ELEM.FIRE, k.x, chestOf(k), k.z, k.x, k.z, 0);
        if (a.rot > 0) this.hurt(sim, k, 2.5, ELEM.POISON, k.x, chestOf(k), k.z, k.x, k.z, 0);
      }
      const tall = heightOf(k), wide = radiusOf(k);
      if (a.burn > 0 && !k.dead) {
        for (let i = 0; i < 3; i++) this.fx(FX.FLAME, ELEM.FIRE, k.x + Math.cos(i * 2.1) * wide * 0.3, k.y + 0.1 + i * 0.3, k.z + Math.sin(i * 2.1) * wide * 0.3, tall * 0.85, 0, 1, 0, wide * 1.1, Math.min(1, a.burn * 2), i === 0 ? 8 : 0, 5, 0, k.id + i * 0.31);
      }
      if (a.freeze > 0) {
        a.frozeT += dt;
        const size = smooth(a.frozeT / 0.18) * smooth(a.freeze / 0.3);
        for (let i = 0; i < 9; i++) {
          const ang = i * 2.399 + k.id, r = wide * (0.5 + hash(i + k.id) * 0.45), y = tall * (0.05 + (i / 9) * 0.85);
          const ox = Math.cos(ang), oz = Math.sin(ang), L = 0.55 + hash(i * 3.1) * 0.5;
          this.fx(FX.ICE, ELEM.FROST, k.x + ox * r * 0.6, k.y + y - 0.15, k.z + oz * r * 0.6, 0.14 * size * L * 1.6, ox * 0.75, 0.66, oz * 0.75, L * size, 1, i === 0 ? 4 : 0, 4, 0, i * 0.37);
        }
      } else { a.frozeT = 0; a.brittle = false; }
      if (a.rot > 0 && !k.dead) this.fx(FX.PUFF, ELEM.POISON, k.x, k.y + tall * 0.55, k.z, tall * 0.65, 0, 1, 0, 0, 0.35, 0, 0, 0, k.id * 0.17);
      // Stunned: sparks wheel round its head. Charged: a flicker of lightning over it.
      if (a.stun > 0 && a.freeze <= 0 && !k.dead) for (let i = 0; i < 3; i++) { const g = sim.time * 5 + i * 2.094; this.fx(FX.FLARE, ELEM.STORM, k.x + Math.cos(g) * wide * 0.6, k.y + tall + 0.15, k.z + Math.sin(g) * wide * 0.6, 0.09, 0, 1, 0, 0, Math.min(1, a.stun * 3), 0, 0, 0.5, i * 0.3); }
      if (a.shock > 0 && !k.dead) { const g = hash(Math.floor(sim.time * 12) + k.id) * TAU; this.fx(FX.BOLT, ELEM.STORM, k.x, k.y + tall * 0.2, k.z, 0.2, Math.cos(g) * 0.3, 0.9, Math.sin(g) * 0.3, tall * 0.7, 0.55, 0, 0, 0, Math.floor(sim.time * 12) * 0.13 + k.id, 0.5); }
      if (a.slow > 0 && a.freeze <= 0 && !k.dead) this.fx(FX.RING, ELEM.FROST, k.x, k.y, k.z, wide * 1.6, 0, 1, 0, 0, 0.5, 0, 0, 0.3, k.id * 0.13);
    }
  }

  // ---- casting ----

  fire(def, sim) {
    // (When and where you last loosed a spell: what Old Gulper comes up under. src/sim/setpieces.js.)
    this.castAt = sim.time; this.castN = (this.castN || 0) + 1;
    this[`cast_${def.cast}`](def, sim);
    sim.event(EV.SPELL_LOOSE, def.elem, def.i, sim.player.x, sim.player.y + EYE, sim.player.z);
  }

  cast_bolt(def, sim, head = null) {
    const aim = [0, 0, 0], from = head || this.palm(this.side, 0.85, sim, [0, 0, 0]);
    // (leash: where your eyes were as it left, which it can go no further than REACH from.)
    const p = sim.player, leash = [p.x, p.y + EYE, p.z];
    // (A staff's shot, or a spell thrown at one body, is kindly aimed: aim's assist. A spread of them goes where you look.)
    this.aim(sim, 90, aim, !!def.staff || !(def.shards > 1));
    // (twin: a branch's second of the same, thrown wide of the first.)
    const n = def.shards || (def.twin ? 2 : 1), spread = def.spread ?? 0.16;
    for (let i = 0; i < n; i++) {
      let dx = aim[0] - from[0], dy = aim[1] - from[1], dz = aim[2] - from[2];
      const L = 1 / (Math.hypot(dx, dy, dz) || 1);
      dx *= L; dy *= L; dz *= L;
      if (n > 1) {
        // A fan, side by side across the view.
        const off = (i - (n - 1) / 2) * spread, px = -dz, pz = dx;
        dx += px * off + (Math.random() - 0.5) * 0.01; dy += (Math.random() - 0.5) * 0.02; dz += pz * off + (Math.random() - 0.5) * 0.01;
      }
      if (def.lift) dy += def.lift;
      const g = def.gather ? clamp(this.charge / def.gather, 0.2, 1) : 1;
      this.bolts.push({
        def, elem: def.elem, x: from[0], y: from[1], z: from[2], vx: dx * def.speed, vy: dy * def.speed, vz: dz * def.speed, age: 0,
        size: def.size * (def.gather ? 0.45 + 0.55 * g : 1), power: g, grav: def.grav || 0, through: def.pierce ? new Set() : null, seed: Math.random(), lashT: 0,
        maxAge: def.fuse || def.life || 3, leash,
      });
    }
    this.burst(FX.FLARE, def.elem, from[0], from[1], from[2], 0.09, head ? 0.18 : 0.26, head ? 0.1 : 0.14, { alpha: head ? -0.55 : -0.8 });
  }

  stepBolts(dt, sim) {
    if (!this.bolts.length) return;
    const keep = [];
    for (const b of this.bolts) {
      b.age += dt;
      // Hanging where its reach ran out (spend()), till its time's up, or till something walks into it.
      if (b.hung) {
        const [dx, dy, dz] = b.hung, foe = b.def.ghost ? null : this.foeOn(sim, b.x, b.y, b.z, dx, dy, dz, 0, b.size * 0.3, b.through);
        if ((foe && !b.through) || b.age > b.maxAge) { this.land(b, sim, foe ? foe.k : null, dx, dy, dz, !!foe); continue; }
        this.drawBolt(b, dx, dy, dz, 0, dt, sim);
        keep.push(b);
        continue;
      }
      b.vy -= b.grav * dt;
      const sp = Math.hypot(b.vx, b.vy, b.vz) || 1, dx = b.vx / sp, dy = b.vy / sp, dz = b.vz / sp, step = sp * dt;
      const end = this.trace(sim, b.x, b.y, b.z, dx, dy, dz, step);
      // (ghost: it goes through bodies as if they weren't there, and does its work its own way: the Frozen Orb.)
      const foe = b.def.ghost ? null : this.foeOn(sim, b.x, b.y, b.z, dx, dy, dz, end, b.size * 0.3, b.through);
      if (foe) {
        const x = b.x + dx * foe.t, y = b.y + dy * foe.t, z = b.z + dz * foe.t;
        if (!b.through) { b.x = x; b.y = y; b.z = z; this.land(b, sim, foe.k, dx, dy, dz); continue; }
        const def = b.def, first = b.through.size === 0;
        b.through.add(foe.k);
        this.hurt(sim, foe.k, def.dmg * (first && def.impale ? 1 + def.impale : 1), b.elem, x, y, z, b.x, b.z, 45, 'puncture');
        this.shove(foe.k, dx * 3.5, dz * 3.5);
        // What it leaves in each body it runs through: cold, ice, a wound, and splinters out to the sides.
        const a = this.affOf(foe.k);
        if (def.chill) a.slow = Math.max(a.slow, def.chill);
        if (def.freeze) this.freezeFor(sim, foe.k, def.freeze);
        if (def.bleed && first) a.rot = Math.max(a.rot, def.bleed);
        if (def.splinters) for (const side of [-1, 1]) this.bolts.push({ def: { ...def, key: 'thorns', dmg: def.dmg * 0.3, bleed: 0, pierce: false, splinters: 0 }, elem: b.elem, x: x - dz * side * (radiusOf(foe.k) + 0.4), y, z: z + dx * side * (radiusOf(foe.k) + 0.4), vx: (-dz * side + dx * 0.5) * 30, vy: 1, vz: (dx * side + dz * 0.5) * 30, age: 0, size: 0.2, power: 1, grav: 4, through: null, seed: Math.random(), lashT: 0, maxAge: 0.5 });
        sim.event(EV.SPELL_BOOM, b.elem, x, y, z, 0.6);
      }
      b.x += dx * end; b.y += dy * end; b.z += dz * end;
      if (end < step - 1e-4 || b.age > b.maxAge) { this.land(b, sim, null, dx, dy, dz, end < step - 1e-4); continue; }
      if (b.leash && Math.hypot(b.x - b.leash[0], b.y - b.leash[1], b.z - b.leash[2]) > REACH && this.spend(b, sim, dx, dy, dz)) continue;
      this.drawBolt(b, dx, dy, dz, sp, dt, sim);
      keep.push(b);
    }
    this.bolts = keep;
  }

  // A bolt of yours gone as far as it reaches. What hangs in the air of its nature (HANG) stops and hangs out its time; what's
  // thrown and falls drops where it is, and lands as it would; what ends with its time ends now, as it would then; the rest go
  // out in a puff, having struck nothing. Returns whether it's gone.
  spend(b, sim, dx, dy, dz) {
    if (HANG.has(b.def.key)) { b.leash = null; b.hung = [dx, dy, dz]; b.vx = 0; b.vy = 0; b.vz = 0; return false; }
    if (b.grav > 0) { b.leash = null; b.vx = 0; b.vz = 0; b.vy = Math.min(b.vy, 0); return false; }
    // (Its leash kept: a phoenix reborn out of its ring is no further on than this one got.)
    if (b.def.life || b.def.fuse) { this.land(b, sim, null, dx, dy, dz, false); return true; }
    this.burst(FX.PUFF, b.elem, b.x, b.y, b.z, b.size * 0.5, b.size * 2, 0.35, { alpha: 0.45 });
    this.burst(FX.FLARE, b.elem, b.x, b.y, b.z, b.size * 0.9, 0.04, 0.18, { alpha: 0.6 });
    return true;
  }

  drawBolt(b, dx, dy, dz, sp, dt, sim) {
    // Whatever it is, in flight it has a long thin streak of its own light behind it and a hard glint on its nose: it's
    // what the eye follows. (Not what hangs in the air: a ball of lightning, a well, an orb.)
    if (sp > 8 && b.def.key !== 'shade') {
      const flown = b.age * sp, big = Math.max(b.size, 0.14);
      this.fx(FX.TRAIL, b.elem, b.x, b.y, b.z, big * 0.3, -dx, -dy, -dz, Math.min(flown, 2.2 + big * 5), 0.85, 0, 0, 0, b.seed + 0.37);
      this.fx(FX.FLARE, b.elem, b.x, b.y, b.z, big * (b.def.shards ? 0.7 : 1.5 + 0.25 * Math.sin(b.age * 47)), 0, 1, 0, 0, b.def.shards ? 0.4 : 0.8, 0, 0, 0.5, b.seed + b.age * 2);
      this.fx(FX.LIGHT, b.elem, b.x, b.y, b.z, 0, 0, 1, 0, 0, 1, 7 + big * 14, 6);
    }
    const fly = this[`fly_${b.def.key}`];
    if (fly) { fly.call(this, b, dx, dy, dz, sp, dt, sim); return; }
    const { x, y, z, size, elem } = b, flown = b.age * sp, tail = Math.min(flown, 1);
    switch (b.def.key) {
      case 'vine': case 'bloom': case 'doom':
        this.fx(FX.ORB, elem, x, y, z, size, 0, 1, 0, 0, 1, 10, 7, 0, b.seed);
        this.fx(FX.TRAIL, elem, x, y, z, size * 0.7, -dx, -dy, -dz, Math.min(flown, tail * 2), 0.8, 0, 0, 0, b.seed);
        break;
      case 'shade':
        this.fx(FX.VORTEX, elem, x, y, z, size, 0, 1, 0, 0, 1, 8, 7, 0, b.seed);
        break;
      case 'boulder':
        this.fx(FX.ROCK, elem, x - dx * size, y - dy * size, z - dz * size, size, dx, dy, dz, size * 2, 1, 4, 5, 0.5, b.seed);
        break;
      case 'comet': case 'ember':
      case 'firebolt':
        this.fx(FX.ORB, elem, x, y, z, size, 0, 1, 0, 0, 1, 18 + 26 * b.power, 14, 0, b.seed);
        this.fx(FX.TRAIL, elem, x, y, z, size * 0.72, -dx, -dy, -dz, Math.min(flown, tail * (2.2 + size * 2.4)), 0.9, 0, 0, 0, b.seed);
        break;
      case 'frost':
        this.fx(FX.ICE, elem, x - dx * 0.45, y - dy * 0.45, z - dz * 0.45, 0.075, dx, dy, dz, 0.9, 1, 3, 5, 0, b.seed);
        this.fx(FX.TRAIL, elem, x, y, z, 0.1, -dx, -dy, -dz, Math.min(flown, tail * 1.8), 0.7, 0, 0, 0, b.seed);
        break;
      case 'lightning':
        this.fx(FX.ORB, elem, x, y, z, size * (0.92 + 0.14 * Math.sin(b.age * 31)), 0, 1, 0, 0, 1, 26, 15, 0, b.seed);
        b.lashT -= dt;
        for (let i = 0; i < 4; i++) {
          const a = hash(b.seed + Math.floor(b.age * 11) + i) * TAU, e = hash(i * 7.3 + Math.floor(b.age * 9)) * 2 - 1;
          const ax = Math.cos(a) * (1 - e * e) ** 0.5, ay = e, az = Math.sin(a) * (1 - e * e) ** 0.5;
          const t = this.trace(sim, x, y, z, ax, ay, az, 2.6 + hash(i + b.age) * 2);
          this.fx(FX.BOLT, elem, x, y, z, 0.35, ax, ay, az, t, 0.9, 0, 0, 0, b.seed + i + Math.floor(b.age * 14) * 0.17, 0.7);
        }
        if (b.lashT <= 0) {
          b.lashT = 0.35;
          for (const k of sim.foes) {
            if (k.dead) continue;
            const c = chestOf(k), d = Math.hypot(k.x - x, c - y, k.z - z);
            if (d > (b.def.lashReach || 7) || !k.hostile) continue;
            this.hurt(sim, k, b.def.lash, elem, k.x, c, k.z, x, z, 8);
            // (No lash to draw from a ball that's in its chest: a way with no length is no way, and NaN in the light.)
            if (d > 1e-4) this.burst(FX.BOLT, elem, x, y, z, 0.7, 0.7, 0.2, { ax: (k.x - x) / d, ay: (c - y) / d, az: (k.z - z) / d, len: d, extra: 1.1 });
          }
        }
        break;
      case 'lance':
        this.fx(FX.LANCE, elem, x - dx * 1.5, y - dy * 1.5, z - dz * 1.5, 0.06, dx, dy, dz, 1.9, 1, 3, 4, 0, b.seed);
        this.fx(FX.TRAIL, elem, x, y, z, 0.07, -dx, -dy, -dz, Math.min(flown, tail * 2.6), 0.6, 0, 0, 0, b.seed);
        break;
      case 'well':
        this.fx(FX.VORTEX, elem, x, y, z, size * 0.9, 0, 1, 0, 0, 1, 10, 9, 0, b.seed);
        break;
      default:   // the flask
        this.fx(FX.FLASK, elem, x - dx * 0.16, y - dy * 0.16, z - dz * 0.16, 0.085, Math.sin(b.age * 13), Math.cos(b.age * 13), 0.2, 0.32, 1, 4, 5, 0, b.seed);
        this.fx(FX.TRAIL, elem, x, y, z, 0.09, -dx, -dy, -dz, Math.min(flown, tail * 1.2), 0.55, 0, 0, 0, b.seed);
    }
  }

  land(b, sim, foe, dx = 0, dy = 0, dz = 0, struck = true) {
    const { x, y, z, elem, def } = b;
    // (Where your last bolt came down: what Old Gulper comes up under. src/sim/setpieces.js.)
    this.landAt = [x, z]; this.landN = (this.landN || 0) + 1;
    // (A staff's shot that found something: mana back for it. STAFF_GIVE in src/sim/spells.js.)
    if (def.staff && foe && !b.gave) {
      b.gave = true;
      const give = def.give ?? STAFF_GIVE;
      this.mana = Math.min(this.maxMana, this.mana + give);
      // (Seen: a cool mote of it where the shot struck, and the mana bar's answer, EV.CUE. On Velscour's ground a plain
      // pale one: nothing of Tessariel's blue there. src/core/velscour-ground.js.)
      this.burst(FX.FLARE, velscourGround(x, z) ? ELEM.BONE : ELEM.SPIRIT, x, y + 0.15, z, 0.08, 0.36, 0.22, MOTE_O);
      sim.event(EV.CUE, CUE.MOTE, x, y, z, give);
    }
    const hit = this[`hit_${def.key}`];
    if (hit) { hit.call(this, b, sim, foe, dx, dy, dz, struck); return; }
    switch (def.key) {
      case 'firebolt':
        this.explode(sim, x, y, z, def.radius * (0.55 + 0.45 * b.power), def.dmg * (0.3 + 0.7 * b.power), elem, 6 * b.power);
        if (foe && !def.staff) this.affOf(foe).burn = Math.max(this.affOf(foe).burn, def.burn ?? 3);
        if (def.embers && !def.staff) this.embers(b, foe, def.embers, def.dmg * 0.25 * b.power);
        break;
      case 'frost':
        if (foe) {
          // (Deep Chill's last rank: a shard into something already slowed stops it dead a moment.)
          const was = this.affOf(foe).slow > 0;
          this.hurt(sim, foe, def.dmg, elem, x, y, z, x - b.vx * 0.01, z - b.vz * 0.01, 14);
          this.affOf(foe).slow = Math.max(this.affOf(foe).slow, def.chill);
          if (def.snap && was) this.freezeFor(sim, foe, def.snap);
        }
        sim.event(EV.SPELL_BOOM, elem, x, y, z, 0.9);
        this.burst(FX.FLARE, elem, x, y, z, 0.5, 1, 0.16, { light: 10, lightR: 6 });
        this.burst(FX.SHOCK, elem, x, y, z, 0.2, 1.1, 0.26);
        for (let i = 0; i < 5; i++) {
          const a = Math.random() * TAU, e = Math.random();
          this.burst(FX.ICE, elem, x + Math.cos(a) * 0.1, y, z + Math.sin(a) * 0.1, 0.07, 0.01, 0.4, { ax: Math.cos(a), ay: e, az: Math.sin(a), len: 0.3 + e * 0.5 });
        }
        break;
      case 'lightning':
        this.explode(sim, x, y, z, def.radius, def.dmg, elem, 7);
        if (def.stun) for (const k of sim.foes) if (!k.dead && k.hostile && Math.hypot(k.x - x, chestOf(k) - y, k.z - z) < def.radius + radiusOf(k)) this.stunFor(sim, k, def.stun);
        for (let i = 0; i < 9; i++) {
          const a = i / 9 * TAU, ax = Math.cos(a), az = Math.sin(a), ay = (hash(i) - 0.4) * 0.8;
          this.burst(FX.BOLT, elem, x, y, z, 0.7, 0.7, 0.28 + hash(i + 3) * 0.2, { ax, ay, az, len: this.trace(sim, x, y, z, ax, ay, az, 6 + hash(i + 7) * 3), extra: 1 });
        }
        break;
      case 'lance':
        sim.event(EV.SPELL_BOOM, elem, x, y, z, 0.8);
        // It stays where it stuck, a good way into what stopped it.
        if (struck) this.zones.push({ kind: 'stuck', x: x - dx * 1.4, y: y - dy * 1.4, z: z - dz * 1.4, dx, dy, dz, t: 0, life: 5, seed: b.seed, quiver: 1 });
        break;
      case 'well': {
        const g = sim.world.height(x, z);
        this.zones.push({ kind: 'well', def, x, y: Math.max(y, g + 1.3), z, t: 0, life: def.duration, seed: b.seed });
        sim.event(EV.SPELL_LOOSE, elem, 16, x, y, z);
        break;
      }
      case 'vine': this.land_vine(b, sim, foe); break;
      case 'comet':
        this.explode(sim, x, y, z, def.radius, def.dmg, elem, 6, def.launch || 0);
        this.embers(b, foe, def.embers, def.dmg * 0.35);
        break;
      case 'ember':
        this.explode(sim, x, y, z, def.radius, def.dmg, elem, 2);
        for (const k of sim.foes) if (!k.dead && k.hostile && Math.hypot(k.x - x, chestOf(k) - y, k.z - z) < def.radius + radiusOf(k)) this.affOf(k).burn = Math.max(this.affOf(k).burn, 2.5);
        if (def.emberFire) this.zones.push({ kind: 'burning', x, y: sim.world.height(x, z), z, r: 1.3, t: 0, life: def.emberFire, seed: b.seed });
        break;
      case 'rime':
        if (foe) { this.hurt(sim, foe, def.dmg, elem, x, y, z, x, z, 20); this.freezeFor(sim, foe, def.freeze); }
        sim.event(EV.SPELL_BOOM, elem, x, y, z, 1.4);
        this.burst(FX.SHOCK, elem, x, y, z, 0.3, 2.2, 0.3, { light: 12, lightR: 7 });
        this.spray(b, foe, def.spray, (a, off) => this.bolts.push({ ...b, def: { ...def, key: 'frost', dmg: def.dmg * 0.45, chill: 3 }, leash: null, x: x + Math.cos(a) * off, y: y + 0.5, z: z + Math.sin(a) * off, vx: Math.cos(a) * 22, vy: 0, vz: Math.sin(a) * 22, age: 0, maxAge: 0.45 }));
        break;
      case 'boulder': {
        // (gain: Momentum, each bound harder than the last. part: a piece of one that broke, at half.)
        const hops = b.hops ?? def.bounces, bound = def.bounces - hops, hit = def.dmg * (1 + (def.gain || 0) * bound) * (b.part || 1);
        // (One boulder hurts a body once, however many times it bounds on it: the pieces of one that broke share what it's struck.)
        const struckBy = (b.struck ||= new Set()), R = def.radius * (b.part ? 0.7 : 1);
        const caught = sim.foes.filter((k) => !k.dead && !struckBy.has(k) && Math.hypot(k.x - x, k.z - z, chestOf(k) - y) - (radiusOf(k) - 0.55) <= R + 0.55);
        this.explode(sim, x, y, z, R, hit, elem, 6, 6, struckBy);
        for (const k of caught) struckBy.add(k);
        // Off the ground or a body it goes on, lower each time. A wall or the end of its time stops it.
        if (hops > 0 && struck && (foe || (dy < -0.2 && Math.abs(dy) > Math.hypot(dx, dz) * 0.3))) {
          const on = { ...b, y: y + 0.2, vx: b.vx * 0.85, vz: b.vz * 0.85, vy: Math.max(4, Math.abs(b.vy) * 0.65), hops: hops - 1, age: 0 };
          // Landslide: at its first bound it breaks into three, each going its own way.
          if (def.split && bound === 0 && !b.part) for (let i = 0; i < def.split; i++) { const t = (i - (def.split - 1) / 2) * 0.5, c = Math.cos(t), sn = Math.sin(t); this.bolts.push({ ...on, vx: on.vx * c - on.vz * sn, vz: on.vx * sn + on.vz * c, size: b.size * 0.6, part: 0.5, seed: Math.random() }); }
          else this.bolts.push(on);
        }
        break;
      }
      case 'shade':
        if (foe) this.shadeBite(sim, foe, def, x, y, z);
        sim.event(EV.SPELL_BOOM, elem, x, y, z, 0.8);
        this.zones.push({ kind: 'shade', def, x, y, z, t: 0, life: 6, seed: b.seed, k: null, left: def.hops, seen: new Set(foe ? [foe] : []) });
        break;
      case 'doom':
        sim.event(EV.SPELL_BOOM, elem, x, y, z, 0.7);
        if (foe) this.markDoom(foe, def, 0);
        break;
      case 'bloom': {
        for (const k of sim.foes) if (!k.dead && k.hostile && Math.hypot(k.x - x, chestOf(k) - y, k.z - z) < def.radius + radiusOf(k)) this.zones.push({ kind: 'mote', def, x: k.x, y: chestOf(k), z: k.z, t: 0, life: 5, seed: Math.random() });
        this.explode(sim, x, y, z, def.radius, def.dmg, elem, 3);
        break;
      }
      case 'plague': {
        const g = sim.world.height(x, z);
        if (foe) this.hurt(sim, foe, def.dmg, elem, x, y, z, x, z, 12);
        sim.event(EV.SPELL_BOOM, elem, x, y, z, 1.8);
        this.burst(FX.FLARE, elem, x, y, z, 0.7, 1.6, 0.2, { light: 12, lightR: 8 });
        this.zones.push({ kind: 'cloud', def, x, y: g, z, t: 0, life: def.duration, seed: b.seed, tickT: 0 });
        break;
      }
    }
  }

  // Embers out of a burst, each a small fire of its own where it comes down.
  embers(b, foe, n, dmg) {
    const { x, y, z, def } = b;
    this.spray(b, foe, n, (a, off) => this.bolts.push({ ...b, def: { ...def, key: 'ember', dmg, radius: 1.5, embers: 0 }, leash: null, through: null, x: x + Math.cos(a) * off, y: y + 0.4, z: z + Math.sin(a) * off, vx: Math.cos(a) * 7, vy: 7 + Math.random() * 3, vz: Math.sin(a) * 7, size: 0.16, grav: 18, age: 0, maxAge: 2 }));
  }

  // Things thrown out all round from a landing: clear of the body it struck, or the first thing they'd hit is that.
  spray(b, foe, n, make) {
    const off = foe ? radiusOf(foe) + 0.5 : 0.3, turn = Math.random() * TAU;
    for (let i = 0; i < n; i++) make(turn + i / n * TAU, off);
  }

  // Vines out of the ground where it landed, or out of whoever it struck, to everyone near: they're hurt and dragged in, and so is the one they're dragged to.
  land_vine(b, sim, foe) {
    const { x, y, z, def, elem } = b, g = sim.world.height(x, z), seen = new Set(foe ? [foe] : []), ties = [];
    if (foe) this.hurt(sim, foe, def.dmg, elem, x, y, z, x, z, 20);
    while (ties.length < def.grab) {
      const k = this.nearestFoe(sim, x, foe ? y : g + 1, z, def.reach, seen);
      if (!k) break;
      seen.add(k);
      ties.push({ k, bit: false, seed: Math.random() });
    }
    sim.event(EV.SPELL_BOOM, elem, x, y, z, 1.2);
    this.burst(FX.RING, elem, x, g + 0.05, z, 0.4, 2.4, 0.5);
    if (ties.length) this.zones.push({ kind: 'vines', def, x, y: foe ? y : g + 0.15, z, t: 0, life: def.root ? def.root + 0.2 : 1.1, anchor: foe, ties });
    // Bramble: they stay as a thicket where they came up, tearing at and slowing what's in it.
    if (def.bramble) this.zones.push({ kind: 'cloud', def: { ...def, radius: 3.6, duration: def.bramble, dps: def.dmg * 0.15, staff: true, bramble: 0, contagion: false }, x, y: g, z, t: 0, life: def.bramble, seed: b.seed, tickT: 0 });
  }

  zone_vines(z, dt, sim) {
    const def = z.def, e = def.elem;
    if (z.anchor && !z.anchor.dead) { z.x = z.anchor.x; z.y = chestOf(z.anchor); z.z = z.anchor.z; }
    const reach = smooth(z.t / 0.18), fade = 1 - smooth((z.t - z.life + 0.2) / 0.2);
    for (const t of z.ties) {
      const k = t.k, c = chestOf(k);
      if (reach >= 1 && !t.bit) { t.bit = true; this.hurt(sim, k, def.dmg, e, k.x, c, k.z, z.x, z.z, 30); if (def.strangle) this.affOf(k).rot = Math.max(this.affOf(k).rot, def.strangle); if (def.root) this.stunFor(sim, k, def.root, true); if (z.anchor) this.hurt(sim, z.anchor, def.dmg * 0.25, e, z.x, z.y, z.z, k.x, k.z, 0); }
      if (k.dead) continue;
      // The spell's vines come up under each and hold it where it stands; the staff's drag them together.
      if (def.root) {
        const g = sim.world.height(k.x, k.z), r = radiusOf(k) + 0.5;
        for (let i = 0; i < 3; i++) { const a = t.seed * 9 + i * 2.094; this.drawVine(e, k.x + Math.cos(a) * r, g, k.z + Math.sin(a) * r, k.x + Math.cos(a + 1.2) * 0.2, g + (c - g) * reach, k.z + Math.sin(a + 1.2) * 0.2, t.seed + i, z.t, fade); }
        continue;
      }
      const dx = z.x - k.x, dz = z.z - k.z, d = Math.hypot(dx, dz) || 1, stop = radiusOf(k) + (z.anchor ? radiusOf(z.anchor) : 0) + 0.3;
      if (reach >= 1 && d > stop) { const a = this.affOf(k), sp = Math.min(17, (d - stop) * 7); a.vx = dx / d * sp; a.vz = dz / d * sp; a.slow = Math.max(a.slow, 0.5); }
      this.drawVine(e, z.x, z.y, z.z, z.x + (k.x - z.x) * reach, z.y + (c - z.y) * reach, z.z + (k.z - z.z) * reach, t.seed, z.t, fade);
    }
  }

  // A wavering line, in short lengths.
  drawVine(e, x0, y0, z0, x1, y1, z1, seed, t, alpha) {
    const N = 7, L = Math.hypot(x1 - x0, y1 - y0, z1 - z0) || 1, sx = -(z1 - z0) / L, sz = (x1 - x0) / L;
    const at = (i, o) => {
      const u = i / N, w = Math.sin(u * Math.PI) * Math.min(0.45, L * 0.08) * Math.sin(u * 9 + seed * 20 + t * 9);
      o[0] = x0 + (x1 - x0) * u + sx * w; o[1] = y0 + (y1 - y0) * u + Math.sin(u * Math.PI) * 0.25; o[2] = z0 + (z1 - z0) * u + sz * w;
    };
    const a = [0, 0, 0], c = [0, 0, 0];
    at(0, a);
    for (let i = 1; i <= N; i++) {
      at(i, c);
      const dx = c[0] - a[0], dy = c[1] - a[1], dz = c[2] - a[2], l = Math.hypot(dx, dy, dz) || 1;
      this.fx(FX.BEAM, e, a[0], a[1], a[2], 0.06, dx / l, dy / l, dz / l, l, alpha, i === 4 ? 4 : 0, 4, 0, seed, 0.06);
      a[0] = c[0]; a[1] = c[1]; a[2] = c[2];
    }
  }

  // The wind staff's tornado leaves the head no bigger than a hand and comes down to the ground, growing as it goes.
  loose_gale(def, sim, from) {
    const aim = [0, 0, 0];
    this.aim(sim, 60, aim);
    const dx = aim[0] - sim.player.x, dz = aim[2] - sim.player.z, L = Math.hypot(dx, dz) || 1;
    this.zones.push({ kind: 'gale', def, x: from[0], y: from[1], z: from[2], dx: dx / L, dz: dz / L, t: 0, life: def.life, tickT: 0, seed: Math.random(), leash: [sim.player.x, sim.player.z] });
    this.burst(FX.FLARE, def.elem, from[0], from[1], from[2], 0.09, 0.2, 0.12, { alpha: -0.55 });
    sim.event(EV.SPELL_BOOM, def.elem, from[0], from[1], from[2], 0.5);
  }

  zone_gale(z, dt, sim) {
    const def = z.def, e = def.elem, grow = smooth(z.t / (def.life * 0.8)), R = 0.18 + 3 * grow, tall = 0.5 + 7.5 * grow, end = z.t > def.life - 0.35 ? (def.life - z.t) / 0.35 : 1;
    const sp = 8 - 4.5 * grow, step = sp * dt, gh = sim.world.height(z.x, z.z);
    z.y += (gh - z.y) * Math.min(1, 7 * dt);
    // (And at the end of your reach it goes no further: it turns where it stands till it's spent.)
    if (this.trace(sim, z.x, gh + 1, z.z, z.dx, 0, z.dz, step + 0.3) < step + 0.3) {
      // Round a wall, not through it.
      const t = z.dx, turn = hash(z.seed) > 0.5 ? 1 : -1; z.dx = -z.dz * turn; z.dz = t * turn;
    } else if (Math.hypot(z.x + z.dx * step - z.leash[0], z.z + z.dz * step - z.leash[1]) <= REACH) { z.x += z.dx * step; z.z += z.dz * step; }
    const rings = 9;
    for (let i = 0; i < rings; i++) {
      const u = i / (rings - 1), r = (0.12 + u ** 1.4 * 0.95) * R * end;
      const sway = Math.sin(z.t * 5 + u * 3 + z.seed * 9) * 0.22 * R * u;
      const cx = z.x + Math.cos(z.t * 3 + u * 4) * sway, cz = z.z + Math.sin(z.t * 3 + u * 4) * sway, cy = z.y + 0.05 + u * tall;
      this.fx(FX.RING, e, cx, cy, cz, r, 0, 1, 0, 0, 0.75 * end, 0, 0, 0.3, z.seed + i * 0.11 + z.t * 0.5);
      if (i % 2 === 0) this.fx(FX.VORTEX, e, cx, cy, cz, r * 0.95, 0, 1, 0, 0, 0.5 * end, i === 4 ? 9 * end : 0, 4 + R * 3, 0, z.seed + i * 0.17);
    }
    this.fx(FX.PUFF, e, z.x, z.y + 0.3, z.z, R * 1.2, 0, 1, 0, 0, 0.3 * end, 0, 0, 0, z.seed);
    z.tickT -= dt;
    const bite = z.tickT <= 0;
    if (bite) z.tickT = 0.25;
    for (const k of sim.foes) {
      if (k.dead || !k.hostile) continue;
      const dx = z.x - k.x, dz = z.z - k.z, d = Math.hypot(dx, dz) || 1, reach = R * 2 + 1 + radiusOf(k);
      if (d > reach) continue;
      // Drawn in and round, and off the ground once it's grown.
      const pull = (40 + 50 * grow) * dt;
      this.shove(k, (dx / d - dz / d * 0.9) * pull, (dz / d + dx / d * 0.9) * pull, d < R + radiusOf(k) && grow > 0.35 ? 2 + 4 * grow : 0);
      if (bite) this.hurt(sim, k, def.dmg * (0.35 + 0.65 * grow), e, k.x, chestOf(k), k.z, z.x, z.z, 6 + 10 * grow);
    }
  }

  shadeBite(sim, k, def, x, y, z) {
    this.hurt(sim, k, def.dmg, def.elem, x, y, z, x, z, 18);
    this.mana = Math.min(this.maxMana, this.mana + def.drink);
    this.burst(FX.SHOCK, def.elem, x, y, z, 0.2, 1.4, 0.3, { light: 8, lightR: 6 });
  }

  // From a landing it goes looking: to the nearest it hasn't bitten, and on, until there's no one left or it's done.
  zone_shade(z, dt, sim) {
    const def = z.def;
    if (!z.k || z.k.dead) {
      z.k = z.left > 0 ? this.nearestFoe(sim, z.x, z.y, z.z, def.reach, z.seen) : null;
      if (!z.k) return false;
    }
    const k = z.k, dx = k.x - z.x, dy = chestOf(k) - z.y, dz = k.z - z.z, d = Math.hypot(dx, dy, dz) || 1, step = 20 * dt;
    if (d <= step + radiusOf(k)) {
      this.shadeBite(sim, k, def, z.x, z.y, z.z);
      z.seen.add(k); z.k = null; z.left--;
    } else { z.x += dx / d * step; z.y += dy / d * step; z.z += dz / d * step; }
    this.fx(FX.VORTEX, def.elem, z.x, z.y, z.z, 0.4, 0, 1, 0, 0, 1, 10, 7, 0, z.seed);
    this.fx(FX.TRAIL, def.elem, z.x, z.y, z.z, 0.2, -dx / d, -dy / d, -dz / d, 1.2, 0.7, 0, 0, 0, z.seed);
  }

  markDoom(k, def, gen) {
    this.zones.push({ kind: 'doom', def, k, gen, t: 0, life: 99, seed: Math.random() });
  }

  // A mark over a foe, closing on it. When it's run, or they've died first, it falls: and a death sends it on.
  zone_doom(z, dt, sim) {
    const { def, k } = z, e = def.elem, u = clamp(z.t / def.fuse, 0, 1), c = chestOf(k);
    this.fx(FX.RUNE, e, k.x, k.y + 0.06, k.z, (radiusOf(k) + 0.7) * (1.6 - u * 0.7), 0, 1, 0, 0, 0.5 + u * 0.5, 3 + u * 8, 5, u, z.seed);
    this.fx(FX.ORB, e, k.x, k.y + heightOf(k) + 0.35, k.z, 0.12 + u * 0.12, 0, 1, 0, 0, 1, 0, 0, 0, z.seed);
    if (u < 1 && !k.dead) return;
    if (!k.dead) this.hurt(sim, k, def.dmg, e, k.x, c, k.z, k.x, k.z, 50, 'puncture');
    this.explode(sim, k.x, c, k.z, def.radius ?? 2, def.dmg * (def.blast ?? 0.25), e, 3, 0, k);
    this.burst(FX.COLUMN, e, k.x, k.y, k.z, 1.4, 2, 0.45, { len: 0.7, light: 16, lightR: 7 });
    if (k.dead && z.gen < def.leaps) {
      const seen = new Set([k]);
      for (let i = 0; i < 2; i++) {
        const n = this.nearestFoe(sim, k.x, c, k.z, 11, seen);
        if (!n) break;
        seen.add(n);
        const L = Math.hypot(n.x - k.x, chestOf(n) - c, n.z - k.z) || 1;
        this.burst(FX.BEAM, e, k.x, c, k.z, 0.1, 0.03, 0.3, { ax: (n.x - k.x) / L, ay: (chestOf(n) - c) / L, az: (n.z - k.z) / L, len: L, extra: 0.1 });
        this.markDoom(n, def, z.gen + 1);
      }
    }
    return false;
  }

  // A speck of green off a foe, home to you, where it heals.
  zone_mote(z, dt, sim) {
    const p = sim.player, dx = p.x - z.x, dy = p.y + EYE * 0.7 - z.y, dz = p.z - z.z, d = Math.hypot(dx, dy, dz) || 1, step = (9 + z.t * 22) * dt;
    if (d <= step + 0.3) {
      p.hp = Math.min(p.maxHp, p.hp + z.def.heal);
      this.burst(FX.RING, z.def.elem, p.x, p.y + 0.05, p.z, 0.3, 1.3, 0.35);
      return false;
    }
    z.x += dx / d * step; z.y += dy / d * step + Math.sin(z.t * 8 + z.seed * 9) * 0.02; z.z += dz / d * step;
    this.fx(FX.ORB, z.def.elem, z.x, z.y, z.z, 0.14, 0, 1, 0, 0, 1, 6, 4, 0, z.seed);
    this.fx(FX.TRAIL, z.def.elem, z.x, z.y, z.z, 0.1, -dx / d, -dy / d, -dz / d, 0.8, 0.6, 0, 0, 0, z.seed);
  }

  cast_heal(def, sim) {
    const p = sim.player;
    p.hp = Math.min(p.maxHp, p.hp + def.amount + 0.15 * p.maxHp);
    this.zones.push({ kind: 'mend', def, x: p.x, y: p.y, z: p.z, t: 0, life: 1.6, seed: Math.random() });
    // Lingering Mend: it goes on, a little at a time. Shared Light: your company's wounds too, and a burn for whatever's close.
    if (def.linger) this.buffs.renew = { t: 0, life: 6, def: { ...def, amount: def.linger, duration: 6, well: 0 } };
    if (def.shared) for (const h of sim.heroes || []) if (h.hired && !h.dead && Math.hypot(h.x - p.x, h.z - p.z) < 10) { h.hp = Math.min(h.maxHp, h.hp + def.amount + 0.15 * h.maxHp); this.burst(FX.RUNE, def.elem, h.x, h.y, h.z, 0.4, 1.4, 0.9, { alpha: 0.8 }); }
    if (def.radiant) {
      for (const k of sim.foes) if (!k.dead && k.hostile && Math.hypot(k.x - p.x, k.z - p.z) < 4 + radiusOf(k)) this.hurt(sim, k, def.radiant, ELEM.LIGHT, k.x, chestOf(k), k.z, p.x, p.z, 20);
      this.burst(FX.RING, ELEM.LIGHT, p.x, p.y + 0.1, p.z, 0.5, 4, 0.4, { light: 14, lightR: 8 });
    }
  }

  cast_wisp(def, sim) {
    const from = this.palm(this.side, 0.85, sim, [0, 0, 0]);
    this.wisp = { x: from[0], y: from[1], z: from[2], t: 0, life: def.duration, elem: def.elem, def, searT: 1 };
  }

  stepWisp(dt, sim) {
    const w = this.wisp;
    if (!w) return;
    w.t += dt;
    if (w.t > w.life) { this.wisp = null; return; }
    const p = sim.player, s = Math.sin(p.yaw), c = Math.cos(p.yaw);
    const tx = p.x + s * 1.2 - c * 0.85, ty = p.y + EYE + 0.5 + Math.sin(w.t * 1.7) * 0.12, tz = p.z + c * 1.2 + s * 0.85;
    const k = 1 - Math.exp(-dt * 3.2);
    w.x += (tx - w.x) * k; w.y += (ty - w.y) * k; w.z += (tz - w.z) * k;
    const fade = smooth((w.life - w.t) / 2) * smooth(w.t / 0.3), glow = w.def?.glow || 1;
    this.fx(FX.ORB, w.elem, w.x, w.y, w.z, 0.11 * fade * (0.8 + 0.2 * glow), 0, 1, 0, 0, fade, 13 * fade * glow, 16 * glow, 0, 0.7);
    this.fx(FX.FLARE, w.elem, w.x, w.y, w.z, 0.3 * fade * glow, 0, 1, 0, 0, 0.35 * fade, 0, 0, 0.5, 0.3);
    // Searing Light: it burns the nearest thing that means you harm, now and then.
    if (w.def?.sear && (w.searT -= dt) <= 0) {
      w.searT = 1.5;
      const k = this.nearestFoe(sim, w.x, w.y, w.z, 8);
      if (k) {
        const cy = chestOf(k), L = Math.hypot(k.x - w.x, cy - w.y, k.z - w.z) || 1;
        this.hurt(sim, k, w.def.sear, w.elem, k.x, cy, k.z, w.x, w.z, 6);
        this.burst(FX.BEAM, w.elem, w.x, w.y, w.z, 0.07, 0.02, 0.25, { ax: (k.x - w.x) / L, ay: (cy - w.y) / L, az: (k.z - w.z) / L, len: L, extra: 0.05, light: 6, lightR: 4 });
        this.burst(FX.FLARE, w.elem, k.x, cy, k.z, 0.2, 0.7, 0.2);
      }
    }
  }

  cast_wall(def, sim) {
    const c = this.groundAim(sim, def.range, [0, 0, 0]), p = sim.player;
    const s = Math.sin(p.yaw), co = Math.cos(p.yaw);
    this.zones.push({ kind: 'wall', def, x: c[0], y: c[1], z: c[2], rx: -co, rz: s, t: 0, life: def.duration, tickT: 0, seed: Math.random() });
    sim.event(EV.SPELL_BOOM, def.elem, c[0], c[1] + 0.4, c[2], 2.2);
    sim.event(EV.SPELL_ZONE, def.elem, def.i ?? SPELLS.indexOf(def), c[0], c[1] + 0.6, c[2], def.duration);
  }

  cast_cone(def, sim) {
    const p = sim.player, from = this.palm('both', 0.85, sim, [0, 0, 0]), f = this.forward(p, []);
    const ey = p.y + EYE;
    for (const k of sim.foes) {
      if (k.dead) continue;
      const dx = k.x - p.x, dy = chestOf(k) - ey, dz = k.z - p.z, d = Math.hypot(dx, dy, dz);
      if (d > def.range + radiusOf(k) || d < 0.01) continue;
      if (Math.acos(clamp((dx * f[0] + dy * f[1] + dz * f[2]) / d, -1, 1)) > def.angle + 0.12) continue;
      if (!sim.world.sees(p.x, ey, p.z, k.x, chestOf(k), k.z)) continue;
      this.hurt(sim, k, def.dmg, def.elem, k.x, chestOf(k), k.z, p.x, p.z, 90, 'puncture');
      const L = Math.hypot(dx, dz) || 1;
      this.shove(k, dx / L * def.force, dz / L * def.force, def.elem === ELEM.FROST ? 0 : 3);
      // What a cone leaves them with: stunned (Concussion), slowed (Cone of Cold), frozen if they were close (Flash Freeze).
      if (def.stun) this.stunFor(sim, k, def.stun);
      if (def.chill) this.affOf(k).slow = Math.max(this.affOf(k).slow, def.chill);
      if (def.flash && d < def.range * 0.5 + radiusOf(k)) this.freezeFor(sim, k, def.flash);
    }
    p.trauma = Math.min(1, p.trauma + 0.55);
    const reach = this.trace(sim, from[0], from[1], from[2], f[0], f[1], f[2], def.range);
    sim.event(EV.SPELL_BOOM, def.elem, from[0] + f[0] * reach * 0.7, from[1] + f[1] * reach * 0.7, from[2] + f[2] * reach * 0.7, 0.7);
    // A blast is a sheaf of jets thrown out through the cone, each its own length and a moment apart, with a front that
    // breaks out ahead of them: not one flat card flaring to a ring.
    {
      const style = def.elem === ELEM.FIRE ? 1 : def.elem === ELEM.FROST ? 2 : 3, spread = Math.tan(def.angle);
      const rl = Math.hypot(f[0], f[2]) || 1, rx = f[2] / rl, rz = -f[0] / rl, ux = -f[1] * f[0] / rl, uy = rl, uz = -f[1] * f[2] / rl;
      const jets = def.elem === ELEM.FROST ? 6 : 8;
      for (let i = 0; i < jets; i++) {
        const a = i * 2.39996 + hash(i + this.clock) * 0.8, rr = i ? Math.sqrt((i + 0.3) / jets) * spread * 0.92 : 0;
        const cx = Math.cos(a) * rr, cy = Math.sin(a) * rr * 0.75;
        let jx = f[0] + rx * cx + ux * cy, jy = f[1] + uy * cy, jz = f[2] + rz * cx + uz * cy;
        const jl = Math.hypot(jx, jy, jz); jx /= jl; jy /= jl; jz /= jl;
        const len = Math.min(reach * (0.62 + 0.38 * hash(i * 3.1 + this.clock)), this.trace(sim, from[0], from[1], from[2], jx, jy, jz, def.range));
        this.burst(FX.BEAM, def.elem, from[0], from[1], from[2], 0.04, 0.015, 0.2 + 0.1 * hash(i * 1.7), { ax: jx, ay: jy, az: jz, len, extra: 0.07 + len * 0.014, alpha: i ? 0.55 : 0.8, ease: 1 });
        this.bursts[this.bursts.length - 1].style = style;
      }
      if (def.elem !== ELEM.FROST) {
        // Force goes out as a front: three thin arcs of light, one after another, each further and wider than the last,
        // so the edge of the blast is something you see pass over what it strikes.
        for (let j = 0; j < 3; j++) {
          const at = reach * (0.4 + 0.3 * j), n = 5 + j * 2, half = spread * at * 0.8;
          for (let i = 0; i < n; i++) {
            const u = n > 1 ? i / (n - 1) * 2 - 1 : 0, bow = (1 - u * u) * 0.12 * at;
            this.burst(FX.FLARE, def.elem, from[0] + f[0] * (at + bow) + rx * u * half, from[1] + f[1] * (at + bow) + 0.1 * at * (1 - u * u), from[2] + f[2] * (at + bow) + rz * u * half,
              0.12, 0.3 + 0.08 * j, 0.14, { alpha: 0.75 - j * 0.12, delay: 0.03 + j * 0.06 });
          }
        }
      } else {
        // Cold goes out as a low bank of mist along the ground it crosses, with the shards above it (below).
        for (let i = 0; i < 6; i++) {
          const at = reach * (0.25 + 0.75 * (i / 5)), u = (hash(i * 5.3 + this.clock) - 0.5) * 2 * spread * at * 0.6, gx = p.x + f[0] * at + rx * u, gz = p.z + f[2] * at + rz * u;
          this.burst(FX.PUFF, def.elem, gx, sim.world.height(gx, gz) + 0.35, gz, 0.6, 1.9 + at * 0.14, 0.9 + hash(i) * 0.5, { alpha: 0.26, ease: 2, delay: i * 0.03 });
        }
      }
    }
    // (Its light well out along it: so close to the arms, they'd take all of it.)
    const lit = Math.min(reach * 0.5, 4);
    this.burst(FX.LIGHT, def.elem, from[0] + f[0] * lit, from[1] + f[1] * lit, from[2] + f[2] * lit, 0, 0, 0.34, { light: 26, lightR: 14 });
    // (From each palm, not between them: and small, the blast is for the thing it hits, the player has to see that.)
    for (const side of this.side === 'both' ? ['R', 'L'] : [this.side]) {
      this.palm(side, 0.85, sim, out3);
      this.burst(FX.FLARE, def.elem, out3[0], out3[1], out3[2], 0.1, 0.3, 0.16, { alpha: -0.8 });
    }
    // (No rings thrown out along it: from behind the hands three hoops were all you saw of it. What it leaves is on the ground.)
    if (def.elem !== ELEM.FROST) { const gx = p.x + f[0] * reach * 0.55, gz = p.z + f[2] * reach * 0.55; this.burst(FX.DISC, def.elem, gx, sim.world.height(gx, gz), gz, reach * 0.3, reach * 0.4, 1.8, { alpha: 0.6, ease: 6 }); }
    // Cold: splinters of ice carried out along it, and frost on the ground where it passed.
    if (def.elem === ELEM.FROST) {
      for (let i = 0; i < 16; i++) {
        const t = (hash(i * 3.7) - 0.5) * 2 * def.angle, c = Math.cos(t), sn = Math.sin(t), ax = f[0] * c - f[2] * sn, az = f[0] * sn + f[2] * c, at = reach * (0.3 + 0.7 * hash(i * 1.9));
        this.burst(FX.ICE, def.elem, from[0] + ax * at * 0.4, from[1] + f[1] * at * 0.4 - 0.2, from[2] + az * at * 0.4, 0.09, 0.02, 0.45, { ax, ay: f[1] + 0.1, az, len: 0.6 + hash(i) * 0.6 });
      }
      this.burst(FX.DISC, def.elem, p.x + f[0] * reach * 0.55, sim.world.height(p.x + f[0] * reach * 0.55, p.z + f[2] * reach * 0.55), p.z + f[2] * reach * 0.55, reach * 0.4, reach * 0.5, 2.5, { alpha: 0.7, ease: 5 });
    }
  }

  cast_nova(def, sim) {
    const p = sim.player;
    this.zones.push({ kind: 'nova', def, x: p.x, y: p.y, z: p.z, t: 0, life: 3.4, seed: Math.random(), hit: new Set() });
    p.trauma = Math.min(1, p.trauma + 0.5);
    sim.event(EV.SPELL_BOOM, def.elem, p.x, p.y + 0.6, p.z, 5);
    // Rime Guard: the burst leaves you rimed, and blows land softer for a while.
    if (def.guard) this.buffs.guard = { t: 0, life: def.guard, def: { ...def, ward: 0.25 } };
  }

  cast_meteor(def, sim) {
    const c = this.groundAim(sim, def.range, [0, 0, 0]), p = sim.player;
    // It comes in over your shoulder, so you can watch it come.
    const L = Math.hypot(c[0] - p.x, c[2] - p.z) || 1;
    const fx = c[0] - (c[0] - p.x) / L * 16 + 7, fz = c[2] - (c[2] - p.z) / L * 16 + 5;
    this.zones.push({ kind: 'meteor', def, x: c[0], y: c[1], z: c[2], fx, fy: c[1] + 46, fz, t: 0, life: def.fall, seed: Math.random() });
    // Meteor Shower: smaller stones beside the first, one after another.
    for (let i = 1; i <= (def.shower || 0); i++) {
      const a = Math.random() * TAU, r = def.radius * (0.7 + Math.random() * 0.5), x = c[0] + Math.cos(a) * r, z = c[2] + Math.sin(a) * r;
      this.zones.push({ kind: 'meteor', def: { ...def, dmg: def.dmg * 0.6, radius: def.radius * 0.6, small: 0.6 }, x, y: sim.world.height(x, z), z, fx: fx + x - c[0], fy: c[1] + 46, fz: fz + z - c[2], t: -0.35 * i, life: def.fall, seed: Math.random() });
    }
  }

  cast_storm(def, sim) {
    const c = this.groundAim(sim, def.range, [0, 0, 0]);
    this.zones.push({ kind: 'storm', def, x: c[0], y: c[1], z: c[2], t: 0, life: def.duration, tickT: 0, seed: Math.random() });
    sim.event(EV.SPELL_ZONE, def.elem, def.i ?? SPELLS.indexOf(def), c[0], c[1] + 1, c[2], def.duration);
  }

  cast_blink(def, sim) {
    const p = sim.player;
    let s = Math.sin(p.yaw), c = Math.cos(p.yaw);
    const sx = p.x, sy = p.y, sz = p.z;
    // As far as the way is clear, on the level, along where you face.
    let t = def.range, mark = null;
    // (Stormstep: to the foe you look at, and no further than it.)
    if (def.charge && (mark = this.lockOn(sim, def.range + 2, 0.25))) {
      const dx = mark.x - p.x, dz = mark.z - p.z, L = Math.hypot(dx, dz) || 1;
      s = dx / L; c = dz / L; t = Math.min(t, Math.max(0, L - radiusOf(mark) - 0.7));
    }
    for (const h of [0.5, 1.4]) { const b = sim.world.rayBoxes(p.x, p.y + h, p.z, s, 0, c, t); if (b > 0 && b < t) t = b; }
    t = Math.max(0, t - 0.6);
    const seen = new Set();
    if (mark) seen.add(mark);
    const tear = this.foeOn(sim, sx, sy + 1, sz, s, 0, c, t, 0.5, seen);
    let foe = tear;
    while (foe) {
      seen.add(foe.k);
      this.hurt(sim, foe.k, def.dmg, def.elem, foe.k.x, chestOf(foe.k), foe.k.z, sx, sz, 60);
      this.shove(foe.k, -c * 5 * (foe.k.x - sx > 0 ? 1 : -1), s * 5, 2);
      foe = this.foeOn(sim, sx, sy + 1, sz, s, 0, c, t, 0.5, seen);
    }
    p.x += s * t; p.z += c * t;
    out3[0] = p.x; out3[1] = 0; out3[2] = p.z;
    sim.world.resolve(out3, 0.36, p.y + 0.2);
    p.x = out3[0]; p.z = out3[2];
    p.y = Math.max(p.y, sim.world.height(p.x, p.z));
    p.trauma = Math.min(1, p.trauma + 0.3);
    // (The lens kicked open and a cool edge round the screen as you come out: src/sim/player.js write, src/gfx/post.js.)
    p.fovKick = 5; p.edgeCool = 1;
    if (mark && !mark.dead) {
      this.hurt(sim, mark, def.dmg, def.elem, mark.x, chestOf(mark), mark.z, sx, sz, 80, 'puncture');
      this.stunFor(sim, mark, def.stun);
      this.burst(FX.SHOCK, def.elem, mark.x, chestOf(mark), mark.z, 0.3, 2.2, 0.3, { light: 20, lightR: 9 });
    }
    const e = def.elem, ey = EYE - 0.3;
    this.burst(FX.COLUMN, e, sx, sy, sz, 2.6, 2.6, 0.5, { len: 0.8, light: 18, lightR: 8 });
    this.burst(FX.SHOCK, e, sx, sy + ey, sz, 0.3, 2, 0.34);
    // (Stormstep: the way you went is a stroke of lightning, not a streak of light.)
    if (e === ELEM.STORM) for (let i = 0; i < 3; i++) this.burst(FX.BOLT, e, sx, sy + ey - 0.3 + i * 0.25, sz, 0.6, 0.5, 0.3 + i * 0.06, { ax: s, ay: 0, az: c, len: t, extra: 1.1, light: i ? 0 : 16, lightR: 9 });
    else this.burst(FX.BEAM, e, sx, sy + ey, sz, 0.1, 0.02, 0.28, { ax: s, ay: 0, az: c, len: t, extra: 0.3 });
    // Phase Rift: where you left, a tear that hangs a moment and bursts. Charged Wake: the way you went lashes what crosses it.
    if (def.rift) this.zones.push({ kind: 'rift', def, x: sx, y: sy + 1.1, z: sz, t: 0, life: 0.6, seed: Math.random() });
    if (def.wake && t > 1) this.zones.push({ kind: 'wake', def, x: sx, y: sy, z: sz, dx: s, dz: c, len: t, t: 0, life: def.wake, tickT: 0, seed: Math.random() });
    // Thunderous Arrival: a clap of thunder where you come out.
    if (def.arrive) { this.explode(sim, p.x, p.y + 1, p.z, 4, def.dmg * def.arrive, e, 6, 2); for (const k of sim.foes) if (!k.dead && k.hostile && Math.hypot(k.x - p.x, k.z - p.z) < 4 + radiusOf(k)) this.stunFor(sim, k, 0.6); }
    // It leaves you stepping out of a bright split in the air ahead of what you were looking at.
    this.burst(FX.SHOCK, e, p.x + s * 1.2, p.y + EYE, p.z + c * 1.2, 0.2, 2.6, 0.3, { alpha: 0.8, light: 18, lightR: 8 });
    sim.event(EV.SPELL_BOOM, e, sx, sy + 1, sz, 1.2);
    sim.event(EV.SPELL_BOOM, e, p.x, p.y + 1, p.z, 1.2);
  }

  cast_blades(def, sim) {
    this.blades = { def, t: 0, ang: sim.player.yaw, cool: new Map(), elem: def.elem };
  }

  stepBlades(dt, sim) {
    const b = this.blades;
    if (!b) return;
    const def = b.def, p = sim.player;
    b.t += dt;
    if (b.t >= def.duration) {
      // Blade Volley: their time up, each flies at the nearest foe.
      if (def.fling) {
        const seen = new Set(), r = def.radius;
        for (let i = 0; i < def.count; i++) {
          const a = b.ang + i * TAU / def.count, x = p.x + Math.cos(a) * r, y = p.y + 1.1, z = p.z + Math.sin(a) * r;
          const k = this.nearestFoe(sim, x, y, z, REACH, seen) || this.nearestFoe(sim, x, y, z, REACH);
          if (!k) continue;
          seen.add(k);
          const L = Math.hypot(k.x - x, chestOf(k) - y, k.z - z) || 1;
          this.bolts.push({ def: { ...def, key: 'bladeshot', dmg: def.dmg * def.fling }, elem: b.elem, x, y, z, vx: (k.x - x) / L * 30, vy: (chestOf(k) - y) / L * 30, vz: (k.z - z) / L * 30, age: 0, size: 0.3, power: 1, grav: 0, through: null, seed: Math.random(), lashT: 0, maxAge: 1.2 });
        }
      }
      this.blades = null; return;
    }
    const k = smooth(b.t / 0.5) * smooth((def.duration - b.t) / 1.5);
    b.ang += dt * 3.4 * (def.spin || 1);
    const r = def.radius * (0.4 + 0.6 * Math.min(1, b.t / 0.5));
    for (let i = 0; i < def.count; i++) {
      const a = b.ang + i * TAU / def.count, ox = Math.cos(a), oz = Math.sin(a);
      const x = p.x + ox * r, y = p.y + 1.1 + 0.18 * Math.sin(a * 2 + i), z = p.z + oz * r;
      // Up and out, flat to you, cutting edge first.
      let ax = ox * 0.35, ay = 1, az = oz * 0.35;
      const L = 1 / Math.hypot(ax, ay, az);
      ax *= L; ay *= L; az *= L;
      const len = 1.34 * k;
      this.fx(FX.BLADE, b.elem, x - ax * len * 0.5, y - ay * len * 0.5, z - az * len * 0.5, 0.07 * k, ax, ay, az, len, 1, i === 0 ? 6 * k : 0, 7, 0, i * 0.21);
      this.fx(FX.TRAIL, b.elem, x + ax * 0.4, y + ay * 0.4, z + az * 0.4, 0.12 * k, oz, 0, -ox, 0.95, 0.5 * k, 0, 0, 0, i * 0.3);
      if (k < 0.3) continue;
      for (const f of sim.foes) {
        if (f.dead || !f.hostile) continue;
        if (Math.hypot(f.x - x, f.z - z) > radiusOf(f) + 0.45 || Math.abs(f.y + 1 - y) > 1.7) continue;
        const key = f.id * 16 + i, t = b.cool.get(key) || 0;
        if (t > b.t) continue;
        b.cool.set(key, b.t + 0.4);
        this.hurt(sim, f, def.dmg, b.elem, x, y, z, p.x, p.z, 16);
        this.shove(f, (f.x - p.x) / (r + 1) * 2.5 - oz * 1.5, (f.z - p.z) / (r + 1) * 2.5 + ox * 1.5);
      }
    }
  }

  cast_spikes(def, sim) {
    const p = sim.player, s = Math.sin(p.yaw), c = Math.cos(p.yaw);
    const hit = new Set();
    let px = p.x, py = p.y, pz = p.z, made = 0;
    for (let i = 0; i < def.count; i++) {
      if (1.5 + i * def.step > REACH) break;   // (and no further than you reach)
      const x = p.x + s * (1.5 + i * def.step), z = p.z + c * (1.5 + i * def.step);
      const step = Math.hypot(x - px, z - pz);
      const wall = sim.world.rayBoxes(px, py + 0.6, pz, s, 0, c, step);
      if (wall > 0 && wall < step) break;   // a wall stops it
      const y = sim.world.height(x, z);
      if (y < py - 1.6) break;
      px = x; py = y; pz = z;
      const h = 1.3 + Math.random() * 0.9 + i * 0.04;
      this.spikes.push({ def, x, y, z, t: -i * 0.05, h, s, c, hit, up: false, i, seed: Math.random() });
      // Aftershock: up again a moment later, for half.
      if (def.aftershock) this.spikes.push({ def: { ...def, dmg: def.dmg * def.aftershock }, x, y, z, t: -0.9 - i * 0.05, h: h * 0.75, s, c, hit: (this.again ||= new Set()), up: false, i, seed: Math.random() });
      made++;
    }
    this.again = null;
    if (made) p.trauma = Math.min(1, p.trauma + 0.35);
  }

  stepSpikes(dt, sim) {
    if (!this.spikes.length) return;
    const keep = [];
    for (const s of this.spikes) {
      s.t += dt;
      if (s.t < 0) { keep.push(s); continue; }
      if (!s.up) {
        s.up = true;
        sim.event(EV.SPELL_BOOM, s.def.elem, s.x, s.y + 0.1, s.z, 1.1);
        this.burst(FX.RING, s.def.elem, s.x, s.y, s.z, 0.4, 2, 0.36);
        for (const k of sim.foes) {
          if (k.dead || s.hit.has(k) || Math.hypot(k.x - s.x, k.z - s.z) > radiusOf(k) + 1 || Math.abs(k.y - s.y) > 1.6) continue;
          s.hit.add(k);
          this.hurt(sim, k, s.def.dmg, s.def.elem, k.x, k.y + 0.8, k.z, s.x, s.z, 70, 'puncture');
          this.shove(k, s.s * 2, s.c * 2, 7.5);
          if (s.def.stun) this.stunFor(sim, k, s.def.stun);
        }
      }
      const rise = smooth(s.t / 0.09), sink = smooth((s.t - 1.9) / 0.6), lift = 1 - rise + sink, sx = -s.c, sz = s.s;
      for (let i = -1; i <= 1; i++) {
        const big = i === 0, h = big ? s.h : s.h * (0.45 + hash(s.seed + i) * 0.25), lean = big ? 0.14 : 0.42;
        const ax = sx * i * lean + (hash(s.seed * 7) - 0.5) * 0.28, az = sz * i * lean + (hash(s.seed * 9) - 0.5) * 0.28, L = 1 / Math.hypot(ax, 1, az);
        const off = big ? 0 : 0.33 * i;
        this.fx(FX.SPIKE, s.def.elem, s.x + sx * off, s.y - h * lift - 0.1, s.z + sz * off, big ? 0.34 : 0.2, ax * L, L, az * L, h + 0.1, 1, big && s.t < 0.2 ? 5 : 0, 5, clamp(s.t / 0.7, 0, 1), s.seed + i * 0.13);
      }
      if (s.t < 2.5) keep.push(s);
    }
    this.spikes = keep;
  }

  stepZones(dt, sim) {
    if (!this.zones.length) return;
    const keep = [];
    for (const z of this.zones) {
      z.t += dt;
      if (this[`zone_${z.kind}`](z, dt, sim) !== false && z.t < z.life) keep.push(z);
    }
    this.zones = keep;
  }

  zone_stuck(z) {
    const q = Math.exp(-z.t * 7) * Math.sin(z.t * 70) * 0.06;
    this.fx(FX.LANCE, ELEM.BONE, z.x, z.y, z.z, 0.06 * smooth((z.life - z.t) / 0.5), z.dx + q, z.dy + q * 0.5, z.dz - q, 1.9, 1, 0, 0, 0, z.seed);
  }

  zone_mend(z, dt, sim) {
    const k = smooth(z.t / 0.2) * smooth((z.life - z.t) / 0.5), p = sim.player, e = z.def.elem;
    this.fx(FX.RUNE, e, p.x, p.y, p.z, 2.1 * smooth(z.t / 0.3), 0, 1, 0, 0, k, 5 * k, 6, 0, z.seed);
    // Motes wind up around you, through the view.
    for (let i = 0; i < 10; i++) {
      const u = (z.t * 0.7 + i / 10) % 1, a = i * 2.4 + z.t * 3.2, r = 0.95 - u * 0.25;
      this.fx(FX.FLARE, e, p.x + Math.cos(a) * r, p.y + 0.1 + u * 2.3, p.z + Math.sin(a) * r, 0.11, 0, 1, 0, 0, k * (1 - u) * 0.9, 0, 0, 0.5, i * 0.1);
    }
  }

  zone_wall(z, dt, sim) {
    const def = z.def, k = smooth(z.t / 0.4) * smooth((z.life - z.t) / 0.7), N = Math.ceil(def.length / 1.05), e = def.elem;
    for (let i = 0; i < N; i++) {
      const o = (i - (N - 1) / 2) * 1.05, x = z.x + z.rx * o, c = z.z + z.rz * o, y = sim.world.height(x, c) - 0.1;
      const edge = 1 - Math.abs(o) / (def.length * 0.62), h = (2.2 + 1.4 * hash(i + z.seed)) * Math.min(1, edge * 2.4 + 0.3);
      this.fx(FX.FLAME, e, x, y, c, h * k, 0, 1, 0, 1.02, 0.95, i % 3 === 1 ? 20 * k : 0, 11, 0, i * 0.37 + z.seed);
    }
    this.fx(FX.DISC, e, z.x, z.y, z.z, def.length * 0.62, 0, 1, 0, 0, 0.75 * k, 0, 0, z.t / z.life, z.seed);
    z.tickT -= dt;
    if (z.tickT > 0 || k < 0.2) return;
    z.tickT = 0.25;
    for (const f of sim.foes) {
      if (f.dead) continue;
      const dx = f.x - z.x, dz = f.z - z.z, along = dx * z.rx + dz * z.rz, off = Math.abs(dx * z.rz - dz * z.rx);
      if (Math.abs(along) > def.length / 2 + 0.4 || off > radiusOf(f) + 0.75) continue;
      this.hurt(sim, f, def.dps * 0.25, e, f.x, chestOf(f), f.z, f.x, f.z, 3);
      const a = this.affOf(f);
      a.burn = Math.max(a.burn, def.burn);
      // Backdraft: thrown back off it, to the side it came from.
      if (def.backdraft) { const side = dx * z.rz - dz * z.rx >= 0 ? 1 : -1; this.shove(f, z.rz * side * def.backdraft, -z.rx * side * def.backdraft, 1.5); }
    }
  }

  zone_burning(z, dt, sim) {
    const k = smooth(z.t / 0.2) * smooth((z.life - z.t) / 1.2);
    this.fx(FX.DISC, ELEM.FIRE, z.x, z.y, z.z, z.r, 0, 1, 0, 0, k, 20 * k, z.r * 3, z.t / z.life, z.seed);
    for (let i = 0; i < 8; i++) {
      const a = i * 2.399 + z.seed * 9, r = z.r * (0.25 + 0.6 * hash(i + z.seed));
      const x = z.x + Math.cos(a) * r, c = z.z + Math.sin(a) * r;
      this.fx(FX.FLAME, ELEM.FIRE, x, sim.world.height(x, c) - 0.05, c, (0.9 + hash(i * 2 + z.seed) * 0.9) * k, 0, 1, 0, 0.8, 0.8, 0, 0, 0, i * 0.41 + z.seed);
    }
    z.tickT = (z.tickT || 0) - dt;
    if (z.tickT > 0) return;
    z.tickT = 0.3;
    for (const f of sim.foes) {
      if (f.dead || Math.hypot(f.x - z.x, f.z - z.z) > z.r + radiusOf(f) * 0.5) continue;
      this.hurt(sim, f, 4 * (z.hot || 1), ELEM.FIRE, f.x, chestOf(f), f.z, f.x, f.z, 2);
      this.affOf(f).burn = Math.max(this.affOf(f).burn, 2);
    }
  }

  zone_nova(z, dt, sim) {
    const def = z.def, R = def.radius, wave = Math.min(R, z.t * 26), e = def.elem, k = smooth((z.life - z.t) / 1.2);
    if (wave < R) this.fx(FX.RING, e, z.x, z.y, z.z, wave, 0, 1, 0, 0, 1, 22, 16, wave / R * 0.7, z.seed);
    this.fx(FX.DISC, e, z.x, z.y, z.z, wave * 1.04, 0, 1, 0, 0, k, 0, 0, z.t / z.life, z.seed);
    // A wreath of ice bursts up behind the wave.
    for (let i = 0; i < 34; i++) {
      const a = i * 2.399 + z.seed * 6, rr = R * (0.28 + 0.72 * Math.sqrt((i + 0.5) / 34)) * (0.85 + hash(i) * 0.2);
      if (rr > wave) continue;
      const age = z.t - rr / 26, grow = smooth(age / 0.14) * k, ox = Math.cos(a), oz = Math.sin(a);
      const x = z.x + ox * rr, c = z.z + oz * rr, L = (0.5 + hash(i * 3) * 1) * (1.2 - rr / R * 0.5);
      this.fx(FX.ICE, e, x, sim.world.height(x, c) - 0.14, c, 0.17 * L * grow, ox * 0.5, 0.86, oz * 0.5, L * 1.3 * grow, 1, 0, 0, 0, i * 0.17);
    }
    for (const f of sim.foes) {
      if (f.dead || z.hit.has(f)) continue;
      if (Math.hypot(f.x - z.x, f.z - z.z) > wave + radiusOf(f)) continue;
      z.hit.add(f);
      this.hurt(sim, f, def.dmg, e, f.x, chestOf(f), f.z, z.x, z.z, 0);
      this.freezeFor(sim, f, def.freeze, true);
      if (def.brittle && this.affOf(f).freeze > 0) this.affOf(f).brittle = true;
      sim.event(EV.SPELL_BOOM, e, f.x, chestOf(f), f.z, 1.4);
    }
  }

  zone_meteor(z, dt, sim) {
    if (z.t < 0) return;   // (one of a shower, waiting its turn)
    const def = z.def, u = clamp(z.t / z.life, 0, 1), f = u * u * (0.6 + 0.4 * u), e = def.elem, big = def.small || 1;
    const x = z.fx + (z.x - z.fx) * f, y = z.fy + (z.y - z.fy) * f, c = z.fz + (z.z - z.fz) * f;
    this.fx(FX.RUNE, e, z.x, z.y, z.z, def.radius * smooth(z.t / 0.25), 0, 1, 0, 0, 0.7 + u * 0.5, 0, 0, u, z.seed);
    let dx = z.x - z.fx, dy = z.y - z.fy, dz = z.z - z.fz;
    const L = 1 / Math.hypot(dx, dy, dz);
    dx *= L; dy *= L; dz *= L;
    this.fx(FX.ROCK, e, x - dx * 1.4 * big, y - dy * 1.4 * big, c - dz * 1.4 * big, 1.5 * big, dx, dy, dz, 2.8 * big, 1, 42 * big, 30, u, z.seed);
    this.fx(FX.ORB, e, x, y, c, 2.9 * big, 0, 1, 0, 0, 0.9, 0, 0, 0, z.seed);
    this.fx(FX.TRAIL, e, x, y, c, 1.85 * big, -dx, -dy, -dz, 15, 1, 0, 0, 0, z.seed);
    if (u < 1) return;
    this.explode(sim, z.x, z.y + 1, z.z, def.radius, def.dmg, e, 10, 6.5);
    this.burst(FX.COLUMN, e, z.x, z.y, z.z, 13 * big, 15 * big, 0.5, { len: def.radius * 0.7, alpha: 0.8 });
    sim.player.trauma = Math.min(1, sim.player.trauma + 0.5 * big);
    // (Molten Crater: the whole of it burns, longer and hotter.)
    this.zones.push({ kind: 'burning', x: z.x, y: z.y, z: z.z, r: def.radius * (def.crater ? 1 : 0.8), t: 0, life: def.crater ? 10 : 7, hot: def.crater ? 1.25 : 1, seed: z.seed });
    return false;
  }

  zone_storm(z, dt, sim) {
    const def = z.def, R = def.radius, k = smooth(z.t / 0.4) * smooth((z.life - z.t) / 0.8), e = def.elem;
    this.fx(FX.DISC, e, z.x, z.y, z.z, R * 1.04, 0, 1, 0, 0, k, 10 * k, R * 3, z.t / z.life, z.seed);
    this.fx(FX.RUNE, e, z.x, z.y, z.z, R * 1.02, 0, 1, 0, 0, 0.55 * k, 0, 0, 0.9, z.seed);
    const N = 26;
    for (let i = 0; i < N; i++) {
      const phase = z.t * 1.7 + i / N, turn = Math.floor(phase), u = phase - turn, s = i * 7.1 + turn * 3.3;
      const a = hash(s) * TAU, r = R * Math.sqrt(hash(s + 1)), x = z.x + Math.cos(a) * r, c = z.z + Math.sin(a) * r, g = sim.world.height(x, c);
      if (k < 0.5 && hash(s + 2) > k * 2) continue;
      if (u > 0.86) {
        if (i % 2 === 0) this.fx(FX.SHOCK, e, x, g + 0.1, c, 0.2 + (u - 0.86) * 8, 0, 1, 0, 0, 0.8 * (1 - u) * 7, 0, 0, (u - 0.86) * 7, s);
        continue;
      }
      const ff = u / 0.86, y = g + 16 * (1 - ff), lean = 0.18;
      const ax = lean, ay = -1, az = lean * 0.6, L = 1 / Math.hypot(ax, ay, az);
      this.fx(FX.ICE, e, x + (1 - ff) * 3, y, c + (1 - ff) * 1.8, 0.11, ax * L, ay * L, az * L, 1.15, 1, 0, 0, 0, s);
      this.fx(FX.TRAIL, e, x + (1 - ff) * 3, y + 0.1, c + (1 - ff) * 1.8, 0.07, -ax * L, -ay * L, -az * L, 2.2, 0.35, 0, 0, 0, s);
    }
    // Hailstones: a great one on somebody under it, every second or so, that stops them where they stand.
    if (def.hail && k > 0.3 && (z.hailT = (z.hailT ?? 0.6) - dt) <= 0) {
      z.hailT = 1.2;
      const under = sim.foes.filter((f) => !f.dead && f.hostile && Math.hypot(f.x - z.x, f.z - z.z) < R + radiusOf(f) * 0.5);
      const f = under[Math.floor(Math.random() * under.length)];
      if (f) {
        this.hurt(sim, f, def.hail, e, f.x, chestOf(f), f.z, f.x, f.z, 40, 'puncture');
        this.stunFor(sim, f, 0.6);
        this.burst(FX.ICE, e, f.x + 0.6, f.y + heightOf(f) + 3.5, f.z + 0.4, 0.45, 0.3, 0.22, { ax: -0.16, ay: -0.98, az: -0.1, len: 3.6, light: 8, lightR: 5 });
        this.burst(FX.SHOCK, e, f.x, chestOf(f), f.z, 0.3, 1.8, 0.3);
        sim.event(EV.SPELL_BOOM, e, f.x, chestOf(f), f.z, 1.5);
      }
    }
    z.tickT -= dt;
    if (z.tickT > 0 || k < 0.3) return;
    z.tickT = 0.35;
    for (const f of sim.foes) {
      if (f.dead || Math.hypot(f.x - z.x, f.z - z.z) > R + radiusOf(f) * 0.5) continue;
      this.hurt(sim, f, def.dmg, e, f.x, chestOf(f), f.z, f.x, f.z, 3);
      this.affOf(f).slow = Math.max(this.affOf(f).slow, 1.2);
    }
  }

  zone_cloud(z, dt, sim) {
    const def = z.def, k = smooth(z.t / 0.5) * smooth((z.life - z.t) / 1.5), e = def.elem, R = def.radius * (0.5 + 0.5 * smooth(z.t / 1.2));
    this.fx(FX.DISC, e, z.x, z.y, z.z, R * 1.15, 0, 1, 0, 0, k * 0.85, 7 * k, R * 2.4, z.t / z.life, z.seed);
    for (let i = 0; i < 11; i++) {
      const a = i * 2.399 + z.t * (0.1 + hash(i) * 0.1), r = R * Math.sqrt((i + 0.5) / 11);
      const x = z.x + Math.cos(a) * r, c = z.z + Math.sin(a) * r;
      this.fx(FX.PUFF, e, x, sim.world.height(x, c) + 0.55 + hash(i * 3) * 0.7, c, 1.5 + hash(i * 2) * 0.9, 0, 1, 0, 0, 0.62 * k, 0, 0, 0, i * 0.23 + z.seed);
    }
    z.tickT -= dt;
    if (z.tickT > 0 || k < 0.2) return;
    z.tickT = 0.5;
    for (const f of sim.foes) {
      if (f.dead || Math.hypot(f.x - z.x, f.z - z.z) > R + radiusOf(f) * 0.5) continue;
      const died = this.hurt(sim, f, def.dps * 0.5, e, f.x, chestOf(f), f.z, f.x, f.z, 2);
      const a = this.affOf(f);
      if (!def.staff) a.rot = Math.max(a.rot, 1.6);
      a.slow = Math.max(a.slow, 1.2);
      // Contagion: what dies in it bursts into a small cloud of its own.
      if (died && def.contagion) { this.zones.push({ kind: 'cloud', def: { ...def, radius: 2.5, duration: 4, contagion: false }, x: f.x, y: sim.world.height(f.x, f.z), z: f.z, t: 0, life: 4, seed: Math.random(), tickT: 0 }); sim.event(EV.SPELL_BOOM, e, f.x, chestOf(f), f.z, 1.6); }
    }
  }

  zone_well(z, dt, sim) {
    const def = z.def, k = smooth(z.t / 0.3), e = def.elem, c = z.y, pulse = 1 + 0.08 * Math.sin(z.t * 18);
    this.fx(FX.VORTEX, e, z.x, c, z.z, 2.6 * k * pulse, 0, 1, 0, 0, 1, 18 * k, 13, 0, z.seed);
    this.fx(FX.RUNE, e, z.x, sim.world.height(z.x, z.z), z.z, def.radius * k, 0, 1, 0, 0, 0.5 * k, 0, 0, 0.8, z.seed);
    for (const f of sim.foes) {
      if (f.dead && f.kind >= 2) continue;
      const dx = z.x - f.x, dz = z.z - f.z, d = Math.hypot(dx, dz);
      if (d > def.radius || d < 0.6) continue;
      const a = (46 * (1 - d / def.radius) + 8) * dt;
      this.shove(f, dx / d * a, dz / d * a);
      if (!f.dead) { const af = this.affOf(f); af.slow = Math.max(af.slow, 0.3); }
    }
    // Crushing Depth: what it drags is crushed as it goes.
    if (def.crush && (z.tickT = (z.tickT || 0) - dt) <= 0) {
      z.tickT = 0.5;
      for (const f of sim.foes) if (!f.dead && f.hostile && Math.hypot(z.x - f.x, z.z - f.z) < def.radius) this.hurt(sim, f, def.crush * 0.5, e, f.x, chestOf(f), f.z, z.x, z.z, 0);
    }
    if (z.t < z.life) return;
    this.explode(sim, z.x, c, z.z, 5.5 * (def.wide || 1), def.dmg, e, 13, 5);
    this.burst(FX.SHOCK, e, z.x, c, z.z, 1, 9, 0.5, { alpha: 1.2, light: 40, lightR: 20 });
    return false;
  }

  // ---- what's held ----

  channel(def, dt, sim, first) {
    this.castAt = sim.time; if (first) this.castN = (this.castN || 0) + 1;
    this[`hold_${def.cast}`](def, dt, sim, first);
  }

  // A beam held on what you look at: the Fire Beam, the Ray of Frost, Disintegrate. What each does beyond biting is its row's:
  // pierce (everything in the line), fan (a short wide spray, not a line), ramp (hotter the longer it's held), chill and
  // freezeAfter (cold that stops what it's held on), split (forks on from what it strikes), unmake (what it kills bursts).
  hold_beam(def, dt, sim) {
    const from = this.palm('both', 0.85, sim, [0, 0, 0]), to = [0, 0, 0];
    const p = sim.player, e = def.elem;
    this.aim(sim, def.range, to);
    let dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2];
    const L = 1 / (Math.hypot(dx, dy, dz) || 1);
    dx *= L; dy *= L; dz *= L;
    let t = this.trace(sim, from[0], from[1], from[2], dx, dy, dz, def.range);
    // Whoever it's on: the first in the line, everyone in it, or everyone in the fan.
    const struck = [];
    if (def.fan) {
      for (const k of sim.foes) {
        if (k.dead) continue;
        const fx = k.x - from[0], fy = chestOf(k) - from[1], fz = k.z - from[2], d = Math.hypot(fx, fy, fz);
        if (d > t + radiusOf(k) || d < 0.01 || Math.acos(clamp((fx * dx + fy * dy + fz * dz) / d, -1, 1)) > def.fan + 0.1) continue;
        if (sim.world.sees(p.x, p.y + EYE, p.z, k.x, chestOf(k), k.z)) struck.push({ k, t: d });
      }
    } else {
      const seen = new Set();
      let hit = this.foeOn(sim, from[0], from[1], from[2], dx, dy, dz, t, 0.3, seen);
      while (hit) { struck.push(hit); seen.add(hit.k); hit = def.pierce ? this.foeOn(sim, from[0], from[1], from[2], dx, dy, dz, t, 0.3, seen) : null; }
      if (struck.length && !def.pierce) t = struck[0].t;
    }
    const first = struck[0]?.k || null;
    const x = from[0] + dx * t, y = from[1] + dy * t, z = from[2] + dz * t;
    const hot = def.ramp ? this.ramp / (def.rampMax || 1) : 0;
    // One beam, not one from each hand: the two palms feed a knot of it a hand's breadth ahead of them, and it goes from
    // there in a single tight line to where you look. (Two fat ribbons meeting in a V was what it used to be.)
    const style = e === ELEM.FIRE ? 1 : e === ELEM.FROST ? 2 : 3;
    const beat = 1 + 0.07 * Math.sin(this.held * 41) + 0.05 * Math.sin(this.held * 17.3);
    const open = smooth(this.held / 0.18);
    const fo = [from[0] + dx * 0.32, from[1] + dy * 0.32, from[2] + dz * 0.32];
    const near = (0.15 + hot * 0.03) * beat * open, far = (0.27 + t * 0.024 + hot * 0.08) * beat * open;
    for (const side of this.side === 'both' ? ['R', 'L'] : [this.side]) {
      this.palm(side, 0.85, sim, out3);
      const bx = fo[0] - out3[0], by = fo[1] - out3[1], bz = fo[2] - out3[2], len = Math.hypot(bx, by, bz) || 1;
      // (The feeds: a jagged thread from each palm into the knot, drawn over the hands.)
      this.fx(FX.BEAM, e, out3[0], out3[1], out3[2], 0.02 * beat, bx / len, by / len, bz / len, len, -0.5, 0, 0, 0, (side === 'R' ? 0.13 : 0.57) + this.held * 0.2, 0.009);
      this.fx(FX.FLARE, e, out3[0], out3[1], out3[2], 0.03 * beat, 0, 1, 0, 0, -0.5, 0, 0, 0, 0.3);
    }
    this.fx(FX.ORB, e, fo[0], fo[1], fo[2], (0.07 + hot * 0.03) * beat, 0, 1, 0, 0, -0.9, 0, 0, 0, 0.61);
    this.fx(FX.FLARE, e, fo[0], fo[1], fo[2], 0.13 * beat, 0, 1, 0, 0, -0.45, 0, 0, 0, this.held * 0.6);
    const rays = def.fan ? [-def.fan * 0.7, 0, def.fan * 0.7] : [0];
    for (const turn of rays) {
      const c = Math.cos(turn), sn = Math.sin(turn), ex = from[0] + (dx * c - dz * sn) * t, ez = from[2] + (dx * sn + dz * c) * t;
      const bx = ex - fo[0], by = y - fo[1], bz = ez - fo[2], len = Math.hypot(bx, by, bz) || 1, k = def.fan ? 1.5 : 1;
      this.fx(FX.BEAM, e, fo[0], fo[1], fo[2], near * k, bx / len, by / len, bz / len, len, 1, 0, 0, style, 0.41 + turn, far * k);
      // (White Heat, a Burning Glass: its core whitens as it climbs.)
      if (hot > 0.05) this.fx(FX.BEAM, ELEM.LIGHT, fo[0], fo[1], fo[2], near * 0.5, bx / len, by / len, bz / len, len, hot, 0, 0, 3, 0.19 + turn, far * 0.45);
      if (turn) this.fx(FX.FLARE, e, ex, y, ez, 0.3 * beat, 0, 1, 0, 0, 0.8, 0, 0, 0.5, turn);
    }
    // Light along it, and where it lands: a hard small star, a ring beating out of it, and no great white ball over what it's on.
    this.fx(FX.LIGHT, e, fo[0] + dx * t * 0.45, fo[1] + dy * t * 0.45, fo[2] + dz * t * 0.45, 0, 0, 1, 0, 0, 1, 9 * open, 6);
    this.fx(FX.LIGHT, e, x - dx * 0.3, y - dy * 0.3, z - dz * 0.3, 0, 0, 1, 0, 0, 1, 22 * open, 9);
    const ring = (this.held * 3.2) % 1;
    this.fx(FX.FLARE, e, x - dx * 0.08, y - dy * 0.08, z - dz * 0.08, (0.24 + hot * 0.2) * beat * open, 0, 1, 0, 0, 0.7, 0, 0, 0.5, this.held * 0.9);
    this.fx(FX.ORB, e, x - dx * 0.05, y - dy * 0.05, z - dz * 0.05, (0.1 + far * 0.3) * beat * open, 0, 1, 0, 0, 0.8, 0, 0, 0, 0.13);
    this.fx(FX.SHOCK, e, x - dx * 0.06, y - dy * 0.06, z - dz * 0.06, 0.12 + ring * (0.5 + hot * 0.5), 0, 1, 0, 0, 0.75 * (1 - ring), 0, 0, ring, 0.4);
    const gy = sim.world.height(x, z), onGround = !first && y - gy < 0.5;
    if (e === ELEM.FIRE) {
      // Fire licks up off whatever it's on, and scorches the ground it's dragged across.
      this.fx(FX.FLAME, e, x, first ? y - 0.3 : gy, z, first ? 0.4 : 0.9, 0, 1, 0, first ? 0.3 : 0.7, first ? 0.55 : 0.85, 0, 0, 0, 0.31);
      if (onGround && (this.scorchT = (this.scorchT || 0) - dt) <= 0) { this.scorchT = 0.14; this.burst(FX.DISC, e, x, gy + 0.02, z, 0.42, 0.5, 2.6, { alpha: 0.8, ease: 1 }); }
    } else if (e === ELEM.FROST) {
      for (let i = 0; i < 5; i++) { const a = i * 1.257 + this.held * 5; this.fx(FX.ICE, e, x, y, z, 0.045, Math.cos(a) * 0.7, 0.6, Math.sin(a) * 0.7, 0.3 + 0.1 * Math.sin(this.held * 30 + i), 1, 0, 0, 0, i * 0.3); }
      if (onGround && (this.scorchT = (this.scorchT || 0) - dt) <= 0) { this.scorchT = 0.14; this.burst(FX.DISC, e, x, gy + 0.02, z, 0.42, 0.55, 2.2, { alpha: 0.7, ease: 1 }); }
    } else {
      const r2 = (this.held * 3.2 + 0.5) % 1;
      this.fx(FX.SHOCK, e, x - dx * 0.06, y - dy * 0.06, z - dz * 0.06, 0.12 + r2 * (0.5 + hot * 0.5), 0, 1, 0, 0, 0.6 * (1 - r2), 0, 0, r2, 0.9);
    }
    // How long it's been on the same one, for the cold that stops it.
    if (first && this.beamOn === first) this.beamT += dt; else { this.beamOn = first; this.beamT = 0; }
    this.tickT -= dt;
    if (this.tickT > 0) return;
    this.tickT = TICK;
    const bite = def.dmg * (1 + this.ramp);
    if (def.ramp) this.ramp = struck.length ? Math.min(def.rampMax, this.ramp + def.ramp) : 0;
    for (const h of struck) {
      const k = h.k, c = chestOf(k), a = this.affOf(k);
      const died = this.hurt(sim, k, bite, e, k.x, c, k.z, p.x, p.z, 7);
      if (def.burn) a.burn = Math.max(a.burn, def.burn);
      if (def.chill) a.slow = Math.max(a.slow, def.chill);
      if (died && def.unmake) { this.explode(sim, k.x, c, k.z, 3, def.unmake, e, 5, 2, k); this.burst(FX.VORTEX, e, k.x, c, k.z, 1.6, 0.1, 0.35, { light: 14, lightR: 7 }); }
    }
    if (first && def.freezeAfter && this.beamT >= def.freezeAfter && !first.dead) { this.freezeFor(sim, first, def.freeze, true); this.beamT = 0; }
    // Splitting Ray: on from what it strikes to the nearest others, for half.
    if (first && def.split) {
      const seen = new Set([first]), c = chestOf(first);
      for (let i = 0; i < def.split; i++) {
        const o = this.nearestFoe(sim, first.x, c, first.z, 7, seen);
        if (!o) break;
        seen.add(o);
        const oc = chestOf(o), d = Math.hypot(o.x - first.x, oc - c, o.z - first.z) || 1;
        this.hurt(sim, o, bite * 0.5, e, o.x, oc, o.z, first.x, first.z, 4);
        if (def.chill) this.affOf(o).slow = Math.max(this.affOf(o).slow, def.chill);
        this.burst(FX.BEAM, e, first.x, c, first.z, 0.06, 0.03, TICK * 1.2, { ax: (o.x - first.x) / d, ay: (oc - c) / d, az: (o.z - first.z) / d, len: d, extra: 0.08 });
      }
    }
    sim.event(EV.SPELL_BOOM, e, x, y, z, 0.35);
  }

  hold_chain(def, dt, sim) {
    const from = this.palm(this.side, 0.85, sim, [0, 0, 0]), p = sim.player, e = def.elem;
    const seedT = Math.floor(this.held * 20) * 0.37;
    let k = this.lockOn(sim, def.range, 0.38);
    const bite = (this.tickT -= dt) <= 0;
    if (bite) this.tickT = TICK;
    let x = from[0], y = from[1], z = from[2];
    if (!k) {
      const to = [0, 0, 0];
      this.aim(sim, def.range * 0.7, to);
      const d = Math.hypot(to[0] - x, to[1] - y, to[2] - z) || 1;
      this.fx(FX.BOLT, e, x, y, z, 0.42, (to[0] - x) / d, (to[1] - y) / d, (to[2] - z) / d, d, 1, 20, 12, 0, seedT, 1);
      this.fx(FX.FLARE, e, to[0], to[1], to[2], 0.5, 0, 1, 0, 0, 1, 0, 0, 0.5, seedT);
      return;
    }
    const seen = new Set();
    for (let i = 0; i <= def.jumps && k; i++) {
      seen.add(k);
      const c = chestOf(k), d = Math.hypot(k.x - x, c - y, k.z - z) || 1;
      this.fx(FX.BOLT, e, x, y, z, 0.48, (k.x - x) / d, (c - y) / d, (k.z - z) / d, d, 1, i < 3 ? 18 : 0, 10, 0, seedT + i, 1.05);
      this.fx(FX.BOLT, e, x, y, z, 0.3, (k.x - x) / d, (c - y) / d, (k.z - z) / d, d, 0.65, 0, 0, 0, seedT * 1.7 + i + 0.5, 0.8);
      this.fx(FX.FLARE, e, k.x, c, k.z, 0.9, 0, 1, 0, 0, 1, 0, 0, 0.5, seedT);
      if (bite) this.hurt(sim, k, def.dmg * (def.steady ? 1 : 1 - i * 0.1), e, k.x, c, k.z, p.x, p.z, 7);
      x = k.x; y = c; z = k.z;
      k = this.nearestFoe(sim, x, y, z, def.reach, seen);
    }
  }

  hold_drain(def, dt, sim) {
    const from = this.palm(this.side, 0.85, sim, [0, 0, 0]), p = sim.player, e = def.elem;
    const k = this.lockOn(sim, def.range, 0.6);
    if (!k) return;
    const c = chestOf(k), d = Math.hypot(k.x - from[0], c - from[1], k.z - from[2]) || 1;
    const ax = (k.x - from[0]) / d, ay = (c - from[1]) / d, az = (k.z - from[2]) / d;
    this.fx(FX.BOLT, e, from[0], from[1], from[2], 0.5, ax, ay, az, d, 1, 12, 9, 0, Math.floor(this.held * 7) * 0.31, 0.32);
    this.fx(FX.BEAM, e, from[0], from[1], from[2], 0.03, ax, ay, az, d, 0.8, 0, 0, 0, 0.2, 0.06);
    this.fx(FX.ORB, e, k.x, c, k.z, 0.5 + 0.08 * Math.sin(this.held * 19), 0, 1, 0, 0, 0.9, 0, 0, 0, 0.71);
    // Beads of it run back along the thread.
    for (let i = 0; i < 6; i++) {
      const u = 1 - ((this.held * 0.8 + i / 6) % 1), wob = Math.sin(this.held * 7 + i * 2) * 0.05;
      this.fx(FX.ORB, e, from[0] + ax * d * u + wob, from[1] + ay * d * u + wob, from[2] + az * d * u, 0.1, 0, 1, 0, 0, 1, 0, 0, 0, i * 0.3);
    }
    this.tickT -= dt;
    if (this.tickT > 0) return;
    this.tickT = TICK;
    // (What it drinks is what it took: a knight's board or the Hydra's bone gives back less.)
    const drink = (f, share) => {
      const before = f.hp;
      this.hurt(sim, f, def.dmg * share, e, f.x, chestOf(f), f.z, p.x, p.z, 5);
      p.hp = Math.min(p.maxHp, p.hp + Math.max(0, before - f.hp) * def.heal / (SPELL_BITE * this.power || 1) * Math.min(this.power, 1.6));
      if (def.tap) this.mana = Math.min(this.maxMana, this.mana + def.tap * share);
    };
    drink(k, 1);
    // Blood Bond: threads on the nearest others as well, for half.
    if (def.bond) {
      const seen = new Set([k]);
      for (let i = 0; i < def.bond; i++) {
        const o = this.nearestFoe(sim, k.x, c, k.z, 8, seen);
        if (!o) break;
        seen.add(o);
        drink(o, 0.5);
        const oc = chestOf(o), L = Math.hypot(o.x - k.x, oc - c, o.z - k.z) || 1;
        this.burst(FX.BEAM, e, k.x, c, k.z, 0.04, 0.02, TICK, { ax: (o.x - k.x) / L, ay: (oc - c) / L, az: (o.z - k.z) / L, len: L, extra: 0.05 });
      }
    }
  }

  waiting() { let n = 0; for (const m of this.missiles) if (m.state !== 'seek') n++; return n; }

  summon(def, sim) {
    const from = this.palm(this.side, 0.85, sim, [0, 0, 0]);
    let slot = 0;
    const used = new Set(this.missiles.map((m) => m.slot));
    while (used.has(slot)) slot++;
    this.missiles.push({ def, x: from[0], y: from[1], z: from[2], vx: 0, vy: 0, vz: 0, state: 'hover', slot, age: 0, hoverT: 0, target: null, seed: Math.random() });
  }

  hold_swarm(def, dt, sim, first) {
    if (first) { for (let i = 0; i < def.volley; i++) this.summon(def, sim); this.summonT = 0; }
    this.summonT += dt;
    while (this.summonT > def.every) {
      this.summonT -= def.every;
      if (this.waiting() < def.max) this.summon(def, sim);
    }
  }

  // A place in the fan held up in front of you, above the line of sight so as not to hide what you're looking at.
  slot(i, p, out) {
    const row = Math.floor(i / 8), col = i % 8;
    const theta = p.yaw + (col - 3.5) * (0.26 - row * 0.02), r = 1.75 + row * 0.26, bob = Math.sin(i * 1.7 + p.t0 * 2.4) * 0.03;
    out[0] = p.x + Math.sin(theta) * r;
    out[1] = p.y + EYE + 0.55 + row * 0.34 - Math.abs(col - 3.5) * 0.05 + Math.sin(p.pitch) * r + bob;
    out[2] = p.z + Math.cos(theta) * r;
    return out;
  }

  stepMissiles(dt, sim) {
    if (!this.missiles.length) return;
    const p = sim.player, keep = [];
    p.t0 = sim.time;
    this.launchT -= dt;
    // Barrage: while they're held they wait, and when the hand lets go all that hang fly at once, each the harder for it.
    const holding = this.state === 'hold' && this.def.cast === 'swarm';
    let salvo = 0, most = 1;
    while (this.launchT <= 0 && salvo < most) {
      let m = null;
      for (const o of this.missiles) if (o.state === 'hover' && (!m || o.hoverT > m.hoverT)) m = o;
      if (!m || (m.def.barrage && holding)) break;
      const foe = this.lockOn(sim, REACH, 1.1) || this.nearestFoe(sim, m.x, m.y, m.z, REACH);
      // Nothing to hunt for long, it goes where you look.
      if (!foe && !(m.hoverT > 8 && this.state !== 'hold')) break;
      m.state = 'seek'; m.target = foe; m.age = 0; m.leash = [p.x, p.y + EYE, p.z];
      if (m.def.barrage) m.amp = 1 + m.def.barrage;
      const to = [0, 0, 0];
      if (foe) { to[0] = foe.x; to[1] = chestOf(foe); to[2] = foe.z; } else this.aim(sim, 60, to);
      const d = Math.hypot(to[0] - m.x, to[1] - m.y, to[2] - m.z) || 1;
      m.vx = (to[0] - m.x) / d * 7; m.vy = (to[1] - m.y) / d * 7; m.vz = (to[2] - m.z) / d * 7;
      sim.event(EV.SPELL_LOOSE, m.def.elem, m.def.i ?? 6, m.x, m.y, m.z);
      // (salvo: at its third and fifth ranks they leave two, then three, at a time.)
      most = m.def.barrage ? 99 : m.def.salvo || 1;
      if (++salvo >= most) this.launchT = m.def.interval;
    }
    if (salvo && this.launchT <= 0) this.launchT = 0.1;
    for (const m of this.missiles) {
      m.age += dt;
      const e = m.def.elem;
      if (m.state !== 'seek') {
        this.slot(m.slot, p, out3);
        const K = 14;
        m.vx = (m.vx + (out3[0] - m.x) * K * K * dt) * Math.max(0, 1 - 2 * K * dt * 0.9);
        m.vy = (m.vy + (out3[1] - m.y) * K * K * dt) * Math.max(0, 1 - 2 * K * dt * 0.9);
        m.vz = (m.vz + (out3[2] - m.z) * K * K * dt) * Math.max(0, 1 - 2 * K * dt * 0.9);
        m.x += m.vx * dt; m.y += m.vy * dt; m.z += m.vz * dt;
        m.hoverT += dt;
        this.fx(FX.ORB, e, m.x, m.y, m.z, 0.1, 0, 1, 0, 0, 1, m.slot % 6 === 0 ? 7 : 0, 7, 0, m.seed);
        this.fx(FX.FLARE, e, m.x, m.y, m.z, 0.24, 0, 1, 0, 0, 0.6, 0, 0, 0.5, m.seed);
        keep.push(m);
        continue;
      }
      if (m.target && m.target.dead) m.target = this.nearestFoe(sim, m.x, m.y, m.z, REACH);
      const sp = Math.min(m.def.speed || 26, 7 + m.age * 90);
      let dx = m.vx, dy = m.vy, dz = m.vz;
      const L = 1 / (Math.hypot(dx, dy, dz) || 1);
      dx *= L; dy *= L; dz *= L;
      if (m.target) {
        const t = m.target, c = chestOf(t), d = 1 / (Math.hypot(t.x - m.x, c - m.y, t.z - m.z) || 1), bend = Math.min(1, dt * (6 + m.age * 10));
        dx += ((t.x - m.x) * d - dx) * bend; dy += ((c - m.y) * d - dy) * bend; dz += ((t.z - m.z) * d - dz) * bend;
        const N = 1 / (Math.hypot(dx, dy, dz) || 1);
        dx *= N; dy *= N; dz *= N;
      }
      m.vx = dx * sp; m.vy = dy * sp; m.vz = dz * sp;
      const step = sp * dt, end = this.trace(sim, m.x, m.y, m.z, dx, dy, dz, step);
      const foe = this.foeOn(sim, m.x, m.y, m.z, dx, dy, dz, end, 0.08);
      // (No further than you reach: there it goes out, as a bolt does.)
      if (!foe && Math.hypot(m.x - m.leash[0], m.y - m.leash[1], m.z - m.leash[2]) > REACH) { this.burst(FX.FLARE, e, m.x, m.y, m.z, 0.25, 0.04, 0.18, { alpha: 0.6 }); continue; }
      if (foe || end < step - 1e-4 || m.age > 4) {
        const t = foe ? foe.t : end, x = m.x + dx * t, y = m.y + dy * t, z = m.z + dz * t;
        if (foe) {
          this.hurt(sim, foe.k, m.def.dmg * (m.amp || 1), e, x, y, z, m.x, m.z, 10);
          // Arcing Missiles: a spark of it leaps on to another near.
          const o = m.def.arc ? this.nearestFoe(sim, x, y, z, 6, new Set([foe.k])) : null;
          if (o) {
            const oc = chestOf(o), L = Math.hypot(o.x - x, oc - y, o.z - z) || 1;
            this.hurt(sim, o, m.def.dmg * m.def.arc, e, o.x, oc, o.z, x, z, 5);
            this.burst(FX.BOLT, e, x, y, z, 0.3, 0.3, 0.16, { ax: (o.x - x) / L, ay: (oc - y) / L, az: (o.z - z) / L, len: L, extra: 0.6 });
          }
        }
        sim.event(EV.SPELL_BOOM, e, x, y, z, 0.5);
        this.burst(FX.FLARE, e, x, y, z, 0.4, 0.9, 0.16, { light: 10, lightR: 6 });
        this.burst(FX.SHOCK, e, x, y, z, 0.1, 0.8, 0.2);
        continue;
      }
      m.x += dx * step; m.y += dy * step; m.z += dz * step;
      this.fx(FX.ORB, e, m.x, m.y, m.z, 0.11, 0, 1, 0, 0, 1, 0, 0, 0, m.seed);
      this.fx(FX.TRAIL, e, m.x, m.y, m.z, 0.09, -dx, -dy, -dz, Math.min(m.age * sp, 1.6), 0.85, 0, 0, 0, m.seed);
      keep.push(m);
    }
    this.missiles = keep;
  }
}

installStaffShots(Casting, { chestOf, radiusOf, hash, smooth, clamp, EYE });
installTreeSpells(Casting, { chestOf, radiusOf, hash, smooth, clamp, EYE });
