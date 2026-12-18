// The townsfolk living their days. Each person runs the block of their day they're in (src/folk/days.js) as a little
// script: a generator that walks them somewhere, sits them down, has them work or eat or sleep, and winds itself down
// (stands them up, puts the tools away) when the hour for the next block comes. Scripts yield once a frame.
//
// What they say and who they say it to is src/folk/talk.js's: it holds people where they stand, turns their heads and lays
// gestures over whatever they're doing. Nothing here allocates per frame but paths and scripts.
import { FolkPose } from './rig.js';
import { PEOPLE, isChild } from './people.js';
import { PLACES, ROUND, T_CLEAR, wearsT } from './town.js';
import { DAYS, WORK, WORK_OF, LEISURE } from './days.js';
import { RACK, SMITH_CLIPS, STATIONS, inYard, newKitState, pumpAt } from './smithy.js';
import { AXE_SAID } from './lines/smithy.js';
import { CHATTER, LINES as CROWD_LINES, MEETS, loadSays, nearCity } from './lines/phobos.js';
import { questUp } from './questcrowd.js';
import { PHOBOS } from '../core/phobos-data.js';
import { CITY, cityIn } from '../core/east.js';
import { phobosLanes, phobosStalls } from '../core/phobos-build.js';
// (Baked from the houses' plans, tools/homes/bake-beds.mjs: this thread never lays out the city's houses.)
import { bakedBed } from './phobos-beds.js';

const TAU = Math.PI * 2;
export const wrapAngle = (a) => a - TAU * Math.floor((a + Math.PI) / TAU);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (x) => x * x * (3 - 2 * x);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// What someone's doing, for the UI and the talk (F.BUSY in src/folk/layout.js).
export const ACT = { IDLE: 0, WALK: 1, SLEEP: 2, SIT: 3, WORK: 4, SHOP: 5, EAT: 6, COOK: 7, GATHER: 8, PLAY: 9, PERFORM: 10, INN: 11, FLEE: 12, HIDE: 13, PATROL: 14, LESSON: 15 };

// The children's games: what each plays, turn about.
const GAMES = ['tag', 'knight', 'circle', 'tag', 'throw', 'knight'];
const STAGE_SONGS = ['sing_1', 'sing_2', 'sing_3', 'sing_4'];
const DANCES = ['dance_1', 'dance_2', 'dance_3', 'dance_4', 'dance_6'];

export class Folk {
  constructor(p, i, life) {
    this.p = p; this.i = i; this.id = p.id; this.life = life;
    this.child = isChild(p);
    this.posted = p.post || null;   // [x, z, y?]: stood out in the land, not one of the town's (people.js POSTED)
    this.crowd = !!p.crowd;          // one of Phobos's street crowd (people.js CROWD): roam, below
    this.road = !!p.road;            // one of the folk on the roads (src/folk/road-folk.js): onRoad, below
    this.parked = this.crowd || this.road;   // (the crowd's, while you're not in the city, and the road's, off it: not drawn, not posed or moved)
    this.trip = null;                // the road's: what they're set down on it for (Life.roadJob)
    this.rig = null; this.pose = null;
    this.x = 0; this.y = 0; this.z = 0; this.yaw = 0; this.level = 0;
    this.posture = 'stand';
    this.act = ACT.IDLE;
    this.cur = null; this.key = '';
    this.task = null;
    this.rng = mulberry((hash(p.id) * 4294967296) >>> 0);
    this.dt = 0;
    this.hold = 0;            // > 0 while someone's talking to them: they stop and stand where they are
    this.kit = null;          // the smith: what's in his hands and what he's at (forge, below; newKitState in src/folk/smithy.js)
    this.look = null;         // [x, y, z] they're looking at, or null
    this.face = null;         // a yaw the talk wants them to turn to, standing
    this.alarm = false;       // running from something
    this.woken = false;
    this.asleep = false;
    this.snap = false;        // placing them straight where they'd be (at boot, after a sleep)
    this.speed = p.speed || 1;
    this.walkClip = p.walk || 'walk';
    this.house = -1;          // the village house they're in, or -1 outdoors
    this.home = null;         // their house (src/folk/town.js)
    this.bed = null;          // { bed, side } or { pallet }
    this.radius = this.child ? 0.22 : 0.3;
    this.moving = 0;          // their speed over the ground just now
    this.seat = null;
    this.gestUntil = 0; this.layerUntil = 0; this.idling = null;
    this.wait = 0;            // seconds they've stood blocked on a walk
    this.carrying = false;
  }

  get clock() { return this.life.clock; }

  play(name, o) { this.pose.play(name, o); }
  get done() { return this.pose.done; }
  get clipT() { return this.pose.time; }

  layer(name, o) {
    this.pose.layer(name, o);
    this.layerUntil = name ? this.clock + (o?.dur ?? this.life.clips.clips[name].dur) : 0;
  }

  // A gesture from the talk: the whole body if they're standing about, the top half over anything else.
  gesture(name) {
    // (Phobos's street crowd: the talk's gestures from the chest up, at two thirds, over how they're standing; and none that
    // puts the hands to the face or wants another body to do it to, which went through faces and coats. The owner,
    // 2026-11-20: 'fix their awful looking animations'.)
    if (this.crowd) {
      const c = this.life.clips.clips[CROWD_SOFT[name] || name] || this.life.clips.clips.talk;
      this.layer(c.name, { from: 'Spine2', weight: 0.65, fade: 0.45, dur: Math.min(c.loop ? 3.2 : c.dur, 5) });
      return;
    }
    const c = this.life.clips.clips[name] || this.life.clips.clips.talk;
    const dur = Math.min(c.loop ? 3.2 : c.dur, 6);
    if (this.posture === 'stand' && this.idling && !this.moving) {
      this.play(c.name, { fade: 0.35 });
      this.gestUntil = this.clock + dur;
    } else {
      this.layer(c.name, { from: this.posture === 'stand' ? 'Spine2' : 'Spine2', weight: this.posture === 'stand' ? 0.85 : 0.7, fade: 0.35, dur });
    }
  }

  // Still in the block that script was started for?
  alive(key) { return this.key === key && !this.alarm; }
}

// What the crowd does for a gesture of the talk's it shouldn't: hands to the mouth or the eyes, a hug or a dance at nobody.
const CROWD_SOFT = { afraid: 'look_around', scared: 'look_around', scared_2: 'look_around', frightened: 'look_around', sob: 'depressed', cry: 'depressed', hug: 'agree', heart: 'nod', flip: 'cheer', dance_1: 'wave', dance_2: 'wave', dance_3: 'wave', laugh_2: 'laugh', rant: 'complain', angry_3: 'angry' };

export class Life {
  // ground: src/folk/ground.js; town: src/folk/town.js; clips: FolkClips; emit(event) tells the main thread things (doors).
  constructor({ ground, town, clips, emit = () => {}, people = PEOPLE }) {
    this.ground = ground; this.town = town; this.clips = clips; this.emit = emit;
    this.clock = 0;
    this.hour = 8; this.day = 0;
    this.player = [0, 0, 0];
    this.dangers = [];
    this.folk = people.map((p, i) => new Folk(p, i, this));
    this.byId = Object.fromEntries(this.folk.map((f) => [f.id, f]));
    this.townPart = ground.part(0, -1.5, 4);
    this.doors = new Map();      // door id -> Set of folk using it
    this.groups = new Map();     // place id -> { members: [] } (gathering, play, lesson)
    this.games = new Map();      // play place -> the game under way
    this.inn = town.house('inn');
    this.stage = this.findStage(this.inn);
    for (const me of this.folk) me.home = me.posted || me.crowd || me.road ? null : town.house(me.p.home);
    this.crowd = this.folk.filter((me) => me.crowd);
    this.crowd.forEach((me, k) => { me.crowdK = k; });
    this.crowdCap = this.crowd.length;   // (fewer on a phone: the worker's boot sets it)
    this.inCity = false;
    this.markReach();
    this.assignBeds();
  }

  setRig(i, rig) {
    const me = this.folk[i];
    me.rig = rig;
    me.pose = new FolkPose(rig);
    // How they sit and lie, measured off the pose: how far their hips sit behind and above where they stand.
    const tmp = new Float32Array((rig.count + 4) * 8), hips = [0, 0, 0];
    me.pose.play('sit_idle', { fade: 0 });
    me.pose.solve(0, 0, 0, 0, tmp, 0);
    me.pose.at(rig.hips, hips);
    const pelvis = 0.11 * rig.hipsHeight / 0.965;
    me.sitBack = -hips[2];
    me.seatDrop = hips[1] - pelvis;
    me.pose.play(rig.clips.clips[me.walkClip] ? 'idle' : 'idle', { fade: 0 });
    me.stride = {};
    for (const n of [me.walkClip, 'walk', 'walk_carry', 'jog', 'run', 'flee', 'crouch_walk']) me.stride[n] = rig.stride(rig.clip(n));
  }

  get ready() { return this.folk.every((f) => f.pose); }

  // Which seats can be got to from the town without going through a wall (the hips sit about this far in front of the
  // seat's middle, standing: a body's own measure comes later), and so which can be offered.
  markReach() {
    const G = this.ground;
    // (Upstairs, it's the floor the stair comes up on that counts: a sliver of floor behind a bed is free ground, but on its own.)
    const ok = (x, z, level, h) => {
      const part = level ? this.upPart(h, x, z) : this.townPart;
      return !!part && !!G.reach(level, part, x, z, G.heightFor(x, z, level ? 9 : 0.5), 1.2);
    };
    for (const h of this.town.houses) {
      for (const st of h.seats) st.ok = ok(st.x + Math.sin(st.yaw) * 0.3, st.z + Math.cos(st.yaw) * 0.3, st.level, h);
      if (h.hearth) h.hearth.ok = ok(h.hearth.x, h.hearth.z, 0, h);
      if (h.oven) h.oven.ok = ok(h.oven.x, h.oven.z, 0, h);
      // A bed is got into from the edge of it: either will do.
      for (const b of h.beds) {
        const foot = Math.atan2(b.dir[0], b.dir[1]), rx = -Math.cos(foot), rz = Math.sin(foot), e = b.width / 2 - 0.2 + 0.3;
        b.ok = [1, -1].some((s) => ok(b.x + rx * e * s, b.z + rz * e * s, b.level, h));
      }
    }
  }

  // The part of the walk grid a house's upstairs floor is on: where its stair comes up (or, with no stair known, wherever x, z is).
  upPart(h, x, z) {
    const G = this.ground;
    const head = h && h.stair >= 0 && h.route[h.stair + 1];
    return (head && G.part(1, ...head)) || G.part(1, x, z) || G.part(1, ...(G.nearestFree(1, x, z, 1.5) || [x, z]));
  }

  // ---- the day ----

  // The blocks of someone's day d: { key, at, to, kind }, in order, starting at midnight.
  plan(me, d) {
    const p = me.p, tpl = DAYS[p.job] || DAYS.farmer;
    const rest = d % 7 === 6;
    const out = [];
    for (let k = 0; k < tpl.length; k++) {
      let [at, kind] = tpl[k];
      if (at > 0) at += (hash(`${p.id}:${d}:${k}`) - 0.5) * (me.child ? 0.3 : 0.5);
      if (kind === 'lesson' && rest) kind = 'play';
      if (kind === 'help') kind = me.child && (p.work || this.parentWork(me)) && hash(`${p.id}${d}h`) < 0.5 ? 'help' : 'play';
      if (kind === 'leisure') kind = this.leisure(me, d);
      if (kind === 'stall' && !p.stall) kind = 'work';
      // The inn's children dance to Nell's songs of an evening.
      if (kind === 'play' && at >= 18 && p.home === 'inn') kind = 'perform';
      out.push({ key: `${d}:${k}`, at, kind });
    }
    for (let k = 0; k < out.length; k++) out[k].to = k + 1 < out.length ? out[k + 1].at : 24;
    return out;
  }

  leisure(me, d) {
    const p = me.p;
    const kids = this.folk.some((o) => o.child && o.home === me.home && o !== me);
    const list = p.leisure || (['lady', 'lord', 'reeve'].includes(p.job) ? LEISURE.gentry : kids && p.sex === 'f' ? LEISURE.parent : LEISURE.default);
    return list[Math.floor(hash(`${p.id}:${d}:eve`) * list.length)];
  }

  parentWork(me) {
    const parent = this.folk.find((o) => !o.child && o.home === me.home && (o.p.work || WORK_OF[o.id]));
    return parent ? WORK_OF[parent.id] || parent.p.work : null;
  }

  // The block at an hour, with a block that runs over midnight keeping last night's key.
  blockAt(me, hour, day) {
    if (me.planDay !== day) {
      me.planDay = day;
      me.today = this.plan(me, day);
      const y = this.plan(me, day - 1), last = y[y.length - 1];
      if (me.today[0].kind === last.kind) me.today[0].key = last.key;
    }
    const t = me.today;
    for (let k = t.length - 1; k >= 0; k--) if (hour >= t[k].at) return t[k];
    return t[0];
  }

  // ---- the frame ----

  // world: { hour, day, player: [x, y, z], dangers: [[x, z], ...] }
  update(dt, world) {
    if (!this.ready) return;
    const first = !this.started;
    this.hour = world.hour; this.day = world.day;
    this.player = world.player;
    this.dangers = world.dangers || [];
    // (In City State Phobos, inside its wall: the street crowd's up. The way you face, for where they turn up.)
    this.inCity = cityIn(world.player[0], world.player[2]) < 1;
    // (The crowd's own words, read in as you come toward the city: src/folk/lines/phobos.js loadSays.)
    if (nearCity(world.player[0])) loadSays().catch(() => {});
    this.yaw = world.yaw ?? this.yaw ?? 0;
    // (Most of the crowd to set down at once, as when you come into the city or are put down in it: a cut, so anywhere round
    // you will do, in sight or not. One or two at a time, as you walk on: out of sight.)
    let away = 0;
    for (const me of this.crowd) if (me.abed) continue; else if (me.parked ? this.inCity && crowdOn(me, this) && !(me.p.area && farFrom(me.p.area, world.player)) : !me.p.area && Math.hypot(me.x - world.player[0], me.z - world.player[2]) > RECALL) away++;
    this.burst = away >= 6;
    this.clock += dt;
    if (first || this.jumped(world)) this.place();
    this.started = true;
    // (Phobos's stalls near you, kept: a keeper behind each counter. Once a second.)
    if ((this.stallsAt = (this.stallsAt ?? 0) - dt) <= 0) { this.stallsAt = 1; this.manStalls(); }
    for (const me of this.folk) {
      me.dt = dt;
      const b = this.blockAt(me, this.hour, this.day);
      if (!me.cur || b.key !== me.key) { me.cur = b; me.key = b.key; me.keyAt = this.clock; }
      this.fright(me);
      if (me.posted) this.attend(me);
      // (One of Phobos's crowd left far behind (or one who lives in a district, when you've gone far from it: AREA_REACH), or the player gone out of the city: what they were at is dropped, and roam
      // starts again, setting them down near the player or parking them.)
      if (me.crowd && !me.parked && !me.abed && !me.stall && (!this.inCity || (me.p.area ? farFrom(me.p.area, this.player) : Math.hypot(me.x - this.player[0], me.z - this.player[2]) > RECALL))) { me.task?.return(); me.task = null; me.taskDone = true; }
      // (One of the road's folk left far behind you, or you gone from them by a portal or a seal: parked, wherever they were.)
      if (me.trip && Math.hypot(me.x - this.player[0], me.z - this.player[2]) > ROAD_LEAVE) { this.roadLeft(me); me.task?.return(); me.task = null; me.taskDone = true; }
      // (A script that won't wind down when its hour's up is stopped.)
      if (!me.task || me.taskKey !== me.key && (me.taskDone || this.clock - me.keyAt > 45)) this.start(me);
      const r = me.task.next();
      if (r.done) { me.taskDone = true; if (me.taskKey === me.key && !me.alarm) me.task = idleUntilNext(me); }
      this.tick(me, dt);
    }
    this.spread(dt);
  }

