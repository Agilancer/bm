// The forest. A pine in three meshes, all in units of its own height and stretched to each tree as it's drawn, with whichever
// mesh suits how far off the tree is. Trees go by the 32 m chunk; the lists of what's near only change as the camera moves.
import { deferDestroy, makeBuffer } from './gpu.js';
import { SHADOW, STATIC, cutMaskWGSL } from './materials.js';

const CHUNK = 32, FLOATS = 8;
const NEAR = 84, MID = 232;       // Metres to a chunk's middle: the full tree, then the whorls of big cards, then the painted tree.
const SKIRT_FROM = 0.2;           // The bare trunk, up to the lowest boughs.
// About the hunting grounds (src/core/hunts.js) a pine's boughs below this are off, so you can see under it: the lowest left
// hang to about a third of its height, seven metres up the shortest. Those boughs are marked by LOW more on their u (the
// paintings repeat, and the shaders take it off again), and a trimmed tree folds them away to nothing.
const TRIM_BELOW = 0.42, LOW = 4;

const reach = (y) => 0.2 * Math.pow(Math.max(0, 1 - (y - SKIRT_FROM) / (1 - SKIRT_FROM)), 0.9) + 0.03;
// (The same random run every time, so all the forest's one tree, turned and stretched.)
function rng(seed) { let s = seed; return () => { s = Math.imul(s ^ (s >>> 15), 2246822519) + 1 | 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296; }; }

class Mesh {
  constructor() { this.v = []; this.i = []; this.n = 0; }

  vert(x, y, z, nx, ny, nz, u, v, layer) {
    const l = Math.hypot(nx, ny, nz) || 1;
    this.v.push(x, y, z, nx / l, ny / l, nz / l, u, v, layer);
    return this.n++;
  }

  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }

  trunk(sides, rows, layer) {
    const base = this.n;
    for (let j = 0; j <= rows; j++) {
      const t = j / rows, y = -0.03 + 1.03 * t, r = 0.018 * (1 - t) ** 1.1 + 0.0025 * t + 0.009 * Math.exp(-Math.max(0, y) * 40);
      for (let i = 0; i <= sides; i++) {
        const a = i / sides * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        this.vert(c * r, y, s * r, c, 0.05, s, i / sides * 2, t * 14, layer);
      }
    }
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < sides; i++) {
        const a = base + j * (sides + 1) + i;
        this.quad(a, a + 1, a + sides + 2, a + sides + 1);
      }
    }
  }

  // One bough: a long card from the trunk out, the stem down its middle, bending as it goes. It's lit as if it faced up and outward.
  bough(y, ang, len, wide, droop, segs, layer, low = 0) {
    const cx = Math.cos(ang), cz = Math.sin(ang), sx = -cz, sz = cx;
    const nx = cx * 0.55, ny = 0.85, nz = cz * 0.55;
    const base = this.n;
    for (let k = 0; k <= segs; k++) {
      const t = k / segs, r = len * t, h = y + droop * (t * t * 1.15 - 0.15 * t);
      for (const s of [-1, 1]) this.vert(cx * r + sx * s * wide, h, cz * r + sz * s * wide, nx, ny, nz, t + low, s * 0.5 + 0.5, layer);
    }
    for (let k = 0; k < segs; k++) {
      const a = base + k * 2;
      this.quad(a, a + 1, a + 3, a + 2);
    }
  }

  // And the same bough stood on edge, for what the flat one doesn't show from beside it.
  blade(y, ang, len, wide, droop, layer, low = 0) {
    const cx = Math.cos(ang), cz = Math.sin(ang);
    const nx = cx * 0.55, ny = 0.85, nz = cz * 0.55;
    const a = this.vert(0, y + wide, 0, nx, ny, nz, low, 0, layer), b = this.vert(0, y - wide, 0, nx, ny, nz, low, 1, layer);
    const c = this.vert(cx * len, y + droop - wide, cz * len, nx, ny, nz, 1 + low, 1, layer), d = this.vert(cx * len, y + droop + wide, cz * len, nx, ny, nz, 1 + low, 0, layer);
    this.quad(a, b, c, d);
  }

  // A tree on three crossed cards, painted whole.
  crossed(layer) {
    for (let k = 0; k < 3; k++) {
      const a = k / 3 * Math.PI, cx = Math.cos(a) * 0.25, cz = Math.sin(a) * 0.25;
      const u0 = 0.357, u1 = 0.643;
      const nx = 0, ny = 1, nz = 0;
      const p = this.vert(-cx, 1, -cz, nx, ny, nz, u0, 0, layer), q = this.vert(cx, 1, cz, nx, ny, nz, u1, 0, layer);
      const r = this.vert(cx, 0, cz, nx, ny, nz, u1, 1, layer), s = this.vert(-cx, 0, -cz, nx, ny, nz, u0, 1, layer);
      this.quad(p, q, r, s);
    }
  }
}

