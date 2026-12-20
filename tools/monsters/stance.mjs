// Offline pose authoring for the December encounter sets. Angles are
// degrees, lengths are fractions of standing height. +Z faces the player.
const { sin, cos, PI, sqrt, hypot, max, min } = Math;
const rad = PI / 180,
  cycle = 2 * PI;
export const clamp = (x, a = 0, b = 1) => max(a, min(b, x));
const smooth = (t) => t * t * (3 - 2 * t);
export const ramp = (x, a, b) => smooth(clamp((x - a) / (b - a)));
const pulse = (u, a, b, c) => ramp(u, a, b) * ramp(u, c, b);
const add = (a, b, k = 1) => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
const sub = (a, b) => add(a, b, -1);
const scale = (a, k) => a.map((x) => x * k);
const dot = (a, b) => a.reduce((v, x, i) => v + x * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (v) => hypot(...v);
const unit = (v) => scale(v, 1 / max(1e-9, len(v)));
const perp = (v, n) => unit(add(v, n, -dot(v, n)));
const inv = (q) => [-q[0], -q[1], -q[2], q[3]];
export const mul = (a, b) => [...add(add(cross(a, b), a, b[3]), b, a[3]), 2 * a[3] * b[3] - dot(a, b)];
const rotate = (q, v) => add(v, cross(q, add(cross(q, v), v, q[3])), 2);
const X = [1, 0, 0],
  Y = [0, 1, 0],
  Z = [0, 0, 1],
  I = [0, 0, 0, 1];
const turn = (axis, d) => [...scale(axis, sin((rad * d) / 2)), cos((rad * d) / 2)];
export const angles = (pitch = 0, yaw = 0, roll = 0) => mul(turn(Y, yaw), mul(turn(X, pitch), turn(Z, roll)));
const fromTo = (v, w) => {
  const a = unit(v),
    b = unit(w),
    d = dot(a, b);
  return d < -0.999999 ? turn(perp(Math.abs(a[0]) > 0.6 ? Y : X, a), 180) : unit([...cross(a, b), 1 + d]);
};
const frame = (v, w, x, y) => {
  const q = fromTo(v, x),
    n = unit(x);
  const a = perp(rotate(q, w), n),
    b = perp(y, n);
  return mul(turn(n, Math.atan2(dot(n, cross(a, b)), dot(a, b)) / rad), q);
};

// Solve the elbow/knee in a plane selected by pole. Keep a small amount
// of flex at full extension so the bend never flips as a foot plants.
function hinge(a, b, goal, pole) {
  const d = clamp(len(goal), Math.abs(a - b) + 0.001, (a + b) * 0.996);
  const dir = unit(goal),
    along = (d * d + a * a - b * b) / (2 * d);
  const first = add(scale(dir, along), perp(pole, dir), sqrt(max(0, a * a - along * along)));
  return [first, sub(scale(dir, d), first)];
}

const front = angles(0, -90);
const sides = ['Left', 'Right'];
export function humanoid(rig, meta, weapon, longHaft) {
  const names = rig.names.map((n) => n.split(':').at(-1));
  const rest = {},
    bind = {},
    pos = {},
    local = {},
    world = {},
    offset = {},
    parent = {};
  for (const [j, n] of names.entries()) {
    const p = (parent[n] = names[rig.parent[j]]);
    rest[n] = Array.from(rig.restR.slice(4 * j, 4 * j + 4));
    offset[n] = scale(Array.from(rig.restT.slice(3 * j, 3 * j + 3)), 1 / meta.height);
    bind[n] = mul(bind[p] || front, rest[n]);
    pos[n] = add(pos[p] || [0, 0, 0], rotate(bind[p] || front, offset[n]));
  }
  const vector = (a, b) => sub(pos[b], pos[a]);
  const axis = (side, part, child) => vector(side + part, side + child);
  const hands = {},
    legs = {},
    arms = {};
  const { family } = meta;
  const brute = family === 'brute',
    feral = family === 'feral' && !weapon;
  const horn = family === 'goat',
    shamble = family === 'shambler',
    stalk = family === 'stalker';
  const shield = !!meta.arms?.left?.length;
  let leg = 0,
    standing = 0;
  for (const side of sides) {
    const hand = side + 'Hand';
    const f = unit(vector(hand, hand + 'Middle1'));
    const a = perp(vector(hand + 'Pinky1', hand + 'Index1'), f);
    hands[side] = { f, a };
    const leg1 = axis(side, 'UpLeg', 'Leg'),
      leg2 = axis(side, 'Leg', 'Foot');
    const foot = pos[side + 'Foot'],
      l = len(leg1) + len(leg2);
    legs[side] = { leg1, leg2, sole: foot[1], drop: pos.Hips[1] - pos[side + 'UpLeg'][1] };
    leg += l * 0.5;
    standing += (l + foot[1] + legs[side].drop) * 0.5;
    arms[side] = [axis(side, 'Arm', 'ForeArm'), axis(side, 'ForeArm', 'Hand')];
  }
  const place = (n, delta) => {
    const p = parent[n];
    world[n] = mul(delta, bind[n]);
    local[n] = mul(inv(world[p] || I), world[n]);
    if (p) pos[n] = add(pos[p], rotate(world[p], offset[n]));
  };
  const shoulderLine = vector('RightArm', 'LeftArm');
  const bias = Math.atan2(shoulderLine[2], shoulderLine[0]) / rad;
  const width = clamp(Math.abs(pos.LeftUpLeg[0] - pos.RightUpLeg[0]) * 0.5, 0.04, 0.15);
  const neutral = brute || horn ? 0.09 : feral ? 0.12 : 0.076;
  const hipHeight = standing - leg * neutral;
  const cadence = clamp(sqrt(meta.height / 1.9), 0.82, 1.35);
  const stride = (run, variant) => leg * (run ? 2.8 : 1.45) * (variant === 2 ? 0.88 : variant === 3 ? 1.07 : 1);
  function animate(name, duration) {
    const walk = name.startsWith('walk'),
      run = name.startsWith('run'),
      move = walk || run;
    const idle = name.startsWith('idle'),
      jump = name === 'jump',
      block = name === 'block';
    const attack = name.startsWith('atk'),
      cast = name === 'cast',
      bash = name === 'bash';
    const brace = name === 'brace';
    const roar = name === 'roar' || name === 'enrage',
      flinch = name.startsWith('hit');
    const variant = Number(name.at(-1)) || 1;
    const clipspeed = run ? 0.72 : 1.18;
    const dur = brace
      ? 0.84
      : move
        ? clipspeed * cadence * (variant === 2 ? 1.09 : variant === 3 ? 0.9 : 1)
        : idle
          ? [0, 3.1, 4.2, 5.4][variant] * cadence
          : jump
            ? 1.24
            : block
              ? 1.8
              : cast
                ? 1.42
                : roar
                  ? 1.96
                  : flinch
                    ? 0.6
                    : bash
                      ? 1
                      : attack
                        ? [0, 1.32, 1.47, 1.66, 1.22, 1.56][variant] * cadence
                        : duration;
    const count = Math.round(dur * 30),
      samples = [],
      travel = stride(run, variant);
    const info = move
      ? { stride: +travel.toFixed(5) }
      : block
        ? { loop: true }
        : attack || cast || bash
          ? { contact: 0.45 }
          : jump
            ? { contact: 0.64 }
            : {};
    for (let i = 0; i <= count; i++) {
      const u = i === count && (move || idle || block) ? 0 : i / count;
      const phase = cycle * u,
        breath = sin(phase * (idle && variant !== 1 ? 2 : 1));
      const beat = move ? cos(phase) : 0,
        sway = move ? sin(phase) : 0;
      const wind = pulse(u, 0, 0.265, 0.45),
        drive = pulse(u, 0.26, 0.45, 0.94),
        settle = pulse(u, 0.47, 0.66, 0.98);
      const impact = attack || cast || bash ? drive : 0,
        prep = attack || cast || bash ? wind : 0;
      const lift = jump ? sin(PI * clamp((u - 0.21) / 0.43)) : 0;
      const crouch = brace ? 0.48 * ramp(u, 0, 0.87) : jump ? pulse(u, 0, 0.15, 0.29) + pulse(u, 0.55, 0.68, 0.98) : 0;
      const rage = name === 'enrage';
      const rally = rage ? 1.42 * ramp(u, 0.04, 0.33) * ramp(u, 1, 0.72) : roar ? pulse(u, 0.06, 0.38, 0.98) : 0,
        hurt = flinch ? pulse(u, 0, 0.28, 1) : 0;
      const turn = (variant === 2 ? -1 : 1) * (impact - prep);
      const rhythm = move ? sin(phase * 2) : breath;
      const strideYaw = (run ? 10 : 7) * beat;
      const hipYaw = -strideYaw + turn * 9 + (idle ? 3 * breath : 0);
      const lean =
        (feral ? 17 : shamble ? 9 : brute ? 5 : 2) +
        (run ? 9 : 0) +
        6 * impact -
        5 * prep -
        7 * rally +
        13 * crouch -
        14 * hurt;
      const look = flinch
        ? (variant === 2 ? 12 : -6) * hurt
        : idle
          ? variant === 2
            ? 14 * sin(phase)
            : variant === 3
              ? 10 * breath
              : 3 * breath
          : 0;
      const roll = (shamble ? 5 : 2) * sway + turn * 3 + (variant === 2 ? -9 : 5) * hurt + (rage ? 4 * breath : 0);
      const stepDown = (move ? (run ? 0.05 : 0.012) : -0.005) * leg;
      const bounce = move ? leg * (run ? 0.077 : 0.032) * -cos(2 * phase - (run ? 1.9 : 0)) : 0;
      pos.Hips = [
        0.018 * sway,
        hipHeight -
          stepDown +
          bounce +
          leg * (0.4 * lift - 0.27 * crouch - 0.044 * impact - 0.028 * prep - 0.042 * hurt) +
          0.004 * rhythm,
        0.039 * impact - 0.024 * prep - 0.034 * hurt,
      ];
      place('Hips', angles(lean * 0.21, hipYaw, roll * 0.45));
      const chestYaw = (run ? 11 : 6) * beat + turn * 21 + look * 0.34 + bias * 0.78;
      for (const [j, n] of ['Spine', 'Spine1', 'Spine2'].entries()) {
        const w = (j + 1) / 3;
        place(
          n,
          angles(
            lean * (0.21 + 0.79 * w) + w * rhythm * 1.9,
            hipYaw + (chestYaw - hipYaw) * w,
            roll * (0.45 + 0.55 * w)
          )
        );
      }
      // The skull follows the target; split the look between both joints.
      const pitch = (feral ? 8 : shamble ? 5 : 1) + 2 * breath + 4 * impact - 8 * rally + 5 * crouch - 5 * hurt;
      place('Neck', angles((lean + pitch) * 0.5, (chestYaw + look) * 0.5, roll * 0.6));
      place('Head', angles(pitch, look + turn * 5 + beat * 2, roll * 0.19 + (variant === 2 ? -7 : 3) * hurt));
      for (const side of sides) {
        const sign = side === 'Left' ? 1 : -1;
        const { leg1, leg2, sole } = legs[side];
        const t = (u + (sign < 0 ? 0.5 : 0)) % 1,
          support = run ? 0.365 : 0.58;
        const swing = clamp((t - support) / (1 - support));
        const swingArc = sin(PI * swing);
        // Constant backward travel in stance, rounded heel recovery on the return.
        const z = move ? travel * (support * 0.5 - t + smooth(swing)) : sign * (0.033 + prep * 0.012 + impact * 0.035);
        const footX = sign * (width + (move ? 0.023 : 0.037) + (brute ? 0.012 : 0));
        const base = add(pos.Hips, rotate(world.Hips, offset[side + 'UpLeg']));
        const rollOff = move ? pulse(t, support * 0.64, support + (1 - support) * 0.18, 0.94) : 0;
        const footPitch = (run ? 25 : 13) * rollOff - (move ? 6 * sin(PI * clamp((t - 0.8) / 0.2)) : 0) + lift * 13;
        // The Rust Chief was rigged with the entire right boot behind
        // its ankle. Translate the contact point as well as its sole.
        const rust = meta.id === 'dawn_rust' && sign < 0;
        const sleeper = meta.id === 'legend_sleeper';
        const target = [
          footX,
          sole +
            (move ? leg * (run ? 0.29 : 0.139) * swingArc ** 2 : 0) +
            rollOff * 0.019 +
            leg * lift * (0.51 + sign * 0.07),
          z + (rust ? 0.14 : 0),
        ];
        const [upper, lower] = hinge(len(leg1), len(leg2), sub(target, base), [sign * (move ? 0.13 : 0.28), 0, 1]);
        place(side + 'UpLeg', fromTo(leg1, upper));
        place(side + 'Leg', fromTo(leg2, lower));
        const toe = rotate(front, rotate(mul(inv(front), bind[side + 'Foot']), offset[side + 'ToeBase']));
        const footYaw = sleeper ? -Math.atan2(toe[0], toe[2]) / rad : 0;
        place(side + 'Foot', angles(footPitch, footYaw + sign * (move ? 0 : 4)));
        // Toe chain inherits the foot and rolls gently off the ball.
        local[side + 'ToeBase'] = mul(mul(inv(bind[side + 'Foot']), angles(-footPitch * 0.54)), bind[side + 'ToeBase']);
        const right = sign === -1,
          armed = right ? !!weapon : shield;
        const [arm, fore] = arms[side],
          reach = len(arm) + len(fore);
        place(side + 'Shoulder', angles(lean + 1.9 * rhythm, chestYaw, roll));
        const shoulder = add(pos[side + 'Shoulder'], rotate(world[side + 'Shoulder'], offset[side + 'Arm']));
        // Drive through the shoulder, then the elbow and finally the wrist.
        const active = cast
          ? right
          : bash
            ? !right
            : attack && (right || (!weapon && (variant === 2 || variant === 3)));
        const push = active ? impact : 0,
          windup = active ? prep : 0;
        const high = variant === 3 || variant === 5,
          thrust = variant === 2 || variant === 4 || cast;
        const swingArm = move ? -beat * sign * (run ? 0.34 : 0.26) : 0;
        const ready = shield && !right,
          guard = ready ? (block ? 1 : 0.24) : 0;
        const staff = right && weapon === 'staff';
        const heavy = right && weapon === 'great_mace';
        const pike = right && (weapon === 'lance' || weapon === 'spear');
        const carry = staff || pike || heavy;
        const spread = feral ? 0.38 : stalk ? 0.26 : 0.22;
        const breathe = breath * 0.025;
        let out = armed ? 0.2 : spread;
        let down = armed ? (carry ? 0.45 : 0.63) : feral ? 0.6 : 0.85;
        let forward = armed ? (carry ? 0.55 : 0.42) : feral ? 0.49 : 0.16;
        if (run) {
          forward += 0.12;
          down -= 0.13;
        }
        if (armed) {
          forward += swingArm * 0.42;
          down -= swingArm * 0.21;
          if (right && carry) {
            out += staff ? 0.32 : 0.14;
            down -= 0.045;
          }
        } else {
          forward += swingArm;
          down -= 0.35 * max(0, swingArm);
        }
        if (ready) {
          out = 0.08 - 0.29 * guard;
          down = 0.4 - 0.18 * guard;
          forward = 0.52 + 0.21 * guard;
        }
        if (variant === 2 && idle) {
          forward += 0.06 * breath;
          down -= 0.09 * breath;
        }
        if (variant === 3 && idle) out += 0.06 * breath;
        out += 0.21 * rally + 0.13 * lift + 0.06 * hurt;
        down += breathe - 0.43 * rally - 0.26 * lift - 0.18 * hurt - 0.12 * crouch;
        forward += 0.11 * rally + 0.08 * crouch - 0.15 * hurt;
        // Sweep the butt of a lance or alternate greataxe outside the hip.
        const clearance = right && longHaft && attack ? pulse(u, 0.02, 0.226, 0.55) : 0;
        out += 0.15 * clearance + (right && longHaft && attack ? 0.225 * settle : 0);
        out += windup * (thrust ? 0.05 : 0.36) - push * (staff ? 0.075 : thrust ? 0.22 : 0.36);
        forward += windup * (thrust ? -0.29 : -0.17);
        down -= windup * (high ? 0.95 : thrust ? 0.13 : 0.59);
        forward += (1.02 - forward) * push;
        down += (0.04 - down) * push;
        if (attack && active && !thrust) {
          out -= 0.16 * settle;
          down += 0.21 * settle;
        }
        const delta = scale([sign * out, -down, forward], reach);
        const [bicep, elbow] = hinge(len(arm), len(fore), delta, [sign * 0.59, -1, -0.6]);
        const armDelta = fromTo(arm, bicep),
          foreDelta = fromTo(fore, elbow);
        place(side + 'Arm', armDelta);
        place(side + 'ForeArm', foreDelta);
        let wrist = foreDelta;
        if (armed) {
          const { f, a } = hands[side];
          if (right) {
            // The index-to-pinky line is the shaft axis. Keep it outboard
            // on a sprint and point it through the strike, never at the face.
            const slope = (staff ? 4 : pike ? 53 : heavy ? 32 : 38) + swingArm * 18;
            const tilt =
              slope +
              (thrust ? 8 : high ? -49 : -28) * windup +
              ((staff && cast ? 45 : thrust ? 85 : 76) - slope) * push +
              (active && !thrust ? 19 * settle : 0) -
              16 * rally;
            const fan = staff
              ? -2 - 7 * push
              : 11 + windup * 23 - 25 * clearance - (longHaft && attack ? 10 * settle : 0) - (thrust ? 8 : 20) * push;
            const q = angles(tilt, staff ? 10 * push : 0, fan);
            wrist = frame(a, f, rotate(q, Y), rotate(q, Z));
          } else {
            const q = angles(-6 + 6 * impact, 26 - 19 * guard - 13 * push, 3 * beat);
            wrist = frame(f, a, rotate(q, [0, -0.85, 0.53]), rotate(q, [0, 0.53, 0.85]));
          }
        }
        place(side + 'Hand', wrist);
      }
      samples.push({ p: pos.Hips, q: { ...local } });
    }
    return { name, dur, info, samples };
  }
  return animate;
}

// As the body falls backwards, roll the wrist so the weapon settles
// alongside the forearm instead of driving the tip into the floor.
export function fallGrip(rig, clip, staff, meta) {
  const H = meta.height;
  // Gorehorn's head projects well beyond his hands. Keep the falling
  // axe to the side of his horns rather than sweeping it forward.
  const forward = meta.id === 'legend_gorehorn' ? 0 : 0.78;
  const h = rig.hand,
    out = new Float32Array(rig.count * 8);
  const arm = rig.parent[rig.parent[h]],
    track = { RightArm: [], RightHand: [] };
  const bone = (n) => rig.names.findIndex((k) => k.endsWith(':RightHand' + n));
  const rest = (n) => Array.from(rig.restT.slice(3 * bone(n), 3 * bone(n) + 3));
  const axis = perp(sub(rest('Index1'), rest('Pinky1')), unit(rest('Middle1')));
  const orientation = (j) => Array.from(rig.wq.slice(4 * j, 4 * j + 4));
  for (let i = 0; i < clip.frames; i++) {
    const t = i / (clip.frames - 1);
    rig.solve(clip, clip.dur * t, 1, out, 0);
    const wrist = orientation(h),
      fore = orientation(rig.parent[h]);
    const a = rotate(wrist, axis);
    const land = ramp(t, 0.25, 0.438);
    const upper = orientation(arm),
      parent = orientation(rig.parent[arm]);
    const at = (j) => Array.from(rig.wt.slice(j * 3, j * 3 + 3));
    const reach = sub(at(h), at(arm));
    const target = add(reach, [-0.093 * (1 - land), 0.058 * land, 0], H);
    const lift = fromTo(reach, target);
    track.RightArm.push(...mul(inv(parent), mul(lift, upper)));
    const projected = unit([a[0], 0, a[2] + forward * ramp(t, 0.34, 0.235)]);
    const align = ramp(t, 0.32, 0.435);
    const dir = unit(
      add(add(scale(projected, 1 - align), [0.75, 0, -0.66], align), X, 0.68 * pulse(t, 0.29, 0.384, 0.46))
    );
    const up = min(0.41, a[1]) * (1 - land) + (staff ? 0.156 : 0.095) * land;
    const goal = add(scale(dir, Math.sqrt(max(0, 1 - up * up))), Y, up);
    track.RightHand.push(...mul(inv(mul(lift, fore)), mul(fromTo(a, goal), wrist)));
  }
  return track;
}
