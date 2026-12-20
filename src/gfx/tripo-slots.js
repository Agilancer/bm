// The Tripo monsters on the render thread. Their slots in this.chars (after the town knights) hold whichever monster the sim has
// stood there: the snapshot says which model (C.MODEL) and which palette (C.PAL), and when that changes the slot is rebuilt.
// Until its body is ready a slot is a placeholder that draws nothing. A model's mesh is made once and shared by every slot that
// wears it; its colour map is baked once per palette (palettes.json, the bestiary's own sums). What no slot is wearing is let go.
import { weaponGrip } from '../core/weapon-grip.js';
import { accessor, parseGLB } from '../core/glb.js';
import { C, C_HERO, C_SIZE, CHARS_START, H } from '../core/layout.js';
import { ARMS, MODEL_STATS, TRIPO_BASE, armIds } from '../core/tripo-monsters.js';
import { deferDestroy, makeBuffer, uploadModelBitmap } from './gpu.js';
import { pictureOf } from './lean-pictures.js';
import { MiB } from './phone-memory.js';
import { noteEvent, noteRun } from '../core/lastrun.js';
import { dropFile } from '../core/files.js';

// Allow time for a body to arrive before even a dragon can see the player
// (48 m). Engaged enemies and bosses always have priority, at any distance.
const NEAR = 64, PREFETCH = 100, RELEASE = 128;
const KEEP_MODELS = 10;
const KEEP_SKINS = 12;
// (And what they hold, which was kept for good: a new pair of monster and weapon each, about 18 MB in 40 minutes' questing.)
const KEEP_PROPS = 16;
// (A phone's fewer, by its tier: src/gfx/gpu.js tripoModels, tripoSkins, tripoProps, lighter again once its browser's closed
// the game. Coming out of a seal by Phobos, a dozen lairs' kinds woke at once and all were kept.)
const placeholder = () => ({ pending: true, seen: false, casts: false, inCascade: false, far: false });
const v3 = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add: (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
  mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
};
const qrot = (q, v) => {
  const [x, y, z, w] = q, ix = w * v[0] + y * v[2] - z * v[1], iy = w * v[1] + z * v[0] - x * v[2], iz = w * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2];
  return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x];
};
const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];

// Each hand's frame at rest, in the hand bone's own units (the bestiary's arm(): fingers, across the knuckles, and the palm's normal).
function handFrames(glb) {
  const nodes = glb.json.nodes, world = new Array(nodes.length);
  const visit = (i, pq, pt) => {
    const n = nodes[i], q = qmul(pq, n.rotation || [0, 0, 0, 1]), t = v3.add(pt, qrot(pq, n.translation || [0, 0, 0]));
    world[i] = { q, t };
    for (const c of n.children || []) visit(c, q, t);
  };
  for (const r of glb.json.scenes[0].nodes) visit(r, [0, 0, 0, 1], [0, 0, 0]);
  const bones = {};
  glb.json.skins[0].joints.forEach((j) => { const k = (nodes[j].name || '').replace(/^.*?(Left|Right)/, '$1'); if (bones[k] === undefined) bones[k] = j; });
  const frame = (side) => {
    const hb = bones[side + 'Hand'], m = bones[side + 'HandMiddle1'], ix = bones[side + 'HandIndex1'], pk = bones[side + 'HandPinky1'];
    if ([hb, m, ix, pk].some((b) => b === undefined)) return null;
    const W = world[hb], inv = [-W.q[0], -W.q[1], -W.q[2], W.q[3]];
    const loc = (b) => qrot(inv, v3.sub(world[b].t, W.t));
    const mid = loc(m), f = v3.norm(mid);
    let a = v3.sub(loc(ix), loc(pk));
    a = v3.norm(v3.add(a, f, -v3.dot(a, f)));
    return { mid, f, a, n: v3.cross(f, a) };
  };
  return { Right: frame('Right'), Left: frame('Left') };
}

