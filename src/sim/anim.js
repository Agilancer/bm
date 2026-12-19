// Skeletons, clip sampling and forward kinematics. Everything here runs on the sim thread at 120 Hz with
// no allocation per tick.
import { accessor, parseGLB, readClips, readSkeleton } from '../core/glb.js';
import { clamp, quatFromMat3, quatMul, quatNormalize, quatRotate, quatYaw } from '../core/math.js';

// The UAL clips, decoded from assets/game/clips.bin into float tracks.
export class ClipBank {
  constructor(meta, bin) {
    this.fps = meta.fps;
    this.skeleton = meta.skeleton;
    this.grip = meta.grip;
    this.pelvisRest = meta.pelvisRest;
    this.count = meta.skeleton.length;
    this.clips = {};
    const rot = new Int16Array(bin, 0, meta.pelvisByteOffset >> 1);
    // Each pelvis track is a view. Copy just the tail so the views don't
    // retain the entire packed rotation bank after it has been expanded.
    const pel = new Float32Array(bin, meta.pelvisByteOffset).slice();
    for (const [name, c] of Object.entries(meta.clips)) {
      const tracks = new Array(this.count).fill(null);
      for (const [j, off, still] of c.tracks) {
        const n = still ? 1 : c.frames;
        const q = new Float32Array(n * 4);
        for (let i = 0; i < n * 4; i++) q[i] = rot[off + i] / 32767;
        for (let i = 0; i < n; i++) quatNormalize(q, i * 4);
        tracks[j] = sameHemisphere(q);
      }
      // travel: how far a clip that goes somewhere has carried the body forward, frame by frame (master units).
      // stride: for a gait made for its own pace (tools/anim/gait.py): how far a loop of it goes, the pace it's for and its steps.
      this.clips[name] = { name, frames: c.frames, dur: c.dur, loop: c.loop, tracks, pelvis: pel.subarray(c.pelvis, c.pelvis + c.frames * 3), travel: c.travel ? Float32Array.from(c.travel) : null, stride: c.stride || null };
    }
  }

  // Forward distance a clip has carried the body by time t (0 for clips that stay put).
  travel(clip, t) {
    const tr = clip.travel;
    if (!tr) return 0;
    const f = Math.min(Math.max(t, 0) / clip.dur, 1) * (clip.frames - 1), i = Math.min(f | 0, clip.frames - 2);
    return tr[i] + (tr[i + 1] - tr[i]) * (f - i);
  }

  // Writes joint rotations for this clip at time t (wrapped if looping). Joints with no track are left alone.
  sample(clip, t, rots, pelvis) {
    const last = clip.frames - 1;
    let f = clip.loop ? (((t % clip.dur) + clip.dur) % clip.dur) / clip.dur * last : Math.min(Math.max(t, 0) / clip.dur, 1) * last;
    let i = f | 0;
    if (i >= last) { i = last - 1; f = last; }
    const a = f - i, b = 1 - a;
    const { tracks } = clip;
    for (let j = 0; j < tracks.length; j++) {
      const q = tracks[j];
      if (!q) continue;
      if (q.length === 4) { rots[j * 4] = q[0]; rots[j * 4 + 1] = q[1]; rots[j * 4 + 2] = q[2]; rots[j * 4 + 3] = q[3]; continue; }
      const k = i * 4;
      const x = q[k] * b + q[k + 4] * a, y = q[k + 1] * b + q[k + 5] * a, z = q[k + 2] * b + q[k + 6] * a, w = q[k + 3] * b + q[k + 7] * a;
      const l = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
      rots[j * 4] = x * l; rots[j * 4 + 1] = y * l; rots[j * 4 + 2] = z * l; rots[j * 4 + 3] = w * l;
    }
    if (pelvis) {
      const p = clip.pelvis, k = i * 3;
      pelvis[0] = p[k] * b + p[k + 3] * a; pelvis[1] = p[k + 1] * b + p[k + 4] * a; pelvis[2] = p[k + 2] * b + p[k + 5] * a;
    }
  }
}

