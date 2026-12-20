// Exercise live game code and the actual lair files with a counting GPU.
// No claim about Safari's process footprint or its internal allocations.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { MiB, PhoneMemory, textureBytes } from '../src/gfx/phone-memory.js';
import { Renderer } from '../src/gfx/renderer.js';
import { sides } from './image-dimensions.mjs';
import { LeanPictures } from '../src/gfx/lean-pictures.js';
import { iosTier, decodeScaledBitmap } from '../src/gfx/gpu.js';
import { TripoSlots } from '../src/gfx/tripo-slots.js';
import { TripoWorld, TripoEmpty, keepRigs } from '../src/sim/tripo.js';
import { ARMS, TRIPO_BASE, TRIPO_SLOTS, withVariants } from '../src/core/tripo-monsters.js';
import { C, C_HERO, H, CHARS_START, C_SIZE, SNAP_FLOATS } from '../src/core/layout.js';
import { lanes } from '../src/core/files.js';

function makeDevice() {
  const resource = () => ({ destroy() { this.dead = true; }, createView() { assert.ok(!this.dead); return {}; } });
  return {
    createBuffer: resource,
    createTexture: ({ size }) => ({ ...resource(), width: size[0], height: size[1] }),
    createBindGroup: () => ({}),
    createCommandEncoder: () => ({ finish() {} }),
    queue: { writeBuffer() {}, copyExternalImageToTexture() {}, submit() {}, async onSubmittedWorkDone() {} },
  };
}

test('the iPhone budget counts texture levels, array layers, compression, buffers, reservations and explicit retirement once', () => {
  const d = makeDevice(), m = new PhoneMemory(d);
  const b = d.createBuffer({ size: 20 * MiB });
  const t = d.createTexture({ size: [4, 4, 3], format: 'rgba16float', mipLevelCount: 3 });
  assert.equal(m.live, 20 * MiB + (16 + 4 + 1) * 8 * 3);
  assert.equal(textureBytes({ size: { width: 8, height: 8 }, mipLevelCount: 4, format: 'astc-4x4-unorm' }), (4 + 1 + 1 + 1) * 16);
  assert.equal(textureBytes({ size: [32, 64], sampleCount: 4, format: 'depth24plus' }), 32 * 64 * 4 * 4);
  assert.ok(!m.fits(m.limit - 20 * MiB));
  t.destroy(); t.destroy();
  assert.ok(m.fits(m.limit - 20 * MiB));
  m.reserved = MiB;
  assert.ok(!m.fits(m.limit - 20 * MiB));
  assert.ok(m.fits(m.limit - 22 * MiB));
  assert.ok(!m.canPrefetch(m.limit - 22 * MiB));
  b.destroy();
  assert.equal(m.live, 0);
  assert.equal(m.snapshot().peakMiB, 21);
  assert.ok(new PhoneMemory(makeDevice(), 2).limit < new PhoneMemory(makeDevice(), 1).limit);
});

const file = path => readFileSync(new URL('../' + path, import.meta.url));
const json = path => JSON.parse(file(path));
function fixture(t, count, roster, palettes) {
  const device = makeDevice(), memory = new PhoneMemory(device, 1);
  const r = Object.assign(Object.create(Renderer.prototype), {
    device, gpu: { memory, ios: true }, tier: iosTier(1), chars: [], props: [], gashVersions: [],
    modelPicture: lanes(1), mip: { generate() {} }, astc: { ready: Promise.resolve(), on: false, pack: async tex => tex },
    leanPics: { ahead() {}, async forScale(blob, scale) { return { blob, scale }; } },
  });
  t.mock.method(globalThis, 'fetch', async path => ({
    ok: true, json: async () => json(path), arrayBuffer: async () => Uint8Array.from(file(path)).buffer,
  }));
  const slots = new TripoSlots(r, '', roster, palettes, 0, count);
  slots.reserveProps();
  return { slots, r, memory, snap: new Float32Array(SNAP_FLOATS) };
}

test('a nearby Tripo slot waits for city streaming and is reconsidered from the next snapshot', async t => {
  const { slots, r, memory, snap } = fixture(t, 1, { wolf: {} }, {});
  const jobs = [];
  slots.instance = async id => { jobs.push(id); return [{ tripo: id }]; };
  snap[CHARS_START + C.ACTIVE] = snap[CHARS_START + C.MODEL] = 1;
  r.phobosNear = { waiting: true, deferModels: true };
  slots.sync(snap);
  await slots.line;
  assert.equal(memory.reserved, 0);
  assert.deepEqual(jobs, []);
  r.phobosNear.deferModels = false;  // A slow city worker must not starve the nearby wolf.
  slots.sync(snap);
  await slots.line;
  assert.deepEqual(jobs, ['wolf']);
  assert.equal(r.chars[0].tripo, 'wolf');
});

