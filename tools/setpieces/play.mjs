// The land's set pieces (src/core/setpieces.js) played out by the sim itself, with no page and no GPU, as
// tools/dungeon/fight.mjs plays the delves: a wizard alone, of the lair's own level, walks in and fights it. Four players:
//
//   knows   does what the fight's order says (src/sim/setpieces.js order: what someone who knew the rule would do), and
//           keeps out of what's marked and thrown
//   naive   never heard the rule: shoots whatever's nearest, and keeps out of what's marked and thrown
//   slow    as knows, seeing each mark, shot and order half a second late, as a person does
//   still   stands where it is and shoots: it should die, or the fight has no teeth
//
//   node tools/setpieces/play.mjs                      every set piece, each player once
//   node tools/setpieces/play.mjs ring_of_horns 5      one of them, five times each
//   node tools/setpieces/play.mjs all 3 knows naive    which players
//   LEVEL=+2 ...                                       two levels over the lair's (or LEVEL=9: that level)
//   TRACE=1 ...                                        each call as it's made, and the player's last blows
//   JSON=out.json ...                                  every run's numbers, for tools/setpieces/judge.mjs
//
// For each run it says how it ended, how long it took, how low the player's life went, what hit them, how long the
// fight stood open (the gold ring), each call it made, and the longest the player went without hurting anything.
// It fails on an error in a tick. What the numbers say about whether a fight's any good is tools/setpieces/judge.mjs.
import fs from 'node:fs';
import { EV, INPUT, WEAPONS } from '../../src/core/layout.js';
import { makeCast } from '../../src/core/heroes.js';
import { edge, wayOut } from '../../src/core/perils.js';
import { RULE_CALL, SETPIECES, setCalls } from '../../src/core/setpieces.js';
import { LAIRS, lairLevel } from '../../src/core/tripo-monsters.js';
import { WATERS } from '../../src/core/lands.js';
import { WILD } from '../../src/core/wilds.js';
import { REACH, SPELLS } from '../../src/sim/spells.js';

const root = new URL('../../', import.meta.url);
const args = process.argv.slice(2);
const KINDS = ['knows', 'naive', 'slow', 'still'];
const kinds = args.filter((a) => KINDS.includes(a));
const which = args.find((a) => !KINDS.includes(a) && !/^\d+$/.test(a)) || 'all';
const times = +(args.find((a) => /^\d+$/.test(a)) || 1);
const DT = 1 / +(process.env.HZ || 90);   // (a phone's rate: three quarters of the work of a desk's)
// (lair:<key>: any lair, fought plainly, to measure a set piece against what the land was before it.)
const list = which === 'all' ? SETPIECES : which.startsWith('lair:') ? which.slice(5).split(',').map((k) => ({ key: k, lair: k, name: `a plain lair`, rule: '(no rule: what any lair is)', verb: '', plain: true }))
  : SETPIECES.filter((s) => which.split(',').includes(s.key) || s.lair === which);
if (!list.length) { console.log(`no set piece called ${which}: ${SETPIECES.map((s) => s.key).join(', ')}`); process.exit(1); }