// One rigged model: its proportions over the master skeleton.
export class Rig {
  constructor(glb, bank) {
    const skel = readSkeleton(glb);
    this.names = skel.names;
    this.index = new Map(skel.names.map((n, i) => [n, i]));
    this.parent = skel.parent;
    this.count = skel.names.length;
    this.restT = skel.restT;
    this.restR = skel.restR;
    this.ibQ = new Float32Array(this.count * 4);
    this.ibT = new Float32Array(this.count * 3);
    for (let i = 0; i < this.count; i++) {
      const m = skel.ibm.subarray(i * 16, i * 16 + 16);
      this.ibQ.set(quatFromMat3([m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]]), i * 4);
      this.ibT.set([m[12], m[13], m[14]], i * 3);
    }
    const extras = glb.json.scenes[0].extras || {};
    this.pieces = extras.pieces || [];
    this.height = extras.height || 1.8;
    this.pelvisBase = extras.pelvisBase;
    this.pelvisRest = extras.pelvisRest || (bank && bank.pelvisRest);
    this.motionScale = extras.motionScale || 1;
    // (A few of the cloak's vertices under a shield worn on the back, for swinging it clear of them: src/sim/hero.js
    // poseBack, tools/heroes/backpin.py --probes.)
    this.backProbes = extras.backProbes || null;
    this.pelvisIndex = this.index.get('pelvis');
    this.bank = bank;
    const prim = glb.json.meshes.find((m) => m.primitives[0].attributes.WEIGHTS_0)?.primitives[0];
    if (prim) {
      // (Copies: a view would keep the whole file in memory, its pictures too, for as long as the rig's about. The plates' hit
      // trees are built from these: src/sim/knight.js. The normals were kept too, and nothing read them: 6 MB.)
      this.bindPos = accessor(glb, prim.attributes.POSITION).slice();
      this.tris = accessor(glb, prim.indices).slice();
    }
    for (let i = 0; i < this.count; i++) if (this.parent[i] >= i) throw new Error('joints must be parents first');
  }
}

// Live pose for one character.
export class Pose {
  constructor(rig) {
    this.rig = rig;
    this.rot = new Float32Array(rig.count * 4);
    this.rot.set(rig.restR);
    this.pelvis = new Float32Array(3);
    this.wq = new Float32Array(rig.count * 4);
    this.wt = new Float32Array(rig.count * 3);
    this.pq = new Float32Array(rig.count * 4);
    this.pt = new Float32Array(rig.count * 3);
    this.twist = null;
  }
}

const tq = new Float32Array(4), tq2 = new Float32Array(4), tv = new Float32Array(3), rootQ = new Float32Array(4);

// Forward kinematics. Yaw offsets in `twist` (joint -> radians) turn a joint about world up, which is how
// a walking body keeps its chest on its target.
export function solveFK(pose, x, y, z, yaw, twist, pitchTwist) {
  const { rig, rot, wq, wt, pelvis } = pose;
  const { parent, restT, count } = rig;
  quatYaw(rootQ, 0, yaw);
  const pi = rig.pelvisIndex;
  for (let j = 0; j < count; j++) {
    const p = parent[j];
    if (p < 0) {
      quatMul(wq, j * 4, rootQ, 0, rot, j * 4);
      quatRotate(wt, j * 3, rootQ, 0, restT, j * 3);
      wt[j * 3] += x; wt[j * 3 + 1] += y; wt[j * 3 + 2] += z;
      continue;
    }
    let tOff = j * 3, src = restT;
    if (j === pi) {
      const s = rig.motionScale, b = rig.pelvisBase, r = rig.pelvisRest;
      tv[0] = b[0] + (pelvis[0] - r[0]) * s; tv[1] = b[1] + (pelvis[1] - r[1]) * s; tv[2] = b[2] + (pelvis[2] - r[2]) * s;
      src = tv; tOff = 0;
    }
    quatRotate(wt, j * 3, wq, p * 4, src, tOff);
    wt[j * 3] += wt[p * 3]; wt[j * 3 + 1] += wt[p * 3 + 1]; wt[j * 3 + 2] += wt[p * 3 + 2];
    quatMul(wq, j * 4, wq, p * 4, rot, j * 4);
    if (twist && twist[j]) {
      quatYaw(tq, 0, twist[j]);
      tq2[0] = wq[j * 4]; tq2[1] = wq[j * 4 + 1]; tq2[2] = wq[j * 4 + 2]; tq2[3] = wq[j * 4 + 3];
      quatMul(wq, j * 4, tq, 0, tq2, 0);
    }
    if (pitchTwist && pitchTwist[j]) {
      // Nod about the character's own right axis.
      const c = Math.cos(yaw), s = Math.sin(yaw), h = pitchTwist[j] / 2, sh = Math.sin(h);
      tq[0] = c * sh; tq[1] = 0; tq[2] = -s * sh; tq[3] = Math.cos(h);
      tq2[0] = wq[j * 4]; tq2[1] = wq[j * 4 + 1]; tq2[2] = wq[j * 4 + 2]; tq2[3] = wq[j * 4 + 3];
      quatMul(wq, j * 4, tq, 0, tq2, 0);
    }
  }
}

