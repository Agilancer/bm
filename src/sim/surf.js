// Shield surfing, after Bellmourn's board.js. Jump and keep Space held: the shield's under your feet for as long as it's held. Let go before
// you land and it's back on the arm. After that, let go and tap again quickly to hop; let go any longer and you step off. A wall stops it,
// and so does running out of speed. Slopes speed you up, flat ground slows you, a crest throws you into the air, and a landing on a downslope turns the drop into speed.
// It only carries what you bring to it, and what the slopes give: W adds nothing. S drags a heel, A and D carve, all as you look.
import { floorAt } from '../core/interior.js';
import { INPUT, EV } from '../core/layout.js';
import { clamp } from '../core/math.js';

const G = 14;           // the player's own gravity
const HOLD = 0.12;      // Space held this long, off the ground: on the shield
const RETAP = 0.2;     // Space let go this long and you step off; pressed again sooner, a hop
const COOL = 0.25;      // off it this long before getting on again
const VMAX = 30;        // the fastest it goes
const DRAG = 0.0091;    // the air against you (x speed squared): a long steep run settles about a tenth faster than at 0.011
const GRIP = 0.12, GRIP_STONE = 0.2;   // how much the ground holds it back, a share of its weight
const BRAKE = 5;        // S, against the way you go
const CARVE = 17, TURN = 2.6, AIR_TURN = 0.8;   // A and D: the sideways grip (m/s/s) and the fastest turn (rad/s)
const POP = 5.6;        // the hop
const STOPPED = 0.7, STOP_AFTER = 0.25;   // this slow for this long, on the ground: off it
const STEP_E = 0.55;    // how far either side the slope is read
const R = 0.36;
const out = new Float32Array(3), n = [0, 1, 0];

function slope(p, world) {
  const top = p.y + 0.6, low = p.y - 0.6, e = STEP_E, feet = p.y + 0.2;
  // (Up on a boulder or a table it's the top you ride on: level, to its edge.)
  const h = (x, z) => clamp(Math.max(world.height(x, z), world.topUnder(x, z, feet)), low, top);
  const hx = (h(p.x + e, p.z) - h(p.x - e, p.z)) / (2 * e), hz = (h(p.x, p.z + e) - h(p.x, p.z - e)) / (2 * e);
  const l = 1 / Math.hypot(hx, 1, hz);
  n[0] = -hx * l; n[1] = l; n[2] = -hz * l;
}

function off(p) {
  p.surfing = false; p.surfAir = false; p.surfHold = 0; p.surfCool = COOL; p.surfSlow = 0;
}

// Turn the velocity toward the wish, by at most rate (rad/s) x how sideways it is. Returns how fast it turned.
function carve(p, wx, wz, rate, dt) {
  const sp = Math.hypot(p.vx, p.vz), wl = Math.hypot(wx, wz);
  if (sp < 0.3 || wl < 0.1) return 0;
  const cross = (p.vx * wz - p.vz * wx) / (sp * wl), dot = (p.vx * wx + p.vz * wz) / (sp * wl);
  const want = Math.atan2(cross, dot);
  const turn = Math.sign(want) * Math.min(Math.abs(want), rate * Math.abs(cross) * dt * wl);
  if (!turn) return 0;
  const c = Math.cos(turn), s = Math.sin(turn), x = p.vx * c - p.vz * s;
  p.vz = p.vx * s + p.vz * c; p.vx = x;
  return turn / dt;
}