  // Nobody stood inside anybody. Two scripts can send two people to the one spot (a shared work place, the middle of a game,
  // the spot inside the door), and nothing else keeps them apart: anyone on their feet within a body's width of another is eased
  // off them, a little a frame, onto free ground.
  spread(dt) {
    // How close two can stand: 0.55 m for two grown, 0.45 m for two children (each one's half of it, their reach in a crowd).
    const G = this.ground, f = this.folk, half = (m) => (m.child ? 0.225 : 0.275);
    // (Onto free ground; or, for one already stood on a cell the grid calls blocked, as at a table's side or a barrel, off it by
    // as little as the walls and furniture let them, the way their walking is.)
    const ease = (m, dx, dz) => {
      const out = [m.x + dx, m.y, m.z + dz];
      if (!G.free(m.level, out[0], out[2])) {
        if (G.free(m.level, m.x, m.z)) return;
        G.resolve(out, m.radius * 0.8, m.y + 0.05);
        if (Math.hypot(out[0] - m.x, out[2] - m.z) > 0.1) return;
      }
      m.x = out[0]; m.z = out[2]; m.y = G.heightFor(m.x, m.z, m.y);
    };
    for (let a = 0; a < f.length; a++) {
      const p = f[a];
      if (p.posture !== 'stand') continue;
      for (let b = a + 1; b < f.length; b++) {
        const q = f[b];
        if (q.posture !== 'stand' || q.level !== p.level || Math.abs(q.y - p.y) > 1) continue;
        const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz), MIN = half(p) + half(q);
        if (d >= MIN) continue;
        // (One walking past one stood still: the one stood still makes way, the walker's on a path. Two walking: their own business.)
        const mp = (p.moving || 0) > 0.05, mq = (q.moving || 0) > 0.05;
        if (mp && mq) continue;
        const wp = mp ? 0 : mq ? 1 : 0.5, wq = 1 - wp;
        // (Stood on the very same spot: apart along a way of their own, so a crowd of them fans out.)
        const ux = d > 1e-4 ? dx / d : Math.sin(b * 2.39), uz = d > 1e-4 ? dz / d : Math.cos(b * 2.39);
        const step = Math.min(MIN - d, 1.2 * dt);
        if (wp) ease(p, -ux * step * wp, -uz * step * wp);
        if (wq) ease(q, ux * step * wq, uz * step * wq);
      }
    }
  }

  // Phobos's stalls (src/core/phobos-build.js phobosStalls), kept by the crowd: every one within KEEP_NEAR of you that has
  // none gets a keeper behind its counter, the nearest first, up to a share of the crowd (keepCap); one you've left KEEP_LET
  // behind is let go, and its keeper goes back to the streets. A keeper is one of the crowd who's parked or out of your
  // sight, set down behind the counter where they stand facing out over it (keepStall). A trade's people before the rest,
  // their own district's before another's, and never someone a quest wants, a child, or one abed. (The owner: "make sure
  // the vendor stalls have vendors in them". A phone has only the King's Mile's: Chainmarket's aren't built on one.)
  manStalls() {
    const list = this.stalls ||= phobosStalls().filter((q) => !(this.lean && q.market)).map((q) => ({ ...q, keeper: null }));
    const [px, , pz] = this.player;
    let manned = 0;
    for (const q of list) {
      q.d = Math.hypot(q.x - px, q.z - pz);
      const k = q.keeper;
      if (!k) continue;
      if (!this.inCity || q.d > KEEP_LET || k.stall !== q || k.abed || abedNow(k, this.hour) || k.crowdK >= this.crowdCap) this.unkeep(q);
      else manned++;
    }
    if (!this.inCity) return;
    const cap = Math.max(2, Math.min(KEEP_MAX, Math.floor(this.crowdCap * 0.3)));
    if (manned >= cap) return;
    for (const q of list.filter((o) => !o.keeper && o.d < KEEP_NEAR).sort((a, b) => a.d - b.d)) {
      if (manned >= cap) break;
      const me = this.keeperFor(q);
      if (!me) break;
      q.keeper = me; me.stall = q; manned++;
      me.task?.return(); me.task = null; me.taskDone = true;
    }
  }

  unkeep(q) {
    const me = q.keeper;
    q.keeper = null;
    if (!me || me.stall !== q) return;
    // (Back to the streets: set down again on a lane, out of sight, as anyone of the crowd is.)
    me.stall = null; me.parked = true; me.moving = 0;
    me.task?.return(); me.task = null; me.taskDone = true;
  }

  keeperFor(q) {
    // (Who's up and about near it, so two on the one body aren't set side by side.)
    const near = this.crowd.filter((o) => !o.parked && Math.hypot(o.x - q.x, o.z - q.z) < 30);
    let best = null, bs = -Infinity;
    for (const me of this.crowd) {
      if (me.stall || me.abed || me.child || me.crowdK >= this.crowdCap || me.inScene || me.talking || me.pairWith || QUEST_AWAKE.has(me.id) || abedNow(me, this.hour)) continue;
      if (!me.parked && me.seen) continue;
      let sc = (KEEPS.has(me.p.kind) ? 2 : 0) + (me.p.area === q.district ? 3 : 0) + me.rng() * 0.5;
      if (near.some((o) => o !== me && kin(me, o))) sc -= 4;
      if (sc > bs) { bs = sc; best = me; }
    }
    return best;
  }

  jumped(world) {
    // A sleep at the inn, or the clock set by hand: everyone straight to where they'd be.
    if (this.lastHour === undefined) { this.lastHour = world.hour; this.lastDay = world.day; return false; }
    const dh = (world.day - this.lastDay) * 24 + world.hour - this.lastHour;
    this.lastHour = world.hour; this.lastDay = world.day;
    return dh > 0.75 || dh < -0.01;
  }

  start(me) {
    if (me.task && !me.taskDone) me.task.return();
    me.taskKey = me.key; me.taskDone = false;
    me.task = me.alarm ? flee(me) : live(me, me.cur);
  }

  // Everyone straight into the middle of what they'd be doing.
  place() {
    for (const me of this.folk) if (me.task && !me.taskDone) { me.task.return(); me.taskDone = true; }
    // (Emptied before they're placed, not after: a gathering's ring is laid out by who's in it, and emptied after, all of them
    // stood on the one spot.)
    for (const g of this.groups.values()) g.members.length = 0;
    for (const me of this.folk) {
      for (const s of [...this.town.claims.keys()]) this.town.release(s, me.id);
      me.task = null; me.taskDone = true;
      me.posture = 'stand'; me.alarm = false; me.hold = 0; me.carrying = false;
      if (me.kit) Object.assign(me.kit, newKitState());
      if (me.pose) me.pose.restTo = me.pose.rest = 0;
      const b = this.blockAt(me, this.hour, this.day);
      me.cur = b; me.key = b.key;
      // Start where they live, then let the script put them where it would have got them to.
      // (Or, posted out in the land, at their post.)
      [me.x, me.z] = me.posted || (me.crowd ? [me.x || CITY.x, me.z || CITY.z] : me.road ? [me.x, me.z] : me.home.inside); me.level = 0; me.y = this.ground.heightFor(me.x, me.z, 0.5);
      me.snap = true;
      this.start(me);
      for (let k = 0; k < 4 && me.snap; k++) me.task.next();
      me.snap = false;
    }
  }

  // Anything hunting in reach of town sends them running indoors.
  fright(me) {
    if (me.posted || me.crowd || me.road) return;
    let near = false;
    for (const [dx, dz] of this.dangers) if (Math.hypot(dx - me.x, dz - me.z) < 22) { near = true; break; }
    if (near && !me.alarm && me.house < 0) { me.alarm = true; me.calm = 0; me.task?.return(); me.taskDone = true; me.task = null; this.start(me); }
    if (me.alarm && !near) {
      me.calm = (me.calm || 0) + me.dt;
      if (me.calm > 25) { me.alarm = false; me.task?.return(); me.task = null; me.taskDone = true; this.start(me); }
    }
  }

  // Someone at a post out in the land: eyes on the player once they're near, the body round to them when they're close, and
  // back to the way they were looking when they've gone. (The talk has its own say while a word's being had: talk.js.)
  attend(me) {
    if (me.talking || me.lookUntil) return;
    const [px, py, pz] = this.player, d = Math.hypot(px - me.x, pz - me.z);
    me.look = d < 10 && Math.abs(py - me.y) < 4 ? [px, py + 1.55, pz] : null;
    me.face = d < 4.5 ? Math.atan2(px - me.x, pz - me.z) : me.p.face ?? null;
  }

  // The pose, the head, which house they're in.
  tick(me, dt) {
    const pose = me.pose;
    if (me.layerUntil && this.clock > me.layerUntil) { pose.layer(null, { fade: 0.4 }); me.layerUntil = 0; }
    if (me.kit) { smithHands(me); axeAnswers(me); }
    if (me.look) {
      const dx = me.look[0] - me.x, dz = me.look[2] - me.z, d = Math.hypot(dx, dz);
      const eye = me.y + me.rig.headTop * (me.posture === 'sit' ? 0.72 : 0.93);
      pose.wantYaw = clamp(wrapAngle(Math.atan2(dx, dz) - me.yaw), -1.15, 1.15);
      pose.wantPitch = clamp(Math.atan2(me.look[1] - eye, Math.max(d, 0.3)), -0.55, 0.45);
      if (Math.abs(wrapAngle(Math.atan2(dx, dz) - me.yaw)) > 1.9) pose.wantYaw = 0;
    } else if (me.reading) { pose.wantYaw = 0; pose.wantPitch = -0.42; } else { pose.wantYaw = 0; pose.wantPitch = me.asleep ? 0 : 0; }
    // Standing for a talk: turn the body to them, unhurried.
    if (me.face !== null && me.posture === 'stand' && !me.moving) {
      const d = wrapAngle(me.face - me.yaw);
      me.yaw += clamp(d, -2.4 * dt, 2.4 * dt);
    }
    pose.step(dt);
    const g = this.ground.houseAt(me.x, me.z);
    me.house = g > 0 ? g - 1 : -1;
  }

  // ---- getting about ----

  // The legs of a walk from where they are to (tx, tz) on a level: each { pts, level, stair }.
  route(me, tx, tz, tl = 0) {
    const G = this.ground, legs = [];
    let x = me.x, z = me.z, l = me.level;
    const tHouse = this.town.houses[G.houseAt(tx, tz) - 1];
    if (l === 1) {
      const h = this.town.houses[G.houseAt(x, z) - 1];
      if (h && h.stair >= 0 && (tl === 0 || h !== tHouse)) {
        const foot = h.route[h.stair], head = h.route[h.stair + 1];
        const up = G.find(1, x, z, head[0], head[1]);
        if (!up) return null;
        legs.push({ pts: up, level: 1 }, { pts: [head, foot], level: 0, stair: true });
        [x, z] = foot; l = 0;
      } else if (!h) l = 0;
    }
    if (tl === 1 && tHouse && tHouse.stair >= 0) {
      if (l === 0) {
        const foot = tHouse.route[tHouse.stair], head = tHouse.route[tHouse.stair + 1];
        const w = G.find(0, x, z, foot[0], foot[1]);
        if (!w) return null;
        legs.push({ pts: w, level: 0 }, { pts: [foot, head], level: 1, stair: true });
        [x, z] = head;
      }
      const w = G.find(1, x, z, tx, tz);
      if (!w) return null;
      legs.push({ pts: w, level: 1 });
    } else {
      const w = G.find(0, x, z, tx, tz);
      if (!w) return null;
      legs.push({ pts: w, level: 0 });
    }
    // The doors each ground leg goes through.
    for (const leg of legs) {
      leg.doors = [];
      if (leg.level !== 0 || leg.stair) continue;
      for (const h of this.town.houses) {
        if (h.doorId === null) continue;
        const [dx, dz] = h.door;
        for (let k = 0; k + 1 < leg.pts.length; k++) {
          const [ax, az] = leg.pts[k], [bx, bz] = leg.pts[k + 1];
          const ux = bx - ax, uz = bz - az, L2 = ux * ux + uz * uz || 1;
          const t = clamp(((dx - ax) * ux + (dz - az) * uz) / L2, 0, 1);
          if (Math.hypot(ax + ux * t - dx, az + uz * t - dz) < 0.8) { leg.doors.push({ id: h.doorId, at: h.door, open: false, passed: false }); break; }
        }
      }
    }
    return legs;
  }

  door(id, who, open) {
    let s = this.doors.get(id);
    if (!s) this.doors.set(id, s = new Set());
    if (open) { if (!s.size) this.emit({ type: 'door', id, open: true }); s.add(who); } else if (s.delete(who) && !s.size) this.emit({ type: 'door', id, open: false });
  }

  // Who's near them, ahead, for stepping round.
  // ---- the folk on the roads (onRoad, below; src/ui/roadfolk.js sends these) ----
  // { op: 'walk', id, n, pts: [[x, z], ...], rest (s) } some of them set down at the road's first point, to walk it;
  // { op: 'fix', id, n, x, z } some of them at a spot on the road with something at them;
  // { op: 'state', id, state: 'scared' | 'saved' | 'fled' | 'hurt', dir (a yaw away from it, fled), away (the road on, saved) };
  // { op: 'foe', id, x, z } what's at them now; { op: 'end', id } (no id: all of them) done with, parked once out of sight.
  // Who was set down is told back (an event, road: { id, who: [folk index, ...] }), and when the last of them is parked (roadDone).
  roadJob(m) {
    if (m.op === 'walk' || m.op === 'fix') {
      const free = this.folk.filter((me) => me.road && !me.trip && me.pose && me.parked);
      const who = [];
      for (let k = Math.min(m.n | 0, free.length); k > 0; k--) who.push(free.splice(Math.floor(Math.random() * free.length), 1)[0]);
      const T = { id: m.id, kind: m.op, pts: m.pts, state: 'scared', hit: 0, over: false, away: null, dir: null, foe: null, n: who.length };
      const P = m.pts, a = P && P.length > 1 ? Math.atan2(P[1][0] - P[0][0], P[1][1] - P[0][1]) : 0;
      // (Together at the slowest one's pace: so many metres a second, each body's stride its own.)
      const gait = (me) => me.stride?.[me.walkClip] || 1.2, slow = Math.min(...who.map((me) => gait(me) * (me.p.speed || 1)));
      who.forEach((me, k) => {
        me.speed = slow / gait(me);
        me.trip = T; me.parked = false; me.tripK = 1; me.hitSeen = 0;
        me.tripSide = (k - (who.length - 1) / 2) * 1.4;
        me.restLeft = m.rest ? m.rest * (0.85 + me.rng() * 0.3) : 0;
        if (m.op === 'walk') {
          // (Side by side, the second a stride behind the first.)
          const [x, z] = besideRoad(P, 0, me.tripSide), back = (k % 2) * 1.1;
          me.x = x - Math.sin(a) * back; me.z = z - Math.cos(a) * back; me.yaw = a;
        } else {
          // (Huddled round the spot, facing out.)
          const t = (k / Math.max(1, who.length)) * 6.283 + me.rng() * 0.8, r = 0.9 + me.rng() * 0.7;
          me.tripAt = [m.x + Math.sin(t) * r, m.z + Math.cos(t) * r];
          [me.x, me.z] = me.tripAt; me.yaw = t;
        }
        me.y = this.ground.landHeight(me.x, me.z); me.level = 0;
        me.posture = 'stand'; me.hold = 0; me.talking = false; me.face = null; me.look = null; me.moving = 0;
        if (me.pose) { me.pose.restTo = me.pose.rest = 0; me.play('idle', { fade: 0 }); }
        me.posedAt = -1;
        me.task?.return(); me.task = null; me.taskDone = true;
      });
      this.emit({ type: 'road', id: m.id, who: who.map((me) => me.i) });
      if (!who.length) this.emit({ type: 'roadDone', id: m.id });
      return who;
    }
    for (const me of this.folk) {
      const T = me.trip;
      if (!T || (m.id !== undefined && T.id !== m.id)) continue;
      if (m.op === 'end') T.over = true;
      else if (m.op === 'foe') T.foe = [m.x, m.z];
      else if (m.op === 'state') {
        if (m.state === 'hurt') { if (!T.hitAt || this.clock - T.hitAt > 0.4) { T.hit++; T.hitAt = this.clock; } } else T.state = m.state;
        if (m.dir !== undefined) T.dir = m.dir;
        if (m.away) T.away = m.away;
      }
    }
    return null;
  }

  // One of the road's folk off it: parked; and when the last of their trip is, the main thread told.
  roadLeft(me) {
    const T = me.trip;
    me.trip = null; me.parked = true; me.moving = 0; me.face = null; me.hold = 0; me.talking = false; me.speed = me.p.speed || 1;
    if (T && --T.n <= 0) this.emit({ type: 'roadDone', id: T.id });
  }

  ahead(me, fx, fz) {
    let best = null, bd = 1.1;
    for (const o of this.folk) {
      if (o === me || o.level !== me.level || o.posture === 'lie') continue;
      const dx = o.x - me.x, dz = o.z - me.z, d = Math.hypot(dx, dz);
      if (d > bd || d < 1e-4) continue;
      if ((dx * fx + dz * fz) / d < 0.45) continue;
      bd = d; best = o;
    }
    const [px, , pz] = this.player, dx = px - me.x, dz = pz - me.z, d = Math.hypot(dx, dz);
    if (d < Math.max(bd, 1.2) && d > 1e-4 && (dx * fx + dz * fz) / d > 0.35) return { x: px, z: pz, d, player: true };
    return best && { x: best.x, z: best.z, d: bd, o: best };
  }

  // The inn's floor for a song: the free spot furthest from everything, on its ground floor.
  findStage(h) {
    const G = this.ground, ih = this.ground.homes[h.i + 1];
    if (!ih?.ground) return { x: h.inside[0], z: h.inside[1] };
    const [x0, z0, x1, z1] = ih.ground;
    let best = null, bd = -1;
    for (let z = z0 + 0.5; z < z1 - 0.5; z += 0.25) {
      for (let x = x0 + 0.5; x < x1 - 0.5; x += 0.25) {
        if (!G.free(0, x, z)) continue;
        let r = 0;
        while (r < 3 && [0, 1, 2, 3, 4, 5, 6, 7].every((k) => G.free(0, x + Math.cos(k * 0.785) * (r + 0.25), z + Math.sin(k * 0.785) * (r + 0.25)))) r += 0.25;
        if (r > bd) { bd = r; best = { x, z, r }; }
      }
    }
    return best || { x: h.inside[0], z: h.inside[1], r: 1 };
  }

  // Beds: their own where the house has it, sharing where two do; else a share with someone who sleeps other hours, else
  // a pallet on the floor.
  assignBeds() {
    const byHouse = new Map();
    for (const me of this.folk) {
      if (me.posted || me.crowd || me.road) continue;
      if (!byHouse.has(me.home)) byHouse.set(me.home, []);
      byHouse.get(me.home).push(me);
    }
    for (const [h, list] of byHouse) {
      const real = (me) => me.home === this.town.byKey[me.p.home];
      const used = h.beds.map(() => []);
      const over = [];
      for (const me of list) {
        const b = real(me) ? me.p.bed : -1;
        if (b >= 0 && b < h.beds.length && h.beds[b].ok !== false && used[b].length < 2) used[b].push(me); else over.push(me);
      }
      const nights = (me) => this.plan(me, 0).filter((k) => k.kind === 'sleep').map((k) => [k.at, k.to]);
      const overlap = (a, b) => nights(a).some(([a0, a1]) => nights(b).some(([b0, b1]) => a0 < b1 && b0 < a1));
      const pallets = this.pallets(h, over.length);
      for (const me of over) {
        const k = used.findIndex((u, j) => h.beds[j].ok !== false && (u.length === 1 && !overlap(u[0], me) || u.length === 0));
        if (k >= 0) used[k].push(me); else me.bed = { pallet: pallets.shift() || { x: h.inside[0], z: h.inside[1], level: 0, yaw: h.yaw } };
      }
      used.forEach((u, k) => {
        const shared = u.length === 2 && overlap(u[0], u[1]);
        u.forEach((me, n) => { me.bed = { bed: h.beds[k], house: h, side: shared ? (me.p.side ?? n) ? 1 : -1 : 0 }; });
      });
    }
  }

  // Floor to lay a pallet on, upstairs first: free cells with room round them, apart from each other and the beds.
  pallets(h, n) {
    const out = [];
    if (!n) return out;
    const G = this.ground, ih = this.ground.homes[h.i + 1];
    if (!ih) return out;
    const [x0, z0, x1, z1] = [ih.x0, ih.z0, ih.x1, ih.z1];
    const away = (x, z) => out.every((p) => Math.hypot(p.x - x, p.z - z) > 1.5) && h.beds.every((b) => Math.hypot(b.x - x, b.z - z) > 1.7);
    for (const level of [1, 0]) {
      for (let z = z0 + 0.75; z < z1 - 0.75 && out.length < n; z += 0.5) {
        for (let x = x0 + 0.75; x < x1 - 0.75 && out.length < n; x += 0.5) {
          if (G.houseAt(x, z) !== h.i + 1 || !G.free(level, x, z)) continue;
          if (level === 1 && G.part(1, x, z) !== G.part(1, ...h.route[h.stair + 1] || [x, z])) continue;
          const along = Math.abs(Math.sin(h.yaw)) > 0.5 ? [0, 1] : [1, 0];
          let room = true;
          for (let s = -1; s <= 1 && room; s += 0.5) for (const w of [-0.6, 0, 0.6]) if (!G.free(level, x + along[0] * s + along[1] * w, z + along[1] * s + along[0] * w)) { room = false; break; }
          if (!room || !away(x, z)) continue;
          if (h.stair >= 0 && Math.hypot(x - h.route[h.stair][0], z - h.route[h.stair][1]) < 2.5) continue;
          // (Nor across the way in: clear of the door and the first steps inside it.)
          if (level === 0 && (Math.hypot(x - h.door[0], z - h.door[1]) < 2.6 || Math.hypot(x - h.inside[0], z - h.inside[1]) < 1.8)) continue;
          out.push({ x, z, level, yaw: Math.atan2(along[0], along[1]) });
        }
      }
    }
    return out;
  }

  // ---- gatherings ----

  join(id, me) {
    let g = this.groups.get(id);
    if (!g) this.groups.set(id, g = { members: [] });
    if (!g.members.includes(me)) g.members.push(me);
    return g;
  }

  leave(id, me) {
    const g = this.groups.get(id);
    if (g) { const k = g.members.indexOf(me); if (k >= 0) g.members.splice(k, 1); }
  }

  // Their spot in a ring round a point, by their place in the group.
  ring(id, me, cx, cz, r0 = 0.75) {
    const g = this.join(id, me), n = g.members.length, k = g.members.indexOf(me);
    const r = r0 + 0.17 * Math.max(0, n - 2);
    const a = (k / Math.max(n, 1)) * TAU + hash(id) * TAU;
    let x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
    const p = this.ground.nearestOn(0, this.townPart, x, z, 1.5);
    if (p) [x, z] = p;
    return [x, z, Math.atan2(cx - x, cz - z)];
  }
}