// Skinning palette as dual quaternions, written straight to the shared snapshot.
export function writePalette(pose, out, off) {
  const { rig, wq, wt, pq, pt } = pose;
  const { ibQ, ibT, count } = rig;
  for (let j = 0; j < count; j++) {
    quatMul(pq, j * 4, wq, j * 4, ibQ, j * 4);
    quatRotate(pt, j * 3, wq, j * 4, ibT, j * 3);
    pt[j * 3] += wt[j * 3]; pt[j * 3 + 1] += wt[j * 3 + 1]; pt[j * 3 + 2] += wt[j * 3 + 2];
    const x = pq[j * 4], y = pq[j * 4 + 1], z = pq[j * 4 + 2], w = pq[j * 4 + 3];
    const tx = pt[j * 3], ty = pt[j * 3 + 1], tz = pt[j * 3 + 2];
    const o = off + j * 8;
    out[o] = x; out[o + 1] = y; out[o + 2] = z; out[o + 3] = w;
    out[o + 4] = 0.5 * (tx * w + ty * z - tz * y);
    out[o + 5] = 0.5 * (-tx * z + ty * w + tz * x);
    out[o + 6] = 0.5 * (tx * y - ty * x + tz * w);
    out[o + 7] = -0.5 * (tx * x + ty * y + tz * z);
  }
}

// The first-person arms: their own GLB, skeleton and swing clips, resampled to a 60 Hz grid (or the rate the file says it was
// baked at, scenes[0].extras.fps: the dragons are baked at 30, and twice the frames would be twice the memory for nothing).
const smooth = (x) => { const u = Math.min(1, Math.max(0, x)); return u * u * (3 - 2 * u); };
/** How far the body has gone with a blow, at time t of its clip: against it in the wind-up, with it through the cut, back by the end. */
export function leanAmount(t, wind, through, dur) {
  if (t < wind) return -0.35 * smooth(t / wind);
  if (t < through) return -0.35 + 1.35 * smooth((t - wind) / (through - wind));
  return 1 - smooth((t - through) / (dur - through));
}

function sameHemisphere(values) {
  const out = Float32Array.from(values);
  for (let i = 4; i < out.length; i += 4) {
    if (out[i] * out[i - 4] + out[i + 1] * out[i - 3] + out[i + 2] * out[i - 2] + out[i + 3] * out[i - 1] < 0) for (let s = 0; s < 4; s++) out[i + s] = -out[i + s];
  }
  return out;
}

const FIST_RAISE = 0.65;

