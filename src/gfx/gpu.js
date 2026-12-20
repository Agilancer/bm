// Getting the most out of whatever GPU is there: the high-performance adapter, every limit and useful
// feature it offers, and a quality tier picked from what it is.
import { PhoneMemory } from './phone-memory.js';
import { lanes } from '../core/files.js';
import { FreshViews, bypassFresh, wantFreshViews } from './freshviews.js';

const WANTED_FEATURES = [
  'rg11b10ufloat-renderable', 'float32-filterable', 'timestamp-query', 'indirect-first-instance',
  'texture-compression-bc', 'texture-compression-astc', 'texture-compression-etc2', 'shader-f16',
];

export const TIERS = {
  ultra: { name: 'Ultra', scaleMax: 1.0, shadowSize: 4096, cascades: 3, msaa: 4, grassSpacing: 0.062, grassRadius: 58, grassCap: 1400000, particles: 400000, ao: true, shafts: true, pom: 1, texScale: 1, terrainN: 512, bloom: 6, sim: 120, aniso: 8, lights: 12, bloodSize: 1536, emit: 1 },
  high: { name: 'High', scaleMax: 1.0, shadowSize: 2048, cascades: 3, msaa: 4, grassSpacing: 0.1, grassRadius: 42, grassCap: 400000, particles: 150000, ao: true, shafts: true, pom: 0.5, texScale: 1, terrainN: 384, bloom: 5, sim: 120, aniso: 8, lights: 12, bloodSize: 1536, emit: 1 },
  // A PC whose GPU is on the processor (most laptops, as the browser uses them) has no memory of its own: every picture the
  // game puts on it comes out of the computer's RAM. At Ultra and High that was some 6 GB on top of the page's 2 (an AMD
  // processor's GPU, November 2026), and a laptop's browser closed the game as it came in. So: High, with every picture half
  // a side, a quarter of the memory, and a little less grass. Also the Medium setting.
  medium: { name: 'Medium', scaleMax: 1.0, shadowSize: 2048, cascades: 3, msaa: 4, grassSpacing: 0.12, grassRadius: 38, grassCap: 260000, particles: 100000, ao: true, shafts: true, pom: 0.5, texScale: 0.5, terrainN: 384, bloom: 5, sim: 120, aniso: 8, lights: 12, bloodSize: 1536, emit: 1 },
  // A phone has a fraction of a PC's GPU, and loses more of it to heat within minutes. So: a set number of pixels whatever
  // the screen (the browser stretches them, which costs nothing), the shaders' LEAN paths, and few passes, which a tiled
  // GPU pays dearly for. Also the Low setting on a PC.
  // Start without MSAA: dropping it after warmup rebuilds pipelines, shadows,
  // particles and grass while the original GPU resources are still resident.
  mobile: { name: 'Mobile', lean: true, scaleMax: 1.0, maxPixels: 750000, shadowSize: 1024, cascades: 2, splits: [20, 80, 80], msaa: 1, grassSpacing: 0.2, grassRadius: 20, grassCap: 16000, particles: 18000, ao: false, shafts: false, pom: 0, texScale: 0.25, mapScale: 0.5, texCap: 256, texCapNear: 512, terrainN: 128, bloom: 3, sim: 90, aniso: 2, lights: 2, bloodSize: 1024, emit: 0.4,
    // (How much of what streams in near Phobos a phone holds at once: the city's cells built from near (src/gfx/phobos-near.js),
    // its street crowd (src/gfx/folk.js), and the monsters' models, coloured skins, weapons and rigs (src/gfx/tripo-slots.js,
    // src/sim/tripo.js). A PC's tiers have none of these, and keep what they always did.)
    phobosKeep: 6, folkCrowd: 6, tripoModels: 4, tripoSkins: 5, tripoProps: 6, tripoRigs: 6 },
};

