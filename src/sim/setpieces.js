// The land's set pieces on the sim thread (src/core/setpieces.js says which lairs, and each one's rule in a sentence).
//
// A set piece is an ordinary lair of TripoWorld's (src/sim/tripo.js) with `set` on it: it wakes, sleeps and comes back as
// any lair does. While it's awake, the fight here runs over it: FIGHTS[key] has begin(F), step(F, dt), order(F, body) and
// end(F). F is the fight: its lair, its bodies, its clock, and whatever the rule keeps.
//
// What every fight is built of, so all twenty read alike:
// - T.open(F, m, secs): m takes more than a blow's worth for secs, and a gold ring is under it. That ring is the one sign
//   the whole lot share: it's open, strike now.
// - T.call(F, 'name'): one of its calls, said on the page (src/ui/wilds.js), each no oftener than it would be read.
// - Everything that hurts is a mark or a shot of sim.perils (T.mark keeps them, so they go when the fight does), so the
//   party and auto-play step out of them as they do every other.
// - order(F, body): what a player who knew the rule would do just now: { to: [x, z], urgent, still, face, hold, target,
//   cast }. The party does the first three (src/sim/hero.js), auto-play all but the last (posted with the perils:
//   src/sim/perils.js post, src/ui/autowarrens.js), and tools/setpieces/play.mjs plays each fight with a player who
//   follows it and one who doesn't, to see what knowing the rule is worth.
// - Nothing locks: a player who never learns the rule still wins, slower and bloodier. Each fight says how below.
import { EV, INPUT } from '../core/layout.js';
import { clamp, wrapAngle } from '../core/math.js';
import { covers } from '../core/perils.js';
import { WATERS } from '../core/lands.js';
import { RULE_CALL, SETPIECES, setCalls } from '../core/setpieces.js';
import { WILD } from '../core/wilds.js';
import { lairLevel } from '../core/tripo-monsters.js';
import { MOVES } from './moves.js';
import { ELEM, FX } from './spells.js';
import { STATE, TripoMonster } from './tripo.js';

const { FIRE, ARCANE, STORM, LIGHT, DRAIN, BONE, POISON, SPIRIT, STONE, FROST } = ELEM;
const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);
const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const yawTo = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
const K = (m, x) => m.opts.damage * x;
const tall = (m) => m.meta?.height || m.opts?.height || 1.8;
const CHILDREN = ['zombie_boy_1', 'zombie_boy_2', 'zombie_boy_3', 'zombie_girl_1', 'zombie_girl_2'];
const SPIDERS = ['spider_black', 'spider_red'];
const SALLOW = WATERS.find((w) => w.key === 'sallow');

// ---- what the fights are made of ---------------------------------------------------------------------------------------

class Kit {
  constructor(sim) { this.sim = sim; }
  get P() { return this.sim.perils; }
  get p() { return this.sim.player; }

  aff(m) { return this.sim.casting.affOf(m); }
  /** Held where it stands for secs, the stars over it (a great one too: holdFor shortens those). */
  stun(m, secs) { const a = this.aff(m); a.stun = Math.max(a.stun, secs); }
  stunned(m) { const a = this.sim.casting.aff.get(m); return !!a && (a.stun > 0 || a.freeze > 0); }
  busy(m) { return m.dead || m.buried || !!m.script || m.state !== STATE.MOVE || this.stunned(m); }

  /** A mark of this fight's: gone when the fight is. */
  mark(F, o) { const m = this.P.mark(o); F.marks.push(m); return m; }
  drop(F, m) { if (m) m.dead = true; this.P.marks = this.P.marks.filter((q) => !q.dead); F.marks = F.marks.filter((q) => !q.dead); }

  /** Open: it takes `share` of a blow for secs, with the gold ring under it. Shut again after, at what it takes at rest. */
  open(F, m, secs, share = 1.5) {
    if (m.dead) return;
    m.shrug = share; m.openT = secs;
    if (m.openRing && !m.openRing.dead) this.drop(F, m.openRing);
    m.openRing = this.mark(F, { ride: m, r: (m.opts.radius || 0.5) + 1.1, fuse: 0, life: secs, dmg: 0, elem: LIGHT, soak: true, quiet: true, tag: 'sp_open' });
    this.sim.casting.burst(FX.FLARE, LIGHT, m.x, m.y + tall(m) * 0.6, m.z, 0.3, 1.4, 0.3, { alpha: 0.9, light: 8, lightR: 6 });
  }
  isOpen(m) { return m.openT > 0; }
  shut(F, m) { m.openT = 0; m.shrug = m.rest ?? 1; if (m.openRing) { this.drop(F, m.openRing); m.openRing = null; } }

  /** One of its calls, by name: said on the page, no oftener than every `every` seconds. cost: not knowing the rule has
   * just cost you, and the rule itself is said after it (once, and not again for a good while). */
  call(F, name, every = 6, cost = false) {
    const t = this.sim.time;
    if (cost && t - (F.said.rule ?? -1e9) > 45) { F.said.rule = t; this.P.later(1.6, () => this.sim.event(EV.WILD, WILD.SET_CALL, F.i, RULE_CALL)); }
    if (t - (F.said[name] ?? -1e9) < every) return;
    F.said[name] = t;
    this.sim.event(EV.WILD, WILD.SET_CALL, F.i, F.calls.indexOf(name));
  }
  /** A small light thrown up at a body: something of the rule just counted. */
  spark(m, elem = LIGHT) { this.sim.casting.burst(FX.FLARE, elem, m.x, m.y + tall(m) * 0.7, m.z, 0.25, 1.1, 0.25, { alpha: 0.9, light: 6, lightR: 5 }); }

  /** Its body acts something out, stood where it is; fn part way through. False if it's busy (try again). */
  act(m, a) { return !this.stunned(m) && m.perform({ secs: 1.3, at: 0.45, ...a }); }

  /** Stood where it is, doing nothing of its own, while `while()` holds. */
  hold(m, on) {
    m.script = (k, dt) => {
      if (k.dead || !on()) { k.script = null; return false; }
      k.vx = k.vz = 0;
      if (k.clip !== k.idleClip && k.state === STATE.MOVE) k.setClip(k.idleClip);
      k.t += dt;
      return true;
    };
  }

  /** Walked by the fight: toward (or with away, from) a point at `speed`, while on() holds; kept within `leash` of home. */
  walk(m, to, speed, on, { away = false, leash = 0, home = null } = {}) {
    const sim = this.sim;
    m.script = (k, dt) => {
      if (k.dead || !on()) { k.script = null; k.vx = k.vz = 0; return false; }
      const [tx, tz] = to();
      let dx = tx - k.x, dz = tz - k.z;
      if (away) { dx = -dx; dz = -dz; }
      let L = Math.hypot(dx, dz) || 1;
      dx /= L; dz /= L;
      // (At the end of its tether: along it, not out past it.)
      if (leash && home) {
        const hx = k.x - home[0], hz = k.z - home[1], hd = Math.hypot(hx, hz);
        if (hd > leash) { const side = hx * dz - hz * dx > 0 ? 1 : -1; dx = -hz / hd * side - hx / hd * 0.5; dz = hx / hd * side - hz / hd * 0.5; L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L; }
      }
      const near = !away && Math.hypot(tx - k.x, tz - k.z) < 0.6;
      k.vx = near ? 0 : dx * speed; k.vz = near ? 0 : dz * speed;
      if (!near) k.yaw += clamp(wrapAngle(Math.atan2(dx, dz) - k.yaw), -dt * 7, dt * 7);
      const clip = near ? k.idleClip : k.rig.clips.run ? 'run' : 'walk';
      if (k.state === STATE.MOVE) k.setClip(clip);
      k.t += dt * (near ? 1 : clamp(speed / (k.rig.clips[k.clip]?.speed || 3), 0.5, 1.8));
      void sim;
      return true;
    };
  }

  /** Kept off: round whoever it's after at `r` metres, never closing to bite, while on() holds. (What only charges.) */
  prowl(m, r, speed, on, side = 1) {
    const p = this.p;
    m.script = (k, dt) => {
      if (k.dead || !on()) { k.script = null; k.vx = k.vz = 0; return false; }
      const a = Math.atan2(k.x - p.x, k.z - p.z) + side * 0.5, tx = p.x + Math.sin(a) * r, tz = p.z + Math.cos(a) * r;
      let dx = tx - k.x, dz = tz - k.z;
      const L = Math.hypot(dx, dz) || 1;
      dx /= L; dz /= L;
      const v = Math.min(speed, L * 3);
      k.vx = dx * v; k.vz = dz * v;
      // (Its eyes on you as it goes round.)
      k.yaw += clamp(wrapAngle(Math.atan2(p.x - k.x, p.z - k.z) - k.yaw), -dt * 6, dt * 6);
      const clip = k.rig.clips.walk ? 'walk' : k.rig.clips.run ? 'run' : k.idleClip;
      if (k.state === STATE.MOVE) k.setClip(clip);
      k.t += dt * clamp(v / (k.rig.clips[k.clip]?.speed || 3), 0.5, 1.8);
      return true;
    };
  }

  /** Head down a line at t, and then down it: the mark (its `then` is the fight's), and the body carried after. */
  ram(F, m, t, o = {}) {
    const d = gap(m, t), r = Math.min(o.r || 16, d + (o.past ?? 5)), fuse = o.fuse || 1;
    const mk = this.mark(F, { shape: 'line', x: m.x, z: m.z, yaw: yawTo(m, t), r, w: o.w || 1.4, fuse, dmg: K(m, o.k || 2.2), knock: 5, elem: o.elem ?? STONE, from: m, aim: t, lock: o.lock ?? 0.55,
      tag: o.tag || 'sp_ram', then: o.then });
    let c = 0;
    const run = m.rig.clips.run ? 'run' : 'walk', secs = 0.4;
    m.state = STATE.MOVE; m.act = null;
    m.script = (k, dt) => {
      c += dt;
      if (k.dead || c > fuse + secs + 0.2) { k.script = null; k.vx = k.vz = 0; k.setClip(k.idleClip); return false; }
      k.yaw += clamp(wrapAngle(mk.yaw - k.yaw), -dt * 9, dt * 9);
      const go = c > fuse && c < fuse + secs;
      k.vx = go ? Math.sin(mk.yaw) * (r - 1) / secs : 0; k.vz = go ? Math.cos(mk.yaw) * (r - 1) / secs : 0;
      k.setClip(go ? run : k.idleClip);
      k.t += dt * (go ? 1.8 : 1);
      return true;
    };
    this.sim.event(EV.GRUNT, m.x, m.y + 1.2, m.z, 2);
    return mk;
  }

  /** Struck by something of the fight's own making: a share of its life, to your credit. */
  wound(m, share) { if (m.dead) return; m.hp -= m.maxHp * share; m.playerHitT = this.sim.time; }
  mend(m, share) { if (!m.dead) m.hp = Math.min(m.maxHp, m.hp + m.maxHp * share); }

  /** More of them, stood round (x, z), after you. */
  adds(F, x, z, pick, n, o = {}) {
    const W = this.sim.wilds, room = W.room();
    if (room < 2) return null;
    const lvl = lairLevel(F.lair), lair = W.stand({ tag: 'set', x, z, r: o.r ?? 3, pick, n: Math.min(n, room - 1), tricks: false, lvl,
      set: (q) => { q.opts.sight = 50; q.opts.leash = 80; q.aggro = true; q.idleT = 0; o.set?.(q); } });
    lair.lvl = lvl;
    F.adds.push(lair);
    return lair;
  }

