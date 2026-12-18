// WGSL for GPU particles and the post chain.
import { COMMON } from './shaders.js';
import { RAMP } from './spellfx.js';


// A portal's motes (src/gfx/renderer.js portalFx): not thrown, but carried round it, so where one is is worked out from how old
// it is. Its vel holds the middle it goes round. 8: up out of a seal's swirl, round and in and up, opening out over it (pad: the
// radius it starts at). 10: low round over the Warrens' portal's dais (pad likewise). 9: round the Warrens' portal's doorway,
// in from out in front of it and back down its funnel into the wall (pad: the way the portal faces; the doorway 1.86 m round
// its middle, the funnel a metre deep, the dais 1.45 under). 11: the beacon stone's light round a body (src/ui/beacon.js), its
// feet the middle: pad is how far the stone's fifteen seconds had gone when it was let go, 0 to 1, and the later it is, the
// higher round the body it climbs and the closer it holds, till it has them whole.
const ORBIT = /* wgsl */ `
fn portalOrbit(c: vec3f, kind: u32, seed: f32, pad: f32, age: f32, maxLife: f32) -> vec3f {
  let k = clamp(age / maxLife, 0.0, 1.0);
  let s1 = fract(seed * 7.31); let s2 = fract(seed * 13.7); let s3 = fract(seed * 29.3);
  let a0 = seed * 6.2832;
  // 12: a crow, round and round over a roost (c) a long way out (pad), slow, rising and sinking on the air, some one way and
  // some the other.
  if (kind == 12u) {
    let r = pad * (0.55 + 0.75 * s1);
    let th = a0 + age * (0.16 + 0.14 * s2) * select(1.0, -1.0, s3 > 0.5);
    return c + vec3f(cos(th) * r, s3 * pad * 0.35 + sin(age * 0.37 + a0) * 3.0, sin(th) * r);
  }
  if (kind == 9u) {
    let R = 1.86;
    let r = R * (0.75 + 0.35 * s1) * (1.0 - 0.92 * pow(k, 0.85));
    let th = a0 - age * (1.6 + 4.2 * k * k);
    let x = cos(th) * r;
    let y = max(sin(th) * r, -1.42 + 0.06 * s2);
    let w = max(0.9 * pow(1.0 - k, 1.6) * (0.3 + 0.7 * s3) - 1.1 * k * k, -(1.0 - min(r / R, 1.0)) * 0.95 + 0.06);
    let eu = vec3f(cos(pad), 0.0, -sin(pad));
    let ew = vec3f(sin(pad), 0.0, cos(pad));
    return c + eu * x + vec3f(0.0, y, 0.0) + ew * w;
  }
  if (kind == 11u) {
    let e = clamp(pad, 0.0, 1.0);
    let r = (0.4 + 0.32 * s2) * mix(1.2, 0.5, e) * (1.0 - 0.3 * k);
    let h = 0.04 + s1 * (0.3 + 1.75 * e) + age * (0.25 + 0.55 * s3);
    let th = a0 + age * (2.0 + 3.4 * e) * select(1.0, -1.0, s3 > 0.5);
    return c + vec3f(cos(th) * r, h, sin(th) * r);
  }
  let tall = select(0.5, 3.6, kind == 8u) * (0.75 + 0.5 * s1);
  let r0 = pad * (0.6 + 0.4 * s2);
  var r = r0 * mix(1.0, 0.22, smoothstep(0.0, 0.55, k));
  if (kind == 8u) { r += r0 * 1.1 * smoothstep(0.55, 1.0, k) * s3; }
  let h = pad * tall * pow(k, 1.25);
  let th = a0 + age * (1.6 + 2.6 * smoothstep(0.0, 0.5, k));
  return c + vec3f(cos(th) * r, h, sin(th) * r);
}
`;