function pineMeshes(pine, far, bark) {
  const m = new Mesh();
  const lods = [];
  const mark = () => m.i.length;
  let from = mark();
  // Close: a dozen and more whorls of boughs, each flat and on edge.
  m.trunk(10, 4, bark);
  // (Five dead limbs, a metre long and a hand thick, cocked up forty-odd degrees, for a snag only (treeCode 4): every other
  // tree folds them away. Marked by 8 more on their u, and their root's height on v, so a snag's break takes each whole.)
  for (let k = 0; k < 5; k++) {
    const yb = 0.3 + 0.11 * k, a = k * 2.4 + 0.7, pt = 0.75, L = 0.045;
    const d = [Math.cos(a) * Math.cos(pt), Math.sin(pt), Math.sin(a) * Math.cos(pt)], e1 = [-Math.sin(a), 0, Math.cos(a)];
    const e2 = [d[1] * e1[2] - d[2] * e1[1], d[2] * e1[0] - d[0] * e1[2], d[0] * e1[1] - d[1] * e1[0]], base = m.n;
    for (let j = 0; j <= 1; j++) for (let i = 0; i <= 4; i++) {
      const th = i / 4 * Math.PI * 2, rad = j ? 0.0018 : 0.0045, o = [0, 1, 2].map((q) => (e1[q] * Math.cos(th) + e2[q] * Math.sin(th)));
      m.vert(d[0] * L * j + o[0] * rad, yb + d[1] * L * j + o[1] * rad, d[2] * L * j + o[2] * rad, o[0], o[1], o[2], 8 + j, yb, bark);
    }
    for (let i = 0; i < 4; i++) m.quad(base + i, base + i + 1, base + i + 6, base + i + 5);
  }
  {
    const R = rng(11);
    const whorls = 15;
    for (let w = 0; w < whorls; w++) {
      const t = w / (whorls - 1), y = SKIRT_FROM + (0.985 - SKIRT_FROM) * t;
      const n = Math.round(6 - 2 * t);
      const turn = R() * 6.28, low = y < TRIM_BELOW ? LOW : 0;
      for (let b = 0; b < n; b++) {
        const ang = turn + (b + (R() - 0.5) * 0.5) / n * Math.PI * 2;
        const len = reach(y + (R() - 0.5) * 0.03) * (0.82 + 0.3 * R());
        const wide = Math.max(0.012, len * 0.4);
        const droop = -len * (0.62 - 0.5 * t + (R() - 0.5) * 0.18);
        m.bough(y, ang, len, wide, droop, 2, pine, low);
        m.blade(y + droop * 0.32, ang, len, wide * 0.72, droop * 0.65, pine, low);
      }
    }
  }
  lods.push({ first: from, count: mark() - from });
  from = mark();
  // Further: fewer and bigger, tilted right down, so that from the side they make a tier of skirts.
  m.trunk(5, 1, bark);
  {
    const R = rng(23);
    const whorls = 11;
    for (let w = 0; w < whorls; w++) {
      const t = w / (whorls - 1), y = SKIRT_FROM + 0.05 + (0.97 - SKIRT_FROM - 0.05) * t;
      const n = 4;
      const turn = R() * 6.28;
      for (let b = 0; b < n; b++) {
        const ang = turn + b / n * Math.PI * 2;
        const len = reach(y) * 1.12;
        m.bough(y, ang, len, len * 0.72, -len * 0.82, 1, pine, y < TRIM_BELOW ? LOW : 0);
      }
    }
  }
  lods.push({ first: from, count: mark() - from });
  from = mark();
  m.crossed(far);
  lods.push({ first: from, count: mark() - from });
  const buf = new ArrayBuffer(m.n * 36);
  const f = new Float32Array(buf), u = new Uint32Array(buf);
  for (let i = 0; i < m.n; i++) {
    for (let k = 0; k < 8; k++) f[i * 9 + k] = m.v[i * 9 + k];
    u[i * 9 + 8] = m.v[i * 9 + 8];
  }
  return { verts: f, idx: new Uint32Array(m.i), lods };
}

