import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { prepareRig, STATE, TripoMonster, TripoWorld } from '../src/sim/tripo.js';
import { withVariants } from '../src/core/tripo-monsters.js';
import { weaponGrip } from '../src/core/weapon-grip.js';

const file = (name) => readFileSync(new URL('../assets/monsters/tripo/' + name, import.meta.url));
const base = JSON.parse(file('roster.json'));
const roster = withVariants({ ...base });
const world = new TripoWorld({}, '', roster, JSON.parse(file('palettes.json')), 0, 0);
function read(id) {
  const meta = roster[id];
  const b = file((meta.src || id) + '.glb');
  const rig = prepareRig(id, meta, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  if (rig.extras?.motionVersion) assert.equal(b.length, meta.bytes, id);
  return rig;
}

test('authored loops join before wrap, grips stay closed, and jumps have one flight', () => {
  let count = 0,
    armed = 0,
    mages = 0;
  for (const [id, meta] of Object.entries(base)) {
    const rig = read(id);
    if (!rig.extras?.motionVersion) continue;
    count++;
    const out = new Float32Array(rig.count * 8);
    const fingers = rig.names.flatMap((s, i) => (s.includes(':RightHandMiddle') ? [i] : []));
    const grip = {};
    for (const [name, c] of Object.entries(rig.clips)) {
      const label = id + ' ' + name;
      if (c.loop) {
        // Sampling at exactly dur would wrap to zero, hiding discontinuities.
        rig.solve(c, c.dur * (1 - 1e-6), 1, out, 0);
        const last = rig.wt.slice();
        rig.solve(c, 0, 1, out, 0);
        assert.ok(
          last.every((v, i) => Math.abs(v - rig.wt[i]) < meta.height * 0.005),
          label
        );
      }
      if (meta.fittedGrip)
        for (const j of fingers) {
          const track = c.rots[j];
          assert.ok(track, label);
          grip[j] ??= track.slice(0, 4);
          for (let k = 0; k < track.length; k += 4) {
            let dot = 0;
            for (let l = 0; l < 4; l++) dot += track[k + l] * grip[j][l];
            if (!(Math.abs(dot) > 0.999)) assert.fail(label + ' opened its hand');
          }
        }
    }
    if (meta.kind !== 'humanoid') continue;
    if (meta.fittedGrip) {
      armed++;
      assert.ok(fingers.length);
      assert.deepEqual(rig.deaths, ['death']);
    }
    if (meta.family === 'caster') {
      mages++;
      const c = rig.clips.cast;
      rig.solve(c, c.dur * c.info.contact, 1, out, 0);
      assert.ok(rig.wt[rig.hand * 3 + 2] > meta.height * 0.2, id);
    }
    const joint = (n) => 3 * rig.names.findIndex((s) => s.endsWith(':' + n));
    const legs = ['Left', 'Right'].map((side) => ['UpLeg', 'Leg', 'Foot'].map((n) => joint(side + n)));
    const head = joint('Head'),
      neck = joint('Neck');
    for (const name of ['walk', 'run']) {
      const c = rig.clips[name];
      assert.ok(c.speed > 0 && Math.abs((c.speed * c.dur) / meta.height - c.info.stride) < 0.0001, id);
      for (let frame = 0; frame < 16; frame++) {
        rig.solve(c, (c.dur * frame) / 16, 1, out, 0);
        const p = rig.wt;
        const label = id + ' ' + name + ' phase ' + frame;
        assert.ok(Math.abs(p[head] - p[neck]) < 0.04 * meta.height, label + ' head drift');
        for (const [hip, knee, ankle] of legs) {
          // In side view the knee must lie in front of the hip-to-ankle line.
          const bend =
            (p[knee + 2] - p[hip + 2]) * (p[hip + 1] - p[ankle + 1]) -
            (p[ankle + 2] - p[hip + 2]) * (p[hip + 1] - p[knee + 1]);
          assert.ok(bend > 0, label + ' reversed knee');
        }
      }
    }
    const jump = rig.clips.jump.trs[0];
    let flights = 0;
    for (let k = 4; k < jump.length; k += 3) {
      const threshold = jump[1] + 0.065 * meta.height;
      if (jump[k - 3] < threshold && jump[k] >= threshold) flights++;
    }
    assert.equal(flights, 1, id);
  }
  assert.ok(count >= 146 && armed >= 80 && mages >= 27, [count, armed, mages].join('/'));
});

test('a web, an enrage and a shield hold have real tracks', () => {
  assert.ok(read('legend_spiderqueen').clips.atk4);
  assert.ok(read('wb_sleepless').clips.enrage);
  assert.ok(read('wb_mother_pox').clips.enrage);
  assert.ok(read('bv_maldrec').clips.block.loop);
});

test('long and decorated weapons sit on their own shafts', () => {
  assert.deepEqual(weaponGrip('skullhorn_staff', 'staff', 1.7, true), {
    x: -0.035,
    z: -0.056,
    y: 0.42 * 1.7,
    edge: false,
  });
  assert.ok(weaponGrip('relic_hail', 'great_mace', 1.48, true).edge);
  assert.equal(weaponGrip('relic_hail', 'great_mace', 1.48, false).edge, false);
});

function encounter(id) {
  const opts = world.optsFor(id, { pal: ['Base'], r: 4 }, 1000, 1000, true);
  const enemy = new TripoMonster(0, read(id), opts);
  const player = { x: 1000, y: 0, z: 1001, yaw: Math.PI, damage: () => true };
  const sim = {
    player,
    gameState: 0,
    time: 1,
    event() {},
    knights: [],
    world: { sees: () => true, resolve() {}, groundFor: () => 0, height: () => 0 },
  };
  enemy.aggro = true;
  return { sim, enemy };
}
test('the Sleepless One finishes a scripted attack while watched', () => {
  const { enemy, sim } = encounter('wb_sleepless');
  let contact;
  assert.ok(
    enemy.perform({
      clip: 'jump',
      secs: 1.6,
      at: 0.72,
      fn(m) {
        contact = m.t / m.rig.clips.jump.dur;
      },
    })
  );
  for (let i = 0; i < 97; i++) enemy.update(1 / 60, sim);
  assert.ok(Math.abs(contact - 0.64) < 0.025);
  assert.equal(enemy.state, STATE.MOVE);
});

test('melee damage lands on the reaching hand, not during windup', () => {
  const { enemy, sim } = encounter('bv_maldrec');
  const hits = [];
  sim.player.damage = () => hits.push(enemy.t / enemy.rig.clips.atk4.dur);
  enemy.state = STATE.ATTACK;
  enemy.used = false;
  enemy.yaw = 0;
  enemy.rate = 1;
  enemy.setClip('atk4');
  for (let i = 0; i < 120 && enemy.state === STATE.ATTACK; i++) enemy.update(1 / 60, sim);
  assert.equal(hits.length, 1);
  assert.ok(Math.abs(hits[0] - 0.45) < 0.02);
});