// Across the ground, along what it can slide along. False if it met a wall, and that's the end of the ride.
function move(p, dt, sim) {
  const ox = p.x, oz = p.z, dx = p.vx * dt, dz = p.vz * dt, hs = Math.hypot(p.vx, p.vz);
  p.x += dx; p.z += dz;
  out[0] = p.x; out[2] = p.z;
  sim.world.resolve(out, R, p.y + 0.2);
  p.x = out[0]; p.z = out[2];
  p.keepToLand();
  const mx = p.x - ox, mz = p.z - oz, bx = dx - mx, bz = dz - mz;
  if (Math.hypot(bx, bz) < 1e-4 || hs < 1e-4) return true;
  const into = (bx * p.vx + bz * p.vz) / hs / dt;
  if (into > 0.5 * hs) {
    p.vx *= 0.15; p.vz *= 0.15;
    sim.event(EV.WALL, p.x, p.y + 0.3, p.z, -p.vx / hs, 0, -p.vz / hs);
    off(p);
    return false;
  }
  p.vx = mx / dt; p.vz = mz / dt;
  // (Slid along something, or pushed out of it: never faster for it.)
  const got = Math.hypot(p.vx, p.vz);
  if (got > hs) { p.vx *= hs / got; p.vz *= hs / got; }
  return true;
}

function ride(p, dt, wx, wz, sim) {
  const w = sim.world;
  slope(p, w);
  // Gravity along the slope, on the ground's plane.
  p.vx += G * n[1] * n[0] * dt; p.vy += G * (n[1] * n[1] - 1) * dt; p.vz += G * n[1] * n[2] * dt;
  let d = p.vx * n[0] + p.vy * n[1] + p.vz * n[2];
  p.vx -= n[0] * d; p.vy -= n[1] * d; p.vz -= n[2] * d;
  let turn = 0, brake = 0;
  const wl = Math.hypot(wx, wz);
  if (wl > 0.1) {
    const hs = Math.hypot(p.vx, p.vz);
    if (hs >= 0.6) {
      const along = (p.vx * wx + p.vz * wz) / (hs * wl);
      if (along < 0) brake = BRAKE * -along;
      turn = carve(p, wx, wz, Math.min(TURN, CARVE / hs), dt);
    }
  }
  // The ground and the air holding you back, and a carve scrubs a little.
  const glide = p.shPower === 5 ? 1 - p.shValue : 1;   // Windrider
  const sp = Math.hypot(p.vx, p.vy, p.vz), mu = (floorAt(p.x, p.z) === null ? GRIP : GRIP_STONE) * glide;
  const left = clamp(sp - (mu * G * n[1] + DRAG * glide * sp * sp + brake + 0.6 * Math.abs(turn)) * dt, 0, VMAX);
  if (sp > 1e-6) { const k = left / sp; p.vx *= k; p.vy *= k; p.vz *= k; } else { p.vx = 0; p.vy = 0; p.vz = 0; }
  const oy = p.y;
  if (!move(p, dt, sim)) return;
  // Down the slope with it. A crest that falls away faster than you would throws you into the air.
  // (And what move let it over, it rides on: the top of a boulder or a table, as far as its edge.)
  const pred = oy + p.vy * dt, floor = Math.max(w.heightFor(p.x, p.z, p.y), w.topUnder(p.x, p.z, oy + 0.2));
  if (floor >= pred - 0.5 * G * dt * dt - 0.025) {
    p.y = floor;
    slope(p, w);
    const was = Math.hypot(p.vx, p.vy, p.vz);
    d = p.vx * n[0] + p.vy * n[1] + p.vz * n[2];
    p.vx -= n[0] * d; p.vy -= n[1] * d; p.vz -= n[2] * d;
    // (The next stretch's slope keeps the speed. A sharp crease into a bank costs what goes into it.)
    if (Math.abs(d) < 2.5) { const l = Math.hypot(p.vx, p.vy, p.vz); if (l > 1e-6) { const k = was / l; p.vx *= k; p.vy *= k; p.vz *= k; } }
  } else {
    p.surfAir = true;
    p.y = pred;
  }
}