test('over budget, a distant request waits, a nearby one takes priority and a stale result is retired', async t => {
  const { slots, r, memory, snap } = fixture(t, 2, { a: {}, b: {} }, {});
  const far = CHARS_START, near = far + C_SIZE;
  snap[far + C.ACTIVE] = snap[far + C.MODEL] = 1;
  snap[far + C.X] = 90;
  const held = r.device.createBuffer({ size: memory.limit - MiB });
  const jobs = [];
  slots.instance = (id) => new Promise(done => jobs.push({ id, done }));
  slots.sync(snap);
  assert.equal(slots.waiting, 1);
  assert.equal(jobs.length, 0);
  snap[near + C.ACTIVE] = 1;
  snap[near + C.MODEL] = 2;
  slots.sync(snap);
  await new Promise(ok => setImmediate(ok));
  assert.equal(jobs[0].id, 'b');
  assert.ok(memory.reserved > 0);
  held.destroy();
  for (let i = 0; i < 30; i++) slots.sync(snap);
  assert.equal(jobs.length, 1);
  snap[near + C.ACTIVE] = 0;
  slots.sync(snap);
  const outBuf = r.device.createBuffer({ size: 2048 });
  jobs[0].done([{ tripo: 'b', outBuf }]);
  await slots.line;
  assert.ok(outBuf.dead && r.chars[1].pending);
  assert.equal(memory.reserved, 0);
  slots.sync(snap);
  await new Promise(ok => setImmediate(ok));
  assert.equal(jobs[1].id, 'a');
  jobs[1].done([{ tripo: 'a' }]);
  await slots.line;
  assert.equal(r.chars[0].tripo, 'a');
  snap[far + C.ACTIVE] = 0;
  slots.sync(snap);
  snap[far + C.ACTIVE] = 1;
  snap[far + C.X] = 202;
  snap[far + C_HERO + ARMS.URGENT] = 1;
  slots.sync(snap);
  await new Promise(ok => setImmediate(ok));
  assert.equal(jobs.length, 3, 'a boss or pursuer stays visible');
  jobs[2].done([{ tripo: 'a' }]);
  await slots.line;
});

test('iOS reuses nearby bodies across a brief boundary crossing but retires them immediately under pressure', async t => {
  const { slots, r, memory, snap } = fixture(t, 1, { a: {} }, {});
  snap[CHARS_START + C.ACTIVE] = snap[CHARS_START + C.MODEL] = 1;
  let loads = 0;
  slots.instance = async id => { loads++; return [{ tripo: id }]; };
  slots.sync(snap, 0);
  await slots.line;
  snap[CHARS_START + C.ACTIVE] = 0;
  slots.sync(snap, 100);
  snap[CHARS_START + C.ACTIVE] = 1;
  slots.sync(snap, 1300);
  await slots.line;
  assert.equal(loads, 1);
  assert.equal(r.chars[0].tripo, 'a');
  const held = r.device.createBuffer({ size: memory.limit });
  snap[CHARS_START + C.ACTIVE] = 0;
  slots.sync(snap, 1350);
  assert.ok(!slots.want[0] && r.chars[0].pending);
  held.destroy();
});