  /** A clear spot `r` from (x, z), toward angle a (turned on if that's in something). */
  spot(x, z, r, a) {
    for (let i = 0; i < 12; i++) {
      const b = a + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.5, qx = x + Math.sin(b) * r, qz = z + Math.cos(b) * r;
      if (!this.sim.world.inside(qx, qz, 0.9)) return [qx, qz];
    }
    return [x, z];
  }

  /** Put somewhere else, between ticks. home: and that's where it lives now (not for one only moved about its own ground). */
  place(m, x, z, home = false) { m.x = x; m.z = z; m.y = this.sim.world.height(x, z); m.vx = m.vz = 0; if (home) { m.home[0] = x; m.home[1] = z; } }
  /** What you're doing with your hands just now: walking (not merely being knocked about), or a spell just loosed. */
  loud() { const i = this.sim.input, c = this.sim.casting; return Math.hypot(i[INPUT.MOVE_X] || 0, i[INPUT.MOVE_Z] || 0) > 0.25 || this.sim.time - (c.castAt ?? -9) < 0.4 || !this.p.onGround; }
}

// ---- the twenty ----------------------------------------------------------------------------------------------------------
// (life: [the chief's, the rest's], how much more of it than their kind has at a plain lair: see SetPieces.begin.)

export const FIGHTS = {
  // 1. The Lantern-Child (lost_children). One of the dead children carries a light (a ring the colour of flame under it)
  // and keeps seven metres from you while any of the others stands; the rest see by it and come quick. Put the light out
  // and they grope: slow, short-sighted, soft.
  // Not knowing: three quick children to kill first and then one that stands waiting. They're level 1.
  lantern_child: {
    life: [1, 4],
    begin(T, F) {
      const b = F.bearer = F.own[0], p = T.p;
      for (const m of F.own) { m.baseSpeed = m.opts.speed; if (m !== b) m.opts.speed = m.baseSpeed * 1.2; }
      b.opts.speed = 3.6; b.opts.damage *= 0.5; b.maxHp *= 0.6; b.hp = b.maxHp;
      F.light = T.mark(F, { ride: b, r: 1.5, fuse: 0, life: 1e6, dmg: 0, elem: FIRE, soak: true, quiet: true, tag: 'sp_light' });
      // (Away from you inside seven metres, never out of its own glade; and nowhere at all once it's the last.)
      T.walk(b, () => [p.x, p.z], 3.6, () => !b.dead, { away: true, leash: 14, home: [F.lair.x, F.lair.z] });
      const walk = b.script;
      b.script = (k, dt, sim, q) => {
        const alone = F.own.every((m) => m === b || m.dead);
        if (alone || gap(k, p) > 7 || p.dead || !F.engaged) { k.vx = k.vz = 0; if (k.state === STATE.MOVE) k.setClip(k.idleClip); k.t += dt; return true; }
        return walk(k, dt, sim, q);
      };
    },
    step(T, F) {
      const b = F.bearer;
      if (b.dead && !F.out) {
        F.out = true;
        T.call(F, 'out');
        for (const m of F.own) if (!m.dead) { m.opts.speed = m.baseSpeed * 0.5; m.opts.sight = 6; m.rest = 1.6; m.shrug = 1.6; m.aggro = gap(m, T.p) < 6; }
      } else if (!b.dead && F.engaged && gap(b, T.p) < 7) T.call(F, 'flees', 30);
    },
    order(T, F) { return F.bearer.dead ? null : { target: F.bearer.id }; },
  },

  // 2. The Powder Cache (goblin_camp). Their powder's the ring in the middle of the camp. One of them hangs back and throws
  // fire-pots at you. A pot that lands on the powder lights it: a second and three quarters, and everything within seven
  // metres goes up, goblins first. Stand on it to draw the pot, and be gone.
  // Not knowing: four goblins fought as any; and if a pot finds the powder with you by it, the warning's on the ground
  // with time to walk out of it.
  powder_cache: {
    life: [1, 3],
    begin(T, F) {
      const p = T.p, s = F.thrower = F.own[0];
      F.cache = { x: F.lair.x, z: F.lair.z, live: true };
      F.cacheMark = T.mark(F, { x: F.cache.x, z: F.cache.z, r: 1.9, fuse: 0, life: 1e6, dmg: 0, elem: STONE, soak: true, quiet: true, tag: 'sp_cache' });
      F.next = 2.5;
      // (The thrower keeps ten metres off, where it can be seen to be the one throwing.)
      T.walk(s, () => [p.x, p.z], s.opts.speed * 0.8, () => !s.dead && F.engaged && gap(s, p) < 9 && s.state === STATE.MOVE, { away: true, leash: 20, home: [F.lair.x, F.lair.z] });
      F.keepOff = s.script; s.script = null;
    },
    step(T, F, dt) {
      const p = T.p, s = F.thrower;
      if (s.dead || !F.engaged) return;
      if (!s.script && gap(s, p) < 8 && s.state === STATE.MOVE && !T.stunned(s)) s.script = F.keepOff;
      if ((F.next -= dt) > 0) return;
      const d = gap(s, p);
      if (d > 22 || T.stunned(s) || s.state !== STATE.MOVE) { F.next = 0.4; return; }
      s.script = null;
      if (!T.act(s, { clip: 'atk1', face: p, fn: () => {
        if (s.dead || p.dead) return;
        const on = F.cache.live && Math.hypot(p.x - F.cache.x, p.z - F.cache.z) < 3;
        F.pot = T.P.lob([s.x, s.y + tall(s) * 0.8, s.z], { x: p.x, z: p.z, r: 2.5, dmg: K(s, 1.4), life: 4, dps: K(s, 1.1), elem: FIRE, follow: p, lock: 0.45, from: s, tag: 'sp_pot',
          then: (q) => { F.pot = null; if (F.cache.live && Math.hypot(q.x - F.cache.x, q.z - F.cache.z) < 3.3) FIGHTS.powder_cache.light(T, F, s); } }, { time: 1.35, look: 'flask', size: 0.3 });
        F.marks.push(F.pot);
        if (on) T.P.later(0.6, () => T.call(F, 'thrown', 0));
      } })) { F.next = 0.3; return; }
      F.next = rnd(5, 6.5);
    },
    light(T, F, s) {
      F.cache.live = false;
      T.drop(F, F.cacheMark);
      T.call(F, 'lit', 0);
      T.mark(F, { x: F.cache.x, z: F.cache.z, r: 7, fuse: 1.75, dmg: K(s, 5), knock: 7, elem: FIRE, tag: 'sp_blast', life: 2.5, dps: K(s, 1),
        then: (q) => {
          let n = 0;
          for (const m of F.bodies()) if (!m.dead && Math.hypot(m.x - q.x, m.z - q.z) < 7.3) { T.wound(m, 0.85); T.stun(m, 2); n++; }
          T.sim.event(EV.GROUND, q.x, q.y, q.z);
          T.call(F, n ? 'blown' : 'wasted', 0);
        } });
    },
    // (On the powder till the pot's in the air and has stopped following; then the marks say run, as any mark does.)
    order(T, F) { return F.cache.live && !F.thrower.dead && !(F.pot && F.pot.t > F.pot.fuse * F.pot.lock) ? { to: [F.cache.x, F.cache.z] } : null; },
  },

  // 3. The Little Choir (dark_children_s). They sing in turn: a ring out to fifteen metres, too wide to run out of, with one
  // still place, at the singer's feet. Run in, and it's sung itself hoarse beside you. With one of them down, the singer
  // walks as it sings.
  // Not knowing: the ring is drawn on the ground with its hole in it; what a song costs is near half a life, and one comes
  // round every six seconds or so. (It was two fifths, every eight: whoever stood and shot ended either side of the judge's
  // two fifths of a life, by chance. tools/setpieces/judge.mjs, teeth.)
  little_choir: {
    life: [1, 9],
    bite: 0.6,
    begin(T, F) { F.next = 5; F.turn = 0; },
    step(T, F, dt) {
      // (A singer killed mid-song takes its ring with it.)
      if (F.song && (F.song.dead || F.singer?.dead)) { if (!F.song.dead) T.drop(F, F.song); F.song = null; F.next = rnd(5, 7); }
      if (!F.engaged || F.song || (F.next -= dt) > 0) return;
      const live = F.own.filter((m) => !m.dead);
      if (!live.length) return;
      const s = live[F.turn++ % live.length], p = T.p;
      if (T.busy(s) || gap(s, p) > 11) { F.next = 0.4; return; }
      const walks = live.length < F.own.length, fuse = 3;
      T.call(F, walks ? 'walks' : 'sings', walks ? 20 : 8);
      T.sim.event(EV.ROAR, s.x, s.y + 1, s.z, 0.8);
      s.state = STATE.MOVE; s.act = null;
      F.song = T.mark(F, { shape: 'ring', x: s.x, z: s.z, ride: walks ? s : null, r: 15, r0: 2.8, fuse, dmg: K(s, 36), knock: 2, elem: SPIRIT, from: s, tag: 'sp_choir',
        then: (q, P, inside, struck) => { F.song = null; F.next = rnd(5.5, 7); if (struck.includes(p)) T.call(F, 'sings', 1e9, true); if (!s.dead) { T.open(F, s, 3.2, 1.7); T.stun(s, 2); T.call(F, 'hoarse', 20); } } });
      F.singer = s;
      if (walks) T.walk(s, () => [p.x, p.z], 1.4, () => F.song && !F.song.landed, { away: true, leash: 18, home: [F.lair.x, F.lair.z] });
      else T.hold(s, () => F.song && !F.song.landed);
    },
    order(T, F, b) {
      const q = F.song, s = F.singer;
      if (!q || q.landed || !s || s.dead) return null;
      if (Math.hypot(b.x - q.x, b.z - q.z) > q.r + 1) return null;
      const a = Math.atan2(b.x - s.x, b.z - s.z);
      return { to: [s.x + Math.sin(a) * 1.5, s.z + Math.cos(a) * 1.5], urgent: true, run: true, target: s.id };
    },
  },

  // 4. The Miller's Company (mill_dolls). The dolls only move while you aren't looking (ai stalker, as their kind is), and
  // stood still they're hard: a quarter of a blow. One that's been moving unseen for most of a second and is then looked
  // at is caught mid-step: open three seconds and a half. With three of them you can't watch all, so the fight is turning
  // on whichever creaks. Stared at for four seconds, one can't hold still: it lurches at you (a blow, if that brings it in reach), and is caught for a second and a half.
  // Not knowing: a quarter of a blow on whatever you stare at, and the windows that come of turning to see what bit you.
  millers_company: {
    life: [1, 4],
    HARD: 0.25,
    begin(T, F) { for (const m of F.own) { m.rest = 0.25; m.shrug = 0.25; m.unseen = 0; m.stare = 0; m.onSpell = () => { if (!T.isOpen(m)) T.call(F, 'rings', 14); }; } F.creakT = 0; },
    step(T, F, dt) {
      const p = T.p, HARD = FIGHTS.millers_company.HARD;
      F.creakT -= dt;
      for (const m of F.own) {
        if (m.dead) continue;
        if (!m.aggro) { m.shrug = 1; m.unseen = 0; m.stare = 0; continue; }
        const w = m.watched(T.sim, p);
        if (!w) {
          m.stare = 0;
          if (m.speed > 0.4) m.unseen += dt;
          if (m.unseen > 0.3 && F.creakT <= 0 && gap(m, p) < 13) { F.creakT = 0.7; T.sim.event(EV.GRUNT, m.x, m.y + 1, m.z, 1); T.call(F, 'creak', 12); }
        } else {
          if (m.unseen >= 0.8 && !T.isOpen(m)) { T.open(F, m, 3.5, 1.7); T.call(F, 'caught', 10); m.stare = 0; }
          m.unseen = 0;
          // Stared at: it holds as long as it can, and then it can't.
          if (!T.isOpen(m) && gap(m, p) < 32 && (m.stare += dt) >= 4) {
            m.stare = 0;
            const a = yawTo(m, p), far = Math.min(4.5, Math.max(0, gap(m, p) - 1.6));
            const [x, z] = [m.x + Math.sin(a) * far, m.z + Math.cos(a) * far];
            if (!T.sim.world.inside(x, z, 0.8)) T.place(m, x, z);
            T.sim.event(EV.GRUNT, m.x, m.y + 1, m.z, 2);
            T.open(F, m, 1.5, 1.7); T.call(F, 'blinks', 15);
            if (gap(m, p) < (m.opts.reach || 1.6) + 0.9) p.damage(T.sim, K(m, 1.5), m.x, m.z, 2);
          }
        }
        if (!T.isOpen(m)) m.shrug = HARD;
      }
    },
    // Its back to the nearest of them until that one's close and has been walking; then round on it.
    order(T, F, b) {
      const live = F.own.filter((m) => !m.dead && m.aggro);
      if (!live.length) return null;
      const open = live.filter((m) => T.isOpen(m) && gap(m, b) < 9.5).sort((a, c) => gap(a, b) - gap(c, b))[0];
      if (open) return { target: open.id, face: yawTo(b, open) };
      const n = live.reduce((a, c) => (gap(a, b) < gap(c, b) ? a : c)), d = gap(n, b);
      if (n.unseen >= 0.8 && d < 6.5) return { target: n.id, face: yawTo(b, n) };
      // (Baited five seconds and it hasn't come, a fence between perhaps: at it as anyone would be for five, and it
      // lurches in its time.)
      const t = T.sim.time;
      if (t < (F.plainTill || 0)) return { target: n.id };
      if (!F.baitFrom || t - F.baitSeen > 1) F.baitFrom = t;
      F.baitSeen = t;
      if (t - F.baitFrom > 5) { F.plainTill = t + 5; F.baitFrom = 0; return { target: n.id }; }
      return { face: yawTo(n, b), hold: true };
    },
  },

  // 5. Greymuzzle (werewolf). Too quick to hurt while it runs: a third of a blow. It never stands and bites (its reach is nothing): it goes round
  // you at nine metres and pounces down a line, every four seconds or so; step (or roll) out and it lands winded, open
  // two seconds and a half. If the pounce finds you, it mends.
  // Not knowing: a third of a blow is still a blow, and stepping out of a line on the ground is what anyone does. This
  // is the plain form of the thing, six levels in: the fights after it ask for more than a sidestep.
  greymuzzle: {
    life: [6, 1],
    begin(T, F) { const m = F.boss; m.rest = 0.33; m.shrug = 0.33; m.opts.reach = 0.1; F.next = 3; F.howl = 9; },
    step(T, F, dt) {
      const m = F.boss, p = T.p;
      if (m.dead || !m.aggro) return;
      // (Between pounces it's round you at nine metres, not at your throat: the fight is the pounce.)
      if (!m.script && m.state === STATE.MOVE && !T.stunned(m) && !p.dead) T.prowl(m, 9, m.opts.speed, () => m.aggro && !T.stunned(m) && !T.p.dead, F.side = -(F.side || 1));
      // (And now and then it howls, a ring along the ground to be jumped.)
      if ((F.howl -= dt) <= 0 && !T.stunned(m) && gap(m, p) < 14) { F.howl = rnd(11, 15); MOVES.howlWave(T.P, m, p, K(m, 1)); T.sim.event(EV.ROAR, m.x, m.y + 1.5, m.z, 1.2); }
      if ((F.next -= dt) > 0) return;
      const d = gap(m, p);
      if (d < 1.8 || d > 17 || T.stunned(m) || m.state !== STATE.MOVE || !T.sim.world.sees(m.x, m.y + 1, m.z, p.x, p.y + 1, p.z)) { F.next = 0.3; return; }
      const low = m.hp < m.maxHp * 0.4;
      T.ram(F, m, p, { r: 19, k: 2.3, w: 1.5, past: 6, fuse: low ? 0.95 : 1.15, lock: 0.5, elem: SPIRIT, tag: 'sp_pounce',
        then: (q, P, inside, struck) => {
          if (m.dead) return;
          if (struck.length) { T.mend(m, 0.04); T.call(F, 'fed', 12, true); } else { T.stun(m, 2.4); T.open(F, m, 2.6, 1.7); T.call(F, 'winded', 9); }
        } });
      F.next = low ? rnd(3.4, 4.2) : rnd(4.4, 5.6);
    },
  },

  // 6. The Ring of Horns (goat_ring). The Ram-Father's hide turns spells: a fifth of a blow. None of them stands and
  // butts: they go round you, ten metres off, and charge in turn, every three seconds, down a line at you, and a charge that carries on into one of their own fells both: the one struck loses a quarter of its
  // life, and the Ram-Father, struck or striking, reels open for five seconds. So stand with him behind you.
  // Not knowing: kill the two lesser goats as you'd kill any, and the Ram-Father, with none of his own to butt, is
  // Greymuzzle over again at half a blow: sidestep his charge and he stands blown a while.
  ring_of_horns: {
    life: [5, 2.5],
    begin(T, F) { const m = F.boss; for (const g of F.own) g.opts.reach = 0.1; m.rest = 0.2; m.shrug = 0.2; m.onSpell = () => { if (m.shrug < 1) T.call(F, 'glance', 14, !F.alone); }; F.next = 4; F.turn = 0; },
    step(T, F, dt) {
      const boss = F.boss, p = T.p, lesser = F.own.filter((m) => m !== boss && !m.dead);
      if (!boss.dead && !lesser.length && !F.alone) { F.alone = true; boss.rest = 0.5; if (!T.isOpen(boss)) boss.shrug = 0.5; T.call(F, 'alone', 0); }
      if (!F.engaged) return;
      // (They don't stand and butt: each goes round you, ten metres off, till its turn to put its head down.)
      F.own.forEach((g, i) => { if (!g.dead && g.aggro && !g.script && g.state === STATE.MOVE && !T.stunned(g)) T.prowl(g, g === boss ? 8 : 11, g.opts.speed * 0.8, () => g.aggro && !T.stunned(g) && !T.p.dead, i % 2 ? 1 : -1); });
      if ((F.next -= dt) > 0) return;
      const live = F.own.filter((m) => !m.dead && m.aggro && !T.stunned(m));
      const m = live.length ? live[F.turn++ % live.length] : null;
      if (!m) { F.next = 0.5; return; }
      const d = gap(m, p);
      if (d < 2.5 || d > 18 || T.stunned(m) || m.state !== STATE.MOVE) { F.next = 0.3; return; }
      T.ram(F, m, p, { r: 18, k: 2.2, past: 8, fuse: 1.4, lock: 0.7, tag: 'sp_ram',
        then: (q, P, inside, struck) => {
          if (m.dead) return;
          const hit = F.own.filter((g) => g !== m && !g.dead && covers(q, g.x, g.z, 0.4 + (g.opts.radius || 0.5)) && gap(g, m) > 1.2);
          if (!hit.length) { if (F.alone && !struck.length) { T.stun(m, 2.5); T.open(F, m, 2.8, 1.6); T.call(F, 'winded', 9); } return; }
          T.stun(m, 3);
          for (const g of hit) { T.stun(g, 4); T.wound(g, g === boss ? 0.1 : 0.25); T.spark(g); }
          if (m !== boss) T.wound(m, 0.1);
          if (!boss.dead && (m === boss || hit.includes(boss))) { T.stun(boss, 5); T.open(F, boss, 5, 1.7); T.call(F, 'horns', 6); }
          T.sim.event(EV.GROUND, q.x, q.y, q.z);
        } });
      F.next = F.alone ? rnd(3, 4) : rnd(2.6, 3.4);
    },
    // Before the Ram-Father, on the side his nearest goat's on: its line to you runs on into him.
    order(T, F, b) {
      const boss = F.boss;
      if (boss.dead || F.alone || T.isOpen(boss)) return boss.dead ? null : { target: boss.id };
      const g = F.own.filter((m) => m !== boss && !m.dead && !T.stunned(m)).sort((a, c) => gap(a, boss) - gap(c, boss))[0];
      if (!g || gap(g, boss) < 3.5) return null;
      const a = yawTo(boss, g);
      return { to: [boss.x + Math.sin(a) * 3, boss.z + Math.cos(a) * 3], target: g.id };
    },
  },

  // 7. The Keeper of the Cairns (cairn_keepers). Every dozen seconds, with you inside fourteen metres, he stops to chant:
  // a ring fills at his feet over five seconds. Three blows on him before it's full (each throws a light, and the count's
  // called), or a stun or a freeze, and the word breaks: stunned and open four seconds. If it fills, two more of the dead
  // come up out of the cairns and he mends.
  // Not knowing: more children to kill each time, four at most at once, and three raisings in all.
  cairn_keeper: {
    life: [8, 4],
    bite: 1.4,
    begin(T, F) {
      const m = F.boss;
      m.onSpell = (sim, dealt, elem, fx, fz, x, z) => { const c = F.chant; if (!c || dealt < m.maxHp * 0.004 || sim.time - c.last < 0.2 || Math.hypot(x - m.x, z - m.z) > 3.4 + (m.opts.radius || 0.5)) return; c.last = sim.time; c.hits++; T.spark(m); if (c.hits === 1) T.call(F, 'twice', 0); else if (c.hits === 2) T.call(F, 'once', 0); };
      F.next = 6; F.raised = 0;
    },
    step(T, F, dt) {
      const m = F.boss;
      if (m.dead) { if (F.chant) { T.drop(F, F.chant.mark); F.chant = null; } return; }
      const c = F.chant;
      if (c) {
        c.t += dt;
        if (c.hits >= 3 || T.stunned(m)) {
          T.drop(F, c.mark); F.chant = null; F.next = rnd(10, 13);
          m.state = STATE.MOVE; m.act = null; m.setClip(m.idleClip);
          T.stun(m, 3); T.open(F, m, 4, 1.7); T.call(F, 'broken', 0);
        } else if (c.t >= c.secs) {
          F.chant = null; F.next = rnd(11, 14);
          const alive = F.bodies().filter((q) => !q.dead && q !== m).length;
          if (alive < 5 && F.raised < 3 && T.adds(F, m.x, m.z, CHILDREN, 3, { r: 4 })) { F.raised++; T.mend(m, 0.1); }
          T.call(F, 'raised', 0, true);
          // (And the word itself, finished, comes at you along the ground.)
          if (!T.p.dead) MOVES.boneMarch(T.P, m, T.p, K(m, 1.4));
        }
        return;
      }
      if (!m.aggro || T.isOpen(m) || (F.next -= dt) > 0) return;
      if (T.busy(m) || gap(m, T.p) > 14) { F.next = 0.4; return; }
      const secs = 5;
      if (!T.act(m, { clip: 'roar', secs, at: 1e9 })) { F.next = 0.3; return; }
      F.chant = { t: 0, secs, hits: 0, last: -9, mark: T.mark(F, { ride: m, r: 2.3, fuse: secs, dmg: 0, elem: BONE, soak: true, quiet: true, tag: 'sp_chant' }) };
      T.call(F, 'chants', 0);
      T.sim.event(EV.CHANT, m.x, m.y + 1.5, m.z);
    },
    order(T, F) { return F.chant && !F.boss.dead ? { target: F.boss.id } : null; },
  },

  // 8. Cindermaw (falls_drake). While it has fire in it the heat off its scales leaves two fifths of a blow. It holds three
  // breaths (three embers trail behind it, one for each) and can't help spending one on whatever stands inside nine
  // metres and a half: a wide cone, a second's warning, and only eight metres long. Stand between the two and it's drawn
  // and can't reach you. A breath that burns nobody is spent; one that burns you isn't. At none it's dull and open six
  // seconds, then the fire's back.
  // Not knowing: fought close, as everything else is, the cone is too wide to step out of sideways most times; a roll
  // through it, or two fifths of a blow till it's dead.
  cindermaw: {
    life: [5, 2],
    // (It breathes at anything inside DRAW, and the breath is LONG: between the two, a metre and a half, you draw it and
    // it can't reach you. A spell reaches nine.)
    DRAW: 9.6, LONG: 8,
    begin(T, F) { const m = F.boss; m.opts.ai = 'melee'; m.rest = 0.4; m.shrug = 0.4; F.fire = 3; F.next = 4; F.pips = []; FIGHTS.cindermaw.pips(T, F); },
    pips(T, F) {
      for (const q of F.pips) T.drop(F, q);
      F.pips = [];
      const m = F.boss;
      if (m.dead) return;
      for (let i = 0; i < F.fire; i++) F.pips.push(T.mark(F, { ride: m, ahead: -(m.opts.radius + 0.9 + i * 0.8), r: 0.32, fuse: 0, life: 1e6, dmg: 0, elem: FIRE, soak: true, quiet: true, tag: 'sp_ember' }));
    },
    step(T, F, dt) {
      const m = F.boss, p = T.p, C = FIGHTS.cindermaw;
      if (m.dead) return;
      if (F.spent > 0) { if ((F.spent -= dt) <= 0) { F.fire = 3; FIGHTS.cindermaw.pips(T, F); T.call(F, 'stoked', 0); } return; }
      if (!m.aggro || (F.next -= dt) > 0) return;
      const d = gap(m, p);
      if (d > C.DRAW || T.busy(m) || !T.sim.world.sees(m.x, m.y + 1, m.z, p.x, p.y + 1, p.z)) { F.next = 0.3; return; }
      const secs = 1.9;
      if (!T.act(m, { clip: 'breath', face: p, secs, at: 1e9 })) { F.next = 0.3; return; }
      T.mark(F, { shape: 'cone', x: m.x, z: m.z, yaw: yawTo(m, p), r: C.LONG, half: 0.62, fuse: 1.1, dmg: K(m, 2.4), life: 1.3, dps: K(m, 1.2), elem: FIRE, from: m, aim: p, lock: 0.7, tag: 'sp_breath',
        then: (q, P, inside, struck) => {
          if (m.dead) return;
          T.sim.event(EV.FIRE_HIT, q.x + Math.sin(q.yaw) * 5, q.y + 0.05, q.z + Math.cos(q.yaw) * 5);
          if (struck.length) { T.call(F, 'fed', 0, true); return; }
          F.fire--; FIGHTS.cindermaw.pips(T, F);
          if (F.fire <= 0) { F.spent = 6; T.stun(m, 1.5); T.open(F, m, 6, 1.7); T.call(F, 'spent', 0); } else T.call(F, F.fire === 2 ? 'two' : 'one', 0);
        } });
      F.next = rnd(4, 5.5);
    },
    // At the end of its breath's reach, where it's drawn and can't burn; and while it's hot, its keepers.
    order(T, F, b) {
      const m = F.boss, C = FIGHTS.cindermaw;
      if (m.dead) return null;
      if (T.isOpen(m)) return { target: m.id };
      const k = F.own.filter((q) => q !== m && !q.dead && gap(q, b) < 9).sort((a, c) => gap(a, b) - gap(c, b))[0], o = k ? { target: k.id } : { target: m.id };
      const d = gap(m, b);
      if (b === T.p && m.aggro && (d < C.LONG + 0.5 || d > C.DRAW - 0.4)) { const a = Math.atan2(b.x - m.x, b.z - m.z), r = (C.LONG + C.DRAW) / 2 + 0.1; o.to = [m.x + Math.sin(a) * r, m.z + Math.cos(a) * r]; }
      return o;
    },
  },

  // 9. The Stragglers' Fever (thorn_stragglers). The Fever-Bearer coughs it onto you (it doesn't hurt and can't be stepped
  // out of: it's the fight's premise): a ring on you that bites, twelve seconds, and then breaks in you for a fifth of your
  // life. While you carry it they back away from you, slower than you walk. Touch one and it's theirs: two fifths of its
  // life, stunned, and you're clean.
  // Not knowing: about two fifths of a life each time it runs its course, and they're still only four.
  stragglers_fever: {
    life: [5, 2.5],
    begin(T, F) { F.next = 5; F.immune = 0; },
    clear(T, F) { if (F.fever) { T.drop(F, F.fever.mark); F.fever = null; } for (const m of F.own) if (m.fled) { m.script = null; m.fled = false; } },
    step(T, F, dt) {
      const p = T.p, boss = F.boss, live = F.own.filter((m) => !m.dead), fv = F.fever, C = FIGHTS.stragglers_fever;
      if (fv) {
        fv.t += dt;
        if (p.dead || !live.length) { C.clear(T, F); return; }
        for (const m of live) {
          if (gap(m, p) < 1.8 + (m.opts.radius || 0.5)) {
            C.clear(T, F);
            T.wound(m, m === boss ? 0.2 : 0.42); T.stun(m, 3.5); T.open(F, m, 4, m === boss ? 1.7 : 1.4);
            T.sim.casting.burst(FX.PUFF, POISON, m.x, m.y + 1, m.z, 0.5, 2.4, 0.8, { alpha: 0.9 });
            F.immune = T.sim.time + 6; F.next = rnd(6, 8);
            T.call(F, 'given', 0);
            return;
          }
          if (!m.fled && !T.stunned(m)) { m.fled = true; m.state = STATE.MOVE; m.act = null; T.walk(m, () => [p.x, p.z], m === boss ? 3.5 : 3.9, () => !!F.fever, { away: true, leash: 22, home: [F.lair.x, F.lair.z] }); }
        }
        if (fv.t >= 8 && !fv.hurried) { fv.hurried = true; T.call(F, 'hurry', 0); }
        if (fv.t >= 12) {
          C.clear(T, F);
          T.P.hurt(p, p.maxHp * 0.2, p.x, p.z, null, false, 'sp_fever');
          F.immune = T.sim.time + 5; F.next = rnd(6, 8);
          T.call(F, 'burst', 0, true);
        }
        return;
      }
      if (boss.dead || !boss.aggro || T.sim.time < F.immune || (F.next -= dt) > 0) return;
      if (T.busy(boss) || gap(boss, p) > 18) { F.next = 0.4; return; }
      if (!T.act(boss, { clip: 'roar', face: p, secs: 1.5, at: 1.1, fn: () => {
        if (boss.dead || p.dead || F.fever) return;
        F.fever = { t: 0, mark: T.mark(F, { ride: p, r: 1.5, fuse: 0, life: 12.5, dmg: 0, dps: p.maxHp * 0.02, elem: POISON, soak: true, quiet: true, tag: 'sp_fever' }) };
        T.sim.casting.burst(FX.PUFF, POISON, p.x, p.y + 1, p.z, 0.5, 2.4, 0.8, { alpha: 0.9 });
        T.call(F, 'yours', 0);
      } })) { F.next = 0.3; return; }
      F.next = rnd(8, 10);
    },
    end(T, F) { FIGHTS.stragglers_fever.clear(T, F); },
    order(T, F, b) {
      if (!F.fever || b !== T.p) return null;
      const live = F.own.filter((m) => !m.dead);
      if (!live.length) return null;
      const n = live.reduce((a, c) => (gap(a, b) < gap(c, b) ? a : c));
      return { to: [n.x, n.z], urgent: true, run: true, target: n.id };
    },
  },

  // 10. The Drowned Bride (sallow_drowned). The lake is theirs: in Sallowmere the Bride takes a seventh of a blow and her
  // drowned three tenths, and they mend. Her drowned come up the shore after you and are dry, and as any of their kind,
  // three seconds out of it. She stays in the shallows, and when you're inside fifteen metres she reaches for you: a wide
  // cone you can't step out of sideways, a second and a half. Caught in it you're dragged to the water and she mends. Be
  // out past its end and it hauls her up the shore instead: stranded, open seven seconds. You take cold while you stand
  // in the lake.
  // Not knowing: her drowned die on the shore as any would; and when they're dead (or after a minute and a half) she
  // comes up the shore herself, where she takes three fifths of a blow.
  drowned_bride: {
    life: [7, 3.5],
    bite: 1.2,
    REACH: 15,
    wet(x, z) { return Math.hypot(x - SALLOW.x, z - SALLOW.z) < SALLOW.r; },
    // A place `inn` metres in from the shore (out of it, under nothing), toward (x, z) from the lake's middle.
    shore(x, z, inn) { const a = Math.atan2(x - SALLOW.x, z - SALLOW.z); return [SALLOW.x + Math.sin(a) * (SALLOW.r - inn), SALLOW.z + Math.cos(a) * (SALLOW.r - inn)]; },
    spawn(T, lair, m) {
      // (Stood in the water as they wake, a hundred metres from you: the lair's own ground is up the shore.)
      const a = Math.atan2(lair.x - SALLOW.x, lair.z - SALLOW.z) + rnd(-0.14, 0.14), r = SALLOW.r - rnd(4, 10);
      T.place(m, SALLOW.x + Math.sin(a) * r, SALLOW.z + Math.cos(a) * r, true);
    },
    begin(T, F) {
      for (const m of F.own) { m.dryT = 0; m.rest = m === F.boss ? 0.15 : 0.3; m.shrug = m.rest; m.opts.leash = 70; m.opts.sight = 34; }
      F.next = 5; F.coldT = 0;
    },
    step(T, F, dt) {
      const D = FIGHTS.drowned_bride, p = T.p, bride = F.boss, lost = F.own.filter((m) => m !== bride && m.dead).length;
      for (const m of F.own) {
        if (m.dead) continue;
        const wetRest = m === bride ? 0.15 : 0.3, dryRest = m === bride ? 0.6 : 1;
        if (D.wet(m.x, m.z)) { m.dryT = 0; m.rest = wetRest; if (m.hp < m.maxHp && F.engaged) m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.02 * dt); }
        else if ((m.dryT += dt) > 3) m.rest = dryRest;
        if (!T.isOpen(m)) m.shrug = m.rest;
      }
      // You, in the lake: the cold of it.
      if (!p.dead && D.wet(p.x, p.z) && F.engaged && (F.coldT -= dt) <= 0) { F.coldT = 1; T.P.hurt(p, p.maxHp * 0.04, p.x, p.z, null, false, 'sp_cold'); T.call(F, 'cold', 12, true); }
      if (bride.dead) return;
      if (lost >= F.own.length - 1) F.aloneT = (F.aloneT || 0) + dt;
      if (!F.ashore && (F.aloneT > 30 || F.t > 120)) { F.ashore = true; bride.script = null; T.call(F, 'comes', 0); }
      if (F.ashore || !bride.aggro) return;
      if (F.strand > 0) { F.strand -= dt; return; }
      // In the shallows, on your side of the lake.
      if (!bride.script && !F.reach && bride.state === STATE.MOVE) T.walk(bride, () => D.shore(p.x, p.z, 5), bride.opts.speed, () => !F.ashore && !F.reach && !(F.strand > 0));
      if (F.reach || (F.next -= dt) > 0) return;
      const d = gap(bride, p);
      if (d > D.REACH || T.stunned(bride) || bride.state !== STATE.MOVE) { F.next = 0.3; return; }
      F.reach = true; bride.script = null;
      if (!T.act(bride, { clip: 'atk1', face: p, secs: 1.8, at: 1e9 })) { F.reach = false; F.next = 0.3; return; }
      T.call(F, 'reaches', 0);
      T.mark(F, { shape: 'cone', x: bride.x, z: bride.z, yaw: yawTo(bride, p), r: D.REACH + 1, half: 0.62, fuse: 1.55, dmg: K(bride, 2.4), knock: -11, elem: FROST, from: bride, aim: p, lock: 0.8, tag: 'sp_reach',
        then: (q, P, inside, struck) => {
          F.reach = false; F.next = rnd(6, 8);
          if (bride.dead) return;
          if (struck.includes(p)) { T.mend(bride, 0.05); T.call(F, 'pulled', 0, true); return; }
          // Nothing in her hand: hauled up the shore along her own reach, and left there.
          const far = Math.max(0, SALLOW.r + 7 - Math.hypot(bride.x - SALLOW.x, bride.z - SALLOW.z)), a = Math.atan2(bride.x - SALLOW.x, bride.z - SALLOW.z);
          T.place(bride, bride.x + Math.sin(a) * far, bride.z + Math.cos(a) * far);
          bride.dryT = 9; bride.rest = 0.6; bride.state = STATE.MOVE; bride.act = null; bride.setClip(bride.idleClip);
          F.strand = 7; T.stun(bride, 6.5); T.open(F, bride, 7, 1.7); T.call(F, 'stranded', 0);
          T.sim.event(EV.GROUND, bride.x, bride.y, bride.z);
        } });
    },
    // Her drowned, up the shore; and when she reaches, out past the end of it.
    order(T, F, b) {
      const D = FIGHTS.drowned_bride, bride = F.boss, o = {};
      if (!bride.dead && T.isOpen(bride)) return { target: bride.id };
      const mark = F.marks.find((m) => m.tag === 'sp_reach' && !m.landed);
      if (mark && b === T.p) { const a = Math.atan2(b.x - bride.x, b.z - bride.z); return { to: [bride.x + Math.sin(a) * (D.REACH + 4), bride.z + Math.cos(a) * (D.REACH + 4)], urgent: true, run: true }; }
      const dry = F.own.filter((m) => (m !== bride || F.ashore) && !m.dead && m.aggro && m.dryT > 3).sort((a, c) => gap(a, b) - gap(c, b))[0];
      if (dry) o.target = dry.id; else o.hold = true;
      // Inside her reach, to draw it, and no nearer the water than that needs.
      if (!bride.dead && !F.ashore && bride.aggro && b === T.p) {
        const d = gap(b, bride);
        if (d > D.REACH - 1.5 || d < D.REACH - 5) { const a = Math.atan2(b.x - bride.x, b.z - bride.z); o.to = [bride.x + Math.sin(a) * (D.REACH - 3), bride.z + Math.cos(a) * (D.REACH - 3)]; }
      }
      return o;
    },
  },

  // 11. The Wayhouse Dead (wayhouse_dead). What the Keeper has raised falls and lies there four seconds, a ring filling
  // under it, then gets up at three fifths of its life and biting half again as hard. Strike it three times as it lies (or
  // once with fire) and it's finished. He has four raisings in him; and while any of his three stands or lies, they're
  // between you and him: he takes three tenths of a blow.
  // Not knowing: each of the three killed twice, or so; then he's spent, and they stay down.
  wayhouse_dead: {
    life: [6, 4],
    // (2.3 was more than a player who knew the rule could stand: they won half the time, at three quarters of a life and
    // more lost even then. tools/setpieces/play.mjs wayhouse_dead.)
    bite: 1.7,
    begin(T, F) {
      F.raisings = 4;
      const boss = F.boss;
      boss.rest = 0.3; boss.shrug = 0.3;
      boss.onSpell = () => { if (boss.shrug < 1) T.call(F, 'guarded', 20); };
      for (const m of F.own) {
        if (m === boss) continue;
        const finish = () => { m.down = 0; m.lastStand = null; m.take = null; m.onSpell = null; m.hp = 0; if (m.downMark) T.drop(F, m.downMark); T.spark(m); T.call(F, 'ash', 12); };
        m.lastStand = () => {
          if (m.down > 0) return true;
          if (F.raisings <= 0 || boss.dead) return false;
          m.hp = 1; m.down = 4; m.blows = 0; m.blowAt = -9;
          m.take = () => 0;
          m.onSpell = (sim, dealt, elem) => {
            if (!(m.down > 0) || sim.time - m.blowAt < 0.2) return;
            m.blowAt = sim.time; m.blows++; T.spark(m);
            if (elem === FIRE || m.blows >= 3) finish();
          };
          T.stun(m, 4);
          m.downMark = T.mark(F, { ride: m, r: 1.3, fuse: 4, dmg: 0, elem: BONE, soak: true, quiet: true, tag: 'sp_rise' });
          T.call(F, 'falls', 5);
          return true;
        };
      }
    },
    step(T, F, dt) {
      const boss = F.boss;
      let any = false;
      for (const m of F.own) {
        if (m === boss || m.dead) continue;
        any = true;
        if (!(m.down > 0)) continue;
        if (boss.dead) { m.down = 0; m.lastStand = null; m.take = null; m.onSpell = null; m.hp = 0; continue; }
        if ((m.down -= dt) > 0) continue;
        m.down = 0; m.take = null; m.onSpell = null; m.hitElem = undefined;
        m.hp = m.maxHp * 0.6; m.opts.damage *= 1.5;
        F.raisings--;
        if (F.raisings <= 0) { T.call(F, 'spent', 0); for (const q of F.own) q.lastStand = null; } else T.call(F, 'rises', 14, true);
        T.sim.event(EV.GRUNT, m.x, m.y + 1, m.z, 2);
      }
      if (!boss.dead) { boss.rest = any ? 0.3 : 1; if (!T.isOpen(boss)) boss.shrug = boss.rest; }
    },
    // What's lying there, first.
    order(T, F, b) {
      const d = F.own.filter((m) => !m.dead && m.down > 0 && gap(m, b) < 12).sort((a, c) => a.down - c.down)[0];
      if (d) return { target: d.id };
      const up = F.own.filter((m) => m !== F.boss && !m.dead && m.aggro).sort((a, c) => gap(a, b) - gap(c, b))[0];
      return up ? { target: up.id } : null;
    },
  },

  // 12. The Two Who Share a Grave (barrow_lords). Kill one lord while the other stands and he only kneels, eight seconds,
  // untouchable, a ring filling under him; then he's up at two fifths. Kill the other while he kneels and the grave has both.
  // Not knowing: whichever's lower gets killed, kneels, and the other takes eight seconds of everything; a few rounds of
  // that and the second falls inside the first's kneeling.
  shared_grave: {
    life: [4, 1.5],
    bite: 0.55,
    begin(T, F) {
      const lords = F.lords = F.own.filter((m) => /gravelord/.test(m.opts.model));
      // (Both of them of a life: the one that woke first is the lair's chief, and had the chief's share already.)
      for (const m of lords) if (m !== F.boss) { m.maxHp = F.boss.maxHp; m.hp = m.maxHp; }
      const other = (m) => lords.find((q) => q !== m);
      for (const m of lords) {
        m.lastStand = () => {
          if (m.kneel > 0) return true;
          const o = other(m);
          if (!o || o.dead) return false;
          if (o.kneel > 0) { o.kneel = 0; o.lastStand = null; o.take = null; o.hp = 0; m.lastStand = null; T.call(F, 'both', 0); return false; }
          m.hp = 1; m.kneel = 8; m.take = () => 0;
          T.stun(m, 8);
          m.kneelMark = T.mark(F, { ride: m, r: 1.8, fuse: 8, dmg: 0, elem: DRAIN, soak: true, quiet: true, tag: 'sp_kneel' });
          T.call(F, 'kneels', 0);
          return true;
        };
      }
    },
    step(T, F, dt) {
      for (const m of F.lords) {
        if (m.dead || !(m.kneel > 0)) continue;
        if ((m.kneel -= dt) > 0) continue;
        m.kneel = 0; m.take = null; m.hp = m.maxHp * 0.4;
        T.call(F, 'rises', 0, true);
      }
    },
    // The one with more life left, till both are low; then one, and the other at once.
    order(T, F) {
      const live = F.lords.filter((m) => !m.dead);
      if (live.length < 2) return live.length ? { target: live[0].id } : null;
      const up = live.filter((m) => !(m.kneel > 0));
      if (up.length === 1) return { target: up[0].id };
      const [a, b] = live.slice().sort((x, y) => y.hp / y.maxHp - x.hp / x.maxHp);
      return { target: (a.hp / a.maxHp > 0.2 ? a : b).id };
    },
  },

  // 13. The Toll-Taker (toll_ambush). Every ten seconds his hand is out for three (a hollow ring round him: the Keeper's
  // chant is a full one, and asks the opposite): a blow you give him then comes back on you, a sixth of your life, twice
  // at most, and off him again. Give him nothing while it's out and he's cheated: stunned and open four seconds and a
  // half. His company can be struck all the while.
  // Not knowing: a third of a life at most, each time; the ring round him and the blow coming back say the rest.
  toll_taker: {
    life: [5, 1.8],
    begin(T, F) {
      const m = F.boss;
      m.opts.ai = 'melee';
      m.onSpell = (sim, dealt, elem, fx, fz, x, z) => {
        const h = F.hand;
        if (!h || !h.out) return;
        m.hp = Math.min(m.maxHp, m.hp + dealt);
        // (A blow on him himself: not the edge of what burst on one of his company, nor a burn still ticking.)
        if (dealt < m.maxHp * 0.004 || Math.hypot(x - m.x, z - m.z) > 1.6 + (m.opts.radius || 0.5)) return;
        h.got += dealt;
        if (h.back < 2 && sim.time - h.last > 0.45) {
          h.last = sim.time; h.back++;
          T.sim.casting.burst(FX.FLARE, ARCANE, T.p.x, T.p.y + 1.2, T.p.z, 0.3, 1.6, 0.3, { alpha: 0.9, light: 8, lightR: 6 });
          T.P.hurt(T.p, T.p.maxHp * 0.16, m.x, m.z, 1, false, 'sp_toll'); T.call(F, 'paid', 5, true);
        }
      };
      F.next = 7;
    },
    step(T, F, dt) {
      const m = F.boss, h = F.hand;
      if (m.dead) { F.hand = null; return; }
      if (h) {
        h.t += dt;
        if (!h.out && h.t >= h.wind) { h.out = true; h.t = 0; T.mark(F, { shape: 'ring', ride: m, r: 3, r0: 2.3, fuse: 0, life: 3, dmg: 0, elem: ARCANE, soak: true, quiet: true, tag: 'sp_handout' }); }
        else if (h.out && h.t >= 3) {
          F.hand = null; F.next = rnd(8, 10);
          if (h.got < m.maxHp * 0.01) { T.stun(m, 4); T.open(F, m, 4.5, 1.7); T.call(F, 'short', 0); }
        }
        return;
      }
      if (!m.aggro || T.isOpen(m) || (F.next -= dt) > 0) return;
      if (T.busy(m) || gap(m, T.p) > 20) { F.next = 0.4; return; }
      const wind = 1.2;
      if (!T.act(m, { clip: 'roar', face: T.p, secs: wind + 3, at: 1e9 })) { F.next = 0.3; return; }
      F.hand = { t: 0, wind, out: false, got: 0, last: -9, back: 0 };
      T.mark(F, { shape: 'ring', ride: m, r: 3, r0: 2.3, fuse: wind, dmg: 0, elem: ARCANE, soak: true, quiet: true, tag: 'sp_hand' });
      T.call(F, 'hand', 0);
    },
    order(T, F, b) {
      const m = F.boss;
      if (m.dead || !F.hand) return null;
      const k = F.own.filter((q) => q !== m && !q.dead && q.aggro).sort((a, c) => gap(a, b) - gap(c, b))[0];
      return k ? { target: k.id } : { hold: true };
    },
  },

  // 14. The Blind Bat (rust_bat). It shrieks, and the sound runs out along the ground. Walking or casting as it goes over
  // you (what your hands are doing, not being knocked about), you're heard: it dives down a line at you. Still and
  // silent, you're lost: it comes down to listen, stunned and open four seconds. Its two drakes bite all the while, which
  // is what makes standing still a choice.
  // Not knowing: a dive to step out of every eight seconds, and a bat fought on the wing.
  blind_bat: {
    life: [8, 2.5],
    begin(T, F) { F.next = 5; },
    step(T, F, dt) {
      const m = F.boss, p = T.p, w = F.wave;
      if (m.dead) { F.wave = null; return; }
      if (w) {
        const d = Math.hypot(p.x - w.x, p.z - w.z), r = w.mark.r;
        if (w.mark.dead || r >= w.reach) { F.wave = null; return; }
        // (Heard at any moment the ring's on you, a metre either side of it: not at one instant.)
        if (Math.abs(r - d) < 1.1) { w.on = true; if (T.loud()) w.loud = true; }
        if (r > d + 1.1 && w.on && !w.judged) {
          w.judged = true;
          if (w.loud) {
            T.call(F, 'heard', 0, true); T.mend(m, 0.06);
            m.state = STATE.MOVE; m.act = null; m.script = null;
            T.ram(F, m, p, { r: 22, k: 2.5, w: 1.5, fuse: 0.9, lock: 0.5, elem: STORM, tag: 'sp_dive' });
          } else { T.stun(m, 4); T.open(F, m, 4.5, 1.7); T.call(F, 'lost', 0); }
        }
        return;
      }
      if (!m.aggro || T.isOpen(m) || (F.next -= dt) > 0) return;
      if (T.busy(m) || gap(m, p) > 16) { F.next = 0.4; return; }
      if (!T.act(m, { clip: 'roar', face: p, secs: 1.7, at: 0.7, fn: () => {
        if (m.dead) return;
        const reach = 22, mark = T.P.wave(m.x, m.z, { speed: 11, reach, touch: 0, jump: false, soak: true, band: 1.4, r: 1.5, elem: STORM, from: m, tag: 'sp_shriek' });
        F.marks.push(mark);
        F.wave = { x: m.x, z: m.z, mark, reach, judged: false, on: false, loud: false };
        T.sim.event(EV.ROAR, m.x, m.y + tall(m) * 0.7, m.z, 1.4);
      } })) { F.next = 0.3; return; }
      F.calling = T.sim.time;
      T.call(F, 'shriek', 0);
      F.next = rnd(8, 10);
    },
    // Not a step, not a spell, from the call till the sound's gone over.
    order(T, F, b) {
      const w = F.wave;
      if (!w) return T.sim.time - (F.calling ?? -9) < 0.9 ? { still: true, hold: true } : null;
      if (w.judged && b === T.p) return null;
      return Math.hypot(b.x - w.x, b.z - w.z) > w.mark.r - 1.3 ? { still: true, hold: true } : null;
    },
  },

  // 15. The Moor-Walker (moor_golem). Bone on bone: three tenths of a blow. It stamps, and a ring runs out along the
  // ground. A ring that goes by you without catching you (leapt, or rolled through) is the moor giving it nothing back:
  // it staggers, open four seconds and a half. Under half its life it stamps twice, and both have to be cleared, for six.
  // Not knowing: three tenths of a blow on a great slow thing, and a ring that knocks you down each time.
  moor_walker: {
    life: [2.2, 2],
    bite: 1.4,
    begin(T, F) { const m = F.boss; m.rest = 0.3; m.shrug = 0.3; F.next = 5; F.waves = []; },
    stamp(T, F, m, last) {
      const r0 = tall(m) * 0.75;
      T.mark(F, { x: m.x, z: m.z, r: r0, fuse: 0.9, dmg: K(m, 1.2), knock: 3, elem: BONE, from: m, tag: 'sp_stampfoot',
        then: (q) => {
          if (m.dead) return;
          const reach = 20, mark = T.P.wave(q.x, q.z, { speed: 9, reach, touch: K(m, 1.6), knock: 2, elem: BONE, from: m, r: r0, tag: 'sp_stamp' });
          F.marks.push(mark);
          F.waves.push({ x: q.x, z: q.z, mark, reach, last });
          T.sim.event(EV.GROUND, q.x, q.y, q.z);
        } });
    },
    step(T, F, dt) {
      const m = F.boss, p = T.p;
      if (m.dead) return;
      for (const w of F.waves) {
        if (w.judged) continue;
        const d = Math.hypot(p.x - w.x, p.z - w.z);
        // (Judged once it's gone right by: by whether it bit, which is what the player felt.)
        if (w.mark.dead || w.mark.r >= w.reach) { w.judged = true; w.far = true; }
        else if (w.mark.r - (w.mark.band || 1.3) > d + 0.3) { w.judged = true; w.hit = !!w.mark.bit?.has(p); }
        else continue;
        if (w.far) { F.cleared = -9; }
        else if (w.hit) { F.cleared = -9; T.call(F, 'felt', 12, true); } else F.cleared = (F.cleared || 0) + 1;
        if (w.last) {
          if (F.cleared >= (F.two ? 2 : 1)) { const secs = F.two ? 6 : 4.5; T.stun(m, secs - 0.5); T.open(F, m, secs, 1.7); T.call(F, 'stagger', 0); }
          F.cleared = 0;
        }
      }
      F.waves = F.waves.filter((w) => !w.judged);
      if (!m.aggro || T.isOpen(m) || (F.next -= dt) > 0) return;
      if (T.busy(m) || gap(m, p) > 15) { F.next = 0.4; return; }
      const two = m.hp < m.maxHp * 0.5;
      if (two && !F.two) { F.two = true; T.call(F, 'twice', 0); }
      if (!T.act(m, { clip: 'jump', face: p, secs: two ? 2.6 : 1.8, at: 1e9 })) { F.next = 0.3; return; }
      F.cleared = 0;
      FIGHTS.moor_walker.stamp(T, F, m, !two);
      if (two) T.P.later(0.9, () => { if (!m.dead) FIGHTS.moor_walker.stamp(T, F, m, true); });
      F.next = rnd(6.5, 8);
    },
    // Inside its ring's reach when it stamps: a ring that never gets to you staggers nothing.
    order(T, F, b) {
      const m = F.boss;
      if (m.dead || b !== T.p) return null;
      const d = gap(m, b);
      return d > 13 ? { to: [m.x + (b.x - m.x) / d * 9, m.z + (b.z - m.z) / d * 9], target: m.id } : T.isOpen(m) ? { target: m.id } : null;
    },
  },

  // 16. The Fungal Mother (fungal_brood). The thin ring round her is her reach, eleven metres, wider than a spell's. While any of her brood is
  // inside it she takes two fifths of a blow; one that dies inside it she eats: a seventh of her life back, and she bites
  // harder, five times at most. One that dies outside it cheats her: she reels, open three seconds and a half. She's
  // slow. She drops two more every twenty-two seconds, three times.
  // Not knowing: a mother who mends an eighth for every spider killed at her feet and shrugs most of what's thrown at
  // her meanwhile: a long fight, and she ends up biting half again as hard.
  fungal_mother: {
    life: [5, 3],
    bite: 1.25,
    R: 11,
    begin(T, F) {
      const m = F.boss;
      m.opts.speed = 3.2; F.fed = 0; F.births = 0; F.next = 16; F.was = new Set();
      m.onSpell = () => { if (m.shrug < 1) T.call(F, 'guarded', 20); };
      T.mark(F, { shape: 'ring', ride: m, r: FIGHTS.fungal_mother.R, r0: FIGHTS.fungal_mother.R - 0.5, fuse: 0, life: 1e6, dmg: 0, elem: POISON, soak: true, quiet: true, tag: 'sp_feed' });
    },
    step(T, F, dt) {
      const m = F.boss, R = FIGHTS.fungal_mother.R;
      let inRing = false;
      for (const q of F.bodies()) {
        if (q === m) continue;
        if (!q.dead) { if (!m.dead && gap(q, m) <= R) inRing = true; continue; }
        if (F.was.has(q)) continue;
        F.was.add(q);
        if (m.dead) continue;
        if (gap(q, m) <= R) {
          T.mend(m, 0.15);
          if (F.fed < 5) { F.fed++; m.opts.damage *= 1.08; }
          T.sim.casting.burst(FX.PUFF, POISON, m.x, m.y + tall(m) * 0.5, m.z, 0.8, 3, 0.9, { alpha: 0.9 });
          T.call(F, 'feeds', 6, true);
        } else { T.stun(m, 2.5); T.open(F, m, 3.5, 1.7); T.call(F, 'starved', 6); }
      }
      if (m.dead) return;
      m.rest = inRing ? 0.4 : 1; if (!T.isOpen(m)) m.shrug = m.rest;
      // (She spits where you stand, so nowhere's worth standing long.)
      if (m.aggro && (F.spitT = (F.spitT ?? 5) - dt) <= 0 && !T.busy(m) && gap(m, T.p) < 20) { F.spitT = rnd(6, 8); T.act(m, { clip: 'atk1', face: T.p, fn: () => { if (!m.dead) MOVES.spitRain(T.P, m, T.p, K(m, 0.7), { n: 5, R: 5 }); } }); }
      if (!m.aggro || (F.next -= dt) > 0) return;
      const alive = F.bodies().filter((q) => !q.dead && q !== m).length;
      if (F.births >= 3 || alive >= 4) { F.next = 4; return; }
      if (T.adds(F, m.x, m.z, SPIDERS, 2, { r: 3 })) { F.births++; T.call(F, 'births', 0); }
      F.next = 22;
    },
    // Back from her, and her brood shot only when they've come out of her ring after you.
    order(T, F, b) {
      const m = F.boss, R = FIGHTS.fungal_mother.R;
      if (m.dead) return null;
      if (T.isOpen(m) && gap(m, b) < 10) return { target: m.id };
      const brood = F.bodies().filter((q) => q !== m && !q.dead && q.aggro), out = brood.filter((q) => gap(q, m) > R + 0.6).sort((a, c) => gap(a, b) - gap(c, b))[0];
      const d = gap(m, b), o = { target: out ? out.id : brood.length ? undefined : m.id, hold: !out && brood.length > 0 };
      if (brood.length && d < R + 7) {
        // (Away from her, and round the glade's middle rather than off out of it.)
        let ax = (b.x - m.x) / (d || 1), az = (b.z - m.z) / (d || 1);
        const hx = b.x - F.lair.x, hz = b.z - F.lair.z, hd = Math.hypot(hx, hz);
        if (hd > 24) { const side = hx * az - hz * ax > 0 ? 1 : -1; ax = -hz / hd * side - hx / hd * 0.6; az = hx / hd * side - hz / hd * 0.6; }
        o.to = [b.x + ax * 5, b.z + az * 5];
      }
      return o;
    },
  },

  // 17. The Three Who Sway (gallows_demons; called `sitters` here, for the three on the Crown's shelf it was first made
  // for: that shelf has a twenty-metre drop off its east side, and every scripted player who moved in the fight went
  // over it, so it's in the Gallowswood now, on flat ground). Three alike, and two of them aren't there. They sit in a row across their own ground, facing you, and sway,
  // side to side, together: all but the real one, which sways the other way. Strike it and it bleeds, and is open three
  // seconds for having been found. Strike a shade and it answers with two lights that come after you, and is gone ten
  // seconds. They sit seven seconds, or until one's struck (unstruck, each sends a light after you), and then the real one comes for you; at two thirds and a third of the real
  // one's life they sit again, somewhere else.
  // Not knowing: two guesses in three are wrong, and each costs a pair of seekers; a struck shade goes, so it narrows.
  sitters: {
    life: [1, 1],
    bite: 0.8,
    begin(T, F) {
      F.real = F.own[Math.floor(Math.random() * F.own.length)];
      F.real.maxHp *= 5; F.real.hp = F.real.maxHp;
      F.next = 0.667; F.sit = null;
      for (const m of F.own) {
        m.baseSpeed = m.opts.speed; m.opts.ai = 'melee';
        if (m === F.real) { m.onSpell = () => { if (F.sit) { FIGHTS.sitters.rise(T, F); T.open(F, m, 3, 1.7); } T.call(F, 'real', 12); }; continue; }
        // (Not there: its blows land on nothing. It's there to be mistaken for the other.)
        m.opts.damage = 0;
        m.take = () => 0;
        m.onSpell = (sim, dealt, elem, fx, fz, x, z) => {
          // (Struck itself, not caught in the edge of what burst on the one beside it.)
          if (m.gone > 0 || m.dead || Math.hypot(x - m.x, z - m.z) > 1.4) return;
          m.gone = 10; m.buried = true;
          T.sim.casting.burst(FX.PUFF, ELEM.VOID, m.x, m.y + 1.4, m.z, 0.6, 2.6, 0.7, { alpha: 0.9 });
          MOVES.seekers(T.P, m, T.p, K(F.real, 1.6), { n: 2 });
          if (F.sit) FIGHTS.sitters.rise(T, F);
          T.call(F, 'shade', 8, true);
        };
      }
    },
    // Sat in a row ten metres before you, swaying: the real one against the rest.
    seat(T, F) {
      const p = T.p, live = F.own.filter((m) => !m.dead).sort(() => Math.random() - 0.5), n = live.length;
      const sit = F.sit = F.seat = { t: 0, at: new Map() };
      live.forEach((m, i) => {
        // (In a row across their own ground, facing you.)
        const face = Math.atan2(p.x - F.lair.x, p.z - F.lair.z), u = (i - (n - 1) / 2) * 5.6;
        const [x, z] = T.spot(F.lair.x + Math.cos(face) * u, F.lair.z - Math.sin(face) * u, 0, 0);
        T.sim.casting.burst(FX.PUFF, ELEM.VOID, m.x, m.y + 1.4, m.z, 0.6, 2.6, 0.7, { alpha: 0.9 });
        m.gone = 0; m.buried = false; m.state = STATE.MOVE; m.act = null;
        T.place(m, x, z); m.aggro = true;
        T.sim.casting.burst(FX.PUFF, ELEM.VOID, x, m.y + 1.4, z, 0.6, 2.6, 0.7, { alpha: 0.9 });
        sit.at.set(m, [x, z]);
        const sign = m === F.real ? -1 : 1;
        m.script = (k, dt) => {
          // (The shades keep their seats till they sit somewhere else; the real one gets up when the sitting's over.)
          if (k.dead || F.seat !== sit || (k === F.real && F.sit !== sit)) { k.script = null; return false; }
          const face = yawTo(k, p), [hx, hz] = sit.at.get(k), s = Math.sin(sit.t * 2.1) * 1.1 * sign;
          const tx = hx + Math.cos(face) * s, tz = hz - Math.sin(face) * s;
          k.vx = (tx - k.x) * 6; k.vz = (tz - k.z) * 6; k.yaw = face;
          const clip = k.rig.clips.walk ? 'walk' : k.idleClip;
          if (k.clip !== clip) k.setClip(clip);
          k.t += dt;
          return true;
        };
      });
    },
    rise(T, F) { F.sit = null; },
    step(T, F, dt) {
      const r = F.real, p = T.p;
      if (r.dead) { for (const m of F.own) if (!m.dead) { m.take = null; m.onSpell = null; m.buried = false; m.script = null; m.hp = 0; m.playerHitT = T.sim.time; } return; }
      if (!F.engaged) return;
      if (!F.began) { F.began = true; FIGHTS.sitters.seat(T, F); }
      if (F.seat) F.seat.t += dt;
      if (F.sit && F.sit.t > 7) {
        // (Nobody chose: they all answer, once each, and the real one gets up.)
        for (const m of F.own) if (!m.dead && !(m.gone > 0)) MOVES.seekers(T.P, m, p, K(r, 1.2), { n: 1 });
        FIGHTS.sitters.rise(T, F);
      }
      // (A struck shade is back in its seat ten seconds on.)
      for (const m of F.own) if (m !== r && !m.dead && m.gone > 0 && (m.gone -= dt) <= 0) { const at = F.seat?.at.get(m); if (at) T.place(m, at[0], at[1]); m.buried = false; }
      if (r.hp / r.maxHp < F.next) { F.next -= 0.333; FIGHTS.sitters.seat(T, F); T.call(F, 'shuffle', 0); }
    },
    // (A player who's watched them sway for a moment and seen which one's out of step.)
    order(T, F) { return F.real.dead ? null : F.sit && F.sit.t < 1.6 ? { hold: true } : { target: F.real.id }; },
  },

  // 18. The Maiden Coven (maiden_coven). One ward between three: two of them take a twentieth of a blow, and the one
  // without it a whole one and a third, with the gold ring under her. It jumps to another of them when the bare one has
  // lost a sixth of her life (or after nine seconds), three quarters of a second's warning under whoever's losing it.
  // Three spells wasted on a warded one and she turns them back: two lights that come after you. The last has no ward.
  // Not knowing: a third of your blows tell, on whoever you happen to be at, and the rest come back at you.
  maiden_coven: {
    life: [1, 3],
    bite: 0.45,
    begin(T, F) {
      F.bare = null; F.n = F.own.length;
      FIGHTS.maiden_coven.pass(T, F, F.own[0]);
      for (const m of F.own) {
        m.wasted = 0; m.answerAt = -9;
        m.take = () => (F.bare === m ? 1.3 : 0.05);
        m.onSpell = (sim, dealt, elem, fx, fz, x, z) => {
          if (F.bare === m || m.dead || Math.hypot(x - m.x, z - m.z) > 1.6) return;
          T.call(F, 'slides', 12);
          if (++m.wasted >= 3 && sim.time - m.answerAt > 6) { m.wasted = 0; m.answerAt = sim.time; MOVES.seekers(T.P, m, T.p, K(m, 1.4), { n: 2 }); T.call(F, 'answers', 10, true); }
        };
      }
    },
    pass(T, F, to) {
      if (F.ring) T.drop(F, F.ring);
      F.bare = to; F.nextBare = null; F.passT = 9; F.bareAt = to ? to.hp : 0; F.warnT = 0;
      F.ring = to ? T.mark(F, { ride: to, r: (to.opts.radius || 0.5) + 1.1, fuse: 0, life: 1e6, dmg: 0, elem: LIGHT, soak: true, quiet: true, tag: 'sp_open' }) : null;
    },
    step(T, F, dt) {
      const C = FIGHTS.maiden_coven, live = F.own.filter((m) => !m.dead);
      if (!live.length) return;
      if (live.length !== F.n) { F.n = live.length; T.call(F, live.length === 2 ? 'two' : 'last', 0); if (!live.includes(F.bare)) C.pass(T, F, live[0]); }
      if (live.length === 1) { if (F.bare !== live[0]) C.pass(T, F, live[0]); return; }
      if (!F.engaged) return;
      F.passT -= dt;
      const b = F.bare;
      if (!F.nextBare && (F.passT <= 0 || F.bareAt - b.hp >= b.maxHp / 6)) {
        const i = live.indexOf(b);
        F.nextBare = live[(i + 1) % live.length]; F.warnT = 0.75;
        T.mark(F, { ride: F.nextBare, r: (F.nextBare.opts.radius || 0.5) + 1.1, fuse: 0.75, dmg: 0, elem: LIGHT, soak: true, quiet: true, tag: 'sp_passing' });
      }
      if (F.nextBare && (F.warnT -= dt) <= 0) { C.pass(T, F, !F.nextBare.dead ? F.nextBare : live[0]); T.call(F, 'passes', 20); }
    },
    order(T, F) { return F.bare && !F.bare.dead ? { target: F.bare.id } : null; },
  },

  // 19. The Lancers' Line (waste_lancers). From the front a lancer's shield leaves a tenth of a blow; from behind he takes
  // one and three fifths, and the gold ring is under him while you stand there. They turn slowly (forty degrees a
  // second: a walk round one at five metres beats it), and every so often one puts his lance down and comes on along a
  // line, which carries him past you with his back to you.
  // Not knowing: a tenth of a blow from the front, and the back shots that come of stepping out of a lance anyway.
  lancers_line: {
    life: [1, 1.8],
    bite: 0.8,
    TURN: 0.7,
    begin(T, F) {
      F.next = 5; F.turn = 0;
      for (const m of F.own) {
        m.held = m.yaw;
        m.take = (sim, fx, fz) => {
          if (T.stunned(m)) return 1;
          const dx = fx - m.x, dz = fz - m.z, L = Math.hypot(dx, dz) || 1, dot = (dx * Math.sin(m.yaw) + dz * Math.cos(m.yaw)) / L;
          if (dot > 0.3) { T.call(F, 'front', 14, (F.fronts = (F.fronts || 0) + 1) === 4); return 0.1; }
          if (dot < -0.3) { T.call(F, 'back', 30); return 2; }
          return 0.7;
        };
      }
    },
    behind(m, b) { return (b.x - m.x) * Math.sin(m.yaw) + (b.z - m.z) * Math.cos(m.yaw) < -0.3 * gap(m, b); },
    step(T, F, dt) {
      const C = FIGHTS.lancers_line, p = T.p, live = F.own.filter((m) => !m.dead);
      for (const m of live) {
        // (Slow to turn: whatever the body turned this tick, only so much of it stands.)
        if (m.charging > 0) { m.charging -= dt; m.held = m.yaw; }
        else { m.held += clamp(wrapAngle(m.yaw - m.held), -C.TURN * dt, C.TURN * dt); m.yaw = m.held; }
        // The gold ring, while you're behind him and near enough to use it.
        const back = F.engaged && C.behind(m, p) && gap(m, p) < 11;
        if (back && !m.backRing) m.backRing = T.mark(F, { ride: m, r: (m.opts.radius || 0.5) + 1.1, fuse: 0, life: 1e6, dmg: 0, elem: LIGHT, soak: true, quiet: true, tag: 'sp_open' });
        else if (!back && m.backRing) { T.drop(F, m.backRing); m.backRing = null; }
      }
      if (!F.engaged || (F.next -= dt) > 0 || !live.length) return;
      const m = live[F.turn++ % live.length], d = gap(m, p);
      if (d < 4.5 || d > 16 || T.busy(m) || Math.abs(wrapAngle(yawTo(m, p) - m.yaw)) > 0.7) { F.next = 0.3; return; }
      T.ram(F, m, p, { r: 22, k: 2.2, w: 1.2, past: 7, fuse: 1.1, lock: 0.5, elem: DRAIN, tag: 'sp_lance' });
      m.charging = 2.8;
      T.call(F, 'lances', 25);
      F.next = rnd(5, 7);
    },
    // Behind the nearest of them: five and a half metres off his back, round by whichever side it's on.
    order(T, F, b) {
      const C = FIGHTS.lancers_line, live = F.own.filter((m) => !m.dead && m.aggro);
      if (!live.length) return null;
      const got = live.filter((m) => C.behind(m, b) && gap(m, b) < 9).sort((a, c) => gap(a, b) - gap(c, b))[0];
      if (got) return { target: got.id };
      const n = live.reduce((a, c) => (gap(a, b) < gap(c, b) ? a : c));
      const side = Math.sign((b.x - n.x) * Math.cos(n.yaw) - (b.z - n.z) * Math.sin(n.yaw)) || 1;
      const now = Math.atan2(b.x - n.x, b.z - n.z), a = now + side * 0.9;
      return { to: [n.x + Math.sin(a) * 5.5, n.z + Math.cos(a) * 5.5], run: true, hold: true };
    },
  },

  // 20. Old Gulper (fen_worm). Up, it's a worm: it bites and spits. Every ten seconds it goes under, and comes up where the
  // next spell it hears lands (within its own ground): throw one at the mud away from you, and it comes up on nothing and
  // gapes, stunned and open five seconds. Hearing none in four seconds and a half, it comes up under your feet instead
  // (a circle that follows you a while).
  // Not knowing: a circle to run out of every time it goes under, and a worm to fight between.
  old_gulper: {
    life: [2.4, 1],
    bite: 0.45,
    begin(T, F) { F.boss.opts.ai = 'melee'; F.st = 'up'; F.upT = 7; F.spitT = 4; },
    step(T, F, dt) {
      const m = F.boss, p = T.p, c = T.sim.casting;
      if (m.dead) return;
      if (F.st === 'up') {
        if (!m.aggro || m.state === STATE.ROAR) return;
        if ((F.spitT -= dt) <= 0 && !T.busy(m) && gap(m, p) < 22) { F.spitT = rnd(5, 7); T.act(m, { clip: 'roar', face: p, fn: () => { if (!m.dead && !m.buried) MOVES.spitRain(T.P, m, p, K(m, 0.8), { n: 6, R: 7 }); } }); }
        if (T.isOpen(m) || (F.upT -= dt) > 0 || T.busy(m)) return;
        m.buried = true; m.take = () => 0; m.vx = m.vz = 0;
        T.hold(m, () => F.st === 'under');
        F.st = 'under'; F.u = { t: 0, n: c.landN || 0, mark: null };
        T.sim.event(EV.GROUND, m.x, m.y, m.z);
        T.call(F, 'under', 20);
        return;
      }
      const u = F.u;
      u.t += dt;
      if (u.mark) return;
      const rise = (bait) => (q, P, inside, struck) => {
        if (m.dead) return;
        T.place(m, q.x, q.z);
        m.buried = false; m.take = null; m.script = null; F.st = 'up'; F.upT = rnd(9, 11); F.spitT = 3;
        const clip = m.rig.clips.emerge ? 'emerge' : m.rig.clips.roar ? 'roar' : null;
        if (clip) { m.state = STATE.ROAR; m.setClip(clip); m.t = 0; m.roarFor = Math.min(m.rig.clips[clip].dur, 2.2); }
        T.sim.event(EV.ROAR, m.x, m.y + tall(m) * 0.6, m.z, 1.6);
        m.aggro = true;
        if (bait && !struck.length) { T.stun(m, 5); T.open(F, m, 5.5, 1.7); T.call(F, 'gape', 0); } else if (!bait) T.call(F, 'found', 12, true);
      };
      const base = { r: 4.4, dmg: K(m, 2.4), knock: 5, elem: STONE, from: null };
      if (u.t > 0.7 && (c.landN || 0) !== u.n && c.landAt && !p.dead) {
        // (Where it landed, kept to the worm's own ground.)
        let [x, z] = c.landAt;
        const hx = x - F.lair.x, hz = z - F.lair.z, hd = Math.hypot(hx, hz);
        if (hd > 26) { x = F.lair.x + hx / hd * 26; z = F.lair.z + hz / hd * 26; }
        u.mark = T.mark(F, { ...base, x, z, fuse: 2.2, tag: 'sp_gulpbait', then: rise(true) });
        T.call(F, 'heard', 20);
      } else if (u.t > 4.5) u.mark = T.mark(F, { ...base, x: p.x, z: p.z, fuse: 2, follow: p, lock: 0.6, tag: 'sp_gulp', then: rise(false) });
    },
    // Under, and it's heard nothing yet: a spell at the ground, off to one side. (Then the circle says where not to be.)
    order(T, F, b) { return F.st === 'under' && F.u && !F.u.mark && F.u.t > 0.7 && b === T.p ? { cast: true, face: b.yaw, hold: false } : null; },
  },
};

