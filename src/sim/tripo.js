// The Tripo monsters on the sim thread (src/core/tripo-monsters.js says who and where). A few slots in the knights' list take
// whoever lives at the lairs near you: stepTripo fills them as you come near a lair and lets them go when you're long gone.
// An empty slot is a TripoEmpty: dead, dormant, never drawn. A full one is a TripoMonster, a FieldCreature with more to it:
// several attacks, a breath, a bolt, wings, and the dolls that only move while you aren't looking at them.
import { elderMotion, elderTime } from './elder-motion.js';
import { ArmsRig } from './anim.js';
import { FieldCreature } from './field-creature.js';
import { foeOf } from './foes.js';
import { FOE } from './foespells.js';
import { PACK_SPECIALISTS } from '../core/encounter-cast.js';
import { LOCAL_TRICKS, TRICKS, tryTrick } from './moves.js';
import { ELEM, FX } from './spells.js';
import { parseGLB } from '../core/glb.js';
import { dropFile, lanes } from '../core/files.js';
import { C, C_HERO, C_PROPS, EV } from '../core/layout.js';
import { carryMat4 } from '../core/carry.js';
import { clamp, mat4FromQT, quatMul, quatRotate, quatYaw, wrapAngle } from '../core/math.js';
import { OPENING } from '../core/opening.js';
import { inTown } from '../core/town.js';
import { ARMS, BREATH_ELEM, GROUPS, LAIRS, MODEL_STATS, PACK_CREATURES, TRIPO_BASE, armIds, kindOfGroup, lairFor, lairLevel, levelTough } from '../core/tripo-monsters.js';
import { ALL_PACKS, BOSSES, delveByKey, roomSpot } from '../core/dungeon.js';

// The party dungeons' packs and bosses, as lairs (src/core/dungeon.js). A pack wakes as you come into its room; a boss only
// when its delve stands it (src/sim/dungeon.js), which is why its wake is nothing. The packs are a party's work, not one
// wizard's: each of them has many times the life of its cousins in the woods and hits harder (its delve's `tough`), and
// has its kind's tricks (src/sim/moves.js). Of a pack's models, the ones the roster has: the keep's knights are listed
// generously, for look-alikes that are still being made.
function dungeonLairs(roster) {
  const out = [], have = (ids) => (ids || []).filter((id) => roster[id]);
  for (const p of ALL_PACKS) {
    const d = delveByKey(p.delve), [x, , z] = roomSpot(p.room, p.at?.[0] || 0, p.at?.[1] || 0), elite = have(p.elite);
    const at = (q) => [d.x + q[0], d.z + q[1]];
    out.push({ key: p.key, x, z, r: p.r ?? 6, pick: have(p.pick), locals: have([PACK_CREATURES[p.key], PACK_SPECIALISTS[p.key]?.[0]]), boss: elite.length ? elite : undefined, n: p.n - (elite.length ? 1 : 0), pal: p.pal, wake: p.wake || 34, dungeon: true, delve: p.delve,
      state: 'asleep', at: -1e9, tough: p.tough || d.tough, ai: p.ai, tricks: true, spots: p.spots?.map(at), walk: p.walk?.map(at), more: p.more });
  }
  for (const b of BOSSES) { const [x, , z] = roomSpot(b.room, b.at?.[0] || 0, b.at?.[1] || 0); out.push({ key: b.key, isBoss: true, x, z, r: 4, boss: [b.models[0]], pick: b.models.slice(1), n: b.models.length - 1, pal: b.pal || ['Base'], wake: -1, dungeon: true, delve: b.delve, state: 'asleep', at: -1e9, bossLair: true }); }
  return out;
}

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
export const STATE = { MOVE: 0, ATTACK: 3, BREATH: 4, ROAR: 5, CAST: 6, TRICK: 7, DEAD: 10 };
// Attacks longer than this are left out: a six-second combo is a dance, not a blow.
const LONGEST_BLOW = 3.6;
// A pack takes turns (TripoMonster.mayStrike): once TOKENS of them are swinging at you from within TOKEN_NEAR metres, the
// rest give ground a moment, CIRCLE seconds, walking round you. Not the bosses, nor a pack's leader. And woken, a pack
// doesn't all swing at once: each waits WAKE seconds first.
export const TOKENS = 2, TOKEN_NEAR = 3.5, CIRCLE = [0.4, 0.9], WAKE = [0.25, 1.35];
// How long the body takes to come back to its feet from a blow, a trick or a roar (the crossfade, against the usual fifth of a second).
const QUICK_FADE = 0.12, FADE = 5;
const HUMAN_SPHERES = [['Hips', 0.13], ['Spine2', 0.14], ['Head', 0.09], ['LeftUpLeg', 0.08], ['RightUpLeg', 0.08], ['LeftLeg', 0.07], ['RightLeg', 0.07],
  ['LeftArm', 0.07], ['RightArm', 0.07], ['LeftForeArm', 0.06], ['RightForeArm', 0.06]];

// ---- models ------------------------------------------------------------------------------------------------------

const rigs = new Map();   // id -> Promise of a rig, the clips made ready for the game; kept, newest last
const loading = new Map();
let RIGS_KEPT = 14, loadRig = task => task();
// (A phone's fewer: the boot message's, from its tier, src/gfx/gpu.js tripoRigs; lighter still after the browser's closed the game.)
export function keepRigs(n, lean = false) {
  if (n > 0) RIGS_KEPT = n | 0;
  loadRig = lean ? lanes(1) : task => task();
}