// ======== the scripts ========

function* wait(me, s, key) {
  for (let t = 0; t < s; t += me.dt) { if (key && !me.alive(key)) return; yield; }
}

// Stand about for s seconds doing what they do, a gesture now and then from the talk laid in.
function* idle(me, s, key, clips = me.p.idles) {
  me.idling = clips;
  let t = 0;
  try {
    while (t < s && (!key || me.alive(key))) {
      const c = me.life.clips.clips[clips[Math.floor(me.rng() * clips.length)]] || me.life.clips.clips.idle;
      me.play(c.name, { fade: 0.6 });
      const d = Math.min(s - t, c.loop ? 5 + me.rng() * 9 : c.dur);
      for (let u = 0; u < d; u += me.dt) {
        if (key && !me.alive(key)) return;
        if (me.gestUntil && me.clock > me.gestUntil) { me.gestUntil = 0; me.play(c.name, { fade: 0.5 }); }
        yield;
      }
      t += d;
    }
  } finally { me.idling = null; }
}

// Play a clip through (or for s seconds if it loops), returning early if the block ends.
function* doClip(me, name, key, s, o = {}) {
  const c = me.life.clips.clips[name];
  me.play(name, { fade: 0.35, restart: true, ...o });
  const d = s ?? (c.loop ? 4 + me.rng() * 6 : c.dur - 0.05);
  for (let u = 0; u < d; u += me.dt) { if (key && !me.alive(key)) return; yield; }
}

function* turnTo(me, yaw) {
  let stepping = false;
  while (true) {
    const d = wrapAngle(yaw - me.yaw);
    if (Math.abs(d) < 0.04) break;
    if (me.snap) break;
    if (Math.abs(d) > 0.5 && !stepping) { me.play(me.walkClip, { speed: 0.4 * me.speed, fade: 0.25 }); stepping = true; }
    me.yaw += clamp(d, -3 * me.dt, 3 * me.dt);
    yield;
  }
  me.yaw = yaw;
  if (stepping) me.play('idle', { fade: 0.3 });
}

// Walk (or run) to a point: the way found, doors opened and shut behind them, people stepped round. o: level (0 the
// ground, 1 upstairs), gait (a clip), near (stop this far short), key (give up if the block ends).
function* walkTo(me, tx, tz, o = {}) {
  const life = me.life, G = life.ground, level = o.level ?? 0;
  if (me.posture !== 'stand') yield* standUp(me);
  if (me.snap) {
    const p = G.nearestFree(level, tx, tz, 1.5) || [tx, tz];
    me.x = p[0]; me.z = p[1]; me.level = level; me.y = G.heightFor(me.x, me.z, level ? 9 : 0.5);
    if (o.exact) { me.x = tx; me.z = tz; me.y = G.heightFor(tx, tz, level ? 9 : 0.5); }
    return true;
  }
  if (Math.hypot(tx - me.x, tz - me.z) < Math.max(0.15, o.near || 0) && me.level === level) return true;
  let legs = life.route(me, tx, tz, level);
  if (!legs) {
    // Somewhere off the walkable ground: as near as they can get.
    const p = G.nearestFree(level, tx, tz, 3);
    legs = p && life.route(me, p[0], p[1], level);
    if (!legs) return false;
  }
  if (o.exact) { const last = legs[legs.length - 1]; last.pts[last.pts.length - 1] = [tx, tz]; }
  const gait = o.gait || (me.carrying ? 'walk_carry' : me.walkClip);
  const rate = o.gait ? 1 : me.speed;
  const v0 = me.stride[gait] ?? me.rig.stride(me.rig.clip(gait));
  const was = me.act;
  me.act = o.act ?? ACT.WALK;
  let prog = 0, win = 0, replans = 0, slip = 0, slipped = 0;
  // (Starting off the walkable ground, in furniture or boxed in by it, the first steps go straight out over it.)
  const boxed = !G.free(me.level, me.x, me.z) || me.level === 0 && G.part(0, me.x, me.z) !== life.townPart;
  try {
    for (let li = 0; li < legs.length; li++) {
      const leg = legs[li];
      let k = 1;
      while (k < leg.pts.length) {
        if (o.key && !me.alive(o.key)) return false;
        const dt = me.dt;
        // Held for a word: stand, and wait.
        if (me.hold > 0 && !o.run) {
          if (me.moving) { me.play('idle', { fade: 0.4 }); me.moving = 0; }
          yield; continue;
        }
        const [wx, wz] = leg.pts[k];
        const dx = wx - me.x, dz = wz - me.z, d = Math.hypot(dx, dz);
        const last = li === legs.length - 1 && k === leg.pts.length - 1;
        if (last && d <= Math.max(0.12, o.near || 0)) break;
        if (d < 0.08) { k++; continue; }
        const ux = dx / d, uz = dz / d;
        // Facing: eased round to the way they're going.
        const want = Math.atan2(ux, uz), off = wrapAngle(want - me.yaw);
        me.yaw += clamp(off, -5.5 * dt, 5.5 * dt);
        let v = v0 * rate * (Math.abs(off) > 1.2 ? 0.25 : Math.abs(off) > 0.6 ? 0.6 : 1);
        if (last && d < 0.6) v *= Math.max(0.45, d / 0.6);
        // Someone in the way: step round them to the right, or wait.
        let sx = 0, sz = 0;
        const fx = Math.sin(me.yaw), fz = Math.cos(me.yaw);
        // (Two who can't get round each other in a tight spot, after a moment, just squeeze past.)
        if (me.ghost > 0) me.ghost -= dt;
        const a = !leg.stair && !(me.ghost > 0) && life.ahead(me, fx, fz);
        if (a) {
          const close = a.d < me.radius + 0.42;
          const still = a.player || a.o?.moving < 0.05 || a.o?.posture !== 'stand';
          // Someone stood where they were going: near enough.
          const [ex, ez] = legs[legs.length - 1].pts[legs[legs.length - 1].pts.length - 1];
          if (still && li === legs.length - 1 && Math.hypot(a.x - ex, a.z - ez) < 0.75 && Math.hypot(me.x - ex, me.z - ez) < 1.6) break;
          // Round them on whichever side there's floor, the right first.
          const side = G.free(me.level, me.x + uz * 0.6, me.z - ux * 0.6) ? 1 : G.free(me.level, me.x - uz * 0.6, me.z + ux * 0.6) ? -1 : 0;
          // Which way they're going, against this one's own: along with them (down the same lane, to the same market) or toward them.
          const with_ = !still && a.o ? Math.sin(a.o.yaw) * fx + Math.cos(a.o.yaw) * fz : 0;
          if (with_ > 0.3) {
            // Going the same way: fall in behind at their pace, and no stepping round. (Stopping dead for each other, a line of
            // them down a lane stood more than it walked.)
            if (close) v = Math.min(v, a.o.moving * 0.92);
          } else if (close && (still || with_ < -0.3 || me.wait > 1.2)) {
            // (Coming at each other: round to the right at once, as people do, not a stop face to face first.)
            if (side) { sx = uz * side; sz = -ux * side; v *= 0.5; } else v = 0;
          } else if (close) { v = 0; }
          if (v === 0 && me.wait > (a.player ? 4 : 1.6)) { me.ghost = 1.6; v = v0 * rate * 0.5; }
          else if (side && !(with_ > 0.3)) { sx = uz * 0.6 * side; sz = -ux * 0.6 * side; v *= 0.8; }
        }
        me.wait = v === 0 ? me.wait + dt : 0;
        const step = Math.min(v * dt, d);
        const nx = me.x + ux * step + sx * v * dt * 0.6, nz = me.z + uz * step + sz * v * dt * 0.6;
        const out = [nx, 0, nz];
        if (slip > 0) slip -= dt;
        else if (!leg.stair && !(boxed && li === 0 && k === 1)) G.resolve(out, me.radius * 0.8, me.y + 0.05);
        const moved = Math.hypot(out[0] - me.x, out[2] - me.z);
        me.x = out[0]; me.z = out[2];
        me.y = G.heightFor(me.x, me.z, me.y);
        me.level = leg.stair ? (me.y > 2 ? 1 : 0) : leg.level;
        me.moving = moved / dt;
        // The walk played to the ground it covers, so the feet don't skate.
        const sp = clamp(me.moving / v0, 0.35, 1.6);
        if (me.moving > 0.05) me.play(gait, { fade: 0.3, sync: true, speed: sp });
        else if (me.wait > 0.4) me.play('idle', { fade: 0.4 });
        // Doors: opened as they come up to one, shut once they're through.
        for (const dr of leg.doors || []) {
          const dd = Math.hypot(dr.at[0] - me.x, dr.at[1] - me.z);
          if (!dr.open && dd < 1.9) { dr.open = true; life.door(dr.id, me.i, true); }
          if (dr.open && !dr.passed && dd < 0.6) dr.near = true;
          if (dr.open && !dr.passed && dr.near && dd > 1.5) { dr.passed = true; life.door(dr.id, me.i, false); }
        }
        // Not getting anywhere: find the way again, or in the end just go.
        prog += moved; win += dt;
        if (win > 2.5 && prog > 0.4) { win = 0; prog = 0; }
        if (win > 2.5 && me.wait === 0 && slipped < 2) {
          // Caught on a corner the way runs close by: on through it for a step or two.
          win = 0; prog = 0; slip = 0.8; slipped++;
        } else if (win > 2.5) {
          win = 0; prog = 0;
          life.stuck = (life.stuck || 0) + 1;
          (life.stuckLog ||= []).push([me.id, +me.x.toFixed(1), +me.z.toFixed(1), me.level, me.cur.kind, +wx.toFixed(1), +wz.toFixed(1), me.wait > 0 ? 'wait' : 'move']);
          if (replans++ < 2) {
            const nl = life.route(me, tx, tz, level);
            if (nl) { closeDoors(me, legs); legs.splice(0, legs.length, ...nl); li = -1; break; }
          } else { me.x = wx; me.z = wz; me.y = G.heightFor(wx, wz, me.y); k++; }
        }
        yield;
      }
    }
  } finally {
    closeDoors(me, legs);
    me.moving = 0;
    if (me.act === (o.act ?? ACT.WALK)) me.act = was === ACT.WALK ? ACT.IDLE : was;
  }
  if (o.exact || o.settle !== false) {
    if (!o.keepGait) me.play('idle', { fade: 0.4 });
  }
  return true;
}

function closeDoors(me, legs) {
  for (const leg of legs) for (const dr of leg.doors || []) if (dr.open && !dr.passed) { dr.passed = true; me.life.door(dr.id, me.i, false); }
}

// Off the spot a little, onto it: the last steps to a seat or a work place, where the walking grid won't go (between a
// bench and its table, up to a vat).
function* stepTo(me, x, z, yaw, o = {}) {
  if (me.snap) { me.x = x; me.z = z; me.yaw = yaw; me.y = me.life.ground.heightFor(x, z, me.level ? 9 : 0.5); return; }
  const G = me.life.ground;
  const d0 = Math.hypot(x - me.x, z - me.z);
  if (d0 > 0.05) {
    me.play(me.walkClip, { fade: 0.3, speed: 0.6 * me.speed, sync: true });
    const v = (me.stride[me.walkClip] || 1) * 0.6 * me.speed;
    while (true) {
      const dx = x - me.x, dz = z - me.z, d = Math.hypot(dx, dz);
      if (d < 0.03) break;
      const s = Math.min(d, v * me.dt);
      me.x += dx / d * s; me.z += dz / d * s;
      me.yaw += clamp(wrapAngle(Math.atan2(dx, dz) - me.yaw), -5 * me.dt, 5 * me.dt);
      me.y = G.heightFor(me.x, me.z, me.y);
      yield;
    }
  }
  yield* turnTo(me, yaw);
  if (!o.keep) me.play('idle', { fade: 0.35 });
}

// Get there and onto the spot: walk to the nearest of the town's cells to it, and then step on.
function* goTo(me, x, z, yaw, o = {}) {
  const G = me.life.ground, level = o.level ?? 0;
  const part = level ? G.part(1, x, z) || G.part(1, ...(G.nearestFree(1, x, z, 1.5) || [x, z])) : me.life.townPart;
  const p = G.reach(level, part, x, z, G.heightFor(x, z, level ? 9 : 0.5));
  if (!p && !me.snap) return false;
  const ok = yield* walkTo(me, ...(p || [x, z]), { ...o, level, settle: false });
  if (!ok && !me.snap) return false;
  yield* stepTo(me, x, z, yaw ?? me.yaw, o);
  return true;
}

// Sit on a seat ({ x, z, y, yaw, level }), the hips just forward of its middle.
function* sitOn(me, seat, o = {}) {
  const f = (me.sitBack || 0.25) + 0.05;
  const rx = seat.x + Math.sin(seat.yaw) * f, rz = seat.z + Math.cos(seat.yaw) * f;
  const ry = seat.y - (me.seatDrop || 0.5);
  if (me.snap) {
    me.x = rx; me.z = rz; me.yaw = seat.yaw; me.level = seat.level; me.y = ry;
    me.play('sit_idle', { fade: 0 }); me.posture = 'sit'; me.seat = seat;
    return true;
  }
  const ok = yield* goTo(me, rx, rz, seat.yaw, { level: seat.level, key: o.key });
  if (!ok) return false;
  const y0 = me.y;
  me.play('sit_down', { fade: 0.2 });
  me.posture = 'sit'; me.seat = seat;
  while (!me.done) { me.y = lerp(y0, ry, smooth(clamp(me.clipT / 1.3, 0, 1))); yield; }
  me.y = ry;
  me.play('sit_idle', { fade: 0.25 });
  return true;
}

function* standUp(me) {
  if (me.posture === 'lie') yield* rise(me);
  if (me.posture === 'sit') {
    const y0 = me.y, floor = me.life.ground.heightFor(me.x, me.z, me.y + 0.3);
    me.layer(null, { fade: 0.2 });
    me.play('sit_up', { fade: 0.2 });
    if (!me.snap) while (!me.done) { me.y = lerp(y0, floor, smooth(clamp(me.clipT / 0.9, 0, 1))); yield; }
    me.y = floor;
    me.posture = 'stand'; me.seat = null;
    me.play('idle', { fade: 0.3 });
  }
  if (me.posture === 'crouch' || me.posture === 'floor') {
    if (me.posture === 'floor') { me.pose.restTo = 0; if (me.snap) me.pose.rest = 0; me.play('get_up', { fade: 0.25 }); if (!me.snap) while (!me.done) yield; }
    me.posture = 'stand';
    me.play('idle', { fade: 0.4 });
  }
}

// Into bed: sat on its edge, then lain back and the legs swung in. Two sharing a bed take a side each.
function* lieDown(me) {
  const G = me.life.ground, b = me.bed;
  if (b.pallet) {
    const p = b.pallet;
    if (me.snap) { me.x = p.x; me.z = p.z; me.yaw = p.yaw; me.level = p.level; me.y = G.heightFor(p.x, p.z, p.level ? 9 : 0.5); me.play('get_up', { fade: 0, t: 0, speed: 0 }); me.posture = 'floor'; me.pose.restTo = me.pose.rest = 1; return true; }
    const ok = yield* goTo(me, p.x, p.z, p.yaw, { level: p.level });
    if (!ok) return false;
    me.play('get_up', { fade: 0.3, speed: -1 });
    me.posture = 'floor';
    while (!me.done) yield;
    me.play('get_up', { fade: 0.1, t: 0, speed: 0 });
    me.pose.restTo = 1;
    return true;
  }
  const bed = b.bed, foot = Math.atan2(bed.dir[0], bed.dir[1]);
  // (Right of the bed, lying in it.)
  const rx = -Math.cos(foot), rz = Math.sin(foot);
  // (Two to a bed lie 0.25 either side of its middle, as the blanket's drawn over them: LAT in src/gfx/blankets.js. Sunk 0.1 into
  // the straw, heads in the pillow.)
  const lat = b.side * 0.25;
  const lie = { x: bed.x + rx * lat, z: bed.z + rz * lat, y: bed.y - 0.1, yaw: foot };
  // Which edge they sit on to get in: their side, or whichever the room lets them reach.
  const edges = (b.side >= 0 ? [1, -1] : [-1, 1]).map((s) => {
    const e = bed.width / 2 - 0.2;
    return { x: bed.x + rx * e * s, z: bed.z + rz * e * s, y: bed.y, yaw: Math.atan2(rx * s, rz * s), level: bed.level };
  });
  const reach = (e) => {
    const f = (me.sitBack || 0.25) + 0.05, x = e.x + Math.sin(e.yaw) * f, z = e.z + Math.cos(e.yaw) * f;
    const part = bed.level ? me.life.upPart(b.house, x, z) : me.life.townPart;
    return G.reach(bed.level, part, x, z, G.heightFor(x, z, bed.level ? 9 : 0.5), 1.2);
  };
  const edge = edges.find(reach) || edges[0];
  me.edge = edge; me.lie = lie;
  if (me.snap) {
    me.x = lie.x; me.z = lie.z; me.y = lie.y; me.yaw = lie.yaw; me.level = bed.level;
    me.play('get_up', { fade: 0, t: 0, speed: 0 }); me.posture = 'lie';
    me.pose.restTo = me.pose.rest = 1;
    return true;
  }
  const ok = yield* sitOn(me, edge);
  if (!ok) return false;
  yield* wait(me, 0.6 + me.rng());
  const from = { x: me.x, z: me.z, y: me.y, yaw: me.yaw };
  me.play('get_up', { fade: 1.5, t: 0, speed: 0 });
  me.posture = 'lie';
  while (me.pose.w < 1) {
    const k = smooth(me.pose.w);
    me.x = lerp(from.x, lie.x, k); me.z = lerp(from.z, lie.z, k); me.y = lerp(from.y, lie.y, k);
    me.yaw = from.yaw + wrapAngle(lie.yaw - from.yaw) * k;
    yield;
  }
  me.x = lie.x; me.z = lie.z; me.y = lie.y; me.yaw = lie.yaw;
  me.pose.restTo = 1;
  return true;
}

