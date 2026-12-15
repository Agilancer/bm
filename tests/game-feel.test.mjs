// The feel of the game (the polish pass): the jump's coyote time and buffer, the dodge's buffer, the elemental reactions and
// their cooldown, the spells laid on the ground falling silent when they should, a wave cleared by a jump a beat late,
// and the numbers and bars that say what a blow did.
//   node --test tests/game-feel.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { COYOTE, DODGE_BUFFER, JUMP_BUFFER, JUMP_GROUND, JUMP_WING, dodgeStep, jumpStep } from '../src/sim/player.js';
import { AIM_DESK, AIM_TOUCH, Casting, REACT, REACT_CD, reactionOf } from '../src/sim/casting.js';
import { EYE } from '../src/sim/player.js';
import { REACH } from '../src/sim/spells.js';
import { ELEM } from '../src/sim/spells.js';
import { CUE, EV } from '../src/core/layout.js';
import { Perils, BEAT, CLEAR } from '../src/sim/perils.js';
import { SpellSound } from '../src/spellsound.js';
import { ghostStep } from '../src/ui/foebars.js';
import { driftOf } from '../src/ui/dmgnums.js';
import { velscourGround } from '../src/core/velscour-ground.js';
import { CHURCH_BOUNDS } from '../src/core/church.js';
import { XP_OF } from '../src/items/levels.js';
import { STAFF_GRAND } from '../src/sim/staffshots.js';
import { STAFFS2 } from '../src/items/staffs2.js';

const DT = 1 / 120;
// Ticks of the jump's timing: `ground` says, tick by tick, whether you're on it; `press` the tick a press is made.
function jumps(ground, press, wing = false, stamina = 100) {
  const p = { onGround: true, coyoteT: 0, jumpBufT: 0, airJumps: 0, stamina };
  const out = [];
  for (let i = 0; i < ground.length; i++) {
    p.onGround = ground[i];
    const r = jumpStep(p, i === press, DT, wing);
    if (r) out.push([i, r]);
    if (r === JUMP_GROUND) p.onGround = false;
  }
  return out;
}
const ticks = (secs) => Math.round(secs / DT);
const run = (pattern) => pattern.flatMap(([on, n]) => Array(n).fill(on));

test('coyote time: a jump pressed just after the ground has gone still goes, and not long after', () => {
  const off = ticks(0.5);
  const ground = run([[true, off], [false, ticks(1)]]);
  assert.deepEqual(jumps(ground, off + ticks(COYOTE * 0.7)), [[off + ticks(COYOTE * 0.7), JUMP_GROUND]], 'inside the coyote\'s moment');
  assert.deepEqual(jumps(ground, off + ticks(COYOTE + 0.03)), [], 'past it, nothing');
});

test('the jump buffer: a press just before you land jumps as you land; one made too early is forgotten', () => {
  const land = ticks(0.6);
  const ground = run([[false, land], [true, ticks(0.5)]]);
  const early = land - ticks(JUMP_BUFFER * 0.75);
  assert.deepEqual(jumps(ground, early), [[land, JUMP_GROUND]], 'goes on the tick you land');
  assert.deepEqual(jumps(ground, land - ticks(JUMP_BUFFER + 0.04)), [], 'too early');
});

test('the Wingbell rings only once the ground has truly gone: a press in the coyote\'s moment is the first jump', () => {
  const off = ticks(0.5);
  const ground = run([[true, off], [false, ticks(1)]]);
  assert.deepEqual(jumps(ground, off + 2, true), [[off + 2, JUMP_GROUND]]);
  assert.deepEqual(jumps(ground, off + ticks(COYOTE + 0.05), true), [[off + ticks(COYOTE + 0.05), JUMP_WING]]);
  // (And only once: a second press in the air does nothing.)
  const p = { onGround: false, coyoteT: 0, jumpBufT: 0, airJumps: 1, stamina: 100 };
  assert.equal(jumpStep(p, true, DT, true), 0);
});

test('a jump needs the breath for it', () => {
  const ground = run([[true, 20]]);
  assert.deepEqual(jumps(ground, 5, false, 4), []);
});

