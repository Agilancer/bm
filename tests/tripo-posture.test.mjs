import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { prepareRig } from '../src/sim/tripo.js';
import { quatRotate } from '../src/core/math.js';
import { LAIRS, PACK_CREATURES } from '../src/core/tripo-monsters.js';

const dir = new URL('../assets/monsters/tripo/', import.meta.url);
const roster = JSON.parse(readFileSync(new URL('roster.json', dir)));
const models = new Set([
  ...Object.keys(roster).filter(id => /^(court_|legend_|dawn_)/.test(id)),
  ...LAIRS.flatMap(l => l.locals || []),
  ...Object.values(PACK_CREATURES),
  'drowned_abbot', 'lamplighter',
].filter(id => roster[id].kind === 'humanoid'));

// The skinning rotations remove the bind pose, so the angles are comparable
// even when two adjacent joints have different local axes.
function angle(q, i, j) {
  let dot = 0;
  for (let k = 0; k < 4; k++) dot += q[i * 4 + k] * q[j * 4 + k];
  return 2 * Math.acos(Math.min(1, Math.abs(dot))) * 180 / Math.PI;
}

test('retargeted humanoids keep their hips and gaze forward and share turns across the spine and neck', () => {
  assert.ok(models.size >= 69);
  for (const id of models) {
    const b = readFileSync(new URL(id + '.glb', dir));
    const rig = prepareRig(id, roster[id], b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    const out = new Float32Array(rig.count * 8);
    const joint = name => rig.names.findIndex(n => n.endsWith(':' + name));
    const [left, right, hips, spine, mid, chest, neck, head] =
      ['LeftUpLeg', 'RightUpLeg', 'Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head'].map(joint);
    const gaze = new Float32Array(3);
    // These meshes face +X in bind space. The game moves along +Z at yaw zero.
    const forward = [1, 0, 0];
    for (const [name, clip] of Object.entries(rig.clips)) {
      const moving = /^(walk|run)/.test(name) || name === 'idle';
      assert.ok(clip.frames > 1, `${id} ${name} needs animation frames`);
      for (let f = 0; f < clip.frames; f++) {
        rig.solve(clip, clip.dur * f / (clip.frames - 1), 1, out, 0);
        const { pq, wt } = rig;
        function check(part, degrees, max) {
          if (!(degrees <= max)) assert.fail(`${id} ${name} frame ${f}: ${part} at ${degrees.toFixed(1)} degrees (max ${max})`);
        }
        check('look', angle(pq, chest, head), 65.1);
        check('neck', angle(pq, chest, neck), 32);
        check('head', angle(pq, neck, head), 38);
        check('spine', Math.max(angle(pq, hips, spine), angle(pq, spine, mid), angle(pq, mid, chest)), 45);
        if (moving) {
          const dx = wt[left * 3] - wt[right * 3], dz = wt[left * 3 + 2] - wt[right * 3 + 2];
          check('hips', Math.abs(Math.atan2(dz, dx)) * 180 / Math.PI, 45);
          quatRotate(gaze, 0, pq, head * 4, forward, 0);
          check('pitch', Math.asin(Math.abs(gaze[1])) * 180 / Math.PI, 30);
          check('gaze', Math.abs(Math.atan2(gaze[0], gaze[2])) * 180 / Math.PI, 35);
        }
      }
    }
  }
});