// The palette bake runs in a worker of its own: a 4096 map takes most of a second, which would be a hitch here.
// (Ended once it's had nothing to bake for BAKER_IDLE ms, and started again for the next: it held its last picture's
// buffers for as long as the game ran.)
let baker = null, bakeId = 0, bakerIdle = 0;
const bakes = new Map();
const BAKER_IDLE = 5000;
function bakerRest() {
  clearTimeout(bakerIdle);
  if (bakes.size || !baker) return;
  bakerIdle = setTimeout(() => { if (!bakes.size && baker) { try { baker.terminate?.(); } catch { /* gone */ } baker = null; } }, BAKER_IDLE);
  bakerIdle.unref?.();   // (under Node, the tests: no timer keeps them from ending)
}
function bakeOff(blob, scale, pal, cap, step) {
  clearTimeout(bakerIdle);
  if (!baker) {
    const w = baker = new Worker(new URL('./bake.worker.js', import.meta.url), { type: 'module' });
    w.onmessage = (e) => {
      const b = bakes.get(e.data.id);
      if (!b) { e.data.bmp?.close(); return; }
      bakes.delete(e.data.id);
      if (e.data.error) b.no(new Error(e.data.error)); else b.ok(e.data.bmp);
    };
    w.onerror = (e) => {
      if (baker !== w) return;
      baker = null;
      w.terminate();
      for (const b of bakes.values()) b.no(new Error(e.message || 'the bake thread failed'));
      bakes.clear();
    };
  }
  const id = ++bakeId, worker = baker;
  let timer;
  return new Promise((ok, no) => {
    bakes.set(id, { ok, no });
    if (cap) timer = setTimeout(() => worker.onerror({ message: 'palette timeout' }), 20000);
    worker.postMessage({ id, blob, scale, pal, cap, step });
  }).finally(() => { clearTimeout(timer); bakes.delete(id); bakerRest(); });
}

export class TripoSlots {
  constructor(r, base, roster, palettes, first, count) {
    this.r = r; this.base = base; this.roster = roster;
    this.ids = Object.keys(roster);
    // (What one of the land's new kinds is called, by C.MODEL: src/core/wilds.js. The life bar's name.)
    this.wildName = (model) => {
      const id = this.ids[model - 1], m = roster[id];
      return m?.wild ? m.name : MODEL_STATS[id]?.name || '';
    };
    // (And one with a name of its own, a boss or a kind made on an old body: src/core/tripo-monsters.js VARIANTS. Auto-play's.)
    this.ownName = (model) => { const m = model > 0 ? roster[this.ids[model - 1]] : null; return m?.src ? m.name : ''; };
    this.palettes = Object.values(palettes);
    this.first = first; this.count = count;
    this.models = new Map();   // id -> Promise of { base, nrm, mr, alb, hands }, newest last
    this.skins = new Map();    // 'id:pal' -> Promise of an albedo texture, newest last
    this.want = new Array(count).fill(0);
    // (Each slot's changes counted: a monster made for an A that went to B and back to A is the first A's, whose mesh,
    // skin or weapon may have been let go meanwhile, and is let go itself. Only the latest of the slot's is put in.)
    this.gens = new Array(count).fill(0);
    this.arms = armIds(roster);
    this.props = new Map();    // 'model:weapon:side' -> Promise of a prop, its grip baked in
    const t = r.tier || {};
    this.keep = { models: t.tripoModels || KEEP_MODELS, skins: t.tripoSkins || KEEP_SKINS, props: t.tripoProps || KEEP_PROPS };
    this.memory = r.gpu?.memory;
    this.oneAtATime = !!t.lean;
    this.weapons = fetch(`${base}assets/game/weapons/weapons.json`).then(res => res.json());
    this.busy = false;
    this.line = Promise.resolve();
    this.retry = new Array(count);
    this.idleUntil = t.lean ? new Float64Array(count) : null;
    for (let i = 0; i < count; i++) r.chars.push(placeholder());
  }

