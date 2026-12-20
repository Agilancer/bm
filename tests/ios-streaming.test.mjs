import assert from 'node:assert/strict';
import test from 'node:test';
import { PhoneMemory, MiB } from '../src/gfx/phone-memory.js';
import { PhobosNear, phobosCells } from '../src/gfx/phobos-near.js';
import { iosTier } from '../src/gfx/gpu.js';
import { nearFolk, FolkBodies } from '../src/gfx/folk.js';
import { Renderer } from '../src/gfx/renderer.js';
import { parseGLB } from '../src/core/glb.js';
import { readFileSync } from 'node:fs';
import { Governor, PHONE_ONLY_STEPS } from '../src/gfx/governor.js';

function city(level) {
  const stats = { asked: 0, live: 0, peak: 0 };
  const r = {
    gpu: { ios: true, memory: {} }, tier: iosTier(level), landScenery: new Map(),
    foldLand() {}, device: { queue: { onSubmittedWorkDone: async () => {} } },
    packParts() {
      stats.peak = Math.max(stats.peak, ++stats.live);
      return { slices: [], VB: { destroy() { stats.live--; } }, IB: { destroy() {} } };
    },
  };
  // Use the live streaming loop with a grid of occupied city blocks and
  // controllable worker replies. No full city build needed.
  const have = new Set();
  for (let x = 0; x < 6; x++) for (let z = 6; z <= 11; z++) have.add(x + '_' + z);
  const near = Object.assign(Object.create(PhobosNear.prototype), {
    r, have, cells: new Map(), doors: new Map(), near: 75, far: 115, radius: r.tier.phobosRadius, keep: r.tier.phobosKeep,
    apart: true, ready: [], ask(key) { stats.asked++; this.asked = key; this.askedAt = performance.now(); },
  });
  const frame = async (x, z) => {
    if (near.asked) {
      near.ready.push([near.asked, { lamps: [], parts: new Map() }]);
      near.asked = null;
    }
    near.update({ x, z });
    await Promise.resolve();
  };
  return { near, frame, stats };
}

test('iOS keeps a bounded set of detailed blocks through the gate and across cell corners', async () => {
  for (const level of [0, 1, 2]) {
    const { near, frame, stats } = city(level);
    for (const [x, z] of [[9457, 35], [9500, 50], [9600, 0], [9457, 35]]) {
      for (let i = 0; i < 15; i++) await frame(x, z);
      assert.equal(near.waiting, false);
      assert.ok(near.cells.has(Math.floor((x - 9300) / 100) + '_' + Math.floor((z + 850) / 100)));
      assert.ok(stats.peak <= near.keep, JSON.stringify(stats));
      const requests = stats.asked;
      for (let i = 0; i < 20; i++) await frame(x + (i % 2 ? 0.25 : -0.25), z);
      assert.equal(stats.asked, requests, 'small camera movements must not repeatedly rebuild the same blocks');
    }
    await frame(244, 0);
    assert.equal(stats.live, 0);
  }
});

test('actual gate geometry fits in two buffers per block, with working doors and no residency back in town', async t => {
  const old = globalThis.GPUBufferUsage;
  globalThis.GPUBufferUsage = { VERTEX: 1, INDEX: 2, COPY_DST: 4 };
  t.after(() => { if (old) globalThis.GPUBufferUsage = old; else delete globalThis.GPUBufferUsage; });
  const { near, frame } = city(0);
  const device = {
    createBuffer: ({ size }) => ({ size, destroy() { this.dead = true; } }),
    queue: {
      async onSubmittedWorkDone() {},
      writeBuffer(buf, offset, data, start = 0, bytes = data.byteLength) {
        assert.ok(!buf.dead && bytes > 0 && offset + bytes <= buf.size);
      },
    },
  };
  const memory = new PhoneMemory(device);
  // Use the real synchronous fallback and vertex packing. Material IDs
  // do not affect buffer size. No browser or WebGPU driver involved.
  Object.assign(near, { apart: false, have: new Set(phobosCells()) });
  Object.assign(near.r, { device, gpu: { ios: true, memory }, lights: [],
    packParts: Renderer.prototype.packParts, layerOf: () => 100, cutOf: () => false });
  for (const [x, z] of [[9457, 35], [9500, 50], [9600, 0], [244, 0]]) {
    for (let i = 0; i < 10; i++) {
      await frame(x, z);
      if (!near.waiting) break;
    }
    assert.equal(near.waiting, false);
    t.diagnostic(JSON.stringify({ x, z, cells: near.count, doors: near.doors.size, bytes: memory.live }));
    if (x === 244) {
      assert.equal(memory.live, 0);
      assert.equal(near.doors.size, 0);
    } else {
      assert.equal(near.count, x === 9500 ? 4 : 2);
      assert.ok(memory.live < (x === 9500 ? 40 : 24) * MiB);
      assert.ok(near.doors.size > 0);
      for (const id of near.doors.keys()) {
        near.hideDoor(id, true);
        near.hideDoor(id, false);
      }
    }
  }
});

test('iOS discards stale cell builds and waits for a model upload to finish', async () => {
  const { near, frame, stats } = city(0);
  await frame(9457, 35);
  assert.equal(stats.asked, 1);
  near.r.gpu.memory.reserved = 1;
  await frame(9600, 0);
  assert.equal(stats.live, 0);
  assert.equal(stats.asked, 1);
  near.waitingAt -= 2100; // The worker may start if the model stalls.
  await frame(9600, 0);
  assert.equal(near.deferModels, false);
  assert.equal(stats.asked, 2);
});