export const PARTICLE_SIM = ORBIT + /* wgsl */ `
struct P { pos: vec3f, life: f32, vel: vec3f, maxLife: f32, size: f32, kind: u32, seed: f32, pad: f32 };
struct Sim { dt: f32, time: f32, count: u32, pad: f32, wind: vec4f, map: vec4f };
struct Args { vertexCount: u32, instanceCount: atomic<u32>, firstVertex: u32, firstInstance: u32 };
struct Stain { xz: vec2f, size: f32, amount: f32 };
@group(0) @binding(0) var<uniform> S: Sim;
@group(0) @binding(1) var<storage, read_write> particles: array<P>;
@group(0) @binding(2) var<storage, read_write> drawArgs: Args;
@group(0) @binding(3) var<storage, read_write> alive: array<u32>;
@group(0) @binding(4) var<storage, read_write> stainArgs: Args;
@group(0) @binding(5) var<storage, read_write> stains: array<Stain>;
@group(0) @binding(6) var heightTex: texture_2d<f32>;

@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= S.count) { return; }
  var p = particles[i];
  if (p.life <= 0.0) { return; }
  p.life -= S.dt;
  if (p.life <= 0.0) { particles[i].life = 0.0; return; }
  let dt = S.dt;
  // A portal's motes go where their age puts them.
  if (p.kind >= 8u && p.kind <= 12u) {
    p.pos = portalOrbit(p.vel, p.kind, p.seed, p.pad, p.maxLife - p.life, p.maxLife);
    particles[i] = p;
    let at = atomicAdd(&drawArgs.instanceCount, 1u);
    if (at < arrayLength(&alive)) { alive[at] = i; } else { atomicSub(&drawArgs.instanceCount, 1u); }
    return;
  }
  // 0 droplet, 1 mist, 2 spark, 3 dust, 4 smoke, 5 mote, 6 ember, 7 flame, 8-10 a portal's motes
  switch p.kind {
    case 0u: {
      p.vel.y -= 9.8 * dt;
      p.vel *= 1.0 - 0.25 * dt;
    }
    case 1u: {
      p.vel.y -= 1.8 * dt;
      p.vel *= 1.0 - 3.2 * dt;
      p.size += dt * 0.55;
    }
    case 2u: {
      p.vel.y -= 9.8 * dt;
      p.vel *= 1.0 - 1.2 * dt;
    }
    case 3u: {
      p.vel *= 1.0 - 2.4 * dt;
      p.vel.y += 0.12 * dt;
      p.size += dt * 0.5;
    }
    case 4u: {
      p.vel += (S.wind.xyz * 0.5 - p.vel) * 0.35 * dt;
      p.vel.y += 0.04 * dt;
      p.size += dt * 0.17;
    }
    case 5u: {
      let t = S.time * 0.8 + p.seed * 40.0;
      p.vel = S.wind.xyz * 0.25 + vec3f(sin(t), sin(t * 0.7 + 1.0) * 0.5, cos(t * 1.1)) * 0.11;
    }
    case 14u: {
      // A gilded critter's glitter (src/gfx/critters.js): rising slowly off it, wavering, slowing as it goes.
      let t = S.time * 2.1 + p.seed * 40.0;
      p.vel = vec3f(p.vel.x * (1.0 - 1.8 * dt) + sin(t) * 0.25 * dt, p.vel.y * (1.0 - 0.9 * dt) + 0.22 * dt, p.vel.z * (1.0 - 1.8 * dt) + cos(t * 1.3) * 0.25 * dt);
    }
    case 13u: {
      // Ash, falling: on the wind, slow, turning over as it comes down (the Cinder quarter, src/gfx/renderer.js ash).
      let t = S.time * 0.9 + p.seed * 50.0;
      p.vel = S.wind.xyz * 0.4 + vec3f(sin(t) * 0.28, -0.42 - 0.2 * p.seed, cos(t * 1.3) * 0.28);
    }
    case 7u: {
      // Slows hard as it hits still air, then the heat takes it up, swelling.
      p.vel *= 1.0 - 2.0 * dt;
      p.vel.y += 2.6 * dt;
      p.size += dt * 0.75;
    }
    default: {
      if (p.kind >= 16u) {
        p.vel.y -= 2.2 * dt;
        p.vel *= 1.0 - 1.7 * dt;
      } else {
        p.vel.y += 0.5 * dt;
      }
    }
  }
  p.pos += p.vel * dt;
  // Landing.
  if (p.kind == 0u || p.kind == 2u) {
    let uv = (p.pos.xz - S.map.xy) * S.map.z;
    if (all(uv >= vec2f(0.0)) && all(uv < vec2f(1.0))) {
      let size = vec2f(textureDimensions(heightTex));
      let y = textureLoad(heightTex, vec2i(uv * size), 0).r;
      if (p.pos.y <= y + 0.02) {
        if (p.kind == 0u) {
          let at = atomicAdd(&stainArgs.instanceCount, 1u);
          if (at < arrayLength(&stains)) {
            stains[at].xz = p.pos.xz;
            stains[at].size = p.size * (2.2 + length(p.vel) * 0.45);
            stains[at].amount = 0.35;
          } else { atomicSub(&stainArgs.instanceCount, 1u); }
          particles[i].life = 0.0;
          return;
        }
        p.vel.y = abs(p.vel.y) * 0.32;
        p.vel.x *= 0.5; p.vel.z *= 0.5;
        p.pos.y = y + 0.021;
      }
    }
  }
  particles[i] = p;
  let at = atomicAdd(&drawArgs.instanceCount, 1u);
  if (at < arrayLength(&alive)) { alive[at] = i; } else { atomicSub(&drawArgs.instanceCount, 1u); }
}
`;