  // Other mobile tiers use the existing serial queue. iOS selects one
  // job from each live snapshot and waits for its actual retirement.
  load(id, pal, armR, armL, gen, i) {
    if (!this.oneAtATime) return this.instance(id, pal, armR, armL);
    const current = () => this.gens[i] === gen && !this.r.gpu?.stopped;
    // Start the watchdog when the job reaches the front. Timing out from
    // enqueue let an entire pack start at once after one slow download.
    const turn = this.line;
    const p = turn.then(() => {
      if (!current()) return [];
      noteEvent('tripo load');
      return this.instance(id, pal, armR, armL, current);
    });
    this.line = turn.then(() => new Promise(resolve => {
      const timer = setTimeout(resolve, 20000);
      timer.unref?.();
      const done = () => { clearTimeout(timer); resolve(); };
      p.then(done, done);
    }));
    return p;
  }

  // The file, mesh staging and upload, then one decoded map and equipment.
  // This is a working estimate, not just the compressed download length.
  estimate(id, pal, armR, armL) {
    const file = this.models.has(id) ? 0 : (this.roster[id]?.bytes || 9 * MiB);
    const picture = this.skins.has(`${id}:${pal}`) ? 0 : 8 * MiB;
    return 3 * file + picture + (armR || armL ? 6 : 2) * MiB;
  }

  // Only idle caches are retired. A new job waits for the previous one's
  // real completion, including its error path. A timeout must never unlock
  // an entire backlog of downloads while the first is still allocating.
  purge() {
    this.trimModels(0);
    this.trimSkins(0);
    this.trimProps(0);
  }

  // Two props a slot, after everyone else's (Renderer.load, before the prop instance buffer is made): the right hand's, the left's.
  reserveProps() {
    const r = this.r;
    this.propBase = r.props.length;
    for (let i = 0; i < this.count; i++) r.props.push({ empty: true, owner: this.first + i }, { empty: true, owner: this.first + i });
  }

  clear(i) {
    const r = this.r, slot = this.first + i, pb = this.propBase + i * 2;
    this.want[i] = 0;
    this.gens[i]++;
    this.free(r.chars[slot]);
    r.chars[slot] = placeholder();
    r.props[pb] = { empty: true, owner: slot };
    r.props[pb + 1] = { empty: true, owner: slot };
  }

  // Reconsider waiting bodies from the current snapshot. Never queue the
  // snapshot itself or keep fetching a pack after the player has moved on.
  sync(snap, now = performance.now()) {
    const r = this.r, memory = this.memory;
    let next = null, changed = false, waiting = 0;
    for (let i = 0; i < this.count; i++) {
      const co = CHARS_START + (this.first + i) * C_SIZE;
      const model = snap[co + C.ACTIVE] >= 0.5 ? snap[co + C.MODEL] | 0 : 0;
      const id = this.ids[model - 1];
      const d = memory ? Math.hypot(snap[co + C.X] - snap[H.PX], snap[co + C.Z] - snap[H.PZ]) : 0;
      const urgent = snap[co + C_HERO + ARMS.URGENT] > 0;
      if (!id) {
        if (!this.idleUntil || !this.want[i]) continue;
        // Reuse a nearby body across a briefly inactive spawn boundary.
        // On iOS, cancel pending, distant or over-budget work immediately.
        if (!memory || (!memory.tight && d <= NEAR && r.chars[this.first + i].tripo)) {
          if (!this.idleUntil[i]) this.idleUntil[i] = now + 2000;
          if (now < this.idleUntil[i]) continue;
        }
        this.clear(i);
        changed = true;
        continue;
      }
      if (this.idleUntil) this.idleUntil[i] = 0;
      if (memory && !urgent && d > (memory.tight ? PREFETCH : RELEASE)) {
        if (this.want[i]) { this.clear(i); changed = true; }
        continue;
      }
      const pal = snap[co + C.PAL] | 0;
      const armR = snap[co + C_HERO + ARMS.RIGHT] | 0, armL = snap[co + C_HERO + ARMS.LEFT] | 0;
      const key = `${model}:${pal}:${armR}:${armL}`;
      if (this.want[i] === key) continue;
      if (this.want[i]) { this.clear(i); changed = true; }
      const retry = this.retry?.[i];
      if (retry && retry.key === key && retry.at > now) continue;
      if (retry) this.retry[i] = null;
      const job = { id, pal, armR, armL, key, i };
      if (!memory) { this.start(job); continue; }
      if (this.busy) continue;
      const reserve = this.estimate(id, pal, armR, armL);
      // Distant bodies are speculative. Do not let them displace a
      // nearby pack or occupy the margin needed by the next encounter.
      if (!urgent && d > NEAR && (d > PREFETCH || !memory.canPrefetch(reserve)
          || (!this.models.has(id) && this.models.size >= this.keep.models))) {
        waiting++;
        continue;
      }
      const priority = urgent ? -1 : d;
      if (!next || priority < next.priority) next = { ...job, reserve, priority, optional: !urgent && d > NEAR };
    }
    if (memory && !this.busy) this.waiting = waiting;
    const cityBusy = memory && (r.phobosNear?.deferModels || (r.phobosNear?.waiting && next?.optional));
    if (next && !cityBusy && !memory?.oom && !r.gpu?.stopped && !globalThis.document?.hidden) this.start(next);
    else if (changed && this.oneAtATime && !this.busy) this.purge();
  }