// (On a phone, a model's picture is at most texCap a side, 256: the crowds, the beasts, the townsfolk, the heroes. Those seen
// close, Lisandra and your own body, texCapNear: 512. At 512 the lot was 120 MB of an iPhone's memory, which counts the GPU's.)
// A phone's tier made lighter still, for one whose browser has closed the game for want of memory (src/core/lastrun.js):
// level 1 and up, no model's picture over 192 a side (256 close; their normals half that); level 2, 160 (192 close). (Never
// sharper close than the level before this pass had them all: 256, then 192.)
// Level 2, for one closed again after that: smaller still, and less of everything the GPU holds or draws that isn't the
// game itself: a quarter fewer pixels, shadows a quarter the size, half the grass and the sparks.
// And at either level, less of what streams in round Phobos: fewer of the city's cells kept built from near, fewer of its
// street crowd, and fewer monsters' models, skins, weapons and rigs kept (src/gfx/phobos-near.js, src/gfx/folk.js,
// src/gfx/tripo-slots.js, src/sim/tripo.js). An iPhone's browser closed the game there, December 2026.
export function lighten(tier, level) {
  if (level <= 0) return tier;
  const near = (n) => Math.min(tier.texCapNear || tier.texCap || n, n);
  const cap = (k, n) => Math.min(tier[k] || n, n);
  const streams = { tripoModels: cap('tripoModels', 3), tripoSkins: cap('tripoSkins', 4), tripoProps: cap('tripoProps', 4), tripoRigs: cap('tripoRigs', 4) };
  if (level === 1) return { ...tier, texCap: Math.min(tier.texCap || 192, 192), texCapNear: near(256), phobosKeep: cap('phobosKeep', 4), folkCrowd: cap('folkCrowd', 4), ...streams };
  return { ...tier, texCap: Math.min(tier.texCap || 160, 160), texCapNear: near(192), shadowSize: Math.min(tier.shadowSize, 512), maxPixels: Math.round((tier.maxPixels || 750000) * 0.75),
    grassCap: Math.round(tier.grassCap / 2), particles: Math.round(tier.particles / 2), bloodSize: Math.min(tier.bloodSize, 512),
    phobosKeep: cap('phobosKeep', 3), folkCrowd: cap('folkCrowd', 2), ...streams };
}

// The PC tiers by what they ask of memory: Ultra and High the same pictures, Medium a quarter of them, Low less again.
const BY_MEMORY = { ultra: 0, high: 0, medium: 1, mobile: 2 };

// A PC's tier made lighter for one whose browser closed the game, or lost its GPU, soon after it loaded
// (src/core/lastrun.js): a step a level, Ultra or High to Medium, Medium to Low.
export function lighterPC(name, level) {
  const was = BY_MEMORY[name] ?? 0, r = Math.min(2, was + Math.max(0, level || 0));
  return r === was ? name : r >= 2 ? 'mobile' : 'medium';
}

// The GPU's name, which WebGPU won't give but WebGL will: "ANGLE (AMD, AMD Radeon(TM) Graphics (0x0000164E) Direct3D11 ...)".
// (On Windows the browser draws both with the same GPU.) '' if it can't be had.
export function gpuName() {
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  } catch { return ''; }
}

// Whether the GPU is on the processor and shares the computer's memory: Intel's (but its Arc cards, A770, B580), AMD's that
// aren't a Radeon RX or Pro card ("Radeon(TM) Graphics", "Radeon 780M", "Vega 8"), Apple's, a phone maker's, and the
// software ones. Without a name, by the vendor and architecture WebGPU gives, which can't tell AMD's apart: a card, then.
export function sharesMemory(name = '', info = {}) {
  const n = name.toLowerCase();
  if (n) {
    if (/nvidia|geforce|quadro|tesla/.test(n)) return false;
    if (/radeon.*\b(rx|pro|vii|r9|r7)\b|firepro/.test(n)) return false;
    if (/\barc\b.*\b[ab]\d{3}\b/.test(n)) return false;
    return /intel|radeon|vega|apple|adreno|qualcomm|mali|powervr|microsoft basic|swiftshader|llvmpipe/.test(n);
  }
  const v = (info.vendor || '').toLowerCase(), a = (info.architecture || '').toLowerCase();
  if (v.includes('intel')) return !a.includes('hpg');
  return /apple|qualcomm|arm|imagination|microsoft|google/.test(v);
}

// A laptop's own graphics card: "NVIDIA GeForce RTX 4060 Laptop GPU", a Max-Q, AMD's "Radeon RX 6800M". Most have 4 to 8 GB,
// and the game at Ultra filled 6 GB of a desktop card's.
export const laptopCard = (name = '') => /laptop gpu|max-q|\brx\s*\d{4}m\b/i.test(name);