export function prepareRig(id, meta, buffer) {
  const glb = parseGLB(buffer);
  const acc = glb.json.accessors[glb.json.meshes[0].primitives[0].attributes.POSITION];
  const top = meta.rigTop || (acc.max[1] - acc.min[1]);
  const scale = meta.height / top;
  const rig = new ArmsRig(buffer, scale);
  rig.lift = -acc.min[1] * scale;
  rig.meta = meta;
  underParents(glb, rig, scale);
  // Where it is at rest, joint by joint, for the spheres a blade tests against.
  const wq = new Float32Array(rig.count * 4), wt = new Float32Array(rig.count * 3);
  for (let j = 0; j < rig.count; j++) {
    const p = rig.parent[j];
    if (p < 0) { wq.set(rig.restR.subarray(j * 4, j * 4 + 4), j * 4); wt.set(rig.restT.subarray(j * 3, j * 3 + 3), j * 3); continue; }
    quatRotate(wt, j * 3, wq, p * 4, rig.restT, j * 3);
    wt[j * 3] += wt[p * 3]; wt[j * 3 + 1] += wt[p * 3 + 1]; wt[j * 3 + 2] += wt[p * 3 + 2];
    quatMul(wq, j * 4, wq, p * 4, rig.restR, j * 4);
  }
  const H = meta.height;
  const byEnd = (end) => rig.names.findIndex((n) => n === 'mixamorig:' + end || n.endsWith(':' + end));
  let spheres = HUMAN_SPHERES.map(([n, r]) => ({ j: byEnd(n), r: r * H })).filter((s) => s.j >= 0);
  if (spheres.length < 6) {
    // Not a body like ours: spheres spread over the whole skeleton, the farthest from each other first.
    const chosen = [0];
    const want = meta.kind === 'dragon' ? 16 : meta.kind === 'worm' ? 12 : 10;
    while (chosen.length < Math.min(want, rig.count)) {
      let best = -1, bd = -1;
      for (let j = 0; j < rig.count; j++) {
        let d = 1e9;
        for (const c of chosen) d = Math.min(d, Math.hypot(wt[j * 3] - wt[c * 3], wt[j * 3 + 1] - wt[c * 3 + 1], wt[j * 3 + 2] - wt[c * 3 + 2]));
        if (d > bd) { bd = d; best = j; }
      }
      chosen.push(best);
    }
    spheres = chosen.map((j) => ({ j, r: H * (meta.kind === 'dragon' ? 0.1 : 0.13) }));
  }
  rig.spheres = spheres;
  // The joint the clips carry the body forward by: the highest one that moves. Its travel comes off, and the body walks it instead.
  const depth = (j) => { let d = 0; for (let p = rig.parent[j]; p >= 0; p = rig.parent[p]) d++; return d; };
  const loco = rig.clips.walk || rig.clips.run || rig.clips.idle;
  let root = -1;
  for (let j = 0; j < rig.count; j++) if (loco?.trs[j] && (root < 0 || depth(j) < depth(root))) root = j;
  const human = Math.sqrt(H / 1.8);
  for (const clip of Object.values(rig.clips)) {
    clip.loop = !!clip.info?.loop || /^(idle|walk|run|fly)/.test(clip.name);
    if (clip.of) continue;      // (another name for a clip: its frames are that one's, and come out of the travel there)
    // (keep: a clip that moves the body somewhere and leaves it there on purpose, as the dragons' knockdown throws it onto
    // its side a few metres over: its travel is the pose, not a walk, and stays.)
    const track = root >= 0 && !clip.info?.keep ? clip.trs[root] : null;
    let travel = 0;
    if (track) {
      const x = track[0], z = track[2];
      const dx = track[track.length - 3] - x, dz = track[track.length - 1] - z;
      travel = Math.hypot(dx, dz);
      for (let f = 0; f < clip.frames; f++) {
        const k = f / (clip.frames - 1);
        track[f * 3] -= dx * k;
        track[f * 3 + 2] -= dz * k;
      }
    }
    const still = /^run/.test(clip.name) ? 4 * human : /^fly/.test(clip.name) ? 6 * human : 1.4 * human;
    // A planted foot travels the stride measured on this skeleton. Scale
    // it with the encounter, including giant variants of the same body.
    clip.speed = clip.info?.stride ? H * clip.info.stride / clip.dur
      : travel / clip.dur > 0.4 ? travel / clip.dur : still;
  }
  for (const clip of Object.values(rig.clips)) if (clip.of) clip.speed = rig.clips[clip.of].speed;
  rig.attacks = Object.keys(rig.clips).filter((n) => /^atk\d$/.test(n) && rig.clips[n].dur <= LONGEST_BLOW);
  if (!rig.attacks.length) rig.attacks = Object.keys(rig.clips).filter((n) => /^atk\d$/.test(n));
  rig.idles = Object.keys(rig.clips).filter((n) => /^idle\d?$/.test(n));
  rig.deaths = Object.keys(rig.clips).filter((n) => /^death\d?$/.test(n));
  const hand = byEnd('RightHand'), handL = byEnd('LeftHand');
  rig.hand = hand >= 0 ? hand : null;
  rig.handL = handL >= 0 ? handL : null;
  const mouth = meta.mouth ? rig.index.get(meta.mouth) : rig.names.findIndex((n) => /Head$/.test(n));
  rig.mouth = mouth >= 0 ? mouth : null;
  // (meta.mouthTip: where the mouth is from that joint, in its own frame, in the model's units: the joint is the head's, back
  // at the skull, and fire from there would come out of the dragon's ears.)
  rig.mouthTip = rig.mouth !== null && meta.mouthTip ? Float32Array.from(meta.mouthTip, (v) => v * scale) : null;
  // The dragons' look (ArmsRig.aimHead): the last three joints of the neck and the head, parent first, that the mouth's
  // turned on toward what it breathes or bites at; more of it in the head. Null where the chain isn't all there.
  const look = ['neck4', 'neck5', 'neck6', 'head'].map((n) => rig.index.get(n) ?? -1);
  rig.lookChain = rig.mouthTip && look.every((j, i) => j >= 0 && (!i || rig.parent[j] === look[i - 1])) ? look : null;
  // The dragons of art/dragons (tools/dragons/clips.py): their flights carry their own height (the root goes up off the
  // ground in the clip, so roster.json gives them no hover), they take off and land, and they were made for a beast twenty
  // metres long. A smaller one moves quicker, as small animals do: by the root of the size, as a pendulum swings.
  rig.flies = !!(rig.clips.takeoff && rig.clips.land);
  rig.liftRoot = rig.flies ? root : -1;
  rig.pace = rig.flies ? clamp(Math.sqrt(20 * top / H), 0.8, 2) : 1;
  // (When each one that comes down out of the air touches the ground: clip time, seconds.)
  if (rig.flies) {
    for (const clip of Object.values(rig.clips)) {
      const tr = clip.trs[root], air = clip.info?.air;
      if (clip.of || !tr || !air || !(air[0] > air[1])) continue;
      const y0 = tr[1], y1 = tr[tr.length - 2];
      let f = 0;
      while (f < clip.frames - 1 && tr[f * 3 + 1] - y1 > 0.04 * (y0 - y1)) f++;
      clip.touch = f / (clip.frames - 1) * clip.dur;
    }
  }
  return rig;
}

// Most of the models (the goblins, most of the kobolds, the dead children, the knights...) hang their skeleton and their mesh
// under a node of their own, a quarter turn about the up axis, and their skin is bound without it: the turn is what stands
// them facing forward. The rig reads only the joints, so the turn went missing and they ran, and swung, side on to where they
// were going. It goes on each top joint here, at rest and in every clip, as a glTF viewer (the bestiary) puts it.
function underParents(glb, rig, scale) {
  const nodes = glb.json.nodes, joints = glb.json.skins[0].joints, up = new Map();
  nodes.forEach((n, i) => { for (const c of n.children || []) up.set(c, i); });
  const q = new Float32Array(4), t = new Float32Array(3);
  for (let j = 0; j < rig.count; j++) {
    if (rig.parent[j] >= 0) continue;
    q.set([0, 0, 0, 1]); t.fill(0);
    for (let p = up.get(joints[j]); p !== undefined; p = up.get(p)) {
      // (Each one further up goes outside what's gathered so far: its turn, then its place.)
      const n = nodes[p], pr = n.rotation || [0, 0, 0, 1], pt = n.translation || [0, 0, 0];
      quatRotate(t, 0, pr, 0, t, 0);
      t[0] += pt[0] * scale; t[1] += pt[1] * scale; t[2] += pt[2] * scale;
      quatMul(q, 0, pr, 0, q, 0);
    }
    if (Math.abs(q[3]) > 0.99999 && Math.hypot(t[0], t[1], t[2]) < 1e-6) continue;
    const onto = (rots, ri, trs, ti) => {
      if (rots) quatMul(rots, ri, q, 0, rots, ri);
      if (trs) { quatRotate(trs, ti, q, 0, trs, ti); trs[ti] += t[0]; trs[ti + 1] += t[1]; trs[ti + 2] += t[2]; }
    };
    onto(rig.restR, j * 4, rig.restT, j * 3);
    for (const clip of Object.values(rig.clips)) {
      const r = clip.rots[j], tr = clip.trs[j];
      for (let f = 0; f < clip.frames; f++) onto(r, f * 4, tr, f * 3);
    }
  }
}

// Pending downloads are separate from the LRU. A pack larger than the
// cache can still share one download per model, even while queued.
export function rigFor(id, meta, base) {
  const cached = rigs.get(id);
  if (cached) { rigs.delete(id); rigs.set(id, cached); return cached; }
  if (loading.has(id)) return loading.get(id);
  const request = loadRig(async () => {
    const res = await fetch(`${base}${TRIPO_BASE}${meta?.src || id}.glb`);
    if (!res.ok) throw new Error(`${id}: ${res.status}`);
    const buffer = await res.arrayBuffer();
    try { return prepareRig(id, meta, buffer); }
    finally { dropFile(buffer); }
  }).then(rig => {
    rigs.set(id, request);
    while (rigs.size > RIGS_KEPT) rigs.delete(rigs.keys().next().value);
    return rig;
  }).finally(() => loading.delete(id));
  loading.set(id, request);
  return request;
}