  start({ id, pal, armR, armL, key, i, reserve = 0, optional = false }) {
    const r = this.r, slot = this.first + i, pb = this.propBase + i * 2;
    this.want[i] = key;
    const gen = ++this.gens[i], current = () => this.gens[i] === gen && !r.gpu?.stopped && !this.memory?.oom;
    const reservedLoad = async () => {
      this.busy = true;
      this.memory.reserved = reserve;
      this.purge();
      // Cache removals schedule their destroy fences in a microtask.
      // Flush those callbacks before submitting our own fence.
      await Promise.resolve();
      await r.device.queue.onSubmittedWorkDone();
      if (!current()) return [];
      if (optional && this.memory.tight) { this.clear(i); return []; }
      noteRun({ memory: this.memory.snapshot(), streaming: id });
      noteEvent('tripo load');
      return this.instance(id, pal, armR, armL, current);
    };
    const task = this.memory ? reservedLoad() : this.load(id, pal, armR, armL, gen, i);
    const done = task.then(([ch, right, left]) => {
      if (!current()) { this.free(ch); return; }
      ch.propBase = pb; ch.propCount = 2;
      r.props[pb] = right ? { ...right, owner: slot } : { empty: true, owner: slot };
      r.props[pb + 1] = left ? { ...left, owner: slot } : { empty: true, owner: slot };
      r.chars[slot] = ch;
      r.gashVersions[slot] = -1;
    }).catch(e => {
      if (!current()) return;
      this.clear(i);
      this.retry[i] = { key, at: performance.now() + 5000 };
      console.error('tripo slot', id, e);
    }).finally(() => {
      if (this.gens[i] === gen && !current()) this.clear(i);
      if (this.memory) {
        this.busy = false;
        this.memory.reserved = 0;
        this.purge();
        noteRun({ memory: this.memory.snapshot(), streaming: '' });
      }
    });
    if (this.memory) this.line = done;
  }

  fetch(url) {
    return this.oneAtATime && globalThis.AbortSignal?.timeout ? fetch(url, { signal: AbortSignal.timeout(20000) }) : fetch(url);
  }

