// Rebuild the encounter animations from their original GLBs. No renderer
// or model service required. See tools/monsters/motion.md for inputs.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { prepareRig } from '../../src/sim/tripo.js';
import { parseGLB, accessor } from '../../src/core/glb.js';
import { angles, humanoid, fallGrip, ramp } from './stance.mjs';

const folder = 'assets/monsters/tripo';
const [, , source, ...selection] = process.argv;
if (!source || !selection.length || path.resolve(source) === path.resolve(folder))
  throw Error('Provide a separate input directory and one or more model IDs');
const original = JSON.parse(fs.readFileSync(path.join(source, 'roster.json')));
const roster = JSON.parse(fs.readFileSync(folder + '/roster.json'));
const weapons = JSON.parse(fs.readFileSync('assets/game/weapons/weapons.json'));
const guide = JSON.parse(fs.readFileSync('tools/monsters/field-guide.json'));
const dawn = JSON.parse(fs.readFileSync('tools/monsters/dawn.json'));
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

// All meshes, inverse binds and images precede the motion in these assets.
// Keep that binary prefix unchanged and replace only the animation tracks.
function writer(g) {
  const j = g.json,
    start = j.animations[0].samplers[0].input;
  const first = j.accessors[start].bufferView;
  if (start !== 7 || j.images.some((i) => i.bufferView >= first)) throw Error('Unexpected mesh layout');
  let length = j.bufferViews[first].byteOffset;
  const parts = [Buffer.from(g.buffer, g.binStart, length)];
  j.bufferViews.length = first;
  j.accessors.length = start;
  j.animations = [];
  j.scenes[0].extras = { clips: {}, motionVersion: 1 };
  function push(data) {
    parts.push(data);
    length += data.length;
    const extra = (4 - (length % 4)) % 4;
    if (extra) {
      parts.push(Buffer.alloc(extra));
      length += extra;
    }
  }
  function track(values, type, extra = {}) {
    const data = Buffer.from(values.buffer, values.byteOffset, values.byteLength);
    const bufferView = j.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: data.length }) - 1;
    push(data);
    const components = { SCALAR: 1, VEC3: 3, VEC4: 4 }[type];
    return (
      j.accessors.push({
        bufferView,
        componentType: values instanceof Float32Array ? 5126 : 5122,
        count: values.length / components,
        type,
        ...extra,
      }) - 1
    );
  }
  return {
    clip(name, dur, frames, info = {}) {
      const samplers = [],
        channels = [];
      const times = Float32Array.from({ length: frames }, (_, i) => (i * dur) / (frames - 1));
      const input = track(times, 'SCALAR', { min: [0], max: [times.at(-1)] });
      j.animations.push({ name, samplers, channels });
      if (Object.keys(info).length) j.scenes[0].extras.clips[name] = info;
      return (node, values, translation = false) => {
        if (!values.every(Number.isFinite)) throw Error('Non-finite ' + name);
        const output = translation
          ? track(Float32Array.from(values), 'VEC3')
          : track(
              Int16Array.from(values, (x) => Math.round(Math.max(-1, Math.min(1, x)) * 32767)),
              'VEC4',
              { normalized: true }
            );
        const sampler = samplers.push({ input, output, interpolation: 'LINEAR' }) - 1;
        channels.push({ sampler, target: { node, path: translation ? 'translation' : 'rotation' } });
      };
    },
    finish() {
      j.buffers[0].byteLength = length;
      let json = Buffer.from(JSON.stringify(j));
      json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 32)]);
      const head = Buffer.alloc(20),
        bin = Buffer.alloc(8);
      head.write('glTF');
      head.writeUInt32LE(2, 4);
      head.writeUInt32LE(28 + json.length + length, 8);
      head.writeUInt32LE(json.length, 12);
      head.write('JSON', 16);
      bin.writeUInt32LE(length);
      bin.writeUInt32LE(0x004e4942, 4);
      return Buffer.concat([head, json, bin, ...parts]);
    },
  };
}