// Out of bed: sat up onto its edge, feet on the floor.
function* rise(me) {
  me.pose.restTo = 0;
  if (me.snap) me.pose.rest = 0;
  if (me.posture === 'floor') { yield* standUp(me); return; }
  const edge = me.edge;
  if (!edge) { me.posture = 'stand'; return; }
  const f = (me.sitBack || 0.25) + 0.05;
  const to = { x: edge.x + Math.sin(edge.yaw) * f, z: edge.z + Math.cos(edge.yaw) * f, y: edge.y - (me.seatDrop || 0.5), yaw: edge.yaw };
  const from = { x: me.x, z: me.z, y: me.y, yaw: me.yaw };
  me.asleep = false;
  me.play('sit_idle', { fade: me.snap ? 0 : 1.3 });
  while (me.pose.w < 1 && !me.snap) {
    const k = smooth(me.pose.w);
    me.x = lerp(from.x, to.x, k); me.z = lerp(from.z, to.z, k); me.y = lerp(from.y, to.y, k);
    me.yaw = from.yaw + wrapAngle(to.yaw - from.yaw) * k;
    yield;
  }
  me.x = to.x; me.z = to.z; me.y = to.y; me.yaw = to.yaw;
  me.posture = 'sit'; me.seat = edge;
}

// ======== the blocks of the day ========

// Whatever the block, live it out; when it's over, wind down.
function* live(me, b) {
  const key = b.key, life = me.life;
  me.reading = false; me.look = null; me.face = null;
  try {
    switch (b.kind) {
      case 'sleep': yield* sleep(me, key); break;
      case 'cook': yield* cook(me, key); break;
      case 'eat': yield* eat(me, key, me.home); break;
      case 'home': yield* atHome(me, key); break;
      case 'work': yield* work(me, key, WORK[WORK_OF[me.id] || me.p.work]); break;
      case 'help': yield* work(me, key, WORK[WORK_OF[me.id] || me.p.work || life.parentWork(me)], true); break;
      case 'perform': yield* perform(me, key); break;
      case 'stall': yield* stall(me, key); break;
      case 'shop': yield* shopAtHome(me, key); break;
      case 'errand': yield* errand(me, key); break;
      case 'gather': yield* gather(me, key); break;
      case 'stroll': yield* stroll(me, key); break;
      case 'inn': yield* evening(me, key); break;
      case 'play': yield* play(me, key); break;
      case 'lesson': yield* lesson(me, key); break;
      case 'patrol': yield* patrol(me, key); break;
      case 'post': yield* post(me, key); break;
      case 'watch': yield* post(me, key, ['watch_gate', 'watch_west']); break;
      case 'train': yield* train(me, key); break;
      case 'tryst': yield* tryst(me, key); break;
      case 'hunt': yield* hunt(me, key); break;
      case 'tithe': yield* tithe(me, key); break;
      case 'posted': yield* posted(me, key); break;
      case 'roam': yield* roam(me, key); break;
      case 'road': yield* onRoad(me, key); break;
      default: yield* atHome(me, key);
    }
  } finally {
    me.reading = false; me.look = null; me.face = null; me.carrying = false;
    for (const s of [...life.town.claims.keys()]) life.town.release(s, me.id);
    for (const id of life.groups.keys()) life.leave(id, me);
  }
}

// Posted out in the land (src/folk/people.js POSTED): stood at their post, on the land as it lies there, day and night,
// with the things they do standing about. Whoever comes up, they look at, and turn to when they're close (Life.attend).
function* posted(me, key) {
  const [x, z, y] = me.posted;
  me.x = x; me.z = z; me.level = 0; me.y = y ?? me.life.ground.landHeight(x, z);
  me.yaw = me.p.face ?? 0; me.posture = 'stand'; me.act = ACT.IDLE; me.snap = false;
  while (me.alive(key)) yield* idle(me, 30, key);
}

// ---- City State Phobos's street crowd (src/folk/people.js CROWD) ----
//
// While you're inside the city's wall, up to crowdCap of them are about the streets near you: on the sidewalk lanes
// (src/core/phobos-build.js phobosLanes, clear of where the dead and the Loyal keep), walking a stretch, standing about,
// crossing over, or stopping by another to talk. Anyone left more than RECALL metres behind is taken up and set down again
// on a lane round you, SET_NEAR to SET_FAR off (out of sight for choice: far ahead, or near behind); and those far off mostly turn your way down their
// street. So the streets you're in stay full with a score of people. Out of the city they're parked: not drawn, posed or moved (src/folk/folk.worker.js write).
const RECALL = 60, SET_NEAR = 22, SET_FAR = 48, HEAR = 36;
// (The road's folk: parked once you're this far from them, seen or not. src/folk/road-folk.js)
const ROAD_LEAVE = 300;
// Each of them lives in a district of their own (src/folk/people.js CROWD area, PHOBOS.districts): they walk its streets, and
// are about while you're within AREA_REACH of its edge; away from it, parked. (Those with no district go about with you.)
const AREA_REACH = 120;
// Whether one of the crowd may be about: one of the first crowdCap of them (fewer on a phone), or someone a quest wants
// and you in their district (src/folk/questcrowd.js).
export const crowdOn = (me, life) => me.crowdK < life.crowdCap || (!!life.player && questUp(me.p, life.player[0], life.player[2]));
const DISTRICT = Object.fromEntries(PHOBOS.districts.map((d) => [d.key, d]));
const farFrom = (key, [px, , pz]) => { const d = DISTRICT[key]; return !!d && Math.hypot(px - d.x, pz - d.z) > d.r + AREA_REACH; };
const inArea = (key, x, z, pad = 25) => { const d = DISTRICT[key]; return !d || Math.hypot(x - d.x, z - d.z) < d.r + pad; };
let AREA_PTS = null;
const areaPts = (key) => {
  if (!AREA_PTS) { AREA_PTS = new Map(); phobosLanes().forEach((l, li) => l.pts.forEach(([x, z], k) => { for (const d of PHOBOS.districts) if (inArea(d.key, x, z)) { if (!AREA_PTS.has(d.key)) AREA_PTS.set(d.key, []); AREA_PTS.get(d.key).push([li, k]); } })); }
  return AREA_PTS.get(key) || [];
};
let LANE_HASH = null;
const laneHash = () => {
  if (LANE_HASH) return LANE_HASH;
  LANE_HASH = new Map();
  phobosLanes().forEach((l, li) => l.pts.forEach(([x, z], k) => {
    const c = Math.floor(x / 10) * 4099 + Math.floor(z / 10);
    if (!LANE_HASH.has(c)) LANE_HASH.set(c, []);
    LANE_HASH.get(c).push([li, k]);
  }));
  return LANE_HASH;
};

function* roam(me, key) {
  const life = me.life;
  while (me.alive(key)) {
    // (Keeping a stall: Life.manStalls.)
    if (me.stall) { yield* keepStall(me, key); if (me.stall) yield; continue; }
    // (Their hours abed: home to it, below.)
    if (abedNow(me, life.hour)) { yield* phSleep(me, key); if (abedNow(me, life.hour)) yield; continue; }
    const [px, , pz] = life.player, area = me.p.area && DISTRICT[me.p.area];
    if (!life.inCity || !crowdOn(me, life) || (area && Math.hypot(px - area.x, pz - area.z) > area.r + AREA_REACH)) { me.parked = true; me.moving = 0; me.pairWith = null; yield; continue; }
    if (area ? me.parked : me.parked || Math.hypot(me.x - px, me.z - pz) > RECALL) {
      if (!(area ? setDownIn(me) : setDown(me, me.parked ? 18 : SET_NEAR))) { yield* wait(me, 1, key); continue; }
    }
    if (me.pairWith) { yield* hearOut(me, key); continue; }
    // (Near the player, more of them stop to talk: what's overheard is what makes a street.)
    // (And someone stood close by, a knot of them: most likely of all.)
    const o0 = partnerFor(me), knot = o0 && Math.hypot(o0.x - me.x, o0.z - me.z) < 7;
    const r = me.rng(), still = me.p.still ?? 0.3, talky = knot ? 0.65 : Math.hypot(me.x - px, me.z - pz) < 45 ? 0.4 : 0.15;
    if (r < still) yield* loiter(me, key);
    else if (r < still + talky) { if (o0) yield* chatWith(me, o0, key); else yield* loiter(me, key); }
    else yield* amble(me, key);
  }
}

// Keeping one of Phobos's stalls (Life.manStalls): set down behind its counter (they were parked or out of sight when it was
// given them), facing out over it to the street, doing what they do stood about; turned to whoever comes up to it. Till
// it's let go.
const KEEP_NEAR = 45, KEEP_LET = 65, KEEP_MAX = 72;
// (The trades that keep a stall, before anyone else of the crowd.)
const KEEPS = new Set(['baker', 'butcher', 'tanner', 'fishwife', 'apothecary', 'chandler', 'grinder', 'merchant', 'fortune', 'bonecarver', 'weaver', 'dyer',
  'joiner', 'fence', 'ragwoman', 'barber', 'moneylender', 'smelter', 'washer']);
function* keepStall(me, key) {
  const q = me.stall, life = me.life;
  me.x = q.kx; me.z = q.kz; me.level = 0; me.y = life.ground.landHeight(q.kx, q.kz); me.yaw = q.yaw;
  me.parked = false; me.posedAt = -1; me.pairWith = null; me.hold = 0; me.look = null; me.face = null; me.moving = 0;
  me.posture = 'stand'; me.act = ACT.IDLE;
  me.play('idle', { fade: 0 });
  while (me.alive(key) && me.stall === q) {
    // (Whoever's come up to the counter, they turn to; else back to facing out over it.)
    const [px, , pz] = life.player, d = Math.hypot(px - q.x, pz - q.z), front = ((px - q.x) * Math.sin(q.yaw) + (pz - q.z) * Math.cos(q.yaw)) > 0;
    yield* turnTo(me, d < 6 && front ? Math.atan2(px - me.x, pz - me.z) : q.yaw);
    yield* idle(me, 4 + me.rng() * 6, key);
  }
}

// ---- the folk on the roads (src/folk/road-folk.js) ----
//
// Parked (not drawn, posed or moved) till the main thread (src/ui/roadfolk.js) sets some of them down on a road through
// Life.roadJob: a trip, shared by the two or three on it. A walk: along the road's points (the main thread's, by the road
// graph), side by side, after a rest by the roadside first for some. A fix: huddled at a spot on the road with something at
// them (src/sim/wilds.js rescue), cowering and flinching at its blows; then thankful and on their way, or running for it.
// Done (or left far behind: Life.update), they're parked again once nobody can see them go.
function* onRoad(me, key) {
  const life = me.life;
  while (me.alive(key)) {
    const T = me.trip;
    if (!T) { me.parked = true; me.moving = 0; yield; continue; }
    me.parked = false;
    if (!T.over) {
      if (T.kind === 'walk') yield* roadWalk(me, T, key);
      else yield* roadFix(me, T, key);
      if (!me.alive(key) || me.trip !== T) continue;
      T.over = true;
    }
    // (At the end of it: stood about where they are till they're out of sight, or a good way off.)
    if (me.seen && Math.hypot(me.x - life.player[0], me.z - life.player[2]) < 150) { yield* idle(me, 2, key); continue; }
    life.roadLeft(me);
  }
}

// Where on the road's way k they walk: so far to its right (side) of its middle.
const besideRoad = (P, k, side) => {
  const a = P[Math.max(0, k - 1)], b = P[Math.min(P.length - 1, Math.max(k, 1))], dx = b[0] - a[0], dz = b[1] - a[1], d = Math.hypot(dx, dz) || 1;
  return [P[k][0] + (dz / d) * side, P[k][1] - (dx / d) * side];
};

function* roadWalk(me, T, key) {
  // (Resting by the road first, for a while: stood about doing what they do.)
  while (me.restLeft > 0 && me.alive(key) && me.trip === T && !T.over) { const s = Math.min(me.restLeft, 6); me.restLeft -= s; yield* idle(me, s, key); }
  const P = T.pts;
  for (let k = me.tripK; k < P.length && me.alive(key) && me.trip === T && !T.over; k++) {
    me.tripK = k;
    const [x, z] = besideRoad(P, k, me.tripSide);
    yield* walkLine(me, x, z, key);
    if (me.parked) return;
  }
}

const COWER = ['afraid', 'scared', 'scared_2', 'frightened'];
function* roadFix(me, T, key) {
  const life = me.life, [hx, hz] = me.tripAt;
  if (Math.hypot(me.x - hx, me.z - hz) > 0.5) yield* walkLine(me, hx, hz, key);
  while (me.alive(key) && me.trip === T && !T.over) {
    if (T.state === 'scared') {
      // Facing what's at them, cowering; a flinch for each blow that lands on them.
      if (T.hit !== me.hitSeen) { me.hitSeen = T.hit; yield* doClip(me, 'hit', key, 0.55); continue; }
      // (Till a blow lands, or it turns.)
      me.play(COWER[Math.floor(me.rng() * COWER.length)], { fade: 0.35, restart: true });
      for (let u = 0, d = 1.5 + me.rng() * 1.5; u < d && me.alive(key) && me.trip === T && T.state === 'scared' && T.hit === me.hitSeen; u += me.dt) {
        if (T.foe) me.face = Math.atan2(T.foe[0] - me.x, T.foe[1] - me.z);
        yield;
      }
    } else if (T.state === 'saved') {
      // Round to you, a cheer or a bow, a word (the main thread's bark), a moment stood; then on their way, by the road.
      const [px, , pz] = life.player;
      me.face = Math.atan2(px - me.x, pz - me.z);
      yield* wait(me, 0.4 + me.rng() * 0.6, key);
      yield* doClip(me, me.rng() < 0.5 ? 'cheer' : 'bow', key);
      yield* idle(me, 4 + me.rng() * 4, key);
      me.face = null;
      const P = T.away || [];
      for (let k = 1; k < P.length && me.alive(key) && me.trip === T; k++) { const [x, z] = besideRoad(P, k, me.tripSide); yield* walkLine(me, x, z, key); }
      return;
    } else if (T.state === 'fled') {
      // Broke and ran: away from what was on them, as hard as each of them can go, and out of sight.
      me.face = null; me.speed = me.p.speed || 1;
      const a = (T.dir ?? me.rng() * 6.28) + (me.rng() - 0.5) * 0.9;
      yield* walkLine(me, me.x + Math.sin(a) * 55, me.z + Math.cos(a) * 55, key, life.clips.clips.flee ? 'flee' : 'run');
      return;
    } else return;
  }
}

// The crowd's nights. Each of them has a bed in a house of their own district (src/folk/phobos-homes.js), and sleeps in
// it: those whose work is by night (the watch, the lamplighters, the alehouse, the cutpurses and their like) from the
// morning to the middle of the afternoon, the bakers from the evening till before the bells, everyone else from late
// evening to the morning, each a little earlier or later than the next. Off the street out of sight at their hour (walking
// on till nobody's looking); abed in their house whenever you come by it, under the blanket (src/gfx/blankets.js); sat up on
// the bed's edge if you wake them, and back down once you've gone; and in the morning they lie in till you've gone from
// their room before they're about. (Not those you've a quest with: they keep the hours a quest wants them at.)
// (The owner, 2026-11-20: "Make sure everyone has beds too in phobos, and places to sleep, which are in beds in their houses".)
const NIGHT_WORK = new Set(['watchman', 'lamplighter', 'tavern', 'cutpurse', 'drunk', 'fortune', 'ruffian', 'fence', 'dicer']);
// (Who quests are given by, or taken to: src/quests/phobos-quests.js, phobos-quests-town.js. Up at every hour.)
const QUEST_AWAKE = new Set(['ph_garrow', 'ph_wren', 'ph_pie', 'ph_barge', 'ph_bolt', 'ph_clerk', 'ph_flop', 'ph_brann', 'ph_tutor', 'ph_ostler', 'ph_cart',
  'ph_major', 'ph_silk', 'ph_fop', 'ph_dowager', 'ph_eel', 'ph_adze', 'ph_knave', 'ph_rind', 'ph_curry', 'ph_flay']);