  model(id) {
    let m = this.models.get(id);
    if (m) { this.models.delete(id); this.models.set(id, m); return m; }
    const r = this.r, url = `${this.base}${TRIPO_BASE}${this.roster[id]?.src || id}.glb`;
    r.leanPics?.ahead(url);   // (its phone pictures start coming down beside it)
    m = this.fetch(url).then((res) => {
      if (!res.ok) throw new Error(`${id}: ${res.status}`);
      return res.arrayBuffer();
    }).then(async (buf) => {
      const glb = parseGLB(buf), meta = this.roster[id];
      const pr = glb.json.meshes[0].primitives[0], a = pr.attributes;
      const acc = glb.json.accessors[a.POSITION];
      const scale = meta.height / (meta.rigTop || (acc.max[1] - acc.min[1]));
      const pos = accessor(glb, a.POSITION).slice();
      for (let i = 0; i < pos.length; i++) pos[i] *= scale;
      const prim = { pos, nrm: accessor(glb, a.NORMAL), uv: accessor(glb, a.TEXCOORD_0), idx: accessor(glb, pr.indices), joints: accessor(glb, a.JOINTS_0), weights: accessor(glb, a.WEIGHTS_0) };
      const mat = glb.json.materials[pr.material ?? 0];
      const srcOf = (t) => glb.json.textures[t.index].source;
      // (Not the file itself: its mesh and two of its maps go to the GPU, and a new palette's skin wants only its colour
      // picture, a copy of which is all that's kept. The whole file, 3 MB on average and up to 8, was kept as long as the
      // model was, which was ten models' worth of page memory. Read before anything is made, so a bad file leaves nothing.)
      const alb = pictureOf(glb, srcOf(mat.pbrMetallicRoughness.baseColorTexture)), hands = handFrames(glb);
      const nrmSrc = srcOf(mat.normalTexture), mrSrc = srcOf(mat.pbrMetallicRoughness.metallicRoughnessTexture);
      const base = r.makeSkinned([prim], glb.json.skins[0].joints.length);
      // (The shared mesh's own pose buffers are never drawn from: each monster gets its own, cloneSkinned in instance.
      // Given back at once. They were let go of by no one, a model let go or failed included: 0.3 MB of the GPU's a model
      // on average, up to 1.8.)
      deferDestroy(r.device, base.outBuf, base.palette, base.params);
      r.addLod(base, prim, 0.14);
      const ts = r.tier.texScale;
      // imageTexture copies the bytes synchronously. Release the GLB
      // before waiting on the phone's shared decode/upload queue.
      const maps = [r.imageTexture(glb, nrmSrc, 'rgba8unorm', ts), r.imageTexture(glb, mrSrc, 'rgba8unorm', ts)];
      dropFile(buf);
      const got = await Promise.allSettled(maps);
      const bad = got.find((g) => g.status === 'rejected');
      if (bad) {
        // (What was made is given back: a model that failed is asked for again, model() below, and would leave it each time.)
        deferDestroy(r.device, got.map((g) => (g.status === 'fulfilled' ? g.value : null)), base.srcBuf, base.IB, base.sideVB, base.lodIB);
        throw bad.reason;
      }
      if (this.memory) this.memory.sources += alb.size;
      return { id, base, nrm: got[0].value, mr: got[1].value, scale, hands, alb };
    });
    // (One that failed isn't kept: it would fail every monster of that kind until it aged out, an invisible slot each.)
    m.catch(() => { if (this.models.get(id) === m) this.models.delete(id); });
    this.models.set(id, m);
    this.trimModels();
    return m;
  }

  trimModels(keep = this.keep?.models || KEEP_MODELS) {
    this.trim(this.models, keep, (k) => this.inUse((key) => this.ids[key.split(':')[0] - 1] === k), (v) => {
      if (this.memory) this.memory.sources -= v.alb.size;
      deferDestroy(this.r.device, v.base.srcBuf, v.base.IB, v.base.sideVB, v.nrm, v.mr, v.base.lodIB);
    });
  }

  skin(m, id, pal) {
    const key = `${id}:${pal}`;
    let s = this.skins.get(key);
    if (s) { this.skins.delete(key); this.skins.set(key, s); return s; }
    const r = this.r, p = this.palettes[pal] || {};
    const plain = !p.hue && (p.sat ?? 1) === 1 && (p.val ?? 1) === 1 && !p.tamt;
    const dye = async () => {
      const src = await r.leanPics.forScale(m.alb, r.tier.texScale);
      const cap = this.memory?.tight ? Math.min(128, r.tier.texCap) : r.tier.lean ? r.tier.texCap : 0;
      const step = r.astc.on ? 4 : 1;
      const cv = await bakeOff(src.blob, src.scale, p, cap, step).catch((e) =>
        src.blob === m.alb ? Promise.reject(e) : bakeOff(m.alb, r.tier.texScale, p, cap, step));
      return uploadModelBitmap(r, cv, 'rgba8unorm-srgb');
    };
    // Recolours used to bypass both the phone cap and the shared upload queue.
    s = plain ? r.bitmapTexture(m.alb, 'rgba8unorm-srgb', r.tier.texScale) : r.modelPicture ? r.modelPicture(dye) : dye();
    // (Nor a skin that failed: its picture didn't decode, or its bake failed, before any texture was made.)
    s.catch(() => { if (this.skins.get(key) === s) this.skins.delete(key); });
    this.skins.set(key, s);
    this.trimSkins();
    return s;
  }