export const PARTICLE_DRAW = COMMON + RAMP + ORBIT + /* wgsl */ `
struct P { pos: vec3f, life: f32, vel: vec3f, maxLife: f32, size: f32, kind: u32, seed: f32, pad: f32 };
@group(1) @binding(0) var<storage, read> particles: array<P>;
@group(1) @binding(1) var<storage, read> alive: array<u32>;
@group(1) @binding(2) var depthTex: texture_2d<f32>;

struct V {
  @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) color: vec4f, @location(2) @interpolate(flat) kind: u32,
  @location(3) fade: f32, @location(4) viewZ: f32,
};

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  let pt = particles[alive[ii]];
  var c = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1));
  let q = c[vi];
  let vp = F.view * vec4f(pt.pos, 1.0);
  var off = q * pt.size;
  let a = clamp(pt.life / pt.maxLife, 0.0, 1.0);
  // Anything passing the lens shrinks away instead of filling the screen.
  let lens = smoothstep(0.25, 0.9, -vp.z);
  off *= lens;
  var o: V;
  o.uv = q; o.kind = pt.kind; o.fade = a; o.viewZ = -vp.z;
  var col = vec4f(1.0);
  let sun = F.sunColor.rgb; let amb = F.skyAmb.rgb;
  switch pt.kind {
    case 0u: {
      // Droplets stretch along their motion on screen.
      let vv = (F.view * vec4f(pt.vel, 0.0)).xy;
      let sp = length(vv);
      if (sp > 0.05) {
        let dir = vv / sp;
        let perp = vec2f(-dir.y, dir.x);
        let stretch = 1.0 + min(sp * 0.008 / max(pt.size, 0.001), 3.0);
        off = (dir * q.y * pt.size * stretch + perp * q.x * pt.size * 0.65) * lens;
      }
      let lit = sun * 0.1 + amb * 0.6;
      col = vec4f(vec3f(0.05 + 0.08 * pt.seed, 0.002, 0.002) * lit, 1.0);
    }
    case 1u: {
      let lit = sun * 0.14 + amb * 0.7;
      col = vec4f(vec3f(0.05, 0.004, 0.004) * lit, 0.12 * a);
    }
    case 2u: {
      let vv = (F.view * vec4f(pt.vel, 0.0)).xy;
      let sp = length(vv);
      if (sp > 0.05) {
        let dir = vv / sp;
        let perp = vec2f(-dir.y, dir.x);
        let stretch = 1.0 + min(sp * 0.011 / max(pt.size, 0.001), 6.0);
        off = (dir * q.y * pt.size * stretch + perp * q.x * pt.size) * lens;
      }
      let heat = a * a;
      col = vec4f(mix(vec3f(9.0, 1.8, 0.2), vec3f(40.0, 24.0, 9.0), heat), 0.0);
    }
    case 3u: {
      let lit = sun * 0.12 + amb * 0.75;
      col = vec4f(vec3f(0.5, 0.42, 0.3) * lit, 0.2 * a);
    }
    case 4u: {
      let lit = sun * 0.13 + amb * 0.8;
      let born = 1.0 - smoothstep(0.92, 1.0, a);
      // (pad 1: rubbish burning, src/core/outskirts-build.js middens: a dark brown-grey core, thicker, paling as it rises.)
      let dark = clamp(pt.pad, 0.0, 1.0) * smoothstep(0.25, 0.75, a);
      col = vec4f(mix(mix(vec3f(0.3), vec3f(0.44, 0.41, 0.39), pt.seed), vec3f(0.11, 0.095, 0.085), dark) * lit, 0.14 * a * born * (1.0 + 1.6 * clamp(pt.pad, 0.0, 1.0)));
      // (pad -1: spray off falling water, src/core/sites.js mists: white, thinner, gone sooner.)
      if (pt.pad < -0.5) { col = vec4f(vec3f(0.82, 0.86, 0.88) * (sun * 0.2 + amb * 0.85), 0.13 * a * born); }
    }
    case 5u: {
      let tw = sin(F.camPos.w * 2.0 + pt.seed * 60.0) * 0.5 + 0.5;
      col = vec4f(vec3f(1.0, 0.86, 0.6) * (sun * 0.45 + amb * 0.2) * (0.5 + tw), 0.0);
      col *= smoothstep(0.0, 0.2, a) * (1.0 - smoothstep(0.85, 1.0, a));
    }
    case 8u, 9u, 10u, 11u: {
      // A portal's motes: drawn out along the way they're going round, the small ones bright and the big ones a soft blue haze.
      let back = portalOrbit(pt.vel, pt.kind, pt.seed, pt.pad, max(pt.maxLife - pt.life - 0.05, 0.0), pt.maxLife);
      let vv = (F.view * vec4f(pt.pos - back, 0.0)).xy;
      let sp = length(vv);
      // (Thin streaks; the haze isn't drawn out.)
      let haze = smoothstep(0.12, 0.25, pt.size);
      if (sp > 0.001) {
        let dir = vv / sp;
        let perp = vec2f(-dir.y, dir.x);
        let stretch = 1.0 + min(sp * 0.7 / max(pt.size, 0.001), 6.0) * (1.0 - haze);
        off = (dir * q.y * pt.size * stretch + perp * q.x * pt.size * mix(0.45, 1.0, haze)) * lens;
      }
      let k = 1.0 - a;
      let show = smoothstep(0.0, 0.12, k) * (1.0 - smoothstep(0.7, 1.0, k));
      let hot = mix(vec3f(0.08, 0.3, 1.8), vec3f(0.6, 1.3, 3.0), fract(pt.seed * 3.7) * 0.6 + 0.4 * (1.0 - k));
      col = vec4f(hot * show * min(1.0, 0.03 / max(pt.size, 0.01)) * mix(1.0, 0.5, haze), 0.0);
    }
    case 14u: {
      // Its colour packed in pad; bright as it's let go, twinkling, and gone softly.
      let pk = u32(pt.pad + 0.5);
      let rgb = vec3f(f32(pk & 255u), f32((pk >> 8u) & 255u), f32((pk >> 16u) & 255u)) / 255.0;
      let tw = 0.65 + 0.35 * sin(F.camPos.w * 17.0 + pt.seed * 60.0);
      col = vec4f(rgb * rgb * (1.5 + a * 5.0) * tw * smoothstep(0.0, 0.25, a) * min(1.0, 0.03 / max(pt.size, 0.004)), 0.0);
    }
    case 13u: {
      let lit = sun * 0.3 + amb * 0.7;
      col = vec4f(mix(vec3f(0.2, 0.19, 0.18), vec3f(0.42, 0.4, 0.38), pt.seed) * lit, 0.85 * smoothstep(0.0, 0.15, a) * (1.0 - smoothstep(0.9, 1.0, a)));
    }
    case 12u: {
      // A crow: near black, its wings in a V that beats now and then and glides between (fade carries the beat to fs).
      let beat = sin(F.camPos.w * 9.0 + pt.seed * 40.0) * step(0.55, fract(F.camPos.w * 0.21 + pt.seed));
      o.fade = 0.5 + 0.5 * beat;
      col = vec4f(0.03, 0.028, 0.034, 0.92);
    }
    case 7u: {
      // White at the mouth, through yellow and orange to a dull red that's gone before it reads as a ball.
      let hot = mix(mix(vec3f(1.5, 0.2, 0.02), vec3f(4.2, 1.45, 0.2), smoothstep(0.2, 0.6, a)), vec3f(4.6, 3.0, 1.0), smoothstep(0.72, 1.0, a));
      col = vec4f(hot * (0.7 + 0.3 * pt.seed), 0.26 * smoothstep(0.0, 0.3, a));
    }
    default: {
      if (pt.kind >= 16u) {
        // A spell's sparks: its own colours, streaking the way they go, and cooling.
        let vv = (F.view * vec4f(pt.vel, 0.0)).xy;
        let sp = length(vv);
        if (sp > 0.05) {
          let dir = vv / sp;
          let perp = vec2f(-dir.y, dir.x);
          // (Fine and long, and never a fat blob across the screen for being near the eye: a spark is a line.)
          let near = min(1.0, 0.014 * -vp.z / max(pt.size, 0.001));
          let stretch = 1.0 + min(sp * 0.02 / max(pt.size, 0.001), 9.0);
          off = (dir * q.y * pt.size * stretch + perp * q.x * pt.size * 0.5) * lens * near;
        }
        col = vec4f(rampColor(pt.kind - 16u, 0.3 + a * 0.7) * (1.0 + a * a * 22.0), 0.0);
      } else {
        col = vec4f(vec3f(6.0, 1.6, 0.25) * a, 0.0);
      }
    }
  }
  o.color = col;
  o.pos = F.proj * vec4f(vp.xy + off, vp.z, 1.0);
  return o;
}

@fragment fn fs(in: V) -> @location(0) vec4f {
  // On a phone these are drawn in the world's own pass against its depth, and go without soft edges where they meet it.
  var scene = 1e6;
  if (!LEAN) {
    scene = textureLoad(depthTex, vec2i(in.pos.xy), 0).r;
    if (scene < in.viewZ - 0.02) { discard; }
  }
  // (A crow's two wings, a V, not a round dot.)
  if (in.kind == 12u) {
    let d = abs(in.uv.y - (abs(in.uv.x) * (0.15 + 0.7 * in.fade) - 0.25));
    if (d > 0.16 || abs(in.uv.x) > 0.96) { discard; }
    return vec4f(in.color.rgb * in.color.a, in.color.a);
  }
  let r2 = dot(in.uv, in.uv);
  if (r2 > 1.0) { discard; }
  var shape = 1.0 - r2;
  var soft = 1.0;
  if (in.kind == 1u || in.kind == 3u || in.kind == 4u) {
    soft = clamp((scene - in.viewZ) * 2.2, 0.0, 1.0);
    shape = shape * shape;
  } else if (in.kind == 0u) {
    // A round wet bead with a highlight, not a flat dot.
    let hl = pow(max(1.0 - length(in.uv - vec2f(-0.3, 0.35)), 0.0), 6.0);
    return vec4f(in.color.rgb * (0.55 + 0.45 * shape) + vec3f(0.22, 0.1, 0.09) * hl, 1.0);
  }
  let c = in.color * shape * soft;
  return vec4f(c.rgb * select(1.0, in.color.a, in.color.a > 0.0), c.a);
}
`;