const ABED_SHOW = 30, ABED_HIDE = 40;
export function abedNow(me, hour) {
  const p = me.p;
  if (!p.id || QUEST_AWAKE.has(p.id) || hour === undefined) return false;
  const [a, b] = NIGHT_WORK.has(p.kind) ? [7.5, 15] : p.kind === 'baker' ? [20.5, 4.5] : [22.5, 6.5];
  const j = (hash(p.id + ':abed') - 0.5) * 1.6, t = (((hour - a - j) % 24) + 24) % 24;
  return t < (((b - a) % 24) + 24) % 24;
}
function* phSleep(me, key) {
  const life = me.life, bed = bakedBed(me.p.id);
  if (!bed) return;
  const H = { x: bed.hx, z: bed.hz };
  // Off the street: on along it while anyone could see them go.
  if (!me.parked) {
    me.pairWith = null;
    while (me.alive(key) && abedNow(me, life.hour) && (me.seen || Math.hypot(me.x - life.player[0], me.z - life.player[2]) < 14) && life.inCity) yield* amble(me, key);
  }
  me.parked = true; me.moving = 0; me.pairWith = null; me.abed = true;
  let inBed = false;
  try {
    while (me.alive(key)) {
      const [px, , pz] = life.player, d = Math.hypot(H.x - px, H.z - pz), up = abedNow(me, life.hour);
      const show = life.inCity && crowdOn(me, life) && d < (inBed ? ABED_HIDE : ABED_SHOW);
      if (!up && (!inBed || (!me.seen && d > 6))) break;
      if (show && !inBed && up) {
        // (Abed already when you come by: put down in it, as the townsfolk in Bellmourn are when you come into town.)
        layAbed(me, bed, true);
        inBed = true;
      } else if (!show && inBed) { inBed = false; me.parked = true; me.asleep = false; me.posture = 'stand'; me.pose.restTo = me.pose.rest = 0; me.act = ACT.WALK; }
      if (inBed && me.woken) {
        // Woken by the stranger: sat up on the edge, until they've gone; then back down.
        me.edge = bed.edge;
        yield* rise(me);
        me.act = ACT.SIT;
        while (me.woken && me.alive(key)) yield;
        if (!me.alive(key)) break;
        yield* wait(me, 2 + me.rng() * 2, key);
        if (abedNow(me, life.hour)) yield* layAbed(me, bed, false);
      }
      yield;
    }
  } finally {
    // (Up and out: not to be seen again till they're set down on the street, out of sight.)
    me.abed = false; me.asleep = false; me.woken = false; me.parked = true; me.moving = 0;
    me.posture = 'stand'; me.pose.restTo = me.pose.rest = 0; me.act = ACT.WALK; me.bed = null; me.seat = null;
    me.play('idle', { fade: 0 });
  }
}
const CROWD_BEDS = new Map();
// Down into their bed: at once (snap), or from sat on its edge, eased over onto their back. (A generator only when it eases.)
function layAbed(me, bed, snap) {
  // (Its place in the worker's list of beds for the blankets: src/folk/folk.worker.js write.)
  // (One to a bed, shared by the two in a double one; its wool one of eight, by the house.)
  const bk = `${bed.house}:${bed.cx.toFixed(2)}:${bed.cz.toFixed(2)}`;
  if (!CROWD_BEDS.has(bk)) CROWD_BEDS.set(bk, { x: bed.cx, y: bed.y + 0.1, z: bed.cz, foot: bed.yaw, width: bed.hu * 2, len: bed.kind === 'pallet' ? 0.95 : 1.0, pallet: bed.kind === 'pallet' ? 1 : 0, floor: 0, crowd: true, house: 100000 + (bed.blanket ?? bed.house % 8) });
  me.bed = { bed: CROWD_BEDS.get(bk), side: bed.side };
  if (snap) {
    me.parked = false; me.posedAt = -1;
    me.x = bed.x; me.z = bed.z; me.y = bed.y; me.yaw = bed.yaw; me.level = bed.level;
    me.play('get_up', { fade: 0, t: 0, speed: 0 }); me.posture = 'lie'; me.pose.restTo = me.pose.rest = 1;
    me.act = ACT.SLEEP; me.asleep = true; me.pose.wantYaw = 0;
    return null;
  }
  return (function* () {
    const from = { x: me.x, z: me.z, y: me.y, yaw: me.yaw };
    me.play('get_up', { fade: 1.5, t: 0, speed: 0 });
    me.posture = 'lie';
    while (me.pose.w < 1) {
      const k = smooth(me.pose.w);
      me.x = lerp(from.x, bed.x, k); me.z = lerp(from.z, bed.z, k); me.y = lerp(from.y, bed.y, k);
      me.yaw = from.yaw + wrapAngle(bed.yaw - from.yaw) * k;
      yield;
    }
    me.x = bed.x; me.z = bed.z; me.y = bed.y; me.yaw = bed.yaw;
    me.pose.restTo = 1; me.act = ACT.SLEEP; me.asleep = true;
  })();
}

// Set down on a lane round the player: of a few tries at random, the one best placed: in the band; ahead, in the street
// they're looking down, if it's far enough off to be lost among the rest (else behind or to the side, out of sight); and
// by one or two others stood about, to make a knot of them, but not into a crowd of their own.
function setDown(me, near) {
  const life = me.life, L = phobosLanes(), [px, , pz] = life.player, fx = Math.sin(life.yaw), fz = Math.cos(life.yaw);
  // (Only the lanes' points within reach: the city's two thousand and more, by the 10 m cells they're kept in.)
  const H = laneHash(), near_ = [], cx = Math.floor(px / 10), cz = Math.floor(pz / 10), R = Math.ceil(SET_FAR * 2 / 10);
  for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) { const c = H.get((cx + i) * 4099 + cz + j); if (c) near_.push(...c); }
  if (!near_.length) return false;
  // (The street the player's in, both its sides: the one they can see down, past the house fronts. Most of them go there.)
  const mine = new Set();
  for (const [li, k] of near_) { const [x, z] = L[li].pts[k]; if (Math.hypot(x - px, z - pz) < 16) mine.add(L[li].name); }
  // (Where the streets near are few, out wider: half as far again, then twice.)
  let best = null, bs = -Infinity;
  for (let t = 0; t < 180; t++) {
    const far = SET_FAR * [1, 1.4, 2][Math.floor(t / 60)];
    if (best && t % 60 === 0) break;
    const [li, k] = near_[Math.floor(me.rng() * near_.length)], [x, z] = L[li].pts[k];
    const d = Math.hypot(x - px, z - pz);
    // (Behind them it can be nearer: 10 m off, so the street round them isn't an empty ring.)
    if (d > far || d < near && !(d >= 10 && !life.burst && ((x - px) * fx + (z - pz) * fz) / d < -0.3)) continue;
    // (Ahead of them if it's far enough off to be lost among the houses; if it's near, behind them or to the side, out of sight.)
    const ahead = ((x - px) * fx + (z - pz) * fz) / d;
    let s = (life.burst ? 0 : d > 32 ? ahead * 1.5 : -ahead) + (mine.has(L[li].name) ? 1.6 : 0), by = 0;
    for (const o of life.crowd) {
      if (o === me || o.parked) continue;
      const od = Math.hypot(o.x - x, o.z - z);
      if (kin(me, o) && od < 45) s -= 6;
      else if (od < 2) s -= 2; else if (od < 7) { by++; if (!o.moving) s += 0.7; }
    }
    if (by > 3) s -= 2;
    s += me.rng() * 0.6;
    if (s > bs) { bs = s; best = [li, k]; }
  }
  if (!best) return false;
  const [li, k] = best, [x, z] = L[li].pts[k];
  me.lane = li; me.lk = k; me.dir = me.rng() < 0.5 ? 1 : -1;
  me.x = x; me.z = z; me.level = 0; me.y = life.ground.landHeight(x, z); me.yaw = laneYaw(me);
  me.parked = false; me.posedAt = -1; me.pairWith = null; me.hold = 0; me.look = null; me.face = null;
  me.play('idle', { fade: 0 });
  return true;
}

// Set down somewhere on their own district's streets: out of the player's sight for choice (behind, or far ahead), by one or
// two others of it stood about.
function setDownIn(me) {
  const life = me.life, L = phobosLanes(), pts = areaPts(me.p.area), [px, , pz] = life.player, fx = Math.sin(life.yaw), fz = Math.cos(life.yaw);
  if (!pts.length) return setDown(me, SET_NEAR);
  let best = null, bs = -Infinity;
  for (let t = 0; t < 60; t++) {
    const [li, k] = pts[Math.floor(me.rng() * pts.length)], [x, z] = L[li].pts[k], d = Math.hypot(x - px, z - pz);
    let s = me.rng() * 0.8;
    if (d < 14) s -= 3; else if (d < 34 && ((x - px) * fx + (z - pz) * fz) / d > 0.3) s -= 1.5;
    for (const o of life.crowd) { if (o === me || o.parked) continue; const od = Math.hypot(o.x - x, o.z - z); if (kin(me, o) && od < 45) s -= 6; else if (od < 2) s -= 2; else if (od < 7 && !o.moving) s += 0.5; }
    if (s > bs) { bs = s; best = [li, k]; }
  }
  const [li, k] = best, [x, z] = L[li].pts[k];
  me.lane = li; me.lk = k; me.dir = me.rng() < 0.5 ? 1 : -1;
  me.x = x; me.z = z; me.level = 0; me.y = life.ground.landHeight(x, z); me.yaw = laneYaw(me);
  me.parked = false; me.posedAt = -1; me.pairWith = null; me.hold = 0; me.look = null; me.face = null;
  me.play('idle', { fade: 0 });
  return true;
}

// Which way the lane runs at their point, the way they're going along it.
function laneYaw(me) {
  const P = phobosLanes()[me.lane].pts, a = P[Math.max(0, Math.min(P.length - 1, me.lk))], b = P[Math.max(0, Math.min(P.length - 1, me.lk + me.dir))];
  return a === b ? me.yaw : Math.atan2(b[0] - a[0], b[1] - a[1]);
}

// Along their lane for a stretch, now and then over to another close by (across the street, round a corner); round at its end.
function* amble(me, key) {
  const L = phobosLanes(), n = 6 + Math.floor(me.rng() * 20), [px, , pz] = me.life.player;
  // (Far from the player: down the lane their way, mostly; near, whichever way.)
  { const P = L[me.lane].pts, a = P[me.lk], b = P[Math.max(0, Math.min(P.length - 1, me.lk + me.dir))];
    if (Math.hypot(a[0] - px, a[1] - pz) > 45 && Math.hypot(b[0] - px, b[1] - pz) > Math.hypot(a[0] - px, a[1] - pz) && me.rng() < 0.75) me.dir = -me.dir; }
  for (let s = 0; s < n && me.alive(key) && !me.parked; s++) {
    let P = L[me.lane].pts;
    if (me.lk + me.dir < 0 || me.lk + me.dir >= P.length) { me.dir = -me.dir; if (me.rng() < 0.5) break; }
    // (Over to a point on another lane, near enough to step to.)
    if (me.rng() < 0.07) {
      const [x0, z0] = P[me.lk], H = laneHash(), opts = [];
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [li, k] of H.get((Math.floor(x0 / 10) + i) * 4099 + Math.floor(z0 / 10) + j) || []) {
        if (li === me.lane) continue;
        const [x, z] = L[li].pts[k], d = Math.hypot(x - x0, z - z0);
        if (d > 3 && d < 15) opts.push([li, k]);
      }
      if (opts.length) { const [li, k] = opts[Math.floor(me.rng() * opts.length)]; me.lane = li; me.lk = k; me.dir = me.rng() < 0.5 ? 1 : -1; P = L[li].pts; yield* walkLine(me, P[k][0], P[k][1], key); continue; }
    }
    // (At their district's edge, back the way they came.)
    if (me.p.area && !inArea(me.p.area, P[me.lk + me.dir]?.[0] ?? P[me.lk][0], P[me.lk + me.dir]?.[1] ?? P[me.lk][1])) { me.dir = -me.dir; if (me.lk + me.dir < 0 || me.lk + me.dir >= P.length) break; }
    me.lk += me.dir;
    yield* walkLine(me, P[me.lk][0], P[me.lk][1], key);
  }
  if (me.alive(key)) me.play('idle', { fade: 0.4 });
}

// Straight to (tx, tz) over open street, at their own pace, round whoever's in the way. (No walking grid out here: the lanes
// are clear of the houses, and what stands in the street is stepped round.)
function* walkLine(me, tx, tz, key, gait = me.walkClip) {
  const life = me.life, G = life.ground, v0 = me.stride[gait] || 1.2;
  me.act = ACT.WALK;
  let wait_ = 0;
  try {
    while (me.alive(key) && !me.parked) {
      const dt = me.dt;
      if (me.hold > 0) { if (me.moving) { me.play('idle', { fade: 0.4 }); me.moving = 0; } yield; continue; }
      const dx = tx - me.x, dz = tz - me.z, d = Math.hypot(dx, dz);
      if (d < 0.15) break;
      const ux = dx / d, uz = dz / d, off = wrapAngle(Math.atan2(ux, uz) - me.yaw);
      me.yaw += clamp(off, -4.5 * dt, 4.5 * dt);
      let v = v0 * me.speed * (Math.abs(off) > 1.2 ? 0.3 : 1), sx = 0, sz = 0;
      const a = life.ahead(me, Math.sin(me.yaw), Math.cos(me.yaw));
      if (a && a.d < 0.95) {
        // (Going the same way as them: fallen in behind at their pace. Else round them to the right.)
        const fx = Math.sin(me.yaw), fz = Math.cos(me.yaw), w = a.o && a.o.moving > 0.05 ? Math.sin(a.o.yaw) * fx + Math.cos(a.o.yaw) * fz : 0;
        if (w > 0.3) v = Math.min(v, a.o.moving * 0.9);
        else { sx = uz; sz = -ux; v *= 0.55; }
        // (Kept waiting behind someone stood still, a couple of seconds: given up, and off another way, rather than edging
        // round them right off the street.)
        if ((wait_ += dt) > 2) break;
      } else wait_ = 0;
      const step = Math.min(v * dt, d);
      me.x += ux * step + sx * v * dt * 0.7; me.z += uz * step + sz * v * dt * 0.7;
      me.y = G.landHeight(me.x, me.z);
      me.moving = v;
      me.play(gait, { fade: 0.3, sync: true, speed: clamp(v / v0, 0.4, 1.4) });
      yield;
    }
  } finally { me.moving = 0; if (me.act === ACT.WALK) me.act = ACT.IDLE; }
}

// Stood about at the side of the street, facing out across it, doing what they do.
function* loiter(me, key) {
  const L = phobosLanes()[me.lane], P = L.pts, a = P[Math.max(0, me.lk - 1)], b = P[Math.min(P.length - 1, me.lk + 1)];
  // (Across the street from the lane: its middle is to the lane's one side, sd (phobosLanes).)
  const ux = b[0] - a[0], uz = b[1] - a[1];
  if (Math.hypot(ux, uz) > 0.01) yield* turnTo(me, Math.atan2(uz * L.sd, -ux * L.sd) + (me.rng() - 0.5) * 0.8);
  me.act = ACT.IDLE;
  yield* idle(me, 8 + me.rng() * 22, key);
}

// Someone of the crowd stood about not far off, and free to be talked to.
// (Someone they know before a stranger a little nearer: src/folk/lines/crowd/meets.js.)
const knows = (a, b) => !!(MEETS[`${a.id}|${b.id}`] || MEETS[`${b.id}|${a.id}`]);
// Two of the crowd on the one body (a swap and the one it's made on, or two swaps of it): kept apart, never a knot of them,
// never stopped talking together. The owner, 2026-11-20: 'don't put a bunch of the same model with palette swaps next to
// each other'.
// (And two with the one face, a swap's worn head's or a body's own: folk.worker.js faceOf.)
const kin = (a, b) => (a.p.swapOf || a.p.id) === (b.p.swapOf || b.p.id) || (!!a.faceOf && a.faceOf === b.faceOf);
function partnerFor(me) {
  let best = null, bd = 28;
  for (const o of me.life.crowd) {
    if (o === me || o.parked || o.pairWith || o.moving || o.act !== ACT.IDLE || o.inScene || o.talking || kin(me, o)) continue;
    // (No further than ever, straight over open street; among those, someone they know first.)
    const d0 = Math.hypot(o.x - me.x, o.z - me.z), d = d0 - (knows(me, o) ? 8 : 0);
    if (d0 < 28 && d < bd) { bd = d; best = o; }
  }
  return best;
}

// What two of them say, stopped together: what they are to each other, if they know each other (meets.js), most often;
// else something of each of theirs (their own lines' chat: an opener and a reply, a quarrel, a bit of business); else
// the city's talk (CHATTER). [speaker, text, gesture] each.
const GEST = { open: ['talk', 'wave', 'greet', 'point'], reply: ['nod', 'laugh', 'talk', 'agree'], argue: ['angry', 'rant', 'complain', 'point'], deal: ['talk', 'agree', 'nod', 'scratch'] };
function exchange(me, o) {
  const r = me.rng(), pick = (a) => a[Math.floor(me.rng() * a.length)];
  const ab = MEETS[`${me.id}|${o.id}`], ba = MEETS[`${o.id}|${me.id}`], m = ab || ba;
  if (m && m.talk?.length && r < 0.75) {
    const [A, B] = ab ? [me, o] : [o, me], x = pick(m.talk);
    return x.lines.map(([text, g], k) => [k % 2 ? B : A, text, g || 'talk']);
  }
  const L = CROWD_LINES[me.id]?.chat, M = CROWD_LINES[o.id]?.chat;
  if (L?.open?.length && M?.reply?.length && r < 0.9) {
    const mood = me.rng();
    if (mood < 0.2 && L.argue?.length && M.argue?.length) return [[me, pick(L.argue), pick(GEST.argue)], [o, pick(M.argue), pick(GEST.argue)], [me, pick(L.argue), pick(GEST.argue)]];
    if (mood < 0.4 && L.deal?.length && M.deal?.length) return [[me, pick(L.deal), pick(GEST.deal)], [o, pick(M.deal), pick(GEST.deal)], [me, pick(L.reply || L.deal), pick(GEST.reply)]];
    const out = [[me, pick(L.open), pick(GEST.open)], [o, pick(M.reply), pick(GEST.reply)]];
    if (me.rng() < 0.6 && L.reply?.length) out.push([me, pick(L.reply), pick(GEST.reply)]);
    return out;
  }
  return CHATTER[Math.floor(me.rng() * CHATTER.length)].map((text, k) => [k % 2 ? o : me, text, k % 2 ? (me.rng() < 0.5 ? 'laugh' : 'talk') : 'talk']);
}

// Up to them, and a few words each way (aloud, if the player's near enough to hear: src/folk/lines/phobos.js CHATTER).
function* chatWith(me, o, key) {
  const life = me.life;
  o.pairWith = me; o.hold = 1;
  try {
    const a = Math.atan2(me.x - o.x, me.z - o.z);
    yield* walkLine(me, o.x + Math.sin(a) * 1.15, o.z + Math.cos(a) * 1.15, key);
    if (!me.alive(key) || o.parked || me.parked) return;
    const toO = Math.atan2(o.x - me.x, o.z - me.z);
    yield* turnTo(me, toO);
    me.face = toO; o.face = toO + Math.PI;
    me.look = [o.x, o.y + 1.55, o.z]; o.look = [me.x, me.y + 1.55, me.z];
    const lines = exchange(me, o), [px, , pz] = life.player;
    for (let k = 0; k < lines.length && me.alive(key) && !o.parked; k++) {
      const [who, text, g] = lines[k], dur = Math.min(6.5, Math.max(2.2, 1.4 + text.length * 0.055));
      who.gesture(g);
      if (Math.hypot(me.x - px, me.z - pz) < HEAR) life.emit({ type: 'say', i: who.i, text, dur, kind: 'small' });
      yield* wait(me, dur + 0.4, key);
    }
  } finally {
    o.pairWith = null; o.hold = 0; o.face = null; o.look = null;
    me.face = null; me.look = null;
  }
}

