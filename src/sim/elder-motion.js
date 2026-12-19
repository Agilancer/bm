// Secondary motion for the four gods. The source rig has identity bind rotations,
// +X to the dragon's left, +Y up. Leave its IK legs and attack root untouched.
// Timing is in simulation seconds, independent of the renderer and pose LOD.
import { clamp, quatMul, quatNlerp, wrapAngle } from '../core/math.js';

const style = {
  // Wing carriage, cadence, neck roll and tail sweep. Damage never depends on style.
  ed_thyrraxis: [0.34, 1.24, 0.08, 0.046],
  ed_kaldurra:  [0.22, 0.96, 0.12, 0.060],
  ed_morvekh:   [0.26, 0.80, 0.18, 0.043],
  ed_nihvaroth: [0.39, 0.68, 0.10, 0.070],
};
const q = new Float32Array(4);
function rotate(rot, j, axis, angle) {
  if (j === undefined || Math.abs(angle) < 0.00001) return;
  q[0] = q[1] = q[2] = 0;
  q[axis] = Math.sin(angle * 0.5);
  q[3] = Math.cos(angle * 0.5);
  quatMul(rot, j * 4, q, 0, rot, j * 4);
}
function ramp(x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }
function pulse(t, a, b, c) { return ramp((t - a) / (b - a)) * ramp((c - t) / (c - b)); }

// The ground warning is placed at act.at. Contact is later, when the fuse
// expires. Anchor the actual hit there and let the recovery finish in full.
export function elderTime(act, clip) {
  const t = clamp(act.t, 0, act.secs);
  if (act.cycles) {
    const f = act.cycles * t / act.secs;
    return t === act.secs ? clip.dur : (f - Math.floor(f)) * clip.dur;
  }
  const hit = act.strike ?? clip.hit;
  if (!(hit > 0 && act.contact > 0 && act.contact < act.secs)) return clip.dur * t / act.secs;
  return t <= act.contact ? hit * t / act.contact
    : hit + (clip.dur - hit) * (t - act.contact) / (act.secs - act.contact);
}

