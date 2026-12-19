// Positional sound on Web Audio. Everything is decoded up front, so a blow is heard the instant it lands.
import { getFile, lanes } from './core/files.js';
import { isIOS, isMobileDevice } from './gfx/gpu.js';

// Head-related filtering is a convolution for every sound playing, for a phone's speakers to throw away.
const PHONE = isMobileDevice();
const PANNING = PHONE ? 'equalpower' : 'HRTF';
// Under this at the ear (50 dB down), a sound isn't played at all: play, sound.
const UNHEARD = 0.003;
// How much decoded sound a phone keeps beyond what's decoded at load and what's playing as a loop (Audio.trim). 0: all of it.
const KEPT_BYTES = PHONE ? 24e6 : 0;
// A loop silent this long (seconds) is stopped and let go (Audio.bed, Audio.spot): it comes back the moment it's wanted.
const QUIET = 10;

/** On a phone, a decoded sound kept as one channel, not two: half the memory. Decoded, the sound a phone held in the cave
 *  was 75 to 95 MB. (src/title.js uses this for its song too.) The beds lose their width, which a phone's speakers, an inch
 *  apart, hardly had to give; earbuds hear them in the middle.
 *  The channels are summed at 1/sqrt(n), not averaged, so a sound keeps its loudness: a wide bed's two sides are mostly
 *  unlike, and halved they'd lose 3 dB; and a panner (a sound from a place) gives one channel 0.71 of itself each side at
 *  the middle where it gave two all of theirs, so a sound alike in both would lose 3 dB the other way. Alike in both and not
 *  through a panner, it's 3 dB up. */
export function slim(ctx, buf) {
  if (!PHONE || !buf || buf.numberOfChannels < 2) return buf;
  const one = ctx.createBuffer(1, buf.length, buf.sampleRate), out = one.getChannelData(0);
  const n = buf.numberOfChannels, k = 1 / Math.sqrt(n);
  for (let c = 0; c < n; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) out[i] += d[i] * k; }
  return one;
}

const n = (base, k) => Array.from({ length: k }, (_, i) => `${base}_${i + 1}`);
// Decoded at load, before the game starts: what a fight and a walk on the dirt need the instant they happen.
const BANKS = {
  attack: n('sword_attack', 3), impact: n('sword_impact_hit', 3), blocked: n('sword_blocked', 3), parry: n('sword_parry', 3),
  draw: ['sword_unsheath_1'],
  walk: n('dirt_walk', 5), run: n('dirt_run', 5), armorWalk: n('dirt_chain_walk', 5), armorRun: n('dirt_chain_run', 5),
  jump: ['dirt_jump'], land: ['dirt_land'], armorLand: ['dirt_chain_land'],
  birds: ['birds'], wind: ['wind_calm'],
};
const CORE = new Set(Object.values(BANKS).flat());
// The rest of TomMusic's Free Fantasy SFX Pack (tools/audio/build_fantasy_sfx.py), fetched once the game's begun. Asked for before
// it's in, a sound's fetched there and then and plays a moment late.
// Steps on each ground the pack has (src/ui/places.js groundAt): walk_stone, armorRun_wood, land_water, ...
for (const g of ['dirt', 'stone', 'wood', 'water']) {
  Object.assign(BANKS, {
    [`walk_${g}`]: n(`${g}_walk`, 5), [`run_${g}`]: n(`${g}_run`, 5), [`armorWalk_${g}`]: n(`${g}_chain_walk`, 5), [`armorRun_${g}`]: n(`${g}_chain_run`, 5),
    [`jump_${g}`]: [`${g}_jump`], [`land_${g}`]: [`${g}_land`], [`armorJump_${g}`]: [`${g}_chain_jump`], [`armorLand_${g}`]: [`${g}_chain_land`],
  });
}
Object.assign(BANKS, {
  // A knight's sword out (src/main.js ALERT).
  unsheath: n('sword_unsheath', 2),
  // Doors (src/items/doors.js): a house's or the church's iron ones, and the cathedral's great doors.
  doorOpen: n('door_open', 2), doorClose: n('door_close', 2), gateOpen: ['gate_open'], gateClose: ['gate_close'], unlock: ['lock_unlock'],
  // The Test Dungeon's door going up and coming down (src/ui/testhall.js).
  portcullis: ['portcullis_gate'],
  chestOpen: n('chest_open', 2),
  // The town at work (src/folk/folk.worker.js blows), and the camp in the Rustwood.
  chop: n('chop', 4), anvil: n('mine', 5),
  // The pack opened and shut: the rustle of a strap and leather.
  packOpen: ['bow_take_out_1'], packClose: ['bow_put_away_1'],
  // Spells (src/spellsound.js), each over its element's own made sound.
  fireball: n('fireball', 3), firebuff: n('firebuff', 2), firespray: n('firespray', 2), fireCatch: n('light_torch_with_starting_loop', 2),
  torchImpact: n('torch_impact', 2), torchStrike: n('torch_attack_strike', 2), kindle: n('light_torch', 2),
  iceThrow: n('ice_throw', 2), iceFreeze: n('ice_freeze', 2), iceBarrage: n('ice_barrage', 2), iceWall: n('ice_wall', 2),
  rockThrow: n('rock_meteor_throw', 2), rockSwarm: n('rock_meteor_swarm', 2), rockWall: n('rock_wall', 2),
  spellImpact: n('spell_impact', 3), splash: n('waterspray', 2), wave: n('wave_attack', 2), thunk: n('bow_impact_hit', 3),
  // From the first Bellmourn: a man's scream as he goes down (the Wilhelm scream, BigSoundBank.com 0477), and a crowd's
  // gasp and panic ("Crowd Gasp", Free Sounds Library, CC BY 4.0, and a city crowd's scream), for the town seeing you fall.
  wilhelm: ['wilhelm_scream'], crowdGasp: ['crowd_gasp'], crowdPanic: ['crowd_panic'],
});
// From two general packs (tools/audio/build_extra_sfx.py): what's picked up, the book and the map, bone and gore, the panels' clicks.
Object.assign(BANKS, {
  coin: ['coin_collect', 'coins_gather_small', 'coins_gather_quick'], coinLand: ['coin_jingle_small'],
  gem: ['gem_collect'], gemLand: ['glass_ping_small'], orb: ['heart_collect'],
  takeGear: ['weapon_pick_up'], takeRobe: ['clothing_1'], takeThing: ['wood_small_pickup'], scroll: ['page_turn'],
  equip: ['item_equip'], equipStaff: ['weapon_equip'], keys: ['keys_jingling'],
  bookOpen: ['book_open'], bookClose: ['book_close'], mapOpen: ['map_open'], mapClose: ['map_close'],
  boneSnap: ['bone_snap', 'crunch'], crunch: ['crunch_splat', 'crunch_splat_2'], squelch: n('squelching', 4), splat: ['splat_quick', 'crunch_quick'],
  uiHover: ['ui_pointer'], uiConfirm: ['ui_confirm'], uiCancel: ['ui_cancel'], uiOpen: ['ui_popup'], uiClose: ['ui_popdown'],
});
// The least time between two of a bank, so a volley or a line of spikes doesn't stack up into one roar.
const GAP = { spellImpact: 0.07, torchImpact: 0.1, iceFreeze: 0.1, thunk: 0.08, rockWall: 0.3, splash: 0.2, rockThrow: 0.12, fireball: 0.08, anvil: 0.2, chop: 0.2,
  coin: 0.06, coinLand: 0.05, gem: 0.08, gemLand: 0.05, orb: 0.1, squelch: 0.1, splat: 0.08, crunch: 0.1, uiHover: 0.05 };