test('the dodge buffer: pressed a hair before the cooldown is out, it goes the moment it is', () => {
  const p = { dodgeBufT: 0, dodgeCd: DODGE_BUFFER * 0.6, stamina: 100, onGround: true, coyoteT: COYOTE, surfing: false };
  let went = -1;
  for (let i = 0; i < ticks(0.4); i++) {
    p.dodgeCd -= DT;
    if (dodgeStep(p, i === 0, DT)) { went = i; break; }
  }
  assert.ok(went > 0 && went * DT <= DODGE_BUFFER, `went at ${(went * DT).toFixed(3)} s`);
  const late = { ...p, dodgeBufT: 0, dodgeCd: DODGE_BUFFER + 0.08 };
  let any = false;
  for (let i = 0; i < ticks(0.4); i++) { late.dodgeCd -= DT; if (dodgeStep(late, i === 0, DT)) any = true; }
  assert.ok(!any, 'a press too early is forgotten');
  // (On the board, or out of breath, none.)
  assert.ok(!dodgeStep({ ...p, dodgeCd: 0, surfing: true }, true, DT));
  assert.ok(!dodgeStep({ ...p, dodgeCd: 0, stamina: 5 }, true, DT));
});

// ---- the reactions ----------------------------------------------------------------------------------------------------
test('which element on which leaves what reaction, and each body only once in REACT_CD', () => {
  const a = () => ({ freeze: 0, slow: 0, rot: 0 });
  assert.equal(reactionOf(ELEM.FIRE, { ...a(), freeze: 1 }, 20, 0), REACT.THERMAL);
  assert.equal(reactionOf(ELEM.FIRE, { ...a(), slow: 1 }, 20, 0), REACT.THERMAL, 'chilled is cold too');
  assert.equal(reactionOf(ELEM.FIRE, { ...a(), rot: 3 }, 20, 0), REACT.DETONATE);
  assert.equal(reactionOf(ELEM.STORM, { ...a(), freeze: 1 }, 20, 0), REACT.SUPER);
  assert.equal(reactionOf(ELEM.STORM, { ...a(), rot: 2 }, 20, 0), REACT.SUPER);
  assert.equal(reactionOf(ELEM.FROST, { ...a(), rot: 2 }, 20, 0), REACT.NONE);
  assert.equal(reactionOf(ELEM.FIRE, a(), 20, 0), REACT.NONE, 'nothing on it, nothing set off');
  assert.equal(reactionOf(ELEM.FIRE, { ...a(), freeze: 1 }, 0.5, 0), REACT.NONE, 'a tick of nothing sets off none');
  const b = { ...a(), freeze: 1 };
  assert.equal(reactionOf(ELEM.FIRE, b, 20, 10), REACT.THERMAL);
  assert.equal(reactionOf(ELEM.FIRE, b, 20, 10 + REACT_CD * 0.9), REACT.NONE, 'not again so soon');
  assert.equal(reactionOf(ELEM.FIRE, b, 20, 10 + REACT_CD + 0.01), REACT.THERMAL, 'and again after');
});

// A field of foes (at x along the line z = 0) and you some way off; what's struck, and the events sent.
function field(xs) {
  const foes = xs.map((x, i) => ({ id: i, kind: 5, x, y: 0, z: 0, hp: 500, maxHp: 500, dead: false, hostile: true, onHit() {} }));
  const events = [];
  const sim = {
    time: 5, tick: 0, foes, knights: foes, heroes: [],
    player: { x: 0, y: 0, z: -20, trauma: 0, hp: 100, maxHp: 100, drink() {}, damage() { return false; } },
    world: { height: () => 0, sees: () => true, rayBoxes: () => -1, resolve() {} },
    event: (...a) => events.push(a), hitStop() {}, mobIndex: (k) => foes.indexOf(k),
  };
  return { c: new Casting(null), sim, foes, events };
}
const hitsOf = (events) => events.filter((e) => e[0] === EV.SPELL_HIT);

