import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { keepRigs, rigFor } from '../src/sim/tripo.js';

test('a phone streams one enemy body at a time and shares queued models across a pack', async t => {
  const body = readFileSync(new URL('../assets/monsters/tripo/goblin_green_1.glb', import.meta.url));
  const buffers = [];
  let active = 0, peak = 0;
  const meta = { height: 1.8 };
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; keepRigs(14); });
  globalThis.fetch = async () => {
    peak = Math.max(++active, peak);
    await new Promise(resolve => setImmediate(resolve));
    const bytes = buffers.length ? Uint8Array.from(body).buffer : new ArrayBuffer(8);
    buffers.push(bytes);
    active--;
    return { ok: true, arrayBuffer: async () => bytes };
  };
  keepRigs(2, true);
  const jobs = ['bad', 'a', 'b', 'c'].map(id => rigFor(id, meta, ''));
  assert.equal(rigFor('bad', meta, ''), jobs[0]);
  const [bad, ...good] = await Promise.allSettled(jobs);
  assert.equal(bad.status, 'rejected');
  for (const r of good) assert.equal(r.status, 'fulfilled', r.reason?.message);
  assert.equal(rigFor('b', meta, ''), jobs[2]);
  await rigFor('bad', meta, '');
  assert.equal(peak, 1);
  assert.equal(buffers.length, 5);
  if (ArrayBuffer.prototype.transfer) for (const b of buffers) assert.equal(b.byteLength, 0);
});