// Find an actual closed grip in the retargeted library. Score all four
// fingers against the shaft line instead of choosing a clip by family.
function grip(rig, side) {
  const joint = (n) => rig.names.findIndex((x) => x.endsWith(':' + side + 'Hand' + n));
  const tips = ['Index4', 'Middle4', 'Ring4', 'Pinky4'].map(joint);
  const hand = joint(''),
    middle = joint('Middle1'),
    index = joint('Index1'),
    little = joint('Pinky1');
  let best = Infinity,
    result;
  const out = new Float32Array(rig.count * 8);
  const vector = (j, k) => [0, 1, 2].map((i) => rig.wt[j * 3 + i] - rig.wt[k * 3 + i]);
  for (const c of Object.values(rig.clips))
    for (let i = 0; i < 8; i++) {
      rig.solve(c, (c.dur * i) / 8, 1, out, 0);
      const palm = vector(middle, hand),
        a = vector(index, little);
      const n = Math.hypot(...a) || 1;
      let score = 0;
      for (const tip of tips) {
        const d = vector(tip, hand).map((x, k) => x - 0.55 * palm[k]);
        const projection = d.reduce((v, x, k) => v + x * a[k], 0) / n;
        score += Math.hypot(...d.map((x, k) => x - (projection * a[k]) / n));
      }
      if (score < best) {
        best = score;
        result = {};
        rig.names.forEach((name, j) => {
          if (name.includes(side + 'Hand') && j !== hand)
            result[name.split(':').at(-1)] = Array.from(rig.rot.slice(4 * j, 4 * j + 4));
        });
      }
    }
  return result;
}