export function elderMotion(body) {
  const rig = body.rig, profile = style[body.opts.model];
  if (!profile || !rig.flies || !rig.index.has('wroot_L')) return null;
  const [spread, cadence, cant, sweep] = profile;
  const joint = (name) => rig.index.get(name);
  const wings = ['L', 'R'].map((side) => ['wroot', 'whum', 'wfore', 'whand'].map((j) => joint(j + '_' + side)));
  // Borrow the spread at the first gust from this dragon's own skeleton.
  // Keep the legs, chest and root on the attack track. Each successive
  // part of the wing opens later so the membrane follows the wrist.
  const gust = rig.clips.wing_buffet;
  const open = new Float32Array(rig.count * 4);
  if (gust) rig.sampleInto(gust, gust.hit ?? gust.dur * 0.4, open, new Float32Array(rig.count * 3));
  const fingers = ['L', 'R'].map((side) => Array.from({ length: 4 }, (_, i) =>
    ['a', 'b', 'c'].map((part) => joint('wf' + (i + 1) + part + '_' + side))));
  const unfurl = (rot, j, k) => {
    if (gust && j !== undefined && k > 0) quatNlerp(rot, j * 4, rot, j * 4, open, j * 4, k);
  };
  const neck = Array.from({ length: 6 }, (_, i) => joint('neck' + (i + 1)));
  const tail = Array.from({ length: 14 }, (_, i) => joint('tail' + (i + 1)));
  const jaw = joint('jaw'), head = joint('head');
  let time = 0, yaw = body.yaw, turn = 0, wake = 0;
  return {
    step(dt) {
      time += dt * cadence;
      const velocity = clamp(wrapAngle(body.yaw - yaw) / Math.max(0.001, dt), -2, 2);
      yaw = body.yaw;
      turn += (velocity - turn) * (1 - Math.exp(-6 * dt));
      wake += (turn - wake) * (1 - Math.exp(-3 * dt));
    },
    pose(rot, clip, t, fade) {
      if (body.dead || !clip) return;
      const name = clip.of || clip.name;
      const idle = name === 'idle' || name === 'idle_alert' || name === 'idle_enraged';
      const roar = name === 'roar' || name === 'enrage';
      const air = name.startsWith('fly') || name.startsWith('hover_');
      const gale = name === 'wing_buffet';
      const breath = clip.info?.breathWin;
      const attack = !!clip.through;
      if (!(idle || roar || air || gale || breath || attack || name === 'walk' || name === 'run')) return;
      const f = t / clip.dur, weight = ramp(fade);
      const wind = roar ? pulse(f, 0.02, 0.27, 0.37) : breath ? pulse(f, 0, breath[0] * 0.83, breath[0] + 0.06) : 0;
      const flare = roar ? pulse(f, 0.22, 0.38, 0.94)
        : breath ? ramp((f - breath[0] + 0.1) / 0.13) * ramp((breath[1] + 0.1 - f) / 0.16)
        : gale ? pulse(t, 0.25, 1, 1.65) + pulse(t, 1.65, 2.05, 2.72)
        : attack ? pulse(t, 0, clip.hit * 0.77, clip.hit + 0.21) : 0;
      const breathPhase = time * 1.67, beat = 2 * Math.PI * f;
      const strike = body.act?.strike ?? clip.hit;
      const brace = attack && strike ? pulse(t, 0, strike * 0.85, Math.min(clip.dur, strike + 0.65)) : 0;
      // Retract on the intake, then hold the wings wide for the whole danger
      // window. Release in the recovery, before the next clip takes over.
      const display = (lag) => {
        if (idle) return spread + 0.1 + 0.19 * Math.sin(breathPhase - lag * 6);
        if (air || gale) return 0;
        const at = f - lag;
        if (roar) return 0.58 * pulse(at, 0.18, 0.46, 0.93);
        if (breath) return 0.78 * ramp((at - breath[0] + 0.12) / 0.15) * ramp((breath[1] + 0.08 - at) / 0.15);
        return brace * 0.37;
      };
      // Open from the shoulder. Elbows follow the lift and the wrists trail
      // the downstroke. Bank into turns and trail the tail to the outside.
      for (let i = 0; i < 2; i++) {
        const side = i ? -1 : 1, phase = breathPhase + side * 0.36;
        const lift = idle ? 0.5 + 0.36 * Math.sin(phase) : air ? 0.22 * Math.sin(beat + side * 0.16) : 0;
        const fan = weight * spread * (lift + flare * (air ? 0.4 : 0.68) - wind * 0.37);
        const w = wings[i], bank = air ? weight * turn * 0.055 : 0;
        const delay = i * 0.009;
        for (let j = 0; j < w.length; j++) unfurl(rot, w[j], weight * display(delay + j * 0.009));
        for (let ray = 0; ray < 4; ray++) {
          for (let j = 0; j < 3; j++) {
            const bone = fingers[i][ray][j];
            const lag = 0.03 + delay + 0.005 * (ray + j);
            unfurl(rot, bone, weight * display(lag));
            if (air) rotate(rot, bone, 2, side * weight * (0.095 - j * 0.022) * Math.sin(beat - 1.1 - ray * 0.25 - j * 0.42));
          }
        }
        // A high mantle for the roar, then the shoulders drop on the exhale.
        const arch = idle ? 0.29 * display(0) : roar ? 0.36 * flare : breath && !air ? (0.18 + spread * 0.45) * flare : 0;
        const stroke = air ? weight * (0.19 * Math.sin(beat - 0.15) + 0.055 * Math.sin(beat * 2)) : 0;
        rotate(rot, w[0], 2, side * (fan + stroke + weight * arch) + bank);
        rotate(rot, w[1], 1, side * (fan * 0.56 + weight * wind * 0.09));
        rotate(rot, w[2], 2, -side * (fan * 0.38 + stroke * 0.52 + weight * arch * 0.33));
        rotate(rot, w[3], 2, side * weight * (air ? 0.115 * Math.sin(beat - 0.72) : 0.04 * Math.sin(phase - 0.8) + flare * 0.08));
      }
      const free = weight * (1 - (rig.aim?.w || 0));
      for (let i = 0; i < neck.length; i++) {
        const wave = Math.sin(breathPhase - i * 0.25);
        rotate(rot, neck[i], 0, free * (wind * 0.042 - flare * 0.029 + (idle ? wave * 0.024 : 0)));
        rotate(rot, neck[i], 1, free * (turn * 0.022 + (idle ? 0.036 * Math.sin(time * 0.77 - i * 0.19) : 0)));
      }
      rotate(rot, head, 2, free * cant * (idle ? Math.sin(time * 0.96) : flare - turn * 0.35));
      rotate(rot, jaw, 0, weight * (idle ? 0.048 * (1 + Math.sin(breathPhase)) : 0.085 * flare));
      if (name.startsWith('tail_')) return;
      for (let i = 0; i < tail.length; i++) {
        const drag = turn + (wake - turn) * i / tail.length;
        rotate(rot, tail[i], 1, weight * ((0.32 + i * 0.048) * sweep * Math.sin(time * 1.84 - i * 0.43) - drag * 0.018));
        // A lifting wave runs to the tip as the beast drives forward.
        if (air) rotate(rot, tail[i], 0, weight * 0.042 * Math.sin(beat - i * 0.34));
      }
    },
  };
}