export const STAIN = /* wgsl */ `
struct U { map: vec4f };
struct Stain { xz: vec2f, size: f32, amount: f32 };
@group(0) @binding(0) var<uniform> M: U;
@group(0) @binding(1) var<storage, read> stains: array<Stain>;
struct V { @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) a: f32, @location(2) @interpolate(flat) seed: f32 };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  var c = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1));
  let s = stains[ii];
  // (M.map.w: the smallest a stain can be. On a coarser map a drop would otherwise fall between the texels and vanish.
  // One that's been enlarged counts for less, or a few drops would make a pool.)
  let w = s.xz + c[vi] * max(s.size, M.map.w);
  let uv = (w - M.map.xy) * M.map.z;
  var o: V;
  o.pos = vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0.0, 1.0);
  o.q = c[vi]; o.a = s.amount * clamp(s.size / max(M.map.w, 1e-5), 0.45, 1.0); o.seed = fract(s.xz.x * 13.7 + s.xz.y * 7.3);
  return o;
}
@fragment fn fs(in: V) -> @location(0) vec4f {
  // A splash has lobes, not a clean circle.
  let ang = atan2(in.q.y, in.q.x);
  let r = length(in.q) * (1.0 + 0.3 * sin(ang * 5.0 + in.seed * 40.0) + 0.14 * sin(ang * 11.0 + in.seed * 90.0));
  let a = (1.0 - smoothstep(0.42, 0.9, r)) * in.a;
  return vec4f(a, a, 0.0, a);
}
`;