// Spoken to by one of the crowd: stood where they are till it's over.
function* hearOut(me, key) {
  me.act = ACT.IDLE;
  while (me.pairWith && me.alive(key) && !me.parked) yield;
}

// Between a script's end and the next block: stand, or sit on.
function* idleUntilNext(me) {
  const key = me.key;
  while (me.alive(key)) {
    if (me.posture === 'stand') yield* idle(me, 20, key); else yield;
  }
}

function* sleep(me, key) {
  const h = me.home, life = me.life;
  me.act = ACT.WALK;
  if (me.house !== h.i || me.snap) yield* goTo(me, ...h.inside, null, { key });
  const ok = yield* lieDown(me);
  if (!ok) { yield* idle(me, 5, key); return; }
  me.act = ACT.SLEEP;
  me.asleep = true;
  me.pose.wantYaw = 0;
  while (me.alive(key)) {
    if (me.woken) {
      // Woken by the stranger: sat up, until they've gone.
      yield* rise(me);
      me.act = ACT.SIT;
      while (me.woken && me.alive(key)) yield;
      if (!me.alive(key)) break;
      yield* wait(me, 2 + me.rng() * 2, key);
      yield* lieDown(me);
      me.act = ACT.SLEEP; me.asleep = true;
    }
    yield;
  }
  me.asleep = false;
  // Up, and a stretch.
  yield* rise(me);
  yield* wait(me, 1 + me.rng() * 2);
  yield* standUp(me);
  if (me.rng() < 0.5) yield* doClip(me, 'scratch', null, 3);
  void life;
}

// At home and about it: sat a while, by the fire, at a chest, upstairs; the children playing about.
function* atHome(me, key) {
  const h = me.home, life = me.life, town = life.town;
  me.act = ACT.IDLE;
  while (me.alive(key)) {
    yield;
    const r = me.rng();
    if (r < 0.45 && h.seats.length) {
      const s = town.seat(h, me.id, { table: false }) || town.seat(h, me.id, { table: false, level: 1 });
      if (s && town.claim(s, me.id)) {
        if (yield* sitOn(me, s, { key })) {
          me.act = ACT.SIT;
          yield* wait(me, 30 + me.rng() * 60, key);
        }
        if (me.posture === 'sit') yield* standUp(me);
        town.release(s, me.id);
        continue;
      }
    }
    if (r < 0.65 && h.hearth) {
      // Warming themselves: one of the two places either side of the fire, held while they're there (the cook's is the middle).
      const hs = h.hearth;
      h.warm ||= [-1, 1].map((sd) => ({ sd }));
      const w = h.warm.find((o) => town.free(o, me.id));
      if (w && town.claim(w, me.id)) {
        const fx = hs.dir[0], fz = hs.dir[1], x = hs.x - fx * 0.75 + fz * 0.62 * w.sd, z = hs.z - fz * 0.75 - fx * 0.62 * w.sd;
        try {
          if (yield* goTo(me, x, z, Math.atan2(hs.x - x, hs.z - z), { key })) yield* idle(me, 15 + me.rng() * 25, key, ['idle', 'idle_ual', 'relax']);
        } finally { town.release(w, me.id); }
        continue;
      }
    }
    if (r < 0.85) {
      const things = h.furniture.filter((f) => ['chest', 'shelf', 'barrel', 'sacks'].includes(f.kind) && f.y < 1.2);
      const t = things[Math.floor(me.rng() * things.length)];
      if (t) {
        const [cx, cz] = h.inside, dx = cx - t.x, dz = cz - t.z, dl = Math.hypot(dx, dz) || 1;
        const off = t.kind === 'shelf' ? 0.75 : 0.8;
        if (yield* goTo(me, t.x + dx / dl * off, t.z + dz / dl * off, Math.atan2(-dx, -dz), { key })) {
          yield* doClip(me, t.kind === 'chest' ? 'open_chest' : 'interact', key);
          if (me.rng() < 0.5) yield* doClip(me, 'pick_up', key);
          yield* idle(me, 4 + me.rng() * 6, key);
        }
        continue;
      }
    }
    // A while stood about the room.
    const p = life.ground.nearestOn(0, life.townPart, h.inside[0] + (me.rng() - 0.5) * 3, h.inside[1] + (me.rng() - 0.5) * 3, 2);
    if (p && (yield* walkTo(me, p[0], p[1], { key }))) yield* idle(me, 10 + me.rng() * 20, key, me.child ? ['idle', 'look_around', 'jump', 'scratch'] : me.p.idles);
    else yield* idle(me, 5, key);
  }
}

// Whoever cooks in the house, at its hearth: the pot, the fire, the table laid.
function* cook(me, key) {
  const h = me.home, town = me.life.town, hs = h.hearth;
  if (!hs || !town.claim(hs, me.id)) { yield* atHome(me, key); return; }
  me.act = ACT.COOK;
  yield* goTo(me, hs.x, hs.z, Math.atan2(hs.dir[0], hs.dir[1]), { key });
  // (Stood to it, the pot tended at arm's length: crouched at the fire, a cook read as leaping into it.)
  const clips = ['interact', 'idle_ual', 'interact', 'pick_up', 'interact', 'look_around'];
  let n = 0;
  while (me.alive(key)) {
    const c = clips[n++ % clips.length];
    if (c === 'idle_ual') yield* idle(me, 4 + me.rng() * 6, key, ['idle_ual', 'idle']);
    else yield* doClip(me, c, key);
    // Now and then a dish to the table.
    if (n % 5 === 0 && h.tables.length && me.alive(key)) {
      const t = h.tables.find((q) => q.level === 0) || h.tables[0];
      me.carrying = true;
      const side = [t.x, t.z + t.hz + 0.45];
      if (yield* goTo(me, side[0], side[1], Math.PI, { key, level: t.level })) yield* doClip(me, 'interact', key);
      me.carrying = false;
      yield* goTo(me, hs.x, hs.z, Math.atan2(hs.dir[0], hs.dir[1]), { key });
    }
  }
  town.release(hs, me.id);
}

// What's set before someone at table: a trencher, a cup and bread at a meal, a tankard at the inn. The renderer draws it on the
// table in front of their seat (Renderer.dish), until they get up.
function setPlace(me, h, s, kind) {
  const t = s.table >= 0 && h.tables[s.table];
  if (!t) return;
  const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
  const inside = (x, z, m) => Math.abs(x - t.x) < t.hx - m && Math.abs(z - t.z) < t.hz - m;
  // Out from the seat the way it faces, to just inside the table's near edge.
  let d = 0.2;
  while (d < 1.6 && !inside(s.x + fx * d, s.z + fz * d, 0.1)) d += 0.04;
  if (d >= 1.6) return;
  d += 0.08;
  const x = clamp(s.x + fx * d, t.x - t.hx + 0.14, t.x + t.hx - 0.14), z = clamp(s.z + fz * d, t.z - t.hz + 0.14, t.z + t.hz - 0.14);
  me.dish = true;
  me.life.emit({ type: 'dish', id: me.i, on: true, kind, at: [x, t.y, z], yaw: s.yaw });
}
function clearPlace(me) {
  if (!me.dish) return;
  me.dish = false;
  me.life.emit({ type: 'dish', id: me.i, on: false });
}

// At their table, eating, with whoever else is: the right hand to the mouth and back, the left on the board.
function* eat(me, key, h) {
  const town = me.life.town;
  const s = town.seat(h, me.id) || town.seat(h, me.id, { table: false }) || town.seat(h, me.id, { level: 1 });
  if (!s || !town.claim(s, me.id)) { yield* atHome(me, key); return; }
  me.act = ACT.EAT;
  if (!(yield* sitOn(me, s, { key }))) { town.release(s, me.id); yield* atHome(me, key); return; }
  setPlace(me, h, s, 'setting');
  try {
    while (me.alive(key)) {
      yield* wait(me, 2.5 + me.rng() * 5, key);
      if (!me.alive(key)) break;
      if (me.hold <= 0) me.layer('eat', { from: 'RightShoulder', weight: 0.55, fade: 0.35, dur: 2.4 });
    }
  } finally { clearPlace(me); }
  yield* standUp(me);
  town.release(s, me.id);
}

// Their trade, at their workplace.
function* work(me, key, w, helping = false) {
  const life = me.life, town = life.town;
  if (!w) { yield* atHome(me, key); return; }
  me.act = ACT.WORK;
  if (w.place) { yield* outdoorWork(me, key, life.town.places[w.place], w); return; }
  const h = town.house(w.house);
  if (w.forge) { yield* forge(me, key); return; }
  // Sitting work: the reeve's ledgers, Orrin's books.
  if (w.seat) {
    const tables = h.tables.filter((t) => t.level === 0);
    const t = w.seat === 'corner' ? tables.sort((a, b) => a.hx * a.hz - b.hx * b.hz)[0] : tables.sort((a, b) => b.hx * b.hz - a.hx * a.hz)[0];
    const seats = h.seats.filter((s) => s.table === h.tables.indexOf(t) && town.free(s, me.id));
    const s = seats[0] || town.seat(h, me.id);
    if (s && town.claim(s, me.id) && (yield* sitOn(me, s, { key }))) {
      me.act = ACT.SIT;
      while (me.alive(key)) {
        me.reading = me.hold <= 0;
        yield* wait(me, 6 + me.rng() * 10, key);
        if (me.alive(key) && me.hold <= 0 && me.rng() < 0.4) me.layer(me.rng() < 0.5 ? 'scratch' : 'eat', { from: 'RightShoulder', weight: 0.6, dur: 2.5 });
      }
      me.reading = false;
      yield* standUp(me);
      town.release(s, me.id);
    } else yield* atHome(me, key);
    return;
  }
  // Standing work: at the hearth, or off a piece of furniture.
  let spot = null;
  if (w.hearth || w.oven) {
    const hs = w.oven ? h.oven : h.hearth;
    if (hs && town.claim(hs, me.id)) spot = { x: hs.x, z: hs.z, yaw: Math.atan2(hs.dir[0], hs.dir[1]), level: 0, claim: hs };
  } else {
    const level = w.level ?? 0;
    const list = h.furniture.filter((f) => f.kind === w.near && f.level === level && (f.kind !== 'barrel' || f.y < 1));
    const [cx, cz] = h.inside;
    // A piece nobody's at; the middle one of a row first.
    list.sort((a, b) => Math.hypot(a.x - cx, a.z - cz) - Math.hypot(b.x - cx, b.z - cz));
    for (const f of list) {
      if (!town.free(f, me.id) && !w.watch) continue;
      let x, z, yaw;
      if (f.kind === 'loom') { x = f.x; z = f.z; yaw = Math.atan2(f.dir[0], f.dir[1]); } else {
        const mid = life.ground.homes[h.i + 1];
        const mx = mid ? (mid.x0 + mid.x1) / 2 : h.x, mz = mid ? (mid.z0 + mid.z1) / 2 : h.z;
        let dx = mx - f.x, dz = mz - f.z;
        const dl = Math.hypot(dx, dz) || 1;
        dx /= dl; dz /= dl;
        // (Clear of its edge the way they come at it, for a long piece: the coffin maker had stood 0.75 from the trestle's middle,
        // in the coffin on it, the critics.)
        const edge = f.hx != null && f.hz != null ? Math.min(f.hx / Math.max(1e-3, Math.abs(dx)), f.hz / Math.max(1e-3, Math.abs(dz))) : 0;
        const off = Math.max((f.r || 0) + (w.off ?? 0.8), edge + 0.35);
        x = f.x + dx * off; z = f.z + dz * off;
        if (w.watch) { const a = (hash(me.id) - 0.5) * 1.6; const c = Math.cos(a), s = Math.sin(a); [dx, dz] = [dx * c - dz * s, dx * s + dz * c]; x = f.x + dx * off; z = f.z + dz * off; }
        yaw = w.faceRoom ? Math.atan2(dx, dz) : Math.atan2(-dx, -dz);
      }
      if (!w.watch) town.claim(f, me.id);
      spot = { x, z, yaw, level, claim: w.watch ? null : f };
      break;
    }
  }
  if (!spot) { yield* atHome(me, key); return; }
  if (!(yield* goTo(me, spot.x, spot.z, spot.yaw, { key, level: spot.level }))) { yield* idle(me, 10, key); return; }
  const clips = w.clips || ['idle'];
  let n = Math.floor(me.rng() * clips.length);
  while (me.alive(key)) {
    yield;
    if (w.watch) { const o = life.byId[w.watch]; me.look = o ? [o.x, o.y + 1.2, o.z] : null; }
    if (w.serve && me.rng() < w.serve) { yield* serve(me, key, h, spot); continue; }
    const c = clips[n++ % clips.length];
    if (me.hold > 0) { yield* idle(me, 2, key); continue; }
    if (c === 'crouch') { me.posture = 'crouch'; yield* doClip(me, 'crouch', key, 3 + me.rng() * 4); me.posture = 'stand'; me.play('idle', { fade: 0.5 }); continue; }
    const cl = life.clips.clips[c];
    if (['idle', 'idle_ual', 'fold_arms', 'fold_arms_ual', 'wait', 'look_around', 'relax'].includes(c)) yield* idle(me, 4 + me.rng() * 8, key, [c]);
    else yield* doClip(me, c, key, cl.loop ? 6 + me.rng() * 10 : undefined);
    if (w.carry && n % 4 === 0 && me.alive(key)) {
      // A sack out to the cart, and back.
      const pl = town.places[w.carry];
      me.carrying = true;
      if (pl && (yield* goTo(me, pl.at[0], pl.at[1], pl.yaw ?? 0, { key }))) yield* doClip(me, 'interact', key);
      me.carrying = false;
      if (me.alive(key)) yield* goTo(me, spot.x, spot.z, spot.yaw, { key, level: spot.level });
    }
  }
  me.look = null;
  if (spot.claim) town.release(spot.claim, me.id);
  void helping;
}

// Where the smith stands at his anvil, out in his yard (STATIONS in src/folk/smithy.js): { x, y, z, yaw }.
export function forgeSpot(town, ground) {
  void town;
  const s = STATIONS.anvil;
  return { x: s.x, y: ground ? ground.heightFor(s.x, s.z, 0.5) : 0, z: s.z, yaw: s.yaw };
}

// The clips that put his hands where they have to be themselves. Under anything else (walking, standing about, a word with
// someone), what he's holding is held as he carries it: the tongs out before him in his left hand, his right shut on
// whatever's in it (SMITH_CLIPS.carry, laid over the arm or the hand alone).
const SMITH_WORK = new Set(Object.values(SMITH_CLIPS).filter((v) => typeof v === 'string' && v !== SMITH_CLIPS.carry));
function smithHands(me) {
  const k = me.kit, c = me.pose.a.clip;
  // (A gesture laid over him by the talk has the arms for as long as it lasts.)
  if (me.layerUntil) { me.kitLayer = null; return; }
  const want = (k.tongs || k.tool) && !(c && SMITH_WORK.has(c.name)) ? (k.tongs ? 'LeftShoulder,RightHand' : 'RightHand') : null;
  if (want === me.kitLayer) return;
  if (want) me.pose.layer(SMITH_CLIPS.carry, { from: want, weight: 1, fade: 0.22 });
  else me.pose.layer(null, { fade: 0.22 });
  me.kitLayer = want;
}
// What the axe says back to him, a breath after he's spoken to it: a balloon of its own, over the rack.
function axeAnswers(me) {
  const r = me.axeReply;
  if (!r || me.life.clock < r.at) return;
  me.axeReply = null;
  me.life.emit({ type: 'say', i: -1, who: 'The axe', at: inYard(STATIONS.axe, [0, RACK.hook - 0.1, RACK.off]), text: r.text, dur: 3.4, kind: 'small' });
}