// ---- an empty slot -----------------------------------------------------------------------------------------------

export class TripoEmpty {
  constructor(id) {
    Object.assign(this, { id, kind: 0, dead: true, dormant: true, looted: true, hostile: false, hp: 0, maxHp: 1, x: 0, y: -500, z: 0, yaw: 0,
      vx: 0, vz: 0, scale: 1, gashes: [], bleeds: [], spheres: [], opts: { radius: 0.5, height: 1, name: '' } });
  }

  update() {}
  reset() {}
  rayPlates() { return false; }
  onHit() {}
  observeSwing() {}
  writeGashes() {}
  write(snap, cOff) { snap[cOff + C.ACTIVE] = 0; snap[cOff + C.CUT] = 0; }
}

// ---- a monster ---------------------------------------------------------------------------------------------------

let gashSeries = 1;
// The look (TripoMonster.look): how it's shared along the chain; the mouth's aim, in radians below level, kept between LOOK_LO
// (a little above level) and LOOK_HI (steeply down); the most the look adds to the clip's own angle; and how quick it eases.
const LOOK_SHARE = [0.15, 0.2, 0.25, 0.4], LOOK_LO = -6 * Math.PI / 180, LOOK_HI = 58 * Math.PI / 180, LOOK_MOST = 42 * Math.PI / 180, LOOK_EASE = 5;
const handM = new Float32Array(16);

export class TripoMonster extends FieldCreature {
  constructor(id, rig, opts) {
    super(id, rig, opts);
    this.meta = rig.meta;
    this.spheres = rig.spheres;
    this.pal = opts.pal;
    this.modelIndex = opts.modelIndex;
    // (A new body in an old slot: its wounds start from a number the render thread hasn't seen.)
    this.gashVersion = (gashSeries += 1000);
    this.home = [opts.spawn[0], opts.spawn[1]];
    this.hover = 0;
    this.pace = rig.pace || 1;
    this.aloft = false;          // (up on its wings: the dragons that take off and land, rig.flies)
    this.bridge = null; this.bridgeT = 0;
    this.buried = this.meta.kind === 'worm';
    this.idleClip = pick(rig.idles) || 'idle';
    this.idleT = rnd(1, 4);
    this.idleSwap = rnd(3, 7);
    this.circleT = 0; this.circleDir = 1;
    this.fadeRate = FADE;
    this.breathCd = rnd(1, 3);
    this.castCd = rnd(1, 2.5);
    this.trickCd = opts.tricks?.[0]?.opening ? rnd(1.1, 2.1) : rnd(2.5, 7);
    this.act = null;
    this.burn = 0;
    this.blobs = [];
    // (Its own look, ArmsRig.aimHead: the weight eases in and out with the clip's info.aim, [from, to] in clip seconds.)
    if (rig.lookChain) this.rig.aim = { joints: rig.lookChain, share: LOOK_SHARE, tip: rig.mouthTip, to: [0, 0, 0], w: 0,
      lo: LOOK_LO, hi: LOOK_HI, most: LOOK_MOST, applied: 0 };
    this.rig.elder = elderMotion(this);
    this.setClip(this.idleClip);
    // (Each its own way through its idle, so a pack stood together doesn't breathe as one.)
    this.t = Math.random() * (rig.clips[this.idleClip]?.dur || 1);
    this.chunks = null;
  }

  // Whether it may swing now, or must wait its turn: TOKENS already at it within TOKEN_NEAR, and it circles a moment instead.
  mayStrike(sim, p) {
    if (this.boss || this.lair?.isBoss) return true;
    let n = 0;
    for (const k of sim.knights) {
      if (k === this || k.dead || k.state !== STATE.ATTACK || !(k instanceof TripoMonster) || k.boss || k.lair?.isBoss) continue;
      if (Math.hypot(k.x - p.x, k.z - p.z) < TOKEN_NEAR && ++n >= TOKENS) {
        this.circleT = rnd(CIRCLE[0], CIRCLE[1]);
        this.circleDir = Math.random() < 0.5 ? -1 : 1;
        return false;
      }
    }
    return true;
  }

  // Seen: the player's looking this way, and could see it.
  watched(sim, p) {
    if (p !== sim.player) return false;
    const dx = this.x - p.x, dz = this.z - p.z, d = Math.hypot(dx, dz) || 1;
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    return (dx * fx + dz * fz) / d > 0.62 && sim.world.sees(p.x, p.y + 1.6, p.z, this.x, this.y + this.meta.height * 0.6, this.z);
  }