// The static shader, with the tree's height, place and turn on every vertex, and each tree its own darkness, darker toward the trunk and the ground.
export const PINE = STATIC
  .replace('@location(4) viewZ: f32,', '@location(4) viewZ: f32, @location(5) tone: f32,')
  .replace(`@location(3) layer: u32) -> V {
  var o: V;
  var p = pIn;`, `@location(3) layer: u32, @location(5) at: vec4f, @location(6) spin: vec4f) -> V {
  var o: V;
  let q = select(select(pIn, vec3f(0.0), uv.x > 7.5), snagAt(pIn, uv, layer, at), floor((spin.w - floor(spin.w / 100.0) * 100.0) / 10.0) == 4.0);
  let w = q.xz * spin.z * at.w;
  var p = vec3f(w.x * spin.x - w.y * spin.y, q.y * at.w, w.x * spin.y + w.y * spin.x) + at.xyz;
  // (spin.w: how dark, plus ten times the country's tint, plus a hundred for a tree with its low boughs off. Those boughs
  // carry LOW more on their u: on a trimmed tree every corner of one goes to the tree's foot, and it's nothing.)
  let trim = floor(spin.w / 100.0);
  let tw = spin.w - trim * 100.0;
  let low = uv.x > ${LOW - 0.5} && uv.x < 7.5;   // (8 and up: a snag's limbs, below)
  if (low && trim > 0.0) { p = at.xyz; }
  let nw = vec3f(n.x * spin.x - n.z * spin.y, n.y, n.x * spin.y + n.z * spin.x);
  // (The tint is src/core/lands.js treeCode. Handed on as a hundred times the tint plus the tone.)
  let tcode = floor(tw / 10.0);
  o.tone = tcode * 100.0 + (tw - tcode * 10.0) * 1.8 * mix(0.5, 1.05, clamp(pIn.y * 1.5, 0.0, 1.0)) * mix(0.62, 1.1, clamp(length(pIn.xz) / max(0.012, 0.22 * (1.0 - pIn.y)), 0.0, 1.0));`)
  // Each tree its own bark and needles, of the five, from where it stands.
  .replace('o.p = p; o.n = n; o.uv = uv; o.layer = layer;', `o.p = p; o.n = nw; o.uv = vec2f(uv.x - select(0.0, ${LOW}.0, low), uv.y);
  // (A snag's boughs, cut to limbs and nubs, are wood: in the needles' cut-out picture a limb a hand thick was all gaps.)
  let ly = select(layer, BARK_LAYERu, tcode == 4.0 && layer == PINE_LAYERu);
  o.layer = ly;
  let which = u32(fract(sin(dot(at.xz, vec2f(12.9898, 78.233))) * 43758.5453) * 5.0);
  if (which > 0u && ly == PINE_LAYERu) { o.layer = PINE_2u + which - 1u; }
  if (which > 0u && ly == BARK_LAYERu) { o.layer = BARK_2u + which - 1u; }`)
  // Rust: the needles turned the red-brown of a dying larch. Snow: white along the top of every bough. Dead: grey and bare-looking.
  .replace('albedo = tex.rgb;\n    rough = det.b;', `let tcode = floor(in.tone / 100.0);
    albedo = tex.rgb * (in.tone - tcode * 100.0);
    let needle = params.x > 0.0;
    let lum = dot(albedo, vec3f(0.3, 0.6, 0.1));
    if (tcode == 1.0 && needle) { albedo = vec3f(lum) * vec3f(2.3, 1.05, 0.42); }
    if (tcode == 2.0 && needle) { albedo = mix(albedo * 0.8, vec3f(0.78, 0.82, 0.88) * (0.75 + lum), smoothstep(0.55, 0.95, n0.y) * 0.7); }
    if (tcode == 3.0 || tcode == 4.0) { albedo = vec3f(lum) * select(vec3f(0.95, 0.9, 0.85), vec3f(0.7, 0.66, 0.6), needle); }
    rough = det.b;`)
  // (The smaller a painting's copy, the more its needles have faded into the gaps between them. Kept, the trees stay as thick from far off.)
  .replace('if (params.x > 0.0 && tex.a < 0.5) { discard; }', 'if (tex.a < mix(0.5, 0.14, smoothstep(14.0, 90.0, dist))) { discard; }')
  // (The same place on screen to the bit in both passes below, so the second's equal test finds the first's depth.)
  .replace('@builtin(position) pos: vec4f, @location(0) p: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f,', '@builtin(position) @invariant pos: vec4f, @location(0) p: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f,')
  // Depth first: only the needles' cut-out, so the lighting below is worked out once a pixel, not once for every bough
  // drawn over another. (docs/RENDERING.md, "The forest's depth pass")
  + /* wgsl */ `
@fragment fn fsDepth(in: V) {
  let layerI = i32(min(in.layer % 1000u, 63u));
  let dist = length(F.camPos.xyz - in.p);
  if (textureSample(colorArr, repeatSmp, in.uv, layerI).a < mix(0.5, 0.14, smoothstep(14.0, 90.0, dist))) { discard; }
}
`;