// The greatsword's arc: a pale ribbon behind the blade, in the view model's own space.
export const TRAIL = COMMON + /* wgsl */ `
struct V { @builtin(position) pos: vec4f, @location(0) a: f32, @location(1) edge: f32 };
@vertex fn vs(@location(0) p: vec4f, @builtin(vertex_index) i: u32) -> V {
  var o: V;
  o.pos = F.vmProj * vec4f(p.xyz, 1.0);
  o.a = p.w;
  o.edge = f32(i & 1u);
  return o;
}
@fragment fn fs(in: V) -> @location(0) vec4f {
  // Brightest along the outer edge of the blade's path.
  let e = in.edge * in.edge;
  let c = vec3f(0.85, 0.9, 1.0) * in.a * e * 0.5;
  return vec4f(c, 0.0);
}
`;

const TRI = /* wgsl */ `
struct VT { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vsTri(@builtin(vertex_index) i: u32) -> VT {
  var p = array<vec2f, 3>(vec2f(-1, -1), vec2f(3, -1), vec2f(-1, 3));
  var o: VT; o.pos = vec4f(p[i], 0.0, 1.0); o.uv = vec2f(p[i].x * 0.5 + 0.5, 0.5 - p[i].y * 0.5); return o;
}
`;

export const BLOOM = TRI + /* wgsl */ `
struct U { texel: vec2f, mix_: f32, first: f32 };
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var<uniform> B: U;
fn karis(c: vec3f) -> f32 { return 1.0 / (1.0 + dot(c, vec3f(0.2126, 0.7152, 0.0722))); }
// (A NaN or an infinity, one pixel's, made black, and the rest held under half's top: one bad pixel was spread by the bloom
// over the whole screen, a frame of white or black. Tested by its bits, which no compiler's fast maths can assume away.)
fn finite1(x: f32) -> f32 { return select(x, 0.0, (bitcast<u32>(x) & 0x7f800000u) == 0x7f800000u); }
fn clean(c: vec3f) -> vec3f { return min(vec3f(finite1(c.x), finite1(c.y), finite1(c.z)), vec3f(65000.0)); }
// Four taps each way on a phone.
fn four(u: vec2f, d: vec2f) -> vec3f {
  return (textureSampleLevel(src, smp, u + d * vec2f(-1, -1), 0).rgb + textureSampleLevel(src, smp, u + d * vec2f(1, -1), 0).rgb
    + textureSampleLevel(src, smp, u + d * vec2f(-1, 1), 0).rgb + textureSampleLevel(src, smp, u + d * vec2f(1, 1), 0).rgb) * 0.25;
}
@fragment fn down(in: VT) -> @location(0) vec4f {
  let t = B.texel; let u = in.uv;
  if (LEAN) {
    var o = four(u, t * 2.0);
    if (B.first > 0.5) { o = min(max(clean(o) - vec3f(1.1), vec3f(0.0)), vec3f(6.0)); }
    return vec4f(o, 1.0);
  }
  let a = textureSampleLevel(src, smp, u + t * vec2f(-2, -2), 0).rgb; let b = textureSampleLevel(src, smp, u + t * vec2f(0, -2), 0).rgb;
  let c = textureSampleLevel(src, smp, u + t * vec2f(2, -2), 0).rgb; let d = textureSampleLevel(src, smp, u + t * vec2f(-2, 0), 0).rgb;
  let e = textureSampleLevel(src, smp, u, 0).rgb; let f = textureSampleLevel(src, smp, u + t * vec2f(2, 0), 0).rgb;
  let g = textureSampleLevel(src, smp, u + t * vec2f(-2, 2), 0).rgb; let h = textureSampleLevel(src, smp, u + t * vec2f(0, 2), 0).rgb;
  let i = textureSampleLevel(src, smp, u + t * vec2f(2, 2), 0).rgb; let j = textureSampleLevel(src, smp, u + t * vec2f(-1, -1), 0).rgb;
  let k = textureSampleLevel(src, smp, u + t * vec2f(1, -1), 0).rgb; let l = textureSampleLevel(src, smp, u + t * vec2f(-1, 1), 0).rgb;
  let m = textureSampleLevel(src, smp, u + t * vec2f(1, 1), 0).rgb;
  var out_ = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
  // Only what's truly bright blooms, so skin and sunlit plaster keep their shape and fireflies can't blow out.
  if (B.first > 0.5) { out_ = min(max(clean(out_) - vec3f(1.1), vec3f(0.0)), vec3f(6.0)); }
  return vec4f(out_, 1.0);
}
@fragment fn up(in: VT) -> @location(0) vec4f {
  let t = B.texel; let u = in.uv;
  if (LEAN) { return vec4f(four(u, t) * B.mix_, 1.0); }
  var c = textureSampleLevel(src, smp, u, 0).rgb * 4.0;
  c += (textureSampleLevel(src, smp, u + t * vec2f(-1, 0), 0).rgb + textureSampleLevel(src, smp, u + t * vec2f(1, 0), 0).rgb + textureSampleLevel(src, smp, u + t * vec2f(0, -1), 0).rgb + textureSampleLevel(src, smp, u + t * vec2f(0, 1), 0).rgb) * 2.0;
  c += textureSampleLevel(src, smp, u + t * vec2f(-1, -1), 0).rgb + textureSampleLevel(src, smp, u + t * vec2f(1, -1), 0).rgb + textureSampleLevel(src, smp, u + t * vec2f(-1, 1), 0).rgb + textureSampleLevel(src, smp, u + t * vec2f(1, 1), 0).rgb;
  return vec4f(c / 16.0 * B.mix_, 1.0);
}
`;

