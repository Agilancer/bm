import test from 'node:test';
import assert from 'node:assert/strict';
import { Renderer, SKIN_DRAW, uploadLandBand } from '../src/gfx/renderer.js';
import { iosTier, TIERS, deferDestroy } from '../src/gfx/gpu.js';

test('the skin pass and both material layouts share one buffer, preserving independent tags and socket positions', async () => {
  const prior = globalThis.GPUBufferUsage;
  globalThis.GPUBufferUsage = { STORAGE: 1, VERTEX: 2, INDEX: 4, COPY_DST: 8, UNIFORM: 16 };
  try {
    const r = Object.create(Renderer.prototype);
    let freed = 0, sent = 0;
    r.device = {
      createBuffer: ({ size, usage }) => ({ bytes: new ArrayBuffer(size), usage, destroy() { freed++; } }),
      createBindGroup: ({ entries }) => entries,
      queue: {
        writeBuffer(buf, offset, data, start, size) {
          new Uint8Array(buf.bytes, offset).set(new Uint8Array(data, start, size));
          sent += size;
        },
        onSubmittedWorkDone: async () => {},
      },
    };
    const a = { pos: [1, 2, 3], nrm: [0, 1, 0], uv: [0.5, 1], idx: [0], piece: [42], skirtDirection: [7], srcFlag: [0x100000] };
    const b = { pos: [4, 5, 6], nrm: [1, 0, 0], uv: [1, 0], idx: [0], sidePos: [7, 8, 9], skinTag: [83] };
    const m = r.makeSkinned([a, b], 1);
    assert.equal(m.srcBuf, m.sideVB);
    assert.equal(m.bg[2].resource.buffer, m.sideVB);
    assert.equal(m.srcBuf.usage & 3, 3);
    assert.equal(m.srcBuf.bytes.byteLength, 2 * 64);
    assert.equal(sent, 2 * 64 + 2 * 4);
    assert.deepEqual([...new Uint32Array(m.IB.bytes)], [0, 1]);
    for (const [i, p] of [a, b].entries()) {
      const start = i * SKIN_DRAW.arrayStride, bytes = m.srcBuf.bytes;
      assert.deepEqual([...new Float32Array(bytes, start, 3)], p.pos);
      assert.equal(new Uint32Array(bytes, start + 28, 1)[0], i ? 83 : 0x100007);
      const attr = (location) => start + SKIN_DRAW.attributes.find((a) => a.shaderLocation === location).offset;
      assert.deepEqual([...new Float32Array(bytes, attr(1), 3)], p.sidePos || p.pos);
      assert.equal(new Uint32Array(bytes, attr(2), 1)[0], p.piece?.[0] ?? 0);
      assert.deepEqual([...new Float32Array(bytes, attr(3), 2)], p.uv);
      assert.deepEqual([...new Float32Array(bytes, attr(4), 3)], p.nrm);
    }
    deferDestroy(r.device, m.srcBuf, m.sideVB);
    await Promise.resolve();
    assert.equal(freed, 1);
  } finally {
    if (prior === undefined) delete globalThis.GPUBufferUsage;
    else globalThis.GPUBufferUsage = prior;
  }
});

test('terrain bands upload out of order in both formats and release their transferred buffers', () => {
  for (const Type of [Uint8Array, Float32Array]) {
    const texture = { width: 960 }, row = texture.width * 4, dest = new Uint8Array(row * 19);
    const queue = {
      writeTexture(view, source, layout, [w, h]) {
        assert.equal(view.texture, texture);
        assert.equal(layout.bytesPerRow, row);
        assert.equal(w, texture.width);
        assert.equal(h, view.origin[1] ? 3 : 16);
        dest.set(new Uint8Array(source.buffer), view.origin[1] * row);
      },
    };
    for (const [y, count] of [[16, 3], [0, 16]]) {
      const buffer = new ArrayBuffer(row * count);
      new Uint8Array(buffer).fill(y + 1);
      assert.equal(uploadLandBand(queue, texture, y, new Type(buffer)), undefined);
      if (buffer.transfer) assert.equal(buffer.byteLength, 0);
    }
    assert.ok(dest.subarray(0, row * 16).every((x) => x === 1));
    assert.ok(dest.subarray(row * 16).every((x) => x === 17));
  }
});

test('iOS reduces distant maps immediately and world layers after each reset without shrinking the model scale', () => {
  const levels = [0, 1, 2].map(iosTier);
  assert.equal(levels[0].worldScale, TIERS.mobile.texScale * 7 / 8);
  assert.ok(levels[0].farSize < 1024);
  for (const [i, tier] of levels.entries()) {
    assert.equal(tier.texScale, TIERS.mobile.texScale);
    assert.ok(Number.isInteger(tier.farSize * 1.5));
    for (const n of [1792, 1024, 768]) assert.equal(n * tier.worldScale % 4, 0);
    if (i) {
      assert.ok(tier.farSize < levels[i - 1].farSize);
      assert.ok(tier.worldScale < levels[i - 1].worldScale);
    }
  }
});