  trimSkins(keep = this.keep?.skins || KEEP_SKINS) {
    this.trim(this.skins, keep, (k) => this.inUse((wk) => { const [mo, pa] = wk.split(':'); return `${this.ids[mo - 1]}:${pa}` === k; }), (t) => deferDestroy(this.r.device, t));
  }

  // A body's own buffers (the mesh and maps are shared, and kept).
  free(ch) {
    if (!ch?.tripo) return;
    deferDestroy(this.r.device, ch.outBuf, ch.palette, ch.params, ch.ubo);
  }

  // A weapon (right) or a shield (left) as the bestiary holds it, baked into the hand bone's frame: the sim moves it by the hand alone.
  prop(m, armIndex, left) {
    const id = this.arms[armIndex - 1], key = `${m.id}:${id}:${left ? 'L' : 'R'}`;
    let p = this.props.get(key);
    if (p) { this.props.delete(key); this.props.set(key, p); return p; }
    const r = this.r, fr = m.hands[left ? 'Left' : 'Right'];
    if (!id || !fr) return Promise.resolve(null);
    p = this.weapons.then(async (W) => {
      const w = W[id];
      const glb = parseGLB(await this.fetch(this.base + (w ? w.file : `assets/game/items/${id}.glb`)).then((res) => res.arrayBuffer()));
      const pr = glb.json.meshes[0].primitives[0], a = pr.attributes;
      const pos = accessor(glb, a.POSITION), nrm = accessor(glb, a.NORMAL), uv = accessor(glb, a.TEXCOORD_0), idx = accessor(glb, pr.indices);
      // A staff that isn't in the weapons list is stood 1.7 m tall with its foot at the origin, as the bestiary does.
      let kind = w?.kind || 'staff', size = w?.size, k0 = 1, y0 = 0;
      if (!w) {
        const acc = glb.json.accessors[a.POSITION];
        k0 = 1.7 / (acc.max[1] - acc.min[1]); y0 = -acc.min[1] * k0;
        size = [(acc.max[0] - acc.min[0]) * k0, 1.7, (acc.max[2] - acc.min[2]) * k0];
      }
      const meta = this.roster[m.id], S = m.scale, sw = meta.height / 1.8 / S;
      let X, Y, Z, P;
      if (!left) {
        const grip = weaponGrip(id, kind, size[1], meta.fittedGrip);
        // The new strikes move the cutting edge through the swing plane.
        X = grip.edge ? v3.mul(fr.n, -1) : v3.mul(fr.f, -1);
        Y = fr.a; Z = v3.cross(X, Y);
        P = v3.add(v3.add(v3.mul(fr.mid, 0.55), fr.n, -0.25 * Math.hypot(fr.mid[0], fr.mid[1], fr.mid[2])), Y, -grip.y * sw);
        P = v3.add(v3.add(P, X, -grip.x * sw), Z, -grip.z * sw);
      } else {
        Z = v3.norm(v3.add(fr.n, fr.a, 0.55)); Y = v3.norm(v3.add(v3.mul(fr.f, -0.8), fr.a, 0.6)); X = v3.norm(v3.cross(Y, Z)); Y = v3.cross(Z, X);
        P = v3.add(v3.mul(fr.mid, 0.1), Z, 0.05 * sw);
      }
      const n = pos.length / 3, v = new Float32Array(n * 8);
      for (let i = 0; i < n; i++) {
        const x = pos[i * 3] * k0 * sw, y = (pos[i * 3 + 1] * k0 + y0) * sw, z = pos[i * 3 + 2] * k0 * sw;
        v[i * 8] = (X[0] * x + Y[0] * y + Z[0] * z + P[0]) * S;
        v[i * 8 + 1] = (X[1] * x + Y[1] * y + Z[1] * z + P[1]) * S;
        v[i * 8 + 2] = (X[2] * x + Y[2] * y + Z[2] * z + P[2]) * S;
        const nx = nrm[i * 3], ny = nrm[i * 3 + 1], nz = nrm[i * 3 + 2];
        v[i * 8 + 3] = X[0] * nx + Y[0] * ny + Z[0] * nz; v[i * 8 + 4] = X[1] * nx + Y[1] * ny + Z[1] * nz; v[i * 8 + 5] = X[2] * nx + Y[2] * ny + Z[2] * nz;
        v[i * 8 + 6] = uv[i * 2]; v[i * 8 + 7] = uv[i * 2 + 1];
      }
      const indices = new Uint32Array(idx);
      const mat = glb.json.materials[pr.material ?? 0];
      const image = r.imageTexture(glb, glb.json.textures[mat.pbrMetallicRoughness.baseColorTexture.index].source, 'rgba8unorm-srgb', r.tier.texScale);
      dropFile(glb.buffer);   // (its mesh copied into v and indices, its picture made: the file's done with)
      const tex = await image;
      const ubo = r.device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      const bg = r.device.createBindGroup({ layout: r.bglProp, entries: [{ binding: 0, resource: tex.createView() }, { binding: 1, resource: { buffer: ubo } }] });
      return { VB: makeBuffer(r.device, v, GPUBufferUsage.VERTEX), IB: makeBuffer(r.device, indices, GPUBufferUsage.INDEX), count: indices.length, bg, ubo, tex };
    }).catch((e) => {
      // Leave this character visible. A later spawn can try the weapon
      // again, even if the original request timed out on a phone.
      if (this.props.get(key) === p) this.props.delete(key);
      console.error('tripo arm', id, e);
      return null;
    });
    this.props.set(key, p);
    this.trimProps();
    return p;
  }