// The smith's day in his yard. A piece of iron's worked through two or three heats: the tongs taken up off the hearth, the
// bellows pulled till the iron's the right colour, the iron drawn and carried to the anvil, the hammer taken up off it and
// a run of blows laid on (each down on the iron: tools/folk/smith_clips.mjs), the hammer laid down, and back to the fire;
// then into the slack tub, and the tongs back on the hearth. Between irons he files the blade on his bench, or carries it to
// the grindstone, or stands back with his arms folded; and first thing every day, and now and then after, he takes the rag
// from his belt to the great axe on its rack, and wishes it good morning. me.kit says what's in his hands and what he's at
// (src/folk/folk.worker.js puts each thing there, or where it lies). Everything's put back where it lives before he goes
// anywhere: the iron in the fire, the hammer on the anvil, the blade and the file on the bench, the rag in his belt.
function* forge(me, key) {
  const life = me.life, town = life.town, C = SMITH_CLIPS, clip = (n) => life.clips.clips[n];
  const K = me.kit || (me.kit = newKitState());
  const yard = town.places.smithy;
  if (!town.claim(yard, me.id)) { yield* atHome(me, key); return; }
  const at = function* (name, k) { const s = STATIONS[name]; return yield* goTo(me, s.x, s.z, s.yaw, { key: k, level: 0 }); };
  // A clip played through, forwards or backwards; then() at the moment `when` of it (as the clip counts, either way).
  const run = function* (name, o = {}) {
    const dur = clip(name).dur, back = !!o.back, when = o.when === undefined ? -1 : back ? dur - o.when : o.when;
    me.play(name, { fade: o.fade ?? 0.25, restart: true, speed: back ? -1 : 1 });
    let fired = when < 0;
    for (let u = 0; u < dur - 0.04; u += me.dt) {
      if (!fired && u >= when) { fired = true; o.then(); }
      if (o.each) o.each(back ? dur - u : u);
      yield;
    }
    if (!fired) o.then();
  };
  // Someone's talking to him: he stands and hears them out, whatever's in his hands.
  const heard = function* () { while (me.hold > 0 && me.alive(key)) yield* idle(me, 1.5, key, [K.tool === 'hammer' && K.tongs ? C.hold : 'idle_ual']); };
  const ok = () => me.alive(key);
  // Each thing taken up, and put back: his hand's on it (or off it) at the clip's moment.
  const take = (name, what) => run(name, { when: C.takeAt, then: () => { K.tool = what; } });
  const put = (name) => run(name, { back: true, when: C.takeAt, then: () => { K.tool = null; } });
  const said = (kind) => {
    const [px, , pz] = life.player;
    if (Math.hypot(px - me.x, pz - me.z) > 11 || me.talking || me.inScene) return;
    const list = AXE_SAID[kind], n = (me.axeSaid = (me.axeSaid || 0) + 1), [his, its] = list[(n + Math.floor(hash(`${life.day}`) * list.length)) % list.length];
    life.emit({ type: 'say', i: me.i, text: his, dur: 3.6, kind: 'bark' });
    if (its) me.axeReply = { at: life.clock + 3.2, text: its };
  };

  // The iron: heats at the fire and the anvil, and the quench.
  const iron = function* () {
    if (!(yield* at('fire', key))) return;
    yield* run(C.tongs, { when: C.tongsAt, then: () => { K.tongs = true; K.inFire = true; } });
    const heats = 2 + Math.floor(me.rng() * 2);
    for (let h = 0; h < heats && ok(); h++) {
      // The bellows: whole pulls, so the rope's never left half down.
      K.inFire = true;
      const pulls = 4 + Math.floor(me.rng() * 4);
      me.play(C.pump, { fade: 0.3, restart: true });
      for (let u = 0; u < pulls * C.pumpDur - 0.03; u += me.dt) { K.pump = pumpAt(me.pose.time); yield; }
      K.pump = 0;
      yield* run(C.draw, { fade: 0.15, when: 0.4, then: () => { K.inFire = false; } });
      if (!(yield* at('anvil', null))) break;
      yield* run(C.set);
      yield* take(C.take, 'hammer');
      // (Whole blows, so it never stops with the hammer in the air.)
      const blow = clip(C.blow).dur;
      yield* doClip(me, C.blow, null, blow * (6 + Math.floor(me.rng() * 5)) - 0.05, { fade: 0.2 });
      if (ok() && me.rng() < 0.6) {
        yield* heard();
        yield* idle(me, 2.5 + me.rng() * 2.5, key, [C.hold]);
        yield* doClip(me, C.blow, null, blow * (4 + Math.floor(me.rng() * 4)) - 0.05, { fade: 0.25 });
      }
      yield* put(C.take);
      yield* run(C.set, { back: true });
      if (h + 1 < heats && ok()) {
        if (!(yield* at('fire', null))) break;
        yield* run(C.draw, { back: true, when: 0.4, then: () => { K.inFire = true; } });
      }
    }
    if (K.tongs && !K.inFire && ok()) {
      // Into the tub with it.
      if (yield* at('tub', null)) {
        yield* run(C.quench, { each: (t) => {
          const was = K.quench;
          K.quench = t >= C.quenchAt && t < C.quenchAt + 1.3;
          if (K.quench && !was) life.emit({ type: 'work', kind: 'quench', at: inYard(STATIONS.tub, [0, 0.6, 0.66]) });
        } });
        K.quench = false;
      }
    }
  };
  // The tongs back across the hearth, wherever he's got to with them.
  const leaveTongs = function* () {
    if (!K.tongs) return;
    if (yield* at('fire', null)) {
      if (!K.inFire) yield* run(C.draw, { back: true, when: 0.4, then: () => { K.inFire = true; } });
      yield* run(C.tongs, { back: true, when: C.tongsAt, then: () => { K.tongs = false; } });
    }
    K.tongs = false; K.inFire = false; K.pump = 0;
  };
  // The blade: filed on the bench, and now and then taken to the stone.
  const bench = function* () {
    if (!(yield* at('bench', key))) return;
    yield* take(C.fileTake, 'file');
    yield* doClip(me, C.file, key, clip(C.file).dur * (5 + Math.floor(me.rng() * 5)) - 0.05, { fade: 0.3 });
    yield* put(C.fileTake);
    if (!ok() || me.rng() < 0.45) return;
    yield* take(C.bladeTake, 'blade');
    if (yield* at('wheel', null)) {
      K.grind = true;
      yield* doClip(me, C.grind, key, clip(C.grind).dur * (4 + Math.floor(me.rng() * 4)) - 0.05, { fade: 0.4 });
      K.grind = false;
      // (He looks along the edge he's put on it.)
      if (ok()) yield* idle(me, 2 + me.rng() * 2, key, ['idle_ual']);
    }
    if (yield* at('bench', null)) yield* put(C.bladeTake);
    K.tool = null;
  };
  // The axe: the rag out of his belt, round and round its blades, and a word with it.
  const axe = function* (morning) {
    if (!(yield* at('axe', key))) return;
    me.look = inYard(STATIONS.axe, [0, RACK.hook - 0.55, RACK.off]);
    said(morning ? 'morning' : 'day');
    if (morning) yield* doClip(me, 'bow', key, 2.6, { fade: 0.4 });
    yield* take(C.ragTake, 'rag');
    K.polish = true;
    yield* doClip(me, C.polish, key, clip(C.polish).dur * (2 + Math.floor(me.rng() * 2)) - 0.05, { fade: 0.4 });
    K.polish = false;
    yield* put(C.ragTake);
    if (ok()) { said('after'); yield* idle(me, 3 + me.rng() * 3, key, ['fold_arms_ual', 'idle_ual']); }
    me.look = null;
  };

  try {
    while (ok()) {
      yield;
      yield* heard();
      if (!ok()) break;
      // First thing, every day: good morning to the axe.
      if (me.axeDay !== life.day) { me.axeDay = life.day; yield* axe(true); continue; }
      yield* iron();
      yield* leaveTongs();
      if (!ok()) break;
      yield* heard();
      const r = me.rng();
      if (r < 0.42) yield* bench();
      else if (r < 0.62) yield* axe(false);
      else yield* idle(me, 5 + me.rng() * 6, key, ['fold_arms_ual', 'look_around', 'idle_ual']);
    }
    // (His hour's up: everything's put back before he walks off. Not if he's running for his life.)
    if (!me.alarm) {
      K.grind = K.polish = K.quench = false; K.pump = 0;
      if (K.tool === 'hammer') { if (yield* at('anvil', null)) yield* put(C.take); if (K.tongs) yield* run(C.set, { back: true }); }
      else if (K.tool === 'rag') yield* put(C.ragTake);
      else if (K.tool) { if (yield* at('bench', null)) yield* put(K.tool === 'file' ? C.fileTake : C.bladeTake); }
      K.tool = null;
      yield* leaveTongs();
    }
  } finally { Object.assign(K, newKitState()); me.look = null; town.release(yard, me.id); }
}

// Out to a table in the inn with a jug, and back.
function* serve(me, key, h, spot) {
  const town = me.life.town;
  const sat = me.life.folk.filter((o) => o.posture === 'sit' && o.seat && o.house === h.i && o.seat.table >= 0 && o !== me);
  if (!sat.length) { yield* idle(me, 6, key); return; }
  const o = sat[Math.floor(me.rng() * sat.length)];
  const t = h.tables[o.seat.table];
  // Stand at the table's end nearest them.
  const ex = Math.abs(o.x - t.x) / (t.hx || 1) > Math.abs(o.z - t.z) / (t.hz || 1);
  const sx = ex ? t.x + Math.sign(o.x - t.x) * (t.hx + 0.45) : o.x, sz = ex ? o.z : t.z + Math.sign(o.z - t.z) * (t.hz + 0.45);
  // (One at a time to a table: two with jugs had walked to the same end of it and stood in each other.)
  const waiting = (t.served ||= {});
  if (!town.free(waiting, me.id)) { yield* idle(me, 4, key); return; }
  town.claim(waiting, me.id);
  me.carrying = true;
  try {
    if (yield* goTo(me, sx, sz, Math.atan2(t.x - sx, t.z - sz), { key })) {
      me.look = [o.x, o.y + 1, o.z];
      yield* doClip(me, 'interact', key);
      me.carrying = false;
      yield* idle(me, 2 + me.rng() * 3, key, ['talk', 'idle']);
      me.look = null;
    }
  } finally { town.release(waiting, me.id); me.carrying = false; }
  me.carrying = false;
  if (me.alive(key)) yield* goTo(me, spot.x, spot.z, spot.yaw, { key });
  void town;
}

// Out of doors: the fields, the woodpile, the herb beds. A spot within the place, the work there, another spot.
function* outdoorWork(me, key, pl, w) {
  const G = me.life.ground;
  if (!pl) { yield* idle(me, 10, key); return; }
  while (me.alive(key)) {
    yield;
    const a = me.rng() * TAU, r = (pl.r || 0.3) * Math.sqrt(me.rng());
    const p = G.nearestOn(0, me.life.townPart, pl.at[0] + Math.sin(a) * r, pl.at[1] + Math.cos(a) * r, 2) || pl.at;
    let yaw = pl.yaw ?? me.rng() * TAU;
    if (!(yield* walkTo(me, p[0], p[1], { key }))) { yield* idle(me, 5, key); continue; }
    // (Watching someone at their work: turned to them, and their eyes on them.)
    const seen = w.watch && me.life.byId[w.watch];
    if (seen && seen.act === ACT.WORK && Math.hypot(seen.x - me.x, seen.z - me.z) < 9) { yaw = Math.atan2(seen.x - me.x, seen.z - me.z); me.look = [seen.x, seen.y + 1.3, seen.z]; } else if (w.watch) me.look = null;
    yield* turnTo(me, yaw);
    const clips = w.clips || pl.clips || ['idle'];
    for (let k = 0; k < 2 + me.rng() * 3 && me.alive(key); k++) {
      const c = clips[Math.floor(me.rng() * clips.length)];
      const cl = me.life.clips.clips[c];
      if (c === 'pick_up' || c === 'interact') yield* doClip(me, c, key);
      else yield* doClip(me, c, key, cl.loop ? 8 + me.rng() * 14 : undefined);
    }
    yield* idle(me, 3 + me.rng() * 5, key, ['idle', 'look_around', 'scratch']);
  }
  if (w.watch) me.look = null;
}

// Keeping their stall: the wares set out, the day's trade, packed up at dusk and carried home.
function* stall(me, key) {
  const life = me.life, pl = life.town.places[me.p.stall];
  if (!pl) { yield* work(me, key, WORK[me.p.work]); return; }
  me.act = ACT.WALK;
  if (!(yield* goTo(me, pl.at[0], pl.at[1], pl.yaw, { key }))) { yield* idle(me, 10, key); return; }
  if (!me.snap) {
    yield* doClip(me, 'interact', key);
    yield* doClip(me, 'pick_up', key);
    yield* doClip(me, 'interact', key);
  }
  me.act = ACT.SHOP;
  me.shopOpen = true;
  life.emit({ type: 'stall', id: pl.id, open: true });
  try {
    while (me.alive(key)) yield* idle(me, 30, key, ['idle', ...me.p.idles, 'wait']);
    // Packing up.
    me.act = ACT.WORK;
    me.shopOpen = false;
    life.emit({ type: 'stall', id: pl.id, open: false });
    yield* doClip(me, 'interact', null);
    yield* doClip(me, 'pick_up', null);
    me.carrying = true;
    yield* goTo(me, ...me.home.inside, null, {});
    me.carrying = false;
  } finally {
    if (me.shopOpen) { me.shopOpen = false; life.emit({ type: 'stall', id: pl.id, open: false }); }
  }
}

// Their own counter at home: the herbalist's table.
function* shopAtHome(me, key) {
  me.shopOpen = true;
  try { yield* work(me, key, { house: me.home.key, seat: 'table', read: false }); } finally { me.shopOpen = false; }
}

// To a stall that's open, or the well, and home with something.
function* errand(me, key) {
  const life = me.life, town = life.town;
  const open = life.folk.filter((o) => o.shopOpen && o.p.stall && o !== me);
  me.act = ACT.WALK;
  if (open.length && me.rng() < 0.8) {
    const k = open[Math.floor(me.rng() * open.length)], pl = town.places[k.p.stall];
    const [fx, fz] = pl.front;
    const queue = life.join(`q:${pl.id}`, me), n = queue.members.indexOf(me);
    const back = n * 0.9, dx = fx - pl.at[0], dz = fz - pl.at[1], dl = Math.hypot(dx, dz) || 1;
    if (yield* goTo(me, fx + dx / dl * back, fz + dz / dl * back, Math.atan2(-dx, -dz), { key })) {
      while (me.alive(key) && queue.members.indexOf(me) > 0) { me.look = [k.x, k.y + 1.4, k.z]; yield* idle(me, 2, key, ['wait', 'idle']); }
      if (me.alive(key)) {
        yield* goTo(me, fx, fz, Math.atan2(-dx, -dz), { key });
        me.look = [k.x, k.y + 1.4, k.z]; k.look = [me.x, me.y + 1.4, me.z];
        me.act = ACT.GATHER;
        life.emit({ type: 'trade', who: me.i, keeper: k.i });
        yield* idle(me, 8 + me.rng() * 10, key, ['talk', 'idle', 'agree']);
        yield* doClip(me, 'pick_up', key);
        k.look = null; me.look = null;
      }
    }
    life.leave(`q:${pl.id}`, me);
  } else {
    const w = town.places.well;
    if (yield* goTo(me, w.at[0] + 1.2, w.at[1], -Math.PI / 2, { key })) { yield* doClip(me, 'interact', key); yield* doClip(me, 'pick_up', key); }
  }
  me.carrying = true;
  yield* goTo(me, ...me.home.inside, null, { key });
  me.carrying = false;
  if (me.alive(key)) yield* atHome(me, key);
}

// Stood in a ring in the square, talking.
function* gather(me, key, ids = ['well', 'square_n', 'square_s', 'square_e', 'inn_door']) {
  const life = me.life;
  // The busiest place that has room, mostly.
  const pick = ids.map((id) => life.town.places[id]).filter(Boolean).sort((a, b) => (life.groups.get(b.id)?.members.length || 0) - (life.groups.get(a.id)?.members.length || 0));
  const pl = pick.find((p) => (life.groups.get(p.id)?.members.length || 0) < p.cap && me.rng() < 0.7) || pick[Math.floor(me.rng() * pick.length)];
  life.join(pl.id, me);
  me.act = ACT.GATHER;
  me.group = pl.id;
  try {
    let [x, z, yaw] = life.ring(pl.id, me, ...pl.at);
    yield* goTo(me, x, z, yaw, { key });
    while (me.alive(key)) {
      yield* idle(me, 3, key);
      // The ring shifts as people come and go.
      const [nx, nz, nyaw] = life.ring(pl.id, me, ...pl.at);
      if (Math.hypot(nx - x, nz - z) > 0.5 && me.hold <= 0) { [x, z, yaw] = [nx, nz, nyaw]; yield* goTo(me, x, z, yaw, { key }); }
      else if (Math.abs(wrapAngle(nyaw - me.yaw)) > 0.3 && me.hold <= 0) { yaw = nyaw; yield* turnTo(me, yaw); }
    }
  } finally { me.group = null; }
}

// About the streets: a few places in turn, a while at each.
function* stroll(me, key) {
  const life = me.life, pts = [...ROUND, ...PLACES.filter((p) => p.kind === 'gather').map((p) => p.at)].filter((p) => !wearsT(me.p) || p[0] < T_CLEAR - 4);
  me.act = ACT.WALK;
  while (me.alive(key)) {
    yield;
    const p = pts[Math.floor(me.rng() * pts.length)];
    const q = life.ground.nearestOn(0, life.townPart, p[0] + (me.rng() - 0.5) * 3, p[1] + (me.rng() - 0.5) * 3, 2);
    if (!q || !(yield* walkTo(me, q[0], q[1], { key }))) { yield* idle(me, 4, key); continue; }
    yield* idle(me, 6 + me.rng() * 14, key, ['look_around', 'idle', ...me.p.idles]);
  }
}

// An evening at the Tolling Bell: sat with a drink, or stood by the fire; the songs, the dancing.
function* evening(me, key) {
  const life = me.life, town = life.town, h = life.inn;
  me.act = ACT.WALK;
  const s = town.seat(h, me.id) || town.seat(h, me.id, { table: false });
  if (s && town.claim(s, me.id) && (yield* sitOn(me, s, { key }))) {
    me.act = ACT.INN;
    setPlace(me, h, s, 'tankard');
    try { while (me.alive(key)) {
      yield* wait(me, 5 + me.rng() * 9, key);
      if (!me.alive(key) || me.hold > 0) continue;
      const singer = life.folk.find((o) => o.act === ACT.PERFORM && o.house === h.i);
      me.look = singer && me.rng() < 0.7 ? [singer.x, singer.y + 1.4, singer.z] : null;
      const r = me.rng();
      if (r < 0.5) me.layer('eat', { from: 'RightShoulder', weight: 0.55, fade: 0.35, dur: 2.4 });
      else if (r < 0.62) me.layer(singer ? 'clap' : 'laugh', { from: 'Spine2', weight: 0.75, dur: 3 });
      else if (r < 0.7) me.layer('talk', { from: 'Spine2', weight: 0.7, dur: 4 });
    } } finally { clearPlace(me); }
    me.look = null;
    yield* standUp(me);
    town.release(s, me.id);
  } else {
    // No seat: stood with the others by the fire.
    yield* gatherAt(me, key, 'inn_stand', h.hearth ? [h.hearth.x - h.hearth.dir[0] * 1.6, h.hearth.z - h.hearth.dir[1] * 1.6] : h.inside, ACT.INN);
  }
}

function* gatherAt(me, key, id, at, act = ACT.GATHER) {
  const life = me.life;
  life.join(id, me);
  me.act = act;
  me.group = id;
  try {
    const [x, z, yaw] = life.ring(id, me, at[0], at[1], 0.7);
    yield* goTo(me, x, z, yaw, { key });
    while (me.alive(key)) yield* idle(me, 6, key);
  } finally { me.group = null; life.leave(id, me); }
}

// Nell's songs, the children dancing to them, at the inn of an evening.
function* perform(me, key) {
  const life = me.life, st = life.stage;
  const singer = me.id === 'nell';
  const a = singer ? 0 : me.id === 'pip' ? 2.2 : -2.2;
  const x = st.x + Math.sin(a) * (singer ? 0 : 1.3), z = st.z + Math.cos(a) * (singer ? 0 : 1.3);
  const yaw = Math.atan2(life.inn.x - x, life.inn.z - z);
  if (!(yield* goTo(me, x, z, yaw, { key }))) { yield* idle(me, 10, key); return; }
  me.act = ACT.PERFORM;
  let n = Math.floor(hash(`${me.id}${life.day}`) * 4);
  while (me.alive(key)) {
    const song = singer ? STAGE_SONGS[n++ % 4] : DANCES[n++ % DANCES.length];
    yield* doClip(me, song, key, Math.min(life.clips.clips[song].dur, 16));
    me.act = ACT.IDLE;
    yield* idle(me, 6 + me.rng() * 10, key, singer ? ['bow', 'idle', 'wait'] : ['idle', 'jump', 'cheer']);
    me.act = ACT.PERFORM;
  }
}