// The tier Auto picks: Ultra on a card of NVIDIA's or AMD's, High on any other GPU with memory of its own; Medium on a
// laptop's card, on a computer with 8 GB of RAM or less, and on a GPU that shares the computer's memory, where 8 GB or less
// is Low. Low on any PC with 4 GB or less. mem: GB of RAM, as navigator.deviceMemory has it (0 when the browser won't say).
// light: how many steps lighter (lighterPC).
export function autoTier({ mobile = false, shared = false, discrete = false, laptop = false, mem = 0, light = 0 } = {}) {
  if (mobile) return 'mobile';
  if (mem && mem <= 4) return 'mobile';
  const small = mem && mem <= 8;
  return lighterPC(shared ? (small ? 'mobile' : 'medium') : laptop || small ? 'medium' : discrete ? 'ultra' : 'high', light);
}

// iPadOS with a desktop user agent may report mobile=false. Test for Apple touch devices first.
export function isIOS(nav = navigator) {
  return /iPhone|iPad|iPod/i.test(nav.userAgent) || (nav.maxTouchPoints > 1 && /Macintosh/.test(nav.userAgent));
}

export function isMobileDevice(nav = navigator) {
  return isIOS(nav) || (nav.userAgentData?.mobile ?? /Android|Mobile/i.test(nav.userAgent));
}

// A saved desktop preset bypasses all of the phone's memory limits, including compressed
// textures. Keep the preference for other devices, but never allocate a PC tier on iOS.
// Leave her close-up textures alone on a first run. Reserve space for the compositor,
// in-flight work and streaming even before the first unclean exit.
export function iosTier(light = 0) {
  light = Math.min(2, Math.max(0, Math.floor(light || 0)));
  const tier = lighten(TIERS.mobile, light);
  // Reserve headroom for travel even before the first unclean exit. The six
  // resident world arrays use 7/8 of the former width and height at launch.
  // Keep character detail, text and the view model independent of this.
  return { ...tier, maxPixels: Math.min(tier.maxPixels, 600000 - light * 100000),
    farSize: [768, 640, 512][light], worldScale: [7 / 32, 3 / 16, 5 / 32][light],
    shadowSize: Math.min(tier.shadowSize, light ? 512 : 768), bloodSize: 512,
    // At a corner all four blocks can be within reach. Reduce the
    // distance on retries, keeping the doors at that corner accessible.
    phobosKeep: 4, phobosRadius: [36, 32, 28][light], tripoModels: Math.min(tier.tripoModels, 3) };
}

// Auto steps down on a PC after a crash
// (src/core/lastrun.js). iOS always uses the mobile memory limits.
export async function initGPU(tierOverride = 'auto', { light = 0 } = {}) {
  if (!navigator.gpu) throw new Error('This browser has no WebGPU.');
  // (?soft=1, for tests: the browser's software GPU, which on a PC is the one that reads a phone's ASTC: src/gfx/astc.js.)
  const soft = new URLSearchParams(globalThis.location?.search || '').has('soft');
  let adapter = await navigator.gpu.requestAdapter(soft ? { forceFallbackAdapter: true } : { powerPreference: 'high-performance' });
  if (!adapter) adapter = await navigator.gpu.requestAdapter();
  if (!adapter) throw new Error('No WebGPU adapter is available.');
  const requiredFeatures = WANTED_FEATURES.filter((f) => adapter.features.has(f));
  const requiredLimits = {};
  for (const key in adapter.limits) {
    const v = adapter.limits[key];
    if (typeof v === 'number') requiredLimits[key] = v;
  }
  let device;
  try {
    device = await adapter.requestDevice({ requiredFeatures, requiredLimits });
  } catch (e) {
    device = await adapter.requestDevice({ requiredFeatures });
  }
  // (Before anything's made on it: WebKit's views made again now and then, src/gfx/freshviews.js.)
  const fresh = wantFreshViews() ? new FreshViews(device) : null;
  const info = adapter.info || {};
  const vendor = (info.vendor || '').toLowerCase();
  const mobile = isMobileDevice();
  // WebGPU won't say whether a GPU is integrated, but its name does (gpuName). Start high on a card, and let the renderer
  // step down at runtime when the timings say so (Renderer.demote); on a GPU that shares the computer's memory, start where
  // its pictures fit in that memory (autoTier).
  const name = mobile ? '' : gpuName();
  const shared = !mobile && sharesMemory(name, info);
  const discrete = !shared && /nvidia|amd|ati/.test(vendor);
  const laptop = !shared && laptopCard(name);
  const mem = Number(navigator.deviceMemory) || 0;
  // The Graphics setting can name a tier outright.
  const picked = autoTier({ mobile, shared, discrete, laptop, mem });
  const ios = isIOS();
  const tierName = ios ? 'mobile' : TIERS[tierOverride] ? tierOverride : autoTier({ mobile, shared, discrete, laptop, mem, light: mobile ? 0 : light });
  return {
    adapter, device, info, mobile, ios, tierName, name, shared, laptop, mem, fresh,
    memory: ios ? new PhoneMemory(device, light) : null,
    // (Lighter than Auto would have picked, for the browser's closing the game last time: said on the title, src/main.js.)
    lightened: tierName !== picked && !TIERS[tierOverride],
    tier: ios ? iosTier(light) : { ...TIERS[tierName] },
    format: navigator.gpu.getPreferredCanvasFormat(),
    hdrFormat: device.features.has('rg11b10ufloat-renderable') ? 'rg11b10ufloat' : 'rgba16float',
    timestamps: device.features.has('timestamp-query'),
  };
}