// PINE with its depth pass's cut-out by the sample (buildPipelines).
const HARD_DEPTH = `@fragment fn fsDepth(in: V) {
  let layerI = i32(min(in.layer % 1000u, 63u));
  let dist = length(F.camPos.xyz - in.p);
  if (textureSample(colorArr, repeatSmp, in.uv, layerI).a < mix(0.5, 0.14, smoothstep(14.0, 90.0, dist))) { discard; }
}`;
export function softDepth(code, samples) {
  if (code.split(HARD_DEPTH).length !== 2) throw new Error('softDepth: PINE has changed under it');
  return code.replace(HARD_DEPTH, `@fragment fn fsDepth(in: V) -> @builtin(sample_mask) u32 {
  let layerI = i32(min(in.layer % 1000u, 63u));
  let dist = length(F.camPos.xyz - in.p);
  let a = textureSample(colorArr, repeatSmp, in.uv, layerI).a;
  return cutMask(a, mix(0.5, 0.14, smoothstep(14.0, 90.0, dist)), fwidth(a));
}`) + cutMaskWGSL(samples);
}

// A snag (src/core/lands.js treeCode 4, the Outwall's dead trees), from a pine's own corners, in its unit frame (y up its height):
// snapped off somewhere between half and four-fifths up, the break tapering; the trunk two-thirds as thick as a living one's
// and leaning; no needles, only the stubs of the boughs between a fifth up and the break. A corner that's gone goes to the
// tree's foot. (Round 2's critics: two-metre columns with a ragged crown read as pillars, and down the fields as spears.)
const SNAG = /* wgsl */ `
fn snagAt(pIn: vec3f, uvIn: vec2f, layer: u32, at: vec4f) -> vec3f {
  let h = fract(sin(dot(at.xz, vec2f(7.13, 3.71))) * 4375.85);
  let snap = 0.42 + 0.4 * h;
  var q = pIn;
  if (uvIn.x > 7.5) {
    // (A limb, pines.js pineMeshes: whole, or into the trunk under the break if its root's above it.)
    if (uvIn.y > snap - 0.04) { return vec3f(0.0, snap - 0.04, 0.0); }
  } else if (layer == PINE_LAYERu) {
    // (Every bough folded into the trunk's axis, every corner of it alike: a snag's limbs are its own, above. Cut to
    // fractions of themselves the boughs read as mossy spindles, and their on-edge cards as planks: rounds 3 and 4.)
    return vec3f(0.0, clamp(q.y, 0.0, snap - 0.04), 0.0);
  } else {
    // (Thinned, and tapering to two-fifths over the stretch below the break, then a jagged crown, one shard standing
    // above the rest: it stopped square, a pole; tapered to a third it read as a spear.)
    let th = (0.5 + 0.25 * h) * mix(1.0, 0.45, smoothstep(snap - 0.2, snap, q.y));
    q = vec3f(q.x * th, q.y, q.z * th);
    if (q.y > snap) {
      let a = atan2(q.z, q.x);
      let jag = 0.02 * (0.5 + 0.5 * sin(a * 3.0 + h * 9.0)) + 0.035 * smoothstep(0.75, 1.0, cos(a - h * 20.0));
      q = vec3f(q.x * 0.75, snap + min(q.y - snap, jag), q.z * 0.75);
    }
  }
  // (Each leant its own way, three to six degrees: a row of them stood like pickets.)
  let a = h * 6.2832;
  return q + vec3f(cos(a), 0.0, sin(a)) * q.y * 0.06 * (0.8 + h);
}
`;