// The children at play, in a game of everyone at the place: tag, the Knight and the Tessariels, a ring, stones.
function* play(me, key, id) {
  const life = me.life;
  const places = ['green', 'square_play'];
  id = id || places[me.home.x < 0 || me.p.home === 'chandler' ? 0 : 1];
  if (me.id === 'bryony' && me.rng() < 0.6) { yield* bones(me, key); return; }
  const pl = life.town.places[id];
  const g = life.join(id, me);
  me.act = ACT.PLAY;
  try {
    const p = life.ground.nearestOn(0, life.townPart, pl.at[0] + (me.rng() - 0.5) * 3, pl.at[1] + (me.rng() - 0.5) * 3, 3) || pl.at;
    yield* walkTo(me, p[0], p[1], { key, gait: me.snap ? undefined : 'jog' });
    while (me.alive(key)) {
      yield;
      const game = gameAt(life, id, g);
      if (game.kind === 'tag') yield* tag(me, key, game, pl);
      else if (game.kind === 'knight') yield* knight(me, key, game, pl);
      else if (game.kind === 'circle') yield* circle(me, key, game, pl, id);
      else yield* throwing(me, key, game, pl);
    }
  } finally { life.leave(id, me); }
}

function gameAt(life, id, g) {
  let game = life.games.get(id);
  if (!game || life.clock > game.until || !g.members.includes(game.it)) {
    const n = game ? game.n + 1 : Math.floor(hash(id + life.day) * GAMES.length);
    const kids = g.members;
    game = { n, kind: kids.length < 2 ? 'throw' : GAMES[n % GAMES.length], until: life.clock + 50 + hash(`${id}${n}`) * 50, it: kids[Math.floor(hash(`${id}it${n}`) * kids.length)] || null };
    life.games.set(id, game);
  }
  return game;
}

// One's it: after the nearest; the rest away from them, and the caught one's it.
function* tag(me, key, game, pl) {
  const life = me.life;
  while (me.alive(key) && life.games.get(pl.id) === game && life.clock < game.until) {
    yield;
    const it = game.it;
    let tx, tz, gait;
    if (it === me) {
      const others = life.groups.get(pl.id)?.members.filter((o) => o !== me) || [];
      const prey = others.sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0];
      if (!prey) return;
      tx = prey.x; tz = prey.z; gait = 'run';
      if (Math.hypot(prey.x - me.x, prey.z - me.z) < 0.7) {
        game.it = prey; game.tagged = life.clock;
        yield* doClip(me, me.rng() < 0.5 ? 'cheer' : 'jump', key, 1.6);
        continue;
      }
    } else if (it && life.clock - (game.tagged || 0) > 1.5) {
      const dx = me.x - it.x, dz = me.z - it.z, d = Math.hypot(dx, dz) || 1;
      if (d > 5) { yield* idle(me, 1, key, ['idle', 'look_around']); continue; }
      // Away from them, but not out of the place.
      tx = me.x + dx / d * 3; tz = me.z + dz / d * 3;
      const ox = tx - pl.at[0], oz = tz - pl.at[1], od = Math.hypot(ox, oz);
      if (od > pl.r) { tx = pl.at[0] + ox / od * pl.r * 0.8 - dz / d * 2; tz = pl.at[1] + oz / od * pl.r * 0.8 + dx / d * 2; }
      gait = d < 2.5 ? 'run' : 'jog';
    } else { yield* idle(me, 0.5, key, ['idle']); continue; }
    // A short dash, then look again.
    yield* dash(me, tx, tz, gait, 0.7);
  }
}

// Running straight at a point on open ground, for a little while.
function* dash(me, tx, tz, gait, s) {
  const G = me.life.ground, v = me.stride[gait] || 2.5;
  me.play(gait, { fade: 0.25, sync: true });
  for (let t = 0; t < s; t += me.dt) {
    const dx = tx - me.x, dz = tz - me.z, d = Math.hypot(dx, dz);
    const want = Math.atan2(dx, dz);
    me.yaw += clamp(wrapAngle(want - me.yaw), -6 * me.dt, 6 * me.dt);
    const nx = me.x + Math.sin(me.yaw) * v * me.dt, nz = me.z + Math.cos(me.yaw) * v * me.dt;
    // (Always a frame at least, there or not: a game that called this again at once would never let the frame end.)
    if (d < 0.2 || !G.free(0, nx, nz)) { me.play('idle', { fade: 0.3 }); yield; break; }
    me.x = nx; me.z = nz; me.y = G.heightFor(nx, nz, me.y);
    me.moving = v;
    yield;
  }
  me.moving = 0;
}

// The Knight and the Tessariels: one's the knight, the rest come at them and die, dramatically, and get up and do it again.
function* knight(me, key, game, pl) {
  const life = me.life;
  while (me.alive(key) && life.clock < game.until) {
    yield;
    const k = game.it;
    if (!k) return;
    if (k === me) {
      // Holding the hill.
      const comer = life.groups.get(pl.id)?.members.find((o) => o !== me && o.charging && Math.hypot(o.x - me.x, o.z - me.z) < 1.6);
      if (comer) {
        yield* turnTo(me, Math.atan2(comer.x - me.x, comer.z - me.z));
        yield* doClip(me, me.rng() < 0.6 ? 'spar' : 'kick', key);
        comer.slain = true;
        yield* idle(me, 1.5, key, ['angry_2', 'idle']);
      } else yield* idle(me, 1.2, key, ['angry_3', 'idle', 'fold_arms']);
      continue;
    }
    // A Tessariel: off a way, then charge.
    const a = me.rng() * TAU, r = 3.5;
    const sx = k.x + Math.sin(a) * r, sz = k.z + Math.cos(a) * r;
    if (!life.ground.free(0, sx, sz)) { yield* idle(me, 1, key); continue; }
    yield* dash(me, sx, sz, 'jog', 2.5);
    yield* turnTo(me, Math.atan2(k.x - me.x, k.z - me.z));
    yield* idle(me, 1 + me.rng() * 3, key, ['cheer', 'idle', 'warm_up']);
    me.charging = true; me.slain = false;
    yield* dash(me, k.x, k.z, 'run', 2.2);
    for (let t = 0; t < 2 && !me.slain; t += me.dt) yield;
    me.charging = false;
    if (me.slain) {
      // Dying, at length.
      me.play('fall', { fade: 0.15 });
      me.posture = 'floor';
      for (let t = 0; t < 3 + me.rng() * 2; t += me.dt) yield;
      // The fall carried them off a way: they get up from where it left them.
      const out = [0, 0, 0];
      me.pose.at(me.rig.hips, out);
      const x0 = me.x, z0 = me.z;
      me.play('get_up', { fade: 0.7, t: 0, speed: 0 });
      while (me.pose.w < 1) { const k = smooth(me.pose.w); me.x = lerp(x0, out[0], k); me.z = lerp(z0, out[2], k); yield; }
      me.play('get_up', { fade: 0, restart: true });
      while (!me.done) yield;
      me.posture = 'stand';
      me.play('idle', { fade: 0.3 });
      me.slain = false;
    }
  }
}

// Stood in a ring: clapping, and one in the middle dancing or flipping.
function* circle(me, key, game, pl, id) {
  const life = me.life;
  const [x, z, yaw] = life.ring(id, me, pl.at[0], pl.at[1], 1.6);
  if (game.it === me) {
    yield* goTo(me, pl.at[0], pl.at[1], me.yaw, { key });
    while (me.alive(key) && life.clock < game.until) yield* doClip(me, ['dance_5', 'flip', 'jump', 'dance_3'][Math.floor(me.rng() * 4)], key, 6);
    return;
  }
  yield* goTo(me, x, z, yaw, { key });
  while (me.alive(key) && life.clock < game.until) {
    const it = game.it;
    if (it) me.look = [it.x, it.y + 1, it.z];
    yield* doClip(me, me.rng() < 0.6 ? 'clap' : 'cheer', key, 3 + me.rng() * 3);
  }
  me.look = null;
}

// Stones at nothing.
function* throwing(me, key, game, pl) {
  const life = me.life;
  const a = me.rng() * TAU;
  const p = life.ground.nearestOn(0, life.townPart, pl.at[0] + Math.sin(a) * 2, pl.at[1] + Math.cos(a) * 2, 2) || pl.at;
  yield* walkTo(me, p[0], p[1], { key });
  while (me.alive(key) && life.clock < game.until) {
    yield* doClip(me, 'pick_up', key);
    yield* doClip(me, 'throw', key);
    yield* idle(me, 2 + me.rng() * 3, key, ['look_around', 'idle', 'cheer']);
  }
}

// Bryony and her bones, crouched over them at the edge of the green, by herself.
function* bones(me, key) {
  const life = me.life, pl = life.town.places.green;
  const p = life.ground.nearestOn(0, life.townPart, pl.at[0] - pl.r - 1, pl.at[1] + 1, 3) || pl.at;
  yield* goTo(me, p[0], p[1], 0, { key });
  me.act = ACT.PLAY;
  while (me.alive(key)) {
    me.posture = 'crouch';
    yield* doClip(me, 'crouch', key, 12 + me.rng() * 20);
    me.posture = 'stand';
    yield* idle(me, 4, key, ['idle', 'look_around']);
  }
  me.posture = 'stand';
}

// Elowen's school: her stood before them, the children in an arc.
function* lesson(me, key) {
  const life = me.life, pl = life.town.places.lesson;
  const teacher = life.byId.elowen;
  me.act = ACT.LESSON;
  if (me === teacher) {
    yield* goTo(me, pl.at[0], pl.at[1], pl.yaw, { key });
    while (me.alive(key)) yield* idle(me, 5, key, ['talk', 'talk', 'point', 'idle', 'nod']);
    return;
  }
  const g = life.join('lesson', me);
  try {
    // A place in the arc, laid out for the whole class: by who's come so far, every child after the fifth stood on the end place.
    const n = g.members.indexOf(me), m = Math.max(life.folk.filter((o) => o.child).length, 5), spread = Math.min(2.6, 0.3 * m);
    const a = pl.yaw + (n / (m - 1) - 0.5) * spread;
    const x = pl.at[0] + Math.sin(a) * 2.6, z = pl.at[1] + Math.cos(a) * 2.6;
    yield* goTo(me, x, z, Math.atan2(pl.at[0] - x, pl.at[1] - z), { key });
    while (me.alive(key)) {
      me.look = teacher.act === ACT.LESSON ? [teacher.x, teacher.y + 1.5, teacher.z] : null;
      yield* idle(me, 4, key, ['idle', 'idle', 'scratch', 'look_around', me.rng() < 0.1 ? 'wave' : 'idle']);
    }
  } finally { me.look = null; life.leave('lesson', me); }
}

// Jory's round: the edges of the town, the lantern up, a while at each corner.
function* patrol(me, key) {
  const life = me.life;
  me.act = ACT.PATROL;
  let k = Math.floor(me.rng() * ROUND.length);
  while (me.alive(key)) {
    yield;
    const [x, z] = ROUND[k++ % ROUND.length];
    me.layer('lantern', { from: 'RightShoulder', weight: 1, fade: 0.6, dur: 1e6 });
    if (!(yield* walkTo(me, x, z, { key, act: ACT.PATROL }))) { yield* idle(me, 3, key); continue; }
    me.act = ACT.PATROL;
    yield* idle(me, 4 + me.rng() * 8, key, ['look_around', 'lantern', 'idle_ual']);
  }
  me.layer(null, { fade: 0.5 });
}

// The watch at its posts: the one nearest home that nobody's holding, kept for the whole turn. (The posts are the town's two
// ends, 130 m apart: going turn about, the watch spent its day walking between them.)
function* post(me, key, ids = ['watch_west', 'watch_gate']) {
  const life = me.life, town = life.town;
  me.act = ACT.WORK;
  const hx = me.home?.x ?? me.x, hz = me.home?.z ?? me.z;
  const posts = ids.map((id) => town.places[id]).filter(Boolean).sort((a, b) => Math.hypot(a.at[0] - hx, a.at[1] - hz) - Math.hypot(b.at[0] - hx, b.at[1] - hz));
  while (me.alive(key)) {
    yield;
    const pl = posts.find((p) => town.free(p, me.id));
    if (!pl) { yield* stroll(me, key); continue; }
    town.claim(pl, me.id);
    try {
      yield* goTo(me, pl.at[0], pl.at[1], pl.yaw, { key });
      while (me.alive(key)) {
        yield* idle(me, 60 + me.rng() * 90, key, ['fold_arms_ual', 'look_around', 'idle_ual', 'fold_arms']);
        if (me.alive(key)) yield* turnTo(me, pl.yaw + (me.rng() - 0.5) * 1.6);
      }
    } finally { town.release(pl, me.id); }
  }
}

// The squires' yard: warming up, press-ups, and the two of them at it with sticks.
function* train(me, key) {
  const life = me.life, pl = life.town.places.yard;
  if (!pl) { yield* gather(me, key); return; }
  const g = life.join('yard', me);
  me.act = ACT.WORK;
  try {
    const n = g.members.indexOf(me);
    const x = pl.at[0] + (n ? 1.1 : -1.1), z = pl.at[1];
    yield* goTo(me, x, z, n ? -Math.PI / 2 : Math.PI / 2, { key });
    while (me.alive(key)) {
      const other = g.members.find((o) => o !== me && Math.hypot(o.x - me.x, o.z - me.z) < 3);
      if (other) {
        yield* turnTo(me, Math.atan2(other.x - me.x, other.z - me.z));
        yield* doClip(me, ['spar', 'spar_2', 'kick', 'spar'][Math.floor(me.rng() * 4)], key);
        yield* idle(me, 1 + me.rng() * 2, key, ['idle', 'laugh', 'angry_2']);
      } else {
        const c = ['warm_up', 'press_up', 'spar', 'warm_up'][Math.floor(me.rng() * 4)];
        if (c === 'press_up') { me.posture = 'floor'; yield* doClip(me, c, key, 8); me.posture = 'stand'; me.play('idle', { fade: 0.5 }); }
        else yield* doClip(me, c, key, c === 'warm_up' ? 12 : undefined);
      }
    }
  } finally { life.leave('yard', me); }
}

// The oak, at night: two who shouldn't be, standing close.
function* tryst(me, key) {
  const life = me.life, pl = life.town.places.oak;
  const other = life.byId[me.id === 'cedric' ? 'elowen' : 'cedric'];
  const side = me.id === 'cedric' ? 1 : -1;
  const x = pl.at[0] + side * 0.45, z = pl.at[1];
  yield* goTo(me, x, z, side > 0 ? -Math.PI / 2 : Math.PI / 2, { key });
  me.act = ACT.GATHER;
  me.group = 'oak';
  let hugged = false;
  try {
    while (me.alive(key)) {
      const here = other && other.group === 'oak' && Math.hypot(other.x - me.x, other.z - me.z) < 1.5;
      me.look = here ? [other.x, other.y + other.rig.headTop * 0.93, other.z] : null;
      if (!here) { yield* idle(me, 3, key, ['look_around', 'wait', 'idle']); continue; }
      // Near the end, once.
      if (!hugged && me.cur.to - life.hour < 0.25 && side > 0) { hugged = true; other.hugNow = true; yield* doClip(me, 'hug', key); continue; }
      if (me.hugNow) { me.hugNow = false; hugged = true; yield* doClip(me, 'hug', key); continue; }
      yield* idle(me, 3, key, ['idle', 'idle', 'heart', 'talk']);
    }
  } finally { me.group = null; me.look = null; }
}

// Corran at the woods' edge, looking, listening, crouched over a track.
function* hunt(me, key) {
  const life = me.life, pl = life.town.places.woods_edge || life.town.places.watch_west;
  me.act = ACT.WORK;
  while (me.alive(key)) {
    yield;
    const a = me.rng() * TAU;
    const p = life.ground.nearestOn(0, life.townPart, pl.at[0] + Math.sin(a) * 6, pl.at[1] + Math.cos(a) * 6, 3) || pl.at;
    if (!(yield* walkTo(me, p[0], p[1], { key, gait: me.rng() < 0.3 ? 'crouch_walk' : undefined }))) { yield* idle(me, 4, key); continue; }
    if (me.rng() < 0.4) { me.posture = 'crouch'; yield* doClip(me, 'crouch', key, 5 + me.rng() * 6); me.posture = 'stand'; me.play('idle', { fade: 0.5 }); }
    yield* idle(me, 6 + me.rng() * 10, key, ['look_around', 'idle']);
  }
}

// Garth's round: a knock at each door for the Throne's share, and the sack home to the barn.
function* tithe(me, key) {
  const life = me.life, town = life.town;
  me.act = ACT.WORK;
  const doors = town.houses.filter((h) => h !== me.home && h.key !== 'reeve');
  for (let k = 0; k < 4 && me.alive(key); k++) {
    yield;
    const h = doors[Math.floor(me.rng() * doors.length)];
    const [ox, oz] = h.outside, yaw = Math.atan2(h.door[0] - ox, h.door[1] - oz);
    if (!(yield* goTo(me, ox, oz, yaw, { key }))) continue;
    yield* doClip(me, 'interact', key);
    yield* idle(me, 5 + me.rng() * 8, key, ['wait', 'idle_ual', 'scratch']);
    yield* doClip(me, 'pick_up', key);
    me.carrying = true;
  }
  if (me.alive(key)) {
    const pl = town.places.barn;
    yield* goTo(me, pl.at[0], pl.at[1], pl.yaw, { key });
    yield* doClip(me, 'interact', key);
  }
  me.carrying = false;
  if (me.alive(key)) yield* work(me, key, WORK.barn);
}

// Running from something: indoors, the nearest door, and stood frightened inside until it's gone.
function* flee(me) {
  const life = me.life;
  yield* standUp(me);
  me.act = ACT.FLEE;
  yield* doClip(me, ['afraid', 'scared', 'frightened'][Math.floor(me.rng() * 3)], null, 1.2);
  const h = life.town.houses.filter((o) => o.doorId !== null).sort((a, b) => Math.hypot(a.outside[0] - me.x, a.outside[1] - me.z) - Math.hypot(b.outside[0] - me.x, b.outside[1] - me.z))[0];
  const home = Math.hypot(me.home.outside[0] - me.x, me.home.outside[1] - me.z) < 30 ? me.home : h;
  yield* walkTo(me, ...home.inside, { gait: 'flee', run: true, act: ACT.FLEE });
  me.act = ACT.HIDE;
  while (me.alarm) yield* idle(me, 4, null, ['afraid', 'scared', 'idle', 'look_around']);
}

export { walkTo, sitOn, standUp, lieDown, rise, idle, wait, goTo };