  update(dt, sim) {
    // (Frozen stiff still dies: a spell's freeze runs the update at no time at all.)
    if (dt <= 0) { if (this.hp <= 0 && !this.dead && !(this.lastStand && this.lastStand(this, sim))) this.die(sim); return; }
    const p = foeOf(this, sim), o = this.opts, rig = this.rig, ai = o.ai;
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.breathCd -= dt; this.castCd -= dt; this.trickCd -= dt;
    this.flinch = Math.max(0, this.flinch - dt);
    this.flinchCd = (this.flinchCd || 0) - dt;
    this.fade = Math.min(1, this.fade + dt * this.fadeRate);
    this.circleT -= dt;
    this.heart += dt;
    if (this.bleeds.length && !this.dead) this.hp -= dt * this.bleeds.reduce((sum, b) => sum + b.rate, 0) * 3;
    // (lastStand: a fight's own say in whether this is the end of it: the Ossuary Golem falls apart instead. src/sim/delve-fights.js)
    if (this.hp <= 0 && !this.dead && !(this.lastStand && this.lastStand(this, sim))) this.die(sim);
    // A boss's own fight (src/sim/dungeon.js): it may take the body over for a while (a flight, a spin, a run to its master).
    if (this.script && !this.dead && this.script(this, dt, sim, p)) {
      // A dash or spin triggered by a trick already owns its recovery.
      // Let the spent action finish while the script drives the pose.
      if (this.state === STATE.TRICK && this.act?.done) this.act.t += dt;
      this.settle(dt, sim, false);
      return;
    }
    const distance = Math.hypot(p.x - this.x, p.z - this.z);
    const yaw = Math.atan2(p.x - this.x, p.z - this.z);
    const story = sim.opening && sim.opening.stage < OPENING.ARRIVED;
    const canHunt = !story && !p.dead && sim.gameState === 0 && !inTown(p.x, p.z, -4);
    const sight = o.sight;
    if (canHunt && !this.aggro && distance < sight && (distance < 6 || sim.world.sees(this.x, this.y + 1.2, this.z, p.x, p.y + 1, p.z))) this.notice(sim);
    const fromHome = Math.hypot(this.x - this.home[0], this.z - this.home[1]);
    if (!canHunt || distance > sight * 2 || fromHome > o.leash) this.aggro = false;
    let speed = 0;
    const clipOf = (n) => rig.clips[n];
    const frac = () => this.t / clipOf(this.clip).dur;
    // The dolls and the night demons: still as stone while you look at them.
    const frozen = ai === 'stalker' && o.model !== 'wb_sleepless' && this.aggro && !this.dead && this.watched(sim, p);
    if (this.dead) {
      this.deadT += dt;
      this.t = Math.min(clipOf(this.clip).dur, this.t + dt);
      this.burn = 0;
    } else if (frozen) {
      // (Caught mid-step: nothing moves, not even the clip.)
    } else if (this.state === STATE.ROAR) {
      this.t += dt * this.pace;
      if (this.t >= this.roarFor) { this.state = STATE.MOVE; this.buried = false; }
    } else if (this.state === STATE.ATTACK) {
      this.t += dt * (this.flinch > 0 ? 0.35 : 1) * this.rate;
      const f = frac(), c = clipOf(this.clip), th = Array.isArray(c.through) ? c.through : null;
      // (When it lands: a clip that says (the dragons': `through`, from just before the claws meet you to just after), or the middle third.)
      const contact = c.info?.contact;
      const w0 = th ? (th[0] - .06) / c.dur : contact ? contact - .01 : .32;
      const w1 = th ? (th[1] + .08) / c.dur : contact ? contact + .09 : .66;
      // Square on to whoever the blow's for, all through the wind-up, and still following a little as it falls: it never
      // swings at the air beside them.
      const turn = f < w0 + 0.02 ? 9 : f < w1 ? 2.5 : 0;
      this.yaw += clamp(wrapAngle(yaw - this.yaw), -dt * turn, dt * turn);
      if (f >= w0 && f <= w1 && !this.used && canHunt) {
        const reach = o.reach + (p.bodyRadius || 0.4);
        if (distance < reach && Math.abs(p.y - this.y - this.hover) < 1.6 + this.meta.height * 0.3
          && Math.abs(wrapAngle(yaw - this.yaw)) < 1.2 && sim.world.sees(this.x, this.y + 1, this.z, p.x, p.y + 1, p.z)) {
          this.used = true;
          if (p.damage(sim, o.damage, this.x, this.z, o.knock)) this.bites++;
        }
      }
      if (f >= 1) { this.state = STATE.MOVE; this.cooldown = rnd(0.6, 1.4) * o.pause; this.setClip(this.idleClip); }
    } else if (this.state === STATE.BREATH) {
      this.t += dt * this.pace;
      // (A boss's breath is aimed before it starts and holds its line, so you can get out of it: src/sim/dungeon.js.)
      if (!this.breathHeld) this.yaw += clamp(wrapAngle(yaw - this.yaw), -dt * 1.2, dt * 1.2);
      const f = frac(), w = clipOf(this.clip).info?.breathWin || this.meta.breathWin || [0.25, 0.8];
      if (f > w[0] && f < w[1]) this.breathe(dt, sim, p);
      if (f >= 1) { this.state = STATE.MOVE; this.breathCd = rnd(5, 9); this.cooldown = 0.6; this.setClip(this.rested()); }
    } else if (this.state === STATE.TRICK) {
      // One of its tricks, or a boss's move (perform): turned to whoever it's for, the move let go part way through.
      const a = this.act, clip = clipOf(this.clip);
      a.t += dt;
      if (!a.done && a.face && !a.face.dead) this.yaw += clamp(wrapAngle(Math.atan2(a.face.x - this.x, a.face.z - this.z) - this.yaw), -dt * 7, dt * 7);
      this.t = a.timed ? elderTime(a, clip) : clip.loop ? this.t + dt : Math.min(clip.dur, this.t + dt * a.rate);
      if (!a.done && a.t >= a.at) { a.done = true; a.fn?.(this, sim); }
      if (a.t >= a.secs && this.state === STATE.TRICK) { this.state = STATE.MOVE; this.act = null; this.cooldown = Math.max(this.cooldown, 0.35); this.setClip(this.rested()); }
    } else if (this.state === STATE.CAST) {
      this.t += dt;
      this.yaw += clamp(wrapAngle(yaw - this.yaw), -dt * 6, dt * 6);
      if (!this.used && frac() >= 0.45) { this.used = true; this.loose(sim, p, distance); }
      if (frac() >= Math.min(1, 1.6 / clipOf(this.clip).dur)) { this.state = STATE.MOVE; this.castCd = rnd(2.2, 3.4); this.setClip(this.idleClip); }
    } else {
      let tx, tz, walk = false, want = null;
      this.fleeing = false;
      if (this.aggro) {
        tx = p.x; tz = p.z;
        const reachNow = o.reach * 0.9 + (p.bodyRadius || 0.4);
        // Up on a ledge or down a drop, out of a claw's reach: breathe at it instead, and don't swing at the air.
        const reachable = Math.abs(p.y - this.y - this.hover) < 1.6 + this.meta.height * 0.3;
        const canBreathe = ai === 'breather' && rig.clips.breath && this.breathCd <= 0 && (distance > o.reach || !reachable) && distance < o.breathRange
          && sim.world.sees(this.x, this.y + this.meta.height * 0.6, this.z, p.x, p.y + 1, p.z);
        const canCast = ai === 'caster' && this.castCd <= 0 && distance > 3.5 && distance < 22 && sim.world.sees(this.x, this.y + 1.5, this.z, p.x, p.y + 1, p.z);
        if (o.tricks && !this.aloft && this.trickCd <= 0 && canHunt && tryTrick(this, sim, p)) { /* (it's acting one out: perform) */ }
        else if (canBreathe) {
          this.state = STATE.BREATH;
          this.setClip(this.aloft ? (rig.clips.hover_breath ? 'hover_breath' : 'breath') : rig.clips.breath2 && Math.random() < 0.4 ? 'breath2' : 'breath');
        }
        else if (canCast) { this.state = STATE.CAST; this.used = false; this.setClip(rig.clips.cast ? 'cast' : pick(rig.attacks)); sim.event(EV.CHANT, this.x, this.y + 1.5, this.z); }
        else if (distance < reachNow && reachable && !this.aloft && this.cooldown <= 0 && rig.attacks.length && Math.abs(wrapAngle(yaw - this.yaw)) < 0.9
          && this.circleT <= 0 && this.mayStrike(sim, p)) {
          this.state = STATE.ATTACK; this.used = false;
          this.setClip(pick(rig.attacks));
          // (The dragons' blows take as long as a beast their size takes: rig.pace. The rest are squeezed toward a second and a half.)
          this.rate = rig.flies ? clamp(this.pace, 0.85, 1.9) : clamp(clipOf(this.clip).dur / 1.6, 1, 1.8);
          sim.event(EV.GRUNT, this.x, this.y + 1.1, this.z, 2);
        } else if (ai === 'caster' && distance < 8) {
          // Back off to a spell's distance.
          tx = this.x - (p.x - this.x); tz = this.z - (p.z - this.z); this.fleeing = true;
        } else if (distance < reachNow * 0.8) { tx = this.x; tz = this.z; }
        // (Waiting its turn: round you, at the edge of its reach, facing you as it goes.)
        const circling = this.circleT > 0 && this.state === STATE.MOVE && !this.fleeing;
        if (circling) {
          const a = Math.atan2(this.x - p.x, this.z - p.z) + this.circleDir * 0.8, r = Math.max(reachNow * 1.15, Math.min(distance, reachNow * 1.6));
          tx = p.x + Math.sin(a) * r; tz = p.z + Math.cos(a) * r;
        }
        if (this.state === STATE.MOVE) {
          // (o.ground: never of its own accord. An Elder God flies when its fight says: src/sim/elder-fights.js.)
          let flying = !o.ground && (ai === 'flyer' || this.meta.kind === 'dragon') && rig.clips.fly && distance > (this.meta.kind === 'dragon' ? 22 : o.reach * 2.5);
          // The dragons that take off and land: up past 22 m off, and down again only inside 13, so it isn't up and down all
          // the time; never in the middle of a flinch.
          if (rig.flies && !o.ground) {
            if (this.aloft) flying = distance > 13;
            if (flying !== this.aloft && this.flinch <= 0) this.upOrDown(flying, p);
          }
          if (this.state === STATE.MOVE) {
            want = flying ? 'fly' : circling && rig.clips.walk ? 'walk' : rig.clips.run ? 'run' : 'walk';
            speed = this.flinch > 0 ? 0 : o.speed * (flying ? 1.25 : circling ? 0.55 : 1);
            if (Math.hypot(tx - this.x, tz - this.z) < 0.3) { speed = 0; want = flying ? this.rested() : this.idleClip; }
          }
        }
      } else {
        // Wander about home: stand a while, then walk to the next corner of a small square round it.
        const angle = this.waypoint * Math.PI / 2 + this.id;
        tx = this.home[0] + Math.sin(angle) * o.roam;
        tz = this.home[1] + Math.cos(angle) * o.roam;
        if (fromHome > o.roam * 2.5) { tx = this.home[0]; tz = this.home[1]; walk = true; }
        if (this.idleT > 0) { this.idleT -= dt; want = this.idleClip; }
        else {
          walk = true;
          if (Math.hypot(tx - this.x, tz - this.z) < 0.8) { this.waypoint = (this.waypoint + 1) % 4; this.idleT = rnd(2, 6); this.idleClip = pick(rig.idles) || 'idle'; }
        }
        // (march: a warband or a raid on its way somewhere, src/sim/wilds.js: at a trot, not a stroll.)
        if (walk) { want = o.march && rig.clips.run ? 'run' : rig.clips.walk ? 'walk' : 'run'; speed = o.speed * (o.march || 0.3); }
        if (this.buried) { want = null; speed = 0; }
        // (Up on its wings with nobody to hunt: down first, then about its business.)
        if (this.aloft && this.upOrDown(false, null)) { want = null; speed = 0; }
      }
      if (want) {
        if (speed > 0) {
          sim.world.updateField(tx, tz, sim.time, `t${this.id}`);
          const flow = this.flow;
          sim.world.flow(flow, this.x, this.z, tx, tz, `t${this.id}`);
          // Walking, it looks where it's going; but come up on its mark (within a few strides, and in plain sight), it looks at
          // them, however the way round the others bends its path.
          const closing = this.aggro && distance < o.reach * 2.2 + 1 && !this.fleeing;
          if (closing) this.yaw += clamp(wrapAngle(yaw - this.yaw), -dt * 6, dt * 6);
          else if (Math.hypot(flow[0], flow[1]) > 0.1) {
            const way = wrapAngle(Math.atan2(flow[0], flow[1]) - this.yaw);
            this.yaw += clamp(way, -dt * 6, dt * 6);
            // (Turned away from where it's going, it comes round before it runs: no sliding off sideways, or backwards.)
            speed *= clamp(0.5 + Math.cos(way) * 0.75, 0, 1);
          }
          this.vx = flow[0] * speed; this.vz = flow[1] * speed;
        } else {
          this.vx = this.vz = 0;
          if (this.aggro) this.yaw += clamp(wrapAngle(yaw - this.yaw), -dt * 6, dt * 6);
        }
        // (Stood a while, it shifts from one idle to another, now and then.)
        if (speed === 0 && want === this.idleClip && rig.idles?.length > 1 && (this.idleSwap -= dt) <= 0) {
          this.idleSwap = rnd(3, 7);
          const i = rig.idles.indexOf(this.idleClip);
          this.idleClip = rig.idles[(i + 1 + Math.floor(Math.random() * (rig.idles.length - 1))) % rig.idles.length];
        }
        // Flinch during the existing stagger, without interrupting a
        // scripted attack or extending the time before the next move.
        const recoil = this.flinch > 0 && !speed && rig.extras?.motionVersion && rig.clips.hit;
        this.setClip(recoil ? 'hit' : want);
        const clip = clipOf(this.clip);
        if (recoil) this.fadeRate = 18;
        // (Its feet keep up with the ground going by. A dragon's wings beat at their own time, however fast it goes.)
        const beat = rig.flies && /^fly/.test(this.clip);
        if (speed > 0 && clip.info?.stride) {
          // Use distance after wall resolution, so a blocked monster
          // doesn't keep running in place.
          const x = this.x, z = this.z;
          this.settle(dt, sim, false);
          this.t += Math.min(Math.hypot(this.x - x, this.z - z) / clip.speed, 2.4 * dt);
          return;
        }
        this.t += dt * (speed > 0 && !beat ? clamp(speed / clip.speed, 0.4, rig.flies ? 3.5 : 1.8) : this.pace);
      }
    }
    this.settle(dt, sim, this.dead || this.state !== STATE.MOVE || frozen);
  }

