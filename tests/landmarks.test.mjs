import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import { parseGLB, accessor } from '../src/core/glb.js';
import { landmarkProps } from '../src/core/landmark-props.js';
import { Renderer } from '../src/gfx/renderer.js';
import { LandmarkProps } from '../src/gfx/landmark-props.js';
import { ROUTES, countryAt } from '../src/core/lands.js';
import { terrainHeight } from '../src/core/terrain.js';
import { guideLights } from '../src/core/delve-vistas.js';
import { DELVES, caveRoom, caveRoofY, caveFloorY, roomOf } from '../src/core/dungeon.js';

const places = landmarkProps();
test('all six landmarks have six distinct, packed, grounded props', () => {
  const places = landmarkProps().filter(p => !p.light && !p.country);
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
  }
});

test('every unique streamed model is a small, single, grounded textured mesh', () => {
  const models = new Map(places.map(p => [p.id, p]));
  assert.equal(models.size, 36 + 75);
  for (const p of models.values()) {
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

test('each delve has two separate wall displays and navigable tunnel lamps', () => {
  assert.equal(DELVES.length, 25);
  for (const d of DELVES) {
    const spots = places.filter(p => p.room && p.light && roomOf(p.room).delve === d);
    assert.equal(new Set(spots.map(p => p.room)).size, 2, d.key);
    assert.equal(spots.length, 2, d.key);
    for (const p of spots) {
      const { x, z, y, id, size } = p, r = roomOf(p.room);
      assert.ok(Math.abs(y - caveFloorY(x,z) - .2) < .01, id);
      assert.ok(caveRoom(x,z) >= size * .48 && caveRoofY(x,z) > y + size, id);
      assert.ok(Math.hypot(x - d.x - r.x, z - d.z - r.z) > 4, id);
      for (const a of [d.entry,d.exitIn,d.exitOut,...(d.links || []),...(d.ways || []).map(w => w.in)])
        assert.ok(Math.hypot(x-d.x-a.x,z-d.z-a.z) > 4 + size*.48, id);
    }
    const lights = guideLights(d);
    assert.ok(lights.some(l => l.boss), d.key);
    for (const {x,y,z} of lights) {
      assert.equal(caveFloorY(x,z), y);
      assert.ok(caveRoom(x,z) >= .14 && caveRoofY(x,z) >= y+3.05, d.key);
    }
  }
});

test('settlement pieces sit at grade and the ten local landmarks stay off the roads', () => {
  const urban = places.filter(p => !p.room && p.light);
  assert.equal(urban.length, 15);
  for (const p of urban) assert.ok(Math.abs(p.y-terrainHeight(p.x,p.z)) < .45, p.id);
  const verges = places.filter(p => p.country);
  assert.equal(new Set(verges.map(p => p.country)).size, 10);
  for (const {x,y,z,country,id} of verges) {
    assert.equal(countryAt(x,z), country, id);
    assert.ok(Math.abs(y-terrainHeight(x,z)) < .34, id);
    let nearest = Infinity;
    for (const {pts,w} of ROUTES) for (let i=1; i<pts.length; i++) {
      const [a,b] = pts[i-1], dx = pts[i][0]-a, dz = pts[i][1]-b;
      const t = Math.max(0, Math.min(1, ((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz || 1)));
      nearest = Math.min(nearest, Math.hypot(x-a-dx*t,z-b-dz*t)-w);
    }
    assert.ok(nearest >= 5 && nearest < 6.1, id);
  }
});

test('entering and crossing delves does not reload outdoor terrain and forest', () => {
  const jobs = [];
  const view = {
    landAt: [0,0], landHere: [0,0], terrainCell: 4,
    pool: { run(name) { jobs.push(name); return new Promise(() => {}); } },
  };
  for (const d of DELVES) Renderer.prototype.followLand.call(view, { x: d.x+d.entry.x, z: d.z+d.entry.z });
  assert.deepEqual(jobs, []);
  Renderer.prototype.followLand.call(view, { x: 9900, z: 30 });
  assert.deepEqual(jobs, ['terrain','forest']);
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