const SHADOW_PINE = SHADOW + /* wgsl */ `
@vertex fn vsPine(@location(0) pIn: vec3f, @location(2) uv: vec2f, @location(3) layer: u32, @location(5) at: vec4f, @location(6) spin: vec4f) -> VC {
  var o: VC;
  // (A trimmed tree's low boughs, folded away as in PINE; a snag shaped as in PINE.)
  let low = uv.x > ${LOW - 0.5} && uv.x < 7.5;   // (8 and up: a snag's limbs, below)
  let tw = spin.w - floor(spin.w / 100.0) * 100.0;
  let q = select(select(pIn, vec3f(0.0), uv.x > 7.5), snagAt(pIn, uv, layer, at), floor(tw / 10.0) == 4.0);
  let w = q.xz * spin.z * at.w;
  let gone = low && spin.w >= 100.0;
  o.pos = U_.m * vec4f(select(vec3f(w.x * spin.x - w.y * spin.y, q.y * at.w, w.x * spin.y + w.y * spin.x), vec3f(0.0), gone) + at.xyz, 1.0);
  o.uv = vec2f(uv.x - select(0.0, ${LOW}.0, low), uv.y); o.layer = layer;
  return o;
}
`;

const INSTANCE = { arrayStride: FLOATS * 4, stepMode: 'instance', attributes: [{ shaderLocation: 5, offset: 0, format: 'float32x4' }, { shaderLocation: 6, offset: 16, format: 'float32x4' }] };

export class Pines {
  constructor(r, trees, layerNames) {
    this.r = r;
    const { device, tier } = r;
    this.lean = !!tier.lean;
    this.names = layerNames;
    const { verts, idx, lods } = pineMeshes(layerNames.indexOf('pine'), layerNames.indexOf('pine_far'), layerNames.indexOf('pine_bark'));
    this.VB = makeBuffer(device, verts, GPUBufferUsage.VERTEX);
    this.IB = makeBuffer(device, idx, GPUBufferUsage.INDEX);
    this.lods = lods;
    r.stats.pineTris = [lods[0].count / 3, lods[1].count / 3, lods[2].count / 3];
    // On a phone the near mesh goes, and the far ones stop at where the haze has them anyway.
    this.near = NEAR; this.mid = MID; this.far = tier.lean ? 420 : 1e9;
    this.setTrees(trees);
  }

  // A new set of trees (src/gfx/renderer.js followLand): sorted into chunks again, the lists made big enough.
  setTrees(trees) {
    const { device } = this.r;
    // Sorted into chunks, so a chunk's trees are one run to copy.
    const n = trees.length / FLOATS;
    const byChunk = new Map();
    for (let i = 0; i < n; i++) {
      const k = `${Math.floor(trees[i * FLOATS] / CHUNK)},${Math.floor(trees[i * FLOATS + 2] / CHUNK)}`;
      if (!byChunk.has(k)) byChunk.set(k, []);
      byChunk.get(k).push(i);
    }
    this.data = new Float32Array(trees.length);
    this.chunks = [];
    let o = 0;
    for (const [k, list] of byChunk) {
      const [cx, cz] = k.split(',').map(Number);
      const start = o;
      for (const i of list) { this.data.set(trees.subarray(i * FLOATS, (i + 1) * FLOATS), o * FLOATS); o++; }
      this.chunks.push({ x: (cx + 0.5) * CHUNK, z: (cz + 0.5) * CHUNK, a: start * FLOATS, b: o * FLOATS, n: list.length });
    }
    for (const L of this.lists || []) deferDestroy(device, L.buf);
    this.lists = [64, 2048, n].map((max, i) => {
      const cap = Math.min(max * 4, n);
      return { buf: device.createBuffer({ size: Math.max(1, cap) * FLOATS * 4, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST }), cpu: new Float32Array(cap * FLOATS), cap, count: 0, lod: i };
    });
    this.lastX = 1e9; this.lastZ = 1e9; this.lastFx = 0; this.lastFz = 0;
    this.r.shadowEpoch = (this.r.shadowEpoch || 0) + 1;
  }