// A compute pipeline that writes mips for a 2D array texture, one layer at a time, as render passes so it
// works for every 8-bit format including sRGB.
export class MipGen {
  constructor(device) {
    this.device = device;
    this.module = device.createShaderModule({ code: `
      @group(0) @binding(0) var src: texture_2d<f32>;
      @group(0) @binding(1) var smp: sampler;
      struct V { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
      @vertex fn vs(@builtin(vertex_index) i: u32) -> V {
        var p = array<vec2f, 3>(vec2f(-1, -1), vec2f(3, -1), vec2f(-1, 3));
        var o: V; o.pos = vec4f(p[i], 0, 1); o.uv = vec2f(p[i].x * 0.5 + 0.5, 0.5 - p[i].y * 0.5); return o;
      }
      @fragment fn fs(v: V) -> @location(0) vec4f { return textureSampleLevel(src, smp, v.uv, 0); }
    ` });
    this.sampler = device.createSampler({ minFilter: 'linear', magFilter: 'linear' });
    this.pipelines = new Map();
  }

  pipeline(format) {
    if (!this.pipelines.has(format)) {
      this.pipelines.set(format, this.device.createRenderPipeline({
        layout: 'auto',
        vertex: { module: this.module, entryPoint: 'vs' },
        fragment: { module: this.module, entryPoint: 'fs', targets: [{ format }] },
        primitive: { topology: 'triangle-list' },
      }));
    }
    return this.pipelines.get(format);
  }

  // (Its views and bind groups are a mip's, used once: never stood in for, src/gfx/freshviews.js bypassFresh.)
  generate(texture, format, layers, mipCount, encoder, firstLayer = 0) {
    bypassFresh(() => this.mips(texture, format, layers, mipCount, encoder, firstLayer));
  }

  mips(texture, format, layers, mipCount, encoder, firstLayer) {
    const pipe = this.pipeline(format);
    for (let layer = firstLayer; layer < firstLayer + layers; layer++) {
      for (let mip = 1; mip < mipCount; mip++) {
        const src = texture.createView({ dimension: '2d', baseMipLevel: mip - 1, mipLevelCount: 1, baseArrayLayer: layer, arrayLayerCount: 1 });
        const dst = texture.createView({ dimension: '2d', baseMipLevel: mip, mipLevelCount: 1, baseArrayLayer: layer, arrayLayerCount: 1 });
        const bg = this.device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: src }, { binding: 1, resource: this.sampler }] });
        const pass = encoder.beginRenderPass({ colorAttachments: [{ view: dst, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] });
        pass.setPipeline(pipe);
        pass.setBindGroup(0, bg);
        pass.draw(3);
        pass.end();
      }
    }
  }
}

export const mipCountFor = (w, h) => Math.floor(Math.log2(Math.max(w, h))) + 1;