test('Sill Gibbets, Redoubt Gate, then away: the two distant knights wait, all ten load up close and no slot stays pinned', async t => {
  const roster = withVariants(json(TRIPO_BASE + 'roster.json')), palettes = json(TRIPO_BASE + 'palettes.json');
  const { slots, r, snap, memory } = fixture(t, TRIPO_SLOTS, roster, palettes);
  // Rig, mesh, hand grip, palette selection, upload and teardown use the game paths.
  // Stand in for native pixel decodes and the worker's canvas at their requested sizes.
  const old = new Map();
  const set = (key, val) => { old.set(key, Object.getOwnPropertyDescriptor(globalThis, key)); globalThis[key] = val; };
  t.after(() => {
    keepRigs(14);
    for (const [k, v] of old) { if (v) Object.defineProperty(globalThis, k, v); else delete globalThis[k]; }
  });
  set('GPUBufferUsage', { UNIFORM: 1, COPY_DST: 2, VERTEX: 4, STORAGE: 8, INDEX: 16 });
  set('GPUTextureUsage', { TEXTURE_BINDING: 1, COPY_DST: 2, RENDER_ATTACHMENT: 4 });
  // Read the real image headers, including the phone copies. Exercise the
  // renderer's scaling and mip sizes without allocating the native pixels.
  r.leanPics = new LeanPictures('', true, async (path, type) => type === 'json' ? json(path) : new Blob([file(path)]));
  set('createImageBitmap', async (src, opts) => {
    const [width, height] = src instanceof Blob ? sides(Buffer.from(await src.arrayBuffer())) : [opts.resizeWidth, opts.resizeHeight];
    return { width, height, close() {} };
  });
  set('Worker', class {
    async postMessage({ id, blob, cap, scale, step }) {
      try {
        const bmp = await decodeScaledBitmap(blob, scale, cap, step);
        this.onmessage({ data: { id, bmp } });
      } catch (e) { this.onmessage({ data: { id, error: e.message } }); }
    }
    terminate() {}
  });
  let seed = 12;
  t.mock.method(Math, 'random', () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const sim = { snapU: new Uint32Array(snap.buffer), time: 0, player: {}, knights: Array.from({ length: TRIPO_SLOTS }, (_, i) => new TripoEmpty(i)),
    world: { inside: () => false, height: () => 0 } };
  keepRigs(4, true);
  const world = new TripoWorld(sim, '', roster, palettes, 0, TRIPO_SLOTS);
  for (const l of world.lairs) if (['sill_gibbets', 'redoubt_gate'].includes(l.key)) l.locals = [...l.pick, ...l.pick];
  const visit = async (x, z) => {
    sim.player.x = snap[H.PX] = x;
    sim.player.z = snap[H.PZ] = z;
    sim.time += 2;
    world.step();
    for (let n = 0; n < 100 && world.loading.size; n++) await new Promise(ok => setImmediate(ok));
    assert.equal(world.loading.size, 0);
    sim.knights.forEach((k, i) => k.write(snap, CHARS_START + i * C_SIZE, sim));
    for (let n = 0; n < TRIPO_SLOTS + 1; n++) { slots.sync(snap); await slots.line; }
    await new Promise(ok => setImmediate(ok));
    const active = sim.knights.filter(k => !k.dead).length, resident = r.chars.filter(k => k.tripo).length;
    t.diagnostic(JSON.stringify({ x, z, active, resident, models: slots.models.size, skins: slots.skins.size, props: slots.props.size, gpuBytes: memory.live }));
    return [active, resident];
  };
  assert.deepEqual(await visit(9178, 190), [8, 8]);
  assert.deepEqual(await visit(9133, 212), [10, 8]);
  assert.equal(slots.waiting, 2);
  assert.deepEqual(await visit(9065, 243), [10, 10]);
  assert.ok(slots.props.size > 0);
  assert.ok(r.leanPics.used > 0 && !r.leanPics.missed);
  for (const img of await Promise.all(slots.skins.values())) assert.ok(img.width <= r.tier.texCap);
  assert.deepEqual(await visit(8540, 100), [0, 0]);
  assert.equal(slots.models.size + slots.skins.size + slots.props.size, 0);
  assert.ok(r.props.every(p => p.empty));
  assert.equal(memory.live, 0);
  assert.equal(memory.sources, 0);
});

test('the real palette worker caps an ignored resize and releases both canvases', async t => {
  const canvases = [], closed = [];
  const old = new Map();
  const set = (k, v) => { old.set(k, globalThis[k]); globalThis[k] = v; };
  t.after(() => { for (const [k, v] of old) { if (v === undefined) delete globalThis[k]; else globalThis[k] = v; } });
  const bitmap = (width, height) => ({ width, height, close() { closed.push(width); } });
  set('createImageBitmap', async () => bitmap(4096, 4096));
  set('OffscreenCanvas', class {
    constructor(w, h) { this.width = w; this.height = h; assert.ok(w <= 192 && h <= 192); canvases.push(this); }
    getContext() { return { drawImage() {}, getImageData: () => ({ data: new Uint8ClampedArray(4) }), putImageData() {} }; }
    transferToImageBitmap() { return bitmap(this.width, this.height); }
  });
  const { promise, resolve } = Promise.withResolvers();
  set('self', { postMessage: resolve });
  await import('../src/gfx/bake.worker.js');
  self.onmessage({ data: { id: 1, blob: {}, scale: 0.25, cap: 192, step: 4, pal: { sat: 0.25 } } });
  const { bmp, error } = await promise;
  assert.equal(error, undefined);
  assert.equal(bmp.width, 192);
  assert.deepEqual(closed, [4096, 4096, 192]);
  assert.equal(canvases.length, 2);
  assert.ok(canvases.every(c => c.width === 0 && c.height === 0));
});

test('a failed upload releases its bitmap and partial texture, and an OOM stops new work', async t => {
  const { r, memory, snap, slots } = fixture(t, 1, { a: {} }, {});
  const prior = globalThis.GPUTextureUsage;
  globalThis.GPUTextureUsage = { TEXTURE_BINDING: 1, COPY_DST: 2, RENDER_ATTACHMENT: 4 };
  t.after(() => { if (prior) globalThis.GPUTextureUsage = prior; else delete globalThis.GPUTextureUsage; });
  let closed = 0;
  r.decodePicture = async () => ({ width: 128, height: 128, close() { closed++; } });
  r.device.queue.copyExternalImageToTexture = () => { throw new Error('upload failed'); };
  await assert.rejects(r.bitmapTexture({}, 'rgba8unorm-srgb', 0.25), /upload failed/);
  assert.equal(closed, 1);
  assert.equal(memory.live, 0);
  snap[CHARS_START + C.ACTIVE] = snap[CHARS_START + C.MODEL] = 1;
  memory.oom = true;
  slots.sync(snap);
  assert.ok(!slots.busy && !slots.want[0]);
});

test('a device failure during a model load cancels the remaining maps and equipment', async t => {
  const { memory, snap, slots } = fixture(t, 1, { a: {} }, {});
  snap[CHARS_START + C.ACTIVE] = snap[CHARS_START + C.MODEL] = 1;
  snap[CHARS_START + C_HERO + ARMS.RIGHT] = 1;
  const requested = [];
  slots.model = async () => { requested.push('model'); memory.oom = true; return {}; };
  slots.skin = async () => { requested.push('skin'); };
  slots.prop = async () => { requested.push('prop'); };
  slots.sync(snap);
  await slots.line;
  assert.deepEqual(requested, ['model']);
  assert.ok(!slots.busy && !slots.want[0] && !memory.reserved);
});

test('an iOS frame cannot raise resolution while a model is reserved, and recovers when the job finishes', t => {
  const oldWindow = globalThis.window;
  globalThis.window = { devicePixelRatio: 1 };
  t.after(() => { if (oldWindow) globalThis.window = oldWindow; else delete globalThis.window; });
  const { r, memory } = fixture(t, 1, {}, {});
  r.gpu.mobile = true;
  r.canvas = { clientWidth: 1600, clientHeight: 900, width: 0, height: 0 };
  r.buildTargetSet = () => ({ textures: [], fields: {} });
  r.scale = 0.55;
  r.resize();
  const old = r.W;
  memory.reserved = 16 * MiB;
  r.scale = 1;
  r.resize();
  assert.equal(r.W, old);
  assert.equal(r.appliedScale, 0.55);
  memory.reserved = 0;
  r.resize();
  assert.ok(r.W > old);
  assert.equal(r.appliedScale, 1);
  const b = r.device.createBuffer({ size: memory.limit });
  r.scale = 0.55;
  r.resize();
  assert.equal(r.W, old, 'reductions still work');
  b.destroy();
});

test('a failed weapon request can recover when its owner loads again', async (t) => {
  t.mock.method(console, 'error', () => {});
  const slots = Object.assign(Object.create(TripoSlots.prototype), {
    arms: ['relic_rasp'], weapons: Promise.resolve({ relic_rasp: { file: 'rasp.glb' } }),
    props: new Map(), base: '', trimProps() {},
    fetch: t.mock.fn(async () => { throw new TypeError('connection lost'); }),
  });
  const model = { id: 'hf_skrit', hands: { Right: {} } };
  const load = () => slots.prop(model, 1, false);
  const a = load();
  assert.equal(load(), a, 'concurrent requests still share one download');
  assert.equal(await a, null);
  assert.equal(slots.props.size, 0);
  const b = load();
  assert.notEqual(b, a);
  const current = Promise.resolve({});
  slots.props.set('hf_skrit:relic_rasp:R', current);
  assert.equal(await b, null);
  assert.equal(load(), current, 'late failure cannot remove a replacement');
  assert.equal(slots.fetch.mock.callCount(), 2);
});
