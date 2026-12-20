// The other Tessariels, as bodies: AI adventurers living their own MMO in Bellmourn (see src/core/heroes.js for who they are
// and how to send them somewhere new). Each is a knight on the UAL skeleton (src/sim/knight.js does the layered animation,
// the hands and the ground) with a brain of its own: what to do with the day, who to do it with, and how its class fights.
//
// They are not in sim.knights, so nothing of the player's (spells, blows, loot) ever touches them. Monsters they strike
// turn on them (src/sim/foes.js). What they say is chosen on the render thread (src/ui/heroes.js) from the triggers they
// raise here as EV.HERO events: (slot, trigger, other slot, place, mob, extra).
import { CAUSES, CLASSES, MOVE_KEYS, DELVES, GESTURES, LONG_ROAD, MOBS, MOB_KEYS, PERSONAS, PLACES, PLACE_IDS, THE_FALL, ACTIVITIES, TRIG, TRIPO_MOB, WALK_ENDS, hourBand, placeOf, rng } from '../core/heroes.js';
import { C, C_HERO, C_PROPS, EV } from '../core/layout.js';
import { clamp, damp, mat4FromQT, quatAxisAngle, quatMul, quatNlerp, quatRotate, smoothstep, wrapAngle } from '../core/math.js';
import { floorAt, homeFloor, inPit } from '../core/interior.js';
import { ELEM, FX, FX_CARRIED, SHIELDS } from './spells.js';
export { SKILLS } from './heroskills.js';
import { DAWN_HOUR, DUSK_HOUR } from '../gfx/daylight.js';
import { Knight, S, matToQuat, norm, orth, cross, restHold, turn } from './knight.js';
import { stepStow } from '../core/stow.js';
import { Caster, Zombie } from './undead.js';
import { townDist } from '../core/town.js';
import { nearestRoad, overLand } from '../core/roads.js';
import { inChurch } from '../core/church.js';

import { Crab } from './crab.js';
import { Gravehart } from './gravehart.js';
import { Hydra } from './hydra.js';
import { FieldCreature } from './field-creature.js';
import { Pose, solveFK } from './anim.js';
import { CLIP_HANDS, drift, follow, handState, mixShape, setShape } from './herohands.js';
import { struck } from './ragdoll.js';
import { BROKER_SPOTS, PORTAL, delveAt, delveOf, inDungeon, roleOf } from '../core/dungeon.js';
import { foeOf } from './foes.js';
import { cleanLine } from './sight.js';
import { MORE_SKILLS, SKILLS, arrive, arrow3, castSkill, chooseSkill, classRoutine, cutArc, diveDraw, hammer3, install, pike3, pluckNote, shield3, rank, stepShotX, strumFx, tintOf } from './heroskills.js';

const STRING_ELEM = { gold: ELEM.LIGHT, azure: ELEM.FROST, emerald: ELEM.HEAL, violet: ELEM.ARCANE, crimson: ELEM.DRAIN, silver: ELEM.SPIRIT, ember: ELEM.FIRE, rose: ELEM.STORM };
const GAP = 1.2;                 // hips to hips, hero to anything
const BK_Q = new Float32Array(4), BK_O = new Float32Array(3), BK_Y = new Float32Array(3), BK_Z = new Float32Array(3), BK_V = new Float32Array(3);
const UP3 = new Float32Array([0, 1, 0]), FWD3 = new Float32Array([0, 0, 1]), RIGHT3 = new Float32Array([1, 0, 0]), BK_X = new Float32Array(3);
const PR_R = new Float32Array(4), PR_T = new Float32Array(3), PR_A = new Float32Array(8);
// How much nearer than its mark (Rig.backProbes face: just inside the painted face) a probe of the cloak may come.
const PROBE_KEEP = 0;
// The most the cloak swings it out (radians): past that, in the heaviest blows, a little of the cloak goes under its foot
// rather than the shield standing out from his back like a door.
const BACK_PROBE_MAX = 0.35;
// One probe of the cloak (Rig.backProbes), where the GPU puts it this frame: its joints blended as dual quaternions, as
// src/gfx/shaders.js skins the body.
function skinProbe(out, P, i, wq, wt, rig) {
  const A = PR_A; A.fill(0);
  let rx = 0, ry = 0, rz = 0, rw = 0, first = true;
  for (let k = 0; k < 4; k++) {
    const w = P.w[i * 4 + k];
    if (!(w > 0)) continue;
    const j = P.j[i * 4 + k];
    quatMul(PR_R, 0, wq, j * 4, rig.ibQ, j * 4);
    quatRotate(PR_T, 0, wq, j * 4, rig.ibT, j * 3);
    const tx = PR_T[0] + wt[j * 3], ty = PR_T[1] + wt[j * 3 + 1], tz = PR_T[2] + wt[j * 3 + 2];
    const x = PR_R[0], y = PR_R[1], z = PR_R[2], q = PR_R[3];
    let s = w;
    if (first) { rx = x; ry = y; rz = z; rw = q; first = false; } else if (rx * x + ry * y + rz * z + rw * q < 0) s = -w;
    A[0] += s * x; A[1] += s * y; A[2] += s * z; A[3] += s * q;
    A[4] += s * 0.5 * (tx * q + ty * z - tz * y); A[5] += s * 0.5 * (-tx * z + ty * q + tz * x);
    A[6] += s * 0.5 * (tx * y - ty * x + tz * q); A[7] += s * -0.5 * (tx * x + ty * y + tz * z);
  }
  const L = Math.hypot(A[0], A[1], A[2], A[3]) || 1;
  for (let k = 0; k < 8; k++) A[k] /= L;
  quatRotate(out, 0, A, 0, P.p, i * 3);
  const x = A[0], y = A[1], z = A[2], q = A[3], dx = A[4], dy = A[5], dz = A[6], dw = A[7];
  out[0] += 2 * (-dw * x + dx * q - dy * z + dz * y);
  out[1] += 2 * (-dw * y + dx * z + dy * q - dz * x);
  out[2] += 2 * (-dw * z - dx * y + dy * x + dz * q);
  return out;
}
const VIEW = 170;                // past this from the player a hero isn't drawn, and only thinks
const RESPAWN = [150, 300];      // seconds before something a hero killed stands again, MMO-style
// The others met on the roads (HeroWorld.stepPassers): seconds before the first and between them; how many out on the
// road near you at once; how near a road you must be; not within this of the town; and how they're met: coming toward
// you, overtaking you, or stopped by the road (the rest).
const PASS = { first: [25, 50], every: [55, 95], out: 5, onRoad: 40, town: 260, toward: 0.5, overtake: 0.25 };
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
// Gestures the whole body makes: never begun on the move, and stopped if the hero sets off.
const WHOLE_BODY = new Set(['dance', 'sit', 'kneel', 'bow', 'hug', 'defeat', 'cry', 'warm', 'sing']);

// What a monster is, to a hero.
export function mobKind(m) {
  if (m instanceof Hydra) return 'hydra';
  if (m instanceof Gravehart) return 'gravehart';
  if (m instanceof Crab) return 'crab';
  // (A Tripo monster, src/sim/tripo.js, has its meta: the heroes know the werewolf by name, the rest as monsters.)
  if (m instanceof FieldCreature) return m.opts.name === 'WEREWOLF' ? 'werewolf' : m.meta ? TRIPO_MOB[m.meta.group] || null : 'mouth';
  if (m instanceof Caster) return m.opts.role === 'wizard' ? 'wizard' : m.opts.role;
  if (m instanceof Zombie) return m.opts.model === 'zombie_ogre' ? 'ogre' : m.champion ? 'champion' : 'zombie';
  if (m instanceof Knight) return m.opts.suit === 'knight' ? 'sentry' : 'black_knight';
  return null;
}

// Standing, outdoors, and something a hero can reach.
// (Indoors is Velscour's church and what lies under it, and the houses: the other Tessariels keep out of those. Your own
// party goes down with you, though, and what's on a floor of the church is theirs to fight while you and they are in it:
// `below`, set each tick by HeroWorld.stepCompany. They used to walk the catacombs at your heels and never lift a hand.)
let below = false;
const outdoors = (m) => floorAt(m.x, m.z) === null;
export function fightable(m) {
  if (!m || m.dead || m.dormant || m.hp <= 0 || m instanceof Hydra || m instanceof Hero) return false;
  if (m instanceof Knight) return m.kind === 0;
  return (outdoors(m) || (below && inChurch(m.x, m.y + 1, m.z))) && !inPit(m.x, m.z);
}

// (A Tripo monster has its own girth: a dragon's is far past a goblin's.)
export const radiusOf = (m) => (m instanceof Gravehart ? 2.2 : m instanceof FieldCreature ? Math.max(0.6, m.meta ? m.opts.radius * 1.2 : 1) : m.scale > 1.2 ? 1 : m instanceof Crab ? 1.4 : 0.5);

// ---- class moves ----------------------------------------------------------------------------------------------------
// clip: from the heroes' bank. hit: when in the clip it lands (fractions). dmg: before level. reach: past the hips.
const BLOWS = {
  // (A great mace is swung in both hands, its own way (maul: MAUL_SWINGS): the clips are for the feet and the hips under it.
  // Struck as the head comes through: 0.28 of the overhead, 0.47 of the cleave, 0.52 of the rising blow.)
  two_hand: [{ clip: 'Sword_Attack', rate: 0.95, hit: [0.28], dmg: 16, reach: 2.4, end: 0.55, soft: 0.6, maul: 'smash' }, { clip: 'Sword_Regular_B', rate: 0.7, hit: [0.47], dmg: 15, reach: 2.3, soft: 0.55, maul: 'cleave' }, { clip: 'Sword_Regular_A', rate: 0.62, hit: [0.52], dmg: 14, reach: 2.4, soft: 0.55, maul: 'rise' }],
  // (A mace and board: brought down from over his head, and cut down across from over his shoulder, the board kept square
  // before him through both; the sword-dancer's spinning pair turned him right round, the board face down or behind him.)
  sword_board: [{ clip: 'L_Chop', rate: 1.5, hit: [0.5], dmg: 10, reach: 2.1, end: 0.78, arc: 'chop' }, { clip: 'LP_Overhand_cleaver_downward_ch', rate: 1.9, hit: [0.27], dmg: 10, reach: 2.1, end: 0.45, arc: 'cut' }, { clip: 'L_ShieldJab', rate: 1.1, hit: [0.55], dmg: 6, reach: 1.5, knock: 4, arc: 'bash' }],
  // (A lance or a spear goes in point first: a straight arm down the line, the body behind it. THRUST below.)
  lance: [{ clip: 'Punch_Cross', rate: 1.15, hit: [0.42], dmg: 14, reach: 3.1, thrust: true }, { clip: 'L_ShieldJab', rate: 1.75, from: 0.25, hit: [0.55], dmg: 7, reach: 1.9, knock: 5, shove: 1.7 }, { clip: 'Punch_Cross', rate: 1.35, hit: [0.42], dmg: 11, reach: 2.9, thrust: true }],
  // (Knives cut: slashes, a hook from the off hand, an overhand rip. Not a fist held out over its head.)
  daggers: [{ clip: 'Sword_Regular_A', rate: 1.5, hit: [0.55], dmg: 6, reach: 1.5, end: 0.8 }, { clip: 'Sword_Regular_B', rate: 1.5, hit: [0.48], dmg: 7, reach: 1.5, end: 0.8 }, { clip: 'Melee_Hook', rate: 1.1, hit: [0.5], dmg: 8, reach: 1.4 }],
  // (A spear's in both hands: thrusts, and its head swept across before him. sweep: the turn of its point through the clip.)
  spear: [{ clip: 'Punch_Cross', rate: 1.2, hit: [0.42], dmg: 13, reach: 2.9, thrust: true }, { clip: 'Sword_Regular_B', rate: 1.0, hit: [0.48], dmg: 12, reach: 2.4, sweep: (f) => -0.95 + 1.9 * ease((f - 0.3) / 0.3), end: 0.85, soft: 0.5 }, { clip: 'Punch_Cross', rate: 1.5, hit: [0.42], dmg: 9, reach: 2.6, thrust: true }],
  boomerang: [{ clip: 'Punch_Jab', rate: 1.15, hit: [0.4], dmg: 6, reach: 1.4 }, { clip: 'L_SnapKick', rate: 1.1, hit: [0.6], dmg: 6, reach: 1.6, knock: 5 }],
  blade: [{ clip: 'Sword_Regular_A', rate: 0.85, hit: [0.55], dmg: 9, reach: 2.0 }, { clip: 'Sword_Regular_B', rate: 0.85, hit: [0.48], dmg: 9, reach: 1.9 }, { clip: 'L_Slash', rate: 1.1, hit: [0.65], dmg: 10, reach: 2.0 }],
  bow: [{ clip: 'L_SnapKick', rate: 1.1, hit: [0.6], dmg: 5, reach: 1.6, knock: 6 }],
  ninja: [{ clip: 'L_SnapKick', rate: 1.15, hit: [0.6], dmg: 8, reach: 1.7, knock: 4 }, { clip: 'Sword_Regular_A', rate: 1.6, hit: [0.55], dmg: 6, reach: 1.5, end: 0.8 }, { clip: 'Sword_Regular_B', rate: 1.6, hit: [0.48], dmg: 7, reach: 1.5, end: 0.8 }, { clip: 'LP_front_kick_01', rate: 1.1, hit: [0.45], dmg: 8, reach: 1.7 }],
};

// A great mace in both hands (Hero.lanceHold, poseLance): the right fist up the haft, the left below it near the butt, as a
// right-handed man holds a long haft. Each key: p, how far into the swing (0 the start, 1 the blow, 2 the end: from the
// guard, round, and back to it); e, how it comes to the key (io: eased both ends; in: faster as it comes, into a blow;
// out: slowing as it comes, to the top of a lift or the end of a follow-through); h, the right wrist from its shoulder;
// a, the haft from the right fist toward the head; pr, pl, where each elbow points: all [forward, to his right, down for
// h and up for the rest] in a 1.8 m body's metres. tw: the shoulders round to his left; ln: the body forward; g: the left
// fist along the haft from the right (toward the butt).
const MAUL_GUARD = { h: [0.26, -0.12, 0.3], a: [0.74, -0.14, 0.66], tw: -0.18, ln: 0.04, pr: [-0.8, 0.45, -0.5], pl: [-0.35, -0.55, -0.75], g: -0.13 };
const MAUL_SWINGS = {
  // Overhead: lifted over the right shoulder, the head dropped behind it, then over the top and down through the line.
  smash: [
    // (The lift goes up past his right ear, the fists a forearm before the helm and then over it: stood upright a hand
    // before his chest the haft crossed the visor, and the blow had no load to it, the critics' second review, 2026-11-20.)
    { p: 0.45, e: 'io', h: [0.31, 0.08, -0.02], a: [0.12, 0.22, 0.97], tw: -0.3, ln: -0.04, pr: [0.1, 0.8, -0.3], pl: [0.3, -0.5, -0.6], g: -0.12 },
    { p: 0.8, e: 'out', h: [0.1, 0.1, -0.36], a: [-0.74, 0.2, 0.64], tw: -0.4, ln: -0.16, pr: [0.35, 0.85, 0.3], pl: [0.6, -0.45, -0.2], g: -0.11 },
    { p: 1, e: 'in', h: [0.34, -0.16, 0.2], a: [0.95, -0.08, -0.25], tw: 0.18, ln: 0.28, pr: [-0.2, 0.55, -0.8], pl: [-0.1, -0.6, -0.8], g: -0.11 },
    { p: 1.35, e: 'out', h: [0.28, -0.2, 0.26], a: [0.75, -0.15, -0.62], tw: 0.22, ln: 0.32, pr: [-0.4, 0.5, -0.75], pl: [-0.2, -0.6, -0.75], g: -0.11 },
  ],
  // A cleave: up behind the right ear, then down across him from high right to low left, the shoulders round after it.
  cleave: [
    { p: 0.75, e: 'out', h: [-0.02, 0.16, -0.08], a: [-0.45, 0.55, 0.7], tw: -0.55, ln: -0.08, pr: [0.1, 0.9, 0.2], pl: [0.55, -0.3, -0.5], g: -0.11 },
    { p: 1, e: 'in', h: [0.32, -0.2, 0.2], a: [0.82, -0.45, -0.35], tw: 0.35, ln: 0.25, pr: [-0.3, 0.6, -0.75], pl: [-0.2, -0.6, -0.75], g: -0.11 },
    { p: 1.4, e: 'out', h: [0.18, -0.3, 0.26], a: [0.15, -0.85, -0.5], tw: 0.55, ln: 0.28, pr: [-0.5, 0.5, -0.7], pl: [-0.5, -0.3, -0.8], g: -0.11 },
  ],
  // Rising: the head dropped low behind his right hip, the shoulders wound round after it; then up under the guard to the
  // chin, the hips first, and on over his left shoulder.
  rise: [
    { p: 0.75, e: 'out', h: [0.1, 0.06, 0.3], a: [-0.55, 0.58, -0.5], tw: -0.45, ln: 0.15, pr: [-0.3, 0.8, -0.5], pl: [0.1, -0.7, -0.6], g: -0.11 },
    { p: 1, e: 'in', h: [0.3, -0.14, 0.22], a: [0.75, -0.25, 0.6], tw: 0.15, ln: 0.08, pr: [-0.3, 0.7, -0.65], pl: [-0.2, -0.6, -0.75], g: -0.11 },
    { p: 1.4, e: 'out', h: [0.12, -0.34, -0.02], a: [-0.25, -0.6, 0.75], tw: 0.5, ln: -0.1, pr: [0.2, 0.6, -0.4], pl: [-0.3, -0.8, -0.3], g: -0.11 },
  ],
};
// A mace and board's blows, the arm that strikes: where its wrist is from its own shoulder through the blow ([forward, to
// that side, up], a 1.8 m body's metres), p as a maul's keys (0 the start, 1 the blow, 2 the end), e how it comes to the
// key, pole where the elbow points, tw the shoulders round toward that arm's side. The clips under them (L_Chop, the
// cleaver, L_ShieldJab) held the mace hand out at shoulder height for half the blow and dropped it in a frame, and the
// board's jab hardly left his chest (the critics, rounds 2 to 4): here the chop is lifted over and behind his head and
// brought down through the line, the cut comes from over his shoulder down across him, and the board is drawn back to
// his ribs and driven out to a straight arm with his shoulders behind it.
const PAULDRON_FROM = -0.2;   // radians above level from which a pauldron stops following its arm all the way
const PAULDRON_HOLD = 0.62;   // and how much of the arm's rise past that it's held back
const BOARD_ARCS = {
  chop: { side: 'r', keys: [
    { p: 0.3, e: 'io', h: [0.12, 0.16, 0.2], pole: [-0.2, 0.8, -0.5], tw: -0.1 },
    { p: 0.72, e: 'out', h: [-0.1, 0.12, 0.44], pole: [0.3, 0.9, 0.2], tw: -0.3 },
    { p: 1, e: 'in', h: [0.56, 0.0, 0.02], pole: [-0.2, 0.6, -0.8], tw: 0.28 },
    { p: 1.4, e: 'out', h: [0.42, -0.06, -0.3], pole: [-0.4, 0.5, -0.7], tw: 0.34 }] },
  cut: { side: 'r', keys: [
    { p: 0.6, e: 'out', h: [-0.06, 0.26, 0.34], pole: [0.2, 0.95, 0.1], tw: -0.38 },
    { p: 1, e: 'in', h: [0.5, -0.1, 0.0], pole: [-0.2, 0.6, -0.8], tw: 0.3 },
    { p: 1.45, e: 'out', h: [0.28, -0.34, -0.28], pole: [-0.5, 0.4, -0.7], tw: 0.5 }] },
  bash: { side: 'l', keys: [
    { p: 0.6, e: 'out', h: [0.08, 0.1, -0.06], pole: [-0.8, 0.6, -0.3], tw: -0.32 },
    { p: 1, e: 'in', h: [0.6, -0.04, 0.03], pole: [-0.3, 0.7, -0.6], tw: 0.36 },
    { p: 1.35, e: 'out', h: [0.5, -0.02, 0.0], pole: [-0.3, 0.7, -0.6], tw: 0.3 }] },
};

// Driven into the ground at his feet (a paladin's consecration): up over his shoulder as for the overhead, and down,
// the head into the earth a stride before him, the body bowed over it, and held there.
MAUL_SWINGS.ground = [
  { p: 0.45, e: 'io', h: [0.31, 0.08, -0.02], a: [0.12, 0.22, 0.97], tw: -0.3, ln: -0.04, pr: [0.1, 0.8, -0.3], pl: [0.3, -0.5, -0.6], g: -0.12 },
  { p: 0.8, e: 'out', h: [0.1, 0.1, -0.36], a: [-0.74, 0.2, 0.64], tw: -0.4, ln: -0.16, pr: [0.35, 0.85, 0.3], pl: [0.6, -0.45, -0.2], g: -0.11 },
  { p: 1, e: 'in', h: [0.3, -0.15, 0.27], a: [0.55, -0.08, -0.83], tw: 0.1, ln: 0.3, pr: [-0.3, 0.55, -0.75], pl: [-0.2, -0.6, -0.75], g: -0.11 },
  { p: 1.5, e: 'out', h: [0.29, -0.15, 0.29], a: [0.52, -0.08, -0.85], tw: 0.1, ln: 0.32, pr: [-0.3, 0.55, -0.75], pl: [-0.2, -0.6, -0.75], g: -0.11 },
];
for (const k in MAUL_SWINGS) MAUL_SWINGS[k] = [{ p: 0, ...MAUL_GUARD }, ...MAUL_SWINGS[k], { p: 2, e: 'io', ...MAUL_GUARD }];
// A maul held one way for as long as a move asks (eased in and out of it, whatever the clip's doing): sky, held up to the
// heavens in both hands for the light to come out of it; level, levelled at the foe for a beam down it; charge, carried
// before him as he runs at them, head up; present, stood upright before his face, as a paladin's salute, for a prayer.
const MAUL_HELD = {
  sky: { h: [0.08, -0.12, -0.28], a: [0.12, -0.08, 0.99], tw: -0.1, ln: -0.08, pr: [0.1, 0.9, -0.1], pl: [0.1, -0.9, -0.2], g: -0.13 },
  level: { h: [0.3, -0.14, 0.24], a: [0.98, -0.12, 0.12], tw: 0, ln: 0.12, pr: [-0.5, 0.6, -0.6], pl: [-0.3, -0.6, -0.75], g: -0.15 },
  charge: { h: [0.26, -0.12, 0.32], a: [0.9, -0.1, 0.42], tw: -0.12, ln: 0.18, pr: [-0.6, 0.5, -0.6], pl: [-0.3, -0.6, -0.75], g: -0.15 },
  present: { h: [0.37, -0.17, 0.2], a: [0.34, -0.05, 0.94], tw: -0.05, ln: 0.02, pr: [-0.5, 0.6, -0.6], pl: [-0.3, -0.6, -0.75], g: -0.12 },
};
// A maul's held way (MAUL_HELD) over where it is, k of the way.
function maulMix(o, H, k) {
  for (let j = 0; j < 3; j++) { o.h[j] += (H.h[j] - o.h[j]) * k; o.pr[j] += (H.pr[j] - o.pr[j]) * k; o.pl[j] += (H.pl[j] - o.pl[j]) * k; }
  o.tw += (H.tw - o.tw) * k; o.ln += (H.ln - o.ln) * k; o.g += (H.g - o.g) * k;
  const b = norm(H.a), d = clamp(o.a[0] * b[0] + o.a[1] * b[1] + o.a[2] * b[2], -0.9999, 1), w = Math.acos(d), sw = Math.sin(w);
  const ka = sw < 1e-4 ? 1 - k : Math.sin((1 - k) * w) / sw, kb = sw < 1e-4 ? k : Math.sin(k * w) / sw;
  for (let j = 0; j < 3; j++) o.a[j] = o.a[j] * ka + b[j] * kb;
}
// Where a maul is p into a swing (null: the guard), into o.
function maulKey(o, keys, p) {
  const K = keys || [{ p: 0, ...MAUL_GUARD }, { p: 2, ...MAUL_GUARD }];
  let i = 1;
  while (i < K.length - 1 && K[i].p < p) i++;
  const A = K[i - 1], B = K[i], t = clamp((p - A.p) / Math.max(1e-4, B.p - A.p), 0, 1);
  const k = B.e === 'in' ? t * t : B.e === 'out' ? 1 - (1 - t) * (1 - t) : ease(t);
  for (let j = 0; j < 3; j++) { o.h[j] = A.h[j] + (B.h[j] - A.h[j]) * k; o.pr[j] = A.pr[j] + (B.pr[j] - A.pr[j]) * k; o.pl[j] = A.pl[j] + (B.pl[j] - A.pl[j]) * k; }
  o.tw = A.tw + (B.tw - A.tw) * k; o.ln = A.ln + (B.ln - A.ln) * k; o.g = A.g + (B.g - A.g) * k;
  // (The haft round the arc between them, not straight across it: a swing's head travels.)
  const a = norm(A.a), b = norm(B.a), d = clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -0.9999, 1), w = Math.acos(d), sw = Math.sin(w);
  const ka = sw < 1e-4 ? 1 - k : Math.sin((1 - k) * w) / sw, kb = sw < 1e-4 ? k : Math.sin(k * w) / sw;
  for (let j = 0; j < 3; j++) o.a[j] = a[j] * ka + b[j] * kb;
  return o;
}

// What a class's ordinary blows are called, for the words (class_skill).
const BLOW_MOVE = { lancer: 'lance_thrust', archer: 'aimed_shot', rogue: 'flurry', ninja: 'ninja_flurry', dragoon: 'spear_combo', boomerang: 'throw', paladin: null, bard: null };

// Each class's special moves: how often, and what they need. The words name them by these keys (class_skill, extra).
// The first one ready that fits is used, so each list runs in order of what the class reaches for first. They follow how
// the classes play in Velscour (the isometric game): the paladin's hammers spiral round him as his main attack, the
// dragoon leaps again and again and then plants a ring of spears, the archer keeps her distance and rains arrows.
// crowd: that many standing near the foe (orUndead: or the foe is one of the dead). after: only once the class's
// rhythm says so (the dragoon's barrage, after so many leaps).
// Leaps and dashes: how a class flies at its foe (see Hero.leap). T: seconds in the air. apex: metres up. r: the landing's reach.
const LEAPS = {
  jump: { T: 0.66, apex: 1.9, r: 2, dmg: 14, elem: ELEM.SPIRIT, lance: true, snap: true, air: 'NinjaJump_Idle_Loop', draw: diveDraw(ELEM.SPIRIT) },
  leaping_kick: { T: 0.6, apex: 2.2, r: 2.7, dmg: 12, elem: ELEM.SPIRIT, air: 'LP_front_kick_02', airRate: 1.6 },
};
const BLEED = 3;                 // seconds a bleeding cut runs, at 30% of the blow each second (Velscour's)
// Who goes round behind what someone else is holding (a knife in the back counts nearly double: backstab).
const FLANKERS = new Set(['rogue', 'ninja']);
// What needs a clear line to its foe, past its own reach: anything shot, thrown, charged or leapt. (The rest is done where it stands.)
// How big the heroes' shields and boards are drawn: a little over the models' own size.
const HERO_SHIELD = 1.15;
// What's too long for the hip, and goes on the back when it's put away (src/core/stow.js).
const LONG_ARMS = new Set(['spear', 'lance', 'pike', 'maul', 'bow', 'staff', 'halberd', 'greatsword', 'great_mace']);
// A lancer's run: how fast, how fast his legs go round, and the moment he's set before it.
export const RUSH_V = 11, RUSH_RATE = 1.55, RUSH_SET = 0.14;
// Clips in which the board does something of its own (a bash, a wall, a throw's catch): the lancer's hold leaves that arm to them.
const BOARD_CLIPS = new Set(['L_ShieldJab', 'L_ShieldCross', 'Shield_OneShot', 'Shield_Dash', 'Sword_Block', 'Idle_Shield_Break']);
// Clips whose lunge ends with the body all but on the ground, and how much of them is used: plate doesn't lie down to strike.
const SOFT_CLIPS = { Sword_Regular_C: 0.55, OverhandThrow: 0.75, L_ShieldJab: 0.6, L_Slash: 0.7, Sword_Attack: 0.8 };
// Whose hands their own hold shuts (lanceHold).
const HOLD_STYLES = new Set(['lance', 'spear', 'two_hand']);
// On the board (Hero.boardFight): how fast the heading may turn (rad/s), and how far a rider beside you carves off your way
// to reach their place (rad).
const BOARD_TURN = 2.6, BOARD_OFF = 0.45;
// The most a rider does on it (m/s): a little past your own most (src/sim/surf.js VMAX), to catch up to you from behind.
const BOARD_TOP = 34;
// How hard a rider can slow themselves on it, and gather speed, beyond what the slope does (m/s/s): a heel dragged, a pump.
// (Your own heel, S, is 5: brake harder than they can and they come by you. src/sim/surf.js BRAKE.)
const BOARD_CTL = [3.5, 3];
// The most a rider is pushed aside by what it meets, however deep in it was (m/s): a sidestep, not a pop (updateFreeSurf).
const BOARD_SHOVE = 7;
// Getting on: how long the hop up onto it takes, and how high it goes (s, m). The turn side on to it is eased over about the same.
const BOARD_HOP = 0.32, BOARD_HOP_UP = 0.28, BOARD_RIDE_Y = 0.26;
// How a rider stands on the board (Hero.poseRide), in a 1.8 m body's metres and in radians. stance: the feet apart down its
// length; toes: how far the feet are toward the toes' edge from its middle; top: its top under the boots, from where he rides
// (Hero.y); drop: how far down into the knees; over: the hips out over the toes; bend: forward at the waist; head: how much of
// the bend the head takes back up, to keep the eyes on the way; chest, look: the chest, and the head on from it, turned down
// the line to the nose; toeF, toeB: the front foot turned toward the nose, the back one a little toward the tail. armF, armB:
// each hand from its shoulder, [out along the board its own way, toward the toes, up]: the leading one out over the nose,
// the trailing one back over the tail, both a little low, for balance.
const RIDE = { stance: 0.62, toes: 0.03, top: -0.06, drop: 0.15, over: 0.04, bend: 0.2, head: 0.7, chest: 0.42, look: 0.55, toeF: 0.32, toeB: 0.1,
  armF: [0.36, 0.2, -0.24], armB: [0.32, 0.06, -0.32] };
// And what each class does from it, to what's between near and far metres off (to its edge): every few seconds (cd), with
// the arms alone. inHand: the bow or the rang has to be out first. Long reach for all: a paladin's hammer of light, a
// lancer's spear of light, a dragoon's spiralling lance, the archer's arrows, a ninja's stars, a rogue's steel stars, a
// boomerang knight's rang, a bard's note.
const BOARD_SHOTS = {
  paladin: { near: 3, far: 16, cd: [2.2, 3.4], fire: (h, sim, m) => castSkill(h, sim, 'hammer_throw', m) },
  lancer: { near: 4, far: 18, cd: [2.4, 3.6], fire: (h, sim, m) => castSkill(h, sim, 'sunspear', m) },
  dragoon: { near: 3, far: 16, cd: [2.2, 3.4], fire: (h, sim, m) => castSkill(h, sim, 'spiral_lance', m) },
  archer: { near: 3, far: 24, cd: [1.1, 1.9], inHand: true, fire: (h, sim, m) => h.shoot(sim, m) },
  ninja: { near: 3, far: 16, cd: [1.4, 2.4], fire: (h, sim, m) => castSkill(h, sim, pick(['throwing_stars', 'fire_star', 'frost_star', 'storm_star']), m) },
  rogue: { near: 3, far: 14, cd: [1.6, 2.6], fire: (h, sim, m) => castSkill(h, sim, 'throwing_stars', m) },
  boomerang: { near: 2.5, far: 10, cd: [1.4, 2.2], inHand: true, fire: (h, sim, m) => h.throwBoomerang(sim, m, h.flight?.length ? 1 : 0) },
  bard: { near: 3, far: 14, cd: [1.4, 2.2], fire: (h, sim, m) => h.pluck(sim, m, true) },
};
// A lance at ease (Hero.carryAim, poseLance), in a 1.8 m body's metres, as [forward, to his right, up]. ground: standing,
// where its butt rests by his right foot and where his hand is on the shaft (up: from the ground). slope: walking, his fist
// from his shoulder ([forward, right, down]), the way the lance lies from it back over that shoulder, and how far from
// its butt his hand is.
const CARRY = {
  ground: { butt: [0.25, 0.35], fist: [0.17, 0.28, 1.24] },
  slope: { fist: [0.3, 0.05, 0.37], aim: norm([-0.3, 0.05, 0.5]), hand: 0.14 },
};
// A lance kept under the board on his back (Hero.lanceSlot): the way it lies (at rest, [to his left, up, forward]: its point
// to his right, and back off his head), how far inside the board's face its bell comes, how far off the ground its butt is
// kept (in a 1.8 m body's metres), and the most its bell is below the board's middle (for the board's narrower foot), and
// below the board's top (for the taper above it), in metres of board.
const LANCE_BACK = { way: norm([-0.26, 0.96, -0.1]), inside: 0.015, butt: 0.45, low: 0.2, taper: 0.35 };
// The whole body's lean from the ground up, the player's own (src/sim/playerbody.js LEAN): by how fast the hero gains or
// loses pace, and by how fast he turns at the pace he's going (rad).
const HERO_LEAN = { gain: 0.016, fwd: 0.15, back: 0.1, turn: 0.0045, bank: 0.15 };
// What a lancer puts his lance on his back for: what wants both hands, or the whole body.
const AWAY_GESTURES = new Set(['dance', 'sit', 'kneel', 'bow', 'hug', 'defeat', 'cry', 'warm', 'sing', 'clap', 'cheer', 'fold', 'flex', 'scared', 'review']);
// How ready each class is to run on ahead of you on the road (HeroWorld.heel): the light-footed most, plate and the healer least.
const LEAD_EAGER = { rogue: 1.6, ninja: 1.6, archer: 1.4, boomerang: 1.3, dragoon: 1.2, lancer: 0.9, bard: 0.8, paladin: 0.6 };
const LINE_SKILLS = new Set(['hammer_throw', 'charge', 'volley', 'strafe', 'rain_of_arrows', 'throwing_stars', 'shadow_step', 'leaping_kick', 'jump', 'double_throw', 'vanish']);

// ---- the body -------------------------------------------------------------------------------------------------------

// The most a hired hero's book and gear can add to their blows, their mending and their life: past this they did the
// fighting for you, and the paladin kept everyone standing through anything (src/core/partytree.js, src/items/partygear.js).
const HERO_DMG_CAP = 1.5, HERO_GRACE_CAP = 0.6, HERO_HP_CAP = 1.5;

export class Hero extends Knight {
  constructor(slot, rig, bank, person, props) {
    const cls = CLASSES[person.cls];
    super(100 + slot, 1, rig, bank, { spawn: [-1.5 + Math.sin(slot) * 6, 4 + Math.cos(slot) * 6], yaw: slot, hp: cls.hp, style: 'silver', swordScale: 1, shieldScale: HERO_SHIELD, bladeLen: 1, walk: 1.4, hero: true });
    this.slot = slot; this.person = person; this.cls = cls; this.style = person.kit.style;
    this.bodyRadius = 0.42;
    this.propMatrices = new Float32Array(64);
    const P = (id) => (id ? { id, ...props[id] } : null);
    this.kitProps = props;   // (for gear that changes what's held: setKit)
    this.mainP = P(person.kit.main); this.offP = P(person.kit.off); this.backP = P(person.kit.back);
    this.shieldStyle = this.style === 'lance' || this.style === 'sword_board';
    this.stringElem = STRING_ELEM[person.kit.string] ?? ELEM.LIGHT;
    this.blows = this.style === 'daggers' && person.cls === 'ninja' ? BLOWS.ninja : BLOWS[this.style] || BLOWS.blade;
    this.skills = [...(SKILLS[person.cls] || []), ...(MORE_SKILLS[person.cls] || [])].map((s) => ({ ...s, t: rand(1, s.cd) }));
    this.lean = PERSONAS[person.persona] || PERSONAS.earnest;
    // The colour of the class: what its blows spark where they land.
    this.hitElem = { paladin: ELEM.LIGHT, lancer: ELEM.STORM, archer: this.stringElem, rogue: ELEM.DRAIN, ninja: ELEM.ARCANE, boomerang: ELEM.LIGHT, bard: ELEM.ARCANE }[person.cls] ?? tintOf({ person });
    this.r = rng(person.seed);
    // The left hand's grip, as the right's is for the sword: an item held in the left fist (a dagger, a boomerang).
    const grip = bank.grip.l;
    const frame = (y, z) => { const yy = norm(y), zz = norm(orth(z, yy)); return matToQuat(cross(yy, zz), yy, zz); };
    const k = grip.knuckles, f = grip.fingers;
    const len = Math.hypot(...rig.restT.subarray(rig.index.get('middle_01_l') * 3, rig.index.get('middle_01_l') * 3 + 3));
    this.offQ = new Float32Array(frame([k[0] * 0.95 + f[0] * 0.31, k[1] * 0.95 + f[1] * 0.31, k[2] * 0.95 + f[2] * 0.31], f));
    this.offT = new Float32Array([f[0] * len * 0.66 + grip.palm[0] * len * 0.3, f[1] * len * 0.66 + grip.palm[1] * len * 0.3, f[2] * len * 0.66 + grip.palm[2] * len * 0.3]);
    // Where the board rides on the back, found once on this body standing at rest, then kept by the chest.
    {
      const pose = new Pose(rig);
      pose.rot.set(rig.restR); pose.pelvis.set(bank.pelvisRest);
      bank.sample(bank.clips.Idle_Loop, 0, pose.rot, pose.pelvis);
      solveFK(pose, 0, 0, 0, 0, null, null);
      const j = this.J.spine3, sq = pose.wq.subarray(j * 4, j * 4 + 4), inv = [-sq[0], -sq[1], -sq[2], sq[3]];
      // The board: its back to his back, its face out behind him, standing up and a little leaned, slung low.
      const B = frame([0.12, 1, 0.05], [0, 0.1, 1]);
      this.backQ = new Float32Array(4); quatMul(this.backQ, 0, inv, 0, B, 0);
      const at = [0.08, pose.wt[j * 3 + 1] - 0.22 * rig.height / 1.8, -0.2 - (this.backP?.kind === 'tower' ? 0.04 : 0)];
      const d = [at[0] - pose.wt[j * 3], at[1] - pose.wt[j * 3 + 1], at[2] - pose.wt[j * 3 + 2]];
      this.backT = new Float32Array(3); quatRotate(this.backT, 0, inv, 0, d, 0);
      // What swings the shield out from its top strap as he moves (poseBack): his hips and his thighs, each where it lies
      // from the shield's face at rest. Nearer it than that, they push its foot out (the cloak under it rides with the
      // chest as the shield does: tools/heroes/backpin.py), so neither cuts through it.
      this.backRefs = null; this.backSwing = 0;
      if (this.backP) {
        const half = this.backP.half || [0.2, 0.42, 0.07];
        this.backTop = (this.backP.reach ?? half[1]) * HERO_SHIELD;
        const yv = [0, 0, 0], zv = [0, 0, 0];
        quatRotate(yv, 0, B, 0, [0, 1, 0], 0); quatRotate(zv, 0, B, 0, [0, 0, 1], 0);
        const ix = rig.index, w0 = pose.wt;
        this.backRefs = [['pelvis', 'pelvis', 0], ['thigh_l', 'calf_l', 0], ['thigh_r', 'calf_r', 0], ['thigh_l', 'calf_l', 0.45], ['thigh_r', 'calf_r', 0.45]]
          .filter(([a, b]) => ix.has(a) && ix.has(b))
          .map(([a, b, t]) => {
            const A = ix.get(a), C = ix.get(b), r = [0, 1, 2].map((k) => w0[A * 3 + k] + (w0[C * 3 + k] - w0[A * 3 + k]) * t - at[k]);
            return { a: A, b: C, t, depth: r[0] * zv[0] + r[1] * zv[1] + r[2] * zv[2] };
          });
      }
    }
    this.flight = null;     // a boomerang or a hammer on its way
    // Each finger's joints, knuckle to tip, for shutting a hand on what it holds (shutHand). A hero's hand at rest is the
    // open hand it was modelled as (tools/heroes/fingers.py binds the fingers to their joints; the clips' fingers are for
    // another hand), so its fingers are kept as they stand in the rig, and turned in from there.
    for (const j of this.fingerJoints) for (let k = 0; k < 4; k++) this.fist[j * 4 + k] = rig.restR[j * 4 + k];
    this.shutNow = { l: 0, r: 0 };
    // The hands' own work, done last (poseHands): every finger and the thumb by the shape the hand is after (herohands.js).
    // Each chain is its three joints and the tip past them (the tip moves with it, so the last joint's line is true).
    const chainOf = (f, sd) => [1, 2, 3, 4].map((n) => rig.index.get(n < 4 ? `${f}_0${n}_${sd}` : `${f}_04_leaf_${sd}`));
    this.handBits = Object.fromEntries(['l', 'r'].map((sd) => [sd, { f: ['index', 'middle', 'ring', 'pinky'].map((f) => chainOf(f, sd)), t: chainOf('thumb', sd) }]));
    for (const sd of ['l', 'r']) for (const ch of [...this.handBits[sd].f, this.handBits[sd].t]) if (ch[3] === undefined) ch.pop();
    this.hands = { l: handState(), r: handState() };
    // The joints of each arm, for the hands' own work (afterPose): shoulder, elbow, wrist, and the fingers that go with the wrist.
    const ji = (n) => rig.index.get(n);
    const under = (top) => { const out = []; for (let j = 0; j < rig.count; j++) { let k = rig.parent[j]; while (k >= 0 && k !== top) k = rig.parent[k]; if (k === top) out.push(j); } return out; };
    this.arms = { l: { u: ji('upperarm_l'), f: ji('lowerarm_l'), h: ji('hand_l'), fingers: under(ji('hand_l')) }, r: { u: ji('upperarm_r'), f: ji('lowerarm_r'), h: ji('hand_r'), fingers: under(ji('hand_r')) } };
    this.upperBody = [ji('spine_01'), ...under(ji('spine_01'))];
    // (Each pauldron's own joint, tools/heroes/pauldrons.py: posePauldrons. A body without them has none to set.)
    this.pauldronJ = ['l', 'r'].map((sd) => ({ p: rig.index.get('pauldron_' + sd), u: ji('upperarm_' + sd), f: ji('lowerarm_' + sd) })).filter((x) => x.p !== undefined);
    this.headBits = [this.J.head, ...under(this.J.head)];
    // The legs, for the board (poseRide): hip, knee and ankle as an arm's are, the ball of the foot, and how high the ankle
    // and the ball stand off the sole as modelled (Knight's this.ground has them).
    const footH = (j) => this.ground.find((g) => g[0] === j)?.[1] ?? 0.08;
    this.legs = Object.fromEntries(['l', 'r'].map((sd) => {
      const f = ji(`foot_${sd}`), b = ji(`ball_${sd}`);
      return [sd, { u: ji(`thigh_${sd}`), f: ji(`calf_${sd}`), h: f, b, fingers: under(f), ankleH: footH(f), ballH: b === undefined ? 0 : footH(b) }];
    }));
    // A bard's lute, the fourth thing carried: across the back, over the board, till it's played; then before the belly, its
    // neck up to the left, the left hand on the neck and the right at the strings. Both places are found once on this body
    // at rest, and kept by the chest. The sword goes to the left hip while both hands are on the lute.
    this.luteP = P(person.kit.lute);
    if (this.luteP) {
      const pose = new Pose(rig), u = rig.height / 1.8;
      pose.rot.set(rig.restR); pose.pelvis.set(bank.pelvisRest);
      bank.sample(bank.clips.Idle_Loop, 0, pose.rot, pose.pelvis);
      solveFK(pose, 0, 0, 0, 0, null, null);
      const hold = (j, y, z, at) => {
        const sq = pose.wq.subarray(j * 4, j * 4 + 4), inv = [-sq[0], -sq[1], -sq[2], sq[3]];
        const q = new Float32Array(4), t = new Float32Array(3);
        quatMul(q, 0, inv, 0, frame(y, z), 0);
        quatRotate(t, 0, inv, 0, [at[0] - pose.wt[j * 3], at[1] - pose.wt[j * 3 + 1], at[2] - pose.wt[j * 3 + 2]], 0);
        return [q, t];
      };
      const j = this.J.spine3, sy = pose.wt[j * 3 + 1], L = this.luteP;
      // (Facing is +Z, his left +X. The lute's own axes: +Y up its neck, +Z out of the soundboard.)
      [this.lutePlayQ, this.lutePlayT] = hold(j, [0.8, 0.52, 0.3], [-0.14, 0.36, 0.92], [-0.1 * u, sy - 0.33 * u, 0.115 * u + L.depth * 0.82]);
      [this.luteBackQ, this.luteBackT] = hold(j, [-0.5, 0.86, -0.08], [0, 0.12, 1], [0.1 * u, sy - 0.2 * u, -0.27 * u]);
      const pj = this.J.pelvis;
      [this.sheathQ, this.sheathT] = hold(pj, [0.12, -0.86, -0.5], [1, 0.1, 0], [0.2 * u, pose.wt[pj * 3 + 1] + 0.02 * u, 0.03 * u]);
    }
    // Where what's in the hands is kept out of a fight (src/core/stow.js). A long arm (a spear, a lance, a maul, a bow) on
    // the back, nearly upright, its head over the right shoulder, under the board; a short one (a sword, a mace, a knife,
    // a boomerang) at the hip, the main hand's at the left and the other's at the right, point down and back; and a
    // shield-bearer's board on the back. this.stowPush: how far the board on the back stands off for what's under it.
    {
      const hold = restHold(rig, bank), u = rig.height / 1.8, pj = this.J.pelvis, sj = this.J.spine3, hipY = hold.y(pj) + 0.02 * u;
      const M = this.mainP, long = M && (LONG_ARMS.has(M.kind) || M.length > 1.3);
      // (Where the board goes is kept as well as its slot: a lancer's lance is put under it, by its measure: lanceSlot.)
      this.boardRest = this.shieldStyle ? { y: [0.12, 1, 0.05], z: [0, 0.1, 1], at: [0.05 * u, hold.y(sj) - 0.2 * u, -0.2 * u - (long && M.kind !== 'lance' ? 0.07 * u : 0)] } : null;
      this.stowHold = hold;
      if (long) {
        // (Its middle at the middle of the back; a lance, twice his height, as low as keeps its butt off the ground.)
        // (A great mace is canted well over, its head out past his right shoulder: nearly upright, the spiked ball sat
        // behind his helm and read as his head from behind, the critics' third review.)
        const heavy = this.style === 'two_hand';
        // (A spear's or a pike's the same, by less: its head stood straight up over the helm like a second crest.)
        const pole = M.kind === 'spear' || M.kind === 'pike' || M.kind === 'halberd';
        const y = norm(heavy ? [-0.64, 0.76, -0.06] : pole ? [-0.46, 0.88, -0.06] : [-0.26, 0.96, -0.06]), up = M.kind === 'bow' ? 0 : (M.reach - M.butt) / 2;
        const gy = Math.max(hold.y(sj) - 0.1 * u - y[1] * up, 0.3 + (M.butt || 0) * y[1]), over = (gy - (hold.y(sj) - 0.1 * u)) / y[1];
        // (A lance, with its bell of a vamplate, stands at his right shoulder blade, for when the board isn't on his back
        // with it: in his hand or under his feet. With the board there it goes under it: lanceSlot.)
        const lance = M.kind === 'lance';
        this.stowMain = hold(sj, y, [0, 0.1, 1], [(lance ? -0.3 : 0.03) * u + y[0] * (over - up), gy, (lance ? -0.2 : -0.17) * u]);
        this.stowPush = lance ? 0 : 0.07 * u;
      } else if (M && M.kind === 'boomerang') {
        // (A boomerang's as wide as his hips: flat to the thigh, its elbow up and forward, not across his belly.)
        this.stowMain = hold(pj, [0.1, -0.9, -0.42], [0.25, 0.3, 1], [0.22 * u, hipY - 0.08 * u, -0.02 * u]);
      } else if (M && M.kind === 'mace') {
        // (A mace hangs by the haft at his left side, its head down by the thigh, a little forward: hung back, as a sword is,
        // its head goes through a paladin's cape.)
        this.stowMain = hold(pj, [0.2, -0.97, 0.12], [1, 0.2, 0], [0.24 * u, hipY + 0.02 * u, 0.04 * u]);
      } else if (M) this.stowMain = hold(pj, [0.12, -0.86, -0.5], [1, 0.1, 0], [0.2 * u, hipY, 0.03 * u]);
      if (this.shieldStyle) this.stowOff = hold(sj, this.boardRest.y, this.boardRest.z, this.boardRest.at);
      else if (this.offP && this.offP.kind === 'boomerang') this.stowOff = hold(pj, [-0.1, -0.9, -0.42], [-0.25, 0.3, 1], [-0.22 * u, hipY - 0.08 * u, -0.02 * u]);
      else if (this.offP) this.stowOff = hold(pj, [-0.12, -0.86, -0.5], [-1, 0.1, 0], [-0.2 * u, hipY, 0.03 * u]);
    }
    // What's kept at the hips is kept by where the hips are (the joints either side of them and the spine above), not by how
    // the pelvis bone itself is turned: some of the gesture clips turn that bone right round and the body with it back again,
    // and a sword at the left hip swung to the right one, point first. (hipNow: src/sim/knight.js putAway asks for it.)
    {
      const pose = new Pose(rig);
      pose.rot.set(rig.restR); pose.pelvis.set(bank.pelvisRest);
      bank.sample(bank.clips.Idle_Loop, 0, pose.rot, pose.pelvis);
      solveFK(pose, 0, 0, 0, 0, null, null);
      this.hipJ = [this.J.pelvis, ji('thigh_l'), ji('thigh_r'), ji('spine_01')];
      this.hipQ = new Float32Array(4); this.hipT = new Float32Array(3);
      if (this.hipJ.every((x) => x !== undefined)) {
        hipFrame(pose, this.hipJ, this.hipQ, this.hipT);
        const inv = [-this.hipQ[0], -this.hipQ[1], -this.hipQ[2], this.hipQ[3]], pj = this.J.pelvis;
        for (const slot of [this.stowMain, this.stowOff]) {
          if (!slot || slot.j !== pj) continue;
          const q = new Float32Array(4), t = new Float32Array(3);
          quatMul(q, 0, pose.wq, pj * 4, slot.q, 0);
          quatRotate(t, 0, pose.wq, pj * 4, slot.t, 0);
          for (let i = 0; i < 3; i++) t[i] += pose.wt[pj * 3 + i] - this.hipT[i];
          quatMul(slot.q, 0, inv, 0, q, 0);
          quatRotate(slot.t, 0, inv, 0, t, 0);
          slot.hip = true;
        }
      }
    }
    // (A quartermaster of the Free Company: stands at a post and hires out the party: HeroWorld.atPost.)
    this.broker = person.broker || null;
    this.heroReset();
  }

  heroReset() {
    Object.assign(this, {
      task: null, goal: null, party: null, foe: null, swing: null, hold: 0, holdFace: null, gestureT: 0, idleT: rand(2, 12),
      hidden: false, below: 0, ghostT: 0, surf: null, air: 0, airV: 0, jump: null, buff: null, buffT: 0, hurtSay: false,
      kills: 0, bag: 0, xp: 0, stuckT: 0, lastX: this.x, lastZ: this.z, meetT: rand(10, 40), lastSay: -99, aimT: 0, draw: 0,
      shotCd: 0, animTick: 0, losT: 0, clear: true, fieldAt: null, vanishT: 0, playerSeen: false, helpT: 0, visible: true, animT: 0, sitting: false, talkUntil: 0,
      iframesT: 0, guardT: 0, kiteT: 0, charge: null, leaps: 0, leapGoal: 3 + Math.floor(Math.random() * 4),
      dodgeT: 0, post: null, reviveT: 0, tauntCd: 0, healCd: 0, bigHealCd: 0, lineT: 0, line: true, lineFoe: null,
      // The moves past the first ones (src/sim/heroskills.js). gcd: a breath between two of them. bodyFlip, bodyRoll,
      // bodySpin: the whole body turned over forward, sideways and about, in a leap. aim: where the main hand's weapon is
      // pointed, whatever the fist is doing. free: a thing out of its hand (a thrown board, a spear in the ground), as a matrix.
      // tune: the lute being played. luteW: how far it is from the back to the hands. skirm: a rogue's or a ninja's in and out.
      gcd: rand(0.5, 2), used: {}, bodyFlip: 0, bodyRoll: 0, bodySpin: 0, aim: null, free: [null, null, null, null], tune: null, luteW: 0,
      skirm: null, tumbleCd: 0, combo: 0, ward: 0, wardT: 0,
      // A lancer's hold in a fight (poseLance). lanceW: how far into it. boardW: the shield arm's part of it (off while a clip
      // has the board doing something of its own). jab: the lance arm, drawn back (-1) to out at full reach (1). rushW: the run.
      lanceW: 0, boardW: 0, armW: 0, jab: 0, jabTo: 0, jabHold: 0, rushW: 0, lanceCarry: 0, lanceAway: 0, boardBack: 0, punch: 0, punchTo: 0, sweepW: 0,
      // What the arms do that no clip has (afterPose). point: the weapon arm out along a line, the weapon down it. tossing: an
      // arm thrown with no clip in it. bowW, pull, bowPitch: the bow arm up, the string hand back, how high it's aimed
      // (bowLoftT: at the sky, for an arrow meant to fall). spread: both arms held wide. gripAt: a hand kept on a spear
      // standing in the ground. nock: the arrow on the string.
      point: null, tossing: null, bowW: 0, pull: 0, bowUntil: 0, bowLoftT: 0, bowPitch: 0, spread: 0, spreadT: 0, gripAt: null, nock: null,
    });
    this.hostile = false;
  }

  // ---- what others see of it ----

  get active() { return !this.hidden && !this.below; }

  say(sim, trig, other = -1, place = -1, mob = -1, extra = 0) {
    sim.event(EV.HERO, this.slot, TRIG[trig] ?? -1, other, place, mob, extra, 0);
    this.lastSay = sim.time;
  }

  // A hit from a monster (src/sim/undead.js and the beasts call the player's damage(); a hero answers the same way).
  damage(sim, amount, fromX, fromZ, knock = 0, unblockable = false) {
    // (Untouchable for a moment in the air of a leap, or through a dash: Velscour's heroes are. The Free Company's
    // quartermasters aren't in anyone's fight.)
    if (this.dead || !this.active || this.surf || this.iframes || this.iframesT > 0 || this.broker) return false;
    // Plate, mail or leather: a lancer shrugs off what a rogue can't. A raised shield takes most of it from the front.
    const armor = { lancer: 0.6, paladin: 0.7, dragoon: 0.8 }[this.person.cls] ?? 0.9;
    const front = Math.abs(wrapAngle(Math.atan2(fromX - this.x, fromZ - this.z) - this.faceYaw)) < 1.1;
    // A shield wall (the lancer's) turns most of it from any side, for a few seconds.
    // (A hired tank's board turns about half: enough to hold a boss with a healer behind him, not so much he needs none.
    // What falls from the roof or burns on the floor no board stops.)
    // (The one you're playing (src/sim/heroplay.js), the board held up with the right button: what comes at its face is
    // turned, near enough all of it, as TERA's lancer's is, and the counter's offered.)
    if (this.driven && this.playBlock && front && !unblockable) {
      const hurt = amount * 0.08 * (this.style === 'lance' ? 1 : 2.5);
      this.hp -= hurt; this.stam = Math.max(0, (this.stam ?? 100) - 6);
      this.lastHitBy = { x: fromX, z: fromZ, t: sim.time };
      sim.heroPlay?.blocked();
      if (this.hp <= 0) this.die(sim);
      return true;
    }
    const guard = unblockable ? 1 : this.hired ?(this.shieldUp > 0.6 && front ? 0.65 : 1) * (this.guardT > 0 ? 0.6 : 1)
      : (this.shieldUp > 0.6 && front ? 0.25 : 1) * (this.guardT > 0 ? 0.4 : 1);
    let hurt = amount * armor * guard * (this.party && !this.hired ? 0.8 : 1) * (1 - (this.mods?.ward || 0));
    // (A ward of light, a paladin's or a bard's, takes what it can first.)
    if (this.ward > 0) { const took = Math.min(this.ward, hurt); this.ward -= took; hurt -= took; if (this.fxOk()) sim.casting.burst(FX.SHOCK, ELEM.LIGHT, this.x, this.y + 1.1, this.z, 0.5, 1.1, 0.25); }
    this.hp -= hurt;
    this.lastHitBy = { x: fromX, z: fromZ, t: sim.time };
    if (knock > 0) { const dx = this.x - fromX, dz = this.z - fromZ, L = Math.hypot(dx, dz) || 1; this.knockX = dx / L; this.knockZ = dz / L; this.knock = Math.min(knock, 5); }
    // Thrown back, the whole body staggers with it (the legs never run on the spot while the hips slide); a plain hit is in the chest.
    if (knock > 1.5 && this.bank.clips.Hit_Knockback && !this.surf && !this.jump) {
      if (this.gesture) this.gesture = null;
      this.swing = null; this.speed = 0; this.play('Hit_Knockback', 1.05, 'full', 0.06);
    } else if (!this.swing && !this.action) this.play(Math.random() < 0.5 ? 'L_HitBody' : 'Hit_Chest', 1.4, 'upper', 0.05);
    if (!this.hurtSay && this.hp < this.maxHp * 0.35) { this.hurtSay = true; this.say(sim, 'hunt_low_health'); }
    if (this.hp <= 0) this.die(sim);
    return true;
  }

  // A knight's blade (Velscour's men fight heroes too): the knight's own code takes the hp off and calls this.
  onHit(sim, kind, fromX, fromZ) {
    this.lastHitBy = { x: fromX, z: fromZ, t: sim.time };
    if (!this.swing && !this.dead) this.play(Math.random() < 0.5 ? 'L_HitBody' : 'Hit_Chest', 1.4, 'upper', 0.05);
    if (this.hp <= 0 && !this.dead) this.die(sim);
  }

  onBlocked() { this.stam = Math.max(0, this.stam - 12); }
  guardBroken(sim, fromX, fromZ, knock) { this.shieldUp = 0; this.shieldTarget = 0; this.damage(sim, 4, fromX, fromZ, knock); }

  die(sim) {
    if (this.dead) return;
    this.dead = true; this.hp = 0; this.swing = null; this.surf = null; this.air = 0; this.jump = null; this.sitting = false;
    this.aim = null; this.bodyFlip = 0; this.bodyRoll = 0; this.charge = null; this.tune = null; this.skirm = null;
    this.play('Death01', 1, 'full', 0.15);
    this.deadT = 0; this.combatTarget = 0; this.shieldTarget = 0;
    this.setState(S.DEAD);
    this.say(sim, 'hero_death', -1, -1, this.foe ? MOB_KEYS.indexOf(mobKind(this.foe)) : -1);
    sim.heroWorld?.onDeath(this);
  }

  // ---- each tick ----

  update(dt, sim, world) {
    this.simRef = sim;
    const p = sim.player;
    this.near = Math.hypot(p.x - this.x, p.z - this.z);
    this.visible = this.active && this.near < VIEW;
    for (const s of this.skills) s.t -= dt;
    this.shotCd -= dt; this.buffT -= dt; this.gestureT -= dt; this.hold -= dt; this.vanishT -= dt;
    this.iframesT -= dt; this.guardT -= dt; this.kiteT -= dt; this.dodgeT -= dt; this.tauntCd -= dt; this.healCd -= dt; this.bigHealCd -= dt;
    if (this.buffT <= 0) this.buff = null;
    this.gcd -= dt; this.tumbleCd -= dt; this.wardT -= dt;
    // (A weapon is pointed only while the move that pointed it lasts, however that move ends.)
    if (this.aim && !this.swing?.aimed && !this.jump && !this.charge) this.aim = null;
    this.aimBack = 0;
    if (this.style === 'lance' || this.style === 'spear' || this.style === 'two_hand') this.lanceHold(dt);
    if (this.wardT <= 0) this.ward = 0;
    // (An arm put out along a line, an arm thrown, arms held wide: each for as long as its move asked, however that move ends.)
    if (this.point) { const q = this.point; q.t += dt; if (q.t >= q.dur || this.dead) this.point = null; else if (q.aim) this.aim = q.d; }
    if (this.tossing) { const q = this.tossing; q.t += dt; if (!q.done && q.t >= q.dur * 0.5) { q.done = true; if (!this.dead) q.fn?.(); } if (q.t >= q.dur || this.dead) this.tossing = null; }
    this.bowLoftT -= dt; this.spreadT -= dt;
    this.spread = damp(this.spread, this.spreadT > 0 && !this.dead ? 1 : 0, 16, dt);
    if (this.tune) { this.tune.t += dt; if (this.tune.t >= this.tune.dur || this.dead) this.tune = null; else if (this.visible) strumFx(this, sim, dt); }
    this.luteW = damp(this.luteW, this.tune && !this.dead ? 1 : 0, this.tune ? 12 : 7, dt);
    if (this.dead) return this.updateDead(dt, sim, world);
    if (this.below) return this.updateBelow(dt, sim, world);
    this.hurt = damp(this.hurt, clamp((1 - this.hp / this.maxHp - 0.45) * 2, 0, 1), 1.5, dt);
    // Out of a fight, wounds close.
    if (!this.foe && this.hp < this.maxHp) this.hp = Math.min(this.maxHp, this.hp + dt * (this.task?.kind === 'rest' ? 12 : 3));
    if (this.hp > this.maxHp * 0.6) this.hurtSay = false;

    // (The one you're playing has your hands for a brain: src/sim/heroplay.js.)
    if (this.driven && sim.heroPlay) sim.heroPlay.think(this, dt); else world.think(this, dt);
    this.flyThings(dt, sim);
    if (this.surf) { if (this.surf.free) this.updateFreeSurf(dt, sim, world); else this.updateSurf(dt, sim, world); }
    else {
      if (this.foe && (!this.driven || this.driveAuto)) this.fight(dt, sim, world);
      this.runSwing(dt, sim);
      this.walk(dt, sim);
      this.move(dt, sim);
      if (this.jump) this.updateJump(dt, sim);
    }
    this.combat = damp(this.combat, this.foe ? 1 : 0, 4, dt);
    // (On the board: the crouch under whatever the arms do, Knight.animate. Thrown off it, the fall is the whole body's.)
    this.rideW = damp(this.rideW || 0, this.surf && !this.surf.crash ? 1 : 0, 7, dt);
    // (Between blows in a fight, what the clips leave out: poseReady.)
    const ready = (this.style === 'bow' || (this.style === 'blade' && !this.offP)) && !!this.foe && !this.swing && !this.jump && !this.tossing && !this.point && !this.gesture && !(this.luteW > 0.01) && this.stow < 0.5;
    this.readyW = damp(this.readyW || 0, ready ? 1 : 0, ready ? 5 : 12, dt);
    this.shieldUp = damp(this.shieldUp, this.shieldTarget, 8, dt);
    // (Arms in hand for a fight and a while after; put away for the road and the town: src/core/stow.js.)
    stepStow(this, dt, !!(this.foe || this.surf?.foe || this.swing || this.jump || this.charge || this.tossing || this.point || this.flight || (this.aim && this.aim !== this.heldAim) || this.bowW > 0.01 || this.shieldTarget > 0), this.x, this.z);
    // Anything that moves the body moves the feet: turning on the spot, or being shouldered aside, is walked, never slid.
    const turned = Math.abs(wrapAngle(this.yaw - (this.prevYaw ?? this.yaw))) / Math.max(dt, 1e-4);
    this.prevYaw = this.yaw;
    const shoved = (this.nudged || 0) / Math.max(dt, 1e-4);
    this.nudged = 0;
    const free = !this.action && !this.sitting && !this.surf && !this.jump && this.air <= 0;
    this.turnStep = free && this.speed < 0.4 ? Math.max(turned > 0.9 ? clamp(turned * 0.35, 0.45, 0.9) : 0, shoved > 0.15 ? Math.min(1.4, shoved) : 0) : 0;
    // Head toward the player when near, as the town's knights do; square on while being talked to.
    const pdx = p.x - this.x, pdz = p.z - this.z, to = Math.atan2(pdx, pdz);
    // (Only close by: a street of strangers all turning to stare would be uncanny.)
    const off = wrapAngle(to - this.faceYaw), near = !this.driven && this.near < (this.talkUntil ? 9 : 4.5) && Math.abs(off) < 1.6 && !this.foe;
    this.lookYaw = damp(this.lookYaw || 0, near ? clamp(off, -1, 1) : 0, 5, dt);
    const eyeDrop = (p.y + 1.6) - (this.y + this.rig.height * 0.9);
    this.lookPitch = damp(this.lookPitch || 0, near ? clamp(Math.atan2(-eyeDrop, Math.max(this.near, 0.5)), -0.5, 0.5) : 0, 5, dt);
    // Far off and unseen there's no body to pose: just think, and walk the map.
    this.animT += dt;
    // (On screen near by, every tick; far off or out of sight less often, the pose carried along between: Sim.poseGap.)
    if (this.visible || this.foe) {
      // (Hands on a lute, or a body held for looking at, are posed every tick however far off: a strum is all small quick motion.)
      const gap = this.swing || this.surf || this.jump || this.luteW > 0.01 || this.point || this.tossing || this.bowW > 0.01 || this.spread > 0.01 || this.gesture === 'review' || !sim.poseGap ? 0 : sim.poseGap(this, this.lodSlot);
      if (this.animT >= gap - 1e-6) { this.animate(this.animT, sim); this.animT = 0; }
    }
    this.strings(sim);
  }

  updateDead(dt, sim, world) {
    this.deadT += dt;
    this.vx = damp(this.vx, 0, 6, dt); this.vz = damp(this.vz, 0, 6, dt); this.speed = 0;
    if (!this.hidden) {
      this.move(dt, sim);
      if (this.visible) this.animate(dt, sim);
    }
    // (One of your party lies where they fell till the fight's over: HeroWorld.stepCompany gets them up.)
    if (this.hired) return;
    // Lies where they fell a while, then is gone: back at the well, in a minute or so, a little sheepish.
    if (this.deadT > 22 && !this.hidden) { this.hidden = true; this.ghostT = rand(25, 55); }
    if (this.hidden) {
      this.ghostT -= dt;
      if (this.ghostT <= 0) world.respawn(this);
    }
  }

  updateBelow(dt, sim, world) {
    this.below -= dt;
    if (this.below <= 0) world.emerge(this);
  }

  // Toward the goal the brain set: along the flow field in town, straight across open country, round anything in the way.
  walk(dt, sim) {
    if (this.swing?.root || this.knock > 0) {
      if (this.knock > 0) { this.vx = this.knockX * this.knock; this.vz = this.knockZ * this.knock; this.knock = Math.max(0, this.knock - dt * 9); }
      return;
    }
    // The one you're playing goes where the keys say, and faces the crosshair or the way it's going (src/sim/heroplay.js).
    // Quick to turn and to get going, as a body under a hand is: no AI easing into it.
    if (this.driven && !this.driveAuto) {
      if (this.driveFace !== undefined) this.faceYaw = turn(this.faceYaw, this.driveFace, 16 * dt);
      this.steer(dt, this.driveVX || 0, this.driveVZ || 0, 14, this.driveFace);
      return;
    }
    const g = this.goal;
    if (this.hold > 0 || this.sitting || !g || this.swing?.still) {
      this.steer(dt, 0, 0, 8, this.holdFace ?? g?.face);
      return;
    }
    const dx = g.x - this.x, dz = g.z - this.z, d = Math.hypot(dx, dz);
    const stop = g.stop ?? 0.6;
    if (d < stop || d < 1e-5) {
      this.steer(dt, 0, 0, 8, g.face);
      this.stuckT = this.gaveUp = this.roundT = 0;
      this.walkTarget = null;
      return;
    }
    // A new leg needs a new sight line, even when the old one was clear
    // only a tick ago. Do not carry a sidestep into a changed destination.
    const target = this.walkTarget;
    if (!target || Math.hypot(target.x - g.x, target.z - g.z) > 2) {
      this.walkTarget = { x: g.x, z: g.z };
      this.losT = this.stuckT = this.gaveUp = this.roundT = 0;
      this.fieldAt = null;
    }
    let sp = g.speed * (this.cls.walk) * (this.buff?.speed || 1) * (this.hurt > 0.5 ? 0.7 : 1);
    sp = Math.min(sp, Math.max(0.6, d * 1.5));
    // (Stepping round something it was stuck on: see below.)
    if (this.roundT > 0) { this.roundT -= dt; this.steer(dt, this.roundX * sp, this.roundZ * sp, 7, Math.atan2(this.roundX, this.roundZ)); return; }
    // Straight there while the way is open; round the houses on a distance field of the hero's own when it isn't. The field is
    // made once per goal (a goal that moves less than two metres keeps it), so a party in town doesn't redo it every tick.
    if ((this.losT -= dt) <= 0) {
      this.losT = 0.4;
      const look = Math.min(d, 25);
      this.clear = sim.world.clearance(this.x, this.z, dx / d, dz / d, look, 0.45) >= look - 0.05;
    }
    if (!this.clear || this.stuckT > 1.2) {
      const fa = this.fieldAt;
      if (!fa || Math.hypot(fa.x - g.x, fa.z - g.z) > 2) this.fieldAt = { x: g.x, z: g.z, t: sim.time };
      sim.world.updateField(this.fieldAt.x, this.fieldAt.z, this.fieldAt.t, `h${this.id}`);
      sim.world.flow(flowDir, this.x, this.z, g.x, g.z, `h${this.id}`);
      this.steer(dt, flowDir[0] * sp, flowDir[1] * sp, 7, g.face ?? Math.atan2(flowDir[0], flowDir[1]));
    } else this.steer(dt, dx / d * sp, dz / d * sp, 6, g.face ?? Math.atan2(dx, dz));
    // Stuck on something: a moment on the field, then the field.
    const moved = Math.hypot(this.x - this.lastX, this.z - this.lastZ);
    this.lastX = this.x; this.lastZ = this.z;
    this.stuckT = moved < sp * dt * 0.25 ? this.stuckT + dt : Math.max(0, this.stuckT - dt * 0.5);
    // Getting nowhere for a good while, field and all (where they're going is in a house, behind a wall, in a trunk): that's
    // let go. A leg of a road is passed over for the next; anything else is dropped, and whatever they're about picks again.
    // (First a few strides round whatever it is, to one side and a little back: a trunk the field doesn't know, a body in a
    // gap. The third time running, the goal itself goes.)
    // A sidestep alone is not progress. Keep the retry count until we're
    // clear of the obstruction, or walking to a different goal.
    if (this.gaveUp && Math.hypot(this.x - this.blockX, this.z - this.blockZ) > 5) this.gaveUp = 0;
    if (this.stuckT > 3) {
      this.stuckT = 0.01; this.fieldAt = null; this.gaveUp = (this.gaveUp || 0) + 1;
      if (this.gaveUp < 3) {
        this.blockX = this.x; this.blockZ = this.z;
        const nx = dx / d, nz = dz / d;
        const room = side => sim.world.clearance(this.x, this.z, nz * side * 0.96 - nx * 0.28, -nx * side * 0.96 - nz * 0.28, 3, 0.45);
        const left = room(-1), right = room(1);
        let side = right > left ? 1 : -1;
        if (this.gaveUp === 2 && Math.min(left, right) > 0.8) side = -this.roundSide;
        this.roundSide = side;
        this.roundX = nz * side * 0.96 - nx * 0.28;
        this.roundZ = -nx * side * 0.96 - nz * 0.28;
        this.roundT = Math.min(1.2, (side > 0 ? right : left) / Math.max(sp, 0.6));
        this.losT = 0;
      } else {
        const t = this.task;
        if (t?.path && (t.leg ?? 0) < t.path.length - 1) t.leg = (t.leg ?? 0) + 1;
        this.goal = null; this.gaveUp = 0;
      }
    }
  }

  move(dt, sim) {
    super.move(dt, sim);
    if (this.air > 0 || this.airV !== 0) this.y += this.air;
  }

  // ---- fighting -------------------------------------------------------------------------------------------------------

  fight(dt, sim, world) {
    const m = this.foe;
    if (!fightable(m) || (m.heroFoe && m.heroFoe !== this && m.heroFoe.party !== this.party && m.heroFoe.party)) { this.foe = null; return; }
    const dx = m.x - this.x, dz = m.z - this.z, d = Math.hypot(dx, dz), to = Math.atan2(dx, dz);
    const R = radiusOf(m);
    this.faceYaw = turn(this.faceYaw, to, 6 * dt);
    if (this.swing || this.jump) return;
    // Your party's: stepping out of something (HeroWorld.companion set the goal), or fighting from a place it was given.
    if (this.dodgeT > 0) return;
    if (this.post) return this.fightFrom(sim, world, m, d, R, to);
    // A clear line to it, or not: nothing's shot, thrown, charged or leapt through a wall or round a corner.
    const line = this.lineTo(sim, m, d);
    // A special when one's ready and it suits: the one that suits best (chooseSkill, src/sim/heroskills.js), with a breath
    // between two of them so the ordinary blows are still most of a fight.
    if (this.gcd <= 0) {
      const pickS = chooseSkill(this, sim, world, m, d, R, line);
      if (pickS) { pickS.t = pickS.cd * rand(0.9, 1.3) * (1 - (this.mods?.tempo || 0)); this.gcd = pickS.gcd ?? rand(0.9, 1.7); this.used[pickS.key] = sim.time; this.skill(sim, pickS.key, m); return; }
      this.gcd = 0.25;
    }
    // What the class does between its blows: a rogue in and out, a ninja round and round (classRoutine). True if it has the body.
    if (classRoutine(this, sim, world, m, d, R, line, dt)) return;
    if (this.cls.ranged) {
      // Keep the ground between: step off from what comes close (between shots), and shoot from where it can't reach.
      const want = this.cls.want ?? this.cls.range * 0.7;
      // (With something of his own turning round him, a hammer or a boomerang or a note, he takes it in among them.)
      if (this.orbiting > 0 && d > R + 1.5) this.goal = { x: m.x - dx / d * (R + 1.2), z: m.z - dz / d * (R + 1.2), speed: 4.2, face: to, stop: 0.2 };
      else if (this.kiteT > 0) { /* still stepping */ }
      else if (this.shotCd > 0 && this.kite(sim, world, m)) { /* a step chosen */ }
      else if (d > this.cls.range) this.goal = { x: m.x - dx / d * want, z: m.z - dz / d * want, speed: 3.6, face: to };
      // (Something between them: on toward it, round whatever it is (walk() finds the way), till the line's clear.)
      else if (!line) this.goal = { x: m.x, z: m.z, speed: 3.6, stop: 2.5 };
      // (A boomerang knight is never still between throws: classRoutine gives him a step round at his distance.)
      else this.goal = this.sideGoal || this.elbowRoom(sim, world, to);
      if (d < 2.2 && !this.luteP) { if (this.shotCd <= 0) this.blow(sim, m); return; }
      if (line && d <= this.cls.range && this.shotCd <= 0 && this.kiteT <= 0) {
        if (this.style === 'bow') this.shoot(sim, m);
        else if (this.person.cls === 'bard') this.pluck(sim, m);
        // (One in each hand, thrown turn about.)
        else this.throwBoomerang(sim, m, (this.throwN = (this.throwN || 0) + 1) % 2);
      }
      return;
    }
    const reach = this.blows[0].reach + R - 0.2;
    if (d > reach) {
      // To its side of the foe, not onto the back of whoever's already there: with someone between him and it, or at his
      // elbow, he comes in a stride round from them, so three of them stand about it and not in a queue.
      let mine = Math.atan2(-dx, -dz);
      if (d < 7) for (const o of world.heroes) {
        if (o === this || o.foe !== m || o.dead || !o.active || o.cls.ranged) continue;
        const od = Math.hypot(o.x - m.x, o.z - m.z);
        if (od > d) continue;
        const off = wrapAngle(mine - Math.atan2(o.x - m.x, o.z - m.z));
        if (Math.abs(off) < 0.6) mine += (Math.abs(off) > 0.05 ? Math.sign(off) : (this.slot % 2 ? 1 : -1)) * (0.75 - Math.abs(off));
      }
      this.goal = { x: m.x + Math.sin(mine) * (reach - 0.4), z: m.z + Math.cos(mine) * (reach - 0.4), speed: d > 8 ? 4.4 : 3.2, face: to, stop: 0.2 };
    } else {
      // In reach. A rogue or a ninja, with someone else holding it, works round to its back between blows: a step at a
      // time round its flank, never across its front.
      this.goal = null;
      if (FLANKERS.has(this.person.cls) && m.yaw !== undefined && foeOf(m, sim) !== this) {
        const mine = Math.atan2(this.x - m.x, this.z - m.z), off = wrapAngle(m.yaw + Math.PI - mine);
        if (Math.abs(off) > 0.55) {
          const a = mine + clamp(off, -0.8, 0.8), r = Math.max(R + 0.7, reach - 0.3);
          this.goal = { x: m.x + Math.sin(a) * r, z: m.z + Math.cos(a) * r, speed: 3.4, face: to, stop: 0.2 };
        }
      }
      if (this.shotCd <= 0 && Math.abs(wrapAngle(to - this.yaw)) < 0.7) this.blow(sim, m);
    }
    // The lancer raises the tower board between blows; a mace and a board keep the board before them (short of a block).
    this.shieldTarget = d < 4 ? (this.style === 'lance' ? 1 : this.shieldStyle ? 0.58 : 0) : 0;
  }

  // Two who shoot, shoulder to shoulder: the one with the higher number takes a stride and a half off from the other.
  elbowRoom(sim, world, face) {
    for (const o of world.heroes) {
      if (o === this || o.dead || !o.active || o.slot > this.slot) continue;
      const dx = this.x - o.x, dz = this.z - o.z, d = Math.hypot(dx, dz);
      if (d > 1.5) continue;
      const a = d > 0.05 ? Math.atan2(dx, dz) : this.slot * 2.4;
      if (sim.world.clearance(this.x, this.z, Math.sin(a), Math.cos(a), 1.8, 0.45) < 1.5) continue;
      return { x: this.x + Math.sin(a) * 1.6, z: this.z + Math.cos(a) * 1.6, speed: 2.6, stop: 0.2, face };
    }
    return null;
  }

  // Is the way to its foe clear, for something shot or thrown: no wall, corner, pine or rise of the ground between, by a
  // hand's width either side (src/sim/sight.js: an arrow leaves the bow beside the eye). Looked at a few times a second,
  // and at once for a new foe.
  lineTo(sim, m, d) {
    if (m === this.lineFoe && sim.time < this.lineT) return this.line;
    this.lineFoe = m; this.lineT = sim.time + 0.25 + (this.slot % 5) * 0.02;
    if (d < 2.5) return (this.line = true);
    return (this.line = cleanLine(sim.world, this.x, this.y + 1.45, this.z, m.x, m.y + Math.min(1.1, (m.opts?.height ?? 1.8) * 0.6), m.z, 0.3));
  }

  // A step away, Velscour's ranger's way: only when it's needed (a pack at the elbow, something that bites in reach, or
  // hurt with anything near), 2.5 m to the best of ten spots: far from them all and not into a wall. Kept to for a moment.
  kite(sim, world, m) {
    const near = [];
    let close = 0, biter = false;
    for (const k of world.targets) {
      if (!fightable(k)) continue;
      const dd = Math.hypot(k.x - this.x, k.z - this.z) - radiusOf(k);
      if (dd > 14) continue;
      near.push(k);
      if (dd < 2.5) close++;
      if (dd < 3.1 && !(k instanceof Caster)) biter = true;
    }
    const hurt = this.hp < this.maxHp * 0.5 && near.some((k) => Math.hypot(k.x - this.x, k.z - this.z) < 5);
    if (!(close >= 3 || biter || hurt)) return false;
    let best = null, bs = -Infinity;
    const a0 = this.r() * 6.283;
    for (let i = 0; i < 10; i++) {
      const a = a0 + i * 0.6283, ux = Math.sin(a), uz = Math.cos(a);
      const room = sim.world.clearance(this.x, this.z, ux, uz, 2.5, 0.45);
      if (room < 1.4) continue;
      const x = this.x + ux * room, z = this.z + uz * room;
      if (floorAt(x, z) !== null) continue;
      let sc = 0.6 * room;
      for (const k of near) sc += Math.min(7, Math.hypot(k.x - x, k.z - z));
      if (sc > bs) { bs = sc; best = [x, z]; }
    }
    if (!best) return false;
    this.goal = { x: best[0], z: best[1], speed: 4.6, face: Math.atan2(m.x - this.x, m.z - this.z), stop: 0.25 };
    this.kiteT = 0.45;
    if (this.person.cls === 'archer' && this.r() < 0.1) this.say(sim, 'class_skill', -1, -1, -1, MOVE_KEYS.indexOf('kite'));
    return true;
  }

  // An ordinary blow, landing at its marks in the clip on whatever's in reach in front. A lance or a spear thrusts down a
  // line and takes all of it (with a flash of the lance, as Velscour's lancers and dragoons do); a rogue's knife bites
  // deeper in a back.
  blow(sim, m, b) {
    // (A great mace's blows go in their order, the overhead, the cleave and the rising blow, each from where the last one
    // left it; a pause and he starts again from the top. Anyone else's come as they come.)
    if (!b) {
      if (this.style === 'two_hand') { if (sim.time - (this.blowAt ?? -1e9) > 2.5) this.maulAt = 0; b = this.blows[(this.maulAt || 0) % this.blows.length]; this.maulAt = (this.maulAt || 0) + 1; }
      else b = pick(this.blows);
    }
    this.blowAt = sim.time;
    // (A lancer with something inside his point puts the board into it: he doesn't thrust a lance through what's at his chest.)
    if (this.style === 'lance' && b.thrust && m && Math.hypot(m.x - this.x, m.z - this.z) - radiusOf(m) < 1.7) b = this.blows[1];
    const speed = 1 + (this.buff?.dmg ? 0.1 : 0);
    const move = BLOW_MOVE[this.person.cls];
    if (move && this.r() < 0.06) this.say(sim, 'class_skill', -1, -1, -1, MOVE_KEYS.indexOf(move));
    const thrust = !!b.thrust;
    this.combo++;
    this.startSwing(b.clip, b.rate * speed, b.hit, (i) => {
      let dmg = b.dmg * this.power();
      if (this.person.cls === 'rogue') dmg *= this.backstab(sim, m);
      if (thrust) this.thrust(sim, b.reach, dmg, b.knock || 0);
      else {
        // (A board put into something shoves it back off him, out to where a lance's point can find it.)
        this.strikeAround(sim, b.reach, 1.0, dmg, b.knock || 0, b.shove ? 2 : 1, b.shove ? { kind: 'bash', poise: 60, shove: b.shove } : {});
        // (A blade in each hand: the arc each one cuts, in the class's colour. A kick leaves none.)
        if (!/kick/i.test(b.clip)) cutArc(this, sim, this.combo);
      }
    }, { lunge: 2.2, aimed: thrust || b.sweep, stab: thrust, from: b.from, end: b.end, soft: thrust ? 0.75 : b.soft, blow: true, bash: this.style === 'lance' && b.clip === 'L_ShieldJab', arc: this.style === 'sword_board' ? b.arc : null, maul: this.style === 'two_hand' ? b.maul : null });
    this.shotCd = rand(0.25, 0.7);
  }

  // The lance's flash down the thrust, and everything on that line takes it.
  thrust(sim, reach, dmg, knock, big = 0.55, o = {}) {
    const lancer = this.person.cls === 'lancer', elem = lancer ? ELEM.STORM : ELEM.SPIRIT;
    const ax = Math.sin(this.yaw), az = Math.cos(this.yaw), len = 0.45 * big;
    if (this.fxOk()) {
      // (Off the weapon's own point, a stride and a half on: not from the fist.)
      const g = this.handPos('r'), tip = (this.mainP?.reach ?? 1.4) * 0.9, h = [g[0] + ax * tip, g[1] - 0.05 * tip, g[2] + az * tip], wd = ((lancer ? 0.06 : 0.04) + 0.005 * Math.min(20, this.person.level)) * Math.min(1.3, 0.5 + big * 0.5) * 0.6;
      sim.casting.burst(FX.BEAM, elem, h[0], h[1], h[2], wd * 2.6, wd, 0.2, { ax, ay: 0, az, len, alpha: 0.35, extra: wd * 0.5 });
      sim.casting.burst(FX.BEAM, elem, h[0], h[1], h[2], wd, wd * 0.5, 0.2, { ax, ay: 0, az, len: len + 0.3, light: 6, lightR: 3, extra: wd * 0.3 });
      sim.casting.burst(FX.FLARE, lancer ? ELEM.LIGHT : elem, h[0] + ax * (len + 0.2), h[1], h[2] + az * (len + 0.2), 0.2, 0.06, 0.14);
    }
    const hit = sim.heroWorld.line(this, this.x, this.z, this.yaw, reach + 0.3, 0.45, dmg, { kind: 'puncture', poise: big > 2 ? 90 : big > 1 ? 55 : 30, knock, ...o });
    if (hit.length) sim.event(EV.WHOOSH, this.x, this.y + 1.2, this.z);
  }

  // A lancer's run at something (his charge, each run of the phalanx): the board up before him, the lance couched under
  // his arm and level. He doesn't run through it: he stops with his point's full reach a little into it, plants, and
  // drives the point out with his arm, and what it's driven into is thrown back down the lance. Whatever stood in his way
  // on the run is knocked aside as he passes. o: dmg, v, wait (the moment set before he goes), o (what the thrust does
  // besides), done (after the thrust is home).
  lanceRush(sim, m, o = {}) {
    const to = Math.atan2(m.x - this.x, m.z - this.z), d = Math.hypot(m.x - this.x, m.z - this.z);
    this.yaw = this.faceYaw = to;
    this.shieldTarget = 1;
    const reach = this.mainP?.reach ?? 2.4, len = clamp(d - radiusOf(m) - reach - 0.45, 0.5, o.max ?? 8.5), v = o.v ?? RUSH_V, set = o.wait ?? RUSH_SET;
    this.startSwing('Sprint_Loop', RUSH_RATE, [], () => {}, { root: true, loop: true });
    this.charge = { dir: to, left: len, v, wait: set, hitSet: new Set(), quick: true, lancer: true, dmg: (o.dmg ?? 18) * 0.5, aside: true, draw: o.draw,
      done: () => {
        this.vx = this.vz = 0;
        arrive(this, sim, ELEM.STORM);
        this.startSwing('Punch_Cross', 1.05, [0.42], () => this.thrust(sim, reach + 1.2, (o.dmg ?? 18) * this.power(), 6, 1.1, { shove: 8, stun: 0.6, ...(o.o || {}) }),
          { from: 0.3, end: o.end ?? 0.82, aimed: true, stab: true, still: true, soft: 0.75, after: () => o.done?.() });
      } };
    this.iframesT = len / v + set + 0.3;
    sim.event(EV.WHOOSH, this.x, this.y + 1, this.z);
  }

  // From behind (within 60 degrees of its back), a blow counts nearly double.
  backstab(sim, m) {
    if (!m || Math.abs(wrapAngle(Math.atan2(this.x - m.x, this.z - m.z) - (m.yaw ?? 0))) < 2.1) return 1;
    if (this.fxOk()) sim.casting.burst(FX.FLARE, ELEM.DRAIN, m.x, m.y + 1.2, m.z, 0.3, 0.08, 0.14);
    if (this.r() < 0.12 && sim.time - this.lastSay > 6) this.say(sim, 'class_skill', -1, -1, -1, MOVE_KEYS.indexOf('backstab'));
    return 1.8;
  }

  // Effects only where someone might see them: they share the frame's shapes with the player's spells.
  fxOk() { return this.visible && this.near < 80; }
  ahead(d, up = 1.2) { return [this.x + Math.sin(this.yaw) * d, this.y + up, this.z + Math.cos(this.yaw) * d]; }
  // Somewhere a body can stand near a point: out of walls and boxes.
  clearSpot(sim, x, z) { const o = [x, 0, z]; sim.world.resolve(o, 0.42, sim.world.height(x, z) + 0.2); return [o[0], o[2]]; }

  startSwing(clip, rate, hits, fn, o = {}) {
    if (!this.bank.clips[clip]) clip = 'Sword_Regular_A';
    this.play(clip, rate, o.mask || 'full', o.fade ?? 0.1);
    // (soft: how much of the clip, the rest being how he stood. Some lunges end all but lying down: SOFT_CLIPS.)
    this.actW = o.soft ?? SOFT_CLIPS[clip] ?? 1;
    // (from: begun part-way in, past a clip's slow start. hold: [where, seconds], the pose kept there that long: an arm held
    // up for as long as what it called down is still coming.)
    if (o.from) this.actT = o.from * this.bank.clips[clip].dur;
    this.swing = { clip: this.bank.clips[clip], hits, fn, done: 0, end: o.end ?? 0.92, lunge: o.lunge || 0, still: o.still, root: o.root, after: o.after, tick: o.tick, cut: o.cut, aimed: o.aimed, stab: o.stab, hold: o.hold ? [o.hold[0], o.hold[1]] : null, from: o.from || 0, loop: !!o.loop, blow: !!o.blow, bash: !!o.bash, arc: (o.arc && BOARD_ARCS[o.arc]) || null, maul: (o.maul && MAUL_SWINGS[o.maul]) || null, maulHeld: (o.maul && MAUL_HELD[o.maul]) || null };
  }

  runSwing(dt, sim) {
    const s = this.swing;
    if (!s) return;
    if (this.action !== s.clip) { this.swing = null; this.charge = null; s.cut?.(); return; }
    s.tick?.(dt, this.actT / s.clip.dur);
    if (s.hold && s.hold[1] > 0 && this.actT >= s.hold[0] * s.clip.dur) { this.actT = s.hold[0] * s.clip.dur; s.hold[1] -= dt; }
    // A lance or a spear levelled at what it's for, whatever the clip's fist is doing with it: a thrust goes in point first
    // (aimed: true), a sweep carries the point round (aimed: a turn for each moment of the clip).
    // (A lancer's straight thrust, and a dragoon's, is aimed by his own hold, lanceHold, so the point doesn't jump as the blow begins and ends.)
    if (s.aimed && !(s.aimed === true && (this.style === 'lance' || this.style === 'spear'))) { const a = typeof s.aimed === 'function' ? s.aimed(this.actT / s.clip.dur) : 0; this.aim = Array.isArray(a) ? a : [Math.sin(this.yaw + a), -0.05, Math.cos(this.yaw + a)]; }
    const f = this.actT / s.clip.dur;
    // (A stab: the shaft drawn back through the fist before it goes in and after, so the point clears what's before him
    // between thrusts and is seen to travel. writeProps slides it.)
    if (s.stab && s.hits.length && (this.style === 'lance' || this.style === 'spear')) {
      // (A lancer's lance is fast in his fist behind its vamplate, and a dragoon's spear is in both his: the arms draw it
      // back and drive it, poseLance. Back in
      // the first three fifths of the way to the blow, out through the rest and faster as it goes, held out a moment, and home.)
      const at = s.hits[0], g = clamp((f - s.from) / Math.max(0.02, at - s.from), 0, 1), k = clamp((f - at) / Math.max(0.05, s.end - at), 0, 1);
      this.jabTo = f < at ? (g < 0.6 ? -ease(g / 0.6) : -1 + 2 * ((g - 0.6) / 0.4) ** 2) : k < 0.3 ? 1 : 1 - ease((k - 0.3) / 0.7);
    } else if (s.bash && s.hits.length) {
      // (A lancer's board punched out, upright, his shoulder behind it: drawn in a little, out at the blow, held, and home.)
      const at = s.hits[0], g = clamp((f - s.from) / Math.max(0.02, at - s.from), 0, 1), k = clamp((f - at) / Math.max(0.05, s.end - at), 0, 1);
      this.punchTo = f < at ? (g < 0.55 ? -0.25 * ease(g / 0.55) : -0.25 + 1.25 * ((g - 0.55) / 0.45) ** 2) : k < 0.25 ? 1 : 1 - ease((k - 0.25) / 0.75);
    } else if (s.stab && s.hits.length) { const at = s.hits[0]; this.aimBack = 0.75 * (f < at ? 1 - ease(f / at) ** 2 : ease((f - at) / Math.max(0.05, s.end - at))); }
    while (s.done < s.hits.length && f >= s.hits[s.done]) { s.fn(s.done, sim); s.done++; }
    if (s.lunge && s.done < s.hits.length && f > s.hits[s.done] - 0.25) {
      const v = s.lunge * (this.foe && Math.hypot(this.foe.x - this.x, this.foe.z - this.z) < 1.4 ? 0 : 1);
      this.vx = Math.sin(this.yaw) * v; this.vz = Math.cos(this.yaw) * v;
    }
    // The lancer's charge: a short, fast run behind the board and the couched lance, through what's in the way. Each thing
    // on the line is run through once and thrown aside, and nothing touches him while he runs.
    if (this.charge && s.root) {
      const c = this.charge, v = c.wait > 0 ? 0 : c.left > 0 ? c.v : 0;
      // (A moment set, the lance coming down and the board up, before he goes.)
      if (c.wait > 0) { c.wait -= dt; this.actT = 0; }
      c.left -= v * dt;
      this.vx = Math.sin(c.dir) * v; this.vz = Math.cos(c.dir) * v;
      if (v) {
        const rx = Math.cos(c.dir), rz = -Math.sin(c.dir);
        for (const k of sim.heroWorld.targets) {
          if (c.hitSet.has(k) || !fightable(k) || Math.hypot(k.x - this.x, k.z - this.z) > 1.3 + radiusOf(k)) continue;
          c.hitSet.add(k);
          this.hit(sim, k, (c.dmg ?? 16) * this.power(), c.kind || 'puncture', 60, 0, c.o || { stun: 0.6 });
          c.onHit?.(k);
          const side = Math.sign((k.x - this.x) * rx + (k.z - this.z) * rz) || 1;
          if (radiusOf(k) <= 1 && !c.noShove) { const fw = c.aside ? -3 : 8; sim.casting.shove(k, Math.sin(c.dir) * fw + rx * side * 11, Math.cos(c.dir) * fw + rz * side * 11); }
        }
        c.each?.(dt);
        if (((sim.tick + this.slot) & 3) === 0) sim.event(EV.STEP, this.x, this.y, this.z, 1, 1, this.id);
      }
    }
    // (A dash is over when its ground's covered, whatever's left of the clip.)
    if (this.charge && s.root && this.charge.left <= 0 && this.charge.quick) { const c = this.charge; this.swing = null; this.charge = null; this.stopAction(0.18); c.done?.(); s.after?.(sim); return; }
    if (f >= s.end && !s.loop) { const c = this.charge; this.swing = null; this.charge = null; this.stopAction(0.2); c?.done?.(); s.after?.(sim); }
  }

  // Everything fightable within reach in front of the hero takes the blow (up to `most` of them). Returns what it struck.
  strikeAround(sim, reach, arc, dmg, knock, most = 1, o = {}) {
    const struck = [];
    for (const m of sim.heroWorld.targets) {
      if (!fightable(m)) continue;
      const dx = m.x - this.x, dz = m.z - this.z, d = Math.hypot(dx, dz) - radiusOf(m);
      if (d > reach || Math.abs(m.y - this.y) > 2.5) continue;
      if (Math.abs(wrapAngle(Math.atan2(dx, dz) - this.yaw)) > arc) continue;
      if (this.hit(sim, m, dmg, o.kind || 'gash', o.poise ?? 25, knock, o)) struck.push(m);
      if (struck.length >= most) break;
    }
    if (struck.length) sim.event(EV.WHOOSH, this.x, this.y + 1.2, this.z);
    return struck;
  }

  // o: stun (seconds reeling), shove (m/s, out from fromX/fromZ or the hero), bleed (a cut that runs), dot (a tick of
  // burning or bleeding: no flinch, no sound), quiet (no sound).
  hit(sim, m, dmg, kind = 'gash', poise = 25, knock = 0, o = {}) {
    if (!fightable(m)) return false;
    // (noAggro: a blow that hurts and leaves it after whoever it was after: the paladin's Blessed Shield. Felt as from
    // that one, so the dead don't turn round to look for him either.)
    let by = this;
    if (o.noAggro) { const f = foeOf(m, sim); by = f && f !== sim.player && f !== this ? f : null; }
    else {
      // (Someone else already at it: kept, so the kill can be a rescue or a theft.)
      if (m.heroFoe && m.heroFoe !== this && sim.time - (m.heroFoeT ?? -1e9) < 4) { m.otherFoe = m.heroFoe; m.otherFoeT = sim.time; }
      m.heroFoe = this; m.heroFoeT = sim.time;
      // (Your tank holds what he hits; a twin's ward takes its share of anyone's blow.)
      if (this.hired && this.role === 'tank') { m.tauntBy = this; m.tauntT = sim.time + 5; }
    }
    dmg *= m.shrug ?? 1;
    if (m instanceof Knight) {
      // Velscour's guards hold: a party can hold one off and slip by, not cut it down for the player to find gone.
      // (Never back up to that: the floor used to be put on whatever he had left, so with you at him below two fifths every
      // blow from anyone else gave him all of it back, and with a party at your side he couldn't be killed at all. Your
      // own party's blows count all the way down, as they do on anything else.)
      m.hp = this.hired ? m.hp - dmg * 0.5 : Math.min(m.hp, Math.max(m.maxHp * 0.4, m.hp - dmg * 0.5));
      if (!o.dot) m.onHit(sim, kind, this.x, this.z, poise, null);
      return true;
    }
    const w = sim.heroWorld, was = m.hp;
    m.hp -= dmg;
    if (this.mods?.thirst && !this.dead) this.hp = Math.min(this.maxHp, this.hp + Math.min(dmg, Math.max(0, was)) * this.mods.thirst);
    struck(m, sim, this.x, this.z, poise);
    if (m instanceof Zombie) m.seenHp = m.hp;
    if (!o.dot) m.onHit?.(sim, kind, this.x, this.z, poise, by);
    if (o.stun) w.stun(m, o.stun, by);
    else if (knock && m instanceof Zombie && !m.crawling) m.reel?.(sim, 0.4, this);
    if (o.shove && radiusOf(m) <= 1 && !(m instanceof Gravehart)) {
      const dx = m.x - (o.fromX ?? this.x), dz = m.z - (o.fromZ ?? this.z), L = Math.hypot(dx, dz) || 1;
      sim.casting.shove(m, dx / L * o.shove * 2.2, dz / L * o.shove * 2.2, o.up || 0);
    } else if (!o.dot && !o.quiet && poise >= 50 && radiusOf(m) <= 1 && !(m instanceof Gravehart)) {
      // (Anything heavy moves what it lands on: half a stride back from where it came, a stride for the heaviest.)
      const dx = m.x - (o.fromX ?? this.x), dz = m.z - (o.fromZ ?? this.z), L = Math.hypot(dx, dz) || 1, v = poise >= 90 ? 7 : 4;
      sim.casting.shove(m, dx / L * v, dz / L * v, 0);
    }
    if (o.bleed) w.bleed(this, m, dmg * 0.3);
    // Where it lands: a spark of the class's own colour at the point of the blow, on the tick of it. A heavy blow takes one
    // of the dead off its stride, and the heaviest, near you, holds the world a beat (as your own heavy blows do).
    if (!o.dot && !o.quiet) {
      if (this.fxOk()) {
        const big = Math.min(1, poise / 100), e = o.elem ?? this.hitElem, dx = this.x - m.x, dz = this.z - m.z, L = Math.hypot(dx, dz) || 1, R0 = Math.min(radiusOf(m), 0.6);
        const sx = m.x + dx / L * R0 * 0.6, sy = m.y + 1.15, sz = m.z + dz / L * R0 * 0.6;
        sim.casting.burst(FX.FLARE, e, sx, sy, sz, 0.08 + big * 0.1, 0.22 + big * 0.33, 0.1);
        sim.casting.burst(FX.GLYPH, e, sx, sy, sz, 0.1, 0.25 + big * 0.4, 0.12, { ay: 0, len: Math.random() * 6.28, extra: 11, alpha: 0.8 });
      }
      if (poise >= 50 && !o.stun && m instanceof Zombie && !m.crawling && sim.time - (m.heroReelT ?? -9) > 0.8) { m.heroReelT = sim.time; m.reel?.(sim, 0.28, this); }
      if (poise >= 90 && this.near < 22 && sim.time - (w.heldAt ?? -9) > 1.5) { w.heldAt = sim.time; sim.hitStop?.(0.055); }
    }
    // The blow heard and seen where it lands (main.js, EV.BITE): steel on bone, or on a shell.
    if (!o.dot && !o.quiet && Math.hypot(sim.player.x - m.x, sim.player.z - m.z) < 60) sim.event(EV.BITE, m.x, m.y + 1.1, m.z, Math.min(1, dmg / 20), m instanceof Crab ? 0 : 1);
    if (was > 0 && m.hp <= 0) w.onKill(this, m);
    return true;
  }

  // A shield-bearer's board stays up before him through whatever his other hand is doing (a blow, a cast, a throw), the
  // whole arm held in the guard (src/sim/knight.js holdW). Not through what the board does itself (a bash, a dash behind
  // it, a block), its throw, or a gesture with his arms put away: the clips' own shield arm swung it out flat beside him,
  // or up over his head like a tray.
  keepBoard(clip) {
    return this.style === 'sword_board' && !BOARD_CLIPS.has(clip.name) && !this.free[1] && !this.tossing && !this.surf && !this.gesture && !this.dead && this.stow < 0.5;
  }

  // ---- specials ----

  skill(sim, key, m) {
    const w = sim.heroWorld;
    // (A move raised in their book hits the harder for it, for as long as it's being made: power() reads it.)
    this.moveKey = key;
    const say = () => { if (this.r() < 0.35) this.say(sim, 'class_skill', -1, -1, -1, MOVE_KEYS.indexOf(key)); };
    // (Most of them are in src/sim/heroskills.js; the few here are the ones whose look is drawn by HeroWorld.)
    if (castSkill(this, sim, key, m)) return;
    switch (key) {
      case 'blessed_hammers':
        // Three blessed hammers spiral out round him and keep turning as he fights on: Velscour's paladin's main attack.
        // (A great mace is presented before him in both hands; a mace and board, the mace raised to the sky and the board
        // kept up; anything else, the open hand.)
        this.startSwing(this.style === 'two_hand' ? 'Sword_Block' : this.style === 'sword_board' ? 'LP_cheer' : 'Spell_Simple_Shoot', this.style === 'two_hand' ? 1.4 : 1.0, [this.style === 'sword_board' ? 0.02 : 0.4], () => {
          const rk = rank(this);
          this.hammersUp = true;
          w.zones.push({ kind: 'blessed', owner: this, t: 0, life: 3.2 + 0.5 * rk, n: 3 + Math.floor(rk / 2), a0: Math.random() * 6.28, hitT: new Map(), end: () => { this.hammersUp = false; } });
          if (this.fxOk()) { sim.casting.burst(FX.RING, ELEM.LIGHT, this.x, this.y + 0.06, this.z, 0.3, 1.8, 0.3, { light: 10, lightR: 5 }); sim.event(EV.HERO_FX, 4, this.x, this.y + 1.3, this.z, 7, 0.5); }
        }, this.style === 'sword_board' ? { mask: 'upper', end: 0.05, hold: [0.03, 0.45], aimed: () => [0, 1, 0.02] }
          : { mask: 'upper', maul: this.style === 'two_hand' ? 'present' : null, end: this.style === 'two_hand' ? 0.6 : undefined });
        break;
      case 'charge':
        this.lanceRush(sim, m, { dmg: 18 });
        break;
      case 'shield_wall':
        // Behind the board for a few seconds, and little gets through it from any side.
        this.shieldTarget = 1;
        this.startSwing('Shield_OneShot', 1.3, [0.4], () => {
          this.guardT = 4;
          // Boards of gold stood in a row before him for as long as it holds, a line on the ground, and everything near called onto him.
          const yaw = this.yaw;
          w.zones.push({ kind: 'fx', owner: this, t: 0, life: 4, draw: (c, z) => {
            const k = Math.min(1, z.t * 5, (4 - z.t) * 3), fx = Math.sin(yaw), fz = Math.cos(yaw);
            for (let i = -2; i <= 2; i++) { const a = yaw + i * 0.56, r = 1.5; shield3(c, SHIELDS.TOWER, i % 2 ? ELEM.FROST : ELEM.STORM, this.x + Math.sin(a) * r, this.y + 1.0, this.z + Math.cos(a) * r, 0.72 * Math.min(1, z.t * 6 - Math.abs(i) * 0.3 + 0.6) * Math.min(1, k * 1.5), Math.sin(a), Math.cos(a), 0.7 * k, i === 0 ? 6 * k : 0); }
            c.fx(FX.RING, ELEM.STORM, this.x + fx * 0.3, this.y + 0.06, this.z + fz * 0.3, 1.5, 0, 1, 0, 0, 0.6 * k);
          } });
          for (const k of w.targets) if (fightable(k) && Math.hypot(k.x - this.x, k.z - this.z) < 8) { k.tauntBy = this; k.tauntT = sim.time + 4; k.heroFoe = this; k.heroFoeT = sim.time; }
          if (this.fxOk()) { sim.casting.burst(FX.RING, ELEM.STORM, this.x, this.y + 0.06, this.z, 1, 8, 0.5, { alpha: 0.7 }); sim.event(EV.HERO_FX, 3, this.x + Math.sin(yaw), this.y + 1.1, this.z + Math.cos(yaw), 30); }
        }, { still: true, end: 0.9 });
        break;
      case 'shield_bash':
        this.startSwing('L_ShieldJab', 1.7, [0.55], () => {
          this.strikeAround(sim, 1.8, 0.6, 8 * this.power(), 0, 3, { kind: 'bash', poise: 70, stun: 1.1, shove: 6 });
          if (this.fxOk()) { const f = this.ahead(1.0); sim.casting.burst(FX.KITE, ELEM.STORM, f[0], f[1], f[2], 0.5, 1.1, 0.2, { ax: Math.sin(this.yaw), ay: 0, az: Math.cos(this.yaw), extra: 0.3 }); sim.casting.burst(FX.FLARE, ELEM.STORM, f[0], f[1], f[2], 0.3, 0.9, 0.14); sim.event(EV.HERO_FX, 3, f[0], f[1], f[2], 24); }
        }, { lunge: 2, bash: this.style === 'lance' });
        break;
      case 'jump':
        this.leap(sim, m, LEAPS[key]);
        break;
      default: return;
    }
    say();
  }

  // (Your party keeps pace with you, level for level: src/items/levels.js gives you 7% a level.)
  // (And for one of yours, what their book and their gear add: src/core/partytree.js treeMods, src/items/partygear.js.)
  power() { return (1 + this.person.level * (this.hired ? 0.065 : 0.035)) * (this.buff?.dmg || 1) * (1 + Math.min(this.mods?.dmg || 0, HERO_DMG_CAP)) * (this.mods?.moves?.[this.moveKey]?.power || 1); }

  // The ninja's finisher: the kick, then seven strokes of gold across a circle round the foe, point to point in a
  // seven-pointed star, and everything inside it reels.
  sevenSided(sim, m) {
    if (this.dead || !fightable(m)) return;
    const w = sim.heroWorld;
    this.startSwing('LP_front_kick_02', 1.2, [0.45], () => {
      const cx = m.x, cz = m.z, cy = m.y + 0.7, R = 1.4;
      if (this.fxOk()) {
        for (let k = 0; k < 7; k++) {
          w.later(k * 0.045, () => {
            const a0 = k * 0.8976, a1 = ((k + 3) % 7) * 0.8976;
            const x0 = cx + Math.sin(a0) * R, z0 = cz + Math.cos(a0) * R, x1 = cx + Math.sin(a1) * R, z1 = cz + Math.cos(a1) * R;
            const L = Math.hypot(x1 - x0, z1 - z0);
            sim.casting.burst(FX.BEAM, ELEM.LIGHT, x0, cy, z0, 0.05, 0.02, 0.14, { ax: (x1 - x0) / L, ay: 0, az: (z1 - z0) / L, len: L, light: 6, lightR: 4, extra: 0.02 });
          });
        }
      }
      w.later(0.32, () => {
        if (this.dead) return;
        w.blast(this, cx, cz, m.y, 2.8, 12 * this.power(), { kind: 'gash', poise: 60, stun: 1.1, shove: 7 });
        sim.event(EV.WHOOSH, cx, cy, cz);
      });
      if (this.r() < 0.3) this.say(sim, 'class_skill', -1, -1, -1, MOVE_KEYS.indexOf('ninja_flurry'));
    });
  }

  // Up and down on it: the dragoon's jump, again and again, and the ninja's flying kick. Untouchable in the air.
  // L (LEAPS, and the leaps of src/sim/heroskills.js): T seconds in the air, apex metres up, r the landing's reach, and
  // what the body does on the way: flip (turns forward; negative, backward), roll (sideways), spin (about), back (facing
  // where it came from: a backflip away), lance (the spear in the fist is aimed down the dive and driven into the ground),
  // draw (c, hero, jump) each tick it's in the air, land (hero, sim, jump, x, z) for a landing of its own.
  // o.to: a place to land instead of the foe. o.after: once it's up again.
  leap(sim, m, L, o = {}) {
    this.jump = { t: 0, x0: this.x, z0: this.z, x1: o.to ? o.to[0] : m.x, z1: o.to ? o.to[1] : m.z, phase: 0, foe: o.to ? null : m, aimAt: m, L, o, u: 0, head: this.yaw };
    this.play(L.start || 'NinjaJump_Start', L.startRate || 2, 'full', 0.06);
  }

  // Off the ground for a move that isn't a leap at a foe: a backflip away, a vault. Same body, same rules.
  endJump() {
    this.jump = null; this.bodyFlip = 0; this.bodyRoll = 0; this.aim = null; this.air = 0;
  }

  // A bard's note: plucked, and off after the foe, bending toward it as it flies.
  pluck(sim, m, bare = false) {
    // (With a lute: a few bars on it, and the note comes off the strings. src/sim/heroskills.js. bare: off the hand anyway.)
    if (this.luteP && !bare) { pluckNote(this, sim, m); this.shotCd = rand(0.8, 1.3); return; }
    this.startSwing('Spell_Simple_Shoot', 0.9, [0.5], () => {
      const h = this.handPos('r'), a = Math.atan2(m.x - h[0], m.z - h[2]);
      sim.heroWorld.shots.push({ kind: 'note', owner: this, x: h[0], y: h[1], z: h[2], vx: Math.sin(a) * 11, vy: 0, vz: Math.cos(a) * 11, t: 0, dmg: 7 * this.power(), foe: m, elem: ELEM.ARCANE });
      sim.event(EV.WHOOSH, h[0], h[1], h[2]);
    }, { mask: 'upper' });
    this.shotCd = rand(0.8, 1.3);
  }

  // An arrow: drawn, the string lit in the archer's colour, and loosed.
  shoot(sim, m) {
    this.draw = 0;
    this.startSwing('Spell_Simple_Shoot', 0.7, [0.6], () => this.loose(sim, m, 0, 10 * this.power()), { still: true, mask: 'upper' });
    this.shotCd = rand(0.7, 1.4);
  }

  loose(sim, m, spread, dmg, hush = false) {
    const h = this.handPos('l');
    const ty = m.y + (m instanceof Gravehart ? 1.8 : 1.1);
    const a = Math.atan2(m.x - h[0], m.z - h[2]) + spread, d = Math.hypot(m.x - h[0], m.z - h[2]);
    const v = 42, t = d / v;
    sim.heroWorld.shots.push({ kind: 'arrow', owner: this, x: h[0], y: h[1], z: h[2], vx: Math.sin(a) * v, vy: (ty - h[1]) / t + 2.5 * t, vz: Math.cos(a) * v, t: 0, dmg, elem: this.stringElem });
    if (!hush) sim.event(EV.WHOOSH, h[0], h[1], h[2]);
    this.draw = 0;
    this.bowUntil = sim.time + 0.32;      // (the bow arm stays up behind the arrow a moment)
  }

  // One of his two, thrown: out round a curve and back to the hand it left. The right goes with the whole body behind it;
  // the left with the arm alone and the shoulders turned into it (toss), so he can let one go from each hand turn about.
  // wide: how far out to its side the curve swings. o.cross: the two cross at the far end and come home on each other's side.
  throwBoomerang(sim, m, hand, wide = 1, o = {}) {
    if (this.flight && this.flight.length >= 2) return;
    if (this.flight?.some((f) => f.hand === hand)) hand = hand ? 0 : 1;
    const letGo = () => {
      if (this.flight?.some((f) => f.hand === hand) || !fightable(m)) return;
      const h = this.handPos(hand ? 'l' : 'r');
      const out = o.out ?? Math.min(9, Math.hypot(m.x - this.x, m.z - this.z) + 2.5);
      const dir = Math.atan2(m.x - this.x, m.z - this.z);
      (this.flight ||= []).push({ hand, t: 0, dur: 1.5, x0: h[0], y0: h[1], z0: h[2], dir, out, side: (hand ? -1 : 1) * wide, cross: o.cross, hitSet: new Set(), dmg: (o.dmg ?? 9) * this.power(), x: h[0], y: h[1], z: h[2], glow: ELEM.LIGHT });
      sim.event(EV.WHOOSH, h[0], h[1], h[2]);
    };
    // (The clip lets go a quarter of the way in, as the hand comes past the shoulder; the rest of it is the arm coming down.)
    if (hand) this.toss('l', 0.46, letGo);
    else this.startSwing('OverhandThrow', 1.25, [0.23], letGo, { end: 0.5, mask: this.speed > 0.6 ? 'upper' : 'full' });
    this.shotCd = rand(0.9, 1.5);
  }

  flyThings(dt, sim) {
    if (!this.flight) return;
    for (const f of this.flight) {
      f.t += dt;
      // Out along a curve and back to the hand that threw it, cutting what it passes both ways.
      const u = Math.min(1, f.t / f.dur), a = u * Math.PI * 2;
      if (u >= 0.5 && !f.back) { f.back = true; f.hitSet.clear(); }
      const px = f.x, pz = f.z;
      const fwd = Math.sin(a * 0.5) * f.out, side = f.cross ? Math.sin(a) * f.out * 0.3 * f.side : (1 - Math.cos(a)) * 0.5 * f.out * 0.35 * f.side;
      const h = this.handPos(f.hand ? 'l' : 'r');
      const bx = f.x0 + (h[0] - f.x0) * u, bz = f.z0 + (h[2] - f.z0) * u;
      f.x = bx + Math.sin(f.dir) * fwd + Math.cos(f.dir) * side;
      f.z = bz + Math.cos(f.dir) * fwd - Math.sin(f.dir) * side;
      f.y = f.y0 + (h[1] - f.y0) * u + Math.sin(u * Math.PI) * 0.4;
      f.spin = (f.spin || 0) + dt * 20;
      const tx = f.x - px, tz = f.z - pz, tl = Math.hypot(tx, tz);
      if (tl > 1e-4) { f.tx = tx / tl; f.tz = tz / tl; }
      for (const m of sim.heroWorld.targets) {
        if (!fightable(m) || f.hitSet.has(m) || Math.hypot(m.x - f.x, m.z - f.z) > radiusOf(m) + 0.6 || Math.abs(m.y + 1 - f.y) > 1.6) continue;
        f.hitSet.add(m); this.hit(sim, m, f.dmg, 'gash', 20, 0, { elem: ELEM.LIGHT });
      }
    }
    // Caught: a flash at the hand.
    for (const f of this.flight) {
      if (f.t < f.dur) continue;
      const h = this.handPos(f.hand ? 'l' : 'r');
      if (this.fxOk()) sim.casting.burst(FX.FLARE, ELEM.LIGHT, h[0], h[1], h[2], 0.08, 0.4, 0.2, { light: 4, lightR: 2 });
      if (this.foe && this.r() < 0.06 && sim.time - this.lastSay > 8) this.say(sim, 'class_skill', -1, -1, -1, MOVE_KEYS.indexOf('catch'));
    }
    this.flight = this.flight.filter((f) => f.t < f.dur);
    if (!this.flight.length) this.flight = null;
  }

  updateJump(dt, sim) {
    const j = this.jump, L = j.L || LEAPS.jump, w = sim.heroWorld;
    j.t += dt;
    if (j.phase === 0 && j.t > (L.crouch ?? 0.15)) { j.phase = 1; j.t = 0; this.play(L.air, L.airRate || 1, 'full', 0.08); sim.event(EV.WHOOSH, this.x, this.y + 1, this.z); }
    if (j.phase === 1) {
      const u = Math.min(1, j.t / L.T);
      if (j.foe && fightable(j.foe)) { j.x1 = j.foe.x; j.z1 = j.foe.z; }
      const head = Math.abs(j.x1 - j.x0) + Math.abs(j.z1 - j.z0) < 0.05 ? j.head : Math.atan2(j.x1 - j.x0, j.z1 - j.z0), short = j.o.to ? 0 : L.short ?? 1.2;
      const ex = j.x1 - Math.sin(head) * short, ez = j.z1 - Math.cos(head) * short;
      // (Out of the crouch fast and hanging at the top, as a leap is: not a steady slide along its arc.)
      // A plain arc; or (snap) up fast, a moment hung at the top, and down faster than it rose, most of the ground covered
      // on the way up: a leap that means to land on something.
      const along = L.snap ? (u < 0.6 ? 0.82 * (1 - (1 - u / 0.6) ** 1.6) : 0.82 + 0.18 * (u - 0.6) / 0.4) : L.hang ? u * u * (3 - 2 * u) * 0.35 + u * 0.65 : u;
      this.x = j.x0 + (ex - j.x0) * along; this.z = j.z0 + (ez - j.z0) * along;
      this.air = (L.snap ? (u < 0.42 ? 1 - (1 - u / 0.42) ** 2 : u < 0.6 ? 1 : 1 - ((u - 0.6) / 0.4) ** 2.4) : Math.sin(u * Math.PI)) * L.apex;
      this.y = sim.world.height(this.x, this.z) + this.air;
      this.vx = 0; this.vz = 0;
      this.iframesT = 0.1;
      j.u = u; j.head = head;
      // The body over itself: tucked through the middle of the leap, open at both ends, so it lands on its feet.
      // (Turned over by the top of it, so the fall is straight and the feet are under him.)
      const tu = L.snap ? Math.min(1, u / 0.62) : u, turn = tu * tu * (3 - 2 * tu);
      this.bodyFlip = (L.flip || 0) * 6.2832 * turn;
      this.bodyRoll = (L.roll || 0) * 6.2832 * turn;
      this.yaw = this.faceYaw = wrapAngle((L.back ? head + Math.PI : head) + (L.spin || 0) * 6.2832 * turn);
      // The spear in the fist, up on the rise and down on the dive.
      if (L.lance) { const up = (L.snap ? (u < 0.45 ? 0.9 - u * 1.4 : 0.27 - (u - 0.45) * 3.2) : Math.cos(u * Math.PI) * 0.9 - 0.25 * u), n = Math.hypot(1, up); this.aim = [Math.sin(head) / n, up / n, Math.cos(head) / n]; }
      L.tick?.(this, sim, j, dt);
      if (u >= 1) {
        j.phase = 2; j.t = 0; this.air = 0; this.y = sim.world.height(this.x, this.z);
        this.bodyFlip = 0; this.bodyRoll = 0; this.yaw = this.faceYaw = L.back ? wrapAngle(head + Math.PI) : head;
        this.play(L.landClip || 'NinjaJump_Land', L.landRate || 1.6, 'full', 0.05);
        const fx = this.x + Math.sin(head) * 0.9, fz = this.z + Math.cos(head) * 0.9;
        if (L.land) L.land(this, sim, j, fx, fz);
        else {
          if (this.fxOk()) {
            sim.casting.burst(FX.FLARE, L.elem, fx, this.y + 0.25, fz, 0.3, L.r * 0.7, 0.2, { light: 10, lightR: 6 });
            sim.casting.burst(FX.RING, L.elem, fx, this.y + 0.05, fz, 0.4, L.r + 0.5, 0.4);
          }
          sim.event(EV.GROUND, this.x, this.y, this.z);
          w.blast(this, fx, fz, this.y, L.r, L.dmg * this.power(), { kind: L.lance ? 'puncture' : 'bash', poise: 70, shove: 5, ...(L.o || {}) });
        }
        // The dragoon's own spear goes into the ground where he lands, stands there a moment in its light, and is back in his fist.
        if (L.lance) {
          // (At the slant it came down on, its point a stride and a half before him and his fist still on the haft.)
          const reach = this.mainP?.reach ?? 1.4, d = norm([Math.sin(head) * 0.85, -1, Math.cos(head) * 0.85]);
          const px = this.x + Math.sin(head) * 1.3, pz = this.z + Math.cos(head) * 1.3;
          const gx = px - d[0] * reach * 0.76, gy = this.y - d[1] * reach * 0.76, gz = pz - d[2] * reach * 0.76;
          const x = norm(cross(d, [0, 1, 0])), z = cross(x, d);
          this.free[0] = new Float32Array([x[0], x[1], x[2], 0, d[0], d[1], d[2], 0, z[0], z[1], z[2], 0, gx, gy, gz, 1]);
          this.aim = null;
          this.gripAt = [gx, gy, gz];
          w.zones.push({ kind: 'planted', owner: this, x: px, z: pz, y: this.y, dir: head, t: 0, life: 0.5, elem: L.elem, len: reach, at: [gx, gy, gz], d, end: () => { this.free[0] = null; this.gripAt = null; } });
        }
        this.leaps++;
      }
    } else if (j.phase === 2 && j.t > (L.rest ?? 0.4)) { const after = j.o.after; this.endJump(); this.stopAction(0.2); after?.(); }
  }

  // Where a hand is now (the fist's middle).
  handPos(side) {
    const j = side === 'l' ? this.J.handL : this.J.handR, wt = this.pose.wt;
    return [wt[j * 3], wt[j * 3 + 1], wt[j * 3 + 2]];
  }

  // The bowstring, while drawn: the archer's own colour, tip to fist to tip.
  strings(sim) {
    const s = this.swing;
    const drawing = this.style === 'bow' && s && s.clip.name === 'Spell_Simple_Shoot' && s.done === 0;
    this.draw = damp(this.draw, drawing ? 1 : 0, drawing ? 8 : 14, 1 / 120);
    this.nock = null;
    if (this.style === 'bow') {
      // The arms' own part in it (poseBow): the bow arm up while it's drawn and a moment after, the string hand back as far
      // as it's drawn, and how high it's aimed (at the foe's chest; or at the sky, for arrows meant to come down on them).
      const up = (drawing || sim.time < this.bowUntil) && !this.dead, m = this.foe;
      this.bowW = damp(this.bowW, up ? 1 : 0, up ? 16 : 7, 1 / 120);
      // (As it's loosed the string hand snaps back a hand's width past the cheek and stays a moment, then comes forward for the next.)
      const loosed = !drawing && sim.time < this.bowUntil - 0.12;
      this.pull = damp(this.pull, drawing ? 1 : loosed ? 1.22 : 0, drawing ? 7 : loosed ? 30 : 5, 1 / 120);
      const want = this.bowLoftT > 0 ? 1.05 : m && fightable(m) ? clamp(Math.atan2(m.y + 1.1 - (this.y + 1.4), Math.hypot(m.x - this.x, m.z - this.z) || 1), -0.5, 0.6) : 0;
      this.bowPitch = damp(this.bowPitch, want, 10, 1 / 120);
    }
    // (At rest the string's still there, straight between the tips and only faintly lit: kit.py cut the mesh's away.)
    if (!this.visible || !this.bowTips || this.near > 70) return;
    const [top, bot] = this.bowTips, k = Math.max(0.3, this.draw);
    if (this.draw < 0.05) { sim.heroWorld.cord(top, bot, this.stringElem, k); return; }
    const nock = this.handPos('r');
    const mid = [(top[0] + bot[0]) / 2, (top[1] + bot[1]) / 2, (top[2] + bot[2]) / 2];
    // (The arrow on the string: from the fingers that hold it to a hand's width past the bow.)
    if (drawing && this.pull > 0.25) { const g = this.handPos('l'), dx = g[0] - nock[0], dy = g[1] - nock[1], dz = g[2] - nock[2], L = Math.hypot(dx, dy, dz) || 1; this.nock = [nock[0], nock[1], nock[2], dx / L, dy / L, dz / L, L + 0.16]; }
    const at = [mid[0] + (nock[0] - mid[0]) * this.draw, mid[1] + (nock[1] - mid[1]) * this.draw, mid[2] + (nock[2] - mid[2]) * this.draw];
    sim.heroWorld.cord(top, at, this.stringElem, k);
    sim.heroWorld.cord(at, bot, this.stringElem, k);
  }

  // ---- the shield ride: down the Fall like the player rides it, sideways on the board ----

  updateSurf(dt, sim, world) {
    const s = this.surf, line = THE_FALL.line, n = line.length;
    // Gravity along the road's own pitch, less the drag of the snow-dust and the air.
    const i = Math.max(1, Math.min(n - 1, s.i));
    const a = line[i - 1], b = line[i];
    const seg = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const drop = (THE_FALL.y[i] - THE_FALL.y[i - 1]) / seg;     // how far it falls per metre ridden (the line runs foot to top)
    s.v = clamp(s.v + (9.8 * drop * 0.9 - 0.017 * s.v * s.v - 0.4) * dt, 3, 24);
    s.age = (s.age || 0) + dt;
    s.d -= s.v * dt;                 // distance from the foot, going down
    while (s.i > 1 && THE_FALL.s[s.i - 1] > s.d) s.i--;
    const k = s.i, p0 = line[k - 1], p1 = line[k];
    const L = (THE_FALL.s[k] - THE_FALL.s[k - 1]) || 1, u = clamp((s.d - THE_FALL.s[k - 1]) / L, 0, 1);
    const dirx = (p0[0] - p1[0]) / L, dirz = (p0[1] - p1[1]) / L;
    s.wob += dt * (0.7 + s.v * 0.05);
    const lane = s.lane + Math.sin(s.wob) * 1.6;
    const x = p0[0] + (p1[0] - p0[0]) * u - dirz * lane, z = p0[1] + (p1[1] - p0[1]) * u + dirx * lane;
    this.vx = (x - this.x) / dt; this.vz = (z - this.z) / dt;
    this.x = x; this.z = z;
    // (Riding high enough that the board shows over the drawn ground, which can sit a hand above the sampled height.)
    this.y = sim.world.height(x, z) + boardLift(s.age);
    boardLie(sim, s, x, z, dt);
    this.speed = 0;
    // (The road's a line of straight pitches: its heading, eased round each bend, so neither he nor the board turns in a tick.)
    const travel = Math.atan2(dirx, dirz);
    s.travel = s.travel === undefined ? travel : wrapAngle(s.travel + clamp(wrapAngle(travel - s.travel), -BOARD_TURN * dt, BOARD_TURN * dt));
    // Side-on, leading foot downhill, leaning into the line (turned to it as they hop on: sideOn).
    this.yaw = this.faceYaw = sideOn(this.yaw, s, dt);
    // Through anything on the road.
    for (const m of world.targets) {
      if (!fightable(m) || s.hitSet.has(m) || Math.hypot(m.x - x, m.z - z) > radiusOf(m) + 1.1) continue;
      s.hitSet.add(m); this.hit(sim, m, 10 + s.v, 'gash', 60, 6);
      if (this.r() < 0.4) this.say(sim, 'surf_hit', -1, -1, MOB_KEYS.indexOf(mobKind(m)));
    }
    // Now and then the steep pitches throw someone.
    if (!s.crash && s.v > 17 && this.r() < dt * 0.02) {
      s.crash = 1.4; this.play('LP_fall', 1, 'full', 0.08); this.say(sim, 'surf_crash');
      s.v *= 0.4;
    }
    if (s.crash) { s.crash -= dt; s.v *= 1 - dt * 2; if (s.crash <= 0) { s.crash = 0; this.stopAction(0.3); } }
    this.boardFight(dt, sim, world);
    if (s.d <= 20 || townDist(x, z) < -10) world.surfDone(this);
  }

  // From the board: whatever's in reach and in sight is shot, thrown at, or struck by a spell from where they ride, of their
  // own accord. The legs stay on the board (the crouch is under everything, Knight.animate's rideW) and the arms do it:
  // play() makes any whole-body clip the arms' and the chest's alone while riding. A move that turns the body to its foe
  // is let turn the chest only: the board keeps the hips side-on.
  boardFight(dt, sim, world) {
    const s = this.surf;
    this.runSwing(dt, sim);
    const kit = BOARD_SHOTS[this.person.cls];
    s.fireCd = (s.fireCd ?? rand(0.6, 1.6)) - dt;
    if (!kit || s.crash || this.dead) { s.foe = null; return; }
    let m = null, best = kit.far;
    for (const k of world.targets) {
      if (!fightable(k)) continue;
      const d = Math.hypot(k.x - this.x, k.z - this.z) - radiusOf(k);
      if (d >= kit.near && d < best) { best = d; m = k; }
    }
    s.foe = m;
    if (!m) return;
    this.faceYaw = Math.atan2(m.x - this.x, m.z - this.z);
    if (s.fireCd > 0 || this.swing || this.tossing || this.flight?.length >= 2) return;
    // (A bow or a rang has to be out of its place on his back first: stepStow brings it while there's something to shoot.)
    if (kit.inHand && this.stow > 0.2) return;
    if (!this.lineTo(sim, m, best)) return;
    const yaw = this.yaw, face = this.faceYaw;
    kit.fire(this, sim, m);
    this.yaw = yaw; this.faceYaw = face;
    s.fireCd = rand(kit.cd[0], kit.cd[1]);
  }

  // (On the board the legs are the board's: a move that would take the whole body takes the arms and the chest alone. A fall
  // off it is the whole body's.)
  play(name, rate, mask = 'full', fade) { super.play(name, rate, this.surf && !this.surf.crash && mask === 'full' ? 'upper' : mask, fade); }

  // ---- your party's ways of fighting ----------------------------------------------------------------------------------

  // From a place the party was given (HeroWorld.stance): the healer's distance, a dragon's flank, out of a whirlwind's
  // reach. Walk there; strike or shoot whatever's in reach from it.
  fightFrom(sim, world, m, d, R, to) {
    const [px, pz] = this.post, dp = Math.hypot(px - this.x, pz - this.z);
    this.goal = dp > 0.7 ? { x: px, z: pz, speed: dp > 5 ? 7 : 3.2, stop: 0.35, face: to } : null;
    this.shieldTarget = d < 4 ? (this.style === 'lance' ? 1 : this.shieldStyle ? 0.58 : 0) : 0;
    const line = this.lineTo(sim, m, d);
    // (Any move that doesn't take him off the place he was given.)
    if (this.gcd <= 0) {
      const pickS = chooseSkill(this, sim, world, m, d, R, line, null, true);
      if (pickS) { pickS.t = pickS.cd * rand(0.9, 1.3) * (1 - (this.mods?.tempo || 0)); this.gcd = pickS.gcd ?? rand(1.1, 2); this.used[pickS.key] = sim.time; this.skill(sim, pickS.key, m); return; }
      this.gcd = 0.3;
    }
    if (this.shotCd > 0) return;
    if (this.role === 'heal') return;
    if (this.cls.ranged) {
      if (line && d <= this.cls.range + 2) {
        if (this.style === 'bow') this.shoot(sim, m);
        else if (this.person.cls === 'bard') this.pluck(sim, m);
        else this.throwBoomerang(sim, m, (this.throwN = (this.throwN || 0) + 1) % 2);
      }
      return;
    }
    if (d - R < this.blows[0].reach - 0.1 && Math.abs(wrapAngle(to - this.yaw)) < 0.8) this.blow(sim, m);
  }

  // On the board with you, wherever you ride yours. Each has a place in a loose wedge behind you, out to either side of you
  // where they're seen and not in your way: the first two a little behind your shoulders, the others further back and wider.
  // It drifts a little (nobody rides on a rail). Now and then one has a place out ahead instead (s.lead: HeroWorld.boardLeads)
  // and takes the lead, mostly when you ease off and let them by: they keep the pace you had and ride on past, never a burst
  // of speed out in front of you. Kept at the place by pace and by a carve, and both eased as a board has them (it gathers
  // speed and sheds it over seconds, and a turn builds and dies away), so nobody twitches from one heading to another. Off it
  // a little after you step off yours, each in their own time; and not straight back on (HeroWorld.companion).
  updateFreeSurf(dt, sim, world) {
    const s = this.surf, p = sim.player;
    s.age = (s.age || 0) + dt;
    const pv = Math.hypot(p.vx || 0, p.vz || 0);
    // (Your way, as the party has it: the way you're going, eased. Not where you look, which swings about.)
    const ux = world.head[0], uz = world.head[1];
    s.drift = (s.drift ?? Math.random() * 6.28) + dt * (0.3 + 0.05 * s.i);
    const L = s.lead, row = Math.floor(s.i / 2), sd = s.i % 2 ? 1 : -1;
    const back = L ? -L.ahead : 3.4 + row * 4 + Math.sin(s.drift * 0.8) * 1.1;
    const side = L ? L.side : sd * (2.9 + row * 1.9 + Math.sin(s.drift) * 0.6);
    const tx = p.x - ux * back + uz * side, tz = p.z - uz * back - ux * side;
    let dx = tx - this.x, dz = tz - this.z;
    // (Left far behind, stuck on something, it's brought up, but only from out of sight behind you, and only as far as a
    // way back down your line, to ride up from there: never put down beside you out of nowhere.)
    if (Math.hypot(dx, dz) > 45 && (this.x - p.x) * ux + (this.z - p.z) * uz < -30) {
      this.x = this.lastX = p.x - ux * 22 + uz * side; this.z = this.lastZ = p.z - uz * 22 - ux * side;
      s.v = Math.max(s.v, pv); s.travel = Math.atan2(ux, uz); s.turnV = 0; s.avoid = 0;
      dx = tx - this.x; dz = tz - this.z;
    }
    const along = dx * ux + dz * uz, across = dx * uz - dz * ux;
    // Pace: the slope under the board carries them as yours carries you (src/sim/surf.js: gravity down it, the ground and
    // the air against it), and they ride it to keep their place, pumping or dragging a heel, never harder than BOARD_CTL: up
    // to it a little faster than you (much faster only from far behind), past it a little slower; a leader not yet ahead
    // keeps the pace you had before you eased off (HeroWorld.pace). Slow sharper than they can and they come by you.
    const gain = along > 0 ? Math.min(along * 0.5, along > 10 ? 6 : L ? Math.max(1.4, (world.pace || 0) - pv) : 3) : Math.max(along * 0.6, -4);
    const want = clamp(pv + gain, Math.min(2, pv * 0.5), BOARD_TOP);
    const fx = Math.sin(s.travel), fz = Math.cos(s.travel), H = sim.world;
    const grade = (H.height(this.x - fx * 1.5, this.z - fz * 1.5) - H.height(this.x + fx * 1.5, this.z + fz * 1.5)) / 3, gl = Math.hypot(1, grade);
    const slope = 14 * grade / gl - 1.68 / gl - 0.0091 * s.v * s.v;
    // (Well behind its place, after a knock off something, it works harder at it.)
    const pump = BOARD_CTL[1] * (along > 12 ? 1.6 : 1);
    s.v = clamp(s.v + (slope + clamp((want - s.v) * 1.6 - slope, -BOARD_CTL[0], pump)) * dt, Math.min(2, pv * 0.5), BOARD_TOP);
    // The carve: toward the place, never more than BOARD_OFF off your way; the turn eased in and out. And round what's on
    // its line ahead, a trunk or a rock, as you'd carve round it (boardLook): it used to ride into them and pop out a stride.
    this.boardLook(dt, sim, s, across);
    const wantH = Math.atan2(ux, uz) + clamp(Math.atan2(across, 6 + Math.max(0, along)), -BOARD_OFF, BOARD_OFF) + s.avoid;
    const rate = clamp(wrapAngle(wantH - s.travel) * 2.2, -BOARD_TURN, BOARD_TURN);
    s.turnV = (s.turnV || 0) + clamp(rate - (s.turnV || 0), -5 * dt, 5 * dt);
    s.travel = wrapAngle(s.travel + s.turnV * dt);
    const out = surfPos, mx = Math.sin(s.travel), mz = Math.cos(s.travel);
    out[0] = this.x + mx * s.v * dt; out[1] = this.y; out[2] = this.z + mz * s.v * dt;
    sim.world.resolve(out, 0.4, this.y + 0.2);
    // (Into a trunk or a rock it's slowed by what of the way it lost; pushed aside, it slides, never faster for it. And the
    // push itself is a sidestep at most, BOARD_SHOVE a second, however deep in it was: a low rock on a slope is under the
    // board from above it and round it from below, and pushed straight out a rider jumped four metres in a tick.)
    const wx = mx * s.v * dt, wz = mz * s.v * dt, fx0 = out[0] - this.x, fz0 = out[2] - this.z;
    const got = (fx0 * mx + fz0 * mz) / Math.max(1e-4, s.v * dt);
    let ex = fx0 - wx, ez = fz0 - wz;
    const el = Math.hypot(ex, ez);
    if (el > BOARD_SHOVE * dt) { ex *= BOARD_SHOVE * dt / el; ez *= BOARD_SHOVE * dt / el; }
    const gx = wx + ex, gz = wz + ez;
    if (got < 0.8) s.v = Math.max(Math.min(2, s.v), s.v * (got < 0.25 ? Math.max(0, got) : 0.4 + 0.6 * got));
    const gs = Math.hypot(gx, gz) / dt, gk = gs > s.v ? s.v / gs : 1;
    this.vx = gx / dt * gk; this.vz = gz / dt * gk;
    this.x += gx; this.z += gz;
    this.y = sim.world.height(this.x, this.z) + boardLift(s.age);
    boardLie(sim, s, this.x, this.z, dt);
    this.speed = 0;
    this.yaw = this.faceYaw = sideOn(this.yaw, s, dt);
    // (Wanting by: a leader not yet well out ahead of you. Auto-play eases off for them: src/ui/autobrain.js letPass.)
    this.wantsLead = !!L && (this.x - p.x) * ux + (this.z - p.z) * uz < Math.max(1.5, L.ahead * 0.6);
    this.boardFight(dt, sim, world);
    // Off it a while after you are, each in their own time (sooner if you've stopped): a step off yours for a moment, or a
    // hop, isn't the end of the ride.
    s.off = p.surfing ? 0 : (s.off || 0) + dt;
    s.offAfter ??= rand(0.45, 1.1);
    // (Never off it onto a rock it's riding over: on along a little till the ground's clear, or the body is put out of the rock.)
    if (p.dead || ((s.off > s.offAfter || (s.off > 0.2 && pv < 2)) && (this.clearUnder(sim) || s.off > s.offAfter + 1.5))) {
      this.surf = null; this.stopAction(0.2); this.wantsLead = false;
      const g = sim.world.height(this.x, this.z);
      this.stepOffY = Math.max(0, this.y - g); this.y = g;
      this.boardCool = sim.time + 2.2;
      sim.event(EV.LAND, this.x, this.y, this.z, 0.4);
    }
  }

  // Room to stand where it is: nothing there that would push a body on its feet aside (a rock under the board).
  clearUnder(sim) {
    const q = surfLook;
    q[0] = this.x; q[1] = this.y; q[2] = this.z;
    sim.world.resolve(q, 0.4, sim.world.height(this.x, this.z) + 0.2);
    return Math.hypot(q[0] - this.x, q[2] - this.z) < 0.2;
  }

  // What's on a rider's line ahead: two looks down it, near and far (further the faster it goes), ten times a second; a body
  // that would be pushed aside there is a thing to carve round, to the side the push is (dead ahead, the side it's going
  // to anyway), harder the nearer it is. Eased in and out of: s.avoid, off the way it would otherwise go.
  boardLook(dt, sim, s, across) {
    s.lookT = (s.lookT || 0) - dt;
    if (s.lookT <= 0) {
      s.lookT = 0.08;
      const fx = Math.sin(s.travel), fz = Math.cos(s.travel), look = clamp(s.v * 0.55, 3, 11);
      let best = 0;
      for (const k of [0.45, 1]) {
        const q = surfLook, ox = this.x + fx * look * k, oz = this.z + fz * look * k;
        q[0] = ox; q[1] = this.y; q[2] = oz;
        sim.world.resolve(q, 0.95, this.y + 0.2);
        const px = q[0] - ox, pz = q[2] - oz, pl = Math.hypot(px, pz);
        if (pl < 0.02) continue;
        const sideP = px * fz - pz * fx;
        const dir = Math.abs(sideP) > pl * 0.2 ? Math.sign(sideP) : across !== 0 ? Math.sign(across) : (s.i % 2 ? 1 : -1);
        const a = dir * Math.min(0.9, Math.atan2(pl + 0.8, look * k) * 1.6);
        if (Math.abs(a) > Math.abs(best)) best = a;
      }
      s.avoidTo = best;
    }
    s.avoid = damp(s.avoid || 0, s.avoidTo || 0, s.avoidTo ? 9 : 3, dt);
  }

  // (On the board the feet are on it where poseRide put them: the ground under it isn't theirs to find. Back to none, eased.)
  solveGround(dt, sim) {
    if (!(this.surf && !this.surf.crash && this.rideW > 0.01)) { super.solveGround(dt, sim); return; }
    this.groundLift = damp(this.groundLift, 0, 9, dt);
    if (Math.abs(this.groundLift) < 1e-4) return;
    const { wt } = this.pose;
    for (let j = 0; j < this.rig.count; j++) wt[j * 3 + 1] += this.groundLift;
  }

  // (Where the hips are now, for what's kept at them: putAway.)
  hipNow() { hipFrame(this.pose, this.hipJ, this.hipQ, this.hipT); }

  // ---- what's in the hands -------------------------------------------------------------------------------------------

  writeProps(out, off) {
    super.writeProps(out, off);     // main: the right fist's hold. off: the shield on the forearm.
    const { pose, J } = this;
    const wq = pose.wq, wt = pose.wt;
    const zero = (o) => { for (let i = 0; i < 16; i++) out[o + i] = 0; };
    const fromHand = (o, j, q, t) => {
      quatMul(propQ, 0, wq, j * 4, q, 0);
      quatRotate(propT, 0, wq, j * 4, t, 0);
      propT[0] += wt[j * 3]; propT[1] += wt[j * 3 + 1]; propT[2] += wt[j * 3 + 2];
      mat4FromQT(propM, propQ, 0, propT, 0);
      out.set(propM, o);
    };
    if (this.dead && this.deadT > 1.5) { zero(off); zero(off + 16); }
    // The bow rides in the left fist, limbs up, string toward the archer: the right hand is for the arrow.
    if (this.style === 'bow') {
      const h = J.handL * 3, e = J.foreL * 3;
      const d = norm([wt[h] - wt[e], wt[h + 1] - wt[e + 1], wt[h + 2] - wt[e + 2]]);
      const kq = [0, 0, 0];
      quatRotate(kq, 0, wq, J.handL * 4, this.bank.grip.l.knuckles, 0);
      const y = norm(orth(kq, d)), z = norm(orth([-d[0], -d[1], -d[2]], y)), x = cross(y, z);
      const q = matToQuat(x, y, z);
      const fist = [0, 0, 0]; quatRotate(fist, 0, wq, J.handL * 4, this.fistOff, 0);
      propT[0] = wt[h] + fist[0]; propT[1] = wt[h + 1] + fist[1]; propT[2] = wt[h + 2] + fist[2];
      propQ.set(q);
      mat4FromQT(propM, propQ, 0, propT, 0);
      out.set(propM, off);
      zero(off + 16);
    } else if (this.style === 'daggers' || this.style === 'boomerang') {
      fromHand(off + 16, J.handL, this.offQ, this.offT);
    } else if (!this.shieldStyle) zero(off + 16);
    // In flight, a boomerang leaves its hand and spins along its curve.
    if (this.flight) {
      for (const f of this.flight) {
        const o = off + (f.hand ? 16 : 0);
        const c = Math.cos(f.spin || 0), s = Math.sin(f.spin || 0);   // (Thrown this tick, it hasn't turned yet.)
        // Spinning about its own face, and banked about the way it's flying: nearly on edge as it leaves the hand, laid
        // nearly flat by the far end of its loop, a little tipped on the way home (as Velscour's rang flies).
        const u = Math.min(1, f.t / f.dur), k = Math.min(1, u / 0.5), e = k * k * (3 - 2 * k);
        const bank = (u < 0.5 ? 1.15 - 0.9 * e : 0.22) * f.side;
        const tx = f.tx ?? Math.sin(f.dir), tz = f.tz ?? Math.cos(f.dir);
        const a = bankAbout([c, 0, -s], tx, tz, bank), b = bankAbout([s, 0, c], tx, tz, bank), n = bankAbout([0, -1, 0], tx, tz, bank);
        out.set([a[0], a[1], a[2], 0, b[0], b[1], b[2], 0, n[0], n[1], n[2], 0, f.x, f.y, f.z, 1], o);
      }
    }
    // The board: on the back, or under the feet on the Fall.
    const bo = off + 32;
    if (this.surf) {
      const t = this.surf.travel ?? this.yaw;
      // Ridden as you ride yours (src/sim/playerbody.js): on the ground's lie, face down, its point the way it's going.
      const n = this.surf.n || [0, 1, 0], h = [Math.sin(t), 0, Math.cos(t)], a = h[0] * n[0] + h[2] * n[2];
      const y = norm([n[0] * a - h[0], n[1] * a, n[2] * a - h[2]]), z = n, x = cross(y, z);
      propQ.set(matToQuat(x, y, z));
      propT[0] = this.x; propT[1] = this.y - 0.1; propT[2] = this.z;
      mat4FromQT(propM, propQ, 0, propT, 0);
      // A shield-bearer rides their own board.
      for (let i = 0; i < 12; i++) propM[i] *= HERO_SHIELD;
      out.set(propM, this.shieldStyle ? off + 16 : bo);
      if (this.shieldStyle) zero(bo);
    } else if (this.backP && !(this.dead && this.deadT > 1.5)) {
      fromHand(bo, J.spine3, this.backQ, this.backT); for (let i = 0; i < 12; i++) out[bo + i] *= HERO_SHIELD;
      // Swung out from its top strap (poseBack): about its own width, its foot out from him.
      if (this.backSwing > 1e-3) {
        const sx = Math.hypot(out[bo], out[bo + 1], out[bo + 2]), sy = Math.hypot(out[bo + 4], out[bo + 5], out[bo + 6]), top = this.backTop / sy;
        quatAxisAngle(BK_Q, 0, out[bo] / sx, out[bo + 1] / sx, out[bo + 2] / sx, this.backSwing);
        for (let k = 0; k < 3; k++) BK_O[k] = out[bo + 12 + k] + out[bo + 4 + k] * top;
        for (const c of [0, 4, 8]) { BK_V[0] = out[bo + c]; BK_V[1] = out[bo + c + 1]; BK_V[2] = out[bo + c + 2]; quatRotate(BK_V, 0, BK_Q, 0, BK_V, 0); out[bo + c] = BK_V[0]; out[bo + c + 1] = BK_V[1]; out[bo + c + 2] = BK_V[2]; }
        for (let k = 0; k < 3; k++) BK_V[k] = out[bo + 12 + k] - BK_O[k];
        quatRotate(BK_V, 0, BK_Q, 0, BK_V, 0);
        for (let k = 0; k < 3; k++) out[bo + 12 + k] = BK_O[k] + BK_V[k];
      }
    }
    else zero(bo);
    // A lancer's board in his hold: upright before him, square to what he faces, on the forearm that lies across behind it
    // (poseLance), hung from it so its top's at his chin and he sees over it. Turned to his left, out of the way, as the
    // lance sweeps past.
    if (this.style === 'lance' && this.lanceW * this.boardW > 0.01 && out[off + 31] !== 0 && !this.free[1] && !this.surf) {
      const w = ease(this.lanceW * this.boardW * (1 - this.stow)), u = this.rig.height / 1.8, a = this.yaw - 0.16 + 1.3 * (this.sweepW || 0), fs = Math.sin(a), fc = Math.cos(a), si = this.opts.shieldScale, lx = Math.cos(this.yaw) * 0.075 * u, lz = -Math.sin(this.yaw) * 0.075 * u;
      // (Its top a little back toward him, more as he runs, forward as it's punched out.)
      const tip = 0.07 + 0.16 * this.rushW - 0.2 * Math.max(0, this.punch || 0), up = norm([-fs * tip, 1, -fc * tip]), back = norm(orth([-fs, 0, -fc], up)), q1 = matToQuat(cross(up, back), up, back);
      const h = J.handL * 3, e = J.foreL * 3, drop = (0.17 - 0.05 * this.rushW) * u;
      // (A hand's breadth to his left of the forearm's middle, its right edge turned back toward him: the lance passes outside it.)
      const tx = wt[h] * 0.5 + wt[e] * 0.5 + fs * 0.11 * u + lx, ty = wt[h + 1] * 0.5 + wt[e + 1] * 0.5 - drop, tz = wt[h + 2] * 0.5 + wt[e + 2] * 0.5 + fc * 0.11 * u + lz, o = off + 16;
      const q0 = matToQuat([out[o] / si, out[o + 1] / si, out[o + 2] / si], [out[o + 4] / si, out[o + 5] / si, out[o + 6] / si], [out[o + 8] / si, out[o + 9] / si, out[o + 10] / si]);
      quatNlerp(propQ, 0, q0, 0, q1, 0, w);
      propT[0] = out[o + 12] + (tx - out[o + 12]) * w; propT[1] = out[o + 13] + (ty - out[o + 13]) * w; propT[2] = out[o + 14] + (tz - out[o + 14]) * w;
      mat4FromQT(propM, propQ, 0, propT, 0);
      for (let i = 0; i < 12; i++) propM[i] *= si;
      out.set(propM, o);
    }
    // The main hand's weapon pointed where a move wants it (a dragoon's spear down his dive), still in the fist.
    if (this.aim && out[off + 15] !== 0) {
      const y = norm(this.aim), x = norm(cross(y, Math.abs(y[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])), z = cross(x, y);
      out.set([x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0], off);
      const slid = this.aimBack + (this.carryBack || 0);
      if (slid) { out[off + 12] -= y[0] * slid; out[off + 13] -= y[1] * slid; out[off + 14] -= y[2] * slid; }
    }
    // A bard's lute: across the back, or in the hands (afterPose put it there), or on its way round his right side between.
    // The sword is at the left hip while the hands are on the lute.
    if (this.luteP) {
      const lo = off + 48, w = this.luteW, e = w * w * (3 - 2 * w), j = J.spine3;
      if (this.dead && this.deadT > 1.5) zero(lo);
      else {
        quatMul(propQ, 0, wq, j * 4, this.luteBackQ, 0);
        quatRotate(propT, 0, wq, j * 4, this.luteBackT, 0);
        propT[0] += wt[j * 3]; propT[1] += wt[j * 3 + 1]; propT[2] += wt[j * 3 + 2];
        if (e > 0.001) {
          if (!this.luteLive) {
            quatMul(this.luteQ, 0, wq, j * 4, this.lutePlayQ, 0);
            quatRotate(this.luteT, 0, wq, j * 4, this.lutePlayT, 0);
            this.luteT[0] += wt[j * 3]; this.luteT[1] += wt[j * 3 + 1]; this.luteT[2] += wt[j * 3 + 2];
          }
          quatNlerp(propQ, 0, propQ, 0, this.luteQ, 0, e);
          const out2 = Math.sin(e * Math.PI) * 0.42, rx = -Math.cos(this.yaw), rz = Math.sin(this.yaw);
          propT[0] += (this.luteT[0] - propT[0]) * e + rx * out2; propT[1] += (this.luteT[1] - propT[1]) * e; propT[2] += (this.luteT[2] - propT[2]) * e + rz * out2;
        }
        mat4FromQT(propM, propQ, 0, propT, 0);
        out.set(propM, lo);
      }
      if (e > 0.001 && out[off + 15] !== 0 && !this.free[0]) {
        const pj = J.pelvis;
        const q0 = matToQuat([out[off], out[off + 1], out[off + 2]], [out[off + 4], out[off + 5], out[off + 6]], [out[off + 8], out[off + 9], out[off + 10]]);
        // (To the same place at his hip it's put away at, kept by where the hips stand: hipFrame.)
        if (this.stowMain?.hip) {
          this.hipNow();
          quatMul(propQ, 0, this.hipQ, 0, this.stowMain.q, 0);
          quatRotate(propT, 0, this.hipQ, 0, this.stowMain.t, 0);
          propT[0] += this.hipT[0]; propT[1] += this.hipT[1]; propT[2] += this.hipT[2];
        } else {
          quatMul(propQ, 0, wq, pj * 4, this.sheathQ, 0);
          quatRotate(propT, 0, wq, pj * 4, this.sheathT, 0);
          propT[0] += wt[pj * 3]; propT[1] += wt[pj * 3 + 1]; propT[2] += wt[pj * 3 + 2];
        }
        quatNlerp(propQ, 0, q0, 0, propQ, 0, e);
        for (let i = 0; i < 3; i++) propT[i] = out[off + 12 + i] + (propT[i] - out[off + 12 + i]) * e;
        mat4FromQT(propM, propQ, 0, propT, 0);
        out.set(propM, off);
      }
    }
    // Put away, out of a fight: each to its place on him, and the board on his back stood off for what's under it.
    if (this.stow > 0.001 && !(this.dead && this.deadT > 1.5)) {
      // (A lancer's lance goes to his back by its own measure, lanceAway: when his arms are put away, or for what needs his hands.)
      // (Whatever the lute's doing: a sword left part-way between the hand and the hip while the lute came off or went back
      // hung in the air beside an open hand.)
      if (this.stowMain && this.style !== 'lance') this.putAway(out, off, this.stowMain, 1);
      if (this.stowOff && !(this.surf && this.shieldStyle)) this.putAway(out, off + 16, this.stowOff, this.shieldStyle ? this.opts.shieldScale : 1);
      if (this.stowPush && !this.surf && out[bo + 15] !== 0) {
        const j = J.spine3 * 3, dx = out[bo + 12] - wt[j], dz = out[bo + 14] - wt[j + 2], l = Math.hypot(dx, dz) || 1, k = this.stowPush * this.stow;
        out[bo + 12] += dx / l * k; out[bo + 14] += dz / l * k;
      }
    }
    if (this.style === 'lance' && this.lanceAway > 0.001 && this.stowMain && !(this.dead && this.deadT > 1.5)) { const st = this.stow; this.stow = this.lanceAway; this.putAway(out, off, this.lanceSlot(), 1); this.stow = st; }
    // (The bow's tips, for its string, where the bow is now: in the hand, or on the back.)
    if (this.style === 'bow' && this.mainP?.tips && out[off + 15] !== 0) this.bowTips = this.mainP.tips.map((t) => [out[off] * t[0] + out[off + 4] * t[1] + out[off + 8] * t[2] + out[off + 12], out[off + 1] * t[0] + out[off + 5] * t[1] + out[off + 9] * t[2] + out[off + 13], out[off + 2] * t[0] + out[off + 6] * t[1] + out[off + 10] * t[2] + out[off + 14]]);
    // Out of its hand altogether: a board thrown, a spear standing in the ground.
    for (let i = 0; i < 4; i++) if (this.free[i]) out.set(this.free[i], off + i * 16);
  }

  // ---- what no clip has in it ---------------------------------------------------------------------------------------

  // After the pose is made and before the ground and the hands' things are worked out from it (Knight.animate).
  afterPose(dt, sim) {
    this.luteLive = false;
    this.shutNow.l = 0; this.shutNow.r = 0;
    // Just off the board: the body comes down off its height over a moment, not in a tick (updateFreeSurf, surfDone).
    if (this.stepOffY > 1e-3) {
      const { wt } = this.pose;
      for (let j = 0; j < this.rig.count; j++) wt[j * 3 + 1] += this.stepOffY;
      this.stepOffY = damp(this.stepOffY, 0, 11, dt);
    }
    if (!this.dead && this.rideW > 0.01) this.poseRide(dt, sim);
    if (!this.dead) this.poseLean(dt);
    if (!this.dead) {
      // (Some clips end a blow folded face down, or wind it up with the off arm straight out: a fighter does neither.)
      // (A lancer's kept so through his whole hold and as a run ends, so nothing jumps when the run's clip lets go.)
      if ((this.swing || this.charge || this.tossing || this.lanceW > 0.01) && !this.jump && !this.surf) this.capPitch(this.charge || this.rushW > 0.05 ? 0.45 : 0.72);
      if (this.swing && this.swing.clip.name === 'Sword_Attack') this.guardArm();
      if (this.lanceW > 0.01 || (this.style === 'lance' && this.lanceCarry > 0.01)) this.poseLance();
      // Hands shut on what's in them: a sword's grip, a knife in each fist, a bow's, a board's. (A lancer's, a dragoon's and a
      // maul's are their hold's own, poseLance. A hand that's thrown what it held is open till it's back.)
      if (!HOLD_STYLES.has(this.style)) {
        const armed = (1 - this.stow) * (1 - Math.min(1, this.luteW * 2));
        if (this.mainP && this.style !== 'bow' && !this.free[0] && !this.flight?.some((f) => !f.hand)) this.shutHand('r', armed);
        if ((this.offP || this.style === 'bow') && !this.free[1] && !this.flight?.some((f) => f.hand)) this.shutHand('l', armed);
      }
      // Running, a hand with nothing in it is a loose fist, as anyone's is (a hero's hands are modelled open): whatever's still
      // open of each is shut that far. (Not a hand at the lute, nor one throwing, pointing or reaching for something.)
      const runK = (this.runK || 0) * (1 - (this.rideW || 0));
      if (runK > 0.01 && !(this.luteW > 0.01)) {
        for (const sd of ['l', 'r']) {
          if (this.tossing?.side === sd || (sd === 'r' && (this.point || this.gripAt))) continue;
          if (runK - this.shutNow[sd] > 0.01) this.shutHand(sd, runK - this.shutNow[sd], 'fist');
        }
      }
      if (this.swing?.arc || this.arcW > 0.01) this.poseArc(dt);
      if (this.luteP && this.luteW > 0.01) this.poseLute();
      if (this.readyW > 0.01) this.poseReady();
      if (this.bowW > 0.01) this.poseBow();
      if (this.spread > 0.01) this.poseSpread();
      if (this.tossing) this.poseToss();
      if (this.point) this.posePoint();
      if (this.gripAt) { this.reachTo('r', this.gripAt[0], this.gripAt[1], this.gripAt[2], [-Math.cos(this.yaw) * 0.4, -1, Math.sin(this.yaw) * 0.4], 1); this.shutHand('r', 1, 'grip'); }
    }
    this.poseHands(dt, sim);
    if (this.bodyFlip || this.bodyRoll) this.tumble();
    if (this.pauldronJ.length) this.posePauldrons();
    if (this.backRefs) this.poseBack(dt);
  }

  // The shield on the back, swung out from its top strap as far as his hips or thighs press back toward it (each against
  // where it lay at rest, over its distance below the strap), or as the cloak under it would come through its inner face
  // (Rig.backProbes: the few of its vertices that would, skinned as the GPU skins them): out at once, back down slower,
  // so it swings and settles.
  poseBack(dt) {
    let want = 0;
    if (!this.dead && !this.surf && !this.bodyFlip && !this.bodyRoll) {
      const { wq, wt } = this.pose, j = this.J.spine3;
      quatMul(BK_Q, 0, wq, j * 4, this.backQ, 0);
      quatRotate(BK_O, 0, wq, j * 4, this.backT, 0);
      BK_O[0] += wt[j * 3]; BK_O[1] += wt[j * 3 + 1]; BK_O[2] += wt[j * 3 + 2];
      quatRotate(BK_Y, 0, BK_Q, 0, UP3, 0); quatRotate(BK_Z, 0, BK_Q, 0, FWD3, 0);
      for (const r of this.backRefs) {
        const a = r.a * 3, b = r.b * 3;
        const x = wt[a] + (wt[b] - wt[a]) * r.t - BK_O[0], y = wt[a + 1] + (wt[b + 1] - wt[a + 1]) * r.t - BK_O[1], z = wt[a + 2] + (wt[b + 2] - wt[a + 2]) * r.t - BK_O[2];
        const depth = x * BK_Z[0] + y * BK_Z[1] + z * BK_Z[2], along = x * BK_Y[0] + y * BK_Y[1] + z * BK_Y[2];
        want = Math.max(want, (r.depth - depth) / Math.max(0.15, this.backTop - along));
      }
      const P = this.rig.backProbes;
      if (P && this.backP) {
        quatRotate(BK_X, 0, BK_Q, 0, RIGHT3, 0);
        for (let i = 0; i < P.face.length; i++) {
          skinProbe(BK_V, P, i, wq, wt, this.rig);
          const x = BK_V[0] - BK_O[0], y = BK_V[1] - BK_O[1], z = BK_V[2] - BK_O[2];
          const depth = x * BK_Z[0] + y * BK_Z[1] + z * BK_Z[2], along = x * BK_Y[0] + y * BK_Y[1] + z * BK_Y[2], across = x * BK_X[0] + y * BK_X[1] + z * BK_X[2];
          // (Only while it's under the shield: beside it, or below its point, the cloak hangs where it will.)
          const b = Math.floor((along - P.y0) / P.dy);
          if (b < 0 || b >= P.half.length || Math.abs(across) > P.half[b]) continue;
          want = Math.max(want, Math.min(BACK_PROBE_MAX, (P.face[i] + PROBE_KEEP - depth) / Math.max(0.15, this.backTop - along)));
        }
      }
      want = Math.min(0.55, want);
    }
    this.backSwing = Math.max(want, damp(this.backSwing, want, 7, dt));
  }

  // ---- on the board ----
  // How a rider stands on it, in the way a player's body does (src/sim/playerbody.js ride): side on, the feet a stride apart
  // down its length and the toes across it, the front foot turned a little toward the nose; down in the knees with the hips
  // out over the toes; bent a little at the waist with the head kept up; the chest and the eyes turned down the line to where
  // it's going; the hands out for balance, the leading one over the nose and the trailing one back over the tail. A carve
  // leans the body in, onto the toes or back on the heels, and the hands go with the lean; and nobody stands on one dead
  // still. Over whatever the clips had (Knight.animate leaves a rider's legs standing, and a shot from the board the arms'),
  // by rideW, eased in and out as they get on and off. The arms are left to a shot, a throw or a bow while it lasts.
  poseRide(dt, sim) {
    const w = ease(this.rideW), s = this.surf, { wt } = this.pose, u = this.rig.height / 1.8, R = RIDE;
    if (s && s.travel !== undefined) this.rideHead = s.travel;
    if (this.rideHead === undefined) return;
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const F = [sy, 0, cy], Lf = [cy, 0, -sy];                                        // his front, his left
    const T = [Math.sin(this.rideHead), 0, Math.cos(this.rideHead)];                // the way the board's going
    const lead = T[0] * Lf[0] + T[2] * Lf[2] > 0 ? 'l' : 'r', sg = lead === 'l' ? 1 : -1;
    // The carve: the board's turn, at its speed, as a lean into it (onto the toes for a turn to the toes' side).
    const turnV = wrapAngle(this.rideHead - (this.rideHead0 ?? this.rideHead)) / Math.max(dt, 1e-3);
    this.rideHead0 = this.rideHead;
    const inside = Math.cos(this.rideHead) * F[0] - Math.sin(this.rideHead) * F[2];     // (the turn's inside, dir(travel + 90deg), against his front)
    const lean0 = s ? clamp(Math.atan2(Math.abs(s.v || 0) * turnV, 9.8) * 0.8, -0.32, 0.32) * Math.sign(inside) : 0;
    this.rideLean = damp(this.rideLean || 0, lean0, 4, dt);
    const lean = this.rideLean, t = sim.time + this.slot * 1.37;
    // (Never quite still: the knees give a little, the hands drift.)
    const give = Math.sin(t * 2.1) * 0.012 + Math.sin(t * 3.3 + 1) * 0.006;
    // Down into the knees and out over the toes (further onto them in a toe-side carve, back over the heels in the other).
    const drop = (R.drop + give + Math.abs(lean) * 0.06) * u * w, over = (R.over + Math.sin(lean) * 0.3) * u * w;
    for (let j = 0; j < this.rig.count; j++) { wt[j * 3] += F[0] * over; wt[j * 3 + 1] -= drop; wt[j * 3 + 2] += F[2] * over; }
    // Bent at the waist (more into a toe-side carve, less on the heels), the head up again; then the chest round toward the nose
    // and the head further on, to look down the line.
    const sj = this.upperBody[0] * 3, hj = this.J.head * 3;
    const bend = (R.bend + lean * 0.45) * w;
    quatAxisAngle(rideQ, 0, Lf[0], 0, Lf[2], bend);
    this.rigid(this.upperBody, rideQ, wt[sj], wt[sj + 1], wt[sj + 2]);
    quatAxisAngle(rideQ, 0, Lf[0], 0, Lf[2], -bend * R.head);
    this.rigid(this.headBits, rideQ, wt[hj], wt[hj + 1], wt[hj + 2]);
    quatAxisAngle(rideQ, 0, 0, 1, 0, sg * R.chest * w);
    this.rigid(this.upperBody, rideQ, wt[sj], wt[sj + 1], wt[sj + 2]);
    quatAxisAngle(rideQ, 0, 0, 1, 0, sg * R.look * w);
    this.rigid(this.headBits, rideQ, wt[hj], wt[hj + 1], wt[hj + 2]);
    // The feet on the board: the leading one toward the nose, the other toward the tail, the knees out over the toes.
    const top = this.y + R.top;
    for (const side of ['l', 'r']) {
      const L = this.legs[side];
      if (L.u === undefined || L.f === undefined || L.h === undefined) continue;
      const f = side === lead ? 1 : -1, half = R.stance * 0.5 * u;
      const ax = this.x + T[0] * f * half + F[0] * R.toes * u, az = this.z + T[2] * f * half + F[2] * R.toes * u;
      this.reachLimb(L, ax, top + L.ankleH, az, [F[0] + T[0] * f * 0.35, 0.15, F[2] + T[2] * f * 0.35], w);
      // Flat on it, the toes across it: the ball of the foot as far below the ankle as it's modelled, the way the foot points.
      if (L.b === undefined) continue;
      const a = f > 0 ? R.toeF : R.toeB, ca = Math.cos(a), sa = Math.sin(a);
      const H = L.h * 3, B = L.b * 3;
      const cur = [wt[B] - wt[H], wt[B + 1] - wt[H + 1], wt[B + 2] - wt[H + 2]], len = Math.hypot(...cur) || 1;
      const dy = clamp(L.ballH - L.ankleH, -len * 0.95, 0), hl = Math.sqrt(Math.max(0, len * len - dy * dy));
      const want = [(F[0] * ca + T[0] * f * sa) * hl, dy, (F[2] * ca + T[2] * f * sa) * hl];
      fromTo(rideQ, norm(cur), norm(want));
      quatNlerp(rideQ, 0, IDQ, 0, rideQ, 0, w);
      this.rigid([L.h, ...L.fingers], rideQ, wt[H], wt[H + 1], wt[H + 2]);
    }
    // The arms out for balance, unless a shot, a throw or a bow has them.
    const busy = !!(this.swing || this.tossing || this.point || this.gripAt || this.bowW > 0.01 || this.spread > 0.01 || this.luteW > 0.01 || (this.action && this.actMask === 'upper'));
    this.rideArmW = damp(this.rideArmW || 0, busy ? 0 : 1, busy ? 16 : 4, dt);
    const aw = this.rideArmW * w;
    if (aw < 0.01) return;
    for (const side of ['l', 'r']) {
      const A = this.arms[side], U = A.u * 3, f = side === lead ? 1 : -1, P = f > 0 ? R.armF : R.armB;
      // Onto the toes the leading hand goes down toward them and the trailing one up and back; on the heels, the other way.
      const toe = Math.max(0, lean) / 0.32, heel = Math.max(0, -lean) / 0.32;
      const out = P[0] + (f > 0 ? -0.05 * toe + 0.04 * heel : 0.08 * toe), fw = P[1] + (f > 0 ? 0.08 * toe - 0.06 * heel : -0.04 * toe - 0.08 * heel);
      const up = P[2] + (f > 0 ? -0.08 * toe + 0.07 * heel : 0.1 * toe - 0.08 * heel) + Math.sin(t * 1.6 + f) * 0.02;
      const tx = wt[U] + (T[0] * f * out + F[0] * fw) * u, ty = wt[U + 1] + up * u, tz = wt[U + 2] + (T[2] * f * out + F[2] * fw) * u;
      // (The elbow down, a little out along the board and back toward the heels: an arm held out to balance, not a wing.)
      this.reachTo(side, tx, ty, tz, [T[0] * f * 0.45 - F[0] * 0.35, -1, T[2] * f * 0.45 - F[2] * 0.35], aw);
      this.shutHand(side, 0.5 * aw, 'open');
    }
  }

  // ---- the lancer's hold ----
  // How a lancer stands to a fight, and what his arms do in it that no clip has: the board up before him on the left arm,
  // his left shoulder behind it, and the lance couched: gripped behind its vamplate at his right side, its butt back under
  // the arm, its point level at what he faces. A thrust is the arm's own (jab): drawn back, the shoulders turned away, then
  // driven out to full reach with the right shoulder and the weight behind it, the board still up. A charge is a run in the
  // same hold (rushW), bent in behind the board, and the point driven out as he arrives.
  lanceHold(dt) {
    const act = this.action?.name, sw = this.swing, spear = this.style === 'spear', maul = this.style === 'two_hand', lance = this.style === 'lance';
    const busy = this.dead || this.jump || this.point || this.tossing || this.surf || this.sitting || this.below || (this.gesture && (!lance || AWAY_GESTURES.has(this.gesture))) || (spear && (this.free[0] || this.gripAt)) || this.flight;
    const on = !busy && !!(this.foe || sw || this.charge);
    this.lanceW = damp(this.lanceW, on ? 1 : 0, on ? 10 : lance ? 3.5 : 6, dt);
    // The weapon arm's part of it: between blows, and in a blow whose weapon is aimed for it (a thrust, a sweep, a run, a
    // bash that wants the lance out of its way). A blow that's all in its clip (a throw off the right arm, the butt struck
    // down, a maul's swing) has the arm to itself.
    const armOn = on && (!sw || (maul ? !!(sw.maul || sw.maulHeld) : (!!sw.aimed || !!sw.stab || !!this.charge || !!sw.bash)));
    // (A maul's guard, or where its swing is: both hands on the haft all the way round. MAUL_SWINGS.)
    if (maul) {
      const mk = this.maulK || (this.maulK = { h: [0, 0, 0], a: [0, 0, 0], pr: [0, 0, 0], pl: [0, 0, 0], tw: 0, ln: 0, g: 0 });
      const at = sw?.maul && sw.hits.length ? sw.hits[0] : 1, f = sw?.maul ? this.actT / sw.clip.dur : 0;
      maulKey(mk, sw?.maul, f < at ? f / at : 1 + (f - at) / Math.max(0.05, sw.end - at));
      if (sw?.maulHeld) this.maulHeldK = sw.maulHeld;
      this.maulHeldW = damp(this.maulHeldW || 0, sw?.maulHeld ? 1 : 0, sw?.maulHeld ? 9 : 6, dt);
      if (this.maulHeldW > 0.001 && this.maulHeldK) maulMix(mk, this.maulHeldK, ease(this.maulHeldW));
    }
    this.armW = damp(this.armW, armOn ? 1 : 0, 14, dt);
    // (A lancer just out of a fight has his lance still in his hand. Standing, its butt is on the ground by his right foot
    // and his hand's on the shaft at his chest, as a guard stands with a spear; walking, it's sloped on his right shoulder,
    // his hand low on it before him and its point up behind. carryAim, poseLance. Once he's put his arms away (src/core/
    // stow.js), it goes on his back under the board, as everyone's long arm does, for the road and the town (lanceSlot);
    // and for what needs both hands or the whole body: sitting, a dance, the ride down the Fall.)
    const carry = lance && !on && !this.dead && !this.jump && !this.surf && !this.sitting && !this.below && !this.tossing && !this.point && !(this.stow > 0.05) && !(this.gesture && AWAY_GESTURES.has(this.gesture) && !this.reviewMove);
    this.lanceCarry = damp(this.lanceCarry, carry ? 1 : 0, 8, dt);
    this.carryMove = damp(this.carryMove || 0, this.speed > 0.5 || this.reviewMove ? 1 : 0, 4.5, dt);
    this.carryBack = 0;
    // (Off his back quickly when there's a fight: as quickly as anyone else's arms come out.)
    this.lanceAway = damp(this.lanceAway, lance && !on && !carry ? 1 : 0, on ? 10 : 4, dt);
    // (How far his board's on his back with it, for where it goes there: lanceSlot. Not when he's riding the board, nor
    // with it out of his hand.)
    this.boardBack = damp(this.boardBack || 0, lance && !this.surf && !this.free[1] ? this.stow : 0, 8, dt);
    // The other hand's part: a board up before a lancer (but for the board's own moves, and one that's out of his hand); a
    // hand on the shaft for a dragoon; on the haft for a maul, between blows and through its own.
    const boardOn = on && lance && (!BOARD_CLIPS.has(act) || !!sw?.bash) && !this.free[1];
    this.boardW = damp(this.boardW, boardOn || (spear && armOn) || (maul && on && (!sw || sw.blow || !!sw.maul || !!sw.maulHeld)) ? 1 : 0, 14, dt);
    const rush = !!this.charge && !busy;
    this.rushW = damp(this.rushW, rush ? 1 : 0, rush ? 16 : 4.5, dt);
    // The arm: what a thrust asks (runSwing), the point driven out over the last strides of a run and held out as he stops.
    this.jabHold -= dt;
    let to = sw?.stab ? this.jabTo : 0;
    // (In a run it's couched, and drawn back a little over the last strides for the thrust he'll plant.)
    if (rush) { const c = this.charge; to = c.left < 1.6 ? -0.5 * ease(1 - c.left / 1.6) : 0; }
    else if (this.jabHold > 0) to = 1;
    // (Out as fast as it's asked; home, when nothing's timing it, at a recovery's pace.)
    this.jab = damp(this.jab, to, sw?.stab || rush || to > this.jab ? 32 : 9, dt);
    // The board punched out in a bash (runSwing), and swung aside for a sweep of the lance to pass.
    this.punch = damp(this.punch, sw?.bash ? this.punchTo : 0, sw?.bash ? 30 : 10, dt);
    this.sweepW = damp(this.sweepW, sw && typeof sw.aimed === 'function' ? 1 : 0, 12, dt);
    // The weapon: level at what he faces, a little up at rest so its point's at a man's chest and not in the grass.
    // (And up out of the way, over its head, when what he's fighting is inside its point, or his board's going out: a lance
    // can't be shortened. A maul's carried head up before him. A lance at ease is grounded, or on his shoulder: carryAim.)
    const f = this.foe, inside = !!f && !rush && !sw?.stab && (!!sw?.bash || Math.hypot(f.x - this.x, f.z - this.z) - radiusOf(f) < (this.mainP?.reach ?? 2.4) - 0.15);
    this.lanceUp = damp(this.lanceUp || 0, inside ? 1 : 0, sw?.bash ? 12 : inside ? 5 : rush ? 20 : sw?.stab ? 18 : 4.5, dt);
    // (His own hold's aim is made anew each tick; one a move has set is the move's.)
    if ((armOn || this.lanceCarry > 0.01 || (lance && this.lanceW > 0.01 && !busy)) && (!this.aim || this.aim === this.heldAim)) {
      const L = lance ? ease(this.lanceW) * (armOn || this.lanceCarry > 0.01 ? 1 : 0) + (armOn || this.lanceCarry > 0.01 ? 0 : 1) : 1;
      const level = ((spear ? 0.2 : 0.07) - (spear ? 0.26 : 0.13) * Math.max(0, this.jab)) * (1 - this.rushW) - 0.03 + (spear ? 0.75 : 0.95) * ease(this.lanceUp) * (1 - this.rushW);
      const co = Math.cos(level), ys = Math.sin(this.yaw), yc = Math.cos(this.yaw), ma = maul ? this.maulK.a : null;
      const A = maul ? [ys * ma[0] - yc * ma[1], ma[2], yc * ma[0] + ys * ma[1]] : [ys * co, Math.sin(level), yc * co];
      if (L < 0.999) {
        const C = this.carryAim();
        for (let i = 0; i < 3; i++) A[i] = A[i] * L + C[i] * (1 - L);
        this.carryBack = C[3] * (1 - L);
      }
      this.aim = this.heldAim = norm(A);
    } else if (this.aim && this.aim === this.heldAim) this.aim = null;      // (his hold's own aim doesn't outlast his hold)
  }

  // Where a lancer's lance is kept on his back (lanceAway). With his board on his back too, under it, as anyone's long arm
  // is; its bell (the vamplate, wider than there's room for between a man's back and a board) where the board hides it:
  // on the board's middle line, in from its face by its own width, as high on the board as keeps the butt off the ground
  // but not so high that its taper shows over the top; and on the slant the others' are, its point up past his right
  // shoulder. Without the board on his back (in his hand, or under his feet), at his right shoulder blade: stowMain.
  // Made for the lance and the board he has now (gear changes them: HeroWorld.setKit); eased between the two as the
  // board comes and goes (boardBack).
  lanceSlot() {
    const M = this.mainP, O = this.offP, B = this.boardRest, key = `${M?.id}|${O?.id}`;
    if (this.lanceKey !== key) {
      this.lanceKey = key;
      this.lanceUnder = null;
      if (M?.bell && O?.half && B && this.stowHold) {
        const u = this.rig.height / 1.8, si = this.opts.shieldScale, [by, br] = M.bell, hh = O.half[1], hd = O.half[2], L = LANCE_BACK.way;
        // (The board's own up, and its +Z: toward him.)
        const Yb = norm(B.y), Zb = norm(orth(B.z, Yb));
        const zc = br - hd * si + LANCE_BACK.inside;
        const hc = clamp((LANCE_BACK.butt * u + L[1] * (by + M.butt) - B.at[1] - Zb[1] * zc) / Yb[1], -LANCE_BACK.low * si, hh * si - LANCE_BACK.taper);
        const G = [0, 1, 2].map((i) => B.at[i] + Yb[i] * hc + Zb[i] * zc - L[i] * by);
        this.lanceUnder = this.stowHold(this.J.spine3, L, [0, 0.1, 1], G);
        this.lanceMix = { j: this.J.spine3, q: new Float32Array(4), t: new Float32Array(3) };
      }
    }
    const A = this.stowMain, U = this.lanceUnder, w = ease(this.boardBack || 0);
    if (!U || w < 0.001) return A;
    if (w > 0.999) return U;
    const X = this.lanceMix;
    quatNlerp(X.q, 0, A.q, 0, U.q, 0, w);
    for (let i = 0; i < 3; i++) X.t[i] = A.t[i] + (U.t[i] - A.t[i]) * w;
    return X;
  }

  // A lance at ease: the way it lies, and how far it's slid through his fist from its grip (toward its butt: [x, y, z, slide]).
  // Standing (CARRY.ground): from its butt on the ground by his right foot up to his hand on the shaft. Walking
  // (CARRY.slope): from his hand, low before him near its butt, back over his right shoulder. carryMove goes between.
  carryAim() {
    const u = this.rig.height / 1.8, m = ease(this.carryMove || 0), s = Math.sin(this.yaw), c = Math.cos(this.yaw), butt = this.mainP?.butt ?? 0.6;
    const G = CARRY.ground, S = CARRY.slope;
    const g = [G.fist[0] - G.butt[0], G.fist[1] - G.butt[1], G.fist[2]], gl = Math.hypot(g[0], g[1], g[2]);
    const a = norm([g[0] / gl * (1 - m) + S.aim[0] * m, g[1] / gl * (1 - m) + S.aim[1] * m, g[2] / gl * (1 - m) + S.aim[2] * m]);
    // ([forward, to his right, up] to the world: his forward [s, 0, c], his right [-c, 0, s].)
    return [s * a[0] - c * a[1], a[2], c * a[0] + s * a[1], (gl * u - butt) * (1 - m) + (S.hand - butt) * m];
  }

  poseLance() {
    const { wq, wt } = this.pose, u = this.rig.height / 1.8, spear = this.style === 'spear', maul = this.style === 'two_hand', lance = this.style === 'lance';
    // (A lancer's lance is in his fist in a fight and for a while after it, lanceCarry; the others' arms come from where they're put away.)
    const hold = ease(this.lanceW * (lance ? 1 : 1 - this.stow)), w = lance ? ease(Math.max(this.lanceW, this.lanceCarry)) : hold;
    if (w < 0.01) return;
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw), j = this.jab, back = Math.max(0, -j), out = Math.max(0, j), r = this.rushW, b = this.boardW, arm = lance ? Math.max(this.armW, 1 - hold) : this.armW, pu = this.punch || 0, sweepW = this.sweepW || 0;
    // (His own left is [c, 0, -s]; forward [s, 0, c].)
    // Where the weapon's pointed, round from his facing (to his left for more): the shoulders go with a sweep.
    const sweep = this.aim && !maul ? clamp(wrapAngle(Math.atan2(this.aim[0], this.aim[2]) - this.yaw), -1.3, 1.3) * hold : 0;
    // The shoulders: the left one forward (behind the board, or down the spear); further round as the weapon's drawn back; the
    // right one through as it goes in; the left one out with the board in a bash.
    const mk = maul ? this.maulK : null;
    // (A maul's shoulders are turned to where its swing has them, whatever the clip under it has done with them: from the
    // line of his shoulders as it stands, round to his left for more.)
    let th = 0;
    if (maul) { const L = this.arms.l.u * 3, R = this.arms.r.u * 3, vx = wt[L] - wt[R], vz = wt[L + 2] - wt[R + 2]; th = Math.atan2(-(vx * s + vz * c), vx * c - vz * s); }
    const tw = maul ? (mk.tw - th) * this.armW * hold
      : spear ? ((-0.5 - 0.22 * back) * (1 - out) - 0.08 * out + sweep * 0.55) * this.armW * (1 - 0.3 * r) * hold
        : ((((-0.36 - 0.3 * back) * (1 - out) + 0.3 * out) * (0.35 + 0.65 * b) * (1 - 0.3 * r) + sweep * 0.5) * this.armW - 0.34 * pu) * hold;
    this.twistTorso(tw);
    // (The head stays on what he's fighting.)
    const hj = this.headBits[0] * 3;
    quatAxisAngle(ikQ, 0, 0, 1, 0, -tw * 0.8);
    this.rigid(this.headBits, ikQ, wt[hj], wt[hj + 1], wt[hj + 2]);
    // The weight: a little forward on guard, back on the draw, into the thrust or the board; well forward in a run.
    const lean = maul ? mk.ln * this.armW * hold : (((0.07 - 0.2 * back + (spear ? 0.26 : 0.2) * out) * (1 - r) + (0.2 + 0.1 * out) * r) * this.armW + 0.2 * pu) * hold, sj = this.upperBody[0] * 3;
    quatAxisAngle(ikQ, 0, c, 0, -s, lean);
    this.rigid(this.upperBody, ikQ, wt[sj], wt[sj + 1], wt[sj + 2]);
    // (His eyes on them over the board as he draws back, not on the ground.)
    if (back > 0.01 && !maul) { quatAxisAngle(ikQ, 0, c, 0, -s, -0.22 * back * hold); this.rigid(this.headBits, ikQ, wt[hj], wt[hj + 1], wt[hj + 2]); }
    // The weapon arm, from its shoulder: [forward, to his right, down], in a 1.8 m body's metres. On guard, drawn back, out, in a run.
    // (A lance: gripped behind its vamplate at his side, high enough that its butt lies back under the forearm against his
    // ribs. A spear's is the hand at its butt end: lower and further back, for the other hand's before it. A maul's is low
    // before his right hip, its head up.)
    const [G, B, O, R] = maul ? [mk.h, mk.h, mk.h, mk.h]
      : spear ? [[-0.06, 0.1, 0.4], [-0.42, 0.17, 0.35], [0.3, 0.03, 0.3], [-0.02, 0.09, 0.4]] : [[0.13, 0.12, 0.29], [-0.25, 0.16, 0.27], [0.52, 0.04, 0.2], [0.15, 0.12, 0.26]];
    // (At ease: his hand on the shaft at his chest, the lance stood on the ground beside him; or, walking, low before his
    // chest, the lance on his shoulder. The first is by where he stands, so its butt stays on the ground as he breathes.)
    const UR = this.arms.r.u * 3, C = [0, 0, 0];
    if (lance && hold < 0.999) {
      const m = ease(this.carryMove || 0), F = CARRY.ground.fist, S = CARRY.slope.fist;
      const dx = this.x + (s * F[0] - c * F[1]) * u - wt[UR], dz = this.z + (c * F[0] + s * F[1]) * u - wt[UR + 2];
      const Cg = [dx * s + dz * c, -dx * c + dz * s, wt[UR + 1] - (this.y + F[2] * u)];
      for (let i = 0; i < 3; i++) C[i] = Cg[i] * (1 - m) + S[i] * u * m;
    }
    const p = [0, 0, 0];
    for (let i = 0; i < 3; i++) { const g = G[i] + (R[i] - G[i]) * r, at = (g + (B[i] - g) * back + (O[i] - g) * out) * u; p[i] = lance ? C[i] + (at - C[i]) * hold : at; }
    // (In a run the fist keeps one height off the ground, so the point doesn't nod with his stride.)
    const fy = wt[UR + 1] - p[2], fistY = lance ? fy + (this.y + 1.03 * u - fy) * r : fy;
    const bw = (v) => [s * v[0] - c * v[1], v[2], c * v[0] + s * v[1]];
    const rt = [wt[UR] + s * p[0] - c * p[1], fistY, wt[UR + 2] + c * p[0] + s * p[1]];
    this.reachTo('r', rt[0], rt[1], rt[2], maul ? (this.aim ? this.gripPole('r', rt, this.aim, bw(mk.pr)) : bw(mk.pr)) : [-s * 0.8 - c * 0.45, -0.5, -c * 0.8 + s * 0.45], w * arm);
    // (A maul's fist round the haft, so it's through the fist the way it lies and not across the back of the hand; and the
    // haft where the fist has it, should the wrist go no further.)
    if (maul && this.aim) this.fistOn('r', this.swordQ, this.aim, w * arm, this.aim === this.heldAim);
    if (maul && b > 0.01) {
      // Both fists on the haft: the left below the right, toward the butt, its own grip (offQ) on the haft's line.
      const hr = this.J.handR, hl = this.J.handL, on = hold * ease(b);
      // (The haft's way: his hold's, or, in a clip of its own, wherever the right fist has it.)
      let a = this.aim;
      if (!a) { quatMul(ikQ, 0, wq, hr * 4, this.swordQ, 0); ikV2[0] = 0; ikV2[1] = 1; ikV2[2] = 0; quatRotate(ikV2, 0, ikQ, 0, ikV2, 0); a = norm([ikV2[0], ikV2[1], ikV2[2]]); }
      quatRotate(ikV, 0, wq, hr * 4, this.swordT, 0);
      const d = mk.g * u, gx = wt[hr * 3] + ikV[0] + a[0] * d, gy = wt[hr * 3 + 1] + ikV[1] + a[1] * d, gz = wt[hr * 3 + 2] + ikV[2] + a[2] * d;
      const pl = bw(mk.pl);
      const [lt, lp] = this.fistPlan('l', [gx, gy, gz], a, this.offQ, this.offT, pl);
      this.reachTo('l', lt[0], lt[1], lt[2], lp, on);
      this.fistOn('l', this.offQ, a, on);
      this.shutHand('l', on);
    } else if (spear) {
      // The other hand on the shaft, a forearm's length before the first, from under it: where
      // the shaft is, from the grip in the right fist (src/sim/knight.js swordT) along where it's pointed, or, in a blow of the
      // clip's own, along where the fist has it.
      const hr = this.J.handR;
      quatMul(ikQ, 0, wq, hr * 4, this.swordQ, 0);
      ikV2[0] = 0; ikV2[1] = 1; ikV2[2] = 0;
      quatRotate(ikV2, 0, ikQ, 0, ikV2, 0);
      const k = this.aim ? this.armW : 0, a = this.aim || ikV2, ax = ikV2[0] + (a[0] - ikV2[0]) * k, ay = ikV2[1] + (a[1] - ikV2[1]) * k, az = ikV2[2] + (a[2] - ikV2[2]) * k;
      if (b > 0.01) {
        quatRotate(ikV, 0, wq, hr * 4, this.swordT, 0);
        // (A spear's lead hand never lets go: it slides. Up the shaft as the rear fist draws back, so it stays before his
        // chest where a hand can be; back down it as the thrust goes out past its reach.)
        let d = 0.5 * u;
        {
          const SL = this.arms.l.u * 3, sp0 = this.J.spine3 * 3, most = this.armLen('l') * 0.96;
          const fore = (dd) => (wt[hr * 3] + ikV[0] + ax * dd - wt[sp0]) * s + (wt[hr * 3 + 2] + ikV[2] + az * dd - wt[sp0 + 2]) * c;
          const far = (dd) => Math.hypot(wt[hr * 3] + ikV[0] + ax * dd - wt[SL], wt[hr * 3 + 1] + ikV[1] + ay * dd - wt[SL + 1], wt[hr * 3 + 2] + ikV[2] + az * dd - wt[SL + 2]);
          for (let n = 0; n < 12 && d < 0.95 * u && fore(d) < 0.3 * u && far(d + 0.04 * u) <= most; n++) d += 0.04 * u;
          for (let n = 0; n < 12 && d > 0.16 * u && far(d) > most; n++) d -= 0.04 * u;
        }
        const gx = wt[hr * 3] + ikV[0] + ax * d, gy = wt[hr * 3 + 1] + ikV[1] + ay * d - 0.045 * u, gz = wt[hr * 3 + 2] + ikV[2] + az * d;
        // (The wrist a palm's length short of the shaft, the way the arm comes to it, so it's the palm that's on it.)
        const UL = this.arms.l.u * 3, lx = gx - wt[UL], ly = gy - wt[UL + 1], lz = gz - wt[UL + 2], ll = Math.hypot(lx, ly, lz) || 1, pk = 0.075 * u / ll;
        const on = hold * ease(b);
        this.reachTo('l', gx - lx * pk, gy - ly * pk, gz - lz * pk, [c * 0.5 - s * 0.3, -0.8, -s * 0.5 - c * 0.3], on);
        this.shutHand('l', on);
      }
    } else if (b > 0.01) {
      // The board arm: the elbow down at his left side, the forearm level across behind the board, the fist near his middle a
      // hand's breadth off his chest. Out before him in a bash; drawn back to his left flank while the lance sweeps past.
      const q0 = [0.24 + 0.04 * r + 0.42 * pu, 0.2 + 0.03 * r - 0.06 * pu, 0.31 - 0.06 * r - 0.04 * pu], q1 = [0.04, -0.1, 0.34];
      const q = q0.map((v, i) => (v + (q1[i] - v) * sweepW) * u), UL = this.arms.l.u * 3;
      this.reachTo('l', wt[UL] + s * q[0] - c * q[1], wt[UL + 1] - q[2], wt[UL + 2] + c * q[0] + s * q[1], [c * 0.5 - s * 0.35, -0.8, -s * 0.5 - c * 0.35], hold * ease(b));
      this.shutHand('l', hold * ease(b));
    }
    this.shutHand('r', w);
  }

  // The lean of the whole body from the ground up, as the player's own (src/sim/playerbody.js LEAN): forward as the hero
  // gains pace and back as he checks, and banked into a turn by how fast he's turning at the pace he's going. Not on the
  // board (poseRide has its own), in the air, or through a blow or a skill's clip (those place the body themselves).
  poseLean(dt) {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const fwd = (this.vx || 0) * s + (this.vz || 0) * c;
    const side = (this.vx || 0) * c - (this.vz || 0) * s;
    const was = this.leanWas ?? fwd, wasYaw = this.leanYaw ?? this.yaw;
    const prevSide = this.leanSide ?? side;
    this.leanSide = side;
    this.leanWas = fwd; this.leanYaw = this.yaw;
    const gain = dt > 0 ? clamp((fwd - was) / dt, -40, 40) : 0;
    this.leanGain = damp(this.leanGain || 0, gain, 5, dt);
    const free = !this.action && !this.swing && !this.jump && !this.surf && !(this.rideW > 0.01) && !this.charge;
    const on = free && this.speed > 0.3 ? 1 : 0;
    this.leanFwd = damp(this.leanFwd || 0, on * clamp(this.leanGain * HERO_LEAN.gain, -HERO_LEAN.back, HERO_LEAN.fwd), 7, dt);
    const turning = dt > 0 ? wrapAngle(this.yaw - wasYaw) / dt : 0;
    // Plant into a change of strafe direction even while watching a foe.
    // Subtract the change of reference frame during a turn.
    const push = dt > 0 ? clamp((side - prevSide) / dt + turning * fwd, -16, 16) : 0;
    const bank = turning * this.speed * HERO_LEAN.turn + push * .004;
    this.leanBank = damp(this.leanBank || 0, on * clamp(bank, -HERO_LEAN.bank, HERO_LEAN.bank), 6, dt);
    const a = this.leanFwd, b = this.leanBank;
    if (Math.abs(a) < 1e-4 && Math.abs(b) < 1e-4) return;
    // (Forward about his left; into the turn about his front: a turn to his left leans him left.)
    quatAxisAngle(ikQ, 0, c, 0, -s, a);
    quatAxisAngle(ikQ2, 0, s, 0, c, -b);
    quatMul(ikQ, 0, ikQ2, 0, ikQ, 0);
    const all = this.allJoints || (this.allJoints = Array.from({ length: this.rig.count }, (_, j) => j));
    this.rigid(all, ikQ, this.x, this.y, this.z);
  }

  // A hand shut on what it holds (a haft: 'grip'), or made into another of herohands.js's shapes, by k (0 to 1). Asked for
  // here, done last (poseHands), once the arms have put the hand where it's going; what's asked last has the last word.
  shutHand(side, k, shape = 'grip') {
    if (k < 0.01) return;
    this.shutNow[side] += k;     // (how far each is shut this pose: afterPose's fist on the run shuts only what's left)
    const H = this.hands[side];
    H.reqS[H.reqN] = shape; H.reqK[H.reqN] = Math.min(1, k); H.reqN++;
  }

  // Every finger and the thumb, last of all. Each hand starts relaxed (slack, dead); takes what the clip that's playing
  // wants of it (CLIP_HANDS: an open hand to wave, a fist to cheer, a finger to point); in a fight an empty hand is half
  // shut, ready; out of one, a hand that moves opens as it goes, as a hand does in talk; then whatever the pose asked for
  // (shutHand: a grip on what it holds, a fist on the run, the bowstring's hook, a chord on the lute's neck).
  poseHands(dt, sim) {
    const { wt } = this.pose, act = this.action, want = act && !this.dead ? CLIP_HANDS[act.name] : null;
    const pj = this.J.pelvis * 3, fight = this.dead ? 0 : smoothstep(0.3, 0.8, this.combat || 0);
    for (let si = 0; si < 2; si++) {
      const side = si ? 'r' : 'l', H = this.hands[side], h = this.arms[side].h * 3;
      // (How fast the hand goes against the hips: an open hand's open the more for it.)
      const rx = wt[h] - wt[pj], ry = wt[h + 1] - wt[pj + 1], rz = wt[h + 2] - wt[pj + 2];
      if (H.had && dt > 0) H.speed = damp(H.speed, Math.min(6, Math.hypot(rx - H.prev[0], ry - H.prev[1], rz - H.prev[2]) / dt), 8, dt);
      H.prev[0] = rx; H.prev[1] = ry; H.prev[2] = rz; H.had = true;
      setShape(H.want, this.dead ? 'limp' : 'relax');
      if (!this.dead) {
        const clip = want ? want[si] : null;
        if (clip) mixShape(H.want, clip, 1);
        else {
          mixShape(H.want, 'fist', 0.55 * fight);
          mixShape(H.want, 'open', 0.55 * smoothstep(0.7, 2.4, H.speed) * (1 - fight));
        }
        for (let i = 0; i < H.reqN; i++) mixShape(H.want, H.reqS[i], H.reqK[i]);
      }
      follow(H, dt);
      // (A hand shut on something is still; an empty one's fingers drift a little, each on its own.)
      let held = 0;
      for (let i = 0; i < H.reqN; i++) if (H.reqS[i] === 'grip') held = Math.max(held, H.reqK[i]);
      this.shapeHand(side, H.cur, (1 - held) * (this.dead ? 0 : 1), sim.time);
      H.reqN = 0;
    }
  }

  // The hand made into a shape (herohands.js numbers), turned from the hand as modelled (flat and open: Knight.animate
  // leaves a hero's fingers so): each finger out from the middle one and in toward the palm, knuckle to tip; the thumb
  // round under the palm, in toward the fingers, and bent at its two joints.
  shapeHand(side, c, life, time) {
    const { wq, wt } = this.pose, h = this.arms[side].h, B = this.handBits[side], seed = this.slot * 3.1 + (side === 'r' ? 5 : 0);
    quatRotate(HN, 0, wq, h * 4, this.bank.grip[side].palm, 0);              // the palm's normal, out of the palm
    const m0 = B.f[1][0] * 3;
    sub3(HF, wt, m0, wt, h * 3); nrm3(HF);                                    // the hand's length, wrist to the middle knuckle
    for (let f = 0; f < 4; f++) {
      const ch = B.f[f], j0 = ch[0] * 3;
      // Spread: about the palm's normal, away from the middle finger (the index toward the thumb, the others toward the
      // little finger's side).
      const sp = c[12 + f];
      if (f !== 1 && Math.abs(sp) > 1e-3) {
        sub3(HS, wt, j0, wt, m0);                                              // this knuckle from the middle one
        sub3(HD, wt, ch[1] * 3, wt, j0);
        crs3(HT, HN, HD);
        const sg = dot3(HT, HS) >= 0 ? 1 : -1;
        quatAxisAngle(ikQ, 0, HN[0] * sg, HN[1] * sg, HN[2] * sg, sp);
        this.rigid(ch, ikQ, wt[j0], wt[j0 + 1], wt[j0 + 2]);
      }
      for (let i = 0; i < 3; i++) {
        const j = ch[i], a = ch[i] * 3, b = (ch[i + 1] ?? ch[i]) * 3;
        if (a === b) break;
        sub3(HD, wt, b, wt, a); nrm3(HD);
        crs3(HT, HD, HN); nrm3(HT);
        const ang = c[f * 3 + i] + (i === 0 ? drift(f, time, seed, life) : 0);
        quatAxisAngle(ikQ, 0, HT[0], HT[1], HT[2], ang);
        this.rigidFrom(ch, i, ikQ, wt[j * 3], wt[j * 3 + 1], wt[j * 3 + 2]);
      }
    }
    // The thumb.
    const T = B.t, t0 = T[0] * 3, tip = T[T.length - 1] * 3;
    if (T.length < 3) return;
    sub3(HS, wt, tip, wt, t0);
    // Round under the palm: about the hand's length, the way that takes it to the palm's side.
    crs3(HT, HF, HS);
    let sg = dot3(HT, HN) >= 0 ? 1 : -1;
    quatAxisAngle(ikQ, 0, HF[0] * sg, HF[1] * sg, HF[2] * sg, c[16]);
    this.rigid(T, ikQ, wt[t0], wt[t0 + 1], wt[t0 + 2]);
    quatRotate(HP, 0, ikQ, 0, HN, 0);                                          // the thumb's own pad, turned with it
    // In toward the fingers: about the palm's normal, the way that takes its tip toward the fingertips.
    sub3(HS, wt, tip, wt, t0);
    crs3(HT, HN, HS);
    sg = dot3(HT, HF) >= 0 ? 1 : -1;
    quatAxisAngle(ikQ, 0, HN[0] * sg, HN[1] * sg, HN[2] * sg, c[17]);
    this.rigid(T, ikQ, wt[t0], wt[t0 + 1], wt[t0 + 2]);
    quatRotate(HP, 0, ikQ, 0, HP, 0);
    // Bent at its two joints, toward its pad.
    for (let i = 1; i < 3; i++) {
      const j = T[i], a = T[i] * 3, b = (T[i + 1] ?? T[i]) * 3;
      if (a === b) break;
      sub3(HD, wt, b, wt, a); nrm3(HD);
      crs3(HT, HD, HP); nrm3(HT);
      quatAxisAngle(ikQ, 0, HT[0], HT[1], HT[2], c[17 + i]);
      this.rigidFrom(T, i, ikQ, wt[j * 3], wt[j * 3 + 1], wt[j * 3 + 2]);
    }
  }

  // rigid() for the joints of a chain from its i-th on.
  rigidFrom(chain, i, q, px, py, pz) {
    const { wq, wt } = this.pose;
    for (let k = i; k < chain.length; k++) {
      const j = chain[k];
      ikV[0] = wt[j * 3] - px; ikV[1] = wt[j * 3 + 1] - py; ikV[2] = wt[j * 3 + 2] - pz;
      quatRotate(ikV, 0, q, 0, ikV, 0);
      wt[j * 3] = px + ikV[0]; wt[j * 3 + 1] = py + ikV[1]; wt[j * 3 + 2] = pz + ikV[2];
      quatMul(wq, j * 4, q, 0, wq, j * 4);
    }
  }

  // Folded further forward than `cap` (from upright, hips to chest), the body's straightened from the waist to that.
  capPitch(cap) {
    const { wt } = this.pose, p = this.J.pelvis * 3, c3 = this.J.spine3 * 3, s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const pitch = Math.atan2((wt[c3] - wt[p]) * s + (wt[c3 + 2] - wt[p + 2]) * c, wt[c3 + 1] - wt[p + 1]);
    if (pitch <= cap) return;
    const sj = this.upperBody[0] * 3;
    quatAxisAngle(ikQ, 0, c, 0, -s, cap - pitch);
    this.rigid(this.upperBody, ikQ, wt[sj], wt[sj + 1], wt[sj + 2]);
  }

  // The off hand kept in at the chest through a blow whose clip throws it out wide.
  guardArm() {
    const { wt } = this.pose, c3 = this.J.spine3 * 3, s = Math.sin(this.yaw), c = Math.cos(this.yaw), k = this.rig.height / 1.8;
    const w = 0.85 * ease(Math.min(this.actT / 0.12, 1));
    this.reachTo('l', wt[c3] + (s * 0.3 + c * 0.14) * k, wt[c3 + 1] - 0.14 * k, wt[c3 + 2] + (c * 0.3 - s * 0.14) * k, [c * 0.7, -0.7, -s * 0.7], w);
  }

  // A shoulder to its wrist, as the arm is now.
  armLen(side) {
    const { wt } = this.pose, A = this.arms[side], U = A.u * 3, F = A.f * 3, H = A.h * 3;
    return Math.hypot(wt[F] - wt[U], wt[F + 1] - wt[U + 1], wt[F + 2] - wt[U + 2]) + Math.hypot(wt[H] - wt[F], wt[H + 1] - wt[F + 1], wt[H + 2] - wt[F + 2]);
  }

  // Everything above the hips turned about the upright: to his left for more, to his right for less.
  // The pauldrons' joints (tools/heroes/pauldrons.py), set last of all: each is its upper arm, place and turn, while the
  // arm is at or below PAULDRON_FROM of level; past that it's turned back down about the shoulder by PAULDRON_HOLD of
  // the rise, as a pauldron hung from the shoulder lets the arm lift under it. (Riding the arm all the way, a cheer or
  // an overhead blow stood the plate up over the helm and hid the head: the critics, all four rounds.)
  posePauldrons() {
    const { wq, wt } = this.pose;
    for (const { p, u, f } of this.pauldronJ) {
      const U = u * 3, F = f * 3;
      let dx = wt[F] - wt[U], dy = wt[F + 1] - wt[U + 1], dz = wt[F + 2] - wt[U + 2];
      const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
      const rise = Math.asin(clamp(dy, -1, 1)) - PAULDRON_FROM;
      wt[p * 3] = wt[U]; wt[p * 3 + 1] = wt[U + 1]; wt[p * 3 + 2] = wt[U + 2];
      const h = Math.hypot(dx, dz);
      if (rise <= 0 || h < 1e-3) { wq[p * 4] = wq[u * 4]; wq[p * 4 + 1] = wq[u * 4 + 1]; wq[p * 4 + 2] = wq[u * 4 + 2]; wq[p * 4 + 3] = wq[u * 4 + 3]; continue; }
      // (About the level line square to the arm, (d x up): a turn of +a about it raises the arm's line, so -a lowers it.)
      quatAxisAngle(ikQ, 0, -dz / h, 0, dx / h, -PAULDRON_HOLD * rise);
      quatMul(wq, p * 4, ikQ, 0, wq, u * 4);
    }
  }

  // A mace and board's blow, laid over its clip (BOARD_ARCS): the striking arm's wrist carried through its keys, the
  // shoulders turned with it; eased in at the start of the blow and out after it.
  poseArc(dt) {
    const sw = this.swing, A = sw?.arc;
    this.arcW = damp(this.arcW || 0, A ? 1 : 0, A ? 12 : 7, dt);
    if (A) { this.arcOf = A; const at = sw.hits.length ? sw.hits[0] : 1, f = this.actT / sw.clip.dur; this.arcP = f < at ? f / at : 1 + (f - at) / Math.max(0.05, sw.end - at); }
    const B = this.arcOf, w = ease(this.arcW);
    if (!B || w < 0.01) return;
    const K = B.keys, p = this.arcP, sg = B.side === 'r' ? 1 : -1, u = this.rig.height / 1.8;
    let i = 0; while (i < K.length && K[i].p < p) i++;
    const b = K[Math.min(i, K.length - 1)], a = i ? K[Math.min(i - 1, K.length - 1)] : null;
    let k = a && i < K.length ? clamp((p - a.p) / Math.max(1e-4, b.p - a.p), 0, 1) : 1;
    k = b.e === 'in' ? k * k : b.e === 'out' ? 1 - (1 - k) * (1 - k) : ease(k);
    // (Before its first key the arm is where the clip has it: the first key is come to as the arc comes on.)
    const mix = (n, j) => (a && i < K.length ? a[n][j] + (b[n][j] - a[n][j]) * k : b[n][j]);
    const lead = a ? 1 : clamp(p / Math.max(1e-4, b.p), 0, 1), ww = w * (i >= K.length ? clamp(1 - (p - K[K.length - 1].p) / 0.5, 0, 1) : ease(lead));
    const tw = (a && i < K.length ? a.tw + (b.tw - a.tw) * k : b.tw) * sg;
    if (tw) this.twistTorso(-tw * ww);
    const { wt } = this.pose, U = this.arms[B.side].u * 3, s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    // (Forward is (s, c); his right is (-c, s).)
    const h = [mix('h', 0) * u, mix('h', 1) * u * sg, mix('h', 2) * u], q = [mix('pole', 0), mix('pole', 1) * sg, mix('pole', 2)];
    this.reachTo(B.side, wt[U] + s * h[0] - c * h[1], wt[U + 1] + h[2], wt[U + 2] + c * h[0] + s * h[1],
      [s * q[0] - c * q[1], q[2], c * q[0] + s * q[1]], ww);
  }

  twistTorso(a) {
    const { wt } = this.pose, sj = this.upperBody[0] * 3;
    quatAxisAngle(ikQ, 0, 0, 1, 0, a);
    this.rigid(this.upperBody, ikQ, wt[sj], wt[sj + 1], wt[sj + 2]);
  }

  // The weapon arm put out along a line and the weapon pointed down it, for so long: a mace levelled for the beam that
  // comes off its head, a spear held to the sky, a hand on the wind it's working. d: the line. o: side, aim (false: the
  // arm alone), lean (the body with it, forward for more), in (seconds to get there).
  pointAt(d, secs, o = {}) { this.point = { d: norm([d[0], d[1], d[2]]), t: 0, dur: secs, side: o.side || 'r', aim: o.aim !== false, in: o.in ?? 0.14, lean: o.lean || 0 }; }

  posePoint() {
    const p = this.point, { wt } = this.pose, w = ease(Math.min(p.t / p.in, (p.dur - p.t) / 0.2)), s = Math.sin(this.yaw), c = Math.cos(this.yaw), sd = p.side === 'r' ? -1 : 1;
    if (p.lean) { const sj = this.upperBody[0] * 3; quatAxisAngle(ikQ, 0, c, 0, -s, p.lean * w); this.rigid(this.upperBody, ikQ, wt[sj], wt[sj + 1], wt[sj + 2]); }
    const U = this.arms[p.side].u * 3, L = this.armLen(p.side) * 0.94, d = p.d;
    this.reachTo(p.side, wt[U] + d[0] * L, wt[U + 1] + d[1] * L, wt[U + 2] + d[2] * L, [c * sd * 0.4, -1, -s * sd * 0.4], w);
    this.shutHand(p.side, w, 'point');
  }

  // A throw with no clip in it: the arm back behind the head and whipped forward, the shoulders turning with it. Either
  // arm, standing or at a run (the legs are left to whatever they're doing). fn: as it leaves the hand, half-way through.
  // yaw: the way it's thrown, if not the way he faces (the body turns to it from the waist).
  toss(side, secs, fn, yaw = null) { this.tossing = { side, t: 0, dur: secs, fn, done: false, yaw }; }

  poseToss() {
    const q = this.tossing, u = q.t / q.dur, sd = q.side === 'l' ? 1 : -1, { wt } = this.pose, k2 = this.rig.height / 1.8;
    // (From the shoulder: out to its own side, up, forward. Cocked; let go; followed through.)
    const C = [0.14, 0.4, -0.26], R = [0.04, 0.14, 0.58], F = [-0.2, -0.28, 0.4];
    let p, w, tw;
    if (u < 0.36) { const k = ease(u / 0.36); p = C; w = k; tw = 0.4 * k; }
    else if (u < 0.56) { const k = ((u - 0.36) / 0.2) ** 2; p = [C[0] + (R[0] - C[0]) * k, C[1] + (R[1] - C[1]) * k, C[2] + (R[2] - C[2]) * k]; w = 1; tw = 0.4 - 0.75 * k; }
    else { const k = ease((u - 0.56) / 0.44); p = [R[0] + (F[0] - R[0]) * k, R[1] + (F[1] - R[1]) * k, R[2] + (F[2] - R[2]) * k]; w = 1 - k; tw = -0.35 * (1 - k); }
    const env = Math.min(1, u / 0.2, (1 - u) / 0.3), off = q.yaw === null ? 0 : clamp(wrapAngle(q.yaw - this.yaw), -1.3, 1.3), ya = this.yaw + off;
    this.twistTorso(tw * sd + off * ease(env));
    const s = Math.sin(ya), c = Math.cos(ya), ox = c * sd, oz = -s * sd, U = this.arms[q.side].u * 3;
    this.reachTo(q.side, wt[U] + (ox * p[0] + s * p[2]) * k2, wt[U + 1] + p[1] * k2, wt[U + 2] + (oz * p[0] + c * p[2]) * k2, [ox * 0.8, -0.6, oz * 0.8], w);
    // (Shut on it till it leaves the hand at the top of the whip; then the hand's left open after it.)
    this.shutHand(q.side, Math.max(env, 0.3), u < 0.5 ? 'grip' : 'open');
  }

  // Both arms held out wide, a blade's length from each shoulder: a body that's turning with something in each fist.
  poseSpread() {
    const { wt } = this.pose, w = this.spread, s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    for (const [side, sd] of [['l', 1], ['r', -1]]) {
      const U = this.arms[side].u * 3, L = this.armLen(side) * 0.96;
      this.reachTo(side, wt[U] + c * sd * L * 0.97 + s * L * 0.12, wt[U + 1] - L * 0.12, wt[U + 2] - s * sd * L * 0.97 + c * L * 0.12, [-s, -0.3, -c], w);
    }
  }

  // The bow drawn by the arms themselves: the body side-on behind it, the bow arm out straight at the mark (or up, for an
  // arrow meant to fall), the head left looking down the arrow, and the string hand back along the line to the cheek, as far
  // as it's drawn.
  // Between blows in a fight, where the fight's own stance (one clip for everyone, its off arm held straight out) doesn't suit
  // what's in the hands. An archer: the bow low before her on a bent arm, not out at arm's length. A swordsman with nothing
  // in the other hand (a bard): that hand in by his hip, not held out open.
  poseReady() {
    const { wt } = this.pose, w = ease(this.readyW) * (1 - Math.min(1, this.bowW * 1.5)), s = Math.sin(this.yaw), c = Math.cos(this.yaw), u = this.rig.height / 1.8;
    if (w < 0.01) return;
    const U = this.arms.l.u * 3;
    // ([forward, to his left, down] from the left shoulder.)
    const q = this.style === 'bow' ? [0.25, 0.01, 0.31] : [0.1, 0.1, 0.52];
    this.reachTo('l', wt[U] + (s * q[0] + c * q[1]) * u, wt[U + 1] - q[2] * u, wt[U + 2] + (c * q[0] - s * q[1]) * u, [c * 0.6 - s * 0.4, -0.7, -s * 0.6 - c * 0.4], w);
  }

  poseBow() {
    const { wt } = this.pose, w = this.bowW, s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    this.twistTorso(-0.8 * w);
    const hj = this.headBits[0] * 3;
    quatAxisAngle(ikQ, 0, 0, 1, 0, 0.6 * w);
    this.rigid(this.headBits, ikQ, wt[hj], wt[hj + 1], wt[hj + 2]);
    const cp = Math.cos(this.bowPitch), d = [s * cp, Math.sin(this.bowPitch), c * cp];
    const A = this.arms.l, U = A.u * 3, H = A.h * 3, L = this.armLen('l') * 0.97;
    this.reachTo('l', wt[U] + d[0] * L, wt[U + 1] + d[1] * L, wt[U + 2] + d[2] * L, [c * 0.3, -1, -s * 0.3], w);
    const back = 0.14 + 0.5 * this.pull;
    this.reachTo('r', wt[H] - d[0] * back - c * 0.03, wt[H + 1] - d[1] * back + 0.02, wt[H + 2] - d[2] * back + s * 0.03, [-c * 0.8 - s * 0.5, 0.2, s * 0.8 - c * 0.5], w);
    this.shutHand('r', w, 'hook');
  }

  // Joints moved as one piece: turned by q about a point.
  rigid(list, q, px, py, pz) {
    const { wq, wt } = this.pose;
    for (const j of list) {
      ikV[0] = wt[j * 3] - px; ikV[1] = wt[j * 3 + 1] - py; ikV[2] = wt[j * 3 + 2] - pz;
      quatRotate(ikV, 0, q, 0, ikV, 0);
      wt[j * 3] = px + ikV[0]; wt[j * 3 + 1] = py + ikV[1]; wt[j * 3 + 2] = pz + ikV[2];
      quatMul(wq, j * 4, q, 0, wq, j * 4);
    }
  }

  // The whole body turned over about its hips: forward (a flip) and sideways (a cartwheel).
  tumble() {
    const { wt } = this.pose, pj = this.J.pelvis * 3, s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    quatAxisAngle(ikQ, 0, c, 0, -s, this.bodyFlip);
    if (this.bodyRoll) { quatAxisAngle(ikQ2, 0, s, 0, c, this.bodyRoll); quatMul(ikQ, 0, ikQ2, 0, ikQ, 0); }
    if (!this.allJoints) this.allJoints = Array.from({ length: this.rig.count }, (_, i) => i);
    this.rigid(this.allJoints, ikQ, wt[pj], wt[pj + 1] + 0.1, wt[pj + 2]);
  }

  // One arm's hand put at a point: shoulder where it is, the elbow out toward `pole`, upper arm and forearm turned to
  // reach, and the hand and its fingers carried with the forearm. w: how far from where the clip had it (0) to there (1).
  reachTo(side, tx, ty, tz, pole, w = 1) { this.reachLimb(this.arms[side], tx, ty, tz, pole, w); }

  // The circle an elbow can be on with the wrist at `t` (the shoulder to t, as far as the arm goes): its centre, radius,
  // and two ways across it, e1 toward `pole` and e2 round from it.
  elbowRing(side, t, pole) {
    const { wt } = this.pose, A = this.arms[side], U = A.u * 3, F = A.f * 3, H = A.h * 3;
    const L1 = Math.hypot(wt[F] - wt[U], wt[F + 1] - wt[U + 1], wt[F + 2] - wt[U + 2]), L2 = Math.hypot(wt[H] - wt[F], wt[H + 1] - wt[F + 1], wt[H + 2] - wt[F + 2]);
    let ux = t[0] - wt[U], uy = t[1] - wt[U + 1], uz = t[2] - wt[U + 2];
    const dl = Math.hypot(ux, uy, uz) || 1e-6, D = Math.min(dl, (L1 + L2) * 0.995);
    ux /= dl; uy /= dl; uz /= dl;
    const m = (L1 * L1 - L2 * L2 + D * D) / (2 * D), r = Math.sqrt(Math.max(0, L1 * L1 - m * m));
    const pd = pole[0] * ux + pole[1] * uy + pole[2] * uz, e1 = norm([pole[0] - ux * pd, pole[1] - uy * pd, pole[2] - uz * pd]);
    return { C: [wt[U] + ux * m, wt[U + 1] + uy * m, wt[U + 2] + uz * m], T: [wt[U] + ux * D, wt[U + 1] + uy * D, wt[U + 2] + uz * D], r, e1, e2: [uy * e1[2] - uz * e1[1], uz * e1[0] - ux * e1[2], ux * e1[1] - uy * e1[0]] };
  }

  // Where an elbow goes for a fist on a haft (a, toward its head) with the wrist at `t`: where it was meant to point
  // (`pole`), unless the forearm would then meet the haft so far off how a fist meets it (a little under a right angle,
  // GRIP_COS) that the wrist bends more than GRIP_EASE to make it up; then round its circle, as little as does. (A cost,
  // looked over the circle, not the two places exactly right: the elbow stays where it was meant to be while it can, and
  // doesn't jump from one side of the arm to the other between frames.)
  gripPole(side, t, a, pole) {
    const R = this.elbowRing(side, t, pole), want = Math.acos(GRIP_COS);
    const cost = (f) => {
      const cf = Math.cos(f), sf = Math.sin(f);
      const dx = R.T[0] - (R.C[0] + R.r * (R.e1[0] * cf + R.e2[0] * sf)), dy = R.T[1] - (R.C[1] + R.r * (R.e1[1] * cf + R.e2[1] * sf)), dz = R.T[2] - (R.C[2] + R.r * (R.e1[2] * cf + R.e2[2] * sf));
      const an = Math.acos(clamp((dx * a[0] + dy * a[1] + dz * a[2]) / (Math.hypot(dx, dy, dz) || 1), -1, 1)), over = Math.max(0, Math.abs(an - want) - GRIP_EASE);
      return over * over * 4 + f * f * 0.35;
    };
    let best = 0, bc = cost(0);
    for (let i = 1; i < 32; i++) { const f = -Math.PI + i * Math.PI / 16, k = cost(f); if (k < bc) { bc = k; best = f; } }
    // (Then a little either side of the best of those.)
    for (let h = Math.PI / 32; h > 0.005; h /= 2) { const k1 = cost(best - h), k2 = cost(best + h); if (k1 < bc) { bc = k1; best -= h; } else if (k2 < bc) { bc = k2; best += h; } }
    const cf = Math.cos(best), sf = Math.sin(best);
    return [R.e1[0] * cf + R.e2[0] * sf, R.e1[1] * cf + R.e2[1] * sf, R.e1[2] * cf + R.e2[2] * sf];
  }

  // How a fist lies round a haft (a, toward its head) with its forearm along d: its grip (gq's y) on the haft, its fingers as
  // near down the forearm as that leaves them. The hand's world turn.
  fistQuat(side, gq, a, d) {
    ikV2[0] = 0; ikV2[1] = 1; ikV2[2] = 0; quatRotate(ikV2, 0, gq, 0, ikV2, 0);
    const Lx = norm([ikV2[0], ikV2[1], ikV2[2]]), Ly = norm(orth(this.bank.grip[side].fingers, Lx)), Lz = cross(Lx, Ly);
    const Wx = norm(a), Wy = norm(orth(d, Wx)), Wz = cross(Wx, Wy);
    const col = (j) => [Wx[0] * Lx[j] + Wy[0] * Ly[j] + Wz[0] * Lz[j], Wx[1] * Lx[j] + Wy[1] * Ly[j] + Wz[1] * Lz[j], Wx[2] * Lx[j] + Wy[2] * Ly[j] + Wz[2] * Lz[j]];
    return matToQuat(col(0), col(1), col(2));
  }

  // Where a wrist goes, and its elbow, for the fist (gt: the grip's place in the hand) to close on a haft at P: worked out
  // before the arm's moved, round the loop of wrist, elbow, forearm and the fist's turn a few times.
  fistPlan(side, P, a, gq, gt, pole) {
    const { wt } = this.pose, U = this.arms[side].u * 3;
    const o = [0, 0, 0];
    let W = [P[0], P[1], P[2]], pp = pole;
    { const sx = P[0] - wt[U], sy = P[1] - wt[U + 1], sz = P[2] - wt[U + 2], l = Math.hypot(sx, sy, sz) || 1, k = Math.hypot(gt[0], gt[1], gt[2]) / l; W = [P[0] - sx * k, P[1] - sy * k, P[2] - sz * k]; }
    for (let it = 0; it < 4; it++) {
      pp = this.gripPole(side, W, a, pole);
      const R = this.elbowRing(side, W, pp), E = [R.C[0] + R.r * R.e1[0], R.C[1] + R.r * R.e1[1], R.C[2] + R.r * R.e1[2]];
      const Q = this.fistQuat(side, gq, a, norm([R.T[0] - E[0], R.T[1] - E[1], R.T[2] - E[2]]));
      quatRotate(o, 0, Q, 0, gt, 0);
      W = [P[0] - o[0], P[1] - o[1], P[2] - o[2]];
    }
    return [W, pp];
  }


  // A fist round a haft lying along `a` (toward its head): the hand turned so its grip (gq: its y the haft's way out past
  // the thumb) is on the haft and its fingers as near down the forearm as that leaves them, a fist's own shape and not one
  // bent back on itself; then half the hand's roll on the forearm taken by the forearm, as an arm turns a fist (the two
  // bones of it), so the wrist doesn't wring. bend: the haft may give, toward where the forearm lays it, past GRIP_BEND of
  // a bent wrist (a: changed where it lies). w: how far.
  fistOn(side, gq, a, w = 1, bend = false) {
    if (w < 0.001) return;
    const { wq, wt } = this.pose, A = this.arms[side], F = A.f, H = A.h, rig = this.rig;
    const d = norm([wt[H * 3] - wt[F * 3], wt[H * 3 + 1] - wt[F * 3 + 1], wt[H * 3 + 2] - wt[F * 3 + 2]]);
    if (bend) {
      const an = Math.acos(clamp(dot3(norm(a), d), -1, 1)), want = Math.acos(GRIP_COS);
      if (Math.abs(an - want) > GRIP_BEND) {
        const to = want + Math.sign(an - want) * GRIP_BEND, pd = dot3(a, d), pp = norm([a[0] - d[0] * pd, a[1] - d[1] * pd, a[2] - d[2] * pd]);
        for (let i = 0; i < 3; i++) a[i] += (d[i] * Math.cos(to) + pp[i] * Math.sin(to) - a[i]) * w;
        const n = Math.hypot(a[0], a[1], a[2]) || 1; a[0] /= n; a[1] /= n; a[2] /= n;
      }
    }
    const Q = this.fistQuat(side, gq, a, d);
    quatNlerp(ikQ3, 0, wq, H * 4, Q, 0, w);
    // (The fingers come with the hand.)
    ikQ[0] = -wq[H * 4]; ikQ[1] = -wq[H * 4 + 1]; ikQ[2] = -wq[H * 4 + 2]; ikQ[3] = wq[H * 4 + 3];
    quatMul(ikQ2, 0, ikQ3, 0, ikQ, 0);
    this.rigid(A.fingers, ikQ2, wt[H * 3], wt[H * 3 + 1], wt[H * 3 + 2]);
    wq[H * 4] = ikQ3[0]; wq[H * 4 + 1] = ikQ3[1]; wq[H * 4 + 2] = ikQ3[2]; wq[H * 4 + 3] = ikQ3[3];
    // (The hand's turn on the forearm against how it's set on it at rest, about the forearm's own line; half of it the forearm's.)
    ikQ[0] = -wq[F * 4]; ikQ[1] = -wq[F * 4 + 1]; ikQ[2] = -wq[F * 4 + 2]; ikQ[3] = wq[F * 4 + 3];
    quatMul(ikQ2, 0, ikQ, 0, ikQ3, 0);
    const R = rig.restR, H4 = H * 4;
    ikQ[0] = -R[H4]; ikQ[1] = -R[H4 + 1]; ikQ[2] = -R[H4 + 2]; ikQ[3] = R[H4 + 3];
    quatMul(ikQ2, 0, ikQ2, 0, ikQ, 0);
    const b = norm([rig.restT[H * 3], rig.restT[H * 3 + 1], rig.restT[H * 3 + 2]]);
    const tau = wrapAngle(2 * Math.atan2(ikQ2[0] * b[0] + ikQ2[1] * b[1] + ikQ2[2] * b[2], ikQ2[3]));
    if (Math.abs(tau) > 1e-3) { quatAxisAngle(ikQ, 0, d[0], d[1], d[2], tau * 0.5); quatMul(wq, F * 4, ikQ, 0, wq, F * 4); }
  }


  // The same for any limb of three joints (A: u, f, h, and the fingers, or toes, that go with h): a leg's hip, knee and ankle.
  reachLimb(A, tx, ty, tz, pole, w = 1) {
    const { wq, wt } = this.pose, U = A.u * 3, F = A.f * 3, H = A.h * 3;
    const sx = wt[U], sy = wt[U + 1], sz = wt[U + 2];
    const e0 = [wt[F] - sx, wt[F + 1] - sy, wt[F + 2] - sz], h0 = [wt[H] - wt[F], wt[H + 1] - wt[F + 1], wt[H + 2] - wt[F + 2]];
    const L1 = Math.hypot(...e0), L2 = Math.hypot(...h0);
    tx = wt[H] + (tx - wt[H]) * w; ty = wt[H + 1] + (ty - wt[H + 1]) * w; tz = wt[H + 2] + (tz - wt[H + 2]) * w;
    let dx = tx - sx, dy = ty - sy, dz = tz - sz, d = Math.hypot(dx, dy, dz) || 1e-6;
    const most = (L1 + L2) * 0.995;
    if (d > most) { dx *= most / d; dy *= most / d; dz *= most / d; d = most; }
    const ux = dx / d, uy = dy / d, uz = dz / d;
    const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d), hgt = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    const pd = pole[0] * ux + pole[1] * uy + pole[2] * uz;
    const pp = norm([pole[0] - ux * pd, pole[1] - uy * pd, pole[2] - uz * pd]);
    const ex = ux * a + pp[0] * hgt, ey = uy * a + pp[1] * hgt, ez = uz * a + pp[2] * hgt;
    // The upper arm onto its new line, then the forearm (already carried by that) onto its own.
    fromTo(ikQ, norm(e0), norm([ex, ey, ez]));
    quatRotate(ikV2, 0, ikQ, 0, h0, 0);
    fromTo(ikQ2, norm([ikV2[0], ikV2[1], ikV2[2]]), norm([dx - ex, dy - ey, dz - ez]));
    quatMul(ikQ3, 0, ikQ2, 0, ikQ, 0);
    quatMul(wq, A.u * 4, ikQ, 0, wq, A.u * 4);
    quatMul(wq, A.f * 4, ikQ3, 0, wq, A.f * 4);
    const hx = wt[H], hy = wt[H + 1], hz = wt[H + 2];
    wt[F] = sx + ex; wt[F + 1] = sy + ey; wt[F + 2] = sz + ez;
    this.rigid(A.fingers, ikQ3, hx, hy, hz);
    quatMul(wq, A.h * 4, ikQ3, 0, wq, A.h * 4);
    const mx = sx + dx - hx, my = sy + dy - hy, mz = sz + dz - hz;
    wt[H] = sx + dx; wt[H + 1] = sy + dy; wt[H + 2] = sz + dz;
    for (const k of A.fingers) { wt[k * 3] += mx; wt[k * 3 + 1] += my; wt[k * 3 + 2] += mz; }
  }

  // The lute in the hands, and the hands on it: the left on the neck, the right at the strings, doing what the tune asks.
  // Three ways of playing (tune.v): 0 a steady strum, down and up across the strings, the body swaying with it;
  // 1 picking, small and quick, bent over the neck with the left hand running up and down it; 2 the great wheeling strum,
  // the arm thrown up and round and down through every string, the neck raised and the back arched.
  poseLute() {
    const { wq, wt } = this.pose, tn = this.tune, w = this.luteW, L = this.luteP, u = this.rig.height / 1.8;
    const t = tn ? tn.t : 0, v = tn ? tn.v : 0, bpm = tn?.rate || 1;
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    let across = 0, lift = 0.04, slide = 0, lean = 0, sway = 0, raise = 0, alongY = 0;
    let twist = 0, nod = 0, wheel = 0, wheelOut = 0;
    if (v === 1) {
      // (Bent right over it, head down over the neck, the wrist quick and small: the body's the picture, bobbing with the run.)
      const ph = t * 5.6 * bpm * 6.2832;
      across = 0.06 * Math.sin(ph * 1.5); lift = 0.03 + 0.02 * Math.cos(ph * 3);
      slide = 0.1 * Math.sin(t * 1.7 * bpm) + 0.04 * Math.sin(t * 4.3 * bpm);
      lean = 0.46 + 0.05 * Math.sin(ph * 0.5); sway = 0.04 * Math.sin(t * 2.8 * bpm); nod = 0.34 + 0.08 * Math.sin(ph * 0.5);
    } else if (v === 2) {
      // (One wheel a beat: the hand at the strings; then out to his side and up over his shoulder, elbow first; a moment
      // there with his back arched; down outside himself and through the strings in a twelfth of a second; past them to
      // the hip, the body dipping after it.)
      const beat = (t * 0.95 * bpm) % 1;
      const th = (beat < 0.28 ? 0 : beat < 0.55 ? 0.5 * ((beat - 0.28) / 0.27) ** 1.4 : beat < 0.65 ? 0.5 : beat < 0.75 ? 0.5 + 0.5 * ((beat - 0.65) / 0.1) ** 1.5 : 1) * 6.2832;
      const past = beat >= 0.75 ? Math.sin((beat - 0.75) / 0.25 * Math.PI) : 0;
      across = 0.26 * past; alongY = -0.1 * past; lift = 0.05; wheel = (1 - Math.cos(th)) * 0.5; wheelOut = Math.abs(Math.sin(th));
      raise = 0.3 + 0.1 * Math.sin(th); lean = -0.22 * wheel + 0.18 * past; sway = 0.05 * Math.sin(th); twist = -0.16 * wheel - 0.12 * past; nod = 0.14 * past;
      slide = 0.04 * Math.sin(t * 1.3);
    } else {
      // (Down on the beat harder than up, the hand a hand's breadth past the strings each way so the elbow's seen to work;
      // the shoulders turn against it, the head comes down on the downstroke, and the left hand shifts on the neck.)
      const ph = t * 2.7 * bpm * 6.2832;
      across = 0.24 * Math.sin(ph) + 0.04 * Math.sin(ph * 2); lift = 0.04 + 0.04 * Math.cos(ph);
      slide = 0.07 * Math.round(Math.sin(t * 1.35 * bpm * 6.2832 * 0.5) * 1.2);
      lean = 0.07 + 0.06 * Math.sin(ph); sway = 0.06 * Math.sin(ph * 0.5); twist = 0.12 * Math.sin(ph); nod = 0.14 * Math.max(0, Math.sin(ph));
    }
    lean += tn?.lean || 0;
    // The body with the tune, from the waist.
    if (lean || sway) {
      const sj = this.upperBody[0] * 3;
      quatAxisAngle(ikQ, 0, c, 0, -s, lean * w);
      quatAxisAngle(ikQ2, 0, s, 0, c, sway * w);
      quatMul(ikQ, 0, ikQ2, 0, ikQ, 0);
      this.rigid(this.upperBody, ikQ, wt[sj], wt[sj + 1], wt[sj + 2]);
    }
    if (twist) this.twistTorso(twist * w);
    if (nod) { const hj = this.headBits[0] * 3; quatAxisAngle(ikQ, 0, c, 0, -s, nod * w); this.rigid(this.headBits, ikQ, wt[hj], wt[hj + 1], wt[hj + 2]); }
    // The lute by the chest.
    const j = this.J.spine3, lq = this.luteQ || (this.luteQ = new Float32Array(4)), lt = this.luteT || (this.luteT = new Float32Array(3));
    quatMul(lq, 0, wq, j * 4, this.lutePlayQ, 0);
    quatRotate(lt, 0, wq, j * 4, this.lutePlayT, 0);
    lt[0] += wt[j * 3]; lt[1] += wt[j * 3 + 1]; lt[2] += wt[j * 3 + 2];
    if (raise) { quatAxisAngle(ikQ, 0, 0, 0, 1, raise * w); quatMul(lq, 0, lq, 0, ikQ, 0); }
    const X = [0, 0, 0], Y = [0, 0, 0], Z = [0, 0, 0];
    quatRotate(X, 0, lq, 0, [1, 0, 0], 0); quatRotate(Y, 0, lq, 0, [0, 1, 0], 0); quatRotate(Z, 0, lq, 0, [0, 0, 1], 0);
    const at = (x, y, z) => [lt[0] + X[0] * x + Y[0] * y + Z[0] * z, lt[1] + X[1] * x + Y[1] * y + Z[1] * z, lt[2] + X[2] * x + Y[2] * y + Z[2] * z];
    // Each wrist a fist's length short of what the fist is on, along the way the forearm comes to it.
    const put = (side, p, pole) => {
      const A = this.arms[side], U = A.u * 3;
      const dx = p[0] - wt[U], dy = p[1] - wt[U + 1], dz = p[2] - wt[U + 2], d = Math.hypot(dx, dy, dz) || 1, k = 0.07 * u / d;
      this.reachTo(side, p[0] - dx * k, p[1] - dy * k, p[2] - dz * k, pole, w);
    };
    // (His left is (c, 0, -s). The left elbow hangs down and out; the right is out behind the bowl.)
    put('l', at(L.neck[0], L.neck[1] + slide, L.neck[2] - L.neckR - 0.01), [c * 0.5 - s * 0.2, -1, -s * 0.5 - c * 0.2]);
    let pr = at(across, L.strum + alongY, lift);
    // (The wheel: from the strings out and up to above his own right shoulder, the arm thrown high, and down before him onto them again.)
    if (wheel) {
      const U = this.arms.r.u * 3, rx = -c, rz = s, top = [wt[U] + (rx * 0.3 + s * 0.05) * u, wt[U + 1] + 0.5 * u, wt[U + 2] + (rz * 0.3 + c * 0.05) * u];
      pr = [pr[0] + (top[0] - pr[0]) * wheel + rx * wheelOut * 0.42 * u, pr[1] + (top[1] - pr[1]) * wheel, pr[2] + (top[2] - pr[2]) * wheel + rz * wheelOut * 0.42 * u];
    }
    put('r', pr, [-c * 0.9 - s * 0.5, -0.45, s * 0.9 - c * 0.5]);
    // (Fingers on the strings at the neck; the pick between the thumb and the bent index; open, thrown wide, at the top of a wheel.)
    this.shutHand('l', w, 'chord');
    this.shutHand('r', w * (1 - wheelOut * 0.6), 'pick');
    this.luteLive = true;
  }

  // Take up the lute and play: for so many seconds, in one of the three ways (poseLute). The notes and the sound it throws
  // off are drawn while it's played (strumFx, src/sim/heroskills.js). o: elem (the notes' colour), rate (how fast), quiet.
  playLute(seconds, v = 0, o = {}) {
    if (!this.luteP || this.dead) return false;
    if (this.tune) { this.tune.dur = Math.max(this.tune.dur, this.tune.t + seconds); this.tune.v = v; Object.assign(this.tune, o); }
    else this.tune = { t: 0, dur: seconds, v, beat: -1, ...o };
    return true;
  }

  animate(dt, sim) {
    // A gesture asked for by the words, or a song, plays as a whole-body clip; ended when it's done (loops are timed).
    if (this.action && !this.swing && !this.dead && !this.surf && !this.jump) {
      const c = this.action;
      if (this.gesture && this.gestureT <= 0) { this.gesture = null; this.stopAction(0.3); }
      else if (!this.gesture && !c.loop && this.actT >= c.dur * 0.95) this.stopAction(0.25);
      else if (!this.gesture && !this.sitting && c.loop && c.name !== 'Crouch_Idle_Loop') this.stopAction(0.25);
      // Set off walking mid-gesture: a wave or a word stays in the arms and the legs walk; a dance or a kneel just stops.
      else if (this.gesture && this.actMask === 'full' && !this.sitting && this.speed > 0.35) {
        if (WHOLE_BODY.has(this.gesture)) { this.gesture = null; this.stopAction(0.25); }
        else { this.rFrom.set(this.pose.rot); this.pFrom.set(this.pose.pelvis); this.fromW = 1; this.fadeTime = 0.25; this.actMask = 'upper'; }
      }
    }
    super.animate(dt, sim);
  }

  gesture_(name, seconds) {
    if (this.dead || this.swing || this.surf || this.foe || !this.active) return;
    const list = GESTURES[name];
    if (!list) return;
    const moving = this.speed > 0.35 && !this.sitting;
    if (moving && WHOLE_BODY.has(name)) return;
    const clip = list[Math.floor(Math.random() * list.length)];
    if (!this.bank.clips[clip]) return;
    this.play(clip, 1, moving ? 'upper' : 'full', 0.25);
    this.gesture = name;
    this.gestureT = seconds ?? Math.min(6, this.bank.clips[clip].dur * (this.bank.clips[clip].loop ? 2 : 1));
  }

  write(snap, cOff, sim) {
    if (!this.visible && !(this.dead && !this.hidden && this.near < VIEW)) {
      snap[cOff + C.ACTIVE] = 0;
      snap.fill(0, cOff + C_PROPS, cOff + C_PROPS + 64);
      this.writeHero(snap, cOff, 0);
      return;
    }
    super.write(snap, cOff, sim);
    this.writeHero(snap, cOff, 1);
  }

  // What the render thread needs for the name over the head and the chat: see C_HERO in src/core/layout.js.
  writeHero(snap, cOff, shown) {
    const o = cOff + C_HERO, h = this.J.head * 3;
    snap[o] = shown ? 1 : 0;
    snap[o + 1] = shown ? this.pose.wt[h + 1] + (this.y - (this.posedY ?? this.y)) + 0.32 * this.rig.height / 1.8 : 0;
    snap[o + 2] = this.x; snap[o + 3] = this.y; snap[o + 4] = this.z;
    snap[o + 5] = this.hp / this.maxHp;
    snap[o + 6] = this.person.level;
    snap[o + 7] = this.party ? this.party.id : -1;
    snap[o + 8] = ACT_CODES[this.task?.kind] ?? 0;
    snap[o + 9] = this.dead ? 1 : 0;
    snap[o + 10] = this.below > 0 ? 1 : 0;
    snap[o + 11] = this.foe ? 1 : 0;
    // Your party: hired, what they're for (1 tank, 2 healer, 3 damage); and a quartermaster's post (1 town, 2 a portal's).
    // (2: one of yours who wants by, to take the lead: auto-play eases off for them, src/ui/autobrain.js letPass.)
    snap[o + 12] = this.hired ? (this.wantsLead ? 2 : 1) : 0;
    snap[o + 13] = this.hired ? { tank: 1, heal: 2, dps: 3 }[this.role] : 0;
    snap[o + 14] = this.broker ? (this.broker === 'town' ? 1 : 2) : 0;
    snap[o + 15] = this.hp;
  }
}

export const ACT_NAMES = ['town', 'hunt', 'delve', 'summit', 'surf', 'errands', 'social', 'perform', 'rest', 'return', 'duel', 'help'];
const ACT_CODES = Object.fromEntries(ACT_NAMES.map((n, i) => [n, i]));
// The hips' frame from where the joints stand: its x to his left (hip to hip), y up the spine, z before him; at the pelvis.
function hipFrame(pose, J, outQ, outT) {
  const wt = pose.wt, p = J[0] * 3, l = J[1] * 3, r = J[2] * 3, sp = J[3] * 3;
  const left = norm([wt[l] - wt[r], wt[l + 1] - wt[r + 1], wt[l + 2] - wt[r + 2]]);
  const up0 = norm([wt[sp] - wt[p], wt[sp + 1] - wt[p + 1] + 1e-4, wt[sp + 2] - wt[p + 2]]);
  const fwd = norm(cross(left, up0)), up = cross(fwd, left);
  outQ.set(matToQuat(left, up, fwd));
  outT[0] = wt[p]; outT[1] = wt[p + 1]; outT[2] = wt[p + 2];
}
const propQ = new Float32Array(4), propT = new Float32Array(3), propM = new Float32Array(16), flowDir = new Float32Array(2), surfPos = new Float32Array(3), surfLook = new Float32Array(3);
const ikQ = new Float32Array(4), ikQ2 = new Float32Array(4), ikQ3 = new Float32Array(4), ikV = new Float32Array(3), ikV2 = new Float32Array(3);
// (poseHands' own: the palm's normal, the hand's length, the thumb's pad, and three to work with.)
const HN = new Float32Array(3), HF = new Float32Array(3), HP = new Float32Array(3), HS = new Float32Array(3), HD = new Float32Array(3), HT = new Float32Array(3);
const sub3 = (o, a, i, b, j) => { o[0] = a[i] - b[j]; o[1] = a[i + 1] - b[j + 1]; o[2] = a[i + 2] - b[j + 2]; return o; };
const nrm3 = (o) => { const l = Math.hypot(o[0], o[1], o[2]) || 1; o[0] /= l; o[1] /= l; o[2] /= l; return o; };
const crs3 = (o, a, b) => { const x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[0] * b[1] - a[1] * b[0]; o[0] = x; o[1] = y; o[2] = z; return o; };
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const rideQ = new Float32Array(4), IDQ = new Float32Array([0, 0, 0, 1]);
// (How far a wrist on a haft bends from a fist's own shape before the haft gives: fistOn.)
const GRIP_BEND = 0.6;
// (A fist's grip on a haft against its forearm: the cosine of the angle between, as the hands' own grip has it; and how far
// off that a wrist bends before its elbow goes round for it: gripPole.)
const GRIP_COS = 0.31, GRIP_EASE = 0.25;
const ease = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
// Up onto the board, age seconds into the ride: a small hop to its height (BOARD_HOP), then its height.
const boardLift = (age = 1) => BOARD_RIDE_Y * ease((age ?? 1) / (BOARD_HOP * 0.6)) + (age < BOARD_HOP ? BOARD_HOP_UP * Math.sin(Math.PI * age / BOARD_HOP) : 0);
// The lie of the ground under a rider's board (s.n, its up), eased so a bump doesn't flick it: Hero.writeProps lays the
// board on it as your own lies on yours.
function boardLie(sim, s, x, z, dt) {
  const e = 0.3, h = (a, b) => sim.world.height(a, b);
  const nx = h(x - e, z) - h(x + e, z), nz = h(x, z - e) - h(x, z + e), ny = 2 * e, l = 1 / Math.hypot(nx, ny, nz);
  if (!s.n) { s.n = [nx * l, ny * l, nz * l]; return; }
  const k = Math.min(1, dt * 12);
  s.n = norm([s.n[0] + (nx * l - s.n[0]) * k, s.n[1] + (ny * l - s.n[1]) * k, s.n[2] + (nz * l - s.n[2]) * k]);
}
// Side on to the board's way (s.foot: which foot leads): a quarter turn over the hop, eased in and out (s.yaw0: how far off
// it the body was at the start), then held to it. (Chased exponentially it was most of the turn in the first tenth of a
// second, a snap round.)
const SIDE_ON = 0.45;
function sideOn(yaw, s, dt) {
  const want = wrapAngle(s.travel + Math.PI / 2 * s.foot), age = s.age ?? 1;
  if (age >= SIDE_ON) return want;
  s.yaw0 ??= wrapAngle(yaw - want);
  return wrapAngle(want + s.yaw0 * (1 - ease(age / SIDE_ON)));
}
// The least turn that takes one unit direction onto another.
function fromTo(out, a, b) {
  const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  if (d < -0.9999) { const x = Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], k = norm(cross(a, x)); out[0] = k[0]; out[1] = k[1]; out[2] = k[2]; out[3] = 0; return; }
  const cx = a[1] * b[2] - a[2] * b[1], cy = a[2] * b[0] - a[0] * b[2], cz = a[0] * b[1] - a[1] * b[0], w = 1 + d, l = 1 / Math.hypot(cx, cy, cz, w);
  out[0] = cx * l; out[1] = cy * l; out[2] = cz * l; out[3] = w * l;
}
// A direction turned by `ang` about the level axis (kx, 0, kz) (Rodrigues).
function bankAbout(v, kx, kz, ang) {
  const c = Math.cos(ang), s = Math.sin(ang), d = (kx * v[0] + kz * v[2]) * (1 - c);
  return [v[0] * c + (-kz * v[1]) * s + kx * d, v[1] * c + (kz * v[0] - kx * v[2]) * s, v[2] * c + (kx * v[1]) * s + kz * d];
}

// ---- the world of heroes: their days, their parties, their meetings ----------------------------------------------------

export class HeroWorld {
  constructor(sim, heroes) {
    this.sim = sim; this.heroes = heroes;
    this.shots = []; this.zones = []; this.timers = []; this.cords = []; this.dots = [];
    this.parties = []; this.partyId = 1;
    this.hour = 12;
    this.killed = [];              // monsters heroes have killed, for standing them again
    this.targets = [];
    this.firsts = new Set();       // big monsters someone has already had the first kill of
    this.duels = [];
    // Your party, hired of the Free Company's quartermasters: up to four, who go where you go (companion, below).
    this.company = { id: 900, leader: null, members: new Set(), kind: 'company', place: null, state: 'going', t: 0, want: 4, company: true };
    this.trail = [];
    this.head = [0, 1]; this.moveT = 0; this.stillT = 0; this.restYaw = 0;   // (the way you're going, and for how long: stepCompany)
    // Everyone starts about the town, at their own business.
    const town = PLACES.filter((p) => p.kind === 'town');
    for (const h of heroes) {
      const g = h.broker ? { x: BROKER_SPOTS[h.broker][0], z: BROKER_SPOTS[h.broker][1] } : this.spotIn(pick(town), h);
      h.x = h.lastX = g.x; h.z = h.lastZ = g.z; h.y = sim.world.height(h.x, h.z);
      h.yaw = h.faceYaw = Math.random() * 6.28;
      h.meetT = rand(4, 30);
    }
    // And a few already out on the roads, somewhere along the way to a town or a place.
    for (const h of heroes) if (!h.broker && Math.random() < 0.3) { try { this.setOut(h, rand(0.15, 0.85)); } catch { h.task = null; } }
  }

  later(t, fn) { this.timers.push({ t, fn }); }
  puff(x, y, z, elem) { this.sim.casting.burst(FX.PUFF, elem, x, y, z, 0.4, 1.3, 0.9, { alpha: 0.8 }); }
  cord(a, b, elem, k) { this.cords.push([a, b, elem, k]); }

  // How many fightable things stand near a point.
  crowd(x, z, r) { let n = 0; for (const m of this.targets) if (fightable(m) && Math.hypot(m.x - x, m.z - z) < r) n++; return n; }

  // ---- how the classes hurt things (never through the player's spells: a hero's kill is the hero's) ----

  // Everything fightable within r of a point (with its own girth): landings, novas, finishers. o as Hero.hit, plus skip.
  blast(owner, x, z, y, r, dmg, o = {}) {
    const struck = [];
    for (const m of this.targets) {
      if (!fightable(m) || m === o.skip || Math.hypot(m.x - x, m.z - z) > r + radiusOf(m) || Math.abs(m.y - y) > 2.5) continue;
      if (owner.hit(this.sim, m, dmg, o.kind || 'bash', o.poise ?? 40, 0, { ...o, fromX: x, fromZ: z })) struck.push(m);
    }
    return struck;
  }

  // Everything within halfW of a line from (x0, z0), len long along dir: thrusts.
  line(owner, x0, z0, dir, len, halfW, dmg, o = {}) {
    const ux = Math.sin(dir), uz = Math.cos(dir), struck = [];
    for (const m of this.targets) {
      if (!fightable(m)) continue;
      const dx = m.x - x0, dz = m.z - z0, along = dx * ux + dz * uz;
      if (along < -0.3 || along > len + radiusOf(m) || Math.abs(dx * uz - dz * ux) > halfW + radiusOf(m) || Math.abs(m.y - owner.y) > 2.5) continue;
      if (owner.hit(this.sim, m, dmg, o.kind || 'puncture', o.poise ?? 30, o.knock || 0, o)) struck.push(m);
    }
    return struck;
  }

  // Knocked off its stride for a moment (the dead reel; the rest only flinch, as they do from anything).
  stun(m, seconds, by) { if (m instanceof Zombie && !m.crawling) m.reel?.(this.sim, seconds, by); }

  // A cut that runs: 30% of the blow each second for three seconds. Another cut refreshes it rather than stacking.
  bleed(owner, m, dps) {
    const d = this.dots.find((q) => q.m === m);
    if (d) { d.dps = Math.max(d.dps, dps); d.t = BLEED; d.owner = owner; }
    else this.dots.push({ owner, m, dps, t: BLEED, tick: 0.5 });
  }

  stepDots(dt) {
    for (const d of this.dots) {
      d.t -= dt; d.tick -= dt;
      if (d.tick <= 0) { d.tick += 0.5; if (!d.owner.dead) d.owner.hit(this.sim, d.m, d.dps * 0.5, 'gash', 0, 0, { dot: true }); }
    }
    this.dots = this.dots.filter((d) => d.t > 0 && fightable(d.m));
  }

  step(dt) {
    const { sim } = this;
    this.targets = sim.knights.filter((k) => !k.dead && !k.dormant);
    for (const t of this.timers) t.t -= dt;
    const due = this.timers.filter((t) => t.t <= 0);
    this.timers = this.timers.filter((t) => t.t > 0);
    for (const t of due) t.fn();
    this.cords.length = 0;
    for (const h of this.heroes) h.update(dt, sim, this);
    this.stepShots(dt);
    this.stepZones(dt);
    this.stepDots(dt);
    this.stepParties(dt);
    this.stepCompany(dt);
    this.stepRespawns(dt);
    this.stepMeetings(dt);
    // Dawn and dusk, said once each by someone in town.
    const band = hourBand(this.hour);
    if (this.lastBand !== undefined && band !== this.lastBand) {
      const inTown = this.heroes.filter((h) => h.active && !h.dead && townDist(h.x, h.z) < 0);
      const h = inTown[Math.floor(Math.random() * inTown.length)];
      if (h) h.say(sim, band === 1 ? 'dawn' : band === 3 ? 'dusk_town' : band === 0 ? 'goodnight' : 'town_idle');
      if (band === 3) for (const x of this.heroes) if (x.task && x.task.kind === 'hunt' && townDist(x.x, x.z) > 30 && Math.random() < 0.5) { x.say(sim, 'night_falls_out'); this.goHome(x); }
    }
    this.lastBand = band;
  }

  // Your party's lights: a spirit-light over each one's shoulder, as the Wisp Light is over yours, so you can see them, and
  // they the ground, in the dark. By night, in the Warrens and below ground it lights them and a pool round their feet; by
  // day it's a small glow over them and lights nothing. Drawn each tick with the rest (drawFx). The lights themselves go
  // out as FX_CARRIED, which the renderer puts before the spells' own (src/gfx/spellfx.js).
  partyLights() {
    const sim = this.sim, c = sim.casting, now = sim.time, dt = clamp(now - (this.lampT ?? now), 0, 0.1);
    this.lampT = now;
    const night = this.hour < DAWN_HOUR + 0.5 || this.hour >= DUSK_HOUR - 0.5;
    // (Nearest first: a phone has room for only two of them.)
    const lit = [...this.company.members].filter((h) => !h.dead && !h.hidden && h.visible && h.near < 90).sort((a, b) => a.near - b.near);
    for (const h of this.company.members) if (!lit.includes(h)) h.wisp = null;
    for (const h of lit) {
      const s = Math.sin(h.yaw), co = Math.cos(h.yaw), side = h.slot % 2 ? 1 : -1;
      // Over the shoulder and a little ahead, clear of the head, so it lights the face and chest rather than the inside of
      // the helm (a point light casts no shadow), and its pool falls round their feet.
      const tx = h.x + s * 0.28 + co * side * 0.5, tz = h.z + co * 0.28 - s * side * 0.5, ty = h.y + h.rig.height + 0.28;
      const w = h.wisp || (h.wisp = { x: tx, y: ty, z: tz, t: (h.slot * 1.7) % 6 });
      w.t += dt;
      const k = 1 - Math.exp(-dt * 6);
      w.x += (tx - w.x) * k; w.y += (ty + Math.sin(w.t * 1.9) * 0.06 - w.y) * k; w.z += (tz - w.z) * k;
      const dark = night || h.y < -6 || inDungeon(h.x, h.z);
      c.fx(FX.ORB, ELEM.LIGHT, w.x, w.y, w.z, dark ? 0.045 : 0.032, 0, 1, 0, 0, dark ? 0.9 : 0.45, 0, 0, 0, 0.7);
      if (dark) {
        c.fx(FX.FLARE, ELEM.LIGHT, w.x, w.y, w.z, 0.13, 0, 1, 0, 0, 0.2, 0, 0, 0.5, 0.3);
        c.fx(FX.LIGHT, ELEM.LIGHT, w.x, w.y, w.z, 0, 0, 1, 0, 0, 1, 4.2, 10, 0, 0, FX_CARRIED);
      }
    }
  }

  // Drawn after the spells' own shapes each tick (Sim.step), so they share the frame's budget without being wiped.
  drawFx() {
    const c = this.sim.casting;
    this.partyLights();
    for (const [a, b, elem, k] of this.cords) {
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz) || 1;
      c.fx(FX.BEAM, elem, a[0], a[1], a[2], 0.0035, dx / L, dy / L, dz / L, L, 0.5 * k, 0.12 * k, 0.8, 0, 0, 0.0035);
    }
    for (const s of this.shots) {
      if (s.owner.near > 100) continue;
      if (s.draw) { if (!(s.wait > 0)) s.draw(c, s); continue; }
      if (s.kind === 'arrow') {
        arrow3(c, s.x, s.y, s.z, s.vx, s.vy, s.vz, s.elem, s.rain ? 1.5 : 1);
      } else if (s.kind === 'hammer') {
        // The paladin's hammer: a hammer, gold-headed, tumbling end over end the way it flies, in its own light.
        const o = s.owner, big = 1.5 + 0.08 * rank(o), home = s.out ? [s.tx, s.ty, s.tz] : [o.x, o.y + 1.2, o.z], yaw = Math.atan2(home[0] - s.x, home[2] - s.z);
        hammer3(c, s.x, s.y, s.z, yaw, s.t * 15, big, ELEM.LIGHT, 1.3, 9);
        c.fx(FX.TRAIL, ELEM.LIGHT, s.x, s.y, s.z, 0.2, -Math.sin(yaw), 0, -Math.cos(yaw), 2, 0.7);
      } else if (s.kind === 'note') {
        // The song's own glyph, trailing the five lines of a stave.
        const v = Math.hypot(s.vx, s.vy, s.vz) || 1;
        c.fx(FX.RUNE, s.elem, s.x, s.y, s.z, 0.15, 0, 1, 0, 0, 0.9, 3, 3, 0, s.t * 2);
        for (let k = 0; k < 5; k++) c.fx(FX.TRAIL, s.elem, s.x, s.y + (k - 2) * 0.05, s.z, 0.01, -s.vx / v, -s.vy / v, -s.vz / v, 0.7, 0.6, 0, 0, 0, k * 0.2);
      }
    }
    // The lancer's couched lance as he charges; the dragoon's, aimed along his leap.
    for (const h of this.heroes) {
      if (!h.visible || h.near > 80) continue;
      if (h.charge && h.charge.left > 0) {
        if (h.charge.draw) h.charge.draw(c, h);
        else if (h.charge.lancer) {
          // The lancer's: the lance's light three deep down its length and past its point, a ring where the vamplate
          // is, and a board of light going before him.
          const p = h.handPos('r'), ax = Math.sin(h.charge.dir), az = Math.cos(h.charge.dir), big = 1 + 0.06 * rank(h);
          // (The lance itself is what's seen: a thread of its light along it, a spark on its own point, the air torn behind him.)
          const pm = h.propMatrices, rr = h.mainP?.reach ?? 2, tx = pm[12] + pm[4] * rr, ty = pm[13] + pm[5] * rr, tz = pm[14] + pm[6] * rr;
          c.fx(FX.BEAM, ELEM.STORM, tx, ty, tz, 0.035 * big, ax, 0, az, 0.9, 0.55, 5, 3, 0, 0, 0.01);
          c.fx(FX.FLARE, ELEM.LIGHT, tx, ty, tz, 0.13, 0, 1, 0, 0, 0.9);
          for (let i = 0; i < 3; i++) c.fx(FX.TRAIL, ELEM.STORM, h.x - ax * 0.5 - az * (i - 1) * 0.34, h.y + 0.5 + i * 0.4, h.z - az * 0.5 + ax * (i - 1) * 0.34, 0.09, -ax, 0, -az, 2.2, 0.38);
        }
      }
      // (A leap's own look while it's in the air: the dragoon's spear lit down its length, a rogue's colours.)
      const j = h.jump;
      if (j && j.phase === 1) j.L?.draw?.(c, h, j);
      if (h.nock) { const n = h.nock; c.fx(FX.LANCE, h.stringElem, n[0], n[1], n[2], 0.012, n[3], n[4], n[5], n[6], 1); }
    }
    // The boomerang knights' own, in the air: each in its colour, a streak behind it and a ring of it turning.
    for (const h of this.heroes) {
      if (!h.flight || !h.visible || h.near > 80) continue;
      for (const f of h.flight) {
        const e = f.glow ?? ELEM.SPIRIT;
        c.fx(FX.TRAIL, e, f.x, f.y, f.z, 0.1, -(f.tx ?? 0), 0, -(f.tz ?? 1), 1.3, 0.8);
        c.fx(FX.GLYPH, e, f.x, f.y + 0.02, f.z, 0.42, 0, 1, 0, f.spin || 0, 0.7, 3, 3, 0, 0, 8);
      }
    }
    // Bleeding: a drip or two.
    for (const d of this.dots) {
      const m = d.m;
      if (Math.hypot(m.x - this.sim.player.x, m.z - this.sim.player.z) > 50) continue;
      c.fx(FX.TRAIL, ELEM.DRAIN, m.x + (Math.random() - 0.5) * 0.4, m.y + 0.8 + Math.random() * 0.5, m.z + (Math.random() - 0.5) * 0.4, 0.02, 0, 1, 0, 0.25, 0.8);
    }
    for (const z of this.zones) {
      if (z.owner.near > 100) continue;
      if (z.draw) { z.draw(c, z); continue; }
      if (z.kind === 'consecrate') {
        const k = Math.min(1, z.t * 3, (z.life - z.t) * 1.5);
        c.fx(FX.DISC, ELEM.LIGHT, z.x, z.y + 0.04, z.z, z.r, 0, 1, 0, 0, 0.75 * k, 10 * k, z.r * 2);
        c.fx(FX.RING, ELEM.LIGHT, z.x, z.y + 0.06, z.z, z.r * (0.94 + 0.04 * Math.sin(z.t * 6)), 0, 1, 0, 0, 0.5 * k);
        c.fx(FX.RUNE, ELEM.LIGHT, z.x, z.y + 0.08, z.z, z.r * 0.9, 0, 1, 0, 0, 0.42 * k, 0, 0, z.t * 0.1, 0.3, 1);   // (extra 1: the holy mark, rays and a cross)
        // (Crosses of light rising off it, and a pillar's faint standing glow.)
        let n = 0;
        for (const m of this.targets) { if (n >= 5 || !fightable(m) || Math.hypot(m.x - z.x, m.z - z.z) > z.r + 0.4) continue; const u = (z.t * 0.9 + n * 0.37) % 1; c.fx(FX.GLYPH, ELEM.LIGHT, m.x, m.y + 0.3 + u * 1.8, m.z, 0.15, 0, 0, 0, 0, 0.7 * k * (1 - u), 0, 0, 0, n, 7); c.fx(FX.RING, ELEM.LIGHT, m.x, m.y + 0.07, m.z, 0.45, 0, 1, 0, 0, 0.5 * k); n++; }
        c.fx(FX.COLUMN, ELEM.LIGHT, z.x, z.y, z.z, 2.6, 0, 1, 0, z.r * 1.3, 0.22 * k);
      } else if (z.kind === 'blessed') {
        // Hammers, gold-headed, tumbling end over end as they turn round him, each in its own light, a streak behind.
        const k = Math.min(1, z.t * 4, (z.life - z.t) * 3), big = 0.95 + 0.07 * rank(z.owner);
        this.hammers(z).forEach(([hx, hy, hz, a], i) => {
          hammer3(c, hx, hy, hz, a + Math.PI / 2, z.t * 13 + i * 1.3, big * k, ELEM.LIGHT, 1.25, i === 0 ? 7 : 0);
          c.fx(FX.TRAIL, ELEM.LIGHT, hx, hy, hz, 0.11, -Math.cos(a), 0, Math.sin(a), 1.2, 0.7 * k);
        });
        c.fx(FX.RING, ELEM.LIGHT, z.owner.x, z.owner.y + 0.06, z.owner.z, Math.min(4, 0.45 + z.t * 2.4), 0, 1, 0, 0, 0.35 * k);
      } else if (z.kind === 'smoke') {
        // The rogue's smoke where they vanished: puffs rising and spreading, then thinning out.
        // (Thick enough to lose someone in: a bank of it as high as a head, a ring of violet where it lies.)
        const k = Math.min(1, z.t * 12 + 0.3, (z.life - z.t) * 1.2), big = z.r / 3.6;
        for (let i = 0; i < 14; i++) {
          const a = z.seed + i * 0.63, rr = z.r * (((i * 0.37 + z.seed) % 1) * 0.85);
          const y = z.y + 0.3 + ((z.t * 0.3 + i * 0.13) % 1) * 1.7;
          c.fx(FX.PUFF, ELEM.VOID, z.x + Math.sin(a) * rr, z.y + (y - z.y) * (0.5 + 0.5 * big), z.z + Math.cos(a) * rr, (0.8 + Math.min(z.t, 2) * 0.3) * (0.45 + 0.55 * big), 0, 1, 0, 0, 0.7 * k, 0, 0, z.t / z.life, i * 0.1);
        }
        if (z.t < 0.4) c.fx(FX.RING, ELEM.ARCANE, z.x, z.y + 0.06, z.z, z.r, 0, 1, 0, 0, 0.5 * (1 - z.t / 0.4));
      } else if (z.kind === 'barrage') {
        // Eleven spears down round it on a spiral, staggered, near upright, held a moment in the ground.
        for (let i = 0; i < 11; i++) {
          const t0 = (i % 4) * 0.16, at = z.t - t0;
          if (at < 0 || at > 1.17) continue;
          const th = z.seed + i * 2.39996, rho = 0.92 * z.R * Math.sqrt((i + 0.5) / 11);
          const tilt = 0.14 * Math.sin(th * 3.1), len = 1.9 + ((i * 0.618) % 1) * 0.6;
          const dx = Math.sin(th) * tilt, dz = Math.cos(th) * tilt, dl = Math.hypot(dx, 1, dz);
          const k = Math.min(1, at / 0.22), mid = 4 - (4 - 0.75) * k * k;
          const ex = z.x + Math.sin(th) * rho, ez = z.z + Math.cos(th) * rho, ey = z.y + mid;
          // (Spears, with a spear's head: point down, a third of each in the ground, gone again half a second after.)
          const sink = at > 0.45 ? (at - 0.45) / 0.35 * len : 0;
          pike3(c, ex - dx / dl * len / 2, ey + len / 2 - sink, ez - dz / dl * len / 2, dx / dl, -1 / dl, dz / dl, len, ELEM.SPIRIT, 1.2, 1.5);
          if (k < 1) c.fx(FX.TRAIL, ELEM.SPIRIT, ex, ey + len / 2, ez, 0.07, 0, 1, 0, 1.6, 0.6);
        }
      } else if (z.kind === 'planted') {
        // The dragoon's own spear, standing in the ground where he drove it: its light down its length, brightest where it goes in.
        const [gx, gy, gz] = z.at, d = z.d, butt = z.owner.mainP?.butt ?? 0.8, k = 1 - z.t / z.life * 0.5;
        c.fx(FX.BEAM, z.elem, gx - d[0] * butt, gy - d[1] * butt, gz - d[2] * butt, 0.07 * k, d[0], d[1], d[2], z.len + butt, 0.9 * k, 6, 4, 0, 0, 0.03);
        c.fx(FX.FLARE, z.elem, z.x, z.y + 0.1, z.z, 0.4 * k, 0, 1, 0, 0, 1);
      } else if (z.kind === 'song') {
        const o = z.owner;
        for (let i = 0; i < 3; i++) {
          const a = z.t * 1.3 + i * 2.09, r = 0.7 + ((z.t * 0.6 + i * 0.33) % 1) * 1.6;
          c.fx(FX.RUNE, z.elem, o.x + Math.sin(a) * r, o.y + 1.6 + ((z.t * 0.5 + i * 0.3) % 1) * 1.4, o.z + Math.cos(a) * r, 0.16, 0, 1, 0, 0, 0.8, 1.5, 2, 0, i * 0.3);
        }
      }
    }
  }

  // The blessed hammers: they spiral out from the paladin and turn round him wherever he goes. Three, and one more for
  // every second rank of his (z.n).
  hammers(z) {
    const o = z.owner, out = [], r = Math.min(4, 0.45 + z.t * 2.4), n = z.n || 3;
    for (let i = 0; i < n; i++) {
      const a = z.a0 + i * 6.2832 / n + z.t * 5;
      out.push([o.x + Math.sin(a) * r, o.y + 1.1, o.z + Math.cos(a) * r, a]);
    }
    return out;
  }

  stepShots(dt) {
    const sim = this.sim;
    for (const s of this.shots) {
      s.t += dt;
      if (s.kind === 'x') { stepShotX(this, s, dt); continue; }
      if (s.kind === 'hammer') {
        // Out to where the foe stood, through what's there, and back to the paladin's hand.
        const o = s.owner, home = s.out ? [s.tx, s.ty, s.tz] : o.handPos('r');
        const dx = home[0] - s.x, dy = home[1] - s.y, dz = home[2] - s.z, L = Math.hypot(dx, dy, dz);
        // (Turned for home, it can cut what it passed on the way out again.)
        if (L < 0.6) {
          if (s.out) { s.out = false; s.hitSet.clear(); }
          else {
            // (Home: the hand closes on it.)
            s.done = true;
            if (o.fxOk()) sim.casting.burst(FX.FLARE, ELEM.LIGHT, home[0], home[1], home[2], 0.15, 0.6, 0.2, { light: 6, lightR: 3 });
            if (!o.swing && !o.jump && !o.dead) o.play('Sword_Block', 2.2, 'upper', 0.06);
          }
        }
        // (Slower coming home than it went, so it's seen to come.)
        const step = Math.min(L, s.v * (s.out ? 1 : 0.65) * dt);
        // (A wall in its way out turns it for home there: it doesn't go through.)
        if (s.out && L > 1e-3 && sim.world.rayBoxes(s.x, s.y, s.z, dx / L, dy / L, dz / L, step) >= 0) { s.out = false; s.hitSet.clear(); continue; }
        s.x += dx / (L || 1) * step; s.y += dy / (L || 1) * step; s.z += dz / (L || 1) * step;
        for (const m of this.targets) {
          if (!fightable(m) || s.hitSet.has(m) || Math.hypot(m.x - s.x, m.z - s.z) > radiusOf(m) + 0.7) continue;
          // (A hammer that weighs something: the first it strikes holds the world a beat.)
          s.hitSet.add(m); o.hit(sim, m, s.dmg, 'bash', s.out ? 95 : 50, 3, { shove: 3 });
          sim.casting.burst(FX.FLARE, ELEM.LIGHT, s.x, s.y, s.z, 0.3, 1.2, 0.25, { light: 12, lightR: 6 });
        }
        if (s.t > 4) s.done = true;
        continue;
      }
      if (s.kind === 'note') {
        // A note bends toward its foe as it flies, never falling.
        const m = s.foe;
        if (m && fightable(m)) {
          const want = Math.atan2(m.x - s.x, m.z - s.z), have = Math.atan2(s.vx, s.vz);
          const a = have + clamp(wrapAngle(want - have), -3 * dt, 3 * dt), v = Math.hypot(s.vx, s.vz);
          s.vx = Math.sin(a) * v; s.vz = Math.cos(a) * v;
          s.vy = clamp((m.y + 1.2 - s.y) * 3, -4, 4);
        }
      } else s.vy -= (s.kind === 'arrow' ? (s.rain ? 0 : 5) : 2) * dt;
      // A wall, a corner or a pine in its way stops it there. (Not the arrows that go up for the rain, nor the rain itself.)
      if (!s.up && !s.rain) {
        const v = Math.hypot(s.vx, s.vy, s.vz);
        if (v > 1e-3 && sim.world.rayBoxes(s.x, s.y, s.z, s.vx / v, s.vy / v, s.vz / v, v * dt) >= 0) {
          if (s.owner.fxOk()) sim.casting.burst(FX.PUFF, s.elem ?? ELEM.SPIRIT, s.x, s.y, s.z, 0.12, 0.3, 0.25);
          s.done = true; continue;
        }
      }
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      const ground = sim.world.height(s.x, s.z);
      if (s.up) { if (s.t > 0.8) s.done = true; continue; }
      if (s.y < ground || s.t > (s.rain ? 2 : 1.6)) {
        if (s.rain && s.y < ground + 0.3) this.rainHit(s, ground);
        s.done = true; continue;
      }
      for (const m of this.targets) {
        if (!fightable(m)) continue;
        const r = radiusOf(m) + 0.35;
        if (Math.hypot(m.x - s.x, m.z - s.z) > r || s.y < m.y || s.y > m.y + (m instanceof Gravehart ? 3.5 : 2.2) * (m.scale || 1)) continue;
        if (s.rain) this.rainHit(s, ground);
        else s.owner.hit(sim, m, s.dmg, s.kind === 'note' ? 'bash' : 'puncture', 30);
        s.done = true;
        break;
      }
    }
    this.shots = this.shots.filter((s) => !s.done);
  }

  // A falling arrow of the archer's rain, landed: a small burst where it goes in.
  rainHit(s, ground) {
    if (s.owner.dead) return;
    this.blast(s.owner, s.x, s.z, ground, 0.9, s.dmg, { kind: 'puncture', poise: 15, quiet: true });
    if (!s.owner.fxOk()) return;
    // (It stands in the ground where it came down, a moment.)
    const c = this.sim.casting, v = Math.hypot(s.vx, s.vy, s.vz) || 1, ux = s.vx / v, uy = s.vy / v, uz = s.vz / v;
    c.burst(FX.RING, s.elem, s.x, ground + 0.05, s.z, 0.1, 0.7, 0.25);
    c.burst(FX.LANCE, s.elem, s.x - ux * 0.7, ground - uy * 0.7, s.z - uz * 0.7, 0.03, 0.03, 1.2, { ax: ux, ay: uy, az: uz, len: 0.85 });
    if (Math.random() < 0.35) c.burst(FX.PUFF, ELEM.SPIRIT, s.x, ground + 0.15, s.z, 0.15, 0.5, 0.35, { alpha: 0.35 });
  }

  stepZones(dt) {
    const sim = this.sim;
    for (const z of this.zones) {
      z.t += dt;
      if (z.step) { z.step(z, dt); continue; }
      if (z.kind === 'fx') continue;
      if (z.kind === 'consecrate') {
        // Holy ground: every half second it burns what stands on it (the dead twice over), and mends whoever of his own
        // side stands there, the player too.
        if ((z.tick -= dt) > 0) continue;
        z.tick += 0.5;
        for (const m of this.targets) {
          if (!fightable(m) || Math.hypot(m.x - z.x, m.z - z.z) > z.r + radiusOf(m)) continue;
          z.owner.hit(sim, m, 4 * z.owner.power() * (m instanceof Zombie ? 2 : 1), 'burn', 5, 0, { dot: true });
        }
        for (const h of this.heroes) if (!h.dead && h.active && Math.hypot(h.x - z.x, h.z - z.z) < z.r) h.hp = Math.min(h.maxHp, h.hp + h.maxHp * 0.03);
        const p = sim.player;
        if (!p.dead && Math.hypot(p.x - z.x, p.z - z.z) < z.r) p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.03);
      } else if (z.kind === 'blessed') {
        for (const [hx, , hz] of this.hammers(z)) {
          for (const m of this.targets) {
            if (!fightable(m) || Math.hypot(m.x - hx, m.z - hz) > radiusOf(m) + 0.6) continue;
            if (sim.time - (z.hitT.get(m) ?? -9) < 0.33) continue;
            z.hitT.set(m, sim.time); z.owner.hit(sim, m, 4 * z.owner.power(), 'bash', 20);
          }
        }
      } else if (z.kind === 'rain') {
        // The downpour: so many arrows over so long, anywhere in the ring, on the slant they were sent up at.
        const due = z.t < 0 ? 0 : Math.min(z.n, Math.floor(z.t / z.life * z.n) + 1);
        const sx = Math.sin(z.from ?? 0.5) * 7, sz = Math.cos(z.from ?? 0.5) * 7;
        for (; z.dropped < due; z.dropped++) {
          // (Half of them on something that's standing there, the rest anywhere in the ring.)
          const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * z.r, up = 7 + Math.random() * 2, T = up / 19;
          let tx = z.x + Math.sin(a) * r, tz = z.z + Math.cos(a) * r;
          if (z.dropped % 2) { const on = this.targets.filter((m) => fightable(m) && Math.hypot(m.x - z.x, m.z - z.z) < z.r); if (on.length) { const m = on[Math.floor(Math.random() * on.length)]; tx = m.x + (Math.random() - 0.5) * 0.5; tz = m.z + (Math.random() - 0.5) * 0.5; } }
          this.shots.push({ kind: 'arrow', owner: z.owner, x: tx - sx * T, y: z.y + up, z: tz - sz * T, vx: sx, vy: -19, vz: sz, t: 0, dmg: 4 * z.owner.power(), elem: z.elem, rain: true });
        }
      } else if (z.kind === 'planted') {
        // The lance shatters out of the ground.
        if (z.t + dt >= z.life && !z.shattered && z.owner.fxOk()) {
          z.shattered = true;
          for (let i = 0; i < 12; i++) {
            const a = Math.random() * 6.283, up = 0.4 + Math.random() * 0.8, L = Math.hypot(1, up);
            sim.casting.burst(FX.BLADE, z.elem, z.x, z.y + 0.3, z.z, 0.04, 0.02, 0.4, { ax: Math.sin(a) / L, ay: up / L, az: Math.cos(a) / L, len: 0.25 + Math.random() * 0.2 });
          }
          sim.casting.burst(FX.FLARE, z.elem, z.x, z.y + 0.3, z.z, 0.2, 0.9, 0.2);
        }
      } else if (z.kind === 'song') {
        z.x = z.owner.x; z.z = z.owner.z;
        if (z.heal) for (const h of z.members) if (!h.dead) h.hp = Math.min(h.maxHp, h.hp + dt * 6 * (1 + Math.min(z.owner?.mods?.grace || 0, HERO_GRACE_CAP)));
      }
    }
    this.zones = this.zones.filter((z) => { const keep = z.t < z.life && !z.owner.dead && !z.done; if (!keep) z.end?.(z); return keep; });
  }

  // ---- killing, dying, coming back -----------------------------------------------------------------------------------

  onKill(h, m) {
    // (What your party kills is yours: its loot and its worth, as if your hand had done it. src/sim/sim.worker.js.)
    if (h.hired) { if (h.foe === m) h.foe = null; return; }
    m.heroKill = true;
    if (h.foe === m) h.foe = null;
    // Another hero was fighting it: low on life, that's a rescue (a debt, and likely a friend); hale, a kill taken from them.
    const sim = this.sim;
    const y = m.otherFoe && m.otherFoe !== h && !m.otherFoe.dead && sim.time - (m.otherFoeT ?? -1e9) < 4 ? m.otherFoe
      : this.heroes.find((x) => x !== h && x.foe === m && !x.dead);
    m.otherFoe = null;
    if (y && !(h.party && h.party === y.party && y.hp > y.maxHp * 0.35)) {
      const mi = MOB_KEYS.indexOf(mobKind(m));
      if (y.hp < y.maxHp * 0.35) y.say(sim, 'bond_change', h.slot, -1, mi, CAUSES.indexOf('rescued'));
      else if (!h.party || h.party !== y.party) y.say(sim, 'bond_change', h.slot, -1, mi, CAUSES.indexOf('kill_lost'));
    }
    this.killed.push({ m, at: this.sim.time, after: rand(...RESPAWN) });
    this.reward(h, mobKind(m));
  }

  // A kill's worth: the tally, the bag, the experience and the words. (A kill out of the player's sight comes here alone.)
  reward(h, kind) {
    const sim = this.sim, mob = MOBS[kind];
    h.kills++; h.bag += kind === 'zombie' ? (Math.random() < 0.4 ? 1 : 0) : 1 + (mob?.danger || 1);
    h.xp += 8 * (mob?.danger || 1);
    const mi = MOB_KEYS.indexOf(kind);
    if (mob && mob.danger >= 3 && !this.firsts.has(kind)) { this.firsts.add(kind); h.say(sim, 'boss_first_kill', -1, -1, mi); }
    else if (Math.random() < (mob?.danger >= 2 ? 0.7 : 0.18)) h.say(sim, 'hunt_kill', -1, -1, mi);
    // Loot now and then, a rare thing once in a long while.
    if (Math.random() < 0.06 * (mob?.danger || 1)) { h.say(sim, 'rare_drop', -1, -1, mi); h.bag += 2; }
    else if (Math.random() < 0.12) h.say(sim, 'hunt_loot', -1, -1, mi);
    // The player's watching a kill they'd have had: the words side notices (player_steals_kill is theirs).
    const need = h.person.level * 40;
    if (h.xp >= need) {
      h.xp -= need; h.person.level++;
      h.say(sim, 'level_up', -1, -1, -1, h.person.level);
      sim.event(EV.HERO_LEVEL, h.slot, h.person.level);
      const near = this.heroes.filter((o) => o !== h && o.active && !o.dead && Math.hypot(o.x - h.x, o.z - h.z) < 30);
      for (const o of near.slice(0, 2)) this.later(rand(1.2, 3), () => o.say(sim, 'level_up_congrats', h.slot, -1, -1, h.person.level));
    }
  }

  onDeath(h) {
    const sim = this.sim;
    if (h.hired) {
      h.foe = null; h.reviveT = 0;
      if (h.role === 'tank' && sim.warrens?.fight) sim.warrens.warn(14, 20);
      for (const o of [...this.company.members].filter((x) => !x.dead).slice(0, 1)) this.later(rand(0.6, 2), () => o.say(sim, 'ally_down', h.slot));
      return;
    }
    if (h.party) {
      const alive = [...h.party.members].filter((o) => !o.dead);
      for (const o of alive.slice(0, 2)) this.later(rand(0.6, 2), () => o.say(sim, 'ally_down', h.slot));
      if (!alive.length) { const any = [...h.party.members][0]; this.later(2, () => any.say(sim, 'wipe')); this.disband(h.party, true); }
    }
    h.foe = null;
  }

  respawn(h) {
    const sim = this.sim, well = placeOf('well');
    const a = Math.random() * 6.28;
    h.reset({ ...h.opts, spawn: [well.spot[0] + Math.sin(a) * 3, well.spot[1] + Math.cos(a) * 3] });
    h.y = sim.world.height(h.x, h.z);
    const keep = { level: h.person.level };
    h.heroReset();
    Object.assign(h.person, keep);
    h.stopAction(0.01);
    h.say(sim, 'hero_return');
    if (Math.random() < 0.5) this.later(4, () => h.say(sim, 'corpse_run'));
  }

  stepRespawns() {
    const sim = this.sim, p = sim.player;
    this.killed = this.killed.filter((k) => {
      const m = k.m;
      // (A killing blow leaves hp at 0 a tick or two before the body's own update calls it dead: still the hero's.)
      if (!m.dead && m.hp > 0) { m.heroKill = false; return false; }
      if (!m.dead) return sim.time - k.at < 60;
      // (A Tripo monster's lair stands its dead again itself: src/sim/tripo.js TripoWorld.)
      if (m.lair) return false;
      if (sim.time - k.at < k.after) return true;
      const sp = m.opts?.spawn;
      if (!sp || Math.hypot(p.x - sp[0], p.z - sp[1]) < 70) return true;
      m.reset(m.opts);
      if (m instanceof Zombie || m instanceof Crab || m instanceof Gravehart || m instanceof FieldCreature) m.y = sim.world.height(m.x, m.z);
      m.heroKill = false; m.heroFoe = null;
      return false;
    });
  }

  // ---- the day ---------------------------------------------------------------------------------------------------------

  think(h, dt) {
    const sim = this.sim, p = sim.player;
    if (h.vanishT > 0) return;
    if (h.broker) return this.atPost(h);
    if (h.hired) return this.companion(h, dt);
    // A fight comes first: something at them, something at their party, or the player in trouble close by.
    if (!h.foe && !h.surf && !h.task?.peace) {
      let best = null, bd = h.cls.ranged ? 20 : 14;
      for (const m of this.targets) {
        if (!fightable(m) || !outdoors(m)) continue;
        const d = Math.hypot(m.x - h.x, m.z - h.z);
        const onUs = m.heroFoe && (m.heroFoe === h || (h.party && m.heroFoe.party === h.party)) && sim.time - m.heroFoeT < 6;
        const onPlayer = !p.dead && m.aggro && Math.hypot(m.x - p.x, m.z - p.z) < 10 && Math.hypot(p.x - h.x, p.z - h.z) < 26;
        const hunted = h.task?.kind === 'hunt' && h.task.there && h.task.place.mobs?.includes(mobKind(m)) && d < 34;
        const knight = m instanceof Knight;
        if (knight && !(onUs || (h.task?.kind === 'delve' && h.task.door))) continue;
        if (!(onUs || onPlayer || hunted || (d < 7 && m.aggro))) continue;
        // Nobody walks alone into what takes four.
        const mob = MOBS[mobKind(m)];
        // (Called to the land's fight, src/sim/wilds.js answer: whatever's there, however big. A world boss most of all.)
        if (hunted && !onUs && !h.task.wild && mob && mob.danger > (h.party ? h.party.members.size + 1 : 1) + h.person.level / 12) continue;
        const score = d - (onUs ? 8 : 0) - (onPlayer ? 4 : 0);
        if (score < bd) { bd = score; best = m; }
        if (onPlayer && sim.time - h.helpT > 40) { h.helpT = sim.time; h.say(sim, 'player_help'); }
      }
      if (best) {
        h.foe = best; h.sitting = false; h.hold = 0;
        if (best.heroFoe !== h) { best.heroFoe = h; best.heroFoeT = sim.time; }
        if (Math.random() < 0.3) h.say(sim, best.champion ? 'hunt_champion' : 'hunt_pull', -1, -1, MOB_KEYS.indexOf(mobKind(best)));
        if (h.gesture) { h.gesture = null; h.stopAction(0.1); }
      }
    }
    // Paladins and bards look after people, in a fight or out of it.
    this.care(h);
    // Called to a world boss (answer): where its fight wants them first, into the mark to share it or the light, as the
    // party does (src/sim/worldboss.js order).
    if (h.task?.wild && !h.swing && !h.jump) {
      const told = sim.wilds?.boss?.order?.(h);
      if (told?.to && Math.hypot(told.to[0] - h.x, told.to[1] - h.z) > 0.7) { h.goal = { x: told.to[0], z: told.to[1], speed: 8, stop: 0.3 }; h.dodgeT = 0.25; return; }
    }
    if (h.foe && !h.swing && !h.jump && (h.rethinkT = (h.rethinkT || 0) - dt) <= 0) { h.rethinkT = 0.8 + (h.slot % 4) * 0.1; this.rethink(h); }
    if (h.foe) {
      // Too hurt and on their own: back to the town's ground, where nothing follows.
      if (h.hp < h.maxHp * 0.25 && !h.party && townDist(h.x, h.z) > 0) { h.foe = null; this.goHome(h, true); }
      if (h.talkUntil) h.talkUntil = 0;
      return;
    }
    // Stopped by the player for a word (E): stands where they are, square on to the player, until the talk ends,
    // the player walks off, or something needs killing.
    if (h.talkUntil) {
      if (sim.time > h.talkUntil || p.dead || h.near > 9) { h.talkUntil = 0; h.hold = 0.8; }
      else {
        h.goal = null; h.hold = Math.max(h.hold, 0.3);
        if (!h.sitting) h.holdFace = Math.atan2(p.x - h.x, p.z - h.z);
        return;
      }
    }
    if (h.hold > 0 || h.swing) return;
    if (h.walkWith && this.walking(h)) return;
    const t = h.task;
    if (!t) return this.choose(h);
    switch (t.kind) {
      case 'town': case 'errands': case 'social': case 'rest': case 'perform': return this.inTown(h, t, dt);
      case 'hunt': return this.hunt(h, t, dt);
      case 'delve': return this.delve(h, t, dt);
      case 'summit': return this.climb(h, t, dt);
      case 'return': return this.returning(h, t, dt);
      case 'journey': return this.journey(h, t, dt);
      case 'duel': return this.duel(h, t, dt);
      default: h.task = null;
    }
  }

  // A fight looked at again, a little under once a second: is this still the one to be on?
  //   Plate goes to whoever's in trouble: a lancer or a paladin turns onto whatever is on one of his own who's below half
  //   their life (you too, if you're near), and a lancer calls it onto himself.
  //   Anyone finishes what's nearly down beside them rather than leave it up.
  rethink(h) {
    const sim = this.sim, p = sim.player, m = h.foe, cls = h.person.cls;
    const near = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    if (cls === 'lancer' || cls === 'paladin') {
      const mine = h.party ? [...h.party.members] : [];
      if (!p.dead && near(p, h) < 18) mine.push(p);
      let worst = null, low = 0.5;
      for (const o of mine) if (o !== h && !o.dead && o.hp / o.maxHp < low) { low = o.hp / o.maxHp; worst = o; }
      if (worst) {
        const on = this.targets.find((k) => fightable(k) && k !== m && near(k, h) < 13 && (worst === p ? k.aggro && foeOf(k, sim) === p && near(k, p) < 6 : k.heroFoe === worst && sim.time - (k.heroFoeT ?? -9) < 4));
        if (on) {
          h.foe = on;
          if (cls === 'lancer') { on.tauntBy = h; on.tauntT = sim.time + 5; on.heroFoe = h; on.heroFoeT = sim.time; if (h.fxOk()) sim.casting.burst(FX.RING, ELEM.STORM, h.x, h.y + 0.1, h.z, 0.5, 5, 0.4); }
          return;
        }
      }
    }
    const mf = m.hp / (m.maxHp || m.hp || 1);
    if (mf > 0.5) {
      const weak = this.targets.find((k) => fightable(k) && k !== m && near(k, h) < (h.cls.ranged ? 12 : 3.5) && k.hp / (k.maxHp || k.hp || 1) < 0.2 && (!k.heroFoe || k.heroFoe === h || k.heroFoe.party === h.party));
      if (weak) h.foe = weak;
    }
  }

  care(h) {
    const sim = this.sim, p = sim.player;
    if (h.hired || h.broker) return;
    for (const s of h.skills) {
      if (s.t > 0 || h.swing || h.surf || h.jump) continue;
      if (s.key === 'holy_light') {
        // The lowest of anyone near: a party member, any hero, or the player.
        let who = null, low = 0.55;
        for (const o of this.heroes) if (!o.dead && o.active && Math.hypot(o.x - h.x, o.z - h.z) < 14 && o.hp / o.maxHp < low) { low = o.hp / o.maxHp; who = o; }
        if (!p.dead && Math.hypot(p.x - h.x, p.z - h.z) < 14 && p.hp / p.maxHp < low) who = p;
        if (!who) continue;
        s.t = s.cd;
        h.startSwing('Spell_Simple_Shoot', 1.1, [0.45], () => {
          if (who.dead) return;
          const amt = who === p ? p.maxHp * 0.3 : who.maxHp * 0.35;
          who.hp = Math.min(who.maxHp, who.hp + amt);
          sim.casting.burst(FX.COLUMN, ELEM.LIGHT, who.x, who.y, who.z, 0.6, 1.1, 0.9, { light: 14, lightR: 6, len: 3 });
          sim.casting.burst(FX.RING, ELEM.LIGHT, who.x, who.y + 0.05, who.z, 0.3, 1.3, 0.7);
          if (who === p) h.say(sim, 'player_heal');
          else if (who !== h) h.say(sim, 'hunt_heal', who.slot);
        }, { still: true, mask: 'upper', maul: h.style === 'two_hand' ? 'present' : null });
        return;
      }
      if (s.song && (h.foe || (s.travel && h.task && h.task.going)) && (!s.heal || h.foe)) {
        const members = h.party ? [...h.party.members] : [h];
        if (s.heal && !members.some((o) => o.hp < o.maxHp * 0.7)) continue;
        s.t = s.cd;
        // (With a lute it's played, not only sung: the great wheeling strum for the war song, picking for the mending.)
        const tune = s.key === 'war_song' ? [2, ELEM.FIRE] : s.key === 'marching_song' ? [0, ELEM.STORM] : [1, ELEM.HEAL];
        if (h.luteP) h.playLute(s.travel ? 5 : 3.2, tune[0], { elem: tune[1] });
        h.startSwing(pick(GESTURES.sing), 1, [0.1], () => {
          const elem = s.key === 'war_song' ? ELEM.FIRE : s.key === 'marching_song' ? ELEM.STORM : ELEM.HEAL;
          this.zones.push({ kind: 'song', owner: h, members, x: h.x, z: h.z, t: 0, life: 6, elem, heal: s.heal });
          // (Added to what each already has: a war song on a shield wall is both.)
          if (s.key !== 'mending_song') for (const o of members) { o.buff = { ...(o.buff || {}), ...(s.key === 'war_song' ? { dmg: 1.25 } : { speed: 1.25 }) }; o.buffT = Math.max(o.buffT, 20); }
          if (Math.random() < 0.5) h.say(sim, 'class_skill', -1, -1, -1, MOVE_KEYS.indexOf(s.key));
        }, { mask: 'upper', end: s.travel ? 0.7 : 0.2 });
        return;
      }
    }
  }

  // What next: weighed by the hour and the hero's own leanings; hunts and climbs mostly as parties.
  choose(h) {
    const sim = this.sim, band = hourBand(this.hour), L = h.lean;
    const w = {};
    for (const [k, v] of Object.entries(ACTIVITIES)) w[k] = v[band];
    w.hunt *= L.fight * (band === 0 ? L.night : 1); w.delve *= L.fight * L.roam; w.summit *= L.roam; w.social *= L.talk; w.errands *= h.bag > 3 ? 4 : 1;
    w.perform = h.person.cls === 'bard' ? w.perform * 3 : 0;
    w.journey *= L.roam * (h.bag > 8 ? 0.3 : 1);
    if (h.bag > 8) { w.hunt = 0; w.delve = 0; w.summit *= 0.3; }
    // The duel: two in town, one of them wanting it.
    w.duel = band === 2 || band === 3 ? 0.15 * L.show : 0;
    let sum = 0;
    for (const v of Object.values(w)) sum += v;
    let r = Math.random() * sum, kind = 'social';
    for (const [k, v] of Object.entries(w)) { r -= v; if (r <= 0) { kind = k; break; } }
    if (kind === 'hunt' || kind === 'delve' || kind === 'summit') return this.plan(h, kind);
    if (kind === 'journey') return this.setOut(h);
    if (kind === 'duel') {
      const other = this.idleNear(h, 40, (o) => o.person.level >= h.person.level - 6);
      if (other) return this.startDuel(h, other);
      kind = 'social';
    }
    const spots = PLACES.filter((p) => p.kind === 'town' && (kind !== 'errands' || p.sell || p.id === 'square') && (kind !== 'rest' || p.rest || p.id === 'well') && (kind !== 'perform' || p.id === 'square' || p.id === 'well'));
    const place = pick(spots);
    h.task = { kind, place, t: 0, stay: kind === 'rest' ? rand(60, 160) : kind === 'perform' ? rand(40, 80) : rand(20, 70), sold: false };
    h.goal = this.spotIn(place, h);
  }

  spotIn(place, h) {
    const a = Math.random() * 6.28, r = Math.random() * place.r;
    return { x: place.spot[0] + Math.sin(a) * r, z: place.spot[1] + Math.cos(a) * r, speed: 1.5 + Math.random() * 0.4, stop: 0.6 };
  }

  idleNear(h, r, ok = () => true) {
    return this.heroes.find((o) => o !== h && o.active && !o.dead && !o.foe && !o.party && (!o.task || ['town', 'social', 'errands'].includes(o.task.kind)) && o.hold <= 0 && Math.hypot(o.x - h.x, o.z - h.z) < r && ok(o));
  }

  inTown(h, t, dt) {
    const sim = this.sim;
    t.t += dt;
    const at = !h.goal || Math.hypot(h.goal.x - h.x, h.goal.z - h.z) < 1;
    if (at) {
      // Arrived: errands done, a rest taken, a song started, or a while of standing about.
      if (t.kind === 'errands' && !t.sold && t.place.sell && h.bag > 0) {
        t.sold = true;
        const gold = h.bag * (5 + Math.floor(Math.random() * 12));
        h.person.gold += gold; h.bag = 0;
        h.say(sim, Math.random() < 0.5 ? 'town_sell' : 'town_repair', -1, PLACE_IDS.indexOf(t.place.id), -1, gold);
        h.gesture_('talk', 4);
      } else if (t.kind === 'rest' && !h.sitting && t.t > 2) {
        h.sitting = true; h.play('Sitting_Idle_Loop', 1, 'full', 0.4);
        if (Math.random() < 0.4) h.say(sim, this.hour >= 21 || this.hour < 5 ? 'well_night' : 'inn_rest', -1, PLACE_IDS.indexOf(t.place.id));
        if (Math.random() < 0.3) { h.away = true; h.say(sim, 'away'); }
      } else if (t.kind === 'perform' && !t.began && t.t > 1) {
        t.began = true; h.say(sim, 'bard_perform', -1, PLACE_IDS.indexOf(t.place.id));
        this.zones.push({ kind: 'song', owner: h, members: [], x: h.x, z: h.z, t: 0, life: t.stay, elem: ELEM.SPIRIT });
        // A crowd gathers, some dance, someone tips.
        for (const o of this.heroes) {
          if (o === h || !o.active || o.dead || o.foe || o.party || Math.hypot(o.x - h.x, o.z - h.z) > 30 || Math.random() < 0.45) continue;
          if (o.task && !['town', 'social', 'errands'].includes(o.task.kind)) continue;
          const a = Math.random() * 6.28;
          o.task = { kind: 'social', place: t.place, t: 0, stay: t.stay * 0.8, audience: h };
          o.goal = { x: h.x + Math.sin(a) * 3.2, z: h.z + Math.cos(a) * 3.2, speed: 1.6, face: Math.atan2(-Math.sin(a), -Math.cos(a)), stop: 0.6 };
          this.later(rand(4, 10), () => { if (o.task?.audience === h) { o.gesture_(Math.random() < 0.55 ? 'dance' : 'clap', rand(5, 12)); if (Math.random() < 0.35) o.say(sim, Math.random() < 0.5 ? 'dance' : 'bard_tip', h.slot); } });
        }
      } else if (t.kind === 'perform' && t.began && h.gestureT <= 0) {
        // (A song at the well: sung, and played on the lute, a different way of playing each verse.)
        h.gesture_('sing', 8);
        if (h.luteP) h.playLute(8.5, (t.verse = (t.verse ?? h.slot) + 1) % 3, { elem: [ELEM.ARCANE, ELEM.HEAL, ELEM.LIGHT, ELEM.FROST][h.slot % 4], rainbow: t.verse % 3 === 2 });
      }
      else if (h.gestureT <= -rand(3, 10) && !h.sitting && Math.random() < dt * 0.15 * h.lean.show) h.gesture_(pick(['look', 'fold', 'warm', 'talk', 'proud']), rand(3, 6));
      // Wander within the place now and then.
      if (!h.sitting && t.kind !== 'perform' && h.gestureT <= 0 && Math.random() < dt * 0.04) h.goal = this.spotIn(t.place, h);
      if (h.goal && Math.hypot(h.goal.x - h.x, h.goal.z - h.z) < 1) h.goal = null;
    }
    // Trade calls and show-offs carry across the town.
    if (Math.random() < dt * 0.004 * h.lean.show) h.say(sim, h.bag > 2 ? 'trade_call' : 'show_off');
    if (t.t > t.stay) {
      if (h.sitting) { h.sitting = false; h.stopAction(0.4); }
      if (h.away) { h.away = false; h.say(sim, 'back'); }
      h.task = null; h.goal = null;
    }
  }

  // ---- parties ----

  plan(h, kind) {
    const sim = this.sim;
    // Where: a hunting ground that suits their level, the cathedral, or the top of the hill.
    let place;
    if (kind === 'hunt') {
      const grounds = PLACES.filter((p) => p.kind === 'hunt' && p.mobs.some((m) => (MOBS[m]?.danger || 1) <= 1 + h.person.level / 6));
      place = pick(grounds.length ? grounds : PLACES.filter((p) => p.kind === 'hunt'));
    } else place = placeOf(kind === 'delve' ? 'cathedral' : 'summit');
    const solo = Math.random() < (kind === 'summit' ? 0.35 : 0.3) * (h.person.persona === 'quiet' ? 2 : 1);
    if (solo) {
      h.task = { kind, place, t: 0, going: true };
      h.say(sim, 'hunt_depart', -1, PLACE_IDS.indexOf(place.id));
      return;
    }
    const party = { id: this.partyId++, leader: h, members: new Set([h]), kind, place, state: 'forming', t: 0, want: 2 + Math.floor(Math.random() * 3) };
    this.parties.push(party);
    h.party = party;
    h.task = { kind: 'town', place: placeOf('well'), t: 0, stay: 1e9, forming: true };
    h.goal = this.spotIn(placeOf('well'), h);
    h.say(sim, 'party_call', -1, PLACE_IDS.indexOf(place.id), place.mobs ? MOB_KEYS.indexOf(place.mobs[0]) : -1);
  }

  stepParties(dt) {
    const sim = this.sim;
    for (const party of this.parties) {
      party.t += dt;
      const L = party.leader;
      if (party.state === 'forming') {
        // Anyone idle in town might come; some say no.
        if (party.members.size < party.want && Math.random() < dt * 0.5) {
          const o = this.idleNear(L, 70);
          if (o) {
            const fits = Math.random() < 0.55 * o.lean.fight + 0.15;
            if (fits) { party.members.add(o); o.party = party; o.task = { kind: 'town', place: placeOf('well'), t: 0, stay: 1e9 }; o.goal = this.spotIn(placeOf('well'), o); this.later(rand(0.5, 2), () => o.say(sim, 'party_join', L.slot)); if (o.guild && o.guild === L.guild) o.say(sim, 'greet_guild', L.slot); }
            else if (Math.random() < 0.3) o.say(sim, 'party_decline', L.slot);
          }
        }
        const gathered = [...party.members].every((m) => Math.hypot(m.x - L.x, m.z - L.z) < 8);
        if ((party.members.size >= party.want && gathered) || party.t > 45) {
          if (party.members.size < 2 && party.t > 45 && Math.random() < 0.5) { L.say(sim, 'party_disband'); this.disband(party); continue; }
          party.state = 'going'; party.t = 0;
          for (const m of party.members) m.task = { kind: party.kind, place: party.place, t: 0, going: true };
          L.say(sim, 'hunt_depart', -1, PLACE_IDS.indexOf(party.place.id));
        }
      }
    }
    this.parties = this.parties.filter((p) => !p.gone);
  }

  disband(party, wiped = false) {
    for (const m of party.members) { m.party = null; if (!wiped && !m.dead) { m.task = null; m.goal = null; } }
    party.gone = true;
  }

  // Followers keep near the leader; the leader leads.
  follow(h, t) {
    const L = h.party?.leader;
    if (!L || L === h || L.dead || !L.active) return false;
    const i = [...h.party.members].indexOf(h);
    const a = L.yaw + Math.PI + (i % 2 ? 0.7 : -0.7), r = 2 + Math.floor(i / 2) * 1.8;
    const x = L.x + Math.sin(a) * r, z = L.z + Math.cos(a) * r;
    const far = Math.hypot(x - h.x, z - h.z);
    h.goal = { x, z, speed: far > 6 ? 4.6 : Math.max(1.3, L.speed * 1.05), stop: 0.8 };
    return true;
  }

  // A way there: the road up the hill; or out of the town by its streets and down the roads and paths (src/core/roads.js),
  // leaving them only where going straight is shorter by half.
  route(h, place) {
    if (place.kind === 'summit') return LONG_ROAD.line.filter((_, i) => i % 3 === 0).map(([x, z]) => [x, z]).concat([place.spot]);
    if (townDist(place.spot[0], place.spot[1]) <= 0) return [place.spot];
    const g = townDist(h.x, h.z) < 30 ? this.gate(place.spot[0], place.spot[1]) : null;
    const [fx, fz] = g || [h.x, h.z], end = this.arrival(place);
    return [...(g ? [g] : []), ...this.byRoad(fx, fz, end[0], end[1]), ...(end === place.spot ? [] : [place.spot])];
  }

  // The town's edge on the way to (x, z): a point well inside it, so they leave by the streets, not through the houses; and
  // on open ground (52 m out toward the north-east is inside a house, and the parties bound that way stood against its wall
  // for as long as anyone watched): the nearest clear one round the ring, or a little in or out.
  gate(x, z) {
    const a = Math.atan2(x, z);
    for (const [da, r] of [[0, 52], [0.12, 52], [-0.12, 52], [0.24, 52], [-0.24, 52], [0, 46], [0, 58], [0.4, 52], [-0.4, 52], [0.6, 52], [-0.6, 52]]) {
      const gx = Math.sin(a + da) * r, gz = Math.cos(a + da) * r;
      if (this.openAt(gx, gz)) return [gx, gz];
    }
    return null;
  }

  // Where a walk to a place ends: a journey's on the road into it (its middle's often a house), a hunt's at its middle.
  arrival(place) {
    if (place.kind !== 'journey') return place.spot;
    if (!place.arrive) { const q = nearestRoad(place.spot[0], place.spot[1], place.r + 90); place.arrive = q.i >= 0 ? [q.x, q.z] : place.spot; }
    return place.arrive;
  }

  // Along the roads from a to b, a point every 10 m or so, ending at b.
  byRoad(ax, az, bx, bz) {
    const out = [];
    let lx = ax, lz = az;
    for (const [x, z] of overLand(ax, az, bx, bz)) if (Math.hypot(x - lx, z - lz) >= 10) { out.push([x, z]); lx = x; lz = z; }
    if (!out.length || Math.hypot(out.at(-1)[0] - bx, out.at(-1)[1] - bz) > 0.5) out.push([bx, bz]);
    return out;
  }

  // Somewhere a body can stand out of doors: not in a wall, a trunk or a house.
  openAt(x, z) {
    const w = this.sim.world;
    return !w.inside(x, z, 1.2) && homeFloor(x, z, w.height(x, z) + 0.5) === null;
  }

  travel(h, t, dt, speed) {
    if (this.follow(h, t)) return Math.hypot(h.party.leader.x - t.place.spot[0], h.party.leader.z - t.place.spot[1]) < t.place.r + 6;
    t.path ||= this.route(h, t.place);
    t.leg ??= 0;
    const [x, z] = t.path[Math.min(t.leg, t.path.length - 1)];
    h.goal = { x, z, speed, stop: 2 };
    if (Math.hypot(x - h.x, z - h.z) < 4 && t.leg < t.path.length - 1) t.leg++;
    if (Math.random() < dt * 0.01 * h.lean.talk) h.say(this.sim, 'travel_chatter', -1, PLACE_IDS.indexOf(t.place.id));
    const last = t.path.at(-1);
    return Math.hypot(t.place.spot[0] - h.x, t.place.spot[1] - h.z) < t.place.r + 4 || (t.leg >= t.path.length - 1 && Math.hypot(last[0] - h.x, last[1] - h.z) < 5);
  }

  // ---- down the roads ----

  // A walk to one of the land's towns or places (the nearer the likelier), a while there, and home again by the roads:
  // alone, or with whoever's idle beside them. along: begun already, so far down the way (0 to 1): how some start the day.
  setOut(h, along = 0) {
    const far = PLACES.filter((p) => p.kind === 'journey');
    let sum = 0;
    const w = far.map((p) => { const v = 1 / Math.max(800, Math.hypot(p.spot[0], p.spot[1])); sum += v; return v; });
    let r = Math.random() * sum, place = far[0];
    for (let i = 0; i < far.length; i++) { r -= w[i]; if (r <= 0) { place = far[i]; break; } }
    const pace = rand(1.6, 2.3);
    h.task = { kind: 'journey', place, t: 0, pace };
    h.goal = null;
    if (along > 0) {
      const t = h.task;
      t.path = this.route(h, place);
      t.leg = Math.max(0, Math.min(t.path.length - 2, Math.floor(t.path.length * along)));
      if (t.leg > 0) { const [x, z] = t.path[t.leg]; h.x = h.lastX = x; h.z = h.lastZ = z; h.y = this.sim.world.height(x, z); }
      return;
    }
    const o = Math.random() < 0.45 ? this.idleNear(h, 25) : null;
    if (o) { o.task = { kind: 'journey', place, t: 0, pace }; o.goal = null; if (Math.random() < 0.6) this.later(rand(1, 3), () => o.say(this.sim, 'travel_chatter', h.slot, PLACE_IDS.indexOf(place.id))); }
  }

  journey(h, t, dt) {
    t.t += dt;
    if (!t.there) {
      if (this.travel(h, t, dt, t.pace)) { t.there = true; t.t = 0; t.stay = rand(30, 100); t.at = t.path?.at(-1) || t.place.spot; }
      return;
    }
    if (t.t > t.stay) return this.goHome(h);
    // There a while: a look about, a stand on the road, a few steps this way and that.
    if (!h.goal || Math.hypot(h.goal.x - h.x, h.goal.z - h.z) < 1) {
      if (Math.random() < 0.4) { h.hold = rand(4, 12); h.goal = null; return; }
      const a = Math.random() * 6.28, r = 3 + Math.random() * 7, gx = t.at[0] + Math.sin(a) * r, gz = t.at[1] + Math.cos(a) * r;
      h.goal = this.openAt(gx, gz) ? { x: gx, z: gz, speed: 1.3, stop: 0.6 } : null;
      if (!h.goal) h.hold = 2;
    }
  }

  hunt(h, t, dt) {
    const sim = this.sim;
    t.t += dt;
    if (!t.there) {
      if (this.travel(h, t, dt, 3.4)) { t.there = true; t.t = 0; if (!h.party || h.party.leader === h) h.say(sim, 'hunt_arrive', -1, PLACE_IDS.indexOf(t.place.id), MOB_KEYS.indexOf(t.place.mobs[0])); }
      return;
    }
    // Looking for the ground's monsters: the leader picks the way, the rest follow it.
    if (!this.follow(h, t) && (!h.goal || Math.hypot(h.goal.x - h.x, h.goal.z - h.z) < 2)) {
      const live = this.targets.filter((m) => fightable(m) && t.place.mobs.includes(mobKind(m)) && Math.hypot(m.x - t.place.spot[0], m.z - t.place.spot[1]) < t.place.r + 40);
      const m = live.sort((a, b) => Math.hypot(a.x - h.x, a.z - h.z) - Math.hypot(b.x - h.x, b.z - h.z))[0];
      t.live = live.length;
      if (m) { h.goal = { x: m.x, z: m.z, speed: 1.8, stop: 6 }; if (!t.sighted?.has(m) && Math.random() < 0.5) { (t.sighted ||= new Set()).add(m); h.say(sim, MOBS[mobKind(m)]?.sight || 'mob_sighted', -1, PLACE_IDS.indexOf(t.place.id), MOB_KEYS.indexOf(mobKind(m))); } }
      else h.goal = this.spotIn({ spot: t.place.spot, r: t.place.r }, h);
    }
    const lead = !h.party || h.party.leader === h;
    t.idle = !h.foe && t.live === 0 ? (t.idle || 0) + dt : 0;
    if (lead && h.near > VIEW && !h.foe && !t.wild) {
      // Out of the player's sight the ground's monsters are asleep (the woods keep their bodies for where the player is),
      // so a hunt there is told, not fought: a kill now and then, a few knocks, the same words and the same bag.
      t.abT = (t.abT ?? rand(15, 35)) - dt;
      if (t.abT <= 0) {
        const team = h.party ? [...h.party.members].filter((x) => !x.dead) : [h];
        t.abT = rand(20, 45) / Math.sqrt(team.length);
        const kind = pick(t.place.mobs), who = pick(team), danger = MOBS[kind]?.danger || 1;
        this.reward(who, kind);
        for (const x of team) x.hp = Math.max(x.maxHp * 0.2, x.hp - rand(0, 14) * danger / team.length);
        if (team.some((x) => x.hp < x.maxHp * 0.3)) { for (const x of team) this.goHome(x); return; }
      }
    } else if (lead && t.idle > 45 && !t.wild) {   // (the living land's call is over when it says so: sendBack)
      // Picked clean: on to another ground that suits them, or home if the bags are worth the walk.
      if (h.bag >= 4) { for (const x of h.party ? h.party.members : [h]) this.goHome(x); return; }
      const grounds = PLACES.filter((q) => q.kind === 'hunt' && q !== t.place && q.mobs.some((k) => (MOBS[k]?.danger || 1) <= 1 + h.person.level / 6));
      if (grounds.length) {
        const np = pick(grounds);
        for (const x of h.party ? h.party.members : [h]) if (x.task?.kind === 'hunt') Object.assign(x.task, { place: np, there: false, path: null, leg: 0, idle: 0, t: 0, live: undefined });
        h.say(sim, 'hunt_depart', -1, PLACE_IDS.indexOf(np.id));
        return;
      }
    }
    // Home with full bags, after a long hunt, or when night comes on.
    if (lead && !t.wild && (h.bag >= 10 || t.t > 240 || (hourBand(this.hour) === 0 && h.lean.night < 1))) {
      if (h.bag >= 10) h.say(sim, 'bags_full');
      for (const m of h.party ? h.party.members : [h]) this.goHome(m);
    }
  }

  // The living land's call (src/sim/wilds.js): up to n of the Tessariels who've nothing on (in town, on errands, resting,
  // on the way home, or out hunting somewhere you aren't; not hired, not in a party, not in the player's sight) are stood at `from` (a town's seal, which is
  // how they travel; or out of sight beyond a tear) and go at whatever's at (x, z) as they would a hunting ground.
  answer(x, z, n, from, name = 'the fight', near = 70) {
    const sim = this.sim;
    const place = { id: 'wild', name, kind: 'hunt', spot: [x, z], r: 20, mobs: Object.assign(['goblin'], { includes: () => true }) };
    const free = (h) => h.active && !h.dead && !h.hired && !h.broker && !h.surf && !h.below && !h.hidden && !h.foe && h.party !== this.company
      && (['town', 'errands', 'rest', 'social', 'return', 'perform'].includes(h.task?.kind) || (h.task?.kind === 'hunt' && !h.task.wild) || (h.task?.kind === 'journey' && !h.task.road))
      && Math.hypot(h.x - sim.player.x, h.z - sim.player.z) > near;
    // (Alone, or a whole party of them together: nobody's taken out of the middle of one.)
    const idle = [], seen = new Set();
    for (const h of [...this.heroes].sort((a, b) => b.person.level - a.person.level)) {
      if (idle.length >= n || seen.has(h)) continue;
      const band = h.party ? [...h.party.members] : [h];
      band.forEach((x) => seen.add(x));
      if (band.every(free) && idle.length + band.length <= n + 1) idle.push(...band);
    }
    // (A party that answers is done with what it was about: each of them fights for the place on their own account.)
    for (const h of idle) if (h.party) this.disband(h.party);
    idle.forEach((h, i) => {
      const a = i * 2.1 + x;
      h.x = from[0] + Math.sin(a) * 2.2; h.z = from[1] + Math.cos(a) * 2.2; h.y = sim.world.height(h.x, h.z);
      h.goal = null; h.sitting = false; h.walkWith = null; h.talkUntil = 0;
      h.task = { kind: 'hunt', place, t: 0, there: true, wild: true };
      h.hp = h.maxHp;
    });
    return idle;
  }

  // How many could answer a call now (as answer, above, would take them): true if n or more.
  free(n) {
    const p = this.sim.player;
    let k = 0;
    for (const h of this.heroes) {
      if (!h.active || h.dead || h.hired || h.broker || h.surf || h.below || h.hidden || h.foe || h.party === this.company || h.walkWith) continue;
      if (!(['town', 'errands', 'rest', 'social', 'return', 'perform'].includes(h.task?.kind) || (h.task?.kind === 'hunt' && !h.task.wild))) continue;
      if (Math.hypot(h.x - p.x, h.z - p.z) > 70 && ++k >= n) return true;
    }
    return false;
  }

  // A fight won with them: a cheer from each, a moment after.
  cheer(list) {
    for (const [i, h] of (list || []).entries()) this.later(1 + i * 0.7 + Math.random(), () => { if (!h.dead && !h.foe) { h.gesture_(Math.random() < 0.5 ? 'cheer' : 'flex', 3); if (Math.random() < 0.6) h.say(this.sim, 'hunt_victory'); } });
  }

  // ---- out on the roads with you (src/sim/wilds.js calls this once a second) ----
  // The other Tessariels are seen about the land far more than they'd be by their own days, which keep most of them in
  // the town: while you're out on a road, every so often one of them, or two or three together, is set down on it out of
  // your sight and goes about their own business along it, and you meet them on the way. Coming down the road at you and
  // on past; or overtaking you at a jog, off somewhere in a hurry; or stopped by the roadside, resting, looking about. Each
  // walks on to a place a way off and then home, as anyone on a journey. Out of your sight they're only thinking, as ever.
  // (Taken from the town's idle, never out of a party, a hire or a fight. Only so many out at once: PASS.out.)
  stepPassers(wilds) {
    const sim = this.sim, p = sim.player;
    if (!wilds.wild || p.dead || inDungeon(p.x, p.z)) return;
    if (this.passT === undefined) this.passT = sim.time + rand(...PASS.first);
    this.passers = (this.passers || []).filter((h) => h.task?.road && !h.dead && h.active);
    if (sim.time < this.passT) return;
    this.passT = sim.time + 4;
    if (townDist(p.x, p.z) < PASS.town || wilds.meet || wilds.tear || wilds.raid || wilds.boss?.busy) return;
    if (this.passers.filter((h) => h.near < VIEW + 60).length >= PASS.out) return;
    const sp = Math.hypot(p.vx || 0, p.vz || 0), head = sp > 1.2 ? Math.atan2(p.vx, p.vz) : p.yaw;
    if (nearestRoad(p.x, p.z, PASS.onRoad).i < 0) return;
    // Who: of those idle in the town, one, two or three.
    const idle = this.heroes.filter((h) => h.active && !h.dead && !h.hired && !h.broker && !h.surf && !h.below && !h.hidden && !h.foe && !h.party && !h.walkWith
      && ['town', 'errands', 'rest', 'social', 'return', 'perform'].includes(h.task?.kind) && Math.hypot(h.x - p.x, h.z - p.z) > VIEW + 40 && !h.sitting && !h.away);
    if (!idle.length) return;
    const want = Math.min(idle.length, Math.random() < 0.45 ? 1 : Math.random() < 0.6 ? 2 : 3);
    const band = [];
    for (let i = 0; i < want; i++) band.push(idle.splice(Math.floor(Math.random() * idle.length), 1)[0]);
    const r = Math.random(), how = r < PASS.toward ? 'toward' : r < PASS.toward + PASS.overtake ? 'overtake' : 'resting';
    // Where: on the road ahead of you (behind, for those overtaking), where it can't be seen from you for choice, and no
    // further than they're drawn.
    const fx = Math.sin(head), fz = Math.cos(head), sign = how === 'overtake' ? -1 : 1;
    let spot = null;
    for (const d of how === 'overtake' ? [95, 110, 125] : how === 'resting' ? [115, 135, 150] : [150, 160, 135, 165]) {
      const q = nearestRoad(p.x + fx * d * sign, p.z + fz * d * sign, 45);
      if (q.i < 0) continue;
      const qd = Math.hypot(q.x - p.x, q.z - p.z);
      if (qd < 80 || qd > VIEW - 4) continue;
      spot = [q.x, q.z];
      if (!sim.world.sees(p.x, p.y + 1.6, p.z, q.x, sim.world.height(q.x, q.z) + 1.2, q.z)) break;
    }
    if (!spot) return;
    // Where they're off to: down the road past you (or on ahead, for those overtaking), a few hundred metres, by the roads.
    const end = how === 'toward' ? nearestRoad(p.x - fx * 320, p.z - fz * 320, 120) : nearestRoad(p.x + fx * 420, p.z + fz * 420, 120);
    if (end.i < 0) return;
    const path = this.byRoad(spot[0], spot[1], end.x, end.z);
    if (path.length < 3) return;
    const place = { id: 'road', name: 'the road', kind: 'journey', spot: [end.x, end.z], r: 8, arrive: [end.x, end.z] };
    const pace = how === 'overtake' ? rand(3.2, 3.8) : rand(1.6, 2.1);
    const a = Math.atan2(path[1][0] - spot[0], path[1][1] - spot[1]), sx = Math.cos(a), sz = -Math.sin(a);
    band.forEach((h, i) => {
      // (Side by side across the road, the second a stride behind the first.)
      const off = (i - (band.length - 1) / 2) * 1.5, back = (i % 2) * 1.1;
      h.x = h.lastX = spot[0] + sx * off - Math.sin(a) * back; h.z = h.lastZ = spot[1] + sz * off - Math.cos(a) * back;
      h.y = this.sim.world.height(h.x, h.z); h.yaw = h.faceYaw = a;
      h.goal = null; h.sitting = false; h.talkUntil = 0; h.hp = h.maxHp; h.gesture = null;
      h.task = { kind: 'journey', place, t: 0, pace, path: path.map(([x, z]) => [x + sx * off, z + sz * off]), leg: 1, road: how };
      // (Stopped by the road: there already, a while of it, sat or stood about, then on.)
      if (how === 'resting') {
        Object.assign(h.task, { there: true, stay: rand(50, 110), at: [h.x, h.z] });
        h.hold = rand(6, 20);
        if (Math.random() < 0.6) { h.sitting = true; h.play('Sitting_Idle_Loop', 1, 'full', 0.4); }
      }
      this.passers.push(h);
    });
    if (band.length > 1 && Math.random() < 0.7) this.later(rand(2, 6), () => band[1].say(sim, 'travel_chatter', band[0].slot, -1));
    this.passT = sim.time + rand(...PASS.every);
    wilds.note(`passers: ${band.length} ${how} at ${spot[0].toFixed(0)}, ${spot[1].toFixed(0)}`);
  }

  // And home again when it's done: walking while you can see them, and by the seal (stood back at the well) once you can't.
  sendBack(list) {
    for (const h of list) if (h.task?.wild && !h.dead) { this.goHome(h); h.wildHome = true; }
  }

  stepWildHome() {
    for (const h of this.heroes) {
      if (!h.wildHome) continue;
      if (h.dead || h.hired || h.task?.kind !== 'return') { h.wildHome = false; continue; }
      if (h.near > 75 && !h.foe) { const w = placeOf('well'); h.x = w.spot[0] + 1.5; h.z = w.spot[1] + 1.5; h.y = this.sim.world.height(h.x, h.z); h.goal = null; h.wildHome = false; h.task = { kind: 'town', place: w, t: 0, stay: 30 }; }
    }
  }

  goHome(h, flee = false) {
    h.task = { kind: 'return', place: placeOf(Math.random() < 0.6 ? 'market' : 'well'), t: 0, flee, pace: h.task?.kind === 'journey' ? h.task.pace : undefined };
    h.goal = null;
  }

  returning(h, t, dt) {
    const sim = this.sim;
    t.t += dt;
    if (!this.follow(h, t)) {
      const s = t.place.spot, speed = t.flee ? 5 : t.pace || 3.2;
      // From out in the land, home by the roads to the town's edge, then in by its streets.
      if (t.path === undefined) {
        t.path = null;
        const g = townDist(h.x, h.z) > 60 ? this.gate(h.x, h.z) : null;
        if (g) { t.path = [...this.byRoad(h.x, h.z, g[0], g[1]), s]; t.leg = 0; }
      }
      if (t.path) {
        const [x, z] = t.path[Math.min(t.leg, t.path.length - 1)];
        h.goal = { x, z, speed, stop: t.leg >= t.path.length - 1 ? 3 : 2 };
        if (Math.hypot(x - h.x, z - h.z) < 4 && t.leg < t.path.length - 1) t.leg++;
      } else h.goal = { x: s[0], z: s[1], speed, stop: 3 };
    }
    const lead = !h.party || h.party.leader === h;
    if (Math.hypot(h.x - t.place.spot[0], h.z - t.place.spot[1]) < 8 || (h.party && !lead && Math.hypot(h.x, h.z) < 20)) {
      if (lead) h.say(sim, 'hunt_return', -1, PLACE_IDS.indexOf(t.place.id));
      if (h.party && lead) {
        const p = h.party;
        this.later(rand(3, 8), () => { if (!p.gone) { [...p.members][1]?.say(sim, 'party_leave', p.leader.slot); this.disband(p); } });
      }
      // Off to sell what's in the bags.
      h.task = { kind: 'errands', place: placeOf('market'), t: 0, stay: rand(15, 40), sold: false };
      h.goal = this.spotIn(placeOf('market'), h);
    }
  }

  // ---- the cathedral ----

  delve(h, t, dt) {
    const sim = this.sim;
    t.t += dt;
    if (!t.there) {
      if (this.travel(h, t, dt, 3.2)) { t.there = true; t.t = 0; if (!h.party || h.party.leader === h) h.say(sim, 'cathedral_approach'); }
      return;
    }
    // At the great door. Velscour's knight keeps it: a party holds him off and slips by; one alone waits for a chance.
    const door = t.place.door;
    const guard = sim.knights[0];
    const guarded = guard && !guard.dead && Math.hypot(guard.x - door[0], guard.z - door[1]) < 14;
    if (guarded && t.t < 40) {
      t.door = true;
      if (!h.party && t.t > 15) { h.say(sim, 'sight_black_knight'); this.goHome(h); return; }
      if (!h.foe) { h.foe = guard; h.say(sim, 'sight_black_knight', -1, -1, MOB_KEYS.indexOf('black_knight')); }
      return;
    }
    h.foe = null;
    h.goal = { x: door[0], z: door[1], speed: 3, stop: 1 };
    if (Math.hypot(door[0] - h.x, door[1] - h.z) < 2.2) {
      if (!h.party || h.party.leader === h) h.say(sim, 'cathedral_enter');
      h.below = 60 * rand(...DELVES.minutes);
      h.task = { kind: 'delve', place: t.place, below: true };
      this.later(rand(20, 60), () => { if (h.below > 30 && Math.random() < 0.5) h.say(sim, pick(['catacombs_descend', 'catacombs_crypts', 'rift_edge'])); });
    }
  }

  emerge(h) {
    const sim = this.sim, door = placeOf('cathedral').door;
    h.below = 0;
    h.x = door[0] - 3 + Math.random() * 2; h.z = door[1] + Math.random() * 2;
    h.y = sim.world.height(h.x, h.z);
    h.bag += 2 + Math.floor(Math.random() * (DELVES.loot[1] - DELVES.loot[0]));
    h.xp += 30;
    h.hp = Math.max(h.hp, h.maxHp * 0.4);
    h.say(sim, 'catacombs_exit');
    this.goHome(h);
  }

  // ---- the hill ----

  climb(h, t, dt) {
    const sim = this.sim;
    t.t += dt;
    if (!t.there) {
      if (Math.random() < dt * 0.008) h.say(sim, 'road_climb');
      if (this.travel(h, t, dt, 3.3)) { t.there = true; t.t = 0; t.view = rand(20, 45); h.say(sim, 'summit_view'); h.goal = this.spotIn(t.place, h); }
      return;
    }
    // At the top: the view, then the board. A party races.
    if (t.t > 6 && h.gestureT <= -4 && Math.random() < dt * 0.2) h.gesture_(pick(['look', 'point', 'cheer', 'warm']), 4);
    if (t.t > t.view && (!h.party || h.party.leader === h)) {
      const riders = h.party ? [...h.party.members].filter((m) => !m.dead && m.active) : [h];
      if (riders.length > 1) h.say(sim, 'surf_race_call');
      riders.forEach((m, i) => this.later(i * 0.6 + (riders.length > 1 ? 3 : 0.5), () => this.startSurf(m, i, riders.length > 1)));
      t.view = 1e9;
    }
  }

  startSurf(h, i, race) {
    if (h.dead || !h.active) return;
    const F = THE_FALL, n = F.line.length;
    h.task = { kind: 'surf', place: placeOf('summit'), t: 0, race, peace: true };
    h.surf = { i: n - 1, d: F.s[n - 1] - 26, v: 4, lane: (i - 1.5) * 1.6, wob: Math.random() * 6, foot: Math.random() < 0.7 ? 1 : -1, hitSet: new Set(), crash: 0, t0: this.sim.time, age: 0 };
    h.foe = null; h.goal = null;
    h.say(this.sim, 'surf_start');
    this.sim.event(EV.JUMP, h.x, h.y, h.z);
  }

  surfDone(h) {
    const sim = this.sim, race = h.task?.race, party = h.party;
    h.surf = null; h.stopAction(0.2);
    const g = sim.world.height(h.x, h.z);
    h.stepOffY = Math.max(0, h.y - g); h.y = g;
    if (race && party) {
      party.finish ||= [];
      party.finish.push(h);
      h.say(sim, party.finish.length === 1 ? 'surf_win' : 'surf_lose', party.finish[0].slot);
    } else h.say(sim, 'surf_finish');
    this.goHome(h);
  }

  // ---- duels in the square ----

  startDuel(a, b) {
    const sim = this.sim, sq = placeOf('square');
    const duel = { a, b, t: 0, x: sq.spot[0], z: sq.spot[1], hpA: a.hp, hpB: b.hp };
    this.duels.push(duel);
    a.task = { kind: 'duel', duel, peace: true }; b.task = { kind: 'duel', duel, peace: true };
    a.say(sim, 'duel_challenge', b.slot);
  }

  duel(h, t, dt) {
    const sim = this.sim, d = t.duel, other = d.a === h ? d.b : d.a;
    d.t += dt / 2;
    if (other.dead || !other.active || other.task?.duel !== d) { h.task = null; return; }
    const side = d.a === h ? 1 : -1;
    if (d.t < 6) { h.goal = { x: d.x + side * 2.2, z: d.z, speed: 1.6, face: Math.atan2(other.x - h.x, other.z - h.z), stop: 0.4 }; return; }
    // Blows that count but don't kill: first to be put down to a third yields.
    const dist = Math.hypot(other.x - h.x, other.z - h.z);
    h.faceYaw = Math.atan2(other.x - h.x, other.z - h.z);
    h.combat = 1;
    if (dist > 2.2) h.goal = { x: other.x, z: other.z, speed: 1.8, stop: 1.8 };
    else if (!h.swing && h.shotCd <= 0) {
      const b = pick(h.blows);
      h.startSwing(b.clip, b.rate, b.hit, () => { if (Math.hypot(other.x - h.x, other.z - h.z) < 2.6) { other.hp -= 6 + h.person.level * 0.3; if (!other.swing) other.play('Hit_Chest', 1.4, 'upper', 0.05); sim.event(EV.BITE, other.x, other.y + 1.1, other.z, 0.3); } });
      h.shotCd = rand(0.9, 1.8);
    }
    if (other.hp < other.maxHp * 0.33 || d.t > 70) {
      const win = other.hp < other.maxHp * 0.33 ? h : (h.hp > other.hp ? h : other);
      const lose = win === h ? other : h;
      win.say(sim, 'duel_win', lose.slot); this.later(1.5, () => lose.say(sim, 'duel_lose', win.slot));
      sim.event(EV.HERO_DUEL, win.slot, lose.slot);
      for (const x of [h, other]) { x.task = null; x.goal = null; x.combat = 0; x.hp = Math.max(x.hp, x.maxHp * 0.3); }
      win.gesture_('cheer', 3); lose.gesture_('defeat', 3);
      this.duels = this.duels.filter((x) => x !== d);
    }
  }

  // ---- meetings: two heroes idle near each other, the words side finds them a conversation ----

  stepMeetings(dt) {
    const sim = this.sim;
    for (const h of this.heroes) {
      h.meetT -= dt;
      if (h.meetT > 0 || !h.active || h.dead || h.foe || h.hold > 0 || h.swing || h.surf) continue;
      if (h.task && !['town', 'social', 'errands', 'rest'].includes(h.task.kind) && !(h.task.there && h.task.kind === 'summit')) { h.meetT = 5; continue; }
      const o = this.heroes.find((x) => x !== h && x.active && !x.dead && !x.foe && x.hold <= 0 && !x.swing && !x.surf && Math.hypot(x.x - h.x, x.z - h.z) < 7);
      h.meetT = rand(25, 70) / h.lean.talk;
      if (!o) continue;
      o.meetT = Math.max(o.meetT, 20);
      sim.event(EV.HERO, h.slot, TRIG.meet, o.slot, -1, -1, 0, 0);
    }
  }

  // The words side asks a hero to walk with the player a while: one the player saved, one who offered as the player
  // set out, or (mode 'edge', by night) a romantic trailing the player and the lady as far as the edge of town.
  walkFor(slot, seconds, mode = 'escort') {
    const h = this.heroes[slot];
    if (!h || !h.active || h.dead || h.party || h.surf || h.task?.kind === 'duel') return;
    h.walkWith = { until: this.sim.time + seconds, mode, side: h.slot % 2 ? 1 : -1 };
    h.hold = 0;
  }

  // A few steps behind the player and to one side; catching up at a run when left behind. Done when the time's up,
  // when the player is lost or down, when a party calls, or, for 'edge', at the town's edge.
  walking(h) {
    const sim = this.sim, p = sim.player, w = h.walkWith;
    const d = Math.hypot(p.x - h.x, p.z - h.z);
    const edge = w.mode === 'edge' && townDist(p.x, p.z) > 0;
    if (sim.time > w.until || p.dead || h.party || d > 45 || edge) {
      h.walkWith = null; h.goal = null; h.hold = edge ? 2.5 : 0.6;
      h.holdFace = Math.atan2(p.x - h.x, p.z - h.z);
      // Why it ended goes with the line (WALK_ENDS): the time, a party calling, or the town's edge. Lost or down: nothing.
      // (A night trail that never reached the edge: she stayed in town, so he gave up.)
      const why = edge ? 'edge' : h.party ? 'party' : w.mode === 'edge' ? 'gave_up' : 'time';
      if (d <= 45 && !p.dead) h.say(sim, 'player_walk_end', -1, -1, -1, WALK_ENDS.indexOf(why));
      return true;
    }
    // Behind the way the player is going (or, standing still, on the side the hero is already on).
    const pv = Math.hypot(p.vx || 0, p.vz || 0);
    const bx = pv > 0.5 ? -(p.vx / pv) : (h.x - p.x) / (d || 1), bz = pv > 0.5 ? -(p.vz / pv) : (h.z - p.z) / (d || 1);
    const back = w.mode === 'edge' ? 7 : 3.2;
    const x = p.x + bx * back - bz * 1.6 * w.side, z = p.z + bz * back + bx * 1.6 * w.side;
    const far = Math.hypot(x - h.x, z - h.z);
    h.goal = { x, z, speed: far > 8 ? 5.4 : far > 3 ? Math.max(1.5, pv * 1.1) : Math.max(1.2, pv), stop: 0.9, face: pv > 0.5 ? (far > 1.2 ? undefined : Math.atan2(p.vx, p.vz)) : Math.atan2(p.x - h.x, p.z - h.z) };
    if (h.sitting) { h.sitting = false; h.stopAction(0.4); }
    return true;
  }

  // The words side asks two (or more) to stand and talk for a while: facing each other, gestures on cue.
  holdFor(slots, seconds) {
    const hs = slots.map((s) => this.heroes[s]).filter((h) => h && h.active && !h.dead && !h.foe && !h.walkWith);
    if (hs.length < 1) return;
    const cx = hs.reduce((a, h) => a + h.x, 0) / hs.length, cz = hs.reduce((a, h) => a + h.z, 0) / hs.length;
    for (const h of hs) {
      h.hold = seconds;
      const other = hs.find((o) => o !== h);
      h.holdFace = other ? Math.atan2(other.x - h.x, other.z - h.z) : Math.atan2(cx - h.x, cz - h.z);
      h.goal = null;
      if (h.sitting) continue;
    }
  }

  act(slot, name, seconds) { const h = this.heroes[slot]; if (h) h.gesture_(name, seconds); }

  // The player stops a hero to talk (E in src/main.js), or lets them go. A fight, a surf or a duel can't be stopped.
  talkTo(slot, on) {
    const h = this.heroes[slot];
    if (!h) return;
    if (!on) { if (h.talkUntil) { h.talkUntil = 0; h.hold = 0.8; } return; }
    if (!h.active || h.dead || h.foe || h.surf || h.jump || h.task?.kind === 'duel') return;
    h.talkUntil = this.sim.time + 90;
    h.goal = null;
    if (h.gesture && WHOLE_BODY.has(h.gesture) && h.gesture !== 'sit') { h.gesture = null; h.stopAction(0.3); }
  }

  // ---- the Free Company: the quartermasters, and the party you hire of them --------------------------------------------

  // Where a quartermaster's post is: his own (src/core/dungeon.js BROKER_SPOTS), or, while the Test Dungeon's on, his counter in
  // its hall (src/sim/testhall.js). [x, z, yaw or undefined]
  postOf(h) { return this.sim.testHall?.postOf(h.broker) || BROKER_SPOTS[h.broker]; }

  // A quartermaster keeps his post (in town, by the well; at a delve's portal) and turns to whoever comes to talk.
  atPost(h) {
    const sim = this.sim, p = sim.player, [x, z, face] = this.postOf(h);
    h.foe = null; h.task = { kind: 'town', place: null, t: 0, peace: true };
    if (Math.hypot(x - h.x, z - h.z) > 0.7) { h.goal = { x, z, speed: 1.6, stop: 0.4 }; return; }
    h.goal = null; h.hold = 0.3;
    const near = Math.hypot(p.x - h.x, p.z - h.z) < 7;
    h.holdFace = near ? Math.atan2(p.x - h.x, p.z - h.z) : face ?? (h.broker === 'portal' ? PORTAL.yaw + Math.PI : Math.PI);
    if (!near && !h.gesture && Math.random() < 0.002) h.gesture_(pick(['fold', 'look', 'talk']), 4);
  }

  // Hired: out of the world's day, into yours. A new name and a level near yours, from the quartermaster (src/ui/party.js).
  hire(slot, o) {
    const sim = this.sim, h = this.heroes[slot];
    if (!h || h.broker || h.hired || this.company.members.size >= 4) return false;
    if (h.party && h.party !== this.company) this.disband(h.party);
    h.walkWith = null; h.talkUntil = 0; h.task = { kind: 'help', t: 0 }; h.foe = null; h.goal = null; h.surf = null; h.below = 0; h.hidden = false;
    if (o.name) { h.person.name = o.name; h.person.full = o.name; h.person.guild = 'The Free Company'; }
    if (h.dead) this.revive(h, 1);
    h.hired = true; h.role = roleOf(h.person.cls);
    h.party = this.company; this.company.members.add(h);
    this.setLevel(h, o.level ?? h.person.level);
    h.hp = h.maxHp;
    // Up at your side, as if they'd been waiting for the word.
    if (!o.stay) this.bringTo(h);
    h.say(sim, 'player_joins_party');
    return true;
  }

  dismiss(slot) {
    const h = this.heroes[slot];
    if (!h || !h.hired) return;
    if (h.dead) this.revive(h, 1);
    this.endBit(h); h.own = null;
    h.hired = false; h.role = null; h.post = null; h.mods = null;
    this.setKit(h, null);
    this.company.members.delete(h);
    h.baseLevel = Math.min(h.baseLevel ?? h.person.level, h.person.level);
    h.party = null; h.task = null; h.foe = null;
    if (h.surf?.free) { h.surf = null; h.stopAction(0.2); h.y = this.sim.world.height(h.x, h.z); }
    h.say(this.sim, 'player_party_end');
    // (Back to the town from wherever you left them; from the Warrens, out by the portal first.)
    if (inDungeon(h.x, h.z)) { const o = delveOf(h.x, h.z).portal; this.place(h, o.x + 3, o.z + 3); }
    this.goHome(h);
  }

  // The other Tessariels keep pace with you: each is a few levels either side of yours (their own number, kept), and
  // never below where they began. Sent by the render thread when your level changes (src/ui/party.js). Your party's own
  // levels come by hireLevel.
  keepPace(level) {
    this.playerLevel = level;
    for (const h of this.heroes) {
      if (h.hired || h.broker) continue;
      h.baseLevel ??= h.person.level;
      const want = Math.max(h.baseLevel, Math.min(200, level + ((h.slot * 5) % 7) - 3));
      if (want !== h.person.level) { const up = want > h.person.level; this.setLevel(h, want); if (up && h.active && !h.dead && Math.random() < 0.25) h.say(this.sim, 'level_up', -1, -1, -1, want); }
    }
  }

  // What their book (src/core/partytree.js treeMods) and their gear (src/items/partygear.js) add, for one of yours:
  // { dmg, hp, ward, tempo, grace, thirst, moves: { key: { rank, power } }, known: [keys] }. Null: none (let go).
  setMods(h, mods) {
    h.mods = mods ? { ...mods, known: mods.known ? new Set(mods.known) : null } : null;
    this.setKit(h, mods?.kit || null);
    this.setLevel(h, h.person.level);
  }

  // What a hero holds: their own kit, or what their gear puts in its place (src/ui/party.js kitFor). Only a weapon or
  // shield of the same kind takes another's place, so the hands and the board ride as they did.
  setKit(h, kit) {
    const P = (id) => (id && h.kitProps?.[id] ? { id, ...h.kitProps[id] } : null);
    const own = h.person.kit, k = kit || own;
    const same = (a, b) => (a && b ? a.kind === b.kind : !a && !b);
    for (const [key, field] of [['main', 'mainP'], ['off', 'offP'], ['back', 'backP']]) {
      const want = P(k[key]) || P(own[key]);
      if (same(want, P(own[key]))) h[field] = want;
    }
  }

  // A level for one of yours: their life and their blows go with it, and the moves they've come by (heroskills.js lvl).
  setLevel(h, level) {
    h.person.level = Math.max(1, Math.round(level));
    const was = h.maxHp || 1;
    h.maxHp = Math.round(h.cls.hp * (1 + 0.05 * (h.person.level - 1)) * (1 + Math.min(h.mods?.hp || 0, HERO_HP_CAP)));
    h.opts.hp = h.maxHp;
    h.hp = Math.min(h.maxHp, h.hp * h.maxHp / was);
    this.sim.event(EV.HERO_LEVEL, h.slot, h.person.level);
  }

  place(h, x, z, yaw = h.yaw) {
    const sim = this.sim;
    h.x = h.lastX = x; h.z = h.lastZ = z; h.y = sim.world.height(x, z); h.vx = h.vz = 0;
    h.yaw = h.faceYaw = yaw; h.goal = null; h.stuckT = 0; h.fieldAt = null;
  }

  // Next to the player, somewhere clear, with a puff: for one lost behind, or come through a portal.
  bringTo(h) {
    const sim = this.sim, p = sim.player, i = [...this.company.members].indexOf(h);
    if (!h.dead) this.puff(h.x, h.y + 1, h.z, ELEM.FROST);
    for (let t = 0; t < 10; t++) {
      const a = p.yaw + Math.PI + (i - 1.5) * 0.6 + t * 0.5, r = 2.6 + (t % 3) * 0.9;
      const x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r;
      if (!sim.world.inside(x, z, 0.5)) { this.place(h, x, z, p.yaw); break; }
    }
    this.puff(h.x, h.y + 1, h.z, ELEM.FROST);
  }

  // Up again: at (x, z) if given, else where they fell, with frac of their life.
  revive(h, frac = 0.5, x, z) {
    const keep = { hired: h.hired, role: h.role, party: h.party, task: h.task, maxHp: h.maxHp, level: h.person.level };
    h.reset({ ...h.opts, spawn: [x ?? h.x, z ?? h.z] });
    h.heroReset();
    Object.assign(h, { hired: keep.hired, role: keep.role, party: keep.party, task: keep.task });
    h.person.level = keep.level;
    h.maxHp = keep.maxHp || h.maxHp;
    h.hp = h.maxHp * frac;
    h.y = this.sim.world.height(h.x, h.z);
    h.stopAction(0.01);
    this.sim.casting.burst(FX.COLUMN, ELEM.LIGHT, h.x, h.y, h.z, 0.5, 1, 0.8, { light: 10, lightR: 5, len: 2.5 });
  }

  // Getting one of you up mid-fight: to them at a run, down on a knee beside them a few seconds, and up they come with a
  // third of their life. True while it's being done. (stepCompany sends someone.)
  raise(h, dt) {
    const o = h.raising, sim = this.sim;
    if (!o || !o.dead || !this.company.members.has(o) || h.dead) {
      if (h.raiseT && h.swing && !h.dead) { h.swing = null; h.stopAction(0.2); }
      h.raising = null; h.raiseT = 0; return false;
    }
    const d = Math.hypot(o.x - h.x, o.z - h.z);
    this.endBit(h); h.foe = null;
    if (d > 1.3) { h.goal = { x: o.x, z: o.z, speed: 7.5, stop: 1.0, face: Math.atan2(o.x - h.x, o.z - h.z) }; h.dodgeT = 0.2; h.raiseT = 0; return true; }
    h.goal = null; h.faceYaw = Math.atan2(o.x - h.x, o.z - h.z);
    if (!h.raiseT) { h.startSwing('Fixing_Kneeling', 1, [], () => {}, { still: true, loop: true }); if (h.fxOk()) sim.casting.burst(FX.RING, ELEM.HEAL, o.x, o.y + 0.05, o.z, 0.3, 1.4, 2.6, { alpha: 0.6 }); }
    h.raiseT += dt;
    if (h.raiseT > 2.6) {
      h.raising = null; h.raiseT = 0;
      if (h.swing) { h.swing = null; h.stopAction(0.2); }
      this.revive(o, 0.35);
      o.say(sim, 'hero_return');
    }
    return true;
  }

  // What's fighting you and yours: anything awake and at one of you, or that you've hit, within a stone's throw.
  companyFight() {
    const sim = this.sim, p = sim.player;
    if (this.fightTick === sim.tick) return this.fightList;
    const out = this.fightList || (this.fightList = []);
    out.length = 0;
    this.fightTick = sim.tick;
    for (const m of this.targets) {
      if (!fightable(m)) continue;
      const dp = Math.hypot(m.x - p.x, m.z - p.z);
      if (dp > 36) continue;
      const f = foeOf(m, sim);
      const onUs = m.aggro && (f === p || f.hired || (m.heroFoe?.hired && sim.time - (m.heroFoeT ?? -1e9) < 8));
      const hitByYou = sim.time - (m.playerHitT ?? -1e9) < 6;
      const boss = m.boss && m.aggro;
      if (onUs || hitByYou || boss) out.push(m);
    }
    return out;
  }

  // Each tick, for one of yours.
  companion(h, dt) {
    const sim = this.sim, p = sim.player, W = sim.warrens;
    const d = Math.hypot(h.x - p.x, h.z - p.z);
    const fight = this.companyFight();
    h.post = null;
    if (!h.surf) h.wantsLead = false;
    // A word with you: stand and listen, unless something needs killing.
    if (h.talkUntil && !fight.length) {
      if (sim.time > h.talkUntil || p.dead || h.near > 9) { h.talkUntil = 0; h.hold = 0.5; }
      else { h.goal = null; h.hold = Math.max(h.hold, 0.3); h.holdFace = Math.atan2(p.x - h.x, p.z - h.z); return; }
    }
    // Lost: through a portal without them, or left far behind out of a fight.
    if (!p.dead && !fight.length && !h.swing && (d > 60 || delveAt(p.x, p.z) !== delveAt(h.x, h.z))) { this.bringTo(h); return; }
    if (h.surf) return;
    // On the board when you are: once you're well on it (one after another, not all in the same tick), and not straight back
    // on after stepping off (updateFreeSurf).
    const mi = [...this.company.members].indexOf(h);
    if (p.surfing && !fight.length && Math.hypot(p.vx || 0, p.vz || 0) > 2.5 && !h.swing && !h.jump && this.rideT > 0.25 + 0.18 * mi && sim.time > (h.boardCool || 0)) { this.endBit(h); this.freeSurf(h); return; }
    // Out of whatever's marked on the ground under them (src/sim/perils.js), wherever they are: the circles, the strips, the
    // cones, the burning.
    // What the fight itself wants of them (src/sim/dungeon.js order): not a step taken while the music's stopped; or
    // somewhere to be, once they're out of whatever's marked (the high rock, a pod to tread flat, the far side of a pillar).
    // (Out in the land, a world boss's: into the mark to share it, into the light. src/sim/worldboss.js order.)
    const told = W?.inside ? W.order(h) : sim.wilds?.boss?.order?.(h) || sim.wilds?.sets?.order(h) || null;
    if (told?.still) { h.goal = null; h.hold = Math.max(h.hold, 0.25); h.dodgeT = 0; if (h.role === 'heal') this.mend(h, true); return; }
    // (urgent: it matters more than what's under them: the rock above the tide is through the tide.)
    const out = told?.to && told.urgent ? null : sim.perils.danger(h.x, h.z, 0.8, h);
    if (out || told?.to) this.endBit(h);
    if (out) { h.goal = { x: out[0], z: out[1], speed: 7.5, stop: 0.2 }; h.dodgeT = 0.35; if (h.role === 'heal') this.mend(h, true); return; }
    if (told?.to) {
      h.foe = this.pickFoe(h, fight.filter((m) => !m.flying || m.perched));
      const dt2 = Math.hypot(told.to[0] - h.x, told.to[1] - h.z);
      if (dt2 > 0.7 || !h.foe) { h.goal = { x: told.to[0], z: told.to[1], speed: 8, stop: 0.3 }; h.dodgeT = 0.25; if (h.role === 'heal') this.mend(h, true); return; }
      // (There: fighting on from it, if what they're on can be reached from it.)
      if (h.role === 'heal') { if (!this.mend(h, true)) { h.goal = null; h.hold = Math.max(h.hold, 0.2); } return; }
      if (!(h.cls?.ranged) && Math.hypot(h.foe.x - h.x, h.foe.z - h.z) > 4) { h.goal = null; h.hold = Math.max(h.hold, 0.2); return; }
      h.post = told.to;
      this.fallBack(h, fight);
      return;
    }
    if (W?.inside) {
      // Behind a pillar while the dragon's on her perch, shooting what can be shot from there.
      const hide = W.hideFrom(h.x, h.z);
      if (hide) {
        this.endBit(h);
        h.foe = this.pickFoe(h, fight.filter((m) => !m.flying || m.perched));
        const dh = Math.hypot(hide[0] - h.x, hide[1] - h.z);
        if (dh > 0.6 || !h.foe) { h.goal = { x: hide[0], z: hide[1], speed: 8, stop: 0.3 }; h.dodgeT = 0.25; }
        else h.post = hide;
        if (h.role === 'heal') this.mend(h, true);
        return;
      }
    }
    // One of you down in the fight: the one sent to them (stepCompany: Dragon's Dogma's pawns) goes and gets them up.
    if (h.raising && this.raise(h, dt)) return;
    // Your calls (Z X C G: src/sim/heroplay.js order), as Dragon's Dogma's pawns take theirs.
    const call = this.call;
    if (call?.kind === 'come' && d > 3.5) { this.endBit(h); h.foe = null; h.goal = { x: p.x, z: p.z, speed: 7, stop: 2.5 }; h.dodgeT = 0.2; return; }
    if (call?.kind === 'wait' && h.waitAt) {
      const close = fight.find((m) => Math.hypot(m.x - h.x, m.z - h.z) < 4.5);
      if (!close) { this.endBit(h); h.foe = null; h.goal = { x: h.waitAt[0], z: h.waitAt[1], speed: 5, stop: 0.6 }; if (h.role === 'heal') this.mend(h, true); return; }
    }
    if (h.role === 'heal' && this.mend(h)) { this.endBit(h); return; }
    h.foe = this.pickFoe(h, fight);
    if (call?.kind === 'go' && call.foe && fightable(call.foe)) h.foe = call.foe;
    if (call?.kind === 'help' && fight.length) {
      // (Help: onto whatever's on you, and the tank calls it off you.)
      let best = null, bd = 12;
      for (const m of fight) { const dm = Math.hypot(m.x - p.x, m.z - p.z); if (dm < bd) { bd = dm; best = m; } }
      if (best) { h.foe = best; if (h.role === 'tank') { best.tauntBy = h; best.tauntT = sim.time + 4; } }
    }
    if (h.foe) { this.endBit(h); this.stance(h, h.foe, fight); this.fallBack(h, fight); return; }
    // (The one you're playing, on auto-play, walks where auto-play walks you between fights: src/sim/heroplay.js.)
    if (h.driven) return;
    this.heel(h, dt);
  }

  // One of yours, badly hurt, with something on them and the tank up: back behind him from it, where his taunt takes it
  // off them and the healer can reach them, fighting on from there. (The tank and the healer keep their own places.)
  fallBack(h, fight) {
    if (h.role !== 'dps' || h.post || h.hp > h.maxHp * 0.35) return;
    const sim = this.sim, tank = [...this.company.members].find((o) => o.role === 'tank' && !o.dead && o.hp > o.maxHp * 0.25);
    if (!tank) return;
    const on = fight.find((m) => foeOf(m, sim) === h && Math.hypot(m.x - h.x, m.z - h.z) < 6);
    if (!on) return;
    const dx = tank.x - on.x, dz = tank.z - on.z, L = Math.hypot(dx, dz) || 1;
    const x = tank.x + dx / L * 3, z = tank.z + dz / L * 3;
    if (!sim.world.inside(x, z, 0.5)) h.post = [x, z];
  }

  // Whom to go for. The tank: whatever's loose on the rest of you, then what he has. Everyone else: the fight's adds first
  // (diggers, whelps), then what the tank's holding, then what you're on.
  pickFoe(h, fight) {
    const sim = this.sim, p = sim.player;
    if (!fight.length) return null;
    const near = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    const by = (list, from) => { let best = null, bd = Infinity; for (const m of list) { const d = near(m, from); if (d < bd) { bd = d; best = m; } } return best; };
    if (h.role === 'tank') {
      const loose = fight.filter((m) => foeOf(m, sim) !== h && (!m.flying || m.perched));
      // (A taunt for what's loose near him: everything within eleven metres turns on him.)
      if (loose.length && h.tauntCd <= 0 && !h.dead) {
        const close = loose.filter((m) => near(m, h) < 11);
        if (close.length) {
          h.tauntCd = 7;
          for (const m of close) { m.tauntBy = h; m.tauntT = sim.time + 6; m.heroFoe = h; m.heroFoeT = sim.time; }
          if (h.fxOk()) sim.casting.burst(FX.RING, ELEM.STORM, h.x, h.y + 0.1, h.z, 0.5, 10, 0.5, { light: 8, lightR: 6 });
          sim.event(EV.ROAR, h.x, h.y + 1.6, h.z, 0.6);
          if (Math.random() < 0.3) h.say(sim, 'class_skill', -1, -1, -1, MOVE_KEYS.indexOf('shield_wall'));
        }
      }
      const healer = [...this.company.members].find((o) => o.role === 'heal' && !o.dead) || p;
      if (loose.length) return by(loose, healer);
      if (h.foe && fight.includes(h.foe)) return h.foe;
      return by(fight.filter((m) => !m.flying || m.perched), h) || by(fight, h);
    }
    const adds = fight.filter((m) => m.lair?.add);
    if (adds.length) return by(adds, h);
    // (Where a fight says whom to strike, the Hollow Brothers' say: that one. src/sim/dungeon.js focus.)
    const want = sim.warrens?.focus();
    if (want && fight.includes(want)) return want;
    const tank = [...this.company.members].find((o) => o.role === 'tank' && !o.dead);
    // (perched: on the wing but hung within reach, to be struck as if it stood: Morvekh off the Rimespire's shelves.)
    if (tank?.foe && fight.includes(tank.foe) && (!tank.foe.flying || tank.foe.perched)) return tank.foe;
    const mine = fight.filter((m) => sim.time - (m.playerHitT ?? -1e9) < 4);
    if (mine.length) return by(mine, p);
    if (h.foe && fight.includes(h.foe)) return h.foe;
    return by(fight, p);
  }

  // Where to fight from, if it matters: the healer back from the tank, a dragon's flanks, out of a twin's whirlwind.
  stance(h, m) {
    const p = this.sim.player;
    const away = (from, r) => { const dx = h.x - from.x, dz = h.z - from.z, L = Math.hypot(dx, dz) || 1; return [from.x + dx / L * r, from.z + dz / L * r]; };
    if (m.spin > 0 && Math.hypot(h.x - m.x, h.z - m.z) < 7.5) { h.post = away(m, 7.5); return; }
    // (Where a fight says where to stand, behind the Warden's shield say: there. src/sim/dungeon.js stanceFor.)
    const told = this.sim.warrens?.stanceFor(h, m);
    if (told) { h.post = told; return; }
    if (m.bossKey === 'venomaw' && !m.flying && h.role !== 'tank') {
      // At her side: the side of her nearer to them, past her girth, farther off for those who shoot.
      const rx = Math.cos(m.yaw), rz = -Math.sin(m.yaw), side = (h.x - m.x) * rx + (h.z - m.z) * rz >= 0 ? 1 : -1;
      const far = h.cls.ranged || h.role === 'heal';
      const r = far ? 11 : radiusOf(m) + 1.1, fwd = far ? -1.5 : -0.6;
      h.post = [m.x + rx * side * r + Math.sin(m.yaw) * fwd, m.z + rz * side * r + Math.cos(m.yaw) * fwd];
      return;
    }
    if (h.role === 'heal') {
      const tank = [...this.company.members].find((o) => o.role === 'tank' && !o.dead) || p;
      const from = Math.hypot(tank.x - m.x, tank.z - m.z) < 6 ? tank : m;
      h.post = away(from, 9);
    }
  }

  // The healer's work: the lowest of you, by need, with the quick light or the great one. True if it's casting.
  mend(h, moving = false) {
    const sim = this.sim, p = sim.player;
    if (h.swing || h.dead) return !!h.swing;
    let who = null, need = 0;
    for (const o of [p, ...this.company.members]) {
      if (o.dead) continue;
      const want = (o.role === 'tank' ? 0.85 : 0.75) - o.hp / o.maxHp;
      if (want > need) { need = want; who = o; }
    }
    if (!who) return false;
    const d = Math.hypot(who.x - h.x, who.z - h.z);
    const big = who.hp / who.maxHp < 0.45 && h.bigHealCd <= 0;
    if (!big && h.healCd > 0) return false;
    if (d > 24 || !sim.world.sees(h.x, h.y + 1.6, h.z, who.x, who.y + 1.2, who.z)) {
      if (moving) return false;
      h.goal = { x: who.x, z: who.z, speed: 7, stop: 12 };
      return true;
    }
    const lvl = 1 + h.person.level * 0.04;
    if (big) h.bigHealCd = 7; else h.healCd = 1.8;
    h.yaw = h.faceYaw = Math.atan2(who.x - h.x, who.z - h.z);
    h.startSwing('Spell_Simple_Shoot', big ? 1.0 : 1.5, [0.45], () => {
      if (who.dead) return;
      const amt = ((big ? 0.3 : 0.11) * who.maxHp + (big ? 14 : 7) * lvl) * (1 + Math.min(h.mods?.grace || 0, HERO_GRACE_CAP));
      who.hp = Math.min(who.maxHp, who.hp + amt);
      sim.casting.burst(FX.COLUMN, ELEM.LIGHT, who.x, who.y, who.z, 0.6, 1.1, big ? 1.1 : 0.7, { light: big ? 14 : 8, lightR: 6, len: 3 });
      sim.casting.burst(FX.RING, ELEM.LIGHT, who.x, who.y + 0.05, who.z, 0.3, 1.3, 0.6);
      if (who === p && Math.random() < 0.25) h.say(sim, 'player_heal');
    }, { still: !moving, mask: 'upper' });
    return true;
  }

  // Out of a fight: with you, but each their own. On the road most keep a few strides back along the way you came, and now
  // and then one takes the lead for a while: mostly as you slow, when they keep the pace you had and go on by (auto-play
  // eases off for them), never in a sprint out in front of you. All of them face the way they're going, not the way you look. When you stop they
  // stop about where they are, and each finds something to do: keeps watch some way, turns to you or to one of the others for
  // a word, strolls a few steps, goes to look at something, stretches, sits down, plays (a bard). Turning your head moves nobody.
  heel(h, dt = 0) {
    const sim = this.sim, p = sim.player, mates = [...this.company.members], i = mates.indexOf(h);
    const pv = Math.hypot(p.vx || 0, p.vz || 0);
    const o = h.own || (h.own = { bit: null, t: 0, wait: rand(0.5, 3), rest: null, lead: null, leadCd: rand(3, 12), drift: Math.random() * 6.28 });
    const open = !delveAt(p.x, p.z) && !sim.warrens?.inside;
    if (pv > 0.6) {
      if (o.bit) this.endBit(h);
      o.rest = null; o.wait = rand(0.6, 3.5);
      const ux = this.head[0], uz = this.head[1];
      // Running on ahead: for a while, out in the open, two of you at most, and given up when you turn off another way. (The
      // while is counted from when they're out at their place ahead of you, not from when they set off for it: going by takes
      // as long as you take to ease off for them, and counted from the start a short lead ran out before they were by, so you
      // eased off for nothing. Not by in twenty seconds, they give it up.)
      o.leadCd -= dt;
      if (o.lead) { if (o.lead.there) o.lead.t -= dt; else o.lead.by += dt; }
      if (o.lead && (o.lead.t <= 0 || o.lead.by > 20 || !open || ux * o.lead.ux + uz * o.lead.uz < 0.4)) { o.lead = null; o.leadCd = rand(8, 26); }
      else if (!o.lead && open && this.moveT > 2.5 && o.leadCd <= 0) {
        o.leadCd = rand(2, 5);
        const eager = (LEAD_EAGER[h.person.cls] ?? 1) * (h.lean.roam || 1) * (h.role === 'heal' ? 0.4 : 1);
        // (On their own side of you, as on the board (boardLeads): given back, they fall in again where they were, never
        // crossing in front of you to the other side to get there.)
        if (mates.filter((m) => m.own?.lead).length < 2 && Math.random() < 0.3 * eager) o.lead = { t: rand(6, 16), by: 0, there: false, ahead: rand(4.5, 9), side: (i % 2 ? 1 : -1) * rand(0.8, 3.2), ux, uz };
      }
      if (o.lead) {
        const L = o.lead;
        L.ux = ux; L.uz = uz;
        const sx = p.x + ux * L.ahead + uz * L.side, sz = p.z + uz * L.ahead - ux * L.side;
        if (sim.world.inside(sx, sz, 0.5)) { o.lead = null; o.leadCd = rand(4, 10); }
        else {
          // (Toward a mark a little past the place. Short of it, at the pace you had (HeroWorld.pace), or a touch over yours if
          // you haven't slowed: so they go by as you ease off. There, at your pace and a little over or under it by how far off
          // the place is: no stopping and starting as it moves on with you. Fallen well back, it's given up.)
          const along = (h.x - p.x) * ux + (h.z - p.z) * uz;
          if (along < -8) { o.lead = null; o.leadCd = rand(6, 14); }
          else {
            if (along >= L.ahead - 1) L.there = true;
            h.wantsLead = along < 1;
            const speed = along < L.ahead - 1 ? Math.max(pv * 1.08, (this.pace || 0) * 0.95) : pv * clamp(1 + (L.ahead - along) * 0.12, 0.85, 1.1);
            h.goal = { x: sx + ux * 3, z: sz + uz * 3, speed: Math.max(1.4, speed), stop: 0.5 };
            return;
          }
        }
      }
      // Back along the trail so far, then out to the side (which drifts a little: nobody marches on a rail).
      o.drift += dt * (0.25 + 0.07 * i);
      let x = p.x, z = p.z;
      if (this.trail.length > 2) {
        let want = 2.6 + i * 1.6 + 0.7 * Math.sin(o.drift * 0.7), k = this.trail.length - 1;
        while (k >= 0) {
          const bx = this.trail[k][0], bz = this.trail[k][1], L = Math.hypot(bx - x, bz - z);
          if (L >= want) { x += (bx - x) * want / L; z += (bz - z) * want / L; want = 0; break; }
          want -= L; x = bx; z = bz; k--;
        }
      }
      const side = (i % 2 ? 1 : -1) * (0.9 + 0.5 * Math.sin(o.drift));
      x += p.vz / pv * side; z -= p.vx / pv * side;
      // (Out in front of it, as when a lead's given back out there or you've turned back the way you came: they ease off and
      // let it come up to them, still going your way and edging over to its side (a stride in three at most, not cutting
      // across), slower than you (whoever walks fastest included), and stand facing your way if that's slower than a walk:
      // never turned round to walk back to it against you.)
      const over = (h.x - x) * ux + (h.z - z) * uz;
      if (over > 0.5) {
        const v = pv * clamp(0.85 - over * 0.1, 0.45, 0.85), lat = clamp((x - h.x) * uz - (z - h.z) * ux, -1.2, 1.2);
        h.goal = v < 1 ? { x: h.x, z: h.z, speed: 1, stop: 0.5, face: Math.atan2(ux, uz) } : { x: h.x + ux * 3 + uz * lat, z: h.z + uz * 3 - ux * lat, speed: v, stop: 0.5 };
        return;
      }
      const far = Math.hypot(x - h.x, z - h.z);
      h.goal = { x, z, speed: far > 9 ? Math.max(9.8, pv * 1.25) : far > 3 ? Math.max(2.2, pv * 1.15) : Math.max(1.3, pv), stop: 0.7 };
      return;
    }
    // Stopped. Where each stands: about where they were, if that's near and nobody else's; else a place in the ring behind
    // where you were going (not where you're looking).
    o.lead = null;
    const d = Math.hypot(h.x - p.x, h.z - p.z);
    if (!o.rest) {
      let a = Math.atan2(h.x - p.x, h.z - p.z), r = clamp(d, 2.3, 4.6);
      const taken = (x, z) => mates.some((m) => m !== h && m.own?.rest && Math.hypot(m.own.rest[0] - x, m.own.rest[1] - z) < 1.4);
      const fits = (x, z) => !sim.world.inside(x, z, 0.5) && !taken(x, z);
      if (d > 7 || !fits(p.x + Math.sin(a) * r, p.z + Math.cos(a) * r)) {
        for (let t = 0; t < 8; t++) {
          a = this.restYaw + Math.PI + (i - 1.5) * 0.55 + rand(-0.2, 0.2) + t * 0.7; r = 2.8 + (i % 2) * 0.6 + rand(0, 0.5);
          if (fits(p.x + Math.sin(a) * r, p.z + Math.cos(a) * r)) break;
        }
      }
      o.rest = [p.x + Math.sin(a) * r, p.z + Math.cos(a) * r];
      o.face = undefined; o.bit = null;
    }
    // (You've drifted off from it, a step at a time: it comes along.)
    if (Math.hypot(o.rest[0] - p.x, o.rest[1] - p.z) > 8) { this.endBit(h); o.rest = null; return this.heel(h, dt); }
    if (o.bit) {
      o.t -= dt;
      const b = o.bit;
      if (b.to) {
        // Somewhere to walk to first, and what's done on getting there.
        const left = Math.hypot(b.to[0] - h.x, b.to[1] - h.z);
        if (left > 0.8 && h.stuckT < 2) { h.goal = { x: b.to[0], z: b.to[1], speed: b.speed, stop: 0.6 }; if (o.t <= 0) this.endBit(h); return; }
        b.to = null;
        if (b.keep) o.rest = [h.x, h.z];
        if (b.there) b.there();
      }
      if (b.who) { if (b.who.dead || b.who.foe) o.t = 0; else o.face = Math.atan2(b.who.x - h.x, b.who.z - h.z); }
      if (b.you) o.face = Math.atan2(p.x - h.x, p.z - h.z);
      if (o.t <= 0) { this.endBit(h); o.wait = rand(1.5, 6); }
    } else if ((o.wait -= dt) <= 0) this.idleBit(h, mates, open);
    if (h.sitting) { h.goal = null; return; }
    const far = Math.hypot(o.rest[0] - h.x, o.rest[1] - h.z);
    h.goal = { x: o.rest[0], z: o.rest[1], speed: far > 9 ? 9.8 : far > 3 ? 2.2 : 1.3, stop: 0.7, face: far > 1 ? undefined : o.face };
  }

  // Something of their own to do while you stand: chosen by who they are, never the same for all of you at once.
  idleBit(h, mates, open) {
    const sim = this.sim, p = sim.player, o = h.own, L = h.lean, still = this.stillT;
    const others = mates.filter((m) => m !== h && !m.dead && !m.foe && Math.hypot(m.x - h.x, m.z - h.z) < 9);
    const w = { watch: 3, you: 1.2, mate: others.length ? 2 * L.talk : 0, stroll: 2 * L.roam, scout: open && still > 6 ? L.roam : 0, emote: 2.2 * L.show + 0.6,
      sit: still > 25 && !mates.some((m) => m.sitting) ? 0.7 : 0, tune: h.luteP && still > 8 && !mates.some((m) => m.tune) ? 1.6 : 0 };
    let sum = 0;
    for (const v of Object.values(w)) sum += v;
    let r = Math.random() * sum, kind = 'watch';
    for (const [k, v] of Object.entries(w)) { r -= v; if (r <= 0) { kind = k; break; } }
    const spot = (r0, r1) => {
      for (let t = 0; t < 6; t++) {
        const a = Math.random() * 6.28, q = rand(r0, r1), x = p.x + Math.sin(a) * q, z = p.z + Math.cos(a) * q;
        const dx = x - h.x, dz = z - h.z, len = Math.hypot(dx, dz);
        if (len < 1.5 || sim.world.inside(x, z, 0.5)) continue;
        if (sim.world.clearance(h.x, h.z, dx / len, dz / len, len, 0.45) >= len - 0.05) return [x, z];
      }
      return null;
    };
    const b = o.bit = { kind };
    o.t = rand(3, 8);
    if (kind === 'watch') o.face = Math.random() < 0.6 ? Math.atan2(h.x - p.x, h.z - p.z) + rand(-0.9, 0.9) : Math.random() * 6.28;
    else if (kind === 'you') b.you = true;
    else if (kind === 'mate') {
      b.who = pick(others);
      o.t = rand(4, 9);
      // (The other turns to them too, if only standing about; and one of them does the talking.)
      const q = b.who.own;
      if (b.who.hired && q && (!q.bit || q.bit.kind === 'watch')) { q.bit = { kind: 'mate', who: h }; q.t = o.t; }
      if (Math.random() < 0.6) h.gesture_(pick(['talk', 'talk', 'laugh', 'yes', 'shrug']), rand(3, 5));
    } else if (kind === 'stroll' || kind === 'scout') {
      const far = kind === 'scout';
      b.to = far ? spot(7, 12) : spot(2.4, 6.5);
      if (!b.to) { o.bit = null; o.wait = 1; return; }
      b.speed = far ? rand(1.9, 2.6) : rand(1.2, 1.7);
      b.keep = !far;
      o.t = far ? rand(12, 18) : rand(7, 12);
      b.there = () => {
        o.t = Math.min(o.t, far ? rand(4, 7) : rand(2, 5));
        o.face = far ? Math.atan2(h.x - p.x, h.z - p.z) + rand(-0.5, 0.5) : Math.random() * 6.28;
        if (far || Math.random() < 0.4) h.gesture_(pick(far ? ['look', 'look', 'point'] : ['look', 'fold', 'warm']), rand(3, 5));
      };
    } else if (kind === 'emote') {
      o.t = rand(3.5, 6.5);
      h.gesture_(pick(['look', 'look', 'fold', 'fold', 'warm', 'proud', 'flex', 'kneel', 'yes', 'shrug']), o.t);
    } else if (kind === 'sit') {
      h.sitting = true; h.goal = null; h.play('Sitting_Idle_Loop', 1, 'full', 0.4);
      o.t = rand(14, 40);
    } else if (kind === 'tune') {
      o.t = rand(6, 10);
      h.gesture_('sing', o.t);
      h.playLute(o.t + 0.5, Math.floor(Math.random() * 3), { elem: [ELEM.ARCANE, ELEM.HEAL, ELEM.LIGHT, ELEM.FROST][h.slot % 4] });
    }
  }

  // Whatever one of yours was at on their own is dropped: you've set off, or something needs doing.
  endBit(h) {
    const o = h.own;
    if (!o?.bit) return;
    o.bit = null; o.t = 0;
    if (h.sitting) { h.sitting = false; h.stopAction(0.3); }
    if (h.gesture && WHOLE_BODY.has(h.gesture)) { h.gesture = null; h.stopAction(0.25); }
    if (h.tune) h.tune.dur = Math.min(h.tune.dur, h.tune.t + 0.3);
  }

  freeSurf(h) {
    const i = [...this.company.members].indexOf(h), p = this.sim.player, hv = Math.hypot(h.vx || 0, h.vz || 0);
    // (Headed the way they were running, or yours: begun facing anywhere else, they'd be seen carving round to it. At the
    // speed they had, gathering more from there.)
    h.surf = { free: true, i, v: Math.max(3, hv), foot: i % 2 ? 1 : -1, travel: hv > 1.5 ? Math.atan2(h.vx, h.vz) : Math.atan2(this.head[0], this.head[1]), off: 0, age: 0, hitSet: new Set() };
    h.wantsLead = false;
    h.goal = null; h.foe = null;
    if (h.gesture) { h.gesture = null; }
    this.sim.event(EV.JUMP, h.x, h.y, h.z);
  }

  // The player's way, kept for the party to follow round corners; and getting the fallen up once a fight's done.
  stepCompany(dt) {
    const sim = this.sim, p = sim.player, t = this.trail;
    below = this.company.members.size > 0 && floorAt(p.x, p.z) !== null && inChurch(p.x, p.y + 1, p.z);
    const last = t[t.length - 1];
    if (!last || Math.hypot(p.x - last[0], p.z - last[1]) > 25) { t.length = 0; t.push([p.x, p.z]); }
    else if (Math.hypot(p.x - last[0], p.z - last[1]) > 0.8) { t.push([p.x, p.z]); if (t.length > 60) t.shift(); }
    // (The way you're going, eased, and how long you've been going or standing: what the party goes by, in heel.)
    const pv = Math.hypot(p.vx || 0, p.vz || 0), hd = this.head;
    if (pv > 0.6) {
      const k = this.moveT > 0 ? 1 - Math.exp(-4 * dt) : 1;
      hd[0] += (p.vx / pv - hd[0]) * k; hd[1] += (p.vz / pv - hd[1]) * k;
      const L = Math.hypot(hd[0], hd[1]) || 1; hd[0] /= L; hd[1] /= L;
      this.moveT += dt; this.stillT = 0;
    } else {
      if (!(this.stillT > 0)) this.restYaw = this.moveT > 0 ? Math.atan2(hd[0], hd[1]) : p.yaw;
      this.stillT += dt; this.moveT = 0;
    }
    // (The pace you had: kept up a few seconds after you slow, for whoever's taking the lead as you do: heel, updateFreeSurf.)
    this.pace = pv > (this.pace || 0) ? pv : damp(this.pace || 0, pv, 0.15, dt);
    this.rideT = p.surfing ? (this.rideT || 0) + dt : 0;
    if (!this.company.members.size) return;
    this.boardLeads(dt);
    const fighting = this.companyFight().length > 0 || !!sim.warrens?.fight;
    for (const h of this.company.members) {
      if (!h.dead) continue;
      h.reviveT = fighting || p.dead ? 0 : h.reviveT + dt;
      if (h.reviveT > 4) { this.revive(h, 0.5); h.say(sim, 'hero_return'); continue; }
      // Down mid-fight: one of the rest goes to them (Dragon's Dogma's pawns do), after a moment, the nearest who isn't
      // holding the fight (the tank) or the one you're playing. The one you're playing first of all.
      if (!fighting || h.deadT < 1.5 || [...this.company.members].some((o) => o.raising === h)) continue;
      let best = null, bd = 40;
      for (const o of this.company.members) {
        if (o.dead || o.driven || o.raising || (o.role === 'tank' && this.company.members.size > 2)) continue;
        const dd = Math.hypot(o.x - h.x, o.z - h.z);
        if (dd < bd) { bd = dd; best = o; }
      }
      if (best && (h.driven || Math.random() < dt * 0.6)) { best.raising = h; best.raiseT = 0; best.say(sim, 'ally_down', h.slot); }
    }
  }

  // On the board, now and then one of yours takes the lead (updateFreeSurf): two at most, each for a while and then given
  // back. Most of all when you ease off and one comes up level with you: they ride on ahead rather than braking in behind.
  boardLeads(dt) {
    const p = this.sim.player, ux = this.head[0], uz = this.head[1];
    const riders = [...this.company.members].filter((h) => h.surf?.free && !h.dead);
    if (!riders.length) return;
    let leads = riders.filter((h) => h.surf.lead).length;
    const lead = (h) => { const s = h.surf; s.lead = { ahead: rand(5, 9), side: (s.i % 2 ? 1 : -1) * rand(2.4, 4.2), t: rand(8, 16) }; leads++; };
    for (const h of riders) {
      const s = h.surf, L = s.lead;
      if (L) { L.t -= dt; if (L.t <= 0 || !p.surfing) { s.lead = null; leads--; } continue; }
      const ahead = (h.x - p.x) * ux + (h.z - p.z) * uz;
      if (ahead < -1) s.passed = false;
      else if (ahead > 0.3 && !s.passed && s.age > 1.5) { s.passed = true; if (leads < 2 && Math.random() < 0.75) lead(h); }
    }
    this.leadCd = (this.leadCd ?? rand(4, 9)) - dt;
    if (leads >= 2 || this.leadCd > 0 || this.rideT < 3) return;
    this.leadCd = rand(7, 15);
    const free = riders.filter((h) => !h.surf.lead && h.surf.age > 2);
    const wts = free.map((h) => (LEAD_EAGER[h.person.cls] ?? 1) * (h.role === 'heal' ? 0.4 : 1));
    let r = Math.random() * wts.reduce((a, b) => a + b, 0);
    const h = free.find((_, k) => (r -= wts[k]) <= 0);
    if (h && Math.random() < 0.65) lead(h);
  }

  // Keep the town's hours with the render thread's clock (it owns the sun).
  setHour(h) { this.hour = h; }

  // Review commands from the render thread (bm.heroes in src/main.js), for staging a scene and reading what everyone's doing.
  debug(m) {
    const sim = this.sim, p = sim.player, hs = m.slot === undefined || m.slot < 0 ? this.heroes : [this.heroes[m.slot]].filter(Boolean);
    const place = (h, x, z) => { h.x = h.lastX = x; h.z = h.lastZ = z; h.y = sim.world.height(x, z); h.vx = h.vz = 0; h.goal = null; };
    switch (m.cmd) {
      case 'near': hs.forEach((h, i) => { const a = p.yaw + (i - (hs.length - 1) / 2) * Math.min(0.35, 1.7 / Math.max(1, hs.length - 1)); place(h, p.x + Math.sin(a) * (m.r || 7), p.z + Math.cos(a) * (m.r || 7)); h.yaw = h.faceYaw = Math.atan2(p.x - h.x, p.z - h.z); }); break;
      case 'at': hs.forEach((h, i) => place(h, m.x + (i % 4) * 1.6, m.z + Math.floor(i / 4) * 1.6)); break;
      case 'task': hs.forEach((h) => { if (h.party) this.disband(h.party); h.task = null; h.foe = null; if (h.sitting) { h.sitting = false; h.stopAction(0.2); } if (['hunt', 'delve', 'summit'].includes(m.kind)) this.plan(h, m.kind); }); break;
      case 'surf': hs.forEach((h, i) => { const top = THE_FALL.line[THE_FALL.line.length - 1]; place(h, top[0], top[1]); this.startSurf(h, i, hs.length > 1); }); break;
      case 'gesture': hs.forEach((h) => h.gesture_(m.name, m.seconds)); break;
      // (A bard at the lute: tune({ slot, v: 0-2, seconds }). A level for anyone: level({ slot, level }).)
      case 'tune': hs.forEach((h) => h.playLute(m.seconds ?? 6, m.v ?? 0, { elem: m.elem, rainbow: m.rainbow, bare: !!m.bare })); break;   // (bare: the hands alone, nothing thrown off the strings)
      case 'level': hs.forEach((h) => this.setLevel(h, m.level ?? 20)); break;
      case 'ready': hs.forEach((h) => { for (const q of h.skills) q.t = 0; h.gcd = 0; }); break;
      // (mute: nothing of its own accord but its ordinary blows, so one move can be looked at alone. still: not even those.)
      case 'mute': hs.forEach((h) => { for (const q of h.skills) q.t = 1e9; h.gcd = 1e9; h.orbitCd = 1e9; h.tumbleCd = 1e9; if (m.still) h.shotCd = 1e9; }); break;
      case 'face': hs.forEach((h) => { h.yaw = h.faceYaw = m.yaw ?? 0; }); break;
      // (Whatever's still in the air or on the ground from the last thing looked at, gone.)
      case 'clear': for (const z of this.zones) z.end?.(z); this.zones = []; for (const q of this.shots) q.end?.(q); this.shots = []; this.dots = []; this.timers = []; sim.casting.bursts = []; break;
      // (And the dead that were stood up for it, put well away and after no one, so none wanders off to find you.)
      case 'sweep': for (const k of sim.knights) if (k instanceof Zombie && !k.dormant && Math.hypot(k.x - p.x, k.z - p.z) < 140) { k.x += 600; k.z += 600; k.y = sim.world.height(k.x, k.z); k.aggro = false; k.heroFoe = null; k.tauntBy = null; } break;
      // (Set on whatever's nearest, to fight it as it would.)
      case 'attack': hs.forEach((h) => { const f = this.targets.filter(fightable).sort((a, b) => Math.hypot(a.x - h.x, a.z - h.z) - Math.hypot(b.x - h.x, b.z - h.z))[0]; if (f) { h.foe = f; h.hold = 0; h.shotCd = m.still ? 1e9 : 0; } }); break;
      // (Something to hit, for looking at a move: n of the plain dead up out of the ground at a point, standing, after no one.)
      case 'dummies': {
        const n = m.n || 3, near = (k) => Math.hypot(k.x - m.x, k.z - m.z);
        const pool = sim.knights.filter((k) => k instanceof Zombie && !k.opts.role && !k.opts.reserve && k.opts.model !== 'zombie_ogre' && !k.boss).sort((u, v) => near(u) - near(v)).slice(0, n);
        // (Anything else of theirs standing about is put well away, so only these are in the picture.)
        for (const k of sim.knights) if (k instanceof Zombie && !pool.includes(k) && !k.dormant && near(k) < 60) { k.x += 600; k.z += 600; k.aggro = false; }
        pool.forEach((k, i) => { const a = i * 2.4, r = i ? 1.2 + 0.4 * Math.floor((i - 1) / 3) : 0; k.raiseAt(sim, m.x + Math.sin(a) * r, m.z + Math.cos(a) * r, null, true); k.heroFoe = null; k.tauntBy = null; });
        break;
      }
      // (A clip held at a point in it, for looking a body over: pose({ slot, clip, at: 0-1 }); clip null lets go.)
      case 'pose': hs.forEach((h) => {
        const c = m.clip && h.bank.clips[m.clip];
        // (carry: held in a walk or a run as if going along, what's in the hands carried as it is on the road.)
        h.reviewMove = !!(c && m.carry);
        if (!c) { h.gesture = null; h.stopAction(0.1); return; }
        h.play(m.clip, 0, 'full', 0); h.actT = (m.at ?? 0.5) * c.dur; h.gesture = 'review'; h.gestureT = 1e9;
      }); break;
      // (One of its ordinary blows, by its place in the list: blow({ slot, i }).)
      case 'blow': hs.forEach((h) => { const f = this.targets.filter(fightable).sort((a, b) => Math.hypot(a.x - h.x, a.z - h.z) - Math.hypot(b.x - h.x, b.z - h.z))[0]; if (f) { h.foe = f; h.hold = 0; h.blow(sim, f, h.blows[(m.i || 0) % h.blows.length]); h.shotCd = 1e9; } }); break;
      case 'skill': hs.forEach((h) => { const f = this.targets.filter(fightable).sort((a, b) => Math.hypot(a.x - h.x, a.z - h.z) - Math.hypot(b.x - h.x, b.z - h.z))[0]; if (f) { h.foe = f; h.skill(sim, m.key, f); } }); break;
      // A staged fight: the nearest living monster (of kind m.mob, if given) to the player, with these heroes around it.
      case 'fight': {
        const f = this.targets.filter((t) => fightable(t) && !t.dead && (!m.mob || mobKind(t) === m.mob)).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
        if (!f) break;
        hs.forEach((h, i) => { const a = (i / hs.length) * Math.PI * 2; place(h, f.x + Math.sin(a) * (m.r || 7), f.z + Math.cos(a) * (m.r || 7)); h.hold = 0; h.foe = f; h.yaw = h.faceYaw = Math.atan2(f.x - h.x, f.z - h.z); });
        break;
      }
      case 'freeze': hs.forEach((h) => { h.hold = m.seconds ?? 1e9; h.holdFace = m.face; }); break;
      // (For staging a fight in the open for a screenshot: the nearest standing dead brought to a point.)
      case 'pull': {
        // (rise: up out of the ground there instead, the way they come into the world. Calm: no one to go after.)
        const n = m.n || 1;
        const z = m.rise ? [] : sim.knights.filter((k) => k instanceof Zombie && fightable(k) && !k.crawling).sort((u, v) => Math.hypot(u.x - p.x, u.z - p.z) - Math.hypot(v.x - p.x, v.z - p.z)).slice(0, n);
        z.forEach((k, i) => { k.x = m.x + (i % 3) * 1.6; k.z = m.z + Math.floor(i / 3) * 1.6; k.y = sim.world.height(k.x, k.z); });
        sim.knights.filter((k) => k instanceof Zombie && k.dormant && !k.opts.role && !k.opts.reserve && k.opts.model !== 'zombie_ogre').slice(0, n - z.length)
          .forEach((k, j) => { const i = z.length + j; k.raiseAt(sim, m.x + (i % 3) * 1.6, m.z + Math.floor(i / 3) * 1.6, null, !!m.calm); });
        break;
      }
      case 'undead': self.postMessage({ type: 'heroState', id: m.id, heroes: [], undead: sim.knights.filter((k) => k instanceof Zombie).map((k) => ({ id: k.id, model: k.opts.model, role: k.opts.role || null, x: +k.x.toFixed(1), z: +k.z.toFixed(1), sink: +k.sink.toFixed(2), state: k.state, dead: k.dead, dormant: k.dormant, grave: k.opts.grave || null, up: k.graveUp, aggro: k.aggro, clip: k.clip, hostile: k.hostile, hp: Math.round(k.hp), owned: !!k.owner, y: +k.y.toFixed(1) })), others: sim.knights.filter((k) => !(k instanceof Zombie)).map((k) => ({ id: k.id, kind: k.kind, name: k.opts?.name || k.constructor.name, x: +k.x.toFixed(0), z: +k.z.toFixed(0) })) }); break;
      case 'dump': self.postMessage({ type: 'heroState', id: m.id, heroes: this.heroes.map((h) => ({ slot: h.slot, name: h.person.name, cls: h.person.cls, x: +h.x.toFixed(2), y: +h.y.toFixed(2), z: +h.z.toFixed(2), yaw: +h.yaw.toFixed(2), hp: Math.round(h.hp), task: h.task?.kind || null, there: !!h.task?.there, party: h.party?.id ?? null, foe: h.foe ? mobKind(h.foe) : null, foeAt: h.foe ? [+h.foe.x.toFixed(1), +(h.foe.y || 0).toFixed(1), +h.foe.z.toFixed(1)] : null, dead: h.dead, below: h.below > 0, surf: !!h.surf, kills: h.kills, bag: h.bag, level: h.person.level, near: Math.round(h.near || 0), action: h.action?.name || null, goal: h.goal ? [Math.round(h.goal.x), Math.round(h.goal.z)] : null, leg: h.task?.leg ?? null, legs: h.task?.path?.length ?? null, tt: Math.round(h.task?.t || 0), place: h.task?.place?.id || null, spd: +Math.hypot(h.vx || 0, h.vz || 0).toFixed(1), sv: h.surf ? +h.surf.v.toFixed(1) : null, av: h.surf ? +(h.surf.avoid || 0).toFixed(2) : null, lead: h.surf?.lead ? 1 : 0, stuck: +(h.stuckT || 0).toFixed(1), follow: h.party?.leader && h.party.leader !== h ? h.party.leader.slot : null, hired: !!h.hired, own: h.own?.lead ? 'lead' : h.own?.bit?.kind || null, gesture: h.gesture || null, walk: h.walkWith?.mode || null, hold: +Math.max(0, h.hold).toFixed(1), sit: h.sitting, leaps: h.leaps, guard: h.guardT > 0, iframes: h.iframesT > 0, charge: !!h.charge, jump: !!h.jump, flight: h.flight?.length || 0, stow: +h.stow.toFixed(2), calm: Math.round(h.calmT), busy: [h.foe && 'foe', h.swing && 'swing', h.tossing && 'toss', h.point && 'point', h.flight && 'flight', h.aim && h.aim !== h.heldAim && 'aim', h.bowW > 0.01 && 'bow', h.shieldTarget > 0 && 'shield', h.tune && 'tune', h.luteW > 0.01 && 'lute', h.onArmed && 'armedGround'].filter(Boolean).join(',') })), zones: this.zones.map((z) => z.kind), shots: this.shots.map((q) => q.kind + (q.rain ? ':rain' : q.up ? ':up' : '')), dots: this.dots.length }); break;
      default: break;
    }
  }
}

// (What src/sim/heroskills.js needs of this file, handed over once both are loaded.)
install({ fightable, radiusOf, Zombie, Caster, Gravehart, Knight, LEAPS, LINE_SKILLS });
