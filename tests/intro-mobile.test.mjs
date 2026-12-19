import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRigs } from '../src/core/files.js';
import { decodeScaledBitmap, initGPU, isIOS, isMobileDevice, iosTier } from '../src/gfx/gpu.js';
import { H, INPUT } from '../src/core/layout.js';
import { CAST_AT, OPENING, SPARK_AT, SWAP_AT } from '../src/core/opening.js';
import { CUES, SCRIPT, mouthAt } from '../src/core/opening-script.js';
import { Opening } from '../src/sim/opening.js';

test('iPad desktop mode still takes phone limits, while a Mac keeps its settings', () => {
  const desktop = { userAgent: 'Macintosh', userAgentData: { mobile: false }, maxTouchPoints: 0 };
  assert.equal(isIOS(desktop), false);
  assert.equal(isMobileDevice(desktop), false);
  assert.equal(isMobileDevice({ ...desktop, maxTouchPoints: 5 }), true);
  assert.equal(isIOS({ userAgent: 'Android Mobile', maxTouchPoints: 5 }), false);
});

test('an old Ultra setting cannot restore desktop allocations on an iPhone', async () => {
  const nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const adapter = { features: new Set(), limits: {}, requestDevice: async () => ({ features: new Set() }) };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
    userAgent: 'iPhone', gpu: { requestAdapter: async () => adapter, getPreferredCanvasFormat: () => 'bgra8unorm' },
  } });
  try {
    const gpu = await initGPU('ultra');
    assert.equal(gpu.tierName, 'mobile');
    assert.ok(gpu.ios && gpu.mobile && gpu.tier.lean);
    assert.equal(gpu.tier.texCapNear, 512);
    assert.ok(gpu.tier.maxPixels <= 600000 && gpu.tier.bloodSize <= 512);
    for (const level of [1, 2]) {
      const now = iosTier(level), before = iosTier(level - 1);
      assert.ok(now.maxPixels < before.maxPixels && now.texCapNear < before.texCapNear);
    }
  } finally {
    if (nav) Object.defineProperty(globalThis, 'navigator', nav);
    else delete globalThis.navigator;
  }
});

test('a decoder that ignores resize cannot loop or upload a full-size texture', async () => {
  const original = globalThis.createImageBitmap, canvas = globalThis.OffscreenCanvas;
  let calls = 0, outstanding = 0;
  const bitmap = (width, height) => {
    outstanding++;
    return { width, height, close() { outstanding--; } };
  };
  globalThis.createImageBitmap = async (src) => {
    assert.ok(++calls <= 4, 'each decode must make progress');
    return bitmap(src.width, src.height);
  };
  globalThis.OffscreenCanvas = class {
    constructor(width, height) { this.width = width; this.height = height; }
    getContext() { return { drawImage() {} }; }
    transferToImageBitmap() { return bitmap(this.width, this.height); }
  };
  try {
    for (const size of [[4096, 2048], null]) {
      calls = 0;
      const out = await decodeScaledBitmap({ width: 1024, height: 512 }, 0.25, 128, 4, size);
      assert.deepEqual([out.width, out.height, outstanding], [128, 64, 1]);
      out.close();
    }
  } finally {
    if (original) globalThis.createImageBitmap = original;
    else delete globalThis.createImageBitmap;
    if (canvas) globalThis.OffscreenCanvas = canvas;
    else delete globalThis.OffscreenCanvas;
  }
});

test('each phone rig releases its file before the next fetch, with every slot preserved', async () => {
  const people = Array.from({ length: 16 }, (_, i) => 'hero' + i);
  let loading = 0, previous;
  const rigs = await buildRigs(people, true, async () => {
    assert.equal(++loading, 1);
    if (previous?.transfer) assert.equal(previous.byteLength, 0);
    return new ArrayBuffer(1024);
  }, (file, name, i) => {
    assert.equal(file.byteLength, 1024);
    loading--;
    previous = file;
    return [name, i];
  });
  assert.deepEqual(rigs, people.map((name, i) => [name, i]));
  if (previous.transfer) assert.equal(previous.byteLength, 0);
});

test('a failed mobile rig frees the current model and stops fetching the roster', async () => {
  let calls = 0;
  const file = new ArrayBuffer(64);
  await assert.rejects(buildRigs([1, 2], true, async () => { calls++; return file; },
    () => { throw new Error('bad model'); }), /bad model/);
  assert.equal(calls, 1);
  if (file.transfer) assert.equal(file.byteLength, 0);
});