// ---- the fights, run ---------------------------------------------------------------------------------------------------

export class SetPieces {
  constructor(sim, wilds) {
    this.sim = sim; this.w = wilds; this.T = new Kit(sim);
    this.fights = new Map();   // lair -> the fight on it
    this.lookT = 0;
    this.hooked = false;
  }

  reset() {
    for (const F of this.fights.values()) this.end(F);
    this.fights.clear();
  }

  // The lairs that are set pieces, each with what it's called here; a lair that places its own as they wake says so.
  lairs() {
    const t = this.sim.tripo;
    if (!this.mine || this.mineOf !== t.lairs) {
      this.mineOf = t.lairs;
      this.mine = [];
      SETPIECES.forEach((S, i) => {
        const lair = t.lairs.find((l) => l.key === S.lair && l.set);
        if (!lair || !FIGHTS[S.key]) return;
        this.mine.push({ S, i, lair });
        const spawn = FIGHTS[S.key].spawn;
        if (spawn) lair.onSpawn = (m) => spawn(this.T, lair, m);
      });
    }
    return this.mine;
  }

  note(s) { this.w?.note?.(`set: ${s}`); }

  begin(e) {
    const sim = this.sim, t = sim.tripo, { S, i, lair } = e;
    const own = t.slots().filter((k) => k instanceof TripoMonster && k.lair === lair);
    if (!own.length) return;
    const F = { S, i, key: S.key, lair, spec: FIGHTS[S.key], calls: setCalls(S), t: 0, said: {}, marks: [], adds: [], own, boss: own.find((m) => m.boss) || own[0], engaged: false, told: false,
      bodies: () => t.slots().filter((k) => k instanceof TripoMonster && (k.lair === lair || F.adds.includes(k.lair))) };
    // (life: how much more of it than its kind has at a plain lair, [the chief's, the rest's]. A plain lair of the land is
    // ten or twenty seconds' shooting, tools/setpieces/play.mjs lair:<key>: too short for a rule to come round even once.
    // bite: and how much harder they hit.)
    const [chief, rest] = F.spec.life || [1, 1];
    for (const m of own) {
      m.setPiece = F; m.rest = 1;
      const x = m === F.boss && own.some((q) => q.boss) ? chief : rest;
      m.maxHp *= x; m.hp = m.maxHp;
      // (What it throws as well as its blows: a necromancer's bolt bites by opts.bite, src/sim/tripo.js loose.)
      if (F.spec.bite) { m.opts.damage *= F.spec.bite; m.opts.bite = (m.opts.bite || 1) * F.spec.bite; }
    }
    this.fights.set(lair, F);
    F.spec.begin?.(this.T, F);
    this.note(`${S.key} stood (${own.length})`);
  }