  // The trees for a kept shadow map (src/gfx/shadowcache.js) round x, z, whichever way you face: the full trees, and in
  // the last cascade the next ring too, as drawShadow takes them.
  fillShadowSet(set, x, z, last) {
    const { device } = this.r;
    if (!set.cpu || set.cpu.length < this.data.length) {
      const old = set.buf;
      deferDestroy(device, old);
      set.cpu = new Float32Array(Math.max(FLOATS, this.data.length));
      set.buf = device.createBuffer({ size: set.cpu.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    }
    let o = 0;
    set.first = [0, 0]; set.n = [0, 0];
    for (let lod = 0; lod < (last ? 2 : 1); lod++) {
      set.first[lod] = o;
      for (const c of this.chunks) {
        const d = Math.hypot(c.x - x, c.z - z);
        if (lod === 0 ? d >= this.near : d < this.near || d >= this.mid) continue;
        set.cpu.set(this.data.subarray(c.a, c.b), o * FLOATS);
        o += c.n;
      }
      set.n[lod] = o - set.first[lod];
    }
    if (o) device.queue.writeBuffer(set.buf, 0, set.cpu, 0, o * FLOATS);
  }

  // Trees a to b of a kept set's mesh lod.
  drawShadowSet(sp, set, cutBG, lod, a, b) {
    if (b <= a) return;
    sp.setPipeline(this.pShadow);
    sp.setBindGroup(1, cutBG);
    sp.setVertexBuffer(0, this.VB);
    sp.setIndexBuffer(this.IB, 'uint32');
    sp.setVertexBuffer(1, set.buf);
    sp.drawIndexed(this.lods[lod].count, b - a, this.lods[lod].first, 0, set.first[lod] + a);
  }

  buildPipelines(layout, targets, depth, ms, staticVB, shDepth, bglShadow, bglShCut) {
    const { r } = this;
    const { device } = r;
    const at = (n) => `${this.names.indexOf(n)}u`;
    const code = (PINE + SNAG).replaceAll('PINE_LAYERu', at('pine')).replace('PINE_2u', at('pine_2')).replaceAll('BARK_LAYERu', at('pine_bark')).replace('BARK_2u', at('pine_bark_2'));
    // On a PC the trees go in twice: their depth, then their colour where it matched (the cut-out already done, so no
    // discard to keep the GPU from skipping what's hidden). A phone's GPU sorts what's hidden for itself.
    const twice = !this.lean;
    // And in a multisampled frame the depth pass gives a needle's edge a share of each pixel's samples (materials.js
    // cutMaskWGSL), which the colour pass's equal test then follows sample by sample: no stair of whole pixels along
    // every bough. (r.hardCut keeps the old all-or-nothing test, for comparing.)
    const soft = twice && r.msaa > 1 && !r.hardCut;
    const full = soft ? softDepth(code, r.msaa) : code;
    const mod = r.shader(twice ? full.replace('if (tex.a < mix(0.5, 0.14, smoothstep(14.0, 90.0, dist))) { discard; }', '') : code);
    const buffers = [...staticVB, INSTANCE];
    const prim = { topology: 'triangle-list', cullMode: 'none' };
    this.pMain = device.createRenderPipeline({
      layout: layout(r.bgl0, r.bglStatic),
      vertex: { module: mod, entryPoint: 'vs', buffers },
      fragment: { module: mod, entryPoint: 'fs', targets },
      primitive: prim,
      depthStencil: twice ? depth(false, 'equal') : depth(), multisample: ms,
    });
    this.pDepth = twice ? device.createRenderPipeline({
      layout: layout(r.bgl0, r.bglStatic),
      vertex: { module: mod, entryPoint: 'vs', buffers },
      fragment: { module: mod, entryPoint: 'fsDepth', targets: targets.map((t) => ({ ...t, writeMask: 0 })) },
      primitive: prim,
      depthStencil: depth(), multisample: ms,
    }) : null;
    // (And the old way, in one go, for measuring the two against each other: bm.renderer.pines.once = true.)
    const one = twice ? r.shader(code) : mod;
    this.pOnce = twice ? device.createRenderPipeline({
      layout: layout(r.bgl0, r.bglStatic),
      vertex: { module: one, entryPoint: 'vs', buffers },
      fragment: { module: one, entryPoint: 'fs', targets },
      primitive: prim, depthStencil: depth(), multisample: ms,
    }) : this.pMain;
    const sh = device.createShaderModule({ code: (SHADOW_PINE + SNAG).replaceAll('PINE_LAYERu', at('pine')) });
    this.pShadow = device.createRenderPipeline({
      layout: layout(bglShadow, bglShCut),
      vertex: { module: sh, entryPoint: 'vsPine', buffers },
      fragment: { module: sh, entryPoint: 'fsCut', targets: [] },
      primitive: { cullMode: 'none' }, depthStencil: shDepth,
    });
  }

  // What's near what, again, if the camera's gone anywhere or turned far enough.
  update(cam, aspect, tanHalf) {
    const moved = Math.hypot(cam.x - this.lastX, cam.z - this.lastZ) > 2;
    const fl = Math.hypot(cam.fx, cam.fz) || 1, fx = cam.fx / fl, fz = cam.fz / fl;
    if (!moved && fx * this.lastFx + fz * this.lastFz > 0.992) return;
    this.lastX = cam.x; this.lastZ = cam.z; this.lastFx = fx; this.lastFz = fz;
    const [L0, L1, L2] = this.lists;
    L0.count = L1.count = L2.count = 0;
    const halfAngle = Math.atan(tanHalf * aspect) + 0.2;
    const steep = Math.abs(cam.fy) > 0.5;
    const put = (L, c) => {
      if (L.count + c.n > L.cap) return;
      L.cpu.set(this.data.subarray(c.a, c.b), L.count * FLOATS);
      L.count += c.n;
    };
    for (const c of this.chunks) {
      const dx = c.x - cam.x, dz = c.z - cam.z, d = Math.hypot(dx, dz);
      if (d > this.far) continue;
      if (d < this.near && !this.lean) { put(L0, c); continue; }
      if (d < this.mid) { put(L1, c); continue; }
      // (The near two throw shadows behind you. These throw none, so only what's in view goes.)
      if (!steep) {
        const off = Math.acos(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / d)));
        if (off > halfAngle + Math.asin(Math.min(1, 24 / d))) continue;
      }
      put(L2, c);
    }
    const q = this.r.device.queue;
    for (const L of this.lists) if (L.count) q.writeBuffer(L.buf, 0, L.cpu, 0, L.count * FLOATS);
  }

  draw(mp) {
    mp.setVertexBuffer(0, this.VB);
    mp.setIndexBuffer(this.IB, 'uint32');
    for (const p of this.pDepth && !this.once ? [this.pDepth, this.pMain] : [this.pOnce]) {
      mp.setPipeline(p);
      for (const L of this.lists) {
        if (!L.count) continue;
        mp.setVertexBuffer(1, L.buf);
        mp.drawIndexed(this.lods[L.lod].count, L.count, this.lods[L.lod].first);
      }
    }
  }

  // The near cascades take the full trees that fall in them; the last takes the next ring as well. (On a phone, only that ring, in the last.)
  drawShadow(sp, c, last, cutBG) {
    if (this.lean && !last) return;
    sp.setPipeline(this.pShadow);
    sp.setBindGroup(1, cutBG);
    sp.setVertexBuffer(0, this.VB);
    sp.setIndexBuffer(this.IB, 'uint32');
    const lists = last ? this.lists.slice(0, 2) : this.lists.slice(0, 1);
    for (const L of lists) {
      if (!L.count) continue;
      sp.setVertexBuffer(1, L.buf);
      sp.drawIndexed(this.lods[L.lod].count, L.count, this.lods[L.lod].first);
    }
  }
}