test('Thermal Shock: fire on the frozen bites a third again, the cold is gone in steam, and it reels', () => {
  const plain = field([0]), iced = field([0]);
  plain.c.hurt(plain.sim, plain.foes[0], 20, ELEM.FIRE, 0, 1, 0, 0, -20);
  iced.c.affOf(iced.foes[0]).freeze = 2;
  iced.c.hurt(iced.sim, iced.foes[0], 20, ELEM.FIRE, 0, 1, 0, 0, -20);
  const a = 500 - plain.foes[0].hp, b = 500 - iced.foes[0].hp;
  // (Frozen takes half again on its own; the shock is a further 35%.)
  assert.ok(Math.abs(b / a - 1.5 * 1.35) < 1e-6, `${(b / a).toFixed(3)}x`);
  assert.equal(iced.c.affOf(iced.foes[0]).freeze, 0);
  // (Held a moment by it: else the first staff's chill, thawed by every Firebolt, costs that rotation more than it gives.)
  assert.ok(iced.c.affOf(iced.foes[0]).stun > 0, 'reels');
  // And on the merely chilled, the chill goes too.
  const cold = field([0]);
  cold.c.affOf(cold.foes[0]).slow = 3;
  cold.c.hurt(cold.sim, cold.foes[0], 20, ELEM.FIRE, 0, 1, 0, 0, -20);
  assert.equal(cold.c.affOf(cold.foes[0]).slow, 0);
  assert.equal(hitsOf(cold.events)[0][7] & 7, REACT.THERMAL);
  const h = hitsOf(iced.events)[0];
  assert.equal(h[7] & 7, REACT.THERMAL, 'the hit says it reacted, for its number');
});

test('Superconduct: lightning through the cold arcs to the two nearest within six paces, and holds the struck one', () => {
  const { c, sim, foes } = field([0, 2, 4, 9]);
  c.affOf(foes[0]).slow = 3;
  c.hurt(sim, foes[0], 20, ELEM.STORM, 0, 1, 0, 0, -20);
  assert.ok(foes[1].hp < 500 && foes[2].hp < 500, 'the two near ones are struck');
  assert.equal(foes[3].hp, 500, 'the far one is not');
  assert.ok(c.affOf(foes[0]).stun > 0, 'stunned');
  // (And the arcs set nothing off of their own, nor a second Superconduct on the first within its cooldown.)
  const before = foes[0].hp, side = foes[1].hp;
  c.affOf(foes[0]).slow = 3;
  c.hurt(sim, foes[0], 20, ELEM.STORM, 0, 1, 0, 0, -20);
  assert.ok(before > foes[0].hp, 'the blow itself lands');
  assert.equal(foes[1].hp, side, 'but arcs nowhere: the reaction is cooling');
});

test('Detonate: fire in the rot burns what was left of it at once, in a blast round it', () => {
  const { c, sim, foes } = field([0, 2, 6]);
  c.affOf(foes[0]).rot = 5;
  c.hurt(sim, foes[0], 20, ELEM.FIRE, 0, 1, 0, 0, -20);
  assert.equal(c.affOf(foes[0]).rot, 0, 'the rot is spent');
  assert.ok(foes[1].hp < 500, 'what stands by it is caught');
  assert.equal(foes[2].hp, 500, 'what stands off is not');
});

test('a reaction can\'t go off twice on one body in its cooldown', () => {
  const { c, sim, foes, events } = field([0]);
  const a = c.affOf(foes[0]);
  a.freeze = 2; c.hurt(sim, foes[0], 20, ELEM.FIRE, 0, 1, 0, 0, -20);
  a.freeze = 2; c.hurt(sim, foes[0], 20, ELEM.FIRE, 0, 1, 0, 0, -20);
  const r = hitsOf(events).map((e) => e[7] & 7);
  assert.deepEqual(r, [REACT.THERMAL, REACT.NONE]);
  assert.ok(a.freeze > 0, 'the second left the freeze where it was');
  sim.time += REACT_CD + 0.1;
  c.hurt(sim, foes[0], 20, ELEM.FIRE, 0, 1, 0, 0, -20);
  assert.equal(hitsOf(events).at(-1)[7] & 7, REACT.THERMAL);
});

test('a blast that takes many lights each of them, and kicks the view once', () => {
  const { c, sim, foes } = field([0, 1, 2, 3]);
  const n0 = c.bursts.length;
  for (const k of foes) c.hurt(sim, k, 20, ELEM.FROST, k.x, 1, 0, 0, -20);
  assert.equal(c.bursts.length - n0, foes.length, 'a flare on each');
  assert.ok(sim.player.trauma > 0 && sim.player.trauma < 0.1, `kicked once: ${sim.player.trauma}`);
});

// ---- the spells on the ground fall silent -----------------------------------------------------------------------------
function sounds() {
  const played = [];
  const audio = { ready: true, ctx: { state: 'running', currentTime: 0 }, play: (...a) => played.push(a) };
  return { s: new SpellSound(audio), audio, played };
}