  end(F) {
    const T = this.T;
    F.spec.end?.(T, F);
    for (const m of F.marks) m.dead = true;
    T.P.marks = T.P.marks.filter((q) => !q.dead);
    for (const m of F.own) { m.take = null; m.onSpell = null; m.lastStand = null; m.setPiece = null; if (!m.dead) { m.script = null; m.shrug = 1; } }
    for (const l of F.adds) this.w?.drop?.(l);
    this.fights.delete(F.lair);
  }

  step(dt) {
    const sim = this.sim, t = sim.tripo, p = sim.player;
    if (!t) return;
    if ((this.lookT -= dt) <= 0) {
      this.lookT = 0.25;
      for (const e of this.lairs()) {
        const F = this.fights.get(e.lair);
        if (!F) { if (e.lair.state === 'awake' && e.lair.spawned > 0 && !t.loading.has(e.lair)) this.begin(e); continue; }
        if (e.lair.state === 'asleep') { this.end(F); continue; }
        if (e.lair.state === 'cleared' || F.own.every((m) => m.dead)) {
          // (Its adds are let go with it; whatever of them still stands is dropped.)
          const b = F.boss, hand = F.own.some((m) => sim.time - (m.playerHitT ?? -1e9) < 60);
          sim.event(EV.WILD, WILD.SET_DOWN, F.i, b.x, sim.world.height(b.x, b.z), b.z, lairLevel(F.lair), hand ? 1 : 0);
          this.note(`${F.key} down after ${F.t.toFixed(0)} s`);
          this.end(F);
        }
      }
    }
    for (const F of this.fights.values()) {
      const near = Math.hypot(p.x - F.lair.x, p.z - F.lair.z);
      F.engaged = !p.dead && F.bodies().some((m) => !m.dead && m.aggro);
      if (!F.told && !p.dead && (F.engaged || near < 34)) { F.told = true; sim.event(EV.WILD, WILD.SET_NEAR, F.i); }
      if (F.engaged) F.t += dt;
      // What's open shuts in its time.
      for (const m of F.bodies()) if (m.openT > 0 && (m.openT -= dt) <= 0) this.T.shut(F, m);
      F.spec.step?.(this.T, F, dt);
    }
  }

  // Whether one of them stands (woken, its bodies there, not yet beaten) within eighty metres of a body: the woods hold
  // their own packs back from it (src/sim/undead.js stepWoods).
  near(b, r = 80) {
    for (const F of this.fights.values()) if (Math.hypot(b.x - F.lair.x, b.z - F.lair.z) < r && F.own.some((m) => !m.dead)) return true;
    return false;
  }

  // The fight a body's in, if any: the nearest that's on, within sixty metres.
  fightOf(b) {
    let best = null, bd = 60;
    for (const F of this.fights.values()) {
      if (!F.engaged) continue;
      const d = Math.hypot(b.x - F.lair.x, b.z - F.lair.z);
      if (d < bd) { bd = d; best = F; }
    }
    return best;
  }

  // What a player who knew the rule would do now (see the head of this file). null: nothing but fight.
  order(b) {
    const F = this.fightOf(b);
    if (!F || !F.spec.order) return null;
    const o = F.spec.order(this.T, F, b);
    if (!o || !(o.to || o.still || o.hold || o.face !== undefined || o.target !== undefined || o.cast || o.fire)) return null;
    // (say: its rule, for auto-play's line of what it's doing.)
    o.say = F.S.rule;
    return o;
  }
}