function fly(p, dt, wx, wz, sim) {
  p.vy -= G * dt;
  const k = Math.max(0, 1 - DRAG * (p.shPower === 5 ? 1 - p.shValue : 1) * Math.hypot(p.vx, p.vy, p.vz) * dt);
  p.vx *= k; p.vy *= k; p.vz *= k;
  carve(p, wx, wz, AIR_TURN, dt);
  if (!move(p, dt, sim)) return;
  const oy = p.y;
  p.y += p.vy * dt;
  // Coming down on what it was up over as the tick began (move let it over it), it lands there: on the boulder, the table.
  // (It used to sink into it, and be thrown out past its edge in one tick: off a hillside's boulder, into a long drop.)
  const floor = Math.max(sim.world.heightFor(p.x, p.z, p.y), sim.world.topUnder(p.x, p.z, p.vy > 0 ? p.y : oy + 0.2));
  if (p.y > floor) return;
  // The landing: what went into the ground is lost, and what went along it is kept.
  p.y = floor;
  slope(p, sim.world);
  const into = -(p.vx * n[0] + p.vy * n[1] + p.vz * n[2]);
  if (into > 0) { p.vx += n[0] * into; p.vy += n[1] * into; p.vz += n[2] * into; }
  if (into > 2) {
    sim.event(EV.LAND, p.x, p.y, p.z, clamp(into / 7, 0, 1));
    p.landKick = clamp(into * 0.018, 0, 0.13);
  }
  p.surfAir = false; p.surfSlow = 0; p.surfLanded = true;
}

// One tick of the player's movement, if the shield has it: true, and the walk doesn't run.
export function stepSurf(p, dt, input, sim) {
  p.surfCool = Math.max(0, p.surfCool - dt);
  if (!p.surfing) {
    p.surfHold = input[INPUT.JUMP_HELD] > 0.5 ? p.surfHold + dt : 0;
    if (input[INPUT.SHIELD] < 0.5 || p.surfHold < HOLD || p.onGround || p.surfCool > 0) return false;
    p.surfing = true; p.surfAir = true; p.surfSlow = 0; p.surfLanded = false; p.surfUp = -1; p.jumpSeen = input[INPUT.JUMP]; p.jumpBufT = 0;
    p.dodgeT = 0;
  }
  if (input[INPUT.SHIELD] < 0.5) { off(p); return false; }
  // Space, as a press: a hop on the ground, off the shield in the air.
  const pressed = input[INPUT.JUMP] !== p.jumpSeen;
  p.jumpSeen = input[INPUT.JUMP];
  const held = input[INPUT.JUMP_HELD] > 0.5;
  if (!p.surfLanded && !held) { off(p); return false; }
  if (p.surfLanded) {
    if (pressed && p.surfUp >= 0) {
      if (!p.surfAir) {
        slope(p, sim.world);
        p.vx += n[0] * POP * 0.35; p.vy += n[1] * POP * 0.35 + POP * 0.65; p.vz += n[2] * POP * 0.35;
        p.surfAir = true;
        sim.event(EV.JUMP, p.x, p.y, p.z);
      }
      p.surfUp = -1;
    } else if (held) p.surfUp = -1;
    else {
      p.surfUp = p.surfUp < 0 ? 0 : p.surfUp + dt;
      if (p.surfUp >= RETAP) { off(p); return false; }
    }
  }
  const mx = input[INPUT.MOVE_X], mz = input[INPUT.MOVE_Z], s = Math.sin(p.yaw), c = Math.cos(p.yaw);
  const wx = mx * -c + mz * s, wz = mx * s + mz * c;
  if (p.surfAir) fly(p, dt, wx, wz, sim); else ride(p, dt, wx, wz, sim);
  p.onGround = !p.surfAir;
  if (!p.surfing) return true;
  // Run out of speed: off it.
  if (!p.surfAir && Math.hypot(p.vx, p.vz) < STOPPED) {
    p.surfSlow += dt;
    if (p.surfSlow >= STOP_AFTER) off(p);
  } else p.surfSlow = 0;
  return true;
}