export const AO = COMMON + TRI + /* wgsl */ `
@group(1) @binding(0) var depthTex: texture_2d<f32>;
// (Read inside the picture: a sample off its edge reads the edge, not whatever the GPU gives for nowhere.)
fn depthAt(c: vec2i) -> f32 {
  return textureLoad(depthTex, clamp(c, vec2i(0), vec2i(textureDimensions(depthTex)) - vec2i(1)), 0).r;
}
fn viewPos(px: vec2f, z: f32) -> vec3f {
  let ndc = vec2f(px.x * F.screen.z * 2.0 - 1.0, 1.0 - px.y * F.screen.w * 2.0);
  return vec3f(ndc.x / F.proj[0][0], ndc.y / F.proj[1][1], -1.0) * z;
}
@fragment fn fsAO(in: VT) -> @location(0) vec4f {
  let size = vec2f(textureDimensions(depthTex));
  let px = in.uv * size;
  let z = depthAt(vec2i(px));
  if (z > 90.0 || z < 0.6) { return vec4f(1.0); }
  let p = viewPos(px, z);
  let dx = depthAt(vec2i(px) + vec2i(1, 0)) - z;
  let dx2 = z - depthAt(vec2i(px) - vec2i(1, 0));
  let dy = depthAt(vec2i(px) + vec2i(0, 1)) - z;
  let dy2 = z - depthAt(vec2i(px) - vec2i(0, 1));
  let px1 = viewPos(px + vec2f(1.0, 0.0), z + select(dx2, dx, abs(dx) < abs(dx2))) - p;
  let py1 = viewPos(px + vec2f(0.0, 1.0), z + select(dy2, dy, abs(dy) < abs(dy2))) - p;
  let n = normalize(cross(py1, px1));
  let rot = ign(in.pos.xy) * 6.2831853;
  let radius = 0.55;
  let pxR = radius * F.proj[1][1] / z * size.y * 0.5;
  var occ = 0.0;
  for (var i = 0; i < 10; i++) {
    let r = sqrt((f32(i) + 0.5) / 10.0);
    let a = f32(i) * 2.399963 + rot;
    let o = vec2f(cos(a), sin(a)) * r * max(pxR, 4.0);
    let sz = depthAt(vec2i(px + o));
    let sp = viewPos(px + o, sz);
    let d = sp - p;
    let dl = length(d);
    let nd = dot(n, d) / max(dl, 1e-3);
    occ += max(nd - 0.08, 0.0) * (1.0 - smoothstep(radius * 0.6, radius * 1.6, dl));
  }
  let ao = clamp(1.0 - occ / 10.0 * 2.4, 0.0, 1.0);
  return vec4f(ao, ao, ao, 1.0);
}
@group(1) @binding(1) var aoTex: texture_2d<f32>;
@fragment fn fsApply(in: VT) -> @location(0) vec4f {
  // A depth-aware blur on the way up, which also hides the rotating sample pattern.
  let size = vec2f(textureDimensions(aoTex));
  let fullSize = vec2f(textureDimensions(depthTex));
  let z = depthAt(vec2i(in.uv * fullSize));
  var sum = 0.0; var wsum = 0.0;
  for (var j = -2; j <= 2; j++) {
    for (var i = -2; i <= 2; i++) {
      let q = in.uv + vec2f(f32(i), f32(j)) * 1.0 / size;
      let a = textureSampleLevel(aoTex, clampSmp, q, 0.0).r;
      let dz = depthAt(vec2i(q * fullSize));
      let w = exp(-abs(dz - z) * 3.5 / max(z * 0.1, 0.1));
      sum += a * w; wsum += w;
    }
  }
  let ao = sum / max(wsum, 1e-3);
  // The first-person arms have no business in it.
  let k = select(ao, 1.0, z < 0.6);
  return vec4f(k, k, k, 1.0);
}
`;