test('leaving Phobos during a build lets model requests resume immediately', async () => {
  const { near, frame } = city(0);
  await frame(9457, 35);
  assert.equal(near.deferModels, true);
  await frame(244, 0);
  assert.equal(near.deferModels, false);
  assert.equal(near.waiting, false);
  assert.equal(near.ready.length, 0);
});

test('iOS avoids repeated render target rebuilds on short recoveries and still recovers after sustained headroom', () => {
  const scales = [];
  const g = new Governor({ ios: true, steps: PHONE_ONLY_STEPS, start: 0, demote: () => false, apply: s => scales.push(s) });
  g.update(48, 45, 1);
  assert.ok(scales.at(-1) < 1);
  const afterDrop = scales.length;
  for (let t = 2; t < 20; t++) g.update(16, 6, t);
  assert.equal(scales.length, afterDrop);
  for (let t = 20; t < 120; t++) g.update(16, 6, t);
  assert.equal(scales.at(-1), 1);
});

test('iOS only starts loads inside the retention boundary, also when pressure eases', () => {
  const w = { x: 0, z: 0 };
  assert.ok(nearFolk(w, 90, 0, false, true));
  assert.ok(!nearFolk(w, 100, 0, false, true));
  assert.ok(nearFolk(w, 100, 0, true, true));
  assert.ok(!nearFolk(w, 111, 0, true, true));
  assert.ok(!nearFolk(w, 111, 0, false, true));
});

test('a borrowed face matches the resident cut without building a donor GPU body or retaining its GLB', () => {
  const file = f => readFileSync(new URL('../assets/game/folk/' + f, import.meta.url));
  const folk = JSON.parse(file('folk.json'));
  const name = Object.values(folk.swaps).find(s => s.head).head;
  const m = folk.models[name], buf = Uint8Array.from(file(m.glb)).buffer, glb = parseGLB(buf);
  let uploads = 0;
  const bodies = Object.assign(Object.create(FolkBodies.prototype), {
    r: { makeSkinned() { uploads++; return {}; }, addLod() {} },
  });
  const head = bodies.mesh(glb, m, true, true);
  assert.equal(uploads, 0);
  const full = bodies.mesh(glb, m, true);
  assert.equal(uploads, 1);
  structuredClone(buf, { transfer: [buf] });
  assert.ok(head.cut.pos.length && head.cut.idx.length);
  assert.deepEqual(head.cut, full.cut);
});

test('standing characters share their mesh but own only drawn poses, including a turn before GPU retirement', async t => {
  const old = globalThis.GPUBufferUsage;
  globalThis.GPUBufferUsage = { VERTEX: 1, STORAGE: 2, UNIFORM: 4, COPY_DST: 8, INDEX: 16 };
  t.after(() => { if (old) globalThis.GPUBufferUsage = old; else delete globalThis.GPUBufferUsage; });
  let live = 0;
  const device = {
    queue: { writeBuffer() {}, async onSubmittedWorkDone() {} },
    createBuffer() { live++; return { destroy() { live--; this.dead = true; } }; },
    createBindGroup({ entries }) { return entries; },
  };
  const r = Object.assign(Object.create(Renderer.prototype), { device });
  const body = r.makeSkinned([{ pos: [1, 2, 3], nrm: [0, 1, 0], uv: [0, 1], idx: [0] }], 1, true);
  assert.equal(live, 2);
  body.casts = true;
  r.updatePose(body, 0);
  const first = body.outBuf, other = r.cloneSkinned(body);
  assert.equal(live, 5);
  r.updatePose(other, 0);
  assert.equal(other.srcBuf, body.srcBuf);
  assert.notEqual(other.outBuf, first);
  body.casts = false;
  r.updatePose(body, 4000);
  assert.equal(body.outBuf, first);
  r.updatePose(body, 5100);
  assert.equal(body.bg, null);
  body.casts = true;
  body.skin = false;
  r.updatePose(body, 5200);
  await Promise.resolve();
  assert.ok(first.dead && body.skin && !body.outBuf.dead && !other.outBuf.dead);
  assert.equal(live, 8);
});

test('a stalled iOS queue stays at one frame and reopens on completion or rejection', async () => {
  const r = Object.assign(Object.create(Renderer.prototype), {
    gpu: { ios: true }, inFlight: 0, lastDone: performance.now(), worstMs: 0, stats: { busyMs: 0 },
  });
  const first = Promise.withResolvers();
  const queue = { onSubmittedWorkDone: () => first.promise };
  r.trackFrame(queue);
  for (let i = 1; i <= 60; i++) {
    if (!r.framePending(1, r.lastSent + 1000 * i)) r.trackFrame(queue);
  }
  assert.equal(r.inFlight, 1);
  first.resolve();
  await Promise.resolve();
  assert.equal(r.framePending(1), false);
  r.trackFrame({ onSubmittedWorkDone: () => Promise.reject(new Error('lost')) });
  await Promise.resolve();
  assert.equal(r.inFlight, 0);
  r.gpu.ios = false;
  r.inFlight = 2;
  assert.ok(!r.framePending(2, r.lastSent + 6000));
});