  // Where the move took it: out of the walls, on the ground (or up off it on its wings), and the rig there.
  settle(dt, sim, still) {
    const o = this.opts;
    if (still) this.vx = this.vz = 0;
    if (!this.dead) {
      const pos = this.position;
      pos[0] = this.x + this.vx * dt; pos[1] = this.y; pos[2] = this.z + this.vz * dt;
      // (An Elder God on the wing goes where its fight flies it, over the void between the islands: src/sim/elder-fights.js.)
      if (!this.free) sim.world.resolve(pos, o.radius, this.y + 0.2);
      this.x = pos[0]; this.z = pos[2];
    }
    this.speed = Math.hypot(this.vx, this.vz);
    this.y = sim.world.groundFor(this.x, this.z, this.y);
    // Wings: up off the ground as the move says (roster.json hover, as a share of the height).
    const lift = this.dead ? 0 : (this.meta.hover?.[this.clip] || 0) * this.meta.height + (this.liftExtra || 0);
    this.hover += (lift - this.hover) * Math.min(1, dt * 2.5);
    this.stepBlobs(dt, sim);
    quatYaw(this.rig.rootQ, 0, this.yaw);
    this.rig.elder?.step(dt);
    if (this.rig.aim) this.look(dt, sim);
    this.bridgeT += dt;
    this.rig.rootT[0] = this.x; this.rig.rootT[1] = this.y + this.rig.lift + this.hover + this.lifted(); this.rig.rootT[2] = this.z;
  }

  // A clip that starts higher or lower than the body is (a flight's own height, against standing on the ground): it doesn't
  // jump there in the crossfade's fifth of a second, it's carried at the height it was and eased to the new one. bridge is
  // [what was being carried, the new gap]; the carry and the crossfade trade places as the fade goes.
  setClip(name) {
    if (this.clip === name) return;
    const rig = this.rig, r = rig.liftRoot;
    if (r >= 0 && this.clip && rig.clips[name]) {
      const now = this.lifted(), tr = rig.clips[name].trs[r], to = tr ? tr[1] : rig.restT[r * 3 + 1];
      const gap = rig.tr[r * 3 + 1] + now - to;
      this.bridge = [now, Math.abs(gap) > 0.05 * this.meta.height ? gap : 0];
      this.bridgeT = 0;
    }
    // (Back from a blow, a trick or a roar to its feet, quicker than the usual fade: QUICK_FADE.)
    const back = this.acted && this.acted === this.clip && this.state === STATE.MOVE;
    const previous = rig.clips[this.clip];
    const phase = previous?.info?.stride && rig.clips[name]?.info?.stride ? (this.t / previous.dur) % 1 : 0;
    super.setClip(name);
    if (phase) this.t = phase * rig.clips[name].dur;
    this.fadeRate = back ? 1 / QUICK_FADE : FADE;
    this.acted = this.state === STATE.ATTACK || this.state === STATE.TRICK || this.state === STATE.ROAR ? name : null;
  }

  // The mouth on what it's after, while the clip says (info.aim): a breath at your feet near by and out level far off, a bite
  // at you and not the air over you. Eased, so it doesn't snap on as the window opens; none at all dead, or not after anything.
  look(dt, sim) {
    const a = this.rig.aim, c = this.rig.clips[this.clip], win = c?.info?.aim;
    const p = this.dead ? null : foeOf(this, sim);
    const on = !!(p && win && this.t >= win[0] && this.t <= win[1]);
    a.w += ((on ? 1 : 0) - a.w) * Math.min(1, dt * LOOK_EASE);
    if (p) { a.to[0] = p.x; a.to[1] = p.y + 0.9; a.to[2] = p.z; }
  }

  lifted() {
    const b = this.bridge;
    if (!b) return 0;
    const f = Math.min(1, this.fade), u = Math.min(1, this.bridgeT / 0.9);
    return (b[0] * (1 - f) + b[1] * f) * (1 - u * u * (3 - 2 * u));
  }

  // What it goes back to between moves: standing, or (up on its wings) hanging in the air.
  rested() { return this.aloft && this.rig.clips.fly_hover ? 'fly_hover' : this.aloft && this.rig.clips.fly ? 'fly' : this.idleClip; }