export const SHAFTS = COMMON + TRI + /* wgsl */ `
@group(1) @binding(0) var depthTex: texture_2d<f32>;
@fragment fn fs(in: VT) -> @location(0) vec4f {
  let size = vec2f(textureDimensions(depthTex));
  let z = textureLoad(depthTex, vec2i(in.uv * size), 0).r;
  // The first-person arms stand in front of all the air.
  if (z < 0.6) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let ndc = vec2f(in.uv.x * 2.0 - 1.0, 1.0 - in.uv.y * 2.0);
  let q = F.invViewProj * vec4f(ndc, 1e-4, 1.0);
  let dir = normalize(q.xyz / q.w - F.camPos.xyz);
  // viewZ to distance along this ray.
  let viewFwd = -vec3f(F.view[0][2], F.view[1][2], F.view[2][2]);
  let cosA = max(dot(dir, viewFwd), 0.05);
  let maxD = min(z / cosA, 90.0);
  let steps = 14;
  let stepLen = maxD / f32(steps);
  let jitter = ign(in.pos.xy);
  var acc = 0.0;
  for (var i = 0; i < steps; i++) {
    let t = (f32(i) + jitter) * stepLen;
    let p = F.camPos.xyz + dir * t;
    let dens = exp(-max(p.y, 0.0) * 0.1);
    acc += shadowQuick(p, t * cosA) * dens;
  }
  acc *= stepLen * 0.0011;
  let mu = dot(dir, F.sunDir.xyz);
  let g = 0.62;
  let phase = (1.0 - g * g) / (4.0 * PI * pow(1.0 + g * g - 2.0 * g * mu, 1.5));
  let c = F.sunColor.rgb * acc * (min(phase, 0.32) * 2.6 + 0.12);
  return vec4f(min(c, vec3f(0.12, 0.09, 0.06)), 1.0);
}
`;