function bake(id) {
  const bytes = fs.readFileSync(path.join(source, id + '.glb'));
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const g = parseGLB(buf),
    meta = structuredClone(original[id]),
    rig = prepareRig(id, meta, buf);
  const j = g.json,
    joints = j.skins[0].joints;
  if (j.scenes[0].extras?.motionVersion) throw Error('Use the original model as input');
  const human = meta.kind === 'humanoid';
  const primary = meta.arms?.right?.[0];
  const weapon = primary ? weapons[primary]?.kind || 'staff' : null;
  const fingers = { ...(weapon && grip(rig, 'Right')), ...(meta.arms?.left?.length && grip(rig, 'Left')) };
  const longHaft = meta.arms?.right?.some((id) =>
    ['spear', 'lance', 'great_axe', 'great_mace'].includes(weapons[id]?.kind)
  );
  const animate = human && humanoid(rig, meta, weapon, longHaft);
  if (human) mend(g, rig, meta);
  const w = writer(g);
  const names = rig.names.map((n) => n.split(':').at(-1));
  // The rolling fall drives weapons underground and twists the two
  // longest robes around opposite legs. Keep the backwards fall here.
  const oneFall = weapon || id === 'drowned_abbot' || id === 'veil_reaper';
  const clips = Object.keys(rig.clips).filter((n) => n !== 'death2' || !oneFall);
  if (oneFall) delete meta.clips.death2;
  if (human && meta.family === 'caster') clips.push('cast');
  if (human) clips.push('brace');
  if (['legend_sleepless', 'legend_mother_pox'].includes(id)) clips.push('enrage');
  if (id === 'legend_spiderqueen') clips.push('atk4');
  for (const name of clips) {
    const c = rig.clips[name];
    if (human && !/^(death|climb)/.test(name)) {
      const { dur, info, samples } = animate(name, c?.dur);
      const write = w.clip(name, dur, samples.length, info);
      for (const [index, n] of names.entries()) {
        if (fingers[n])
          write(
            joints[index],
            samples.flatMap(() => fingers[n])
          );
        else if (samples[0].q[n])
          write(
            joints[index],
            samples.flatMap((s) => s.q[n])
          );
      }
      write(
        joints[0],
        samples.flatMap((s) => s.p.map((v) => v * meta.rigTop)),
        true
      );
      meta.clips[name] = +dur.toFixed(3);
    } else {
      existing(w, meta, rig, name, joints, names, fingers, weapon);
    }
  }
  const packed = ground(id, w.finish(), meta);
  if (packed.length > 3000000) throw Error(id + ' over budget');
  meta.bytes = packed.length;
  if (weapon) meta.fittedGrip = true;
  roster[id] = meta;
  fs.writeFileSync(folder + '/' + id + '.glb', packed);
  for (const entry of [...guide, ...dawn.assets])
    if ((entry.model === id || entry.id === id) && entry.sha256) entry.sha256 = digest(packed);
}
function existing(w, meta, rig, name, joints, names, fingers, weapon) {
  const web = name === 'atk4' && meta.kind === 'spider';
  const c = rig.clips[web ? 'atk3' : name];
  const fall = weapon && name === 'death' ? fallGrip(rig, c, weapon === 'staff', meta) : {};
  const dur = web ? 1.44 : c.dur;
  const write = w.clip(name, dur, c.frames, web ? { contact: 0.45 } : c.info);
  meta.clips[name] = +dur.toFixed(3);
  for (const [j, n] of names.entries()) {
    const rs = c.rots[j],
      ts = c.trs[j];
    if (web) {
      const rotation = [];
      for (let f = 0; f < c.frames; f++) {
        const u = f / (c.frames - 1),
          rear = ramp(u, 0, 0.29) * ramp(u, 0.49, 0.29),
          strike = ramp(u, 0.29, 0.47) * ramp(u, 1, 0.53);
        const fore = n.endsWith('3') || n.endsWith('2');
        const side = n.startsWith('L') ? 1 : -1;
        const q =
          n === 'Body'
            ? angles(-14 * rear + 9 * strike)
            : n === 'Crown'
              ? angles(-10 * rear + 7 * strike)
              : angles(
                  fore ? -24 * rear + 8 * strike : 4 * rear,
                  side * 6 * strike,
                  side * (fore ? 16 * rear + 9 * strike : -3 * rear)
                );
        rotation.push(...q);
      }
      write(joints[j], rotation);
    } else if (fall[n]) write(joints[j], fall[n]);
    else if (fingers[n]) write(joints[j], Array.from({ length: c.frames }, () => fingers[n]).flat());
    else if (rs) write(joints[j], rs);
    if (ts)
      write(
        joints[j],
        Array.from(ts, (v) => (v * meta.rigTop) / meta.height),
        true
      );
  }
}
for (const id of selection) bake(id);
fs.writeFileSync(folder + '/roster.json', JSON.stringify(roster, null, 1));
fs.writeFileSync('tools/monsters/field-guide.json', JSON.stringify(guide, null, 2) + '\n');
fs.writeFileSync('tools/monsters/dawn.json', JSON.stringify(dawn, null, 2) + '\n');
console.log('Baked', selection.length);
// The automatic rig occasionally attached a single hem vertex to a
// fingertip, or split a horn across both upper arms. Work in bind space:
// repair mixed limb assignments before applying the new motion.
function mend(g, rig, meta) {
  const j = g.json,
    mesh = j.meshes[0].primitives[0];
  const { POSITION, JOINTS_0, WEIGHTS_0 } = mesh.attributes;
  const P = accessor(g, POSITION),
    J = accessor(g, JOINTS_0),
    W = accessor(g, WEIGHTS_0);
  const names = rig.names.map((n) => n.split(':').at(-1));
  const h = meta.height;
  rig.solve({ frames: 2, dur: 1, rots: [], trs: [] }, 0, 1, new Float32Array(8 * rig.count), 0);
  const H = names.indexOf('Hips'),
    chest = names.indexOf('Spine2'),
    neck = names.indexOf('Neck');
  const at = (n, k) => rig.wt[3 * n + k] / h;
  const hip = at(H, 1),
    yoke = at(chest, 1);
  const arm = names.map((n) => /Arm|Hand|Shoulder/.test(n));
  const leg = names.map((n) => /Leg|Foot|Toe/.test(n));
  const cloak = ['legend_castellan', 'legend_sleepless', 'court_glass'].includes(meta.id);
  const raw = new DataView(g.buffer),
    stride = j.bufferViews[0].byteStride;
  if (stride !== 52 || j.accessors[JOINTS_0].componentType !== 5121) throw Error('Unexpected body layout');
  const start = g.binStart + (j.bufferViews[0].byteOffset || 0);
  const A = j.accessors[JOINTS_0].byteOffset,
    B = j.accessors[WEIGHTS_0].byteOffset;
  for (let v = 0; v < P.length / 3; v++) {
    const y = P[3 * v + 1] / meta.rigTop,
      lateral = Math.abs(P[3 * v + 2] / meta.rigTop - at(H, 2));
    const row = 4 * v;
    let arms = 0,
      legs = 0;
    for (let k = row; k < row + 4; k++) {
      if (arm[J[k]]) arms += W[k];
      if (leg[J[k]]) legs += W[k];
    }
    const hem = y < hip + 0.04 && lateral < 0.215 && arms > 0 && legs > 0.2;
    const crest = arms > 0 ? ramp(y, yoke - 0.02, yoke + 0.09) * ramp(lateral, 0.2, 0.068) : 0;
    const cloth =
      y < hip - 0.025 &&
      legs > 0 &&
      lateral < 0.055 &&
      /morel|gown|widow|dowager|bride|abbot|jarmother|painter|sorvane|orderly|sinker|scholar|prior|kelp|hag|reaper|sleeper|reader|monk|cantor/.test(
        meta.id
      );
    const train = cloak && y < hip + 0.13 && P[3 * v] / meta.rigTop < at(H, 0) + 0.04 && legs < 0.4;
    const boot = meta.id === 'dawn_rust' && y < 0.185 && P[v * 3 + 2] > 0;
    // Keep the Bell Tyrant's mitts rigid. The Kelp creature also
    // has fused fingers, with some of the sleeve bound to its thumb.
    const mitt = ['bell_tyrant', 'dawn_sinker', 'dawn_kelp'].includes(meta.id) && arms > 0;
    const sleeve = meta.id === 'dawn_kelp' && y > 0.47 && arms > 0 && P[v * 3 + 2] < 0;
    const mantle = meta.id === 'dawn_hrymgar' && legs > 0 && y > 0.46 && P[v * 3] < 0;
    const back = ['dawn_hrymgar', 'veil_reaper'].includes(meta.id) && P[v * 3] < 0 && lateral < 0.29 && arms > 0;
    const cuff = meta.id === 'dawn_sinker' && y > 0.29 && y < 0.5 && P[v * 3 + 2] > 0.125 && arms > 0.12 && legs > 0;
    if (!(hem || crest || cloth || train || boot || mitt || sleeve || back || cuff || mantle)) continue;
    const weights = new Map();
    const add = (n, w) => weights.set(n, (weights.get(n) || 0) + w);
    for (let k = row; k < row + 4; k++) {
      const n = J[k],
        w = W[k];
      // Shallow overlapping garments picked up a distant bone across
      // the surface. Return them to the closer link before seam smoothing.
      if (sleeve && names[n].startsWith('LeftHand')) {
        const upper = ramp(y, 0.55, 0.68);
        add(names.indexOf('LeftArm'), w * upper);
        add(names.indexOf('LeftForeArm'), w * (1 - upper));
      } else if (mantle && leg[n]) {
        const hold = ramp(y, 0.46, 0.62);
        add(n, w * (1 - hold));
        add(chest, w * hold);
      } else if (back && arm[n]) {
        const torso = ramp(lateral, 0.29, 0.175);
        add(n, w * (1 - torso));
        add(chest, w * torso);
      } else if (cuff && leg[n]) add(names.indexOf('RightForeArm'), w);
      else if (mitt && names[n].includes('Hand'))
        add(names.indexOf(names[n].startsWith('Right') ? 'RightHand' : 'LeftHand'), w);
      else if (boot) {
        const shin = ramp(y, 0.087, 0.185);
        add(n, w * shin);
        add(names.indexOf('RightFoot'), w * (1 - shin));
      } else if (train && !/Hand|ForeArm/.test(names[n])) {
        const lift = ramp(y, hip - 0.13, hip + 0.13);
        add(H, w * (1 - lift));
        add(chest, w * lift);
      } else if (arm[n] && crest) {
        add(n, w * (1 - crest));
        const head = ramp(y, at(neck, 1) - 0.05, at(neck, 1) + 0.035);
        add(chest, w * crest * (1 - head));
        add(names.indexOf('Head'), w * crest * head);
      } else if (hem && arm[n]) add(H, w);
      else if (cloth && names[n].endsWith('UpLeg')) {
        const keep = ramp(lateral, 0.009, 0.055);
        add(n, w * keep);
        add(H, w * (1 - keep));
      } else add(n, w);
    }
    const sorted = [...weights].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = sorted.reduce((sum, pair) => sum + pair[1], 0);
    for (let k = 0; k < 4; k++) {
      const [n, w] = sorted[k] || [0, 0];
      raw.setUint8(start + stride * v + A + k, n);
      raw.setFloat32(start + stride * v + B + k * 4, w / sum, true);
    }
  }
}
function deform(g, rig, meta, all = false) {
  const a = g.json.meshes[0].primitives[0].attributes;
  const positions = accessor(g, a.POSITION),
    joints = accessor(g, a.JOINTS_0),
    weights = accessor(g, a.WEIGHTS_0);
  const dq = new Float32Array(rig.count * 8),
    inv = 1 / meta.height;
  const foot = [];
  for (let i = 0; i < positions.length; i += 3) {
    if (all || positions[i + 1] < 0.34 * meta.rigTop || meta.kind !== 'humanoid' || i % 15 === 0) foot.push(i);
  }
  return (c, u, vertices) => {
    rig.solve(c, c.dur * u, 1, dq, 0);
    let low = Infinity;
    for (let n = 0; n < foot.length; n++) {
      const i = foot[n],
        k = (i / 3) * 4,
        r = joints[k] * 8;
      let x = 0,
        y = 0,
        z = 0,
        w = 0,
        a = 0,
        b = 0,
        d = 0,
        e = 0;
      for (let s = k; s < k + 4; s++) {
        let wt = weights[s];
        if (!wt) continue;
        const j = joints[s] * 8;
        if (j !== r && dq[j] * dq[r] + dq[j + 1] * dq[r + 1] + dq[j + 2] * dq[r + 2] + dq[j + 3] * dq[r + 3] < 0)
          wt = -wt;
        x += wt * dq[j];
        y += wt * dq[j + 1];
        z += wt * dq[j + 2];
        w += wt * dq[j + 3];
        a += wt * dq[j + 4];
        b += wt * dq[j + 5];
        d += wt * dq[j + 6];
        e += wt * dq[j + 7];
      }
      const q = x * x + y * y + z * z + w * w;
      const ry =
        positions[i + 1] +
        (2 *
          ((x * y + w * z) * positions[i] - (x * x + z * z) * positions[i + 1] + (y * z - w * x) * positions[i + 2])) /
          q;
      const ty = (2 * (w * b - y * e + z * a - x * d)) / q;
      const height = ry / meta.rigTop + (ty + rig.lift) * inv;
      low = Math.min(low, height);
      if (vertices) {
        const rx =
          positions[i] +
          (2 *
            ((x * y - w * z) * positions[i + 1] -
              (y * y + z * z) * positions[i] +
              (x * z + w * y) * positions[i + 2])) /
            q;
        const rz =
          positions[i + 2] +
          (2 *
            ((x * z - w * y) * positions[i] +
              (y * z + w * x) * positions[i + 1] -
              (x * x + y * y) * positions[i + 2])) /
            q;
        vertices[i] = rx / meta.rigTop + ((2 * (w * a - x * e + y * d - z * b)) / q) * inv;
        vertices[i + 1] = height;
        vertices[i + 2] = rz / meta.rigTop + ((2 * (w * d - z * e + x * b - y * a)) / q) * inv;
      }
    }
    return low;
  };
}