test('SpellSound.clearZones cancels every sound still to come of a quake, a blizzard and an Absolute Zero', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { s, played } = sounds();
  s.zone('quake', 0, 0, 0, 6);
  s.zone('blizzard', 0, 0, 0, 6);
  s.zone('zero', 0, 0, 0, 5);
  assert.equal(s.zoneTimers.size, 4 + 3 + 1);
  s.clearZones();
  assert.equal(s.zoneTimers.size, 0);
  t.mock.timers.tick(10000);
  assert.equal(played.length, 0, 'none heard');
});

test('left alone they all play, and let go of their timers as they do; none plays once the sound is off', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { s, audio, played } = sounds();
  s.zone('quake', 0, 0, 0, 6);
  t.mock.timers.tick(10000);
  assert.equal(played.length, 4);
  assert.equal(s.zoneTimers.size, 0);
  s.zone('blizzard', 0, 0, 0, 6);
  audio.ctx.state = 'suspended';
  t.mock.timers.tick(10000);
  assert.equal(played.length, 4, 'nothing after the sound went off');
});

test('a sound layered over a spell is a little higher or lower each time', () => {
  const { s, played } = sounds();
  for (let i = 0; i < 200; i++) s.layer(['fireball', 0.6, 1], 0, 0, 0);
  const rates = played.map((p) => p[5]);
  assert.ok(Math.min(...rates) >= 0.94 && Math.max(...rates) <= 1.06, 'within six in a hundred');
  assert.ok(new Set(rates.map((r) => r.toFixed(3))).size > 20, 'and not the same each time');
});

// ---- the ground's warnings ----------------------------------------------------------------------------------------------
function perils(player) {
  const events = [];
  const sim = { time: 0, tick: 0, player, heroes: [], casting: { burst() {}, fx() {} }, world: { height: () => 0, inside: () => false }, event: (...a) => events.push(a) };
  return { P: new Perils(sim), sim, events };
}

test('a wave is cleared by feet a little off the ground, or by a roll\'s untouchable moment', () => {
  const p = { x: 0, y: CLEAR + 0.02, z: 0, onGround: false, dead: false, iframes: false };
  const { P } = perils(p);
  assert.ok(P.airborne(p), 'a jump taken a beat late clears it');
  p.y = CLEAR - 0.05;
  assert.ok(!P.airborne(p));
  p.iframes = true;
  assert.ok(P.airborne(p), 'rolled through');
});

test('a mark that would kill ticks once, in its last beat, if you stand in it', () => {
  const p = { x: 0, y: 0, z: 0, onGround: true, dead: false };
  const { P, events } = perils(p);
  const m = { shape: 'circle', x: 0, y: 0, z: 0, r: 3, fuse: 1, t: 0, dmg: 60, jump: false };
  const ticksOf = () => events.filter((e) => e[0] === EV.CUE && e[1] === CUE.MARK).length;
  m.t = 1 - BEAT - 0.05; P.warn(m);
  assert.equal(ticksOf(), 0, 'not before its last beat');
  m.t = 1 - BEAT * 0.5; P.warn(m); P.warn(m);
  assert.equal(ticksOf(), 1, 'once');
  const soft = { ...m, dmg: 10, ticked: false };
  P.warn(soft);
  assert.equal(ticksOf(), 1, 'nothing for a mark that only stings');
  p.x = 20;
  const far = { ...m, ticked: false };
  P.warn(far);
  assert.equal(ticksOf(), 1, 'nothing for one you\'re nowhere near');
});

// ---- what the blows look like ------------------------------------------------------------------------------------------
test('a bar\'s pale ghost holds a moment where the life was, then catches up', () => {
  const out = [0, 0];
  let g = 1, hold = 0;
  [g, hold] = ghostStep(g, 0.6, hold, 0.016, out);
  assert.ok(g === 1 && hold > 0, 'held at first');
  for (let i = 0; i < 200; i++) [g, hold] = ghostStep(g, 0.6, hold, 0.016, out);
  assert.ok(Math.abs(g - 0.6) < 0.01, `caught up: ${g}`);
  [g] = ghostStep(g, 0.9, 0, 0.016, out);
  assert.equal(g, 0.9, 'healing is never behind');
});