  trimProps(keep = this.keep?.props || KEEP_PROPS) {
    this.trim(this.props, keep, (k) => this.propInUse(k), (v) => { if (v) deferDestroy(this.r.device, v.VB, v.IB, v.ubo, v.tex); });
  }

  inUse(match) { return this.want.some((k) => k && match(k)); }
  // (A prop's key, 'model id:weapon id:side', against what each slot wants: 'model:palette:right arm:left arm', by number.)
  propInUse(k) {
    return this.inUse((wk) => {
      const [mo, , aR, aL] = wk.split(':'), who = this.ids[mo - 1];
      return k === `${who}:${this.arms[aR - 1]}:R` || k === `${who}:${this.arms[aL - 1]}:L`;
    });
  }

  // Past the cap, the oldest that no slot wants goes.
  trim(map, keep, used, free) {
    for (const [k, v] of map) {
      if (map.size <= keep) break;
      if (used(k)) continue;
      map.delete(k);
      v.then(free).catch(() => {});
    }
  }

  async instance(id, pal, armR, armL, current) {
    const r = this.r;
    const m = await this.model(id);
    let alb, right, left;
    if (this.oneAtATime) {
      // No weapon GLBs alongside the skin worker or each other.
      if (!current()) return [];
      alb = await this.skin(m, id, pal);
      if (armR && current()) right = await this.prop(m, armR, false);
      if (armL && current()) left = await this.prop(m, armL, true);
      if (!current()) return [];
    } else {
      [alb, right, left] = await Promise.all([this.skin(m, id, pal), armR ? this.prop(m, armR, false) : null, armL ? this.prop(m, armL, true) : null]);
    }
    const sk = r.cloneSkinned(m.base);
    const size = 24 * 64 + 256 + 16;
    const ubo = r.device.createBuffer({ size, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const matBG = r.device.createBindGroup({ layout: r.bglArmor, entries: [
      { binding: 0, resource: { buffer: ubo } }, { binding: 1, resource: alb.createView() }, { binding: 2, resource: m.nrm.createView() }, { binding: 3, resource: m.mr.createView() },
    ] });
    return [{ ...sk, ubo, matBG, gashData: new Float32Array(size / 4), flesh: 1, tripo: id }, right, left];
  }
}
