import test from 'node:test';
import assert from 'node:assert/strict';
import { Renderer } from '../src/gfx/renderer.js';
import { TripoSlots } from '../src/gfx/tripo-slots.js';
import { C, CHARS_START, C_SIZE, SNAP_FLOATS } from '../src/core/layout.js';

const tick = () => new Promise(resolve => setImmediate(resolve));
function pack() {
  const r = { chars: [{}, {}], props: [{}, {}, {}, {}], gashVersions: [], device: { queue: { onSubmittedWorkDone: async () => {} } } };
  const t = Object.assign(Object.create(TripoSlots.prototype), {
    r, ids: ['wolf', 'knight'], first: 0, count: 2, propBase: 0, want: [0, 0], gens: [0, 0],
    models: new Map(), skins: new Map(), props: new Map(), arms: [], oneAtATime: true, line: Promise.resolve(),
    idleUntil: new Float64Array(2), retryAt: new Float64Array(2),
  });
  const s = new Float32Array(SNAP_FLOATS);
  function stand(i, model) {
    s[CHARS_START + i * C_SIZE + C.ACTIVE] = +!!model;
    s[CHARS_START + i * C_SIZE + C.MODEL] = model;
  }
  return { r, t, s, stand };
}

test('inactive phone slots release poses and caches after a grace period, protecting shared bodies', async () => {
  const { r, t, s, stand } = pack(), gone = [];
  const resource = label => ({ destroy: () => gone.push(label) });
  t.instance = async id => [{ tripo: id, outBuf: resource('pose') }, {}, null];
  t.models.set('wolf', Promise.resolve({ base: { srcBuf: resource('mesh') } }));
  t.skins.set('wolf:0', Promise.resolve(resource('skin')));
  stand(0, 1); stand(1, 1); t.sync(s, 0); await tick();
  stand(0, 0); t.sync(s, 1); stand(0, 1); t.sync(s, 1300);
  assert.equal(t.gens[0], 1);
  stand(0, 0); t.sync(s, 1500); t.sync(s, 3600); await tick();
  assert.deepEqual(gone, ['pose']);
  assert.ok(r.props[0].empty);
  assert.equal(r.chars[1].tripo, 'wolf');
  stand(1, 0); t.sync(s, 4000); t.sync(s, 6000); await tick();
  assert.deepEqual(gone.sort(), ['mesh', 'pose', 'pose', 'skin']);
  assert.equal(t.models.size + t.skins.size, 0);
});

test('leaving an area cancels queued enemies and prevents a late download from installing a skin', async () => {
  const { t, s, stand } = pack();
  const asked = [];
  let resolve;
  t.model = id => { asked.push(id); return new Promise(ok => { resolve = ok; }); };
  t.skin = () => { asked.push('skin'); };
  stand(0, 1); stand(1, 2); t.sync(s, 0); await tick();
  stand(0, 0); stand(1, 0); t.sync(s, 5); t.sync(s, 2500);
  resolve({}); await tick();
  assert.deepEqual(asked, ['wolf']);
  assert.deepEqual(t.want, [0, 0]);
});

test('each slow request gets its own watchdog after it reaches the front', async t => {
  const { t: slots } = pack(), started = [];
  t.mock.timers.enable({ apis: ['setTimeout'] });
  slots.instance = id => { started.push(id); return new Promise(() => {}); };
  for (const id of ['a', 'b', 'c']) slots.load(id, 0, 0, 0, 0, 0);
  await tick();
  t.mock.timers.tick(20001); await tick();
  assert.deepEqual(started, ['a', 'b']);
  t.mock.timers.tick(20001); await tick();
  assert.deepEqual(started, ['a', 'b', 'c']);
});

test('rest releases the mobile targets and the same-size frame after resume builds them again', t => {
  const win = globalThis.window;
  globalThis.window = { devicePixelRatio: 3 };
  t.after(() => { if (win) globalThis.window = win; else delete globalThis.window; });
  let destroyed = 0, built = 0;
  const r = Object.assign(Object.create(Renderer.prototype), {
    gpu: { mobile: true, ios: true }, tier: { maxPixels: 600000 }, scale: 1,
    phobosNear: { ready: [{}], builder: true, endBuilder() { this.builder = null; } },
    canvas: { clientWidth: 844, clientHeight: 390 }, device: { queue: { writeBuffer() {} } },
    buildTargetSet() { built++; return { textures: [{ destroy() { destroyed++; } }], fields: {} }; },
  });
  r.resize();
  const original = r.activeKey;
  assert.ok(original);
  r.rest(); r.rest();
  assert.equal(r.canvas.width, 1);
  assert.equal(r.phobosNear.builder, null);
  assert.equal(r.phobosNear.ready.length, 0);
  assert.equal(destroyed, 1);
  assert.equal(r.targetSets.size, 0);
  r.resize(); r.resize();
  assert.equal(built, 2);
  assert.equal(r.activeKey, original);
});