test('numbers fan out: each drifts the other way from the last', () => {
  for (let n = 0; n < 20; n++) {
    assert.ok(Math.sign(driftOf(n)) !== Math.sign(driftOf(n + 1)));
    assert.ok(Math.abs(driftOf(n)) >= 30 && Math.abs(driftOf(n)) <= 70);
  }
});

// ---- the V and T rule, kept by the new lights ------------------------------------------------------------------------
test('Velscour\'s ground is his church and the east, so the gold and the blue go plain there', () => {
  const B = CHURCH_BOUNDS;
  assert.ok(velscourGround((B.x0 + B.x1) / 2, (B.z0 + B.z1) / 2), 'the church');
  assert.ok(velscourGround(9640, -380), 'the Cinder Quarter of Phobos');
  assert.ok(!velscourGround(0, 0), 'Bellmourn is not');
  assert.ok(!velscourGround(6400, 6500), 'nor the Elder Gods\' rift');
});

// ---- the loot -----------------------------------------------------------------------------------------------------------
test('every legendary staff fires a grander shot of its own, and a Warrens boss pays like one', () => {
  for (const s of STAFFS2.filter((q) => q.tier === 4)) assert.ok(STAFF_GRAND[s.id], `${s.id} has its grand shot`);
  assert.equal(XP_OF[20], 650);
  assert.equal(XP_OF[21], 1400);
});

// You at (0, 0, -d) looking down +z at a chest's height; thin bodies (a tenth of a metre about) where they're put.
function aimAt(bodies, d = 6, touch = false) {
  const foes = bodies.map(([x, z, o], i) => ({ id: i, kind: 5, x, y: 0, z: -d + z, hp: 500, maxHp: 500, dead: false, hostile: true, opts: { radius: 0.1, height: 2 }, ...o }));
  const sim = {
    time: 5, tick: 0, foes, knights: foes, touchAssist: touch,
    player: { x: 0, y: 0, z: -d, yaw: 0, pitch: Math.atan2(1.2 - EYE, d) },
    world: { height: () => 0, sees: () => true, rayBoxes: () => -1 },
  };
  const out = [0, 0, 0], k = new Casting(null).aim(sim, 90, out, true);
  return { k, out, foes };
}

test('aim assist: a staff\'s shot finds a hostile body by the crosshair, never a calm one, never past REACH', () => {
  assert.ok(AIM_DESK < AIM_TOUCH && Math.abs(AIM_DESK - 3.5 * Math.PI / 180) < 1e-9 && Math.abs(AIM_TOUCH - 5.5 * Math.PI / 180) < 1e-9);
  // (0.3 m off at 6 m: about 2.9 degrees, the crosshair's ray clear of it.)
  let r = aimAt([[0.3, 6]]);
  assert.equal(r.k, r.foes[0], 'within the cone: found');
  assert.ok(Math.abs(r.out[0] - 0.3) < 1e-9 && Math.abs(r.out[1] - 1.2) < 1e-9, 'at its chest');
  r = aimAt([[0.3, 6, { hostile: false }]]);
  assert.equal(r.k, null, 'what hasn\'t turned on you is never sought out: a sleeping jelly stays asleep');
  r = aimAt([[0.3, 6, { aggro: false }]]);
  assert.equal(r.k, null, 'nor what is hostile by nature but hasn\'t yet noticed you (a calm jelly, a monster asleep)');
  assert.equal(aimAt([[0.3, 6, { aggro: true }]]).k?.id, 0);
  // (0.5 m off: about 4.8 degrees. Past a desk's cone, inside a thumb's.)
  assert.equal(aimAt([[0.5, 6]]).k, null);
  const t = aimAt([[0.5, 6]], 6, true);
  assert.equal(t.k, t.foes[0], 'a touch screen is kinder');
  // (The same angle, twice as far: past REACH.)
  assert.ok(12 > REACH);
  assert.equal(aimAt([[0.6, 12]], 12).k, null, 'nothing past REACH is snapped to');
});

test('aim assist never takes the shot off a body the crosshair is on', () => {
  // A broad one the ray runs into (its middle 7.6 degrees off), and a thin one nearer the crosshair's middle (3.4 degrees)
  // that the ray misses: the broad one is what's hit.
  const r = aimAt([[0.8, 6, { opts: { radius: 1, height: 2 } }], [-0.3, 5]]);
  assert.equal(r.k, r.foes[0]);
  assert.ok(Math.abs(r.out[0]) < 1e-9, 'where the crosshair meets it, not its middle');
});
