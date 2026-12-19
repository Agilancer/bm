import test from 'node:test';
import assert from 'node:assert/strict';
import { nearFolk } from '../src/gfx/folk.js';
import { ClipBank } from '../src/sim/anim.js';
import { lanes } from '../src/core/files.js';
import { Renderer } from '../src/gfx/renderer.js';

test('phone bodies wait for a position and stay resident through a turn at the boundary', () => {
  assert.equal(nearFolk(null, 0, 0), false);
  const w = { x: 100, z: -100 };
  assert.ok(nearFolk(w, 0, 0));
  assert.equal(nearFolk(w, -40, 40), false);
  assert.ok(nearFolk(w, -40, 40, true));
  assert.equal(nearFolk(w, -100, 100, true), false);
  assert.ok(nearFolk(w, 90, -110));
});

test('a clip retains only the pelvis tail of the packed bank', () => {
  const buf = new ArrayBuffer(4096 + 12);
  new Float32Array(buf, 4096).set([3, 2, 1]);
  const bank = new ClipBank({ skeleton: [], pelvisByteOffset: 4096,
    clips: { idle: { tracks: [], frames: 1, pelvis: 0 } } }, buf);
  assert.deepEqual([...bank.clips.idle.pelvis], [3, 2, 1]);
  assert.equal(bank.clips.idle.pelvis.buffer.byteLength, 12);
});

test('direct cave and crowd pictures share a single phone upload slot even after a failed decode', async () => {
  const r = Object.create(Renderer.prototype);
  r.modelPicture = lanes(1);
  let active = 0, peak = 0;
  r.uploadBitmap = async (n) => {
    peak = Math.max(peak, ++active);
    await Promise.resolve();
    active--;
    if (!n) throw new Error('bad picture');
    return n;
  };
  const out = await Promise.allSettled(Array.from({ length: 25 }, (_, i) => r.bitmapTexture(i)));
  assert.equal(peak, 1);
  assert.equal(out[0].status, 'rejected');
  assert.equal(out[24].value, 24);
});
