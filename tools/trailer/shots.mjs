// The trailer's shots, for tools/trailer/film.mjs. Each: { name, seconds, pre?, setup(h) -> state, frame(h, t, i, state) }.
// setup runs with the world on its own clock (teleports, hiring, waiting for things to load); frame runs before each filmed
// frame, with t the shot's own seconds, and usually just sets the camera (bm.setCam) or presses keys.
import path from 'node:path';

const { DELVES, delveByKey, roomSpot } = await import(path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..', 'src/core/dungeon.js'));
const { THE_FALL } = await import(path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..', 'src/core/heroes.js'));
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
const { terrainHeight } = await import(path.join(ROOT, 'src/core/terrain.js'));
export const ground = terrainHeight;

// A camera at e looking at t (and a lens, radians).
export function cam(e, t, fov) {
  let fx = t[0] - e[0], fy = t[1] - e[1], fz = t[2] - e[2]; const l = Math.hypot(fx, fy, fz); fx /= l; fy /= l; fz /= l;
  let rx = -fz, rz = fx; const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
  const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy, s = Math.sign(uy) || 1;
  const c = { x: e[0], y: e[1], z: e[2], fx, fy, fz, ux: ux * s, uy: uy * s, uz: uz * s };
  if (fov) c.fov = fov;
  return c;
}
export const lerp = (a, b, k) => a + (b - a) * k;
export const lerp3 = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
// Eased: slow in and out (smootherstep), or only out.
export const ease = (k) => { k = Math.max(0, Math.min(1, k)); return k * k * k * (k * (k * 6 - 15) + 10); };
export const easeOut = (k) => { k = Math.max(0, Math.min(1, k)); return 1 - (1 - k) ** 3; };
const DEG = Math.PI / 180;
// How far along its move a camera is at t: the cut keeps two or three seconds of a move laid out over six or seven, so the
// eye goes on at a steady pace (half again its laid-out speed) from the start of the move, with no easing at either cut.
export const pace = (t, seconds) => Math.min(1, (t * 1.6) / seconds);
// The hero shots, the land from the air and Phobos, drawn sharper than the rest (tools/trailer/film.mjs SCALE).
const HERO = 0.62;

// Done once, after the game's up.
export async function PREP(h) {
  await h.ev(() => {
    bm.fixScale(1); bm.renderer.dropMSAA();
    const c = bm.view.lands.cheats; c.noDamage = true;
    bm.skills('level', 60); bm.skills('all');
    if (bm.view.questTrail) bm.view.questTrail.off = true;
  });
  await h.ev(async () => { window.L = await import('/src/core/layout.js'); });
}

// Moves the player (and so what's loaded round them) to x, z.
// Out of any delve first (bm.cmd 28, home, takes the party too), and again till it's so: a surf filmed after a boss down
// the Elder Dragons' void came out in the void.
export async function goTo(h, x, z) {
  for (let k = 0; k < 6; k++) {
    await h.ev(([x, z]) => bm.cmd(28, 0, x, z), [x, z]);
    await h.settle(1.5);
    const ok = await h.ev(([x, z]) => { const s = bm.snap(), H = L.H; return !bm.warrensState()?.inside && Math.hypot(s[H.PX] - x, s[H.PZ] - z) < 80; }, [x, z]);
    if (ok) return;
  }
  console.log('[film] could not get out to', x, z);
}
export const setCam = (h, c) => h.ev((c) => bm.setCam(c), c);
export const hour = (h, hr) => h.ev((hr) => bm.setTime(hr), hr);

// An aerial: the player's put at `at` (so what's there is loaded and drawn), the hour set, and the camera flown from
// eye a to eye b, looking from target ta to tb, eased; heights in metres over the ground where they're given as strings '+N'.
const Y = (v, x, z) => (typeof v === 'string' ? ground(x, z) + +v : v);
const P = (p) => [p[0], Y(p[1], p[0], p[2]), p[2]];
function aerial(name, { at, hr, a, b, ta, tb, fov = 50, seconds = 6, settle = 14, ez = pace }) {
  return {
    name, seconds, scale: HERO,
    async setup(h) { await h.ev(() => { bm.renderer.hideVM = true; bm.view.viewSwitch?.set(false); }); await goTo(h, at[0], at[1]); await hour(h, hr); await setCam(h, cam(P(a), P(ta), fov * DEG)); await h.settle(settle); return {}; },
    async frame(h, t) { const k = ez(t, seconds); await setCam(h, cam(lerp3(P(a), P(b), k), lerp3(P(ta), P(tb ?? ta), k), fov * DEG)); },
  };
}
// Round a point: radius r, height up over its ground, from angle a0 to a1 (degrees; 0 is +z), looking at its middle (lift over it).
function orbit(name, { at, hr, c, r, up, a0, a1, lift = 5, fov = 50, seconds = 6, settle = 14, r1, up1 }) {
  const pos = (k) => { const ang = lerp(a0, a1, k) * DEG, rr = lerp(r, r1 ?? r, k), uu = lerp(up, up1 ?? up, k); const x = c[0] + Math.sin(ang) * rr, z = c[1] + Math.cos(ang) * rr; return [x, ground(c[0], c[1]) + uu, z]; };
  const tgt = [c[0], ground(c[0], c[1]) + lift, c[1]];
  return {
    name, seconds, scale: HERO,
    async setup(h) { await h.ev(() => { bm.renderer.hideVM = true; bm.view.viewSwitch?.set(false); }); await goTo(h, (at || c)[0], (at || c)[1]); await hour(h, hr); await setCam(h, cam(pos(0), tgt, fov * DEG)); await h.settle(settle); return {}; },
    async frame(h, t) { await setCam(h, cam(pos(pace(t, seconds)), tgt, fov * DEG)); },
  };
}

// A delve's room, from inside: the player stood in it (so it's built and lit), the camera at its near side a little up,
// drifting in, looking across. Or a delve's own pictures (its `shots`: [name, room, eye, at], local to it). Or a boss: the
// player set at the boss's door (bm.warrens('boss')), the camera low behind them.
function roomCam(D, r, k) {
  const [x, fy, z] = roomSpot(r.id), hz = r.hz ?? r.r, up = Math.min(6.5, Math.max(2.6, (r.roof || 12) * 0.32));
  const e0 = [x + (r.hx ?? r.r) * 0.25, fy + up, z + hz * 0.78], e1 = [x + (r.hx ?? r.r) * 0.12, fy + up * 0.9, z + hz * 0.45];
  return cam(lerp3(e0, e1, k), [x - (r.hx ?? r.r) * 0.1, fy + up * 0.55, z - hz], 62 * DEG);
}
export function delveShot(key, roomId, { seconds = 3, settle = 12, own, boss } = {}) {
  const D = delveByKey(key);
  const r = D.rooms.find((q) => q.id === roomId) || D.rooms.slice().sort((a, b) => (b.hx ?? b.r) * (b.hz ?? b.r) - (a.hx ?? a.r) * (a.hz ?? a.r))[0];
  const mine = own && (D.shots || []).find((q) => q[0] === own);
  const camAt = (k) => {
    if (mine) {
      const [, , e, a] = mine; const e0 = [D.x + e[0], D.y + e[1], D.z + e[2]], at = [D.x + a[0], D.y + a[1], D.z + a[2]];
      const dir = [at[0] - e0[0], at[1] - e0[1], at[2] - e0[2]], L = Math.hypot(...dir);
      return cam(lerp3(e0, [e0[0] + dir[0] / L * 4, e0[1] + dir[1] / L * 4, e0[2] + dir[2] / L * 4], k), at, 62 * DEG);
    }
    return roomCam(D, r, k);
  };
  return {
    // (Each is under a second of the cut, in the dark, fast: drawn smaller, the game's sharpened upscale doing the rest.)
    name: `dv_${key}`, seconds, delve: D.name, ownEye: true, scale: 0.38,
    async setup(h) {
      await h.ev(() => { bm.renderer.hideVM = true; bm.view.viewSwitch?.set(false); });
      await h.ev(([room, calm]) => { bm.warrens('room', { room }); if (calm) bm.warrens('calm', { delve: calm }); }, [mine ? mine[1] : r.id, key]);
      await setCam(h, camAt(0));
      await h.settle(settle);
      return {};
    },
    async frame(h, t) { await setCam(h, camAt(pace(t, seconds))); },
  };
}

// ---- Spells and fights
// A fight set up: the player at `at`, facing `face` (radians, 0 is +z), these Tripo monsters stood [roster index, metres
// ahead, metres right] and woken (bm.cmd 24), the hour set. view: 'first' (the game's own eye, the hands) or 'third'.
export const ROSTER = { goblin: 0, possessed: 6, plagueGiant: 10, boneGolem: 13, skelGiant: 14, necro: 17, vKnight: 21, plagueKnight: 24,
  kobold: 35, harpyQueen: 39, werebat: 43, dragonling: 44, goatman: 52, demonRed: 57, demonBlack: 55, dragonRed: 60, dragonBlack: 58, dragonUndead: 61, spider: 62, worm: 64, werewolf: 66 };
// (Once loaded the browser keeps it; the first time in a fresh browser takes far longer.)
const LOADED = new Set();
async function preload(h, idxs, x, z) {
  if (!idxs.length) return;
  for (const i of idxs) await h.ev(([i, x, z]) => bm.cmd(24, i, x, z), [i, x, z]);
  const fresh = idxs.some((i) => !LOADED.has(i));
  for (const i of idxs) LOADED.add(i);
  await h.settle(fresh ? 25 : 7);
  await h.ev(() => bm.cmd(29));
}
async function stage(h, { at, face, foes = [], hr = 17, view = 'first', settle = 16, party = 0 }) {
  // (Whatever the last shot stood up, gone: bm.cmd 29.)
  await h.ev(([third]) => { bm.cmd(29); bm.setCam(null); bm.renderer.hideVM = false; bm.view.viewSwitch?.set(third); }, [view === 'third']);
  await goTo(h, at[0], at[1]);
  await hour(h, hr);
  await h.ev(([f]) => bm.look(f, -0.08), [face]);
  // (The place loaded first, then the monsters stood up only a moment before: given long, they're in the lens. But a
  // monster's first standing up takes seconds to load, so each is stood up once well behind, out of sight, and cleared.)
  await preload(h, foes.map((f) => f[0]), at[0] - Math.sin(face) * 260, at[1] - Math.cos(face) * 260);
  await h.settle(settle);
  for (const [idx, ahead, right] of foes) {
    const x = at[0] + Math.sin(face) * ahead + Math.cos(face) * right, z = at[1] + Math.cos(face) * ahead - Math.sin(face) * right;
    await h.ev(([i, x, z]) => bm.cmd(24, i, x, z), [idx, x, z]);
  }
  await h.ev(() => bm.cmd(8));
  await h.settle(2.5);
  await alive(h);
  await h.ev(([f]) => { bm.look(f, -0.08); bm.cmd(8); }, [face]);
}
// (Fallen while it was set up, whatever felled him: up again where he lies, bm.cmd 30.)
async function alive(h) {
  const dead = await h.ev(() => { const s = bm.snap(), H = L.H; return s[H.HP] <= 0; });
  if (!dead) return;
  console.log('[film] the player was down: up again');
  await h.ev(() => { bm.cmd(30); bm.cmd(8); });
  await h.settle(1.5);
}
// Casts spell `key` (held for `hold` seconds, or a tap) at the frame where t passes `when`; pitch to aim down (where it lands).
async function castAt(h, t, when, key, { hold = 0, pitch } = {}) {
  const dt = 1 / 30;
  if (t >= when && t < when + dt) {
    // (Held: through the input's own cast slot, as a button held on the screen is, since it writes the held cast afresh each frame.)
    await h.ev(([k, held, p]) => { bm.cmd(8); bm.spell(k); if (p !== null) bm.view.input.pitch = p; bm.view.input.castSlot = held; bm.cast(held ? 1 : 0); }, [key, hold > 0, pitch ?? null]);
  }
  if (hold > 0 && t >= when + hold && t < when + hold + dt) await h.ev(() => { bm.view.input.castSlot = false; bm.shared.input[L.INPUT.CAST] = 0; });
}
function spellShot(name, { at, face, foes, hr, view = 'first', casts, seconds = 4, camFn, settle }) {
  return {
    name, seconds, pre: 12,
    async setup(h) { await stage(h, { at, face, foes, hr, view, settle }); return {}; },
    async frame(h, t, i) {
      for (const c of casts) await castAt(h, t, c.at, c.key, c);
      if (camFn) await camFn(h, t);
    },
    async after(h) { await h.ev(() => { bm.view.input.castSlot = false; bm.shared.input[L.INPUT.CAST] = 0; bm.setCam(null); }); },
  };
}

// ---- The party, and the shield surf
// Where the player is, and which way they're going: [x, y, z, yaw, vx, vz].
export const me = (h) => h.ev(() => { const s = bm.snap(), H = L.H; return [s[H.PX], s[H.PY], s[H.PZ], bm.view.input.yaw, s[H.VX], s[H.VZ], s[H.SURF]]; });
// The Fall, top to foot (heroes.js: its line runs foot to top).
const FALL = THE_FALL.line.slice().reverse();
// The point on the Fall `ahead` metres on from the nearest point to (x, z).
function fallAhead(x, z, ahead) {
  let bi = 0, bd = Infinity;
  for (let i = 0; i < FALL.length; i++) { const d = Math.hypot(FALL[i][0] - x, FALL[i][1] - z); if (d < bd) { bd = d; bi = i; } }
  let left = ahead, i = bi;
  while (i < FALL.length - 1 && left > 0) { left -= Math.hypot(FALL[i + 1][0] - FALL[i][0], FALL[i + 1][1] - FALL[i][1]); i++; }
  return FALL[i];
}
async function hireParty(h) {
  await h.ev(() => { const n = (bm.view.party?.members || []).length; if (n < 4) bm.hire(4 - n); });
}
// Rides the Fall from `from` metres down it: on at t = 0.7 s (running from 0), steered down the line. cam(h, t, me) sets the eye.
function surfShot(name, { from = 0, seconds = 6, hr = 16.9, view = 'third', camFn, casts = [], foes = [], party = true, settle = 18 }) {
  return {
    name, seconds, pre: 0,
    async setup(h) {
      if (party) await hireParty(h);
      const p0 = fallAhead(FALL[0][0], FALL[0][1], from), p1 = fallAhead(p0[0], p0[1], 20);
      const yaw = Math.atan2(p1[0] - p0[0], p1[1] - p0[1]);
      await h.ev(([third]) => { bm.cmd(29); bm.setCam(null); bm.renderer.hideVM = false; bm.view.viewSwitch?.set(third); }, [view === 'third']);
      await goTo(h, p0[0], p0[1]);
      await hour(h, hr);
      await h.ev(([y]) => { bm.look(y, -0.1); bm.heroes('near', { r: 4 }); }, [yaw]);
      // (The slope loaded first; the monsters down it stood up only just before, or they'd be up it at us.)
      await preload(h, foes.map((f) => f[0]), p0[0] + 300, p0[1]);
      await h.settle(settle);
      for (const [idx, ahead, right] of foes) {
        const q = fallAhead(p0[0], p0[1], ahead), q2 = fallAhead(q[0], q[1], 5), fy = Math.atan2(q2[0] - q[0], q2[1] - q[1]);
        await h.ev(([i, x, z]) => bm.cmd(24, i, x, z), [idx, q[0] + Math.cos(fy) * right, q[1] - Math.sin(fy) * right]);
      }
      await h.settle(foes.length ? 2 : 0);
      await h.ev(([y]) => { bm.look(y, -0.1); bm.cmd(8); }, [yaw]);
      return {};
    },
    async frame(h, t) {
      const k = h.page.keyboard;
      if (t === 0) { await k.down('KeyW'); await k.down('ShiftLeft'); }
      if (t >= 0.7 && t < 0.7 + 1 / 30) await k.down('Space');
      if (t >= 1.6 && t < 1.6 + 1 / 30) await k.up('ShiftLeft');
      const m = await me(h), a = fallAhead(m[0], m[2], 22);
      const want = Math.atan2(a[0] - m[0], a[1] - m[2]);
      const cur = m[3], d = Math.atan2(Math.sin(want - cur), Math.cos(want - cur));
      const castingNow = casts.some((c) => t >= c.at - 0.1 && t <= c.at + (c.hold || 0.6));
      if (!castingNow) await h.ev(([y]) => { bm.view.input.yaw = y; bm.view.input.pitch = -0.1; }, [cur + d * 0.25]);
      for (const c of casts) {
        if (t >= c.at && t < c.at + 1 / 30 && c.aimAhead) {
          // (Turned to what's down the line, to cast at it.)
          const q = fallAhead(m[0], m[2], c.aimAhead);
          await h.ev(([y]) => { bm.view.input.yaw = y; }, [Math.atan2(q[0] - m[0], q[1] - m[2]) + (c.aimRight || 0)]);
        }
        await castAt(h, t, c.at, c.key, c);
      }
      if (camFn) await camFn(h, t, m);
    },
    async after(h) {
      const k = h.page.keyboard;
      await k.up('Space'); await k.up('KeyW'); await k.up('ShiftLeft');
      await h.ev(() => { bm.view.input.castSlot = false; bm.shared.input[L.INPUT.CAST] = 0; bm.setCam(null); });
      // (Off the shield and come to rest before the next shot: a spell filmed straight after one came out all sky.)
      await h.settle(4);
    },
  };
}
// A chase camera: behind and above the rider, a little to one side, looking past them down the way.
const chase = (back = 7, up = 2.6, side = 1.6, fov = 62) => async (h, t, m) => {
  const sp = Math.hypot(m[4], m[5]), dx = sp > 1 ? m[4] / sp : Math.sin(m[3]), dz = sp > 1 ? m[5] / sp : Math.cos(m[3]);
  const e = [m[0] - dx * back + dz * side, m[1] + up, m[2] - dz * back - dx * side];
  await setCam(h, cam(e, [m[0] + dx * 12, m[1] + 0.6, m[2] + dz * 12], fov * DEG));
};
// Low and ahead, looking back up at the rider coming down.
const front = (ahead = 9, up = 0.9, side = -2.4, fov = 58) => async (h, t, m) => {
  const sp = Math.hypot(m[4], m[5]), dx = sp > 1 ? m[4] / sp : Math.sin(m[3]), dz = sp > 1 ? m[5] / sp : Math.cos(m[3]);
  const e = [m[0] + dx * ahead + dz * side, m[1] + up, m[2] + dz * ahead - dx * side];
  await setCam(h, cam(e, [m[0], m[1] + 1.1, m[2]], fov * DEG));
};

// The Company on the road: walking (W held), the eye ahead of them going backwards, low.
function walkShot(name, { at, face, hr, seconds = 6, ahead = 7, up = 1.2, side = 1.5, fov = 55, run = false, settle = 16 }) {
  return {
    name, seconds, pre: 0, ownEye: true,
    async setup(h) {
      await hireParty(h);
      await h.ev(() => { bm.renderer.hideVM = true; bm.view.viewSwitch?.set(true); });
      await goTo(h, at[0], at[1]);
      await hour(h, hr);
      await h.ev(([y]) => { bm.look(y, 0); bm.heroes('near', { r: 3 }); }, [face]);
      // (Walked a little first, so they've fallen in behind.)
      await h.page.keyboard.down('KeyW'); await h.settle(4); await h.page.keyboard.up('KeyW');
      await h.ev(([x, z, y]) => { bm.cmd(28, 0, x, z); bm.look(y, 0); }, [at[0], at[1], face]);
      await h.settle(settle);
      return { face };
    },
    async frame(h, t, i, st) {
      if (t === 0) { await h.page.keyboard.down('KeyW'); if (run) await h.page.keyboard.down('ShiftLeft'); }
      await h.ev(([y]) => { bm.view.input.yaw = y; }, [st.face]);
      const m = await me(h), dx = Math.sin(st.face), dz = Math.cos(st.face);
      const e = [m[0] + dx * ahead + dz * side, m[1] + up, m[2] + dz * ahead - dx * side];
      await setCam(h, cam(e, [m[0] - dx * 3, m[1] + 1.3, m[2] - dz * 3], fov * DEG));
    },
    async after(h) { await h.page.keyboard.up('KeyW'); await h.page.keyboard.up('ShiftLeft'); await h.ev(() => bm.setCam(null)); },
  };
}
// A boss fight down a delve with the Company: stood at its door (bm.warrens('boss')), the spells cast at it, the eye going round.
function bossShot(name, { boss, seconds = 6, casts = [], view = 'third', orbitR = 5.5, up = 2.2, a0 = -40, a1 = 20, lookAhead = 9, fov = 62, settle = 14, wait = 3, walk = 1.2 }) {
  return {
    name, seconds, pre: 12,
    async setup(h) {
      await hireParty(h);
      await h.ev(([third]) => { bm.cmd(29); bm.setCam(null); bm.renderer.hideVM = !third ? false : true; bm.view.viewSwitch?.set(third); }, [view === 'third']);
      await h.ev(([b]) => bm.warrens('boss', { boss: b }), [boss]);
      await h.settle(settle);
      // (In, so the fight's on: a few steps, and a moment for them to close.)
      await h.page.keyboard.down('KeyW'); await h.settle(walk); await h.page.keyboard.up('KeyW');
      await h.settle(wait);
      const m = await me(h);
      await h.ev(() => bm.cmd(8));
      return { m };
    },
    async frame(h, t, i, st) {
      for (const c of casts) await castAt(h, t, c.at, c.key, c);
      if (view !== 'third' || !orbitR) return;
      const m = await me(h), y = m[3], cx = m[0] + Math.sin(y) * lookAhead * 0.5, cz = m[2] + Math.cos(y) * lookAhead * 0.5;
      const a = y + Math.PI + lerp(a0, a1, pace(t, seconds)) * DEG;
      await setCam(h, cam([cx + Math.sin(a) * orbitR, m[1] + up, cz + Math.cos(a) * orbitR], [cx, m[1] + 1.6, cz], fov * DEG));
    },
    async after(h) { await h.ev(() => { bm.view.input.castSlot = false; bm.shared.input[L.INPUT.CAST] = 0; bm.setCam(null); }); },
  };
}

// Phobos and Castle Velscour (src/core/east.js; the Keep and its spires from src/ui/firstsight.js).
const PLAIN = 20, KEEP = { x: 11200, z: 0, base: PLAIN + 115, top: PLAIN + 330 };

export const SHOTS = [
  // ---- The land from the air
  aerial('air_town', { at: [20, 10], hr: 6.6, a: [-160, '55', 150], b: [-95, '42', 95], ta: [120, 8, -10], tb: [175, 10, -5], seconds: 7 }),
  orbit('air_falls', { c: [2612, -120], hr: 9.5, r: 95, up: 45, a0: 200, a1: 160, lift: 12, seconds: 6 }),
  orbit('air_belltower', { c: [2440, -540], hr: 18.2, r: 70, up: 22, up1: 55, a0: 150, a1: 205, lift: 30, seconds: 6 }),
  orbit('air_keep', { c: [-5000, 200], hr: 19.0, r: 260, r1: 220, up: 90, a0: 120, a1: 165, lift: 25, seconds: 6, at: [-5000, 420] }),
  orbit('air_abbey', { c: [3950, -2880], hr: 7.2, r: 120, up: 40, a0: 30, a1: -15, lift: 12, seconds: 6 }),
  orbit('air_crown', { c: [-2600, -3000], hr: 17.6, r: 320, up: 120, a0: 60, a1: 100, lift: 40, seconds: 6 }),
  orbit('air_stones', { c: [-1900, 4400], hr: 20.2, r: 60, up: 16, a0: 0, a1: 60, lift: 3, seconds: 6 }),
  orbit('air_frostwatch', { c: [700, 3900], hr: 12.5, r: 150, up: 60, a0: 200, a1: 240, lift: 10, seconds: 6 }),
  orbit('air_thornwick', { c: [2400, 1800], hr: 16.8, r: 160, up: 55, a0: 120, a1: 160, lift: 5, seconds: 6 }),
  orbit('air_obelisks', { c: [-4700, -2600], hr: 21.0, r: 70, up: 20, a0: 90, a1: 140, lift: 8, seconds: 6 }),

  // ---- City State Phobos and Castle Velscour
  aerial('ph_sill', { at: [8960, 0], hr: 17.4, a: [8930, 95, -6], b: [8990, 150, -20], ta: [9350, PLAIN + 12, 0], tb: [9800, PLAIN + 60, 0], fov: 45, seconds: 7 }),
  aerial('ph_wall', { at: [9500, 0], hr: 17.6, a: [9180, PLAIN + 70, -40], b: [9200, PLAIN + 110, 330], ta: [9440, PLAIN + 8, 0], tb: [9700, PLAIN + 10, 330], seconds: 7 }),
  aerial('ph_wards', { at: [10700, 0], hr: 18.0, a: [10150, PLAIN + 160, 380], b: [10700, PLAIN + 280, 440], ta: [10650, PLAIN + 60, 0], tb: [10950, PLAIN + 175, 0], seconds: 7 }),
  {
    name: 'ph_spires', seconds: 8, scale: HERO,
    async setup(h) { await h.ev(() => { bm.renderer.hideVM = true; }); await goTo(h, 11000, 120); await hour(h, 17.6); await h.settle(16); return {}; },
    async frame(h, t) {
      const e = pace(t, 8), a = Math.PI * 0.85 + e * Math.PI * 0.6, r = 500 - e * 60, y = KEEP.top + 120 - e * 30;
      await setCam(h, cam([KEEP.x + Math.cos(a) * r, y, KEEP.z + Math.sin(a) * r], [KEEP.x + 60, KEEP.base + 110, 0], 45 * DEG));
    },
  },
  // ---- Spells, in the first person: by the Falls' pool, a glade, the road
  spellShot('fp_meteor', { at: [2560, -60], face: 2.2, hr: 17.0, foes: [[ROSTER.plagueGiant, 26, 0], [ROSTER.goatman, 24, -4], [ROSTER.goatman, 24, 4]], casts: [{ at: 0.3, key: 'meteor', pitch: -0.12 }] }),
  spellShot('fp_firebeam', { at: [2560, -60], face: 2.2, hr: 16.4, foes: [[ROSTER.goatman, 14, -2], [ROSTER.goatman, 15, 2], [ROSTER.demonRed, 18, 0]], casts: [{ at: 0.2, key: 'firebeam', hold: 3.2, pitch: -0.05 }] }),
  spellShot('fp_chain', { at: [2560, -60], face: 2.2, hr: 17.3, foes: [[ROSTER.kobold, 12, -4], [ROSTER.kobold, 13, 0], [ROSTER.kobold, 12, 4], [ROSTER.kobold, 15, 2]], casts: [{ at: 0.2, key: 'chain', hold: 3.2, pitch: -0.04 }] }),
  spellShot('fp_nova', { at: [2560, -60], face: 2.2, hr: 16.2, foes: [[ROSTER.goblin, 4, -2], [ROSTER.goblin, 5, 2], [ROSTER.goblin, 3, 0], [ROSTER.goblin, 6, -4]], casts: [{ at: 0.5, key: 'nova' }], settle: 18 }),
  spellShot('fp_starfall', { at: [2560, -60], face: 2.2, hr: 17.5, foes: [[ROSTER.skelGiant, 24, 0], [ROSTER.vKnight, 22, -4], [ROSTER.vKnight, 22, 4]], casts: [{ at: 0.2, key: 'starfall', pitch: -0.14 }], seconds: 4.5 }),
  spellShot('fp_tempest', { at: [2560, -60], face: 2.2, hr: 17.4, foes: [[ROSTER.necro, 22, 0], [ROSTER.possessed, 20, -4], [ROSTER.possessed, 20, 4]], casts: [{ at: 0.2, key: 'tempest', pitch: -0.15 }], seconds: 4.5 }),
  spellShot('fp_phoenix', { at: [2560, -60], face: 2.2, hr: 16.8, foes: [[ROSTER.werewolf, 20, 0], [ROSTER.spider, 18, -3], [ROSTER.spider, 18, 3]], casts: [{ at: 0.2, key: 'phoenix', pitch: -0.05 }] }),
  spellShot('fp_blizzard', { at: [2560, -60], face: 2.2, hr: 15.8, foes: [[ROSTER.goatman, 20, -3], [ROSTER.goatman, 21, 3], [ROSTER.plagueGiant, 24, 0]], casts: [{ at: 0.2, key: 'blizzard', pitch: -0.14 }] }),
  spellShot('fp_disintegrate', { at: [2560, -60], face: 2.2, hr: 17.2, foes: [[ROSTER.boneGolem, 18, 0]], casts: [{ at: 0.2, key: 'disintegrate', hold: 3, pitch: 0.02 }] }),
  spellShot('fp_missiles', { at: [2560, -60], face: 2.2, hr: 16.0, foes: [[ROSTER.harpyQueen, 16, 0], [ROSTER.werebat, 17, -4]], casts: [{ at: 0.1, key: 'missiles', hold: 1.8, pitch: 0.05 }] }),

  // ---- Spells, from behind and around: the game's own third-person eye, or one held low and to the side
  spellShot('tp_inferno', { at: [2560, -60], face: 2.2, hr: 17.4, view: 'third', foes: [[ROSTER.goblin, 6, -3], [ROSTER.goblin, 7, 3], [ROSTER.kobold, 8, 0]], casts: [{ at: 0.2, key: 'inferno' }], seconds: 4 }),
  spellShot('tp_blades', { at: [2560, -60], face: 2.2, hr: 16.6, view: 'third', foes: [[ROSTER.possessed, 9, -2], [ROSTER.possessed, 10, 2]], casts: [{ at: 0.2, key: 'blades' }] }),
  spellShot('tp_ring', { at: [2560, -60], face: 2.2, hr: 17.5, view: 'third', foes: [[ROSTER.goblin, 7, -3], [ROSTER.goblin, 8, 3], [ROSTER.goblin, 9, 0]], casts: [{ at: 0.3, key: 'firenova' }] }),
  spellShot('tp_orb', { at: [2560, -60], face: 2.2, hr: 16.0, view: 'third', foes: [[ROSTER.kobold, 16, -3], [ROSTER.kobold, 17, 3], [ROSTER.goatman, 19, 0]], casts: [{ at: 0.2, key: 'orb', pitch: 0 }] }),
  spellShot('tp_monolith', { at: [2560, -60], face: 2.2, hr: 16.6, view: 'third', foes: [[ROSTER.goatman, 18, -3], [ROSTER.goatman, 19, 3], [ROSTER.kobold, 17, 0]], casts: [{ at: 0.2, key: 'boulder', pitch: -0.05 }, { at: 1.0, key: 'comet', pitch: -0.02 }] }),
  spellShot('tp_thunder', { at: [2560, -60], face: 2.2, hr: 17.6, view: 'third', foes: [[ROSTER.dragonRed, 26, 0]], casts: [{ at: 0.3, key: 'thunder', pitch: -0.08 }, { at: 1.8, key: 'spark', pitch: 0 }] }),
  spellShot('tp_wyrm', { at: [2560, -60], face: 2.2, hr: 17.0, view: 'third', foes: [[ROSTER.goatman, 16, -3], [ROSTER.goatman, 17, 3]], casts: [{ at: 0.2, key: 'wyrm', pitch: -0.02 }] }),

  // ---- The shield surf, with the Company
  surfShot('surf_chase', { from: 40, seconds: 7, view: 'third', camFn: chase(4.6, 1.7, 1.1, 64) }),
  surfShot('surf_front', { from: 120, seconds: 6, view: 'third', camFn: front(5.5, 0.8, -1.8, 60) }),
  surfShot('surf_fp', { from: 200, seconds: 6, view: 'first' }),
  surfShot('surf_fp_cast', { from: 130, seconds: 7, view: 'first', foes: [[ROSTER.goatman, 70, -4], [ROSTER.goatman, 74, 3], [ROSTER.demonRed, 80, 0]], casts: [{ at: 3.0, key: 'firebeam', hold: 2.4, aimAhead: 30, pitch: -0.08 }] }),
  surfShot('surf_tp_cast', { from: 200, seconds: 7, view: 'third', camFn: chase(4.8, 1.8, -1.2, 64), foes: [[ROSTER.kobold, 70, -3], [ROSTER.kobold, 72, 3], [ROSTER.plagueGiant, 80, 0]], casts: [{ at: 3.2, key: 'meteor', aimAhead: 34, pitch: -0.12 }] }),

  // ---- The Company
  walkShot('party_road', { at: [6, -170], face: 0, hr: 16.8, seconds: 6, ahead: 6 }),
  walkShot('party_run', { at: [6, -250], face: 0, hr: 9.0, seconds: 5, run: true, ahead: 9, side: -2 }),
  bossShot('boss_grubnash', { boss: 'grubnash', casts: [{ at: 0.4, key: 'meteor', pitch: -0.1 }, { at: 2.6, key: 'chain', hold: 2.2, pitch: 0 }] }),
  bossShot('boss_venomaw', { boss: 'venomaw', casts: [{ at: 0.3, key: 'firebeam', hold: 2.5, pitch: 0.05 }, { at: 3.4, key: 'starfall', pitch: -0.1 }], orbitR: 7, a0: 30, a1: -30 }),
  bossShot('boss_maldrec_fp', { boss: 'maldrec', view: 'first', casts: [{ at: 0.2, key: 'frostray', hold: 1.0, pitch: 0.02 }, { at: 1.3, key: 'thunder', pitch: -0.05 }], seconds: 5, walk: 3.5 }),
  bossShot('boss_leviathan', { boss: 'leviathan', casts: [{ at: 0.3, key: 'tempest', pitch: -0.1 }, { at: 2.4, key: 'orb', pitch: 0 }], orbitR: 7.5, up: 3, a0: -60, a1: -10 }),

  // ---- The Elder Dragon Gods: the void, and one of the four
  {
    name: 'elder_void', seconds: 7,
    async setup(h) {
      await h.ev(() => { bm.renderer.hideVM = true; bm.view.viewSwitch?.set(false); bm.warrens('enter', { delve: 'elder' }); });
      await h.settle(20);
      return {};
    },
    async frame(h, t) {
      const D = delveByKey('elder'), k = pace(t, 7);
      const e = [D.x + lerp(150, 70, k), D.y + lerp(110, 60, k), D.z + lerp(-20, -90, k)];
      await setCam(h, cam(e, [D.x + lerp(-10, 20, k), D.y - 10, D.z - 270], 55 * DEG));
    },
  },
  bossShot('boss_kaldurra', { boss: 'kaldurra', casts: [{ at: 0.3, key: 'frostray', hold: 2.2, pitch: 0.15 }, { at: 3.0, key: 'orb', pitch: 0.05 }], orbitR: 10, up: 4, a0: -50, a1: 10, lookAhead: 14, settle: 22, wait: 5 }),

  // ---- Every delve
  delveShot('warrens', 'lair'),
  delveShot('blackvigil', 'bv_throne'),
  delveShot('deeps', 'hd_ramshall'),
  delveShot('vaults', 'dv_tide'),
  delveShot('sporehold', 'sh_heart'),
  delveShot('playhouse', 'ph_house'),
  delveShot('kingsbarrow', 'kb_vault'),
  delveShot('elder', 'ed_cinderwell'),
  delveShot('westdrains', 'pw_larder'),
  delveShot('sloughmains', 'ps_weir'),
  delveShot('charnelruns', 'pc_chapter'),
  delveShot('highconduits', 'pa_fall'),
  delveShot('lowerward', 'cl_yard'),
  delveShot('middleward', 'cm_library'),
  delveShot('ironbarracks', 'ib_iron'),
  delveShot('highward', 'ch_ante', { own: 'ch_sanct' }),
  delveShot('deepstacks', 'cd_well', { own: 'cd_well' }),
  delveShot('drownedarchive', 'da_reading', { own: 'da_reading' }),
  delveShot('thousandportraits', 'tp_hall', { own: 'tp_long' }),
  delveShot('undercroft', 'au_still', { own: 'au_still' }),
  delveShot('clockworks', 'cw_pend', { own: 'cw_shaft' }),
  delveShot('menagerie', 'mc_rows', { own: 'mc_rows' }),
  delveShot('ossuary', 'oc_nave', { own: 'oc_nave' }),
  delveShot('mirrors', 'hm_hall', { own: 'hm_long' }),
  delveShot('redoubt', 'rd_court'),
  aerial('ph_throne', { at: [11000, 120], hr: 17.5, a: [KEEP.x - 560, KEEP.top + 140, 240], b: [KEEP.x - 420, KEEP.top + 95, 150], ta: [KEEP.x, KEEP.top + 10, 0], tb: [KEEP.x, KEEP.top + 25, 0], fov: 40, seconds: 6 }),
];