  // Up into the air (takeoff) or down out of it (land): the whole clip, stood where it is, at its own pace. False if it can't now.
  upOrDown(up, face) {
    const clip = up ? 'takeoff' : 'land', c = this.rig.clips[clip];
    if (!c || this.aloft === up) return false;
    const secs = c.dur / this.pace;
    return this.perform({ clip, face, secs, at: secs * 0.97, fn: (m) => { m.aloft = up; } });
  }

  // A move acted out with the whole body: stood still, turned to `face`, playing `clip` (a roar, or a blow, if it hasn't
  // that), with fn called `at` seconds in and the body its own again after `secs`. False if it's busy with something else.
  perform(a) {
    if (this.dead || this.script || this.state !== STATE.MOVE || this.buried) return false;
    const rig = this.rig, clip = a.clip && rig.clips[a.clip] ? a.clip : rig.clips.roar ? 'roar' : pick(rig.attacks) || this.idleClip;
    this.state = STATE.TRICK;
    this.vx = this.vz = 0;
    this.setClip(clip);
    this.t = a.from || 0;
    const elder = !!this.rig.elder && !a.from && !a.rate && (a.contact > 0 || a.cycles > 0 || clip === 'roar');
    const secs = elder && clip === 'roar' ? Math.max(2.1, a.secs ?? 0) : a.secs ?? 1.4;
    // (rate, from: a move that goes on with a clip already playing, at its own pace: a landing a flight began.)
    const motion = rig.clips[clip], contact = a.at ?? .45;
    // Use the two phases of the existing contact clock so a hammer lands
    // on the warning, even when the same clip serves several move lengths.
    const synced = !a.from && !a.rate && motion.info?.contact && contact > 0 && contact < secs;
    const timing = synced ? { strike: motion.dur * motion.info.contact, contact } : {};
    this.act = { face: null, at: 0.45, fn: null, ...a, ...timing, secs, timed: !!(elder || synced), t: 0, done: false, rate: a.rate || clamp(rig.clips[clip].dur / secs, 0.7, 2.2) };
    return true;
  }

  // Down from a flight a boss's fight flew (src/sim/dungeon.js, delve-fights.js): the rest of its landing played out, where it
  // came down, as a move. False if it hasn't one, or isn't landing.
  landed() {
    const c = this.rig.clips.land;
    if (!this.rig.flies || !c || this.clip !== 'land') return false;
    const from = Math.min(this.t, c.dur);
    return this.perform({ clip: 'land', secs: Math.max(0.05, (c.dur - from) / this.pace), rate: this.pace, from, at: 1e9 });
  }

  notice(sim) {
    // (Woken together, they don't all swing together: each waits a moment of its own first. WAKE.)
    const wake = (k) => { if (!k.boss && !k.lair?.isBoss) k.cooldown = Math.max(k.cooldown, rnd(WAKE[0], WAKE[1])); };
    if (!this.aggro) wake(this);
    this.aggro = true;
    for (const k of sim.knights) if (k instanceof TripoMonster && k !== this && k.lair === this.lair && !k.dead) { if (!k.aggro) wake(k); k.aggro = true; }
    sim.event(EV.BEAST_NOTICE, this.x, this.y + this.meta.height * 0.8, this.z);
    // The big ones roar first; the worm comes up out of the ground.
    const big = this.meta.kind === 'dragon' || this.meta.kind === 'worm';
    if (this.state === STATE.MOVE && (big || (this.boss && this.rig.clips.roar))) {
      const clip = this.buried && this.rig.clips.emerge ? 'emerge' : this.rig.clips.roar ? 'roar' : null;
      if (clip) {
        this.state = STATE.ROAR; this.setClip(clip);
        this.roarFor = Math.min(this.rig.clips[clip].dur, clip === 'emerge' ? 4 : 2.6);
        sim.event(EV.ROAR, this.x, this.y + this.meta.height * 0.7, this.z, big ? 1.6 : 1);
      } else this.buried = false;
    }
  }

  // Where the mouth is, and which way the breath leaves it (along the body, tipped down at what it's after).
  mouthAt(out, p) {
    const { wt } = this.rig, m = this.rig.mouth;
    if (m === null) { out[0] = this.x; out[1] = this.y + this.meta.height * 0.8; out[2] = this.z; }
    else if (this.rig.mouthTip) { quatRotate(out, 0, this.rig.wq, m * 4, this.rig.mouthTip, 0); out[0] += wt[m * 3]; out[1] += wt[m * 3 + 1]; out[2] += wt[m * 3 + 2]; }
    else { out[0] = wt[m * 3]; out[1] = wt[m * 3 + 1]; out[2] = wt[m * 3 + 2]; }
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const d = Math.max(1, Math.hypot(p.x - out[0], p.z - out[2]));
    const dy = clamp((p.y + 0.9 - out[1]) / d, -0.8, 0.3);
    const L = Math.hypot(1, dy);
    out[3] = fx / L; out[4] = dy / L; out[5] = fz / L;
    return out;
  }

  breathe(dt, sim, p) {
    const m = this.mouthAt(this.mouthBuf || (this.mouthBuf = new Float32Array(6)), p), o = this.opts;
    // Fire goes out as the Hydra's does (EV.FIRE: its sparks and roar, src/main.js). Poison, rot and acid as clouds that drift on.
    this.blobClock = (this.blobClock || 0) - dt;
    if (o.breathElem === ELEM.FIRE) {
      while (this.blobClock <= 0) {
        this.blobClock += 0.05;
        sim.event(EV.FIRE, m[0], m[1], m[2], m[3], m[4], m[5]);
        if (m[4] < -0.06) { const t = (m[1] - this.y) / -m[4]; if (t < o.breathRange) sim.event(EV.FIRE_HIT, m[0] + m[3] * t, this.y + 0.05, m[2] + m[5] * t); }
      }
    }
    while (this.blobClock <= 0) {
      this.blobClock += 0.045;
      const s = o.breathSpeed * rnd(0.85, 1.1), spread = 0.12;
      const dx = m[3] + rnd(-spread, spread), dy = m[4] + rnd(-spread, spread) * 0.6, dz = m[5] + rnd(-spread, spread);
      this.blobs.push({ x: m[0], y: m[1], z: m[2], vx: dx * s, vy: dy * s, vz: dz * s, age: 0, life: o.breathRange / o.breathSpeed, seed: Math.random() });
    }
    // What's in the cone takes it, a share a tick, in bites so the hurt isn't a flicker.
    const dx = p.x - m[0], dz = p.z - m[2], d = Math.hypot(dx, dz);
    if (d < o.breathRange && d > 0.1 && (dx * m[3] + dz * m[5]) / (d * Math.hypot(m[3], m[5])) > 0.88
      && Math.abs(p.y + 1 - (m[1] + m[4] * d)) < 2 + d * 0.15 && sim.world.sees(m[0], m[1], m[2], p.x, p.y + 1, p.z)) {
      this.burn += o.breathDps * dt;
      if (this.burn > o.breathDps * 0.25) {
        p.damage(sim, this.burn, this.x, this.z, 0.6, true);
        this.burn = 0;
        if (o.breathElem === ELEM.FIRE) sim.event(EV.BURN, p.x, p.y + 1, p.z);
      }
    }
  }

  stepBlobs(dt, sim) {
    if (!this.blobs.length) return;
    const c = sim.casting, e = this.opts.breathElem;
    this.blobs = this.blobs.filter((b) => {
      b.age += dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      b.vy += 1.2 * dt;     // the heat lifts it
      const g = sim.world.height(b.x, b.z);
      if (b.y < g + 0.15) { b.y = g + 0.15; b.vy = Math.abs(b.vy) * 0.2; b.vx *= 0.8; b.vz *= 0.8; }
      if (b.age > b.life || sim.world.inside(b.x, b.z, 0.05)) return false;
      const k = b.age / b.life, size = (0.25 + k * 1.4) * this.opts.breathSize;
      c.fx(e === ELEM.FIRE ? FX.FLAME : FX.PUFF, e, b.x, b.y, b.z, size, b.vx, b.vy, b.vz, size * 1.4, (1 - k) * 0.95, k < 0.1 ? 10 : 0, 6, 0, b.seed);
      return true;
    });
  }