// Beds played with their low end cut, in Hz. The calm wind is on wherever you're out of doors, all the time, and two
// thirds of the recording is under 250 Hz: left in, the whole game had a low hum under it.
const BED_CUT = { wind_calm: 500 };

// Audio.accent's sounds, made of oscillators and the noise there is already, so none keeps a buffer of its own: by kind, the
// notes (Hz) and each one's partials [ratio, loudness, seconds], step between notes, the wave; or a sweep of noise [from Hz,
// to Hz, seconds, Q].
const ACCENTS = {
  ring: { notes: [1318], parts: [[1, 1, 0.5], [2.76, 0.45, 0.32], [5.4, 0.22, 0.18], [8.93, 0.1, 0.1]], g: 0.16 },
  tick: { notes: [2093], parts: [[1, 1, 0.05], [2, 0.3, 0.03]], g: 0.09, wave: 'square' },
  sizzle: { noise: [6200, 1800, 0.38, 3], g: 0.28, notes: [] },
  zap: { noise: [3800, 900, 0.18, 6], notes: [180], parts: [[1, 0.6, 0.12]], g: 0.24, wave: 'sawtooth' },
  pop: { noise: [600, 140, 0.32, 1.2], notes: [92], parts: [[1, 1, 0.3]], g: 0.4 },
  dry: { noise: [900, 400, 0.05, 2], notes: [220], parts: [[1, 0.5, 0.05]], g: 0.18, wave: 'triangle' },
  mote: { notes: [1760], parts: [[1, 1, 0.22], [3, 0.15, 0.1]], g: 0.05 },
  cleared: { notes: [392, 587], step: 0.16, parts: [[1, 1, 1.1], [2, 0.25, 0.6], [3.01, 0.08, 0.35]], g: 0.07 },
  level: { notes: [523, 659, 784, 1047], step: 0.085, parts: [[1, 1, 1.4], [2, 0.35, 0.9], [3, 0.12, 0.5], [4.2, 0.05, 0.3]], g: 0.09 },
  beacon: { notes: [147], parts: [[0.5, 0.6, 2.6], [1, 1, 2.2], [2.4, 0.4, 1.3], [3.01, 0.25, 0.9], [4.2, 0.12, 0.5]], g: 0.2 },
};

// A one-shot's nodes let go of the moment it's done: left joined, a phone's WebKit was seen to keep them, and every sound
// played. (src is the source; the rest, what it ran through.)
function gone(src, ...nodes) { src.onended = () => { try { src.disconnect(); for (const x of nodes) x.disconnect(); } catch { /* gone already */ } }; }
// The sounds made here, a note at a time, kept a few at most: a bell's is nine seconds, 1.7 MB. The oldest made goes first.
const MADE_KEPT = 8;
function kept(cache, key, buf) { const ks = Object.keys(cache); if (ks.length >= MADE_KEPT) delete cache[ks[0]]; cache[key] = buf; }