// A hard boundary between skin weights on the same piece of cloth can
// pull a triangle apart. Find those edges in posed space and diffuse the
// four largest influences locally. Leave unstressed surfaces untouched.
function smoothSeams(g, rig, meta) {
  const mesh = g.json.meshes[0].primitives[0],
    pos = accessor(g, mesh.attributes.POSITION);
  const idx = accessor(g, mesh.indices),
    count = pos.length / 3;
  const A = mesh.attributes.JOINTS_0,
    B = mesh.attributes.WEIGHTS_0;
  // Beasts have packed 16-bit indices; the human bodies use one
  // interleaved stream with 8-bit indices. Read layout from the GLB.
  const raw = new DataView(g.buffer);
  const field = (index, width) => {
    const a = g.json.accessors[index],
      v = g.json.bufferViews[a.bufferView];
    const base = g.binStart + (v.byteOffset || 0) + (a.byteOffset || 0);
    return (i, k) => base + i * (v.byteStride || width * 4) + k * width;
  };
  const byte = g.json.accessors[A].componentType === 5121;
  const joint = field(A, byte ? 1 : 2),
    weight = field(B, 4);
  const edges = [],
    paired = new Map();
  const dist = (P, a, b) =>
    Math.sqrt((P[a * 3] - P[b * 3]) ** 2 + (P[a * 3 + 1] - P[b * 3 + 1]) ** 2 + (P[a * 3 + 2] - P[b * 3 + 2]) ** 2);
  const edge = (a, b) => edges.push(a, b, dist(pos, a, b) / meta.rigTop);
  for (let i = 0; i < idx.length; i += 3) {
    edge(idx[i], idx[i + 1]);
    edge(idx[i + 1], idx[i + 2]);
    edge(idx[i + 2], idx[i]);
  }
  // Join positions split by a UV seam as well.
  for (let i = 0; i < count; i++) {
    const k = pos[3 * i] + ',' + pos[3 * i + 1] + ',' + pos[3 * i + 2];
    if (paired.has(k)) edge(i, paired.get(k));
    else paired.set(k, i);
  }
  const P = new Float32Array(pos.length);
  // When the body crumples, test both the recoil and the resting
  // pose. A tight hem can span two knees that fold in opposite directions.
  // Closely spaced bones on some rigs turn past one another briefly.
  // Densely sample those falls so seams within a single frame are caught.
  const detailed = ['dawn_kelp', 'dawn_hrymgar', 'veil_reaper', 'toll_eater', 'dawn_sinker', 'root_ghoul'].includes(
    meta.id
  );
  const falls = rig.deaths.map((name) => [
    name,
    detailed ? Array.from({ length: 49 }, (_, i) => i / 48) : [0.14, 0.27, 0.34, 0.39, 0.43, 0.48, 0.56, 0.69, 0.83, 1],
  ]);
  // Large fused sleeves need more iterations around the elbow.
  const passes = ['dawn_kelp', 'dawn_hrymgar'].includes(meta.id) ? 62 : 21;
  for (let pass = 0; pass < passes; pass++) {
    const hot = new Map();
    const skin = deform(g, rig, meta, true);
    const link = (a, b) => {
      if (!hot.has(a)) hot.set(a, new Set());
      hot.get(a).add(b);
    };
    for (const [name, times] of [
      ['walk', [0.04, 0.5]],
      ['run', meta.kind === 'humanoid' ? [0, 0.25, 0.5, 0.75] : [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875]],
      ['atk1', [0.24, 0.45, 0.65]],
      ['atk2', meta.kind === 'humanoid' ? [0.45] : [0.2, 0.4, 0.5, 0.65]],
      ['atk3', meta.kind === 'humanoid' ? [0.26] : [0.2, 0.4, 0.5, 0.65]],
      ['jump', [0.66]],
      ...falls,
    ]) {
      for (const t of times) {
        skin(rig.clips[name], t, P);
        for (let i = 0; i < edges.length; i += 3) {
          const a = edges[i],
            b = edges[i + 1];
          if (dist(P, a, b) - edges[i + 2] > 0.047) {
            link(a, b);
            link(b, a);
          }
        }
      }
    }
    if (!hot.size) break;
    const J = accessor(g, A),
      W = accessor(g, B);
    for (const [a, others] of hot) {
      const blended = new Map();
      const share = (v, s) => {
        for (let k = v * 4; k < v * 4 + 4; k++) blended.set(J[k], (blended.get(J[k]) || 0) + s * W[k]);
      };
      share(a, 0.52);
      for (const v of others) share(v, 0.48 / others.size);
      const top = [...blended].sort((p, q) => q[1] - p[1]).slice(0, 4);
      const sum = top.reduce((n, item) => n + item[1], 0);
      for (let k = 0; k < 4; k++) {
        const [bone, w] = top[k] || [0, 0];
        if (byte) raw.setUint8(joint(a, k), bone);
        else raw.setUint16(joint(a, k), bone, true);
        raw.setFloat32(weight(a, k), w / sum, true);
      }
    }
  }
}