  // A necromancer's bolt, from the right hand.
  loose(sim, p, d) {
    const { wt } = this.rig, h = this.rig.hand;
    const at = h === null ? [this.x, this.y + 1.5, this.z] : [wt[h * 3], wt[h * 3 + 1], wt[h * 3 + 2]];
    sim.foeTarget = p === sim.player ? null : p;
    sim.foeBite = this.opts.bite || 1;
    try { FOE.bolt.fire(this, sim, p, d, null, at); } finally { sim.foeTarget = null; sim.foeBite = 1; }
  }

  onHit(sim, kind, fx, fz, poise = 20) {
    // (A flinch only for a blow with weight, and not again straight away: a beam's ticks can't hold it still.)
    if (poise >= 10 && !(this.flinchCd > 0)) { this.flinch = 0.18; this.flinchCd = 0.7; }
    if (!this.aggro && sim) this.notice(sim);
    this.aggro = true;
    this.buried = false;
  }

  rayPlates(...a) { return this.buried ? false : super.rayPlates(...a); }

  // Struck by another monster (one of another side: src/sim/wilds.js rivals, src/sim/foes.js). What the player's own
  // blows do goes through the spells and the blade as ever; this is only tooth on hide.
  damage(sim, amount) {
    if (this.dead || this.buried) return false;
    this.hp -= amount * (this.opts.rivalTake ?? 1);
    this.rivalHitT = sim.time;
    if (!(this.flinchCd > 0)) { this.flinch = 0.14; this.flinchCd = 0.9; }
    this.aggro = true;
    return true;
  }

  die() {
    this.dead = true; this.hp = 0; this.state = STATE.DEAD; this.deadT = 0;
    this.vx = this.vz = 0; this.blobs.length = 0;
    this.script = null; this.act = null; this.rig.poseModifier = null;
    if (this.lair) this.lair.killed++;
    this.setClip(pick(this.rig.deaths) || 'death');
  }

  write(snap, cOff, sim) {
    if (this.buried) { snap[cOff + C.ACTIVE] = 0; snap[cOff + C.CUT] = 0; return; }
    super.write(snap, cOff, sim);
    snap[cOff + C.MODEL] = this.modelIndex + 1;
    snap[cOff + C.PAL] = this.pal;
    snap[cOff + C.CUT] = 0;
    // What's in its hands: which (ARMS in src/core/tripo-monsters.js), and each hand's frame. The render thread bakes the grip
    // into the weapon's own mesh (src/gfx/tripo-slots.js), so a hand's frame is all it needs from here.
    snap[cOff + C_HERO + ARMS.URGENT] = !this.dead && (this.aggro || this.boss || this.lair?.isBoss || this.script) ? 1 : 0;
    snap[cOff + C_HERO + ARMS.RIGHT] = this.opts.armR;
    snap[cOff + C_HERO + ARMS.LEFT] = this.opts.armL;
    const { wq, wt } = this.rig;
    const hold = (j, o) => { if (j === null) snap.fill(0, o, o + 16); else mat4FromQT(handM, wq, j * 4, wt, j * 3), snap.set(handM, o); };
    hold(this.opts.armR ? this.rig.hand : null, cOff + C_PROPS);
    hold(this.opts.armL ? this.rig.handL : null, cOff + C_PROPS + 16);
    if (this.carried) for (const o of [cOff + C_PROPS, cOff + C_PROPS + 16]) if (snap[o + 15] !== 0) carryMat4(snap, o, snap, o, this.carried);
  }

  writeGashes(snap, cOff, sim) { if (!this.buried) super.writeGashes(snap, cOff, sim); }
}

// ---- the lairs ---------------------------------------------------------------------------------------------------

export class TripoWorld {
  constructor(sim, base, roster, palettes, first, count) {
    this.sim = sim; this.base = base; this.roster = roster;
    this.ids = Object.keys(roster);
    this.arms = armIds(roster);
    this.palNames = Object.keys(palettes);
    this.first = first; this.count = count;
    this.lairs = LAIRS.map((l) => ({ ...lairFor(l, roster), wake: l.wake || 110, state: 'asleep', at: -1e9, left: null }));
    this.lairs.push(...dungeonLairs(roster));
    this.nextLook = 0;
    this.loading = new Set();
  }

  slots() { return this.sim.knights.slice(this.first, this.first + this.count); }

  // A new game: every slot empty, every lair waiting.
  reset() {
    for (let i = this.first; i < this.first + this.count; i++) this.sim.knights[i] = new TripoEmpty(i);
    this.lairs = this.lairs.filter((l) => l.key !== 'test' && !l.temp);
    this.nextLook = 0; this.claimed?.clear(); this.loading.clear();
    for (const l of this.lairs) { l.state = 'asleep'; l.at = -1e9; }
  }

  // For tests and reviews: one of them (by its place in roster.json) stood at x, z, as a lair of its own.
  standHere(index, x, z) {
    const id = this.ids[index];
    if (!id) return;
    const p = this.sim.player;
    const lair = { key: 'test', x, z, r: 1, boss: [id], n: 0, pal: [this.testPal || 'Base'], wake: 1e9, state: 'asleep', at: -1e9, face: Math.atan2(p.x - x, p.z - z) };
    this.lairs.push(lair);
    this.wake(lair);
  }

  // Stats for one model at one lair.
  optsFor(id, lair, x, z, boss) {
    const meta = this.roster[id], g = GROUPS[meta.group] || GROUPS.Goblins, own = MODEL_STATS[id] || {};
    // (One of the land's new kinds, src/core/wilds.js: its own name, numbers, palette, tricks and spell over its group's.)
    const s = { ...g, ...own, ...(meta.wild ? { name: meta.name, ...meta.stat } : null) };
    if (meta.ai) s.ai = meta.ai;
    const H = meta.height;
    const pal = meta.pal || own.pal || lair.pal[Math.floor(Math.random() * lair.pal.length)];
    const breath = meta.breath;
    // (What its kind is called down a delve that has its own names for them: the drowned, the sporelings. src/core/dungeon.js)
    const called = lair.delve && !lair.bossLair ? delveByKey(lair.delve)?.names?.[meta.group] : null;
    // How much harder than its kind in the woods: what the lair says (a delve's packs, a tear's waves), or by the land it's in.
    const tough = lair.tough || (lair.delve ? null : levelTough(lairLevel(lair)));
    return {
      name: LOCAL_TRICKS[id] ? s.name : called || s.name, model: id, kind: kindOfGroup(meta.group), scale: 1, spawn: [x, z], yaw: Math.random() * Math.PI * 2,
      hp: s.hp * (boss ? 1.25 : 1) * (tough?.hp || 1), speed: s.speed, damage: s.damage * (tough?.damage || 1), reach: s.reach, bite: tough?.damage || 1,
      // Its kind's tricks, where the lair has them on (src/sim/moves.js).
      tricks: LOCAL_TRICKS[id] || (lair.tricks ? meta.tricks || TRICKS[meta.group] || null : null), ai: (LOCAL_TRICKS[id] && s.ai) || lair.ai || (breath && s.ai !== 'caster' ? 'breather' : s.ai),
      radius: clamp(H * (meta.kind === 'dragon' ? 0.22 : meta.kind === 'spider' ? 0.38 : 0.2), 0.35, 1.8), height: H,
      lootKind: s.loot, knock: H > 3 ? 4 : H > 2 ? 2.5 : 1.5, pause: s.ai === 'melee' && H < 1.5 ? 0.7 : 1,
      sight: meta.kind === 'dragon' ? 48 : s.ai === 'stalker' ? 34 : 24, leash: meta.kind === 'dragon' ? 120 : 70, roam: lair.r * 0.6 + 2,
      breathRange: s.breathRange || 7, breathDps: (s.breathDps || 12) * Math.min(tough?.damage || 1, 3), breathElem: BREATH_ELEM[breath] ?? ELEM.FIRE,
      breathSpeed: 9 + H * 1.6, breathSize: 0.5 + H * 0.12,
      boltElem: meta.bolt ?? (/lord/.test(id) ? ELEM.VOID : pick([ELEM.DRAIN, ELEM.BONE, ELEM.POISON])),
      pal: Math.max(0, this.palNames.indexOf(pal)), modelIndex: this.ids.indexOf(id),
      // A weapon from its list for the right hand, a shield for the left (the bestiary's arm(): roster.json arms).
      armR: meta.arms?.right?.length ? this.arms.indexOf(pick(meta.arms.right)) + 1 : 0,
      armL: meta.arms?.left?.length ? this.arms.indexOf(pick(meta.arms.left)) + 1 : 0,
    };
  }