test('the mouth follows both forms and rests in darkness, in gaps and for sound captions', () => {
  const wake = SCRIPT[OPENING.WAKE];
  const samples = (line, cue) => Array.from({ length: Math.ceil(60 * line.dur) }, (_, i) =>
    cue ? mouthAt(OPENING.ESCORT, 0, cue, i / 60) : mouthAt(OPENING.WAKE, line.at + i / 60));
  assert.ok(samples(wake[0]).every((v) => v === 0));
  for (const line of [wake.find((l) => !l.vo && l.at < SWAP_AT), wake.find((l) => l.at > SWAP_AT)]) {
    const values = samples(line);
    assert.ok(Math.max(...values) > 0.25 && Math.max(...values) <= 1);
    assert.equal(mouthAt(OPENING.WAKE, line.at + line.dur - 0.01), 0);
  }
  assert.ok(samples(CUES.scream, 'scream').every((v) => v === 0));
  assert.ok(samples(CUES.steps, 'steps').some((v) => v > 0));
  assert.equal(mouthAt(OPENING.ESCORT, 0, 'steps', CUES.steps.dur + 1), 0);
});

test('a fresh cast advances to the spark and the skips still preserve naming and escort', () => {
  const input = new Float32Array(INPUT.SIZE);
  const op = new Opening({ player: {}, world: { height: () => 0, setCaveSealed() {} },
    input, villagers: [{ act() {} }, { act() {} }], event() {} });
  op.time = CAST_AT + 0.4;
  op.update(1 / 60);
  assert.ok(op.time < SPARK_AT);
  input[INPUT.CAST_N]++;
  op.update(1 / 60);
  assert.equal(op.time, SPARK_AT);
  op.skip();
  assert.equal(op.stage, OPENING.NAME);
  op.named();
  assert.equal(op.stage, OPENING.HERD);
  op.skip();
  assert.equal(op.stage, OPENING.ESCORT);
});

test('the casting lesson leaves a single visible wick dark until the spark reaches it', async () => {
  const { BURST_CANDLE, CANDLES, CIRCLE_Y, LEAN_SPOT, OPENING_SPAWN } = await import('../src/core/opening.js');
  const { OpeningHUD } = await import('../src/ui/opening.js');
  const c = CANDLES[BURST_CANDLE];
  assert.equal(CANDLES.filter((q) => q.at > CAST_AT).length, 1);
  assert.equal(c.at, SPARK_AT + 0.25);
  const p = [OPENING_SPAWN[0], CIRCLE_Y, OPENING_SPAWN[1]];
  const h = [LEAN_SPOT[0], CIRCLE_Y, LEAN_SPOT[1], 0, CIRCLE_Y + 1.5];
  for (const t of [CAST_AT, SPARK_AT, c.at]) {
    const { eye, look, fov } = OpeningHUD.prototype.wakeShot(t, p, h);
    const pitch = (v) => Math.atan2(v[1] - eye[1], Math.hypot(v[0] - eye[0], v[2] - eye[2]));
    const yaw = (v) => Math.atan2(v[0] - eye[0], v[2] - eye[2]);
    for (const v of [[c.x, c.y + c.tall, c.z], [h[0], h[4], h[2]]]) {
      const half = fov * Math.PI / 360;
      assert.ok(Math.abs(pitch(v) - pitch(look)) < half * 0.78);
      assert.ok(Math.abs(yaw(v) - yaw(look)) < Math.atan(Math.tan(half) * 4 / 3));
    }
  }
});

test('the seated player turns to the portal even against a drag and turns back before the glamour breaks', async () => {
  const { CIRCLE_Y, OPENING_SPAWN, PORTAL, PORTAL_SHOT, WITCH_STOP } = await import('../src/core/opening.js');
  const { OpeningHUD } = await import('../src/ui/opening.js');
  const snap = { [H.OPENING]: OPENING.WAKE, [H.PX]: OPENING_SPAWN[0], [H.PY]: CIRCLE_Y, [H.PZ]: OPENING_SPAWN[1] };
  const h = [WITCH_STOP[0], CIRCLE_Y, WITCH_STOP[1], 0, CIRCLE_Y + 1.55];
  for (const hz of [15, 60]) {
    const hud = Object.assign(Object.create(OpeningHUD.prototype), { her: () => h });
    const input = { yaw: 0, pitch: 0 };
    let prev, held = 0;
    for (let i = 0; i / hz < SWAP_AT; i++) {
      const t = snap[H.OPENING_TIME] = i / hz;
      input.yaw += 0.09; input.pitch -= 0.05;
      const cam = hud.direct(snap, 1 / hz, input);
      const alignment = ([x, y, z]) => {
        x -= cam.x; y -= cam.y; z -= cam.z;
        return (cam.fx * x + cam.fy * y + cam.fz * z) / Math.hypot(x, y, z);
      };
      if (prev) assert.ok(prev.fx * cam.fx + prev.fy * cam.fy + prev.fz * cam.fz > Math.cos(2.6 / hz), 'no snap during the turn');
      if (t > PORTAL_SHOT.hold + 0.25 && t < PORTAL_SHOT.back) {
        assert.ok(alignment(PORTAL) > 0.999);
        assert.ok(cam.fov > 1.1);
        held += 1 / hz;
      }
      if (t > PORTAL_SHOT.end + 0.45) assert.ok(alignment([h[0], h[4] - 0.18, h[2]]) > 0.999);
      prev = cam;
    }
    assert.ok(held > 3.5);
  }
});