// Fit the vertical track to the mesh after skinning. Keep the airborne
// interval of a jump or run, and leave flights and burrowing untouched.
function ground(id, packed, meta) {
  const buf = packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.length);
  const g = parseGLB(buf),
    rig = prepareRig(id, meta, buf);
  smoothSeams(g, rig, meta);
  const lowest = deform(g, rig, meta);
  for (const anim of g.json.animations) {
    const c = rig.clips[anim.name];
    if (/^(fly|burrow|emerge|climb)/.test(c.name)) continue;
    const key = anim.channels.find((t) => t.target.path === 'translation');
    if (!key) continue;
    const tr = accessor(g, anim.samplers[key.sampler].output);
    const last = tr.length / 3 - 1;
    const loop = c.loop,
      fall = c.name.startsWith('death');
    const human = meta.kind === 'humanoid';
    if (
      human &&
      !fall &&
      !/^(walk|run|jump|idle)/.test(c.name) &&
      !['legend_sleepless', 'legend_castellan', 'carrion_bride'].includes(id)
    )
      continue;
    const changes = [];
    for (let i = 0; i <= last; i++) {
      const floor = lowest(c, i / last);
      changes.push(c.name.startsWith('walk') || c.name.startsWith('idle') || fall ? -floor : Math.max(0, -floor));
    }
    // Symmetric smoothing over adjacent samples avoids high frequency
    // chatter when a different toe becomes the lowest vertex.
    const value = (i) => changes[loop ? (i + last) % last : Math.min(last, Math.max(0, i))];
    for (let i = 0; i <= last; i++) {
      const dy = (value(i - 2) + 4 * value(i - 1) + 6 * value(i) + 4 * value(i + 1) + value(i + 2)) / 16;
      tr[i * 3 + 1] += meta.rigTop * dy;
    }
  }
  return Buffer.from(buf);
}