export class Audio {
  // ctx and dest: the title's context and its Volume, so the title and the game share one line out.
  constructor(base, ctx = null, dest = null, ambience = 1) {
    this.base = base;
    this.sharedCtx = ctx; this.dest = dest; this.ambienceLevel = ambience;
    this.buffers = {};
    this.ctx = null;
    this.ready = false;
  }

  async load() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC && !this.sharedCtx) return;
    this.ctx = this.sharedCtx || new AC({ latencyHint: 'interactive' });
    const { ctx } = this;
    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp);
    comp.connect(this.dest || ctx.destination);
    this.amb = ctx.createGain();
    this.amb.gain.value = this.ambienceLevel;
    // The beds' recordings carry a rumble under 70 Hz that nothing in them needs: with a loop always on, it's a hum.
    const rumble = ctx.createBiquadFilter();
    rumble.type = 'highpass'; rumble.frequency.value = 70; rumble.Q.value = 0.7;
    this.amb.connect(rumble);
    rumble.connect(this.master);
    // A short slap of space, so steel rings off the houses.
    const len = Math.floor(ctx.sampleRate * 0.7);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / len * 7) * (i < 500 ? i / 500 : 1) * 0.4;
    }
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = 0.22;
    this.reverb.connect(wet);
    wet.connect(this.master);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const nd = this.noise.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    const lane = lanes(isIOS() ? 1 : PHONE ? 3 : 16);
    await Promise.all([...CORE].map((n) => lane(async () => {
      this.buffers[n] = slim(ctx, await ctx.decodeAudioData(await getFile(`${this.base}assets/game/audio/${n}.mp3`)));
    })));
    this.lastAt = {};
    this.ready = true;
    if (this.wantStart) this.start();
  }

  start() {
    // (Asked before the sounds are in, as ?auto does: it starts once they are.)
    if (!this.ready) { this.wantStart = true; return; }
    this.ctx.resume();
    if (this.started) return;
    this.started = true;
    // (Beds, so the lands can bring them down indoors and under the ground: src/ui/lands.js sounds.)
    this.bed('birds', 0.16);
    this.bed('wind_calm', 0.34);
    // A phone decodes each of the rest the first time it's asked for (it plays a moment late, that once): decoded, the lot
    // is about 100 MB, most of it for grounds and spells a session never comes to.
    if (PHONE) return;
    // The rest of the effects, a few at a time, out of the way of everything else loading.
    const rest = [...new Set(Object.values(BANKS).flat())].filter((k) => !CORE.has(k));
    const next = () => { const k = rest.shift(); if (k) this.fetchBuffer(k).catch(() => {}).then(() => setTimeout(next, 30)); };
    for (let i = 0; i < 4; i++) setTimeout(next, 1500 + i * 40);
  }

  // A loop fetched the first time it's wanted, its level eased toward gain: the falls, the wind on the heights (src/ui/lands.js).
  bed(name, gain) {
    if (!this.ready) return;
    this.beds = this.beds || {};
    let b = this.beds[name];
    const t = this.ctx.currentTime;
    if (!b) {
      if (gain < 0.005) return;
      b = this.beds[name] = { name, g: this.ctx.createGain(), quiet: null };
      b.g.gain.value = 0;
      b.g.connect(this.amb);
      this.fetchBuffer(name).then((buf) => {
        if (b.gone) return;
        const s = b.src = this.ctx.createBufferSource();
        s.buffer = buf; s.loop = true;
        // (Only the bed's air, where most of it is low drone: two filters, so it falls away fast below the cut.)
        let end = b.g;
        for (let i = 0; i < (BED_CUT[name] ? 2 : 0); i++) {
          const f = this.ctx.createBiquadFilter();
          f.type = 'highpass'; f.frequency.value = BED_CUT[name]; f.Q.value = 0.7;
          f.connect(end); end = f;
        }
        s.connect(end); s.start(this.ctx.currentTime, Math.random() * buf.duration);
      }).catch(() => {});
    }
    // (Every bed there's ever been used to play on in silence for good, each holding its 17 MB: the woods by day and by
    // night, in rain and in storm, the houses, the caves, the sea. An hour's walking was 300 MB of it.)
    if (gain < 0.005) {
      b.quiet ??= t;
      if (t - b.quiet > QUIET) { this.release(this.beds, name); return; }
    } else b.quiet = null;
    b.g.gain.setTargetAtTime(gain, t, 0.9);
  }

  // A sound heard once, wherever you are, fetched the first time it's wanted.
  once(name, gain = 1) {
    if (!this.ready) return;
    this.fetchBuffer(name).then((buf) => {
      const s = this.ctx.createBufferSource(), g = this.ctx.createGain();
      g.gain.value = gain; s.buffer = buf; s.connect(g); g.connect(this.master); gone(s, g); s.start();
    }).catch(() => {});
  }

  // A voice heard once, wherever you are, dry and at its own level: an Elder Dragon God's line (gods/<key>). Whatever
  // voice was speaking is cut off, so two are never heard at once.
  voice(name, gain = 1) {
    if (!this.ready) return;
    const n = (this.voiceN = (this.voiceN || 0) + 1);
    this.fetchBuffer(name).then((buf) => {
      if (n !== this.voiceN) return;
      try { this.voiceSrc?.stop(); } catch { /* already ended */ }
      const s = this.ctx.createBufferSource(), g = this.ctx.createGain();
      g.gain.value = gain; s.buffer = buf; s.connect(g); g.connect(this.master); gone(s, g); s.start();
      this.voiceSrc = s;
    }).catch(() => {});
  }
  hush() { this.voiceN = (this.voiceN || 0) + 1; try { this.voiceSrc?.stop(); } catch { /* already ended */ } this.voiceSrc = null; }

  fetchBuffer(name) {
    if (this.buffers[name]) { this.touched(name); return Promise.resolve(this.buffers[name]); }
    this.pending = this.pending || {};
    // Crossing a biome can start several long stereo beds at once. Include
    // the fetch in the limit so queued sounds don't hold compressed copies.
    const decode = async () => {
      const r = await fetch(`${this.base}assets/game/audio/${name}.mp3`);
      if (!r.ok) throw new Error(`${name}: ${r.status}`);
      return slim(this.ctx, await this.ctx.decodeAudioData(await r.arrayBuffer()));
    };
    if (PHONE) this.stream ||= lanes(isIOS() ? 1 : 2);
    return this.pending[name] || (this.pending[name] = (PHONE ? this.stream(decode) : decode())
      .then((buf) => { this.buffers[name] = buf; this.touched(name); this.trim(name); return buf; })
      // (The promise isn't kept once it's answered: it would hold the sound after the sound's been let go.)
      .finally(() => { delete this.pending[name]; }));
  }

  // Decoded sound is big: four bytes a sample a channel, so a 45 s loop is 17 MB and the whole pack some 500 MB. What's
  // decoded at load (CORE) stays. Of the rest a phone keeps KEPT_BYTES, letting go of what's gone longest unheard; a loop
  // playing as a bed or from a spot isn't counted or let go until it's been silent a while (bed, spot).
  touched(name) { (this.heardAt ||= {})[name] = performance.now(); }

  inUse(name) {
    for (const b of Object.values(this.beds || {})) if (b.name === name) return true;
    for (const sp of Object.values(this.spots || {})) if (sp.name === name) return true;
    return false;
  }

  forget(name) { if (!CORE.has(name) && !this.inUse(name)) delete this.buffers[name]; }

  trim(keep) {
    if (!KEPT_BYTES) return;
    const size = (b) => b.length * b.numberOfChannels * 4;
    const loose = Object.keys(this.buffers).filter((k) => !CORE.has(k) && !this.inUse(k));
    let total = loose.reduce((t, k) => t + size(this.buffers[k]), 0);
    if (total <= KEPT_BYTES) return;
    loose.sort((a, b) => (this.heardAt[a] || 0) - (this.heardAt[b] || 0));
    for (const k of loose) {
      if (total <= KEPT_BYTES) break;
      if (k === keep) continue;
      total -= size(this.buffers[k]);
      delete this.buffers[k];
    }
  }

  // A loop that's stopped being heard: its source stopped and unhooked, and its sound let go.
  release(set, key) {
    const b = set[key];
    delete set[key];
    b.gone = true;
    try { b.src?.stop(); } catch { /* never started */ }
    b.src?.disconnect(); b.g.disconnect(); b.p?.disconnect();
    this.forget(b.name);
  }

  // The shield's scrape, its rumble, and the wind when you're fast. Bellmourn's board loop. speed 0 is silence; in the air only the wind's left.
  // ground: what it's on (src/ui/places.js boardGround). Over stone its steel rings and grinds as it's dragged; through snow the
  // scrape goes to a hiss, and the rumble's soft.
  surf(speed, grounded, ground = 'dirt') {
    if (!this.ready) return;
    const c = this.ctx;
    if (!this.slide) {
      if (speed <= 0) return;
      const mk = (type, f, q, to = this.master) => {
        const src = c.createBufferSource(); src.buffer = this.noise; src.loop = true;
        const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
        const g = c.createGain(); g.gain.value = 0;
        src.connect(fl); fl.connect(g); g.connect(to); src.start(c.currentTime, Math.random() * 0.5);
        return { fl, g };
      };
      // The steel on stone: the noise through the plate's own ringing (a few narrow bands, not in tune with each other, as a struck
      // plate's aren't) and a hard grit over it, all of it shaken by a judder, the shield catching and skipping on the stone.
      const metal = c.createGain(); metal.gain.value = 0; metal.connect(this.master);
      const judder = c.createGain(); judder.gain.value = 0.55; judder.connect(metal);
      const shake = mk('lowpass', 34, 0.9, judder.gain); shake.g.gain.value = 14;
      const rings = [[1180, 22, 0.9], [2310, 28, 0.75], [3720, 34, 0.55], [5480, 40, 0.4]].map(([f, q, v]) => { const r = mk('bandpass', f, q, judder); r.g.gain.value = v * 3.2; return r; });
      const grit = mk('highpass', 3200, 0.7, judder); grit.g.gain.value = 0.2;
      this.slide = { scrape: mk('bandpass', 900, 0.8), rumble: mk('lowpass', 160, 0.7), wind: mk('bandpass', 700, 0.6), metal, rings, grit };
    }
    const n = c.currentTime, k = Math.min(1, speed / 18), on = speed > 0 && grounded, { scrape, rumble, wind, metal, rings } = this.slide;
    const stone = on && ground === 'stone', snow = on && ground === 'snow';
    scrape.g.gain.setTargetAtTime(on ? (snow ? 0.6 : stone ? 0.5 : 1) * (0.16 + 0.4 * Math.sqrt(k)) : 0, n, 0.06);
    scrape.fl.frequency.setTargetAtTime((snow ? 2600 : 900) * (0.7 + 0.6 * k), n, 0.1);
    scrape.fl.Q.setTargetAtTime(snow ? 0.5 : 0.8, n, 0.1);
    rumble.g.gain.setTargetAtTime(on ? (snow ? 0.4 : 1) * (0.1 + 0.35 * k) : 0, n, 0.08);
    metal.gain.setTargetAtTime(stone ? 0.08 + 0.4 * Math.sqrt(k) : 0, n, stone ? 0.03 : 0.09);
    // (Faster, the plate's driven harder and rings a little higher.)
    rings.forEach((r, i) => r.fl.frequency.setTargetAtTime([1180, 2310, 3720, 5480][i] * (0.94 + 0.12 * k), n, 0.2));
    wind.g.gain.setTargetAtTime(0.24 * Math.max(0, (speed - 7) / 22) ** 1.5, n, 0.15);
    wind.fl.frequency.setTargetAtTime(500 + speed * 40, n, 0.2);
  }

  setAmbience(v) { this.ambienceLevel = v; if (this.amb) this.amb.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }

  listener(x, y, z, fx, fy, fz, ux, uy, uz) {
    this.earX = x; this.earY = y; this.earZ = z;
    if (!this.ready) return;
    if (PHONE && (this.listenerTurn = (this.listenerTurn + 1 || 0) % 3)) return;
    const l = this.ctx.listener, t = this.ctx.currentTime;
    if (l.positionX) {
      l.positionX.setValueAtTime(x, t); l.positionY.setValueAtTime(y, t); l.positionZ.setValueAtTime(z, t);
      l.forwardX.setValueAtTime(fx, t); l.forwardY.setValueAtTime(fy, t); l.forwardZ.setValueAtTime(fz, t);
      l.upX.setValueAtTime(ux, t); l.upY.setValueAtTime(uy, t); l.upZ.setValueAtTime(uz, t);
    } else {
      l.setPosition(x, y, z); l.setOrientation(fx, fy, fz, ux, uy, uz);
    }
  }

  // A loop heard from one place, which can move (the nearest flame: src/ui/lands.js), eased toward gain. Fetched the first time.
  spot(key, name, x, y, z, gain) {
    if (!this.ready) return;
    this.spots = this.spots || {};
    let s = this.spots[key];
    if (!s) {
      if (gain < 0.005) return;
      const p = this.ctx.createPanner();
      p.panningModel = PANNING; p.distanceModel = 'inverse'; p.refDistance = 1.5; p.rolloffFactor = 1.2;
      const g = this.ctx.createGain(); g.gain.value = 0;
      g.connect(p); p.connect(this.amb);
      s = this.spots[key] = { name, p, g, quiet: null };
      this.fetchBuffer(name).then((buf) => {
        if (s.gone) return;
        const src = s.src = this.ctx.createBufferSource();
        src.buffer = buf; src.loop = true; src.connect(g); src.start(this.ctx.currentTime, Math.random() * buf.duration);
      }).catch(() => {});
    }
    const t = this.ctx.currentTime, { p } = s;
    if (gain < 0.005) {
      s.quiet ??= t;
      if (t - s.quiet > QUIET) { this.release(this.spots, key); return; }
    } else s.quiet = null;
    if (p.positionX) { p.positionX.setTargetAtTime(x, t, 0.1); p.positionY.setTargetAtTime(y, t, 0.1); p.positionZ.setTargetAtTime(z, t, 0.1); } else p.setPosition(x, y, z);
    s.g.gain.setTargetAtTime(gain, t, 0.4);
  }

  // How loud a sound from (x, y, z) reaches the ear, by the same falling off its panner would give it (sound, below).
  reaches(x, y, z, gain) {
    if (x === null || x === undefined || this.earX === undefined) return gain;
    const d = Math.hypot(x - this.earX, y - this.earY, z - this.earZ);
    return gain * 2.5 / (2.5 + 1.1 * Math.max(0, d - 2.5));
  }

  // bank name, position (null for "in your head"), volume, rate
  play(bank, x, y, z, gain = 1, rate = 1, wet = true) {
    if (!this.ready || this.ctx.state !== 'running') return;
    const list = BANKS[bank];
    if (!list) return;
    // Too far off to hear: not played, and it doesn't take the bank's turn from one that can be. (Every knight's every
    // footfall in the land comes through here, fifty a second, most from hundreds of metres off: each one was three
    // audio nodes made and wired to play 50 dB down or lower.)
    if (this.reaches(x, y, z, gain) < UNHEARD) return;
    if (GAP[bank]) {
      const now = this.ctx.currentTime;
      if (now - (this.lastAt[bank] ?? -1) < GAP[bank]) return;
      this.lastAt[bank] = now;
    }
    this.sound(list[(Math.random() * list.length) | 0], x, y, z, gain, rate, wet);
  }

  // One file by name (play's, once it's picked one of a bank).
  sound(name, x, y, z, gain = 1, rate = 1, wet = true) {
    if (this.reaches(x, y, z, gain) < UNHEARD) return;
    if (!this.buffers[name]) {
      // (Not in yet: as soon as it is, unless that's too late to still belong to what made it.)
      const asked = performance.now();
      this.fetchBuffer(name).then(() => { if (performance.now() - asked < 400) this.sound(name, x, y, z, gain, rate, wet); }).catch(() => {});
      return;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffers[name];
    this.touched(name);
    src.playbackRate.value = rate * (0.94 + Math.random() * 0.12);
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(g);
    if (x === null || x === undefined) {
      g.connect(this.master);
      if (wet) g.connect(this.reverb);
    } else {
      const p = this.ctx.createPanner();
      p.panningModel = PANNING; p.distanceModel = 'inverse'; p.refDistance = 2.5; p.rolloffFactor = 1.1;
      if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z);
      g.connect(p);
      p.connect(this.master);
      if (wet) p.connect(this.reverb);
      gone(src, g, p);
    }
    if (x === null || x === undefined) gone(src, g);
    src.start();
  }

  // A plucked string, made here (a bard's lute: src/sim/heroskills.js): a burst of noise fed round a short delay and
  // filtered a little each time round, so it rings at the note and dies away as a string does. One buffer a note, kept.
  // semi: semitones above the lute's low D. bell: brighter and longer, for the paladin's light.
  pluck(x, y, z, semi = 0, gain = 0.5, bell = false) {
    if (!this.ready || this.ctx.state !== 'running') return;
    if (this.reaches(x, y, z, gain) < UNHEARD) return;
    const { ctx } = this;
    const key = `${bell ? 'b' : 's'}${Math.round(semi)}`;
    const cache = this.plucks || (this.plucks = {});
    let buf = cache[key];
    if (!buf) {
      const sr = ctx.sampleRate, f = (bell ? 587.33 : 146.83) * 2 ** (Math.round(semi) / 12);
      const N = Math.max(2, Math.round(sr / f)), len = Math.floor(sr * (bell ? 1.6 : 1.1));
      buf = ctx.createBuffer(1, len, sr);
      const d = buf.getChannelData(0), ring = new Float32Array(N);
      // (The string's first shape: noise, smoothed for a lute's gut; left sharp for a bell.)
      let last = 0;
      for (let i = 0; i < N; i++) { const v = Math.random() * 2 - 1; last = bell ? v : last * 0.55 + v * 0.45; ring[i] = last; }
      const damp = bell ? 0.9985 : 0.994;
      for (let i = 0, k = 0; i < len; i++) {
        const nx = (k + 1) % N, v = ring[k];
        d[i] = v * Math.min(1, i / 40);
        ring[k] = (v + ring[nx]) * 0.5 * damp;
        k = nx;
      }
      kept(cache, key, buf);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = gain * 0.6;
    const p = ctx.createPanner();
    p.panningModel = PANNING; p.distanceModel = 'inverse'; p.refDistance = 2.5; p.rolloffFactor = 1.1;
    if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z);
    src.connect(g); g.connect(p); p.connect(this.master); p.connect(this.reverb);
    gone(src, g, p);
    src.start();
  }

  // A struck bell, made here (the bell tower's four: src/items/bells.js): a bell's partials over the note it's tuned to,
  // the hum an octave under it ringing longest and the high ones dying first, each a close pair that beats, so it warbles
  // as bronze does; and the clapper's knock on top. One buffer a note, kept. It carries: a bell's heard across the hills.
  bell(x, y, z, hz, gain = 1) {
    if (!this.ready || this.ctx.state !== 'running') return;
    const { ctx } = this, ref = 12;
    if (this.earX !== undefined && gain * ref / (ref + Math.max(0, Math.hypot(x - this.earX, y - this.earY, z - this.earZ) - ref)) < UNHEARD) return;
    const cache = this.bells || (this.bells = {});
    let buf = cache[hz];
    if (!buf) {
      const sr = ctx.sampleRate, len = Math.floor(sr * 9);
      buf = ctx.createBuffer(1, len, sr);
      const d = buf.getChannelData(0);
      // (ratio to the strike note, loudness, seconds to fall to a third)
      const PARTIALS = [[0.5, 0.5, 8], [1, 0.42, 5.5], [1.188, 0.36, 4.2], [1.5, 0.2, 3.2], [2, 0.55, 3], [2.52, 0.16, 2], [2.66, 0.18, 1.8], [3.01, 0.14, 1.4], [4.07, 0.09, 0.9], [5.2, 0.05, 0.5], [6.4, 0.035, 0.3]];
      for (const [r, a, t] of PARTIALS) {
        for (const sd of [-1, 1]) {
          // (Each partial as two a hair apart, by a sine kept turning: c, s step round by the one angle.)
          const w = 2 * Math.PI * hz * r * (1 + sd * (0.0006 + 0.0009 * Math.random())) / sr, cw = Math.cos(w), sw = Math.sin(w), k = Math.exp(-1 / (t * sr)), amp = a * (sd > 0 ? 0.55 : 0.45);
          let c = Math.cos(Math.random() * 6.283), s = Math.sqrt(1 - c * c), e = amp;
          for (let i = 0; i < len; i++) {
            d[i] += s * e;
            const c2 = c * cw - s * sw; s = s * cw + c * sw; c = c2; e *= k;
          }
        }
      }
      // The knock: noise, its lows taken off, gone in a few hundredths; and the first few samples eased in.
      let lp = 0;
      for (let i = 0, n = Math.floor(sr * 0.08); i < n; i++) { const v = Math.random() * 2 - 1; lp += (v - lp) * 0.3; d[i] += (v - lp) * 0.35 * Math.exp(-i / (sr * 0.012)); }
      let peak = 0;
      for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(d[i]));
      for (let i = 0; i < len; i++) d[i] *= (0.9 / peak) * Math.min(1, i / 24) * (i > len - sr ? (len - i) / sr : 1);
      kept(cache, hz, buf);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 0.997 + Math.random() * 0.006;
    const g = ctx.createGain();
    g.gain.value = gain;
    const p = ctx.createPanner();
    p.panningModel = PANNING; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = 1;
    if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z);
    src.connect(g); g.connect(p); p.connect(this.master); p.connect(this.reverb);
    gone(src, g, p);
    src.start();
  }

  // A close aspirated inhale: filtered air with a brief, quiet throat onset.
  // Synthesized locally so scene cues need no external voice service.
  breath(kind, x, y, z) {
    if (!this.ready || this.ctx.state !== 'running') return;
    const ctx = this.ctx, now = ctx.currentTime;
    const duration = kind === 'gasp' ? 0.52 : kind === 'catch' ? 0.42 : 0.8;
    const level = kind === 'gasp' ? 0.46 : kind === 'catch' ? 0.27 : 0.14;
    const pan = ctx.createPanner();
    pan.panningModel = PANNING;
    pan.refDistance = 2.5;
    pan.positionX.value = x; pan.positionY.value = y; pan.positionZ.value = z;
    pan.connect(this.master);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(level, now + (kind === 'release' ? 0.12 : 0.035));
    if (kind === 'catch') {
      gain.gain.exponentialRampToValueAtTime(0.025, now + 0.14);
      gain.gain.exponentialRampToValueAtTime(level * 0.65, now + 0.21);
    }
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    gain.connect(pan);
    const air = ctx.createBufferSource();
    air.buffer = this.noise;
    const mouth = ctx.createBiquadFilter();
    mouth.type = 'bandpass'; mouth.Q.value = 0.65;
    mouth.frequency.setValueAtTime(kind === 'release' ? 850 : 1900, now);
    mouth.frequency.exponentialRampToValueAtTime(650, now + duration);
    air.connect(mouth); mouth.connect(gain);
    air.start(now, 0.17); air.stop(now + duration);
    air.onended = () => { air.disconnect(); mouth.disconnect(); gain.disconnect(); pan.disconnect(); };
  }

  // A gilded critter caught (src/main.js pickCritter): a little bell of its own, made here. step: how many were caught one
  // after another before it, each a semitone higher. (A wisp's is bright, a moth's softer and lower, a scarab's a struck
  // coin's ring, a prismatic wisp's a chord.)
  chime(kind, step = 0, gain = 1) {
    if (!this.ready || this.ctx.state !== 'running') return;
    const ctx = this.ctx, now = ctx.currentTime, up = 2 ** (step / 12);
    const notes = { wisp: [784], moth: [587], scarab: [1047], prism: [659, 831, 988] }[kind] || [784];
    const out = ctx.createGain(), send = ctx.createGain();
    out.gain.value = 0.11 * gain; send.gain.value = 0.35;
    out.connect(this.master); out.connect(send); send.connect(this.reverb);
    notes.forEach((f0, i) => {
      const t0 = now + i * 0.045;
      for (const [mul, g, d] of [[1, 1, 0.9], [2.76, 0.3, 0.45], [5.4, 0.08, 0.25]]) {
        const o = ctx.createOscillator(), e = ctx.createGain();
        o.type = 'sine'; o.frequency.value = f0 * up * mul;
        e.gain.setValueAtTime(0.0001, t0); e.gain.exponentialRampToValueAtTime(g, t0 + 0.006); e.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
        o.connect(e); e.connect(out); o.start(t0); o.stop(t0 + d + 0.05);
        o.onended = () => { o.disconnect(); e.disconnect(); };
      }
    });
    // Under the bell, a soft low pop for weight: a breath of low noise and a 220 Hz thump, 60 ms.
    const pop = ctx.createGain(), lp = ctx.createBiquadFilter(), n = ctx.createBufferSource(), o = ctx.createOscillator(), og = ctx.createGain();
    lp.type = 'lowpass'; lp.frequency.value = 700;
    n.buffer = this.noise; n.connect(lp); lp.connect(pop);
    o.type = 'sine'; o.frequency.setValueAtTime(220, now); o.frequency.exponentialRampToValueAtTime(140, now + 0.06); o.connect(og); og.connect(pop);
    og.gain.value = 0.8;
    pop.gain.setValueAtTime(0.0001, now); pop.gain.exponentialRampToValueAtTime(0.5, now + 0.004); pop.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
    pop.connect(out);
    n.start(now, Math.random() * 0.5); n.stop(now + 0.08); o.start(now); o.stop(now + 0.08);
    o.onended = () => { n.disconnect(); lp.disconnect(); o.disconnect(); og.disconnect(); pop.disconnect(); };
    setTimeout(() => { out.disconnect(); send.disconnect(); }, 1500);
  }

  // A short accent made here, of oscillators and the one noise buffer already kept: nothing decoded, nothing cached, every
  // node let go as it ends. (x null: in your head.) What each is:
  //   ring     your guard up in time: a struck steel ring, bright and quick
  //   tick     a mark on the ground that would hurt a lot about to go off: a high, clean blip, to time a jump or a dodge by ear
  //   sizzle   fire on ice (a Thermal Shock): steam hissing off
  //   zap      lightning through the cold or the rot (a Superconduct): a dry crackle
  //   pop      fire in the rot (a Detonate): a soft low thump
  //   dry      a staff shot with no mana for it: a dull click, plainly not a spell's
  //   mote     what a staff's hit gives back of your mana: a little glass ping
  //   cleared  a room's pack all dead: a low, quiet two notes
  //   level    a new level: a rising chord
  //   beacon   something epic or legendary come to rest on the ground: a deep bell
  accent(kind, x = null, y = 0, z = 0, gain = 1) {
    if (!this.ready || this.ctx.state !== 'running') return;
    if (this.reaches(x, y, z, gain) < UNHEARD) return;
    const ctx = this.ctx, now = ctx.currentTime;
    const A = ACCENTS[kind];
    if (!A) return;
    const out = ctx.createGain();
    out.gain.value = A.g * gain;
    let pan = null;
    if (x !== null && x !== undefined) {
      pan = ctx.createPanner();
      pan.panningModel = PANNING; pan.distanceModel = 'inverse'; pan.refDistance = 3; pan.rolloffFactor = 1;
      if (pan.positionX) { pan.positionX.value = x; pan.positionY.value = y; pan.positionZ.value = z; } else pan.setPosition(x, y, z);
      out.connect(pan); pan.connect(this.master); pan.connect(this.reverb);
    } else { out.connect(this.master); out.connect(this.reverb); }
    let end = now;
    A.notes.forEach((f0, i) => {
      const t0 = now + i * (A.step || 0);
      for (const [mul, g, d] of A.parts) {
        const o = ctx.createOscillator(), e = ctx.createGain();
        o.type = A.wave || 'sine'; o.frequency.value = f0 * mul * (0.995 + Math.random() * 0.01);
        e.gain.setValueAtTime(0.0001, t0); e.gain.exponentialRampToValueAtTime(g, t0 + 0.004); e.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
        o.connect(e); e.connect(out); o.start(t0); o.stop(t0 + d + 0.03);
        o.onended = () => { o.disconnect(); e.disconnect(); };
        end = Math.max(end, t0 + d + 0.05);
      }
    });
    if (A.noise) {
      const [f0, f1, d, q] = A.noise, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), e = ctx.createGain();
      src.buffer = this.noise; src.loop = true;
      f.type = 'bandpass'; f.Q.value = q;
      f.frequency.setValueAtTime(f0, now); f.frequency.exponentialRampToValueAtTime(f1, now + d);
      e.gain.setValueAtTime(0.0001, now); e.gain.exponentialRampToValueAtTime(1, now + 0.008); e.gain.exponentialRampToValueAtTime(0.0001, now + d);
      src.connect(f); f.connect(e); e.connect(out);
      src.start(now, Math.random() * 0.5); src.stop(now + d + 0.03);
      src.onended = () => { src.disconnect(); f.disconnect(); e.disconnect(); };
      end = Math.max(end, now + d + 0.05);
    }
    setTimeout(() => { out.disconnect(); pan?.disconnect(); }, (end - now) * 1000 + 300);
  }

  // A burst of filtered noise: the wet sound of a wound opening, or a spurt on each heartbeat.
  gore(x, y, z, gain = 1, dur = 0.28, freq = 900) {
    if (!this.ready || this.ctx.state !== 'running') return;
    const { ctx } = this;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass'; f.Q.value = 1.6;
    const t = ctx.currentTime;
    f.frequency.setValueAtTime(freq * (0.8 + Math.random() * 0.5), t);
    f.frequency.exponentialRampToValueAtTime(freq * 0.26, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const p = ctx.createPanner();
    p.panningModel = PANNING; p.distanceModel = 'inverse'; p.refDistance = 2.5;
    if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z);
    src.connect(f); f.connect(g); g.connect(p); p.connect(this.master);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }
}
