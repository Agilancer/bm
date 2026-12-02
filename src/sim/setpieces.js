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
import { EV } from '../core/layout.js';
import { clamp, wrapAngle } from '../core/math.js';
import { covers } from '../core/perils.js';
import { WATERS } from '../core/lands.js';
import { SETPIECES, setCalls } from '../core/setpieces.js';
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

  /** One of its calls, by name: said on the page, no oftener than every `every` seconds. */
  call(F, name, every = 6) {
    const t = this.sim.time;
    if (t - (F.said[name] ?? -1e9) < every) return;
    F.said[name] = t;
    this.sim.event(EV.WILD, WILD.SET_CALL, F.i, F.calls.indexOf(name));
  }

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

  /** Put somewhere else, between ticks. */
  place(m, x, z) { m.x = x; m.z = z; m.y = this.sim.world.height(x, z); m.vx = m.vz = 0; m.home[0] = x; m.home[1] = z; }
}

// ---- the twenty ----------------------------------------------------------------------------------------------------------

export const FIGHTS = {
  // 1. The Lantern-Child (lost_children). One of the dead children carries a light and keeps away from you; the rest see
  // by it and come quick. Put the light out and they grope: slow, short-sighted, soft.
  // Not knowing: four quick children to kill and one that won't stand still. They're level 1.
  lantern_child: {
    life: [1, 2.2],
    begin(T, F) {
      const b = F.bearer = F.own[0];
      for (const m of F.own) { m.baseSpeed = m.opts.speed; if (m !== b) m.opts.speed = m.baseSpeed * 1.25; }
      b.opts.speed = 3.6; b.opts.damage *= 0.5;
      F.light = T.mark(F, { ride: b, r: 1.5, fuse: 0, life: 1e6, dmg: 0, elem: LIGHT, soak: true, quiet: true, tag: 'sp_light' });
      // (It keeps the others between you and it: away from you inside nine metres, and never out of its own glade.)
      T.walk(b, () => [T.p.x, T.p.z], 3.6, () => !b.dead, { away: true, leash: 15, home: [F.lair.x, F.lair.z] });
      const walk = b.script;
      b.script = (k, dt, sim, p) => { if (gap(k, T.p) > 9 || T.p.dead || !F.engaged) { k.vx = k.vz = 0; if (k.state === STATE.MOVE) k.setClip(k.idleClip); k.t += dt; return true; } return walk(k, dt, sim, p); };
    },
    step(T, F) {
      const b = F.bearer;
      if (b.dead && !F.out) {
        F.out = true;
        T.call(F, 'out');
        for (const m of F.own) if (!m.dead) { m.opts.speed = m.baseSpeed * 0.5; m.opts.sight = 6; m.rest = 1.5; m.shrug = 1.5; m.aggro = gap(m, T.p) < 6; }
      } else if (!b.dead && F.engaged && gap(b, T.p) < 9) T.call(F, 'flees', 30);
    },
    order(T, F) { return F.bearer.dead ? null : { target: F.bearer.id }; },
  },

  // 2. The Powder Cache (goblin_camp). Their powder's in the middle of the camp, and one of them throws fire-pots at you.
  // A pot that lands on the powder lights it: a second or so, and everything within seven metres of it goes up, goblins
  // first. Stand on it to draw the pot, and be gone.
  // Not knowing: four goblins and a pot-thrower, fought as any; and if a pot finds the powder with you by it, the warning's
  // on the ground with time to run.
  powder_cache: {
    life: [1, 2.2],
    begin(T, F) {
      F.cache = { x: F.lair.x, z: F.lair.z, live: true };
      F.cacheMark = T.mark(F, { x: F.cache.x, z: F.cache.z, r: 1.9, fuse: 0, life: 1e6, dmg: 0, elem: STONE, soak: true, quiet: true, tag: 'sp_cache' });
      F.next = 4;
    },
    step(T, F, dt) {
      const p = T.p, s = F.own.find((m) => !m.dead);
      if (!s || !F.engaged || (F.next -= dt) > 0) return;
      const d = gap(s, p);
      if (d < 3.5 || d > 20 || T.busy(s)) { F.next = 0.4; return; }
      if (!T.act(s, { clip: 'atk1', face: p, fn: () => {
        if (s.dead || p.dead) return;
        F.pot = T.P.lob([s.x, s.y + tall(s) * 0.8, s.z], { x: p.x, z: p.z, r: 2.5, dmg: K(s, 1.4), life: 4, dps: K(s, 1.1), elem: FIRE, follow: p, lock: 0.45, from: s, tag: 'sp_pot',
          then: (q) => { F.pot = null; if (F.cache.live && Math.hypot(q.x - F.cache.x, q.z - F.cache.z) < 3.3) FIGHTS.powder_cache.light(T, F, s); } }, { time: 1.35, look: 'flask', size: 0.3 });
        F.marks.push(F.pot);
      } })) { F.next = 0.3; return; }
      F.next = rnd(5, 7);
    },
    light(T, F, s) {
      F.cache.live = false;
      T.drop(F, F.cacheMark);
      T.call(F, 'lit', 0);
      T.mark(F, { x: F.cache.x, z: F.cache.z, r: 7, fuse: 1.15, dmg: K(s, 5), knock: 7, elem: FIRE, tag: 'sp_blast', life: 2.5, dps: K(s, 1),
        then: (q) => {
          let n = 0;
          for (const m of F.bodies()) if (!m.dead && Math.hypot(m.x - q.x, m.z - q.z) < 7.3) { T.wound(m, 0.85); T.stun(m, 2); n++; }
          T.sim.event(EV.GROUND, q.x, q.y, q.z);
          T.call(F, n ? 'blown' : 'wasted', 0);
        } });
    },
    // (On the powder till the pot's in the air and has stopped following; then the marks say run, as any mark does.)
    order(T, F) { return F.cache.live && !(F.pot && F.pot.t > F.pot.fuse * F.pot.lock) ? { to: [F.cache.x, F.cache.z] } : null; },
  },

  // 3. The Little Choir (dark_children_s). They sing in turn: a ring out to fifteen metres, too wide to run out of, with one
  // still place, at the singer's feet. Run in, and it's sung itself hoarse beside you. With one of them down, the singer
  // walks as it sings.
  // Not knowing: the ring is drawn on the ground with its hole in it; what a song costs is a third of a life.
  little_choir: {
    life: [1, 4],
    begin(T, F) { F.next = 5; F.turn = 0; },
    step(T, F, dt) {
      if (!F.engaged || F.song || (F.next -= dt) > 0) return;
      const live = F.own.filter((m) => !m.dead);
      if (!live.length) return;
      const s = live[F.turn++ % live.length], p = T.p;
      if (T.busy(s) || gap(s, p) > 14) { F.next = 0.4; return; }
      const walks = live.length < F.own.length && live.length > 0, fuse = 2;
      T.call(F, walks ? 'walks' : 'sings', walks ? 20 : 8);
      T.sim.event(EV.ROAR, s.x, s.y + 1, s.z, 0.8);
      s.state = STATE.MOVE; s.act = null;
      F.song = T.mark(F, { shape: 'ring', x: s.x, z: s.z, ride: walks ? s : null, r: 15, r0: 2.7, fuse, dmg: K(s, 6), knock: 2, elem: SPIRIT, from: s, tag: 'sp_choir',
        then: () => { F.song = null; F.next = rnd(7, 9); if (!s.dead) { T.open(F, s, 3, 1.6); T.stun(s, 1.6); T.call(F, 'hoarse', 20); } } });
      F.singer = s;
      if (walks) T.walk(s, () => [p.x, p.z], 1.5, () => F.song && !F.song.landed, { away: true, leash: 18, home: [F.lair.x, F.lair.z] });
      else T.hold(s, () => F.song && !F.song.landed);
    },
    order(T, F, b) {
      const q = F.song, s = F.singer;
      if (!q || q.landed || !s || s.dead) return null;
      const d = Math.hypot(b.x - q.x, b.z - q.z);
      if (d > q.r + 1) return null;
      const a = Math.atan2(b.x - s.x, b.z - s.z);
      return { to: [s.x + Math.sin(a) * 1.5, s.z + Math.cos(a) * 1.5], urgent: true, target: s.id };
    },
  },

  // 4. The Miller's Company (mill_dolls). The dolls only move while you aren't looking (they did already: ai stalker), and
  // here they're hard as fired clay while they stand: a twelfth of a blow. One that's been moving unseen for a second and is
  // then looked at is caught mid-step: open for two seconds and a bit. So: look away, listen, turn.
  // Not knowing: the ones you aren't watching come round behind and you turn on them, which is the rule, found by accident.
  millers_company: {
    life: [1, 1.6],
    begin(T, F) { for (const m of F.own) { m.rest = 0.08; m.shrug = 0.08; m.unseen = 0; m.onSpell = () => { if (!T.isOpen(m)) T.call(F, 'rings', 12); }; } F.creakT = 0; },
    step(T, F, dt) {
      const p = T.p;
      F.creakT -= dt;
      for (const m of F.own) {
        if (m.dead) continue;
        if (!m.aggro) { m.shrug = 1; continue; }
        const w = m.watched(T.sim, p);
        if (!w) {
          if (m.speed > 0.4) m.unseen += dt;
          if (m.unseen > 0.3 && F.creakT <= 0 && gap(m, p) < 13) { F.creakT = 0.7; T.sim.event(EV.GRUNT, m.x, m.y + 1, m.z, 1); T.call(F, 'creak', 25); }
        } else {
          if (m.unseen >= 1 && !T.isOpen(m)) { T.open(F, m, 2.4, 1.7); T.call(F, 'caught', 10); }
          m.unseen = 0;
        }
        if (!T.isOpen(m)) m.shrug = 0.08;
      }
    },
    // Its back to the nearest of them until that one's close and has been walking; then round on it.
    order(T, F, b) {
      const live = F.own.filter((m) => !m.dead && m.aggro);
      if (!live.length) return null;
      const open = live.find((m) => T.isOpen(m) && gap(m, b) < 9.5);
      if (open) return { target: open.id, face: yawTo(b, open) };
      const n = live.reduce((a, c) => (gap(a, b) < gap(c, b) ? a : c)), d = gap(n, b);
      if (n.unseen >= 1 && d < 6) return { target: n.id, face: yawTo(b, n) };
      return { face: yawTo(n, b), hold: true };
    },
  },

  // 5. Greymuzzle (werewolf). Too quick to hurt while it runs: a third of a blow. It pounces down a line; step out and it
  // lands winded, open for three seconds. If the pounce finds you, it's the stronger for it.
  // Not knowing: a third of a blow is still a blow, and stepping out of a line on the ground is what anyone does.
  greymuzzle: {
    life: [2.2, 1],
    begin(T, F) { const m = F.boss; m.rest = 0.33; m.shrug = 0.33; m.opts.tricks = [{ move: 'howlWave', cd: [10, 14], near: 0, far: 14 }]; F.next = 3; },
    step(T, F, dt) {
      const m = F.boss, p = T.p;
      if (m.dead || !m.aggro || (F.next -= dt) > 0) return;
      const d = gap(m, p);
      if (d < 3.5 || d > 17 || T.busy(m) || !T.sim.world.sees(m.x, m.y + 1, m.z, p.x, p.y + 1, p.z)) { F.next = 0.3; return; }
      const low = m.hp < m.maxHp * 0.4;
      T.ram(F, m, p, { r: 19, k: 2.3, w: 1.5, fuse: low ? 0.75 : 0.9, lock: 0.6, elem: SPIRIT, tag: 'sp_pounce',
        then: (q, P, inside) => {
          if (m.dead) return;
          if (inside.length) { T.mend(m, 0.06); T.call(F, 'fed', 12); } else { T.stun(m, 3); T.open(F, m, 3.2, 1.7); T.call(F, 'winded', 9); }
        } });
      F.next = low ? rnd(4, 5) : rnd(5, 7);
    },
  },

  // 6. The Ring of Horns (goat_ring). The Ram-Father's hide turns spells: a fifth of a blow. But they all ram, down a line
  // at you, and a ram that carries on into one of their own fells both: the one struck loses a quarter of its life, and
  // the Ram-Father, struck or striking, reels open for five seconds. So stand with one of them behind you.
  // Not knowing: kill the two lesser goats as you'd kill any (they take a whole blow), and the Ram-Father, with none of
  // his own to butt, loses his temper and half his hide: three fifths of a blow, and rams oftener and harder.
  ring_of_horns: {
    life: [3, 1.6],
    begin(T, F) { const m = F.boss; m.rest = 0.2; m.shrug = 0.2; m.onSpell = () => { if (m.shrug < 1) T.call(F, 'glance', 14); }; F.next = 4; F.turn = 0; },
    pickRammer(T, F) {
      const live = F.own.filter((m) => !m.dead && m.aggro && !T.stunned(m));
      return live.length ? live[F.turn % live.length] : null;
    },
    step(T, F, dt) {
      const boss = F.boss, p = T.p, lesser = F.own.filter((m) => m !== boss && !m.dead);
      if (!boss.dead && !lesser.length && !F.alone) { F.alone = true; boss.rest = 0.6; if (!T.isOpen(boss)) boss.shrug = 0.6; T.call(F, 'alone', 0); }
      if (!F.engaged || (F.next -= dt) > 0) return;
      const m = FIGHTS.ring_of_horns.pickRammer(T, F);
      if (!m) { F.next = 0.5; return; }
      const d = gap(m, p);
      if (d < 3 || d > 16 || T.busy(m)) { F.next = 0.3; F.turn++; return; }
      F.turn++;
      T.ram(F, m, p, { r: 17, k: F.alone ? 2.7 : 2.2, past: 7, fuse: 1.05, tag: 'sp_ram',
        then: (q) => {
          const hit = F.own.filter((g) => g !== m && !g.dead && covers(q, g.x, g.z, 0.3 + (g.opts.radius || 0.5)) && gap(g, m) > 1.2);
          if (!hit.length || m.dead) return;
          T.stun(m, 3);
          for (const g of hit) { T.stun(g, 4); T.wound(g, g === boss ? 0.12 : 0.25); }
          if (m !== boss) T.wound(m, 0.1);
          if (!boss.dead && (m === boss || hit.includes(boss))) { T.stun(boss, 5); T.open(F, boss, 5, 1.7); T.call(F, 'horns', 6); }
          T.sim.event(EV.GROUND, q.x, q.y, q.z);
        } });
      F.next = F.alone ? rnd(2.6, 3.4) : rnd(4.2, 5.6);
    },
    // Before the Ram-Father, on the side his next rammer's on: its line to you runs on into him.
    order(T, F, b) {
      const boss = F.boss;
      if (boss.dead || F.alone || T.isOpen(boss)) return boss.dead ? null : { target: boss.id };
      const g = F.own.filter((m) => m !== boss && !m.dead && !T.stunned(m)).sort((a, c) => gap(a, boss) - gap(c, boss))[0];
      if (!g || gap(g, boss) < 3.5) return null;
      const a = yawTo(boss, g);
      return { to: [boss.x + Math.sin(a) * 3, boss.z + Math.cos(a) * 3], target: g.id };
    },
  },

  // 7. The Keeper of the Cairns (cairn_keepers). Every dozen seconds he stops to chant: a ring fills at his feet. Hit him
  // for a sixth of his life before it's full and the word breaks: stunned and open. If it fills, two more of the dead
  // come up out of the cairns and he mends.
  // Not knowing: more children to kill each time, four at most at once, and three raisings in all.
  cairn_keeper: {
    life: [3.5, 1.5],
    begin(T, F) { const m = F.boss; m.onSpell = (sim, dealt) => { if (F.chant) F.chant.dealt += dealt; }; F.next = 7; F.raised = 0; },
    step(T, F, dt) {
      const m = F.boss;
      if (m.dead) { if (F.chant) { T.drop(F, F.chant.mark); F.chant = null; } return; }
      const c = F.chant;
      if (c) {
        c.t += dt;
        if (c.dealt >= m.maxHp * 0.16) {
          T.drop(F, c.mark); F.chant = null; F.next = rnd(10, 13);
          m.state = STATE.MOVE; m.act = null; m.setClip(m.idleClip);
          T.stun(m, 3); T.open(F, m, 4, 1.6); T.call(F, 'broken', 0);
        } else if (c.t >= c.secs) {
          F.chant = null; F.next = rnd(11, 14);
          T.mend(m, 0.12);
          const alive = F.bodies().filter((q) => !q.dead && q !== m).length;
          if (alive < 4 && F.raised < 3 && T.adds(F, m.x, m.z, CHILDREN, 2, { r: 4 })) { F.raised++; T.call(F, 'raised', 0); }
        }
        return;
      }
      if (!m.aggro || (F.next -= dt) > 0) return;
      if (T.busy(m) || gap(m, T.p) > 24) { F.next = 0.4; return; }
      const secs = 2.8;
      if (!T.act(m, { clip: 'roar', secs, at: 1e9 })) { F.next = 0.3; return; }
      F.chant = { t: 0, secs, dealt: 0, mark: T.mark(F, { ride: m, r: 2.3, fuse: secs, dmg: 0, elem: BONE, soak: true, quiet: true, tag: 'sp_chant' }) };
      T.call(F, 'chants', 0);
      T.sim.event(EV.CHANT, m.x, m.y + 1.5, m.z);
    },
    order(T, F) { return F.chant && !F.boss.dead ? { target: F.boss.id } : null; },
  },

  // 8. Cindermaw (falls_drake). While it has fire in it the heat off its scales leaves two fifths of a blow. It holds three breaths and can't help spending one on whatever stands inside ten metres: a cone, a second's
  // warning. A breath that burns nobody is spent; one that burns you stokes it full again. At none it's dull and open six
  // seconds, then the fire's back.
  // Not knowing: two fifths of a blow, and its keepers; the breath is a cone on the ground, to be out of as any is.
  cindermaw: {
    life: [3, 1.5],
    begin(T, F) { const m = F.boss; m.opts.ai = 'melee'; m.rest = 0.4; m.shrug = 0.4; F.fire = 3; F.next = 4; },
    step(T, F, dt) {
      const m = F.boss, p = T.p;
      if (m.dead) return;
      if (F.spent > 0) { if ((F.spent -= dt) <= 0) { F.fire = 3; T.call(F, 'stoked', 0); } return; }
      if (!m.aggro || (F.next -= dt) > 0) return;
      const d = gap(m, p);
      if (d > 10.5 || T.busy(m) || !T.sim.world.sees(m.x, m.y + 1, m.z, p.x, p.y + 1, p.z)) { F.next = 0.3; return; }
      const secs = 1.9;
      if (!T.act(m, { clip: 'breath', face: p, secs, at: 1e9 })) { F.next = 0.3; return; }
      T.mark(F, { shape: 'cone', x: m.x, z: m.z, yaw: yawTo(m, p), r: 10.5, half: 0.42, fuse: 1.15, dmg: K(m, 2.6), life: 1.3, dps: K(m, 1.3), elem: FIRE, from: m, aim: p, lock: 0.55, tag: 'sp_breath',
        then: (q, P, inside) => {
          if (m.dead) return;
          T.sim.event(EV.FIRE_HIT, q.x + Math.sin(q.yaw) * 5, q.y + 0.05, q.z + Math.cos(q.yaw) * 5);
          if (inside.length) { if (F.fire < 3) T.call(F, 'fed', 0); F.fire = 3; return; }
          F.fire--;
          if (F.fire <= 0) { F.spent = 6; T.stun(m, 1.5); T.open(F, m, 6, 1.7); T.call(F, 'spent', 0); } else T.call(F, F.fire === 2 ? 'two' : 'one', 0);
        } });
      F.next = rnd(4.5, 6);
    },
    // While it's hot, its keepers: a spell spent on it now is most of it wasted.
    order(T, F) {
      const m = F.boss;
      if (m.dead) return null;
      if (T.isOpen(m)) return { target: m.id };
      const k = F.own.find((q) => q !== m && !q.dead);
      return k ? { target: k.id } : null;
    },
  },

  // 9. The Stragglers' Fever (thorn_stragglers). The Fever-Bearer coughs it onto you: a ring on you that bites, twelve
  // seconds, and then breaks in you for a fifth of your life. While you carry it they keep away from you. Run one down
  // (touch it) and it's theirs: two fifths of its life, stunned, and you're clean.
  // Not knowing: a quarter of a life each time it runs its course, and they're still only four.
  stragglers_fever: {
    life: [2.2, 1.8],
    begin(T, F) { F.next = 5; F.immune = 0; },
    clear(T, F) { if (F.fever) { T.drop(F, F.fever.mark); F.fever = null; } for (const m of F.own) if (m.fled) { m.script = null; m.fled = false; } },
    step(T, F, dt) {
      const p = T.p, boss = F.boss, live = F.own.filter((m) => !m.dead), fv = F.fever;
      if (fv) {
        fv.t += dt;
        if (p.dead || !live.length) { FIGHTS.stragglers_fever.clear(T, F); return; }
        for (const m of live) {
          if (gap(m, p) < 1.7 + (m.opts.radius || 0.5) && !T.stunned(m)) {
            FIGHTS.stragglers_fever.clear(T, F);
            T.wound(m, m === boss ? 0.18 : 0.42); T.stun(m, 3.5); if (m === boss) T.open(F, m, 4.5, 1.6);
            T.sim.casting.burst(FX.PUFF, POISON, m.x, m.y + 1, m.z, 0.5, 2.4, 0.8, { alpha: 0.9 });
            F.immune = T.sim.time + 7; F.next = rnd(7, 9);
            T.call(F, 'given', 0);
            return;
          }
          if (!m.fled && !T.stunned(m)) { m.fled = true; m.state = STATE.MOVE; m.act = null; T.walk(m, () => [p.x, p.z], m === boss ? 4.3 : 5.1, () => !!F.fever, { away: true, leash: 24, home: [F.lair.x, F.lair.z] }); }
        }
        if (fv.t >= 12) {
          FIGHTS.stragglers_fever.clear(T, F);
          T.P.hurt(p, p.maxHp * 0.2, p.x, p.z, null, false, 'sp_fever');
          F.immune = T.sim.time + 5; F.next = rnd(6, 8);
          T.call(F, 'burst', 0);
        }
        return;
      }
      if (boss.dead || !boss.aggro || T.sim.time < F.immune || (F.next -= dt) > 0) return;
      if (T.busy(boss) || gap(boss, p) > 18) { F.next = 0.4; return; }
      if (!T.act(boss, { clip: 'roar', face: p, secs: 1.5, at: 1e9 })) { F.next = 0.3; return; }
      T.mark(F, { x: p.x, z: p.z, r: 2.6, fuse: 1.3, dmg: K(boss, 0.6), elem: POISON, follow: p, lock: 0.92, from: boss, tag: 'sp_cough',
        then: (q, P, inside) => {
          if (!inside.includes(p) || p.dead) return;
          F.fever = { t: 0, mark: T.mark(F, { ride: p, r: 1.5, fuse: 0, life: 12.5, dmg: 0, dps: p.maxHp * 0.02, elem: POISON, soak: true, quiet: true, tag: 'sp_fever' }) };
          T.call(F, 'yours', 0);
        } });
      F.next = rnd(8, 10);
    },
    end(T, F) { FIGHTS.stragglers_fever.clear(T, F); },
    order(T, F, b) {
      if (!F.fever || b !== T.p) return null;
      const live = F.own.filter((m) => !m.dead && !T.stunned(m));
      if (!live.length) return null;
      const n = live.reduce((a, c) => (gap(a, b) < gap(c, b) ? a : c));
      return { to: [n.x, n.z], urgent: true, run: true, target: n.id };
    },
  },

  // 10. The Drowned Bride (sallow_drowned). In Sallowmere they take three tenths of a blow and mend fast; four seconds out
  // of it they're dry: open, and slower. They come up the shore after you, and a hurt one that's dry runs back for the
  // water. The Bride stays in the shallows and pulls you in by the ankle (a line; it drags you toward her), and you take
  // cold while you stand in the lake. When two of hers are dead she comes up the shore herself.
  // Not knowing: fight them at the water's edge and they mend as fast as they're hurt; a step back up the shore is all
  // the rule is.
  drowned_bride: {
    life: [2.5, 1.6],
    wet(x, z) { return Math.hypot(x - SALLOW.x, z - SALLOW.z) < SALLOW.r; },
    // A place in the shallows, `inn` metres in from the shore, toward (x, z) from the lake's middle.
    shallows(x, z, inn) { const a = Math.atan2(x - SALLOW.x, z - SALLOW.z); return [SALLOW.x + Math.sin(a) * (SALLOW.r - inn), SALLOW.z + Math.cos(a) * (SALLOW.r - inn)]; },
    spawn(T, lair, m) {
      // (Stood in the water as they wake, a hundred metres from you: the lair's own ground is up the shore.)
      const a = Math.atan2(lair.x - SALLOW.x, lair.z - SALLOW.z) + rnd(-0.14, 0.14), r = SALLOW.r - rnd(5, 12);
      T.place(m, SALLOW.x + Math.sin(a) * r, SALLOW.z + Math.cos(a) * r);
    },
    begin(T, F) {
      for (const m of F.own) { m.dryT = 0; m.rest = 0.3; m.shrug = 0.3; m.baseSpeed = m.opts.speed; m.opts.leash = 60; }
      F.next = 6; F.coldT = 0;
    },
    step(T, F, dt) {
      const D = FIGHTS.drowned_bride, p = T.p, bride = F.boss, lost = F.own.filter((m) => m !== bride && m.dead).length;
      for (const m of F.bodies()) {
        if (m.dead) continue;
        if (D.wet(m.x, m.z)) {
          if (m.dryT > 4) { T.shut(F, m); m.opts.speed = m.baseSpeed; }
          m.dryT = 0; m.rest = 0.3; if (!T.isOpen(m)) m.shrug = 0.3;
          if (m.hp < m.maxHp) m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.03 * dt);
          if (m.back && (m.hp > m.maxHp * 0.85 || (m.backT -= dt) <= 0)) { m.back = false; m.script = null; }
        } else {
          m.dryT = (m.dryT || 0) + dt;
          if (m.dryT > 4 && !T.isOpen(m)) { m.rest = 1.5; T.open(F, m, 1e5, 1.5); m.opts.speed = m.baseSpeed * 0.8; T.call(F, 'dry', 25); }
          // (Dry and hurt: back to the water, to mend.)
          if (m !== bride && m.dryT > 4 && m.hp < m.maxHp * 0.5 && !m.back && !m.gone && !T.stunned(m)) {
            m.back = true; m.gone = true; m.backT = 7; m.state = STATE.MOVE; m.act = null;
            const to = D.shallows(m.x, m.z, 9);
            T.walk(m, () => to, m.baseSpeed * 0.9, () => m.back);
          }
        }
      }
      // You, in the lake: the cold of it.
      if (!p.dead && D.wet(p.x, p.z) && F.engaged && (F.coldT -= dt) <= 0) { F.coldT = 1; T.P.hurt(p, p.maxHp * 0.04, p.x, p.z, null, false, 'sp_cold'); }
      if (bride.dead) return;
      if (!F.ashore && (lost >= 2 || F.t > 70)) { F.ashore = true; bride.script = null; T.call(F, 'comes', 0); }
      if (!F.ashore && bride.aggro && !bride.script) {
        // In the shallows, on your side of the lake.
        T.walk(bride, () => D.shallows(p.x, p.z, 6), bride.opts.speed, () => !F.ashore && !F.pulling);
      }
      if (!bride.aggro || (F.next -= dt) > 0) return;
      const d = gap(bride, p);
      if (d > 26 || d < 3 || T.stunned(bride) || bride.state !== STATE.MOVE) { F.next = 0.4; return; }
      F.pulling = true; bride.script = null;
      if (!T.act(bride, { clip: 'atk1', face: p, secs: 1.7, at: 1e9 })) { F.pulling = false; F.next = 0.3; return; }
      T.mark(F, { shape: 'line', x: bride.x, z: bride.z, yaw: yawTo(bride, p), r: Math.min(28, d + 3), w: 1.4, fuse: 1.4, dmg: K(bride, 1), knock: -11, elem: FROST, from: bride, aim: p, lock: 0.6, tag: 'sp_pull',
        then: (q, P, inside) => { F.pulling = false; if (inside.includes(p) && !bride.dead) { T.mend(bride, 0.05); T.call(F, 'pulled', 10); } } });
      F.next = rnd(7, 9);
    },
    // Up the shore: fourteen metres from the water at least; and the dry ones first.
    order(T, F, b) {
      const live = F.bodies().filter((m) => !m.dead && m.aggro);
      const dry = live.filter((m) => m.dryT > 4).sort((a, c) => a.hp / a.maxHp - c.hp / c.maxHp || gap(a, b) - gap(c, b))[0];
      const d = Math.hypot(b.x - SALLOW.x, b.z - SALLOW.z), o = dry ? { target: dry.id } : live.length ? { hold: true } : {};
      if (d < SALLOW.r + 13) { const a = Math.atan2(b.x - SALLOW.x, b.z - SALLOW.z); o.to = [SALLOW.x + Math.sin(a) * (SALLOW.r + 16), SALLOW.z + Math.cos(a) * (SALLOW.r + 16)]; o.urgent = d < SALLOW.r + 2; }
      return o.to || o.target || o.hold ? o : null;
    },
  },

  // 11. The Wayhouse Dead (wayhouse_dead). What the Keeper has raised falls and gets up again, four seconds on, at three
  // fifths of its life and biting a quarter harder, unless the blow that felled it was fire, or fire finds it lying there.
  // He has four raisings in him.
  // Not knowing: each of the three killed twice, or so; then they stay down. Kill the Keeper and nothing rises.
  wayhouse_dead: {
    life: [3, 1.4],
    begin(T, F) {
      F.raisings = 4;
      for (const m of F.own) {
        if (m === F.boss) continue;
        m.lastStand = () => {
          if (F.raisings <= 0 || F.boss.dead || m.hitElem === FIRE) { if (m.hitElem === FIRE && F.raisings > 0 && !F.boss.dead) T.call(F, 'ash', 20); return false; }
          m.hp = 1; m.down = 4; m.take = (sim, fx, fz, elem) => (elem === FIRE ? 1 : 0);
          m.onSpell = (sim, dealt, elem) => { if (m.down > 0 && elem === FIRE) { m.down = 0; m.lastStand = null; m.take = null; m.onSpell = null; m.hp = 0; T.call(F, 'ash', 20); } };
          T.stun(m, 4);
          m.downMark = T.mark(F, { ride: m, r: 1.3, fuse: 4, dmg: 0, elem: BONE, soak: true, quiet: true, tag: 'sp_rise' });
          return true;
        };
      }
    },
    step(T, F, dt) {
      for (const m of F.own) {
        if (m.dead || !(m.down > 0)) continue;
        if (F.boss.dead) { m.down = 0; m.lastStand = null; m.take = null; m.hp = 0; continue; }
        if ((m.down -= dt) > 0) continue;
        m.take = null; m.onSpell = null; m.hitElem = undefined;
        m.hp = m.maxHp * 0.6; m.opts.damage *= 1.25;
        F.raisings--;
        T.call(F, F.raisings > 0 ? 'rises' : 'spent', F.raisings > 0 ? 14 : 0);
        T.sim.event(EV.GRUNT, m.x, m.y + 1, m.z, 2);
      }
    },
    order(T, F, b) {
      // (What's lying there first, while there's fire to put on it.)
      const d = F.own.filter((m) => !m.dead && m.down > 0 && gap(m, b) < 9.5)[0];
      return d ? { target: d.id, fire: true } : { fire: true };
    },
  },

  // 12. The Two Who Share a Grave (barrow_lords). Kill one lord while the other stands and he only kneels, eight seconds,
  // untouchable; then he's up at two fifths. Kill the other while he kneels and the grave has both.
  // Not knowing: whichever's lower gets killed, kneels, and the other takes eight seconds of everything; a few rounds of
  // that and the second falls inside the first's kneeling.
  shared_grave: {
    life: [2.2, 1],
    begin(T, F) {
      const lords = F.lords = F.own.filter((m) => /gravelord/.test(m.opts.model));
      // (Both of them of a life: the one that woke first is the lair's chief, and had the chief's share already.)
      for (const m of lords) if (m !== F.boss) { m.maxHp = F.boss.maxHp; m.hp = m.maxHp; }
      const other = (m) => lords.find((q) => q !== m);
      for (const m of lords) {
        m.lastStand = () => {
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
        m.take = null; m.hp = m.maxHp * 0.4;
        T.call(F, 'rises', 0);
      }
    },
    // The one with more life left, till both are low; then one, and the other at once.
    order(T, F) {
      const live = F.lords.filter((m) => !m.dead);
      if (live.length < 2) return live.length ? { target: live[0].id } : null;
      const up = live.filter((m) => !(m.kneel > 0));
      if (up.length === 1) return { target: up[0].id };
      const [a, b] = live.slice().sort((x, y) => y.hp / y.maxHp - x.hp / x.maxHp);
      return { target: (a.hp / a.maxHp > 0.22 ? a : b).id };
    },
  },

  // 13. The Toll-Taker (toll_ambush). Every ten seconds his hand is out for three: whatever you give him then comes back on
  // you (a sixth of your life a blow) and off him again. Give him nothing while it's out and he's short-changed: stunned
  // and open four seconds. His company can be struck all the while.
  // Not knowing: a third or a half of a life, once; the ring round him and the blow coming back say the rest.
  toll_taker: {
    life: [3, 1.3],
    begin(T, F) {
      const m = F.boss;
      m.opts.ai = 'melee';
      m.onSpell = (sim, dealt) => {
        const h = F.hand;
        if (!h || !h.out) return;
        m.hp = Math.min(m.maxHp, m.hp + dealt);
        h.got += dealt;
        if (dealt > 0 && sim.time - h.last > 0.45) { h.last = sim.time; T.P.hurt(T.p, T.p.maxHp * 0.16, m.x, m.z, 1, false, 'sp_toll'); T.call(F, 'paid', 5); }
      };
      F.next = 7;
    },
    step(T, F, dt) {
      const m = F.boss, h = F.hand;
      if (m.dead) { F.hand = null; return; }
      if (h) {
        h.t += dt;
        if (!h.out && h.t >= h.wind) { h.out = true; h.t = 0; h.ring = T.mark(F, { ride: m, r: 2.6, fuse: 0, life: 3, dmg: 0, elem: ARCANE, soak: true, quiet: true, tag: 'sp_handout' }); }
        else if (h.out && h.t >= 3) {
          F.hand = null; F.next = rnd(8, 10);
          if (h.got < m.maxHp * 0.02) { T.stun(m, 4); T.open(F, m, 4.5, 1.7); T.call(F, 'short', 0); }
        }
        return;
      }
      if (!m.aggro || T.isOpen(m) || (F.next -= dt) > 0) return;
      if (T.busy(m) || gap(m, T.p) > 20) { F.next = 0.4; return; }
      const wind = 1.2;
      if (!T.act(m, { clip: 'roar', face: T.p, secs: wind + 3, at: 1e9 })) { F.next = 0.3; return; }
      F.hand = { t: 0, wind, out: false, got: 0, last: -9 };
      T.mark(F, { ride: m, r: 2.6, fuse: wind, dmg: 0, elem: ARCANE, soak: true, quiet: true, tag: 'sp_hand' });
      T.call(F, 'hand', 0);
    },
    order(T, F, b) {
      const m = F.boss;
      if (m.dead || !F.hand) return null;
      const k = F.own.filter((q) => q !== m && !q.dead && q.aggro).sort((a, c) => gap(a, b) - gap(c, b))[0];
      return k ? { target: k.id } : { hold: true };
    },
  },

  // 14. The Blind Bat (rust_bat). It shrieks, and the sound runs out along the ground. Moving or casting as it goes over
  // you, you're heard: it dives down a line at you. Still and silent, you're lost: it comes down to listen, stunned and
  // open four seconds. Its two drakes spit all the while, which is what makes standing still a choice.
  // Not knowing: a dive to step out of every eight seconds, and a bat fought on the wing.
  blind_bat: {
    life: [2.5, 1.3],
    begin(T, F) { F.next = 6; },
    step(T, F, dt) {
      const m = F.boss, p = T.p, w = F.wave;
      if (m.dead) { F.wave = null; return; }
      if (w) {
        const d = Math.hypot(p.x - w.x, p.z - w.z), r = w.mark.r;
        if (w.mark.dead || r >= w.reach) { F.wave = null; return; }
        if (r >= d && !w.judged) {
          w.judged = true;
          const loud = Math.hypot(p.vx || 0, p.vz || 0) > 0.9 || T.sim.time - (T.sim.casting.castAt ?? -9) < 0.4 || !p.onGround;
          if (loud) {
            T.call(F, 'heard', 0);
            m.state = STATE.MOVE; m.act = null; m.script = null;
            T.ram(F, m, p, { r: 22, k: 2.5, w: 1.5, fuse: 0.85, lock: 0.5, elem: STORM, tag: 'sp_dive' });
          } else { T.stun(m, 4); T.open(F, m, 4.5, 1.7); T.call(F, 'lost', 0); }
        }
        return;
      }
      if (!m.aggro || T.isOpen(m) || (F.next -= dt) > 0) return;
      if (T.busy(m) || gap(m, p) > 18) { F.next = 0.4; return; }
      if (!T.act(m, { clip: 'roar', face: p, secs: 1.6, at: 0.55, fn: () => {
        if (m.dead) return;
        const reach = 24, mark = T.P.wave(m.x, m.z, { speed: 12, reach, touch: 0, jump: false, soak: true, band: 1.4, r: 1.5, elem: STORM, from: m, tag: 'sp_shriek' });
        F.marks.push(mark);
        F.wave = { x: m.x, z: m.z, mark, reach, judged: false };
        T.sim.event(EV.ROAR, m.x, m.y + tall(m) * 0.7, m.z, 1.4);
      } })) { F.next = 0.3; return; }
      F.calling = T.sim.time;
      T.call(F, 'shriek', 0);
      F.next = rnd(8, 10);
    },
    // Not a step, not a spell, from the call till the sound's gone over.
    order(T, F, b) {
      const w = F.wave, calling = T.sim.time - (F.calling ?? -9) < 0.75 && !w;
      if (calling) return { still: true, hold: true };
      if (!w || w.judged && b === T.p) return null;
      return Math.hypot(b.x - w.x, b.z - w.z) > w.mark.r - 0.5 ? { still: true, hold: true } : null;
    },
  },

  // 15. The Moor-Walker (moor_golem). Bone on bone: three tenths of a blow. It stamps, and a ring runs out along the
  // ground. Leap it and the moor gives it nothing back: it staggers, open four seconds and a half. Under half its life it
  // stamps twice, and both have to be cleared, for six seconds.
  // Not knowing: three tenths of a blow on a great slow thing, and a ring that knocks you down each time.
  moor_walker: {
    life: [1.6, 1.5],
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
        if (w.mark.dead || w.mark.r >= w.reach) { w.judged = true; if (w.last) F.cleared = 0; continue; }
        if (w.mark.r < d - 0.2) continue;
        w.judged = true;
        if (T.P.airborne(p)) F.cleared = (F.cleared || 0) + 1; else { F.cleared = -9; T.call(F, 'felt', 12); }
        if (w.last) {
          if (F.cleared >= (F.two ? 2 : 1)) { const secs = F.two ? 6 : 4.5; T.stun(m, secs - 0.5); T.open(F, m, secs, 1.7); T.call(F, 'stagger', 0); }
          F.cleared = 0;
        }
      }
      F.waves = F.waves.filter((w) => !w.judged);
      if (!m.aggro || T.isOpen(m) || (F.next -= dt) > 0) return;
      if (T.busy(m) || gap(m, p) > 17) { F.next = 0.4; return; }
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
      return d > 15 ? { to: [m.x + (b.x - m.x) / d * 9, m.z + (b.z - m.z) / d * 9], target: m.id } : T.isOpen(m) ? { target: m.id } : null;
    },
  },

  // 16. The Fungal Mother (fungal_brood). Whatever of her brood dies within eight metres of her (the ring round her), she
  // eats: an eighth of her life back, and she bites harder, five times at most. She's slow. She drops two more every
  // twenty-two seconds, three times.
  // Not knowing: a mother who mends an eighth for every spider killed at her feet: a longer fight, and she ends up biting
  // half again as hard.
  fungal_mother: {
    life: [2.5, 1],
    R: 8,
    begin(T, F) {
      const m = F.boss;
      m.opts.speed = 2.1; F.fed = 0; F.births = 0; F.next = 18; F.was = new Set();
      T.mark(F, { shape: 'ring', ride: m, r: FIGHTS.fungal_mother.R, r0: FIGHTS.fungal_mother.R - 0.5, fuse: 0, life: 1e6, dmg: 0, elem: POISON, soak: true, quiet: true, tag: 'sp_feed' });
    },
    step(T, F, dt) {
      const m = F.boss;
      for (const q of F.bodies()) {
        if (q === m || !q.dead || F.was.has(q)) continue;
        F.was.add(q);
        if (m.dead) continue;
        if (gap(q, m) <= FIGHTS.fungal_mother.R) {
          T.mend(m, 0.125);
          if (F.fed < 5) { F.fed++; m.opts.damage *= 1.08; }
          T.sim.casting.burst(FX.PUFF, POISON, m.x, m.y + tall(m) * 0.5, m.z, 0.8, 3, 0.9, { alpha: 0.9 });
          T.call(F, 'feeds', 6);
        } else T.call(F, 'starved', 15);
      }
      if (m.dead || !m.aggro || (F.next -= dt) > 0) return;
      const alive = F.bodies().filter((q) => !q.dead && q !== m).length;
      if (F.births >= 3 || alive >= 4) { F.next = 4; return; }
      if (T.adds(F, m.x, m.z, SPIDERS, 2, { r: 3 })) { F.births++; T.call(F, 'births', 0); }
      F.next = 22;
    },
    // Back from her, and her brood shot only when they've come out of her ring after you.
    order(T, F, b) {
      const m = F.boss, R = FIGHTS.fungal_mother.R;
      if (m.dead) return null;
      const brood = F.bodies().filter((q) => q !== m && !q.dead && q.aggro), out = brood.filter((q) => gap(q, m) > R + 0.6).sort((a, c) => gap(a, b) - gap(c, b))[0];
      const d = gap(m, b), o = { target: out ? out.id : brood.length ? undefined : m.id, hold: !out && brood.length > 0 };
      if (brood.length && d < R + 8) {
        // (Away from her, and round the glade's middle rather than off out of it.)
        let ax = (b.x - m.x) / (d || 1), az = (b.z - m.z) / (d || 1);
        const hx = b.x - F.lair.x, hz = b.z - F.lair.z, hd = Math.hypot(hx, hz);
        if (hd > 26) { const side = hx * az - hz * ax > 0 ? 1 : -1; ax = -hz / hd * side - hx / hd * 0.6; az = hx / hd * side - hz / hd * 0.6; }
        o.to = [b.x + ax * 5, b.z + az * 5];
      }
      return o;
    },
  },

  // 17. The Sitters (crown_sitters). Three alike, and two of them aren't there. The shades are stone while you watch them,
  // as their kind is. The real one can't keep quite still: watched, it creeps. Strike a shade and it answers (two lights
  // that come after you) and is gone ten seconds. At each quarter of the real one's life the three are somewhere else.
  // Not knowing: two guesses in three are wrong, and each costs a pair of seekers; a struck shade goes, so it narrows.
  sitters: {
    life: [1, 1],
    begin(T, F) {
      F.real = F.own[Math.floor(Math.random() * F.own.length)];
      F.real.maxHp *= 4; F.real.hp = F.real.maxHp;
      F.next = 0.75; F.seenT = 0;
      for (const m of F.own) {
        m.baseSpeed = m.opts.speed;
        if (m === F.real) { m.opts.ai = 'melee'; m.rest = 1.3; m.shrug = 1.3; m.onSpell = () => T.call(F, 'real', 12); continue; }
        m.opts.damage *= 0.5;
        m.take = () => 0;
        m.onSpell = () => {
          if (m.gone > 0 || m.dead) return;
          m.gone = 10; m.buried = true; T.hold(m, () => m.gone > 0);
          T.sim.casting.burst(FX.PUFF, ELEM.VOID, m.x, m.y + 1.4, m.z, 0.6, 2.6, 0.7, { alpha: 0.9 });
          MOVES.seekers(T.P, m, T.p, K(m, 1.6), { n: 2 });
          T.call(F, 'shade', 8);
        };
      }
    },
    shuffle(T, F) {
      const p = T.p, a0 = Math.random() * TAU, live = F.own.filter((m) => !m.dead);
      live.sort(() => Math.random() - 0.5).forEach((m, i) => {
        const [x, z] = T.spot(p.x, p.z, rnd(8, 10), a0 + i * TAU / 3);
        T.sim.casting.burst(FX.PUFF, ELEM.VOID, m.x, m.y + 1.4, m.z, 0.6, 2.6, 0.7, { alpha: 0.9 });
        T.place(m, x, z); m.yaw = yawTo(m, p);
        if (m !== F.real) { m.gone = 0; m.buried = false; m.script = null; }
        T.sim.casting.burst(FX.PUFF, ELEM.VOID, x, m.y + 1.4, z, 0.6, 2.6, 0.7, { alpha: 0.9 });
      });
      F.seenT = 0;
      T.call(F, 'shuffle', 0);
    },
    step(T, F, dt) {
      const r = F.real, p = T.p;
      if (r.dead) { for (const m of F.own) if (!m.dead) { m.take = null; m.onSpell = null; m.buried = false; m.script = null; m.hp = 0; m.playerHitT = T.sim.time; } return; }
      F.seenT += dt;
      // Watched, it creeps; unwatched it comes as fast as the others.
      r.opts.speed = r.aggro && r.watched(T.sim, p) ? 0.9 : r.baseSpeed;
      for (const m of F.own) if (m !== r && m.gone > 0 && (m.gone -= dt) <= 0) { const [x, z] = T.spot(p.x, p.z, 9, Math.random() * TAU); T.place(m, x, z); m.buried = false; m.aggro = true; }
      if (r.hp / r.maxHp < F.next) { F.next -= 0.25; FIGHTS.sitters.shuffle(T, F); }
    },
    // (A player who's watched for a moment and seen which one moves.)
    order(T, F) { return F.real.dead ? null : F.seenT < 2.5 ? { hold: true } : { target: F.real.id }; },
  },

  // 18. The Maiden Coven (maiden_coven). One ward between three: two of them take a twentieth of a blow, and the one
  // without it a whole one and a third, with the gold ring under her. It passes every seven seconds, a second's warning
  // under whoever's losing it; every four and a half with two left; and the last has nobody to pass it to.
  // Not knowing: a third of your blows tell, on whoever you happen to be at.
  maiden_coven: {
    life: [1, 2.2],
    begin(T, F) { F.bare = null; F.passT = 0; F.n = F.own.length; FIGHTS.maiden_coven.pass(T, F, F.own[0]); for (const m of F.own) { m.take = () => (F.bare === m ? 1.3 : 0.05); m.onSpell = () => { if (F.bare !== m) T.call(F, 'slides', 12); }; } },
    pass(T, F, to) {
      if (F.ring) T.drop(F, F.ring);
      F.bare = to; F.nextBare = null;
      const live = F.own.filter((m) => !m.dead).length;
      F.passT = live >= 3 ? 7 : 4.5;
      F.ring = to ? T.mark(F, { ride: to, r: (to.opts.radius || 0.5) + 1.1, fuse: 0, life: 1e6, dmg: 0, elem: LIGHT, soak: true, quiet: true, tag: 'sp_open' }) : null;
    },
    step(T, F, dt) {
      const live = F.own.filter((m) => !m.dead);
      if (!live.length) return;
      if (live.length !== F.n) { F.n = live.length; T.call(F, live.length === 2 ? 'two' : 'last', 0); if (!live.includes(F.bare)) FIGHTS.maiden_coven.pass(T, F, live[0]); }
      if (live.length === 1) { if (F.bare !== live[0]) FIGHTS.maiden_coven.pass(T, F, live[0]); return; }
      if (!F.engaged) return;
      F.passT -= dt;
      if (F.passT <= 1 && !F.nextBare) {
        const i = live.indexOf(F.bare);
        F.nextBare = live[(i + 1) % live.length];
        T.mark(F, { ride: F.nextBare, r: (F.nextBare.opts.radius || 0.5) + 1.1, fuse: 1, dmg: 0, elem: LIGHT, soak: true, quiet: true, tag: 'sp_passing' });
      }
      if (F.passT <= 0) { FIGHTS.maiden_coven.pass(T, F, F.nextBare && !F.nextBare.dead ? F.nextBare : live[0]); T.call(F, 'passes', 20); }
    },
    order(T, F) { return F.bare && !F.bare.dead ? { target: F.bare.id } : null; },
  },

  // 19. The Lancers' Line (waste_lancers). From the front a lancer's shield leaves a tenth of a blow; from behind he takes
  // one and three fifths. They turn slowly (a quarter turn a second), and every so often one puts his lance down and
  // comes on along a line, which carries him past you with his back to you.
  // Not knowing: a tenth of a blow from the front, and the back shots that come of stepping out of a lance anyway.
  lancers_line: {
    life: [1, 1.8],
    TURN: 1.6,
    begin(T, F) {
      F.next = 5; F.turn = 0;
      for (const m of F.own) {
        m.held = m.yaw;
        m.take = (sim, fx, fz) => {
          if (T.stunned(m)) return 1;
          const dx = fx - m.x, dz = fz - m.z, L = Math.hypot(dx, dz) || 1, dot = (dx * Math.sin(m.yaw) + dz * Math.cos(m.yaw)) / L;
          if (dot > 0.3) { T.call(F, 'front', 14); return 0.1; }
          if (dot < -0.3) { T.call(F, 'back', 30); return 1.6; }
          return 0.7;
        };
      }
    },
    step(T, F, dt) {
      const p = T.p, live = F.own.filter((m) => !m.dead);
      // (Slow to turn: whatever the body turned this tick, only so much of it stands.)
      for (const m of live) {
        if (m.charging > 0) { m.charging -= dt; m.held = m.yaw; continue; }
        m.held += clamp(wrapAngle(m.yaw - m.held), -FIGHTS.lancers_line.TURN * dt, FIGHTS.lancers_line.TURN * dt);
        m.yaw = m.held;
      }
      if (!F.engaged || (F.next -= dt) > 0 || !live.length) return;
      const m = live[F.turn++ % live.length], d = gap(m, p);
      if (d < 4.5 || d > 16 || T.busy(m) || Math.abs(wrapAngle(yawTo(m, p) - m.yaw)) > 0.7) { F.next = 0.3; return; }
      T.ram(F, m, p, { r: 22, k: 2.2, w: 1.2, past: 7, fuse: 1, lock: 0.5, elem: DRAIN, tag: 'sp_lance' });
      m.charging = 1.5;
      T.call(F, 'lances', 25);
      F.next = rnd(4.5, 6.5);
    },
    // Behind the nearest of them: four metres off his back.
    order(T, F, b) {
      const live = F.own.filter((m) => !m.dead && m.aggro);
      if (!live.length) return null;
      const behind = (m) => (b.x - m.x) * Math.sin(m.yaw) + (b.z - m.z) * Math.cos(m.yaw) < -0.3 * gap(m, b);
      const got = live.filter((m) => behind(m) && gap(m, b) < 9).sort((a, c) => gap(a, b) - gap(c, b))[0];
      if (got) return { target: got.id };
      const n = live.reduce((a, c) => (gap(a, b) < gap(c, b) ? a : c));
      // (Round him by whichever side it's on already, not through him.)
      const side = Math.sign((b.x - n.x) * Math.cos(n.yaw) - (b.z - n.z) * Math.sin(n.yaw)) || 1;
      const fw = (b.x - n.x) * Math.sin(n.yaw) + (b.z - n.z) * Math.cos(n.yaw);
      const a = fw > 1 ? n.yaw + side * 2.0 : n.yaw + Math.PI;
      return { to: [n.x + Math.sin(a) * 4.5, n.z + Math.cos(a) * 4.5], run: true, target: n.id };
    },
  },

  // 20. Old Gulper (fen_worm). Up, it's a worm: it bites and spits. Every ten seconds it goes under, and comes up under
  // the last spell it heard: throw one and be somewhere else, and it comes up on nothing and gapes, stunned and open five
  // seconds. Hearing none in four seconds and a half, it comes up under your feet instead (a circle that follows you a
  // while).
  // Not knowing: a circle to run out of every time it goes under, and a worm to fight between.
  old_gulper: {
    life: [1.6, 1],
    begin(T, F) { F.st = 'up'; F.upT = 7; F.spitT = 4; },
    step(T, F, dt) {
      const m = F.boss, p = T.p, c = T.sim.casting;
      if (m.dead) return;
      if (F.st === 'up') {
        if (!m.aggro || m.state === STATE.ROAR) return;
        if ((F.spitT -= dt) <= 0 && !T.busy(m) && gap(m, p) < 22) { F.spitT = rnd(5, 7); T.act(m, { clip: 'roar', face: p, fn: () => { if (!m.dead && !m.buried) MOVES.spitRain(T.P, m, p, K(m, 0.8), { n: 6, R: 7 }); } }); }
        if (T.isOpen(m) || (F.upT -= dt) > 0 || T.busy(m)) return;
        m.buried = true; m.take = () => 0; m.vx = m.vz = 0;
        T.hold(m, () => F.st === 'under');
        F.st = 'under'; F.u = { t: 0, n: c.castN || 0, mark: null, bait: false };
        T.sim.event(EV.GROUND, m.x, m.y, m.z);
        T.call(F, 'under', 30);
        return;
      }
      const u = F.u;
      u.t += dt;
      if (u.mark) return;
      const rise = (bait) => (q, P, inside) => {
        if (m.dead) return;
        T.place(m, q.x, q.z);
        m.buried = false; m.take = null; m.script = null; F.st = 'up'; F.upT = rnd(9, 11); F.spitT = 3;
        const clip = m.rig.clips.emerge ? 'emerge' : m.rig.clips.roar ? 'roar' : null;
        if (clip) { m.state = STATE.ROAR; m.setClip(clip); m.t = 0; m.roarFor = Math.min(m.rig.clips[clip].dur, 2.2); }
        T.sim.event(EV.ROAR, m.x, m.y + tall(m) * 0.6, m.z, 1.6);
        m.aggro = true;
        if (bait && !inside.length) { T.stun(m, 5); T.open(F, m, 5.5, 1.7); T.call(F, 'gape', 0); } else if (!bait && inside.length) T.call(F, 'found', 12);
      };
      const base = { r: 4.4, dmg: K(m, 2.4), knock: 5, elem: STONE, from: null };
      if (u.t > 0.7 && (c.castN || 0) !== u.n && !p.dead) {
        u.bait = true;
        u.mark = T.mark(F, { ...base, x: p.x, z: p.z, fuse: 2.2, tag: 'sp_gulpbait', then: rise(true) });
        T.call(F, 'heard', 30);
      } else if (u.t > 4.5) u.mark = T.mark(F, { ...base, x: p.x, z: p.z, fuse: 2, follow: p, lock: 0.6, tag: 'sp_gulp', then: rise(false) });
    },
    // Under, and it's heard nothing yet: a spell, at anything. (Then the circle says where not to be.)
    order(T, F, b) { return F.st === 'under' && F.u && !F.u.mark && F.u.t > 0.7 && b === T.p ? { cast: true } : null; },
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
      if (F.spec.bite) m.opts.damage *= F.spec.bite;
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