// ---- the sim, booted as its worker boots it --------------------------------------------------------------------------------
const listeners = [];
globalThis.self = { postMessage: (m) => { if (m.type === 'error') { console.log('SIM ERROR', m.message); process.exitCode = 1; } }, addEventListener: (t, f) => { if (t === 'message') listeners.push(f); } };
globalThis.fetch = async (url) => {
  let b;
  try { b = fs.readFileSync(new URL(String(url).replace(/^file:\/\/base\//, ''), root)); } catch { return { ok: false, status: 404 }; }
  return { ok: true, status: 200, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), json: async () => JSON.parse(b.toString()) };
};
const json = (p) => JSON.parse(fs.readFileSync(new URL(p, root)));
const cast = makeCast(json('assets/game/heroes/roster.json'), json('assets/game/heroes/kit.json'), json('assets/game/heroes/names.json'), 8, 7);
await import('../../src/sim/sim.worker.js');
const sim = await new Promise((done) => { for (const f of listeners.slice()) f({ data: { type: 'boot', hz: 120, base: 'file://base/', opening: false, heroes: cast, hour: 12, lean: false, stepped: done } }); });
const { TripoMonster } = await import('../../src/sim/tripo.js');
const inp = sim.input, p = sim.player, P = sim.perils, T = sim.tripo, Wd = sim.wilds, S = Wd.sets;
inp[INPUT.VIEW_ASPECT] = 16 / 9;
const tick = () => { sim.step(DT); if (sim.reported) throw new Error('a tick threw'); };
const breathe = () => new Promise((r) => setImmediate(r));
const SPELL = (key) => SPELLS.findIndex((x) => x.key === key);
const FIREBOLT = SPELL('firebolt'), FROST = SPELL('frost');
const SALLOW = WATERS.find((w) => w.key === 'sallow');

// (GEAR=0: in nothing but the starting staff. As it stands, in good gear for its level, tools/dungeon/fight.mjs's stand-in
// for what a kitted player brings: half again the power, two fifths more life, a third more mana back, a quarter off
// what's taken.)
const GEAR = process.env.GEAR !== '0';
function level(lvl) {
  inp[INPUT.LEVEL] = lvl; inp[INPUT.POWER] = (1 + (lvl - 1) * 0.07) * (GEAR ? 1.5 : 1); inp[INPUT.W_LIFE] = (lvl - 1) * 8 * (GEAR ? 1.4 : 1) + (GEAR ? 40 : 0); inp[INPUT.MANA_MAX] = Math.round((lvl - 1) * 0.5) + (GEAR ? 40 : 0); inp[INPUT.REGEN] = GEAR ? 1.33 : 1;
  inp[INPUT.WEAPON] = WEAPONS.findIndex((w) => w?.id === 'crystal_staff'); inp[INPUT.W_MIN] = 12; inp[INPUT.W_MAX] = 18;
  inp[INPUT.ARMOR] = GEAR ? 33 : 0;
}

// The calls each fight makes, counted as they're made.
let calls = {}, down = null;
const ev0 = sim.event.bind(sim);
sim.event = (type, ...a) => {
  if (type === EV.WILD && a[0] === WILD.SET_CALL) { const name = a[2] === RULE_CALL ? 'RULE' : setCalls(SETPIECES[a[1]])[a[2]]; calls[name] = (calls[name] || 0) + 1; if (process.env.TRACE) console.log(`  [${sim.time.toFixed(1)}] ${name === 'RULE' ? SETPIECES[a[1]].rule : SETPIECES[a[1]].calls[name]}`); }
  if (type === EV.WILD && a[0] === WILD.SET_DOWN) down = a;
  return ev0(type, ...a);
};
const blows = [];
// (BIG=1: every loss of a fifth of a life or more at once, and what it came by.)
if (process.env.BIG) { const d0 = p.damage.bind(p); let inMark = false; const h1 = P.hurt.bind(P); P.hurt = (...a) => { inMark = true; try { return h1(...a); } finally { inMark = false; } };
  p.damage = (sm, amount, ...r) => { const was = p.hp, out = d0(sm, amount, ...r); if (process.env.BIG === 'all' && was > p.hp) { const st = new Error().stack.split('\n').slice(2, 5).map((l) => l.trim().replace(/^at /, '').replace(/\(file:.*\/src\//, '(').slice(0, 60)).join(' < '); console.log(`   hit ${(was - p.hp).toFixed(0)} ${inMark ? 'mark' : 'blow'} ${st}`); } if (was - p.hp > p.maxHp * 0.2) console.log(`   BIG ${(was - p.hp).toFixed(0)} of ${p.maxHp.toFixed(0)} asked ${amount.toFixed(0)} ${inMark ? 'by a mark' : 'by a blow'} vy ${p.vy?.toFixed(1)}`); return out; };
  let last = p.hp; setInterval(() => {}, 1e9); globalThis.__fall = () => { if (last - p.hp > p.maxHp * 0.2) console.log(`   DROP ${(last - p.hp).toFixed(0)} y ${p.y.toFixed(1)}`); last = p.hp; }; }
{ const h0 = P.hurt.bind(P); P.hurt = (v, dmg, x, z, knock, blockable, tag) => { const was = v.hp, r = h0(v, dmg, x, z, knock, blockable, tag); if (v === p && p.hp < was) { blows.push(`${sim.time.toFixed(1)} ${tag || '?'} ${(was - p.hp).toFixed(0)}`); if (blows.length > 8) blows.shift(); } return r; }; }

// ---- the player ---------------------------------------------------------------------------------------------------------
let held = 0, wand = false, wandT = 0, jumps = 0, dodges = 0, seenOrder = null, orderAt = -1;
const st = { spell: FIREBOLT };

// What the fight wants, as this player has seen it: at once, or half a second late.
function orderFor(kind) {
  if (kind === 'naive' || kind === 'still') return null;
  const now = S.order(p);
  if (kind !== 'slow') return now;
  const key = now ? JSON.stringify([now.still, now.hold, now.cast, now.target, now.to?.map((v) => Math.round(v / 2)), now.face !== undefined ? Math.round(now.face * 2) : null]) : '';
  if (key !== seenOrder?.key) { if (seenOrder?.pending !== key) { seenOrder = { ...seenOrder, pending: key, at: sim.time }; } if (sim.time - seenOrder.at >= 0.5) seenOrder = { key, pending: key, at: sim.time }; }
  return seenOrder?.key === key ? now : seenOrder?.last ?? null;
}

function play(kind, lairKey, home) {
  const react = kind === 'slow' ? 0.5 : 0.12, still = kind === 'still';
  const live = T.slots().filter((k) => k instanceof TripoMonster && !k.dead && !k.buried && k.aggro && Math.hypot(k.x - p.x, k.z - p.z) < 34);
  const told = orderFor(kind);
  if (kind === 'slow' && told) seenOrder.last = told;
  let target = told?.target !== undefined ? sim.knights[told.target] : null;
  if (target && (target.dead || target.buried)) target = null;
  if (!target && !(told?.hold)) target = live.filter((k) => !(k.down > 0) || live.every((q) => q.down > 0)).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0] || null;
  if (told?.hold && told.target === undefined) target = null;
  // (Nothing in reach, and the lair's not empty: toward whatever of it still stands, as anyone would.)
  let seek = null;
  if (!target && !told?.hold && !told?.still && !told?.to) {
    const lair = T.lairs.find((l) => l.key === lairKey);
    seek = T.slots().filter((k) => k instanceof TripoMonster && !k.dead && !k.buried && k.lair === lair).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0] || null;
  }
  const s = Math.sin(p.yaw), c = Math.cos(p.yaw);
  let wx = 0, wz = 0, run = false, faceGo = false;
  if (!still) {
    const go = told?.to && Math.hypot(told.to[0] - p.x, told.to[1] - p.z) > 0.6 ? told.to : null;
    const open = (x, z) => !sim.world.inside(x, z, 0.7);
    const out = told?.still || (go && told.urgent) ? null : wayOut(P.marks.filter((m) => !m.jump && !m.soak && m.t > react), p.x, p.z, 1, open);
    const burning = told?.still || (go && told.urgent) ? P.marks.filter((m) => m.dps > 0 && !m.soak && m.t > m.fuse + react && edge(m, p.x, p.z) < 0 && !(go && edge(m, go[0], go[1]) < 0)) : [];
    const stepOut = burning.length ? wayOut(burning, p.x, p.z, 0.6, open) : null;
    if (stepOut) { wx = stepOut[0] - p.x; wz = stepOut[1] - p.z; run = true; faceGo = true; }
    else if (told?.still) { /* not a step */ }
    else if (go && told.urgent) { wx = go[0] - p.x; wz = go[1] - p.z; run = true; faceGo = Math.hypot(wx, wz) > 3; }
    else if (out) { wx = out[0] - p.x; wz = out[1] - p.z; run = true; faceGo = Math.hypot(wx, wz) > 2.5; }
    else if (go) { wx = go[0] - p.x; wz = go[1] - p.z; run = !!told.run; faceGo = !!told.run && Math.hypot(wx, wz) > 4; }
    else if (told?.to) { /* there */ }
    else {
      for (const q of P.shots) {
        const rx = p.x - q.x, rz = p.z - q.z, v2 = q.vx * q.vx + q.vz * q.vz || 1, t = (rx * q.vx + rz * q.vz) / v2;
        if (t < 0 || t > 0.7 || q.age < react) continue;
        const mx = rx - q.vx * t, mz = rz - q.vz * t, miss = Math.hypot(mx, mz);
        if (miss > 1.1 + q.size) continue;
        const side = miss > 0.05 ? [mx / miss, mz / miss] : [-q.vz / Math.sqrt(v2), q.vx / Math.sqrt(v2)];
        wx += side[0]; wz += side[1]; run = true;
      }
      if (!run && !target && seek) { wx = seek.x - p.x; wz = seek.z - p.z; faceGo = true; run = Math.hypot(wx, wz) > 14; }
      if (!run && target) {
        const d = Math.hypot(target.x - p.x, target.z - p.z), hide = target.opts?.radius || 0.5;
        if (d > REACH - 2 + hide * 0.7) { wx = target.x - p.x; wz = target.z - p.z; } else if (d < REACH - 5.5 + hide * 0.7) { wx = p.x - target.x; wz = p.z - target.z; }
      }
      // (Never walked off out of the fight's own ground: round it.)
      if (!run && home && Math.hypot(p.x - home[0], p.z - home[1]) > home[2]) { wx = home[0] - p.x + (target ? (target.z - p.z) * 0.6 : 0); wz = home[1] - p.z - (target ? (target.x - p.x) * 0.6 : 0); }
    }
    if (P.waveAt(p.x, p.z, 1.5) && p.onGround && !told?.still) { inp[INPUT.JUMP]++; jumps++; }
    // A blow being wound up by something in reach of it: a roll back out of it, when there's breath for one; else a step.
    if (!told?.still && !run) {
      const sw = live.find((k) => k.state === 3 && !k.used && k.t > react * 0.8 && Math.hypot(k.x - p.x, k.z - p.z) < (k.opts.reach || 2) + 1.2);
      if (sw) { wx = p.x - sw.x; wz = p.z - sw.z; if (!(p.dodgeCd > 0) && p.stamina > 30) { inp[INPUT.DODGE]++; dodges++; } }
    }
    // A mark about to land with the player still in it: a roll, the way it's going.
    if (!told?.still && kind !== 'slow' && Math.hypot(wx, wz) > 0.1) {
      const late = P.marks.find((m) => !m.jump && !m.soak && m.dmg > 0 && !m.landed && m.fuse - m.t < 0.22 && m.fuse - m.t > 0.05 && edge(m, p.x, p.z) < 0.2);
      if (late && !(p.dodgeCd > 0) && p.stamina > 20) { inp[INPUT.DODGE]++; dodges++; }
    }
  }
  // Walking and getting nowhere (a fence, a wall, a rock between): round it, one way and then the other.
  { const u = (play.stuck ||= { x: p.x, z: p.z, t: 0, side: 1, slide: 0 });
    u.t += DT;
    if (u.t > 0.6) { if (Math.hypot(wx, wz) > 0.3 && Math.hypot(p.x - u.x, p.z - u.z) < 0.5 && !told?.still) { u.slide = 1.3; u.side = -u.side; } u.x = p.x; u.z = p.z; u.t = 0; }
    if (u.slide > 0) { u.slide -= DT; const l = Math.hypot(wx, wz) || 1, sx = -wz / l * u.side, sz = wx / l * u.side; wx = wx / l * 0.25 + sx; wz = wz / l * 0.25 + sz; faceGo = true; } }
  // (Not backward off a drop: the Crown's shelf and the cliff-top are both lairs, and a fall is no part of the fight.)
  { const l = Math.hypot(wx, wz); if (l > 0.05 && !still) { const ax = p.x + wx / l * 1.6, az = p.z + wz / l * 1.6; if (sim.world.height(ax, az) < p.y - 1.4 || sim.world.height(p.x + wx / l * 4.5, p.z + wz / l * 4.5) < p.y - 3) { const sx = -wz, sz = wx; wx = sx; wz = sz; if (sim.world.height(p.x + wx / l * 1.6, p.z + wz / l * 1.6) < p.y - 1.4) { wx = -wx; wz = -wz; } } } }
  const L = Math.hypot(wx, wz);
  let yaw = p.yaw;
  if (told?.face !== undefined) yaw = told.face;
  else if (faceGo && L > 0.05) yaw = Math.atan2(wx, wz);
  else if (target) yaw = Math.atan2(target.x - p.x, target.z - p.z);
  inp[INPUT.YAW] = yaw;
  const ys = Math.sin(yaw), yc = Math.cos(yaw);
  if (L > 0.05) { inp[INPUT.MOVE_Z] = (wx * ys + wz * yc) / L; inp[INPUT.MOVE_X] = (-wx * yc + wz * ys) / L; } else { inp[INPUT.MOVE_X] = 0; inp[INPUT.MOVE_Z] = 0; }
  inp[INPUT.SPRINT] = run ? 1 : 0;
  void s; void c;
  // The spell: Firebolt, gathered half a second, one after another; the staff while the mana comes back.
  const facing = target && Math.abs(Math.atan2(Math.sin(Math.atan2(target.x - p.x, target.z - p.z) - yaw), Math.cos(Math.atan2(target.x - p.x, target.z - p.z) - yaw))) < 0.2;
  const may = !told?.hold && !told?.still && ((target && facing && !faceGo) || told?.cast);
  inp[INPUT.SPELL] = told?.fire ? FIREBOLT : st.spell;
  if (target && facing) { const d = Math.hypot(target.x - p.x, target.z - p.z) || 1; inp[INPUT.PITCH] = Math.atan2(target.y + (target.hover || 0) + Math.min((target.meta?.height || 1.6) * 0.5, 3) - (p.y + 1.6), d); }
  else if (told?.cast) inp[INPUT.PITCH] = -0.22;
  if (!may) { inp[INPUT.CAST] = 0; held = 0; return target; }
  if (sim.casting.mana < 14) wand = true; else if (sim.casting.mana > 60) wand = false;
  if (wand) { inp[INPUT.CAST] = 0; held = 0; if ((wandT -= DT) <= 0 && (told?.cast || Math.hypot(target.x - p.x, target.z - p.z) < REACH + 1)) { wandT = 0.9; inp[INPUT.ATTACK]++; } }
  else {
    held += DT;
    if (held < 0.55) { if (inp[INPUT.CAST] === 0) { inp[INPUT.CAST] = 1; inp[INPUT.CAST_N]++; } } else { inp[INPUT.CAST] = 0; if (held > 0.75) held = 0; }
  }
  return target;
}

// ---- one fight ----------------------------------------------------------------------------------------------------------
async function fight(Sp, kind) {
  const base = LAIRS.find((l) => l.key === Sp.lair), lair = T.lairs.find((l) => l.key === Sp.lair);
  const lv = lairLevel(base), want = process.env.LEVEL ? (/^[+-]/.test(process.env.LEVEL) ? lv + +process.env.LEVEL : +process.env.LEVEL) : lv;
  level(Math.max(1, want));
  // Everything else in the land lies quiet: this fight alone.
  for (const k of T.slots()) if (k instanceof TripoMonster) k.hp = 0;
  S.reset(); Wd.reset(); Wd.nextMeet = 1e9; Wd.boss.nextCall = 1e9; T.reset(); P.clear();
  for (const l of T.lairs) if (l !== lair) { l.state = 'cleared'; l.at = sim.time; }
  // (And the woods' own dead stay in the ground: they hold off from a set piece once it stands, src/sim/undead.js
  // stepWoods, but this player is set down forty metres from one before it has.)
  sim.packAt = 1e12; sim.graveAt = 1e12; sim.wave = null;
  // From the side away from the lake, where there is one; else from the south.
  let a = Sp.key === 'drowned_bride' ? Math.atan2(base.x - SALLOW.x, base.z - SALLOW.z) : Math.PI;
  // (From as far off as there's a clear way in from: no wall, fence or rock between where it starts and the lair's middle.
  // The Cairnfield and the mill are walled about; a person walks round to the gap, and this starts there.)
  let R = 46;
  { // (Walked, half a metre at a time, by the world's own way of keeping a body out of things: does it get there?)
    const walks = (q, R0) => { const pos = new Float32Array([base.x + Math.sin(q) * R0, 0, base.z + Math.cos(q) * R0]); if (sim.world.inside(pos[0], pos[2], 0.8)) return false;
      for (let i = 0; i < R0 * 3; i++) { const dx = base.x - pos[0], dz = base.z - pos[2], d = Math.hypot(dx, dz); if (d < 7) return true; const x0 = pos[0], z0 = pos[2]; pos[0] += dx / d * 0.5; pos[2] += dz / d * 0.5; pos[1] = sim.world.height(pos[0], pos[2]); sim.world.resolve(pos, 0.45, pos[1] + 0.2); if (Math.hypot(pos[0] - x0, pos[2] - z0) < 0.2) return false; }
      return false; };
    let found = false;
    for (const R0 of [46, 34, 24, 16, 11]) { for (let i = 0; i < 16 && !found; i++) { const q = a + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.39; if (walks(q, R0)) { a = q; R = R0; found = true; } } if (found) break; }
    if (process.env.POS) console.log(`   in from ${R} m, ${found ? 'by a clear way' : 'NO WAY FOUND'}`); }
  p.x = base.x + Math.sin(a) * R; p.z = base.z + Math.cos(a) * R; p.y = sim.world.height(p.x, p.z); p.vx = p.vz = 0; p.yaw = a + Math.PI;
  for (let i = 0; i < 5; i++) tick();
  p.hp = p.maxHp; sim.casting.mana = sim.casting.maxMana; p.stamina = 100;
  calls = {}; down = null; blows.length = 0; jumps = 0; dodges = 0; held = 0; wand = false; seenOrder = null;
  st.spell = FIREBOLT;
  P.tally = { hits: 0, dmg: 0, by: {} };
  for (let i = 0; i < 120 * 12 && !(lair.spawned > 0 && !T.loading.has(lair)); i++) { tick(); if (i % 8 === 0) await breathe(); }
  const home = [base.x, base.z, 30];
  let t = 0, began = -1, low = 1, openT = 0, idle = 0, worstIdle = 0, lastHp = 0, end = '', dry = 0, moved = 0, turned = 0, lastYaw = p.yaw, shotAt = -1;
  const F = () => S.fights.get(lair);
  const bodies = () => { const f = F(); return T.slots().filter((k) => k instanceof TripoMonster && (k.lair === lair || f?.adds.includes(k.lair))); };
  const total = () => bodies().reduce((n, m) => n + Math.max(0, m.dead ? 0 : m.hp), 0);
  let took = 0, hpWas = p.hp;
  while (t < 420) {
    const f = F(), engaged = bodies().some((m) => !m.dead && m.aggro);
    if (began < 0 && !engaged) {
      // In toward it till something's noticed.
      // (To its middle; and from there to whatever of it stands nearest, if that's not at its middle.)
      let dx = base.x - p.x, dz = base.z - p.z, d = Math.hypot(dx, dz);
      if (d < 8) { const n = bodies().filter((m) => !m.dead).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0]; if (n) { dx = n.x - p.x; dz = n.z - p.z; d = Math.hypot(dx, dz) + 4; } }
      inp[INPUT.YAW] = Math.atan2(dx, dz); inp[INPUT.MOVE_Z] = d > 4 ? 1 : 0; inp[INPUT.MOVE_X] = 0; inp[INPUT.CAST] = 0; inp[INPUT.SPRINT] = 0;
      if (t > 60) { end = 'nothing came'; break; }
    } else {
      if (began < 0) { began = t; lastHp = total(); }
      play(kind, Sp.lair, home);
    }
    const x0 = p.x, z0 = p.z;
    tick(); t += DT; globalThis.__fall?.();
    if ((sim.tick & 7) === 0) await breathe();
    if (began >= 0) {
      moved += Math.hypot(p.x - x0, p.z - z0);
      turned += Math.abs(Math.atan2(Math.sin(p.yaw - lastYaw), Math.cos(p.yaw - lastYaw))); lastYaw = p.yaw;
      low = Math.min(low, p.hp / p.maxHp);
      if (p.hp < hpWas) took += hpWas - p.hp;
      hpWas = p.hp;
      if (sim.casting.mana < 14) dry += DT;
      if (bodies().some((m) => !m.dead && (m.openT > 0 || m.backRing))) openT += DT;
      const now = total();
      if (now < lastHp - 0.5) { idle = 0; if (shotAt < 0) shotAt = t - began; } else { idle += DT; worstIdle = Math.max(worstIdle, idle); }
      lastHp = now;
    }
    if (process.env.POS && (sim.tick % 300) === 0) console.log(`   pos ${p.x.toFixed(1)},${p.z.toFixed(1)} y ${p.y.toFixed(1)} v ${Math.hypot(p.vx,p.vz).toFixed(1)} in ${inp[INPUT.MOVE_X].toFixed(2)},${inp[INPUT.MOVE_Z].toFixed(2)} yaw ${p.yaw.toFixed(2)}/${inp[INPUT.YAW].toFixed(2)} inside ${sim.world.inside(p.x,p.z,0.5)} gs ${sim.gameState} began ${began} lair ${base.x},${base.z}`);
    if (process.env.TRACE && (sim.tick % 600) === 0) console.log(`  t ${t.toFixed(0)} p ${(p.hp / p.maxHp * 100).toFixed(0)}% mana ${sim.casting.mana.toFixed(0)} | ${bodies().map((m) => `${m.dead ? 'x' : (m.hp / m.maxHp * 100).toFixed(0)}${m.openT > 0 ? '*' : ''}${m.buried ? 'u' : ''}@${Math.hypot(m.x - p.x, m.z - p.z).toFixed(0)}`).join(' ')} | marks ${P.marks.length}`);
    if (p.dead) { end = 'died'; if (process.env.TRACE) console.log(`  last blows (of ${p.maxHp.toFixed(0)}): ${blows.join(', ')}`); break; }
    if (down) { end = 'won'; break; }
    if (began >= 0 && lair.state === 'cleared') { end = 'won'; break; }
    if (began >= 0 && lair.state === 'asleep') { end = 'let go'; break; }
    if (began >= 0 && t - began > +(process.env.LIMIT || 240)) { end = 'timed out'; break; }
  }
  inp[INPUT.CAST] = 0; inp[INPUT.MOVE_X] = 0; inp[INPUT.MOVE_Z] = 0; inp[INPUT.SPRINT] = 0;
  const secs = began < 0 ? 0 : t - began;
  const r = { key: Sp.key, kind, level: Math.max(1, want), end: end || 'timed out', secs, low, hits: P.tally.hits, dmg: took / p.maxHp, marked: P.tally.dmg / p.maxHp, by: { ...P.tally.by }, open: openT, calls: { ...calls }, idle: worstIdle, dry: dry / Math.max(1, secs),
    moved: moved / Math.max(1, secs), turned: turned / Math.max(1, secs), jumps, dodges, left: total() };
  if (p.dead) { inp[INPUT.RESTART]++; for (let i = 0; i < 30; i++) { tick(); await breathe(); } }
  return r;
}

const runs = [];
const show = (r) => {
  const by = Object.entries(r.by).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k.replace(/^sp_/, '')} ${n}`).join(', ');
  const cl = Object.entries(r.calls).map(([k, n]) => `${k} ${n}`).join(', ');
  console.log(`  ${r.kind.padEnd(6)} ${r.end.padEnd(10)} ${r.secs.toFixed(0).padStart(4)} s  low ${(r.low * 100).toFixed(0).padStart(3)}%  took ${(r.dmg * 100).toFixed(0).padStart(4)}% (marks ${(r.marked * 100).toFixed(0)}%)  open ${r.open.toFixed(0).padStart(3)} s  idle ${r.idle.toFixed(0).padStart(3)} s  dry ${(r.dry * 100).toFixed(0).padStart(3)}%  ${by ? `[${by}]` : ''}${cl ? `  {${cl}}` : ''}`);
};
for (const Sp of list) {
  console.log(`\n${Sp.name} (${Sp.key} at ${Sp.lair}, level ${lairLevel(LAIRS.find((l) => l.key === Sp.lair))}${GEAR ? '' : ', no gear'}): ${Sp.rule}`);
  for (const kind of kinds.length ? kinds : KINDS) for (let n = 0; n < times; n++) { const r = await fight(Sp, kind); runs.push(r); show(r); }
}
if (process.env.JSON) fs.writeFileSync(process.env.JSON, JSON.stringify(runs));
process.exit(process.exitCode || 0);
