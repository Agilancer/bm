import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import { parseGLB, accessor } from '../src/core/glb.js';
import { landmarkProps } from '../src/core/landmark-props.js';
import { LandmarkProps } from '../src/gfx/landmark-props.js';
import { caveFloorY, roomOf } from '../src/core/dungeon.js';

const places = landmarkProps();
test('all six landmarks have six distinct, packed, grounded props', () => {
  assert.equal(places.length, 36);
  assert.equal(new Set(places.map(p => p.id)).size, 36);
  for (const p of places) {
    assert.ok([p.x, p.y, p.z, p.size, p.yaw].every(Number.isFinite), p.id);
    if (p.room) {
      const r = roomOf(p.room);
      assert.ok(Math.abs(p.x - r.delve.x - r.x) < r.hx && Math.abs(p.z - r.delve.z - r.z) < r.hz);
      const aboveFloor = p.id === 'stag' ? 5.2 : ['boar', 'cake', 'chalice', 'vials'].includes(p.id) ? .85 : 0;
      assert.ok(Math.abs(p.y - caveFloorY(p.x, p.z) - aboveFloor) < .01, p.id);
    }
    const b = readFileSync(new URL('../assets/game/landmarks/' + p.id + '.glb', import.meta.url));
    assert.ok(b.length < 650000, p.id);
    const g = parseGLB(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    assert.equal(g.json.meshes.length, 1);
    assert.equal(g.json.meshes[0].primitives.length, 1);
    const pr = g.json.meshes[0].primitives[0], a = pr.attributes, pos = accessor(g, a.POSITION);
    assert.equal(accessor(g, a.NORMAL).length, pos.length);
    assert.equal(accessor(g, a.TEXCOORD_0).length, pos.length / 3 * 2);
    assert.ok(pos.every(Number.isFinite));
    assert.ok(Math.abs(g.json.accessors[a.POSITION].min[1]) < 1e-5);
    const idx = accessor(g, pr.indices);
    assert.ok(idx.length <= 19000 && idx.every(i => i < pos.length / 3));
    const tex = g.json.materials[pr.material].pbrMetallicRoughness.baseColorTexture.index;
    assert.equal(g.json.images[g.json.textures[tex].source].mimeType, 'image/jpeg');
  }
});

function setup(lean) {
  const r = { props: [{ owner: 1 }], tier: { lean }, base: '/', device: { queue: { onSubmittedWorkDone: async () => {} } }, propData: new Float32Array(16 * 11) };
  const landmarks = new LandmarkProps(r, Array.from({ length: 14 }, (_, i) => ({ id: i + '', x: 0, y: 0, z: i, size: 1, yaw: 0 })));
  return { r, landmarks };
}

const here = { x: 0, y: 1, z: 0 }, away = { x: 500, y: 1, z: 0 };
const data = { ok: true, async arrayBuffer() {
  const b = readFileSync(new URL('../assets/game/landmarks/wreck.glb', import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
} };
for (const lean of [true, false]) test('scenery loading stays bounded and releases resources on departure, lean=' + lean, async t => {
  const { r, landmarks } = setup(lean);
  let active = 0, peak = 0, released = 0;
  t.mock.method(globalThis, 'fetch', async () => data);
  r.buildProp = async () => {
    peak = Math.max(peak, ++active);
    await Promise.resolve();
    active--;
    const buffer = () => ({ destroy() { released++; } });
    return { VB: buffer(), IB: buffer(), tex: buffer(), ubo: buffer() };
  };
  landmarks.update(here);
  await setImmediate();
  assert.equal(peak, 1);
  assert.equal(landmarks.loaded.size, lean ? 6 : 10);
  assert.equal(r.props[0].owner, 1);
  landmarks.update(away);
  await setImmediate();
  assert.equal(landmarks.loaded.size, 0);
  assert.equal(released, (lean ? 6 : 10) * 4);
});

test('warping away during a decode never installs the late mesh', async t => {
  const { r, landmarks } = setup(true);
  let finish, freed = false;
  t.mock.method(globalThis, 'fetch', async () => data);
  r.buildProp = () => new Promise(resolve => { finish = resolve; });
  landmarks.update(here);
  await setImmediate();
  landmarks.update(away);
  finish({ tex: { destroy() { freed = true; } } });
  await setImmediate();
  assert.ok(freed);
  assert.equal(landmarks.loaded.size, 0);
  assert.ok(r.props.slice(1).every(p => p.empty));
});