  // Once a second: wake the lairs you've come near, let go of the ones you've left.
  step() {
    const sim = this.sim, p = sim.player;
    if (sim.time < this.nextLook || (sim.opening && sim.opening.stage < OPENING.ARRIVED)) return;
    this.nextLook = sim.time + 1;
    // (A fight's adds, once they're all dead, are done with: src/sim/dungeon.js.)
    if (this.lairs.some((l) => l.temp && l.state === 'cleared')) this.lairs = this.lairs.filter((l) => !(l.temp && l.state === 'cleared'));
    for (const lair of this.lairs) {
      const d = Math.hypot(p.x - lair.x, p.z - lair.z);
      // (The Warrens' packs stay dead till the Warrens say otherwise: src/sim/dungeon.js.)
      if (lair.state === 'cleared' && !lair.dungeon && sim.time - lair.at > (lair.respawn || 600) && d > lair.wake * 2) lair.state = 'asleep';
      if (lair.state === 'awake') {
        const mine = this.slots().filter((k) => k instanceof TripoMonster && k.lair === lair);
        if (lair.spawned && lair.killed >= lair.spawned && !this.loading.has(lair)) { lair.state = 'cleared'; lair.at = sim.time; }
        else if (lair.wake > 0 && d > lair.wake * 2.2 && mine.every((k) => k.dead || !k.aggro)) this.sleep(lair);
        // Woke when every slot was busy, and so has nobody: try again next time round.
        else if (!lair.spawned && !mine.length && !this.loading.has(lair)) lair.state = 'asleep';
      } else if (lair.state === 'asleep' && lair.wake > 0 && d < lair.wake && !p.dead) this.wake(lair);
    }
  }

  sleep(lair) {
    lair.state = 'asleep';
    // (Its bodies still loading come to nothing: wake() checks its own waking's number.)
    lair.gen = (lair.gen || 0) + 1; this.loading.delete(lair);
    this.sim.knights.forEach((k, i) => { if (k instanceof TripoMonster && k.lair === lair) this.sim.knights[i] = new TripoEmpty(i); });
  }

  // A slot for one more: an empty one, or one whose body is long dead or far from you and doing nothing.
  // must: for a dungeon's boss, which has to stand up whole or its dungeon can't be finished: any of the dead will do, and
  // failing that whatever's alive, not in a fight and furthest off (not another boss). The twelve places were all held in
  // Blackvigil by the halls either side of the Hollow Court, alive and not yet roused, and the Brothers never stood up.
  freeSlot(must = false) {
    const sim = this.sim, p = sim.player;
    for (let i = this.first; i < this.first + this.count; i++) if (sim.knights[i] instanceof TripoEmpty && !this.claimed?.has(i)) return i;
    let best = -1, bd = 0;
    for (let i = this.first; i < this.first + this.count; i++) {
      const k = sim.knights[i];
      if (this.claimed?.has(i) || k.aggro) continue;
      // (A dungeon's boss on its feet keeps its place however far off you are: the Hollow Brothers stand up as you pass
      // under their court, and while you were 200 m off in the Sanctum the next packs to wake took their two places.)
      if (!k.dead && k.lair?.isBoss) continue;
      const d = Math.hypot(k.x - p.x, k.z - p.z);
      let spare = k.dead ? (k.deadT > 45 || d > 60 ? 1e6 + d : -1) : d > 150 ? d : -1;
      if (must && spare < 0 && !k.lair?.isBoss) spare = k.dead ? 1e5 + d : d > 12 ? d : -1;
      if (spare > bd) { bd = spare; best = i; }
    }
    return best;
  }

  wake(lair, must = false) {
    const sim = this.sim;
    lair.state = 'awake';
    lair.spawned = 0; lair.killed = 0;
    // (This waking's own number: a body that comes in after the lair's slept, or woken again, is let go, not stood twice.)
    const gen = lair.gen = (lair.gen || 0) + 1;
    const who = [];
    // (all: each of these, once, the first of them its chief: a set piece's own. src/core/setpieces.js.)
    if (lair.all?.length) lair.all.forEach((id, i) => who.push([id, i === 0]));
    else {
      if (lair.boss) who.push([pick(lair.boss), true]);
      for (let i = 0; i < lair.n; i++) who.push([lair.locals?.[i] ?? pick(lair.pick), false]);
    }
    this.claimed = this.claimed || new Set();
    this.loading.add(lair);
    let pending = 0;
    who.forEach(([id, boss], n) => {
      const slot = this.freeSlot(must);
      if (slot < 0) return;
      this.claimed.add(slot);
      pending++;
      // Stood round the lair's middle, somewhere clear.
      let x = lair.x, z = lair.z;
      for (let t = 0; t < 12; t++) {
        const a = n * 2.4 + t * 0.9, r = n === 0 && boss ? 0 : lair.r * (0.4 + 0.6 * Math.random());
        x = lair.x + Math.sin(a) * r; z = lair.z + Math.cos(a) * r;
        if (!sim.world.inside(x, z, 0.9) && !inTown(x, z, 4)) break;
      }
      // (A pack with places of its own: each stood on its own, facing the middle. src/core/dungeon.js packs' spots.)
      const spot = lair.spots?.[n];
      if (spot) [x, z] = spot;
      rigFor(id, this.roster[id], this.base).then((rig) => {
        this.claimed.delete(slot);
        if (lair.state !== 'awake' || lair.gen !== gen) return;
        const old = sim.knights[slot];
        if (!must && old instanceof TripoMonster && (old.aggro || (!old.dead && Math.hypot(old.x - sim.player.x, old.z - sim.player.z) < 150))) return;
        // (One alive put out of its place is one fewer its own lair waits on to be cleared.)
        if (old instanceof TripoMonster && !old.dead && old.lair && old.lair !== lair && old.lair.spawned > 0) old.lair.spawned--;
        const m = new TripoMonster(slot, rig, this.optsFor(id, lair, x, z, boss));
        m.lair = lair; m.boss = boss;
        // (A standing battle's own: they wear each other down slowly, so it's still on when you get there. src/core/wilds.js)
        if (lair.rivalTake) m.opts.rivalTake = lair.rivalTake;
        if (lair.face !== undefined) { m.yaw = lair.face; m.idleT = 1e9; }
        if (spot) { m.yaw = Math.atan2(lair.x - x, lair.z - z); m.idleT = 1e9; }
        lair.spawned++;
        m.y = sim.world.height(x, z);
        sim.knights[slot] = m;
        lair.onSpawn?.(m);
      }).catch((e) => { this.claimed.delete(slot); console.error('tripo', id, e); })
        .finally(() => { if (--pending === 0 && lair.gen === gen) this.loading.delete(lair); });
    });
    if (!pending) this.loading.delete(lair);
  }
}