// Fists, for any body on an ArmsRig whose owner asks for them (rig.fistK, 0 to 1: Beast.write, for anything running): each
// finger's three joints turned in toward the palm by FIST_TURN at a full fist. The way each turns is found once per model
// from its rest pose: the palm's way from the knuckles (index to little finger) and the line of the hand (wrist to the
// middle finger), so it's right whichever way the hand was modelled. Mixamo's names and Unreal's both. (No thumbs: half the
// models have none bound.) Kept by the model's rest rotations, which every body on that model shares.
const FIST_TURN = [1.1, 1.25, 0.85];
const FISTS = new WeakMap(), FQ = new Float32Array(4), FQ2 = new Float32Array(4);
function fistAxes(rig) {
  let out = FISTS.get(rig.restR);
  if (out) return out;
  const n = rig.count, wq = new Float32Array(n * 4), wt = new Float32Array(n * 3);
  for (let j = 0; j < n; j++) {
    const p = rig.parent[j];
    if (p < 0) { wq.set(rig.restR.subarray(j * 4, j * 4 + 4), j * 4); wt.set(rig.restT.subarray(j * 3, j * 3 + 3), j * 3); continue; }
    quatMul(wq, j * 4, wq, p * 4, rig.restR, j * 4);
    quatRotate(wt, j * 3, wq, p * 4, rig.restT, j * 3);
    wt[j * 3] += wt[p * 3]; wt[j * 3 + 1] += wt[p * 3 + 1]; wt[j * 3 + 2] += wt[p * 3 + 2];
  }
  const hands = {};
  rig.names.forEach((name, j) => {
    let m = /(Left|Right)Hand(Index|Middle|Ring|Pinky)(\d)$/.exec(name), side, f, k;
    if (m) { side = m[1][0]; f = m[2].toLowerCase(); k = +m[3]; } else if ((m = /^(index|middle|ring|pinky)_0(\d)_(l|r)$/.exec(name))) { side = m[3].toUpperCase(); f = m[1]; k = +m[2]; }
    if (!m || k < 1 || k > 3) return;
    ((hands[side] ||= {})[f] ||= [])[k - 1] = j;
  });
  const P = (j) => [wt[j * 3], wt[j * 3 + 1], wt[j * 3 + 2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  out = [];
  for (const side of ['L', 'R']) {
    const H = hands[side];
    const first = (f) => H?.[f]?.find((j) => j !== undefined);
    const ix = first('index'), pk = first('pinky') ?? first('ring'), md = first('middle') ?? ix;
    if (ix === undefined || pk === undefined || ix === pk) continue;
    const hand = rig.parent[md];
    if (hand < 0) continue;
    // (For a left hand the palm is the hand's line crossed with the knuckles' from little finger to first; a right is its mirror.)
    const c = cross(sub(P(md), P(hand)), sub(P(ix), P(pk))), palm = unit(side === 'L' ? c : [-c[0], -c[1], -c[2]]);
    for (const f of ['index', 'middle', 'ring', 'pinky']) {
      const chain = (H[f] || []).filter((j) => j !== undefined);
      chain.forEach((j, i) => {
        // The bone's line: to the next joint of the finger, or (the last) the line of the one before it.
        const d = i + 1 < chain.length ? sub(P(chain[i + 1]), P(j)) : i ? sub(P(j), P(chain[i - 1])) : null;
        if (!d) return;
        const a = unit(cross(d, palm)), q = wq.subarray(j * 4, j * 4 + 4), local = [0, 0, 0];
        quatRotate(local, 0, [-q[0], -q[1], -q[2], q[3]], 0, a, 0);
        out.push(j, local[0], local[1], local[2], FIST_TURN[Math.min(2, i)]);
      });
    }
  }
  FISTS.set(rig.restR, out);
  return out;
}

const AIM_V = new Float32Array(3), AIM_A = new Float32Array(3), AIM_P = new Float32Array(3), AIM_C = new Float32Array(4), AIM_Q = new Float32Array(4);
const AIM_CQ = new Float32Array(32), AIM_CT = new Float32Array(24);

export class ArmsRig {
  constructor(buffer, scale = 1, clipNames) {
    const glb = parseGLB(buffer);
    const skel = readSkeleton(glb);
    this.names = skel.names;
    this.index = new Map(skel.names.map((n, i) => [n, i]));
    this.parent = skel.parent;
    this.count = skel.names.length;
    this.restT = skel.restT;
    this.restR = skel.restR;
    this.extras = glb.json.scenes[0].extras || {};
    this.ibQ = new Float32Array(this.count * 4);
    this.ibT = new Float32Array(this.count * 3);
    for (let i = 0; i < this.count; i++) {
      const m = skel.ibm.subarray(i * 16, i * 16 + 16);
      this.ibQ.set(quatFromMat3([m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]]), i * 4);
      this.ibT.set([m[12] * scale, m[13] * scale, m[14] * scale], i * 3);
    }
    if (scale !== 1) for (let i = 0; i < this.restT.length; i++) this.restT[i] *= scale;
    this.rootQ = null; this.rootT = null;
    this.clips = {};
    const clips = readClips(glb, skel, clipNames);
    for (const [name, c] of Object.entries(clips)) {
      // A grid as fine as the clip's own keys, and no finer than 60 a second. The monsters' files are keyed at 24 or 30 a
      // second: on a 60 Hz grid each was the same curve (a straight line between keys either way) in two and a half times the
      // memory, which for a world's worth of monsters was 40 MB of a phone's in the simulation's thread alone.
      // The rate is the closest two keys' (one track's keys can be thinned where nothing moves, so not the most keys'), and
      // it's kept only if every key falls on its grid: keys begun off the clip's start, or at no steady rate, would fall
      // between its points and be cut across, so those have the 60 a second grid they always had, which no key is far from.
      const fps = this.extras.fps || 60, dur = Math.max(c.dur, 1e-3);
      let gap = Infinity;
      for (const set of [c.rot, c.trans]) for (const [, tr] of set) for (let k = 1; k < tr.times.length; k++) {
        const d = tr.times[k] - tr.times[k - 1];
        if (d > 1e-4 && d < gap) gap = d;
      }
      const steps = (rate) => Math.max(1, Math.round(dur * rate));
      let n = steps(Math.min(fps, 1 / gap)) + 1;
      if (n - 1 < steps(fps)) {
        const h = c.dur / (n - 1);
        const on = (t) => Math.abs(t / h - Math.round(t / h)) < 0.02;
        let all = true;
        for (const set of [c.rot, c.trans]) for (const [, tr] of set) if (all && tr.times.length > 1) for (const t of tr.times) if (!on(t)) { all = false; break; }
        if (!all) n = steps(fps) + 1;
      }
      const rots = new Array(this.count).fill(null), trs = new Array(this.count).fill(null);
      // (All of a clip's tracks in one block, each its own view of it: a buffer apiece was forty thousand of them.)
      let size = 0;
      for (const [, tr] of c.rot) if (tr.times.length > 1) size += n * 4;
      for (const [, tr] of c.trans) if (tr.times.length > 1) size += n * 3;
      const block = new Float32Array(size);
      let at = 0;
      const resample = (track, size) => {
        const out = block.subarray(at, (at += n * size));
        const { times } = track;
        // q and -q are the same turn, and exporters hand over either. Blended straight across a change of sign they pass through nothing, and for that frame the bone points anywhere: so each key takes the sign nearest the last.
        const values = size === 4 ? sameHemisphere(track.values) : track.values;
        let k = 0;
        for (let i = 0; i < n; i++) {
          const t = i / (n - 1) * c.dur;
          while (k + 2 < times.length && times[k + 1] < t) k++;
          const span = Math.max(times[k + 1] - times[k], 1e-6);
          const a = Math.min(1, Math.max(0, (t - times[k]) / span));
          for (let s = 0; s < size; s++) out[i * size + s] = values[k * size + s] * (1 - a) + values[(k + 1) * size + s] * a;
          if (size === 4) quatNormalize(out, i * 4);
        }
        return out;
      };
      for (const [j, tr] of c.rot) rots[j] = tr.times.length > 1 ? resample(tr, 4) : null;
      for (const [j, tr] of c.trans) {
        trs[j] = tr.times.length > 1 ? resample(tr, 3) : null;
        if (trs[j] && scale !== 1) for (let i = 0; i < trs[j].length; i++) trs[j][i] *= scale;
      }
      const info = (this.extras.clips || {})[name] || {};
      this.clips[name] = { name, frames: n, dur: c.dur, rots, trs, loop: !!info.loop || /^((walk|run)_|idle$)/.test(name), hit: info.hit, wind: info.wind, through: info.through, lean: info.lean, info };
    }
    // Other names for clips that are there (extras.alias: the dragons' atk1 is their bite): the same frames, not a copy. `of` says
    // whose they are, so what's done to a clip's frames (src/sim/tripo.js takes the travel out) is done once.
    for (const [as, of] of Object.entries(this.extras.alias || {})) if (this.clips[of] && !this.clips[as]) this.clips[as] = { ...this.clips[of], name: as, of };
    this.rot = new Float32Array(this.count * 4);
    this.tr = new Float32Array(this.count * 3);
    this.wq = new Float32Array(this.count * 4);
    this.wt = new Float32Array(this.count * 3);
    this.pq = new Float32Array(this.count * 4);
    this.pt = new Float32Array(this.count * 3);
    this.rot2 = new Float32Array(this.count * 4);
    this.tr2 = new Float32Array(this.count * 3);
    this.weapon = this.index.get('weapon');
    this.tip = this.index.get('weapon_tip');
  }

  sampleInto(clip, t, rot, tr) {
    rot.set(this.restR); tr.set(this.restT);
    const last = clip.frames - 1;
    let f = clip.loop ? (((t % clip.dur) + clip.dur) % clip.dur) / clip.dur * last : Math.min(Math.max(t, 0) / clip.dur, 1) * last;
    let i = f | 0;
    if (i >= last) { i = last - 1; f = last; }
    const a = f - i, b = 1 - a;
    for (let j = 0; j < this.count; j++) {
      const q = clip.rots[j];
      if (q) {
        const k = i * 4;
        const x = q[k] * b + q[k + 4] * a, y = q[k + 1] * b + q[k + 5] * a, z = q[k + 2] * b + q[k + 6] * a, w = q[k + 3] * b + q[k + 7] * a;
        const l = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
        rot[j * 4] = x * l; rot[j * 4 + 1] = y * l; rot[j * 4 + 2] = z * l; rot[j * 4 + 3] = w * l;
      }
      const p = clip.trs[j];
      if (p) {
        const k = i * 3;
        tr[j * 3] = p[k] * b + p[k + 3] * a; tr[j * 3 + 1] = p[k + 1] * b + p[k + 4] * a; tr[j * 3 + 2] = p[k + 2] * b + p[k + 5] * a;
      }
    }
  }

  // The left arm part way up to where it holds a shield, so that its hand, shut on the grip that isn't there, is at the bottom of your view. The right arm isn't touched.
  closeLeft(rot, tr) {
    if (!this.holdRot) {
      this.holdRot = new Float32Array(rot.length);
      this.holdTr = new Float32Array(tr.length);
      this.sampleInto(this.clips.shield_hold, 0, this.holdRot, this.holdTr);
      this.leftArm = this.names.flatMap((n, j) => (/^(upperarm|forearm|hand)(_twist\d)?_L$/.test(n) ? [j] : []));
    }
    const hold = this.holdRot, holdT = this.holdTr;
    for (const j of this.leftArm) {
      const k = j * 4;
      for (let i = 0; i < 3; i++) tr[j * 3 + i] += (holdT[j * 3 + i] - tr[j * 3 + i]) * FIST_RAISE;
      const s = rot[k] * hold[k] + rot[k + 1] * hold[k + 1] + rot[k + 2] * hold[k + 2] + rot[k + 3] * hold[k + 3] < 0 ? -1 : 1;
      for (let i = 0; i < 4; i++) rot[k + i] += (hold[k + i] * s - rot[k + i]) * FIST_RAISE;
      quatNormalize(rot, k);
    }
  }

  // The hands eased by k (0 to 1) into fists: each finger's joints to the rest pose turned in (see fistAxes), whatever the
  // clip had them doing, so a hand its clip already curls isn't shut twice over.
  closeFists(rot, k) {
    const F = fistAxes(this), R = this.restR;
    for (let i = 0; i < F.length; i += 5) {
      const j = F[i] * 4, h = F[i + 4] * 0.5, s = Math.sin(h);
      FQ[0] = F[i + 1] * s; FQ[1] = F[i + 2] * s; FQ[2] = F[i + 3] * s; FQ[3] = Math.cos(h);
      quatMul(FQ2, 0, R, j, FQ, 0);
      const d = rot[j] * FQ2[0] + rot[j + 1] * FQ2[1] + rot[j + 2] * FQ2[2] + rot[j + 3] * FQ2[3], sg = d < 0 ? -1 : 1;
      for (let c = 0; c < 4; c++) rot[j + c] += (FQ2[c] * sg - rot[j + c]) * k;
      quatNormalize(rot, j);
    }
  }

  // The whole solved pose moved by n (metres, in the world): every joint, and the palette written at out[off]. For a body
  // solved about its own feet (rootT 0) and only then put where it stands: thousands of metres out a 32-bit number only
  // tells a millimetre or so from the next, and what's worked out from the joints (the player's robe, src/sim/cloth.js)
  // jittered on that grid. (Each joint's turn is read from the palette: cloth rewrites its own bones' there.)
  shift(n, out, off) {
    const { pt, wt, count } = this;
    const [nx, ny, nz] = n;
    for (let j = 0; j < count; j++) {
      wt[j * 3] += nx; wt[j * 3 + 1] += ny; wt[j * 3 + 2] += nz;
      pt[j * 3] += nx; pt[j * 3 + 1] += ny; pt[j * 3 + 2] += nz;
      // (A dual quaternion's translation part is linear in the move: the move's own share added.)
      const o = off + j * 8, x = out[o], y = out[o + 1], z = out[o + 2], w = out[o + 3];
      out[o + 4] += 0.5 * (nx * w + ny * z - nz * y);
      out[o + 5] += 0.5 * (-nx * z + ny * w + nz * x);
      out[o + 6] += 0.5 * (nx * y - ny * x + nz * w);
      out[o + 7] += -0.5 * (nx * x + ny * y + nz * z);
    }
  }

  // Crossfades from a previous pose (rot2, tr2) by fade (0 = previous, 1 = current).
  solve(clip, t, fade, out, off) {
    this.sampleInto(clip, t, this.rot, this.tr);
    const { rot, tr, rot2, tr2, wq, wt, pq, pt, parent, ibQ, ibT, count } = this;
    if (this.leftFist) this.closeLeft(rot, tr);
    if (fade < 1) {
      for (let j = 0; j < count; j++) {
        const k = j * 4;
        const d = rot[k] * rot2[k] + rot[k + 1] * rot2[k + 1] + rot[k + 2] * rot2[k + 2] + rot[k + 3] * rot2[k + 3];
        const s = d < 0 ? -1 : 1;
        rot[k] = rot2[k] * s * (1 - fade) + rot[k] * fade;
        rot[k + 1] = rot2[k + 1] * s * (1 - fade) + rot[k + 1] * fade;
        rot[k + 2] = rot2[k + 2] * s * (1 - fade) + rot[k + 2] * fade;
        rot[k + 3] = rot2[k + 3] * s * (1 - fade) + rot[k + 3] * fade;
        quatNormalize(rot, k);
        tr[j * 3] = tr2[j * 3] * (1 - fade) + tr[j * 3] * fade;
        tr[j * 3 + 1] = tr2[j * 3 + 1] * (1 - fade) + tr[j * 3 + 1] * fade;
        tr[j * 3 + 2] = tr2[j * 3 + 2] * (1 - fade) + tr[j * 3 + 2] * fade;
      }
    }
    this.elder?.pose(rot, clip, t, fade);
    this.poseModifier?.(rot, tr);
    if (this.fistK > 0.01) this.closeFists(rot, this.fistK);
    const aim = this.aim && this.aim.w > 0.001 ? this.aim : null;
    for (let j = 0; j < count; j++) {
      const p = parent[j];
      if (aim && j === aim.joints[0]) this.aimHead(aim, rot, tr, p);
      if (p < 0) {
        if (this.rootQ) {
          quatMul(wq, j * 4, this.rootQ, 0, rot, j * 4);
          quatRotate(wt, j * 3, this.rootQ, 0, tr, j * 3);
          wt[j * 3] += this.rootT[0]; wt[j * 3 + 1] += this.rootT[1]; wt[j * 3 + 2] += this.rootT[2];
        } else {
          wq[j * 4] = rot[j * 4]; wq[j * 4 + 1] = rot[j * 4 + 1]; wq[j * 4 + 2] = rot[j * 4 + 2]; wq[j * 4 + 3] = rot[j * 4 + 3];
          wt[j * 3] = tr[j * 3]; wt[j * 3 + 1] = tr[j * 3 + 1]; wt[j * 3 + 2] = tr[j * 3 + 2];
        }
      } else {
        quatRotate(wt, j * 3, wq, p * 4, tr, j * 3);
        wt[j * 3] += wt[p * 3]; wt[j * 3 + 1] += wt[p * 3 + 1]; wt[j * 3 + 2] += wt[p * 3 + 2];
        quatMul(wq, j * 4, wq, p * 4, rot, j * 4);
      }
      quatMul(pq, j * 4, wq, j * 4, ibQ, j * 4);
      quatRotate(pt, j * 3, wq, j * 4, ibT, j * 3);
      pt[j * 3] += wt[j * 3]; pt[j * 3 + 1] += wt[j * 3 + 1]; pt[j * 3 + 2] += wt[j * 3 + 2];
      if (this.leftDrop > 0 && /_L$/.test(this.names[j])) pt[j * 3 + 1] -= this.leftDrop * 0.9;     // (the left arm, down out of view, whole)
      const x = pq[j * 4], y = pq[j * 4 + 1], z = pq[j * 4 + 2], w = pq[j * 4 + 3];
      const tx = pt[j * 3], ty = pt[j * 3 + 1], tz = pt[j * 3 + 2];
      const o = off + j * 8;
      out[o] = x; out[o + 1] = y; out[o + 2] = z; out[o + 3] = w;
      out[o + 4] = 0.5 * (tx * w + ty * z - tz * y);
      out[o + 5] = 0.5 * (-tx * z + ty * w + tz * x);
      out[o + 6] = 0.5 * (tx * y - ty * x + tz * w);
      out[o + 7] = -0.5 * (tx * x + ty * y + tz * z);
    }
  }

  // The dragons' look (src/sim/tripo.js): the mouth turned up or down toward aim.to, by aim.w (0 to 1), so a breath or a bite
  // comes out of the jaw at whoever it's for and they see into the mouth. It's a turn about the level line across the body
  // only, shared out along the last joints of the neck and the head (aim.joints, a chain, parent first; aim.share) so the
  // neck bends into it rather than the head nodding on its own. Called as the solve reaches the chain's first joint, with
  // the joint above it already placed this frame: the chain is placed as the clip has it, the mouth found, and the turn it
  // takes put into the chain's own turns before they're placed for real. (Frame-true, and nothing kept between frames, so a
  // rig two dragons share is fine.)
  aimHead(a, rot, tr, p) {
    const { wq, wt } = this, n = a.joints.length;
    const cq = AIM_CQ, ct = AIM_CT;
    for (let i = 0; i < n; i++) {
      const j = a.joints[i], qs = i ? cq : wq, ts = i ? ct : wt, pi = i ? (i - 1) : p;
      quatRotate(ct, i * 3, qs, pi * 4, tr, j * 3);
      ct[i * 3] += ts[pi * 3]; ct[i * 3 + 1] += ts[pi * 3 + 1]; ct[i * 3 + 2] += ts[pi * 3 + 2];
      quatMul(cq, i * 4, qs, pi * 4, rot, j * 4);
    }
    const h = n - 1;
    quatRotate(AIM_V, 0, cq, h * 4, a.tip, 0);
    const mx = ct[h * 3] + AIM_V[0], my = ct[h * 3 + 1] + AIM_V[1], mz = ct[h * 3 + 2] + AIM_V[2];
    const hl = Math.hypot(AIM_V[0], AIM_V[2]) || 1e-6;
    const now = Math.atan2(-AIM_V[1], hl);                 // below level, radians, as the clip has it
    const want = clamp(Math.atan2(my - a.to[1], Math.max(1, Math.hypot(a.to[0] - mx, a.to[2] - mz))), a.lo, a.hi);
    const turn = clamp((want - now) * a.w, -a.most, a.most);
    a.applied = turn;
    // About the level line across the body: a turn of +θ about it lifts the mouth, so down by `turn` is -turn.
    AIM_A[0] = -AIM_V[2] / hl; AIM_A[1] = 0; AIM_A[2] = AIM_V[0] / hl;
    for (let i = 0; i < n; i++) {
      const j = a.joints[i], qs = i ? cq : wq, pi = i ? (i - 1) : p, th = -turn * a.share[i];
      AIM_C[0] = -qs[pi * 4]; AIM_C[1] = -qs[pi * 4 + 1]; AIM_C[2] = -qs[pi * 4 + 2]; AIM_C[3] = qs[pi * 4 + 3];
      quatRotate(AIM_P, 0, AIM_C, 0, AIM_A, 0);
      const sn = Math.sin(th / 2);
      AIM_Q[0] = AIM_P[0] * sn; AIM_Q[1] = AIM_P[1] * sn; AIM_Q[2] = AIM_P[2] * sn; AIM_Q[3] = Math.cos(th / 2);
      quatMul(rot, j * 4, AIM_Q, 0, rot, j * 4);
    }
  }

  capture() { this.rot2.set(this.rot); this.tr2.set(this.tr); }
}