export const COMPOSITE = TRI + /* wgsl */ `
// (gold, cool: the screen's edge warmed by a guard up in time or a new level, and cooled by a blink, a Stormstep or Stillness,
// each 0 to 1 and fading. plain: 1 in Velscour's church and under it, where both are steel-white, not Tessariel's colours.
// The three were spare floats: nothing new on the GPU.)
struct U { flash: f32, weak: f32, time: f32, sharpen: f32, shafts: f32, bloom: f32, fade: f32, hitDir: f32, hitDirA: f32, gold: f32, cool: f32, plain: f32 };
@group(0) @binding(0) var hdr: texture_2d<f32>;
@group(0) @binding(1) var bloomTex: texture_2d<f32>;
@group(0) @binding(2) var shaftTex: texture_2d<f32>;
@group(0) @binding(3) var smp: sampler;
@group(0) @binding(4) var<uniform> P: U;

// A filmic curve fit (Narkowicz-style, softened) with a little warmth in the shoulder.
fn tonemap(x: vec3f) -> vec3f {
  let a = 2.51; let b = 0.03; let c = 2.43; let d = 0.59; let e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), vec3f(0.0), vec3f(1.0));
}
fn srgb(c: vec3f) -> vec3f {
  let lo = c * 12.92; let hi = 1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055;
  return select(hi, lo, c <= vec3f(0.0031308));
}
fn ign2(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715)))); }

// (A NaN or an infinity, one pixel's, made black, and the rest held under half's top: one bad pixel was spread by the bloom
// over the whole screen, a frame of white or black. Tested by its bits, which no compiler's fast maths can assume away.)
fn finite1(x: f32) -> f32 { return select(x, 0.0, (bitcast<u32>(x) & 0x7f800000u) == 0x7f800000u); }
fn clean(c: vec3f) -> vec3f { return min(vec3f(finite1(c.x), finite1(c.y), finite1(c.z)), vec3f(65000.0)); }
@fragment fn fs(in: VT) -> @location(0) vec4f {
  let size = vec2f(textureDimensions(hdr));
  var col = clean(textureSampleLevel(hdr, smp, in.uv, 0).rgb);
  // Contrast-adaptive sharpening, when the frame was rendered under the display's resolution.
  if (P.sharpen > 0.0) {
    let t = 1.0 / size;
    let n = textureSampleLevel(hdr, smp, in.uv + vec2f(0.0, -t.y), 0).rgb; let s = textureSampleLevel(hdr, smp, in.uv + vec2f(0.0, t.y), 0).rgb;
    let e = textureSampleLevel(hdr, smp, in.uv + vec2f(t.x, 0.0), 0).rgb; let w = textureSampleLevel(hdr, smp, in.uv + vec2f(-t.x, 0.0), 0).rgb;
    let mn = min(min(min(n, s), min(e, w)), col); let mx = max(max(max(n, s), max(e, w)), col);
    let amp = sqrt(clamp(min(mn, 1.0 - min(mx, vec3f(1.0))) / max(mx, vec3f(0.01)), vec3f(0.0), vec3f(1.0)));
    let wgt = amp * -P.sharpen * 0.2;
    col = clean(max((n + s + e + w) * wgt + col, vec3f(0.0)) / (1.0 + 4.0 * wgt));
  }
  var shaftSum = vec3f(0.0);
  if (P.shafts > 0.0) {
    let st = 1.0 / vec2f(textureDimensions(shaftTex));
    shaftSum = textureSampleLevel(shaftTex, smp, in.uv, 0).rgb * 0.36;
    shaftSum += textureSampleLevel(shaftTex, smp, in.uv + st * vec2f(1.5, 0.5), 0).rgb * 0.16;
    shaftSum += textureSampleLevel(shaftTex, smp, in.uv + st * vec2f(-1.5, -0.5), 0).rgb * 0.16;
    shaftSum += textureSampleLevel(shaftTex, smp, in.uv + st * vec2f(0.5, -1.5), 0).rgb * 0.16;
    shaftSum += textureSampleLevel(shaftTex, smp, in.uv + st * vec2f(-0.5, 1.5), 0).rgb * 0.16;
  }
  col += shaftSum;
  let bloom = textureSampleLevel(bloomTex, smp, in.uv, 0).rgb;
  col += bloom * P.bloom;
  let aspect = size.x / size.y;
  let q = (in.uv - 0.5) * vec2f(aspect, 1.0);
  let r2 = dot(q, q);
  // Exposure, film curve, grade.
  col *= 1.08;
  // The film curve, half of it laid on each colour and half on the brightness alone: laid on each colour alone, anything
  // very bright (a spell's heart, a fire, a sunlit wall) goes to the same flat white whatever colour it was.
  let lum0 = max(dot(col, vec3f(0.2126, 0.7152, 0.0722)), 1e-4);
  let kept = clamp(col * (tonemap(vec3f(lum0)).x / lum0), vec3f(0.0), vec3f(1.0));
  col = mix(tonemap(col), kept, 0.55);
  // (A little lift at the foot, so a night away from any light is dark blue and not a black card round a spell.)
  col = mix(col, pow(col, vec3f(0.88)), 0.6);
  let l = dot(col, vec3f(0.2126, 0.7152, 0.0722));
  col = mix(vec3f(l), col, 1.14);
  // Warm the highs, cool the deep shadows a touch.
  col *= mix(vec3f(0.94, 0.98, 1.06), vec3f(1.04, 1.0, 0.94), smoothstep(0.1, 0.65, l));
  col = clamp(col, vec3f(0.0), vec3f(1.0));
  // Vignette, and the world closing in when you're hurt.
  col *= 1.0 - r2 * 0.32;
  if (P.weak > 0.0 || P.flash > 0.0) {
    let edge = smoothstep(0.1, 0.9, r2 * 2.0);
    let pulse = 0.75 + 0.25 * sin(P.time * 4.5);
    // A blow darkens the edges and leaves the middle clear: the next one still has to be read.
    let hurt = clamp(P.flash * (0.06 + edge * 0.6) + P.weak * edge * 0.4 * pulse, 0.0, 0.5);
    col *= 1.0 - hurt * 0.7;
    col = mix(col, vec3f(0.2, 0.012, 0.008), hurt * 0.5);
    col = mix(col, vec3f(dot(col, vec3f(0.3, 0.5, 0.2))), P.weak * 0.35);
  }
  // Where the blow came from: a red sweep on that side of the screen.
  if (P.hitDirA > 0.0) {
    let ang = atan2(q.x, -q.y);
    var dA = abs(ang - P.hitDir);
    dA = min(dA, 6.2831853 - dA);
    let m = (1.0 - smoothstep(0.1, 0.9, dA)) * smoothstep(0.08, 0.3, r2) * P.hitDirA;
    col = mix(col, vec3f(0.4, 0.015, 0.008), m * 0.45);
  }
  // The edges: a warm rim, quick and bright, for a guard up in time or a new level; a cool one, and the corners pulled in a
  // touch, for a blink, a Stormstep or Stillness. The middle stays clear either way.
  if (P.gold > 0.0 || P.cool > 0.0) {
    let rim = smoothstep(0.07, 0.6, r2);
    let warm = mix(vec3f(1.0, 0.78, 0.36), vec3f(0.92, 0.9, 0.86), P.plain);
    let cold = mix(vec3f(0.45, 0.85, 1.0), vec3f(0.82, 0.86, 0.9), P.plain);
    col = mix(col, max(col, warm), rim * P.gold * 0.55) + warm * rim * P.gold * 0.1;
    col = mix(col, col * 0.82 + cold * 0.22, rim * P.cool * 0.85);
    col *= 1.0 - smoothstep(0.25, 0.9, r2) * P.cool * 0.18;
  }
  col = col * (1.0 - P.fade);
  var out_ = srgb(col);
  // Dither, so the long gradients of a dusk sky don't band.
  out_ += (ign2(in.pos.xy + fract(P.time) * 61.0) - 0.5) / 255.0;
  return vec4f(out_, 1.0);
}
`;