// Both ordinary maps and dyed skins transfer ownership of the bitmap here.
// Failures can be retried, so release a partially uploaded texture too.
export async function uploadModelBitmap({ device, mip, astc }, bmp, format, pack = true) {
  const mips = mipCountFor(bmp.width, bmp.height);
  let tex;
  try {
    try {
      tex = device.createTexture({ size: [bmp.width, bmp.height], format, mipLevelCount: mips,
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
      device.queue.copyExternalImageToTexture({ source: bmp }, { texture: tex, premultipliedAlpha: false }, [bmp.width, bmp.height]);
    } finally { bmp.close(); }
    const enc = device.createCommandEncoder();
    mip.generate(tex, format, 1, mips, enc);
    device.queue.submit([enc.finish()]);
    if (pack && astc.on) return await astc.pack(tex);
    await device.queue.onSubmittedWorkDone?.();
    return tex;
  } catch (e) { tex?.destroy(); throw e; }
}

// Decode, upload and release each layer before its lane takes the next. Worker count does not bound asynchronous image
// decodes; queuing the whole manifest exhausts iOS memory. So `run` (src/core/files.js lanes) says how many layers are in
// hand at once, across however many arrays share it: one lane, the default, is one layer at a time, in order.
// packer (src/gfx/astc.js), on a phone: the array packed to ASTC, a layer at a time as it comes (each drawn with its mips in
// a plain texture of its own, packed into its layer, and let go), so the whole plain array is never held.
export async function loadTextureArray(device, mipgen, names, decode, format, run = lanes(1), packer = null) {
  let tex, w, h, mips, packing = false, failed = false;
  if (packer) await packer.ready;   // (its check done: it may have turned itself off)
  const layerIn = async (layer) => {
    if (failed) return;
    const bmp = await decode(names[layer]);
    let plain = null;
    try {
      if (failed) return;   // (another layer failed while this one was decoding)
      if (!tex) {
        w = bmp.width; h = bmp.height; mips = mipCountFor(w, h);
        packing = !!packer?.fits(format, w, h);
        if (packer?.on && !packing) packer.stats.kept += names.length;   // (a side not a whole number of blocks: plain)
        tex = packing ? packer.target(w, h, names.length, mips, format) : device.createTexture({ size: [w, h, names.length], format, mipLevelCount: mips,
          usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
      }
      if (bmp.width !== w || bmp.height !== h) throw new Error(`Texture layer size mismatch: ${names[layer]}`);
      if (packing) plain = device.createTexture({ size: [w, h, 1], format, mipLevelCount: mips, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
      device.queue.copyExternalImageToTexture({ source: bmp }, { texture: plain || tex, origin: [0, 0, plain ? 0 : layer], premultipliedAlpha: false }, [w, h]);
    } catch (e) { plain?.destroy(); throw e; } finally { bmp.close(); }
    const enc = device.createCommandEncoder();
    let spent;
    try {
      mipgen.generate(plain || tex, format, 1, mips, enc, plain ? 0 : layer);
      ({ spent } = plain ? packer.encode(enc, plain, tex, 0, layer, 1) : { spent: [] });
      device.queue.submit([enc.finish()]);
    } catch (e) { plain?.destroy(); throw e; }
    // Bound GPU staging memory as well as decoded bitmaps.
    await device.queue.onSubmittedWorkDone();
    // (The plain layer and the packing's buffers let go once the GPU's through with them.)
    for (const b of spent) b.destroy();
    if (plain) { packer.count(plain, 1); plain.destroy(); }
  };
  // Every layer is seen through, or let go, before a failure is passed on: none is left writing to a texture that's gone.
  const ends = await Promise.allSettled(names.map((_, layer) => run(() => layerIn(layer)).catch((error) => { failed = true; throw error; })));
  const bad = ends.find((e) => e.status === 'rejected');
  if (bad) { tex?.destroy(); throw bad.reason; }
  return tex;
}

// (cap: no side of what comes back is longer than this, whatever scale says. 0: no cap. step: each side a whole number of
// these, as ASTC's 4x4 blocks need (src/gfx/astc.js): rounded to the nearest, a picture's UVs don't mind a pixel or two.)
export function scaledSize(width, height, scale, cap = 0, step = 1) {
  if (cap) scale = Math.min(scale, cap / Math.max(width, height));
  scale = Math.min(scale, 1);
  const side = (n) => Math.max(step, Math.round(n * scale / step) * step);
  return [side(width), side(height)];
}

// size: the [width, height] of the picture this is a smaller copy of (src/gfx/lean-pictures.js), which what comes back is
// sized from: the size it would have been, decoded from the original. A copy smaller than that is an error (one kept from
// before, say), so the original is decoded instead, not the copy blown up. A copy is shrunk the rest of the way in halves:
// Chrome's own shrink drops pixels unfiltered past a half (grain, and a checkered shimmer on a fine pattern), and a half at
// a time comes out near a proper filter (at a phone's 128 or 256, 4 to 7 dB nearer a Lanczos from the original), for some
// 3 to 5 ms a picture. (Not the originals: their halves would be 16 and 4 MB more beside the 64 of a 4096 picture.)
export async function decodeScaledBitmap(blob, scale, cap = 0, step = 1, size = null) {
  const opts = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
  const bmp = await createImageBitmap(blob, opts);
  const [w, h] = scaledSize(...(size || [bmp.width, bmp.height]), scale, cap, step);
  if (w === bmp.width && h === bmp.height) return bmp;
  if (size && (bmp.width < w || bmp.height < h)) { bmp.close(); throw new Error(`a copy ${bmp.width}x${bmp.height}, for ${w}x${h}`); }
  // Some decoders accept resize options but hand back a full-size bitmap.
  // Never put that into the half-size loop again or upload it at full size.
  const resized = async (src, width, height) => {
    const out = await createImageBitmap(src, { ...opts, resizeWidth: width, resizeHeight: height, resizeQuality: 'high' });
    if (out.width === width && out.height === height) return out;
    out.close();
    const target = new OffscreenCanvas(width, height);
    try {
      target.getContext('2d').drawImage(src, 0, 0, width, height);
      return target.transferToImageBitmap();
    } finally { target.width = target.height = 0; }
  };
  let src = bmp;
  try {
    if (size) {
      while (src.width >= 2 * w && src.height >= 2 * h) {
        const half = await resized(src, Math.round(src.width / 2), Math.round(src.height / 2));
        if (src !== bmp) src.close();
        src = half;
      }
      if (src.width === w && src.height === h) { const done = src; src = bmp; return done; }
    }
    // Resize the decoded pixels instead of decoding the compressed source twice.
    return await resized(src, w, h);
  } finally { bmp.close(); if (src !== bmp) src.close(); }
}

// Build a texture array from decoded bitmaps.
export function textureArrayFromBitmaps(device, mipgen, bitmaps, format) {
  const w = bitmaps[0].width, h = bitmaps[0].height;
  const mips = mipCountFor(w, h);
  const tex = device.createTexture({
    size: [w, h, bitmaps.length], format, mipLevelCount: mips,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  });
  bitmaps.forEach((bmp, layer) => {
    device.queue.copyExternalImageToTexture({ source: bmp, flipY: false }, { texture: tex, origin: [0, 0, layer], premultipliedAlpha: false }, [w, h]);
    bmp.close();
  });
  const enc = device.createCommandEncoder();
  mipgen.generate(tex, format, bitmaps.length, mips, enc);
  device.queue.submit([enc.finish()]);
  return tex;
}

// A buffer holding `data`. Written with the queue, not mapped as it's made: the browser keeps the memory a mapped buffer was
// filled through for the next one, as big as the biggest ever made (a 64 MB buffer left 68 MB held in both the page and the
// GPU's process for good, measured in Chrome, November 2026; the same bytes through writeBuffer left 8).
const WRITE_AT_MOST = 4 << 20;
export function makeBuffer(device, data, usage) {
  const size = (data.byteLength + 3) & ~3;
  const buf = device.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST });
  if (!data.byteLength) return buf;
  // (A few megabytes at a time: what a write is carried over in is kept by the browser too, as big as the biggest write.)
  const whole = data.byteLength === size ? size : size - 4;
  for (let at = 0; at < whole; at += WRITE_AT_MOST) device.queue.writeBuffer(buf, at, data.buffer, data.byteOffset + at, Math.min(WRITE_AT_MOST, whole - at));
  if (whole !== size) {
    // (A length that isn't a multiple of four bytes: its whole words above, then its last few in a word of their own.)
    const tail = new Uint8Array(4);
    tail.set(new Uint8Array(data.buffer, data.byteOffset + whole, data.byteLength - whole));
    device.queue.writeBuffer(buf, whole, tail);
  }
  return buf;
}


/** GPU buffers and textures given back once the GPU has done with every frame sent so far (a frame being drawn has sent
 * its work before any callback can run, so that's this one too). Nulls and repeats are passed over. It replaces the guessed
 * waits, half a second and more, that held two of everything on a phone for as long; and destroying at once, from a
 * callback that might run between a frame's recording and its sending, which the GPU refuses. */
export function deferDestroy(device, ...things) {
  const list = [...new Set(things.flat().filter((t) => t && typeof t.destroy === 'function'))];
  if (!list.length) return;
  const go = () => { for (const t of list) { try { t.destroy(); } catch { /* already gone */ } } };
  const q = device?.queue;
  if (q?.onSubmittedWorkDone) q.onSubmittedWorkDone().then(go, go);
  else setTimeout(go, 500);
}
