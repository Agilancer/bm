// Boot: the permission gate, threads, GPU, assets, and the render thread's loop.
import { setOpeningTerrain } from './core/terrain.js';
import { GROUPS, GROUP_KEYS, LAIRS, TRIPO_KIND, landLevel } from './core/tripo-monsters.js';
import { BOSSES as DELVE_BOSSES, DELVE as DELVE_CODE, LATCHES as DELVE_LATCHES, delveOf, inDungeon as inDelve } from './core/dungeon.js';
import { KEYS as CASTLE_KEYS, latchWord } from './core/castle-keys.js';
import { castleVistas, vistaAt } from './core/castle-finds.js';
import { OPENING, OPENING_REVISION } from './core/opening.js';
import { OpeningHUD } from './ui/opening.js';
import { ChatLog } from './ui/chatlog.js';
import { QuestTrail } from './ui/trail.js';
import { Audio } from './audio.js';
import { Music } from './music.js';
import { inTown } from './core/town.js';
import { velscourGround } from './core/velscour-ground.js';
import { C, C_BLEEDS, C_SIZE, CHARS_START, CTRL, CUE, EV, EV_CAPACITY, EV_FLOATS, H, INPUT, MAX_CHARS, MAX_SLIMES, SLIME_FLOATS, SLIMES_START, SNAP_FLOATS, STATE_NAMES, TACTICS, TOTAL_BYTES, WEAPONS, mapShared } from './core/layout.js';
import { clamp, damp, lerp, smoothstep, wrapAngle } from './core/math.js';
import { FileWatch, getFile, watchFiles } from './core/files.js';
import { initGPU, isIOS, isMobileDevice, lighten } from './gfx/gpu.js';
import { installIOSViewport } from './ui/ios-viewport.js';
import { Governor, PHONE_ONLY_STEPS } from './gfx/governor.js';
import { STEPS as DESK_STEPS, deskStep } from './gfx/deskscale.js';
import { RenderDiagnostics } from './gfx/render-diagnostics.js';
import { Clock } from './clock.js';
import { Renderer } from './gfx/renderer.js';
import { Input } from './input.js';
import { Drops, boardPose } from './items/drops.js';
import { settleSkull } from './items/skins.js';
import { ROBES, ROBE_SETS, SET_PARTS, SHIELDS, SKULLS, colorOf, gearTotals, nameOf, rollGem, rollRobe, rollShield, rollSkull, rollWeapon, makeRng, writeWeapon } from './items/items.js';
import { MAX_LEVEL, levelPerks, stepXp, xpFor, XP_OF } from './items/levels.js';
import { OUTSIDE, readyQuests, summon } from './ui/phobos-ready.js';
import { GemFx } from './gfx/gemfx.js';
import { Pack } from './items/pack.js';
import { addPart, capture, restore, saves, setCard } from './saves.js';
import { Chests } from './items/chests.js';
import { Doors } from './items/doors.js';
import { PhobosDoors } from './items/phobos-doors.js';
import { Bells } from './items/bells.js';
import { buildSites } from './core/sites.js';
import { saveSettings, settings, Title } from './title.js';
import { beat, keepAwake } from './core/beat.js';
import { ViewSwitch } from './ui/view.js';
import { icon, paintIcons, setIcon } from './ui/icons.js';
import { place as placeThumbs } from './ui/thumbs.js';
import { loadSkin } from './ui/skin.js';
import { SKIN_PARTS, pickSets } from './gfx/bodyskin.js';
import { THIRD } from './core/third.js';
import { SPELLS } from './sim/spells.js';
import { TIER_LEVEL, TIER_OF } from './sim/skills.js';
import { Inventory } from './ui/inventory.js';
import { SpellBar } from './ui/spellbar.js';
import { WorldMap } from './ui/map.js';
import { WildsUI } from './ui/wilds.js';
import { RoadFolk } from './ui/roadfolk.js';
import { WILD } from './core/wilds.js';
import { OUTPOSTS } from './core/wilds-data.js';
import { GATHER_SHOWN } from './folk/quests.js';
const WILD_CLEARED = WILD.CLEARED;
import { SpellSound } from './spellsound.js';
import { HERO_SLOTS, makeCast, withBrokers } from './core/heroes.js';
import { HeroTalk } from './ui/heroes.js';
import { PartyUI } from './ui/party.js';
import { HeroPlayUI } from './ui/heroplay.js';
import { PartyBook } from './ui/partybook.js';
import { fits, partyDrops, useKit } from './items/partygear.js';
import { TownClient } from './folk/client.js';
import { DOOR_DUE } from './folk/first-visit.js';
import { FolkBodies } from './gfx/folk.js';
import { TownUI } from './ui/folk.js';
import { followedFor, pauseCard, whereWords } from './ui/pausecard.js';
import { Tracker } from './ui/tracker.js';
import { BOSS_CHEST, LAST_CHEST, hands, matName, RARITIES } from './items/items.js';
import { Lands } from './ui/lands.js';
import { AutoPlay } from './ui/autoplay.js';
import { FirstSight } from './ui/firstsight.js';
import { FoeBars, isBoss } from './ui/foebars.js';
import { DmgNums } from './ui/dmgnums.js';
import { Arrange } from './ui/arrange.js';
import { groundAt, setHomes } from './ui/places.js';
import { HallUI } from './ui/testhall.js';
import { HALL, SPAWN, hallAt, inHall } from './core/testhall.js';
import { CritterField, lineClear, meshHeight, REACH as CRITTER_REACH, PICK_ROOM } from './core/critters.js';
import { CritterLook } from './gfx/critters.js';
import { CritterWords } from './ui/critterwords.js';
import { beginRun, deathWords, noteEvent, noteRun, trailSentence } from './core/lastrun.js';
import { HUB_SMOKE } from './core/phobos-hubs.js';
import { Beacon, HOME as BEACON_HOME } from './ui/beacon.js';
import { afterHush, hushed } from './ui/hush.js';

const BASE = new URL('..', import.meta.url).href;
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const AUTO = params.has('auto');
// How the last run ended, and how light to load (src/core/lastrun.js). (Tests under ?auto are killed, not left: not judged.)
// (On a PC the level steps Auto's graphics down, and only a run that went soon after it loaded counts: src/gfx/gpu.js lighterPC.)
if (isIOS()) installIOSViewport();
const RUN = AUTO && !params.has('light') ? { died: null, light: 0 } : beginRun(params, { pc: !isMobileDevice() });
const renderDiagnostics = new RenderDiagnostics(params.has('diagnose'));
// Every new game begins with the witch in the cave.
const OPENING_ENABLED = !params.has('noopening');   // (?noopening starts in the town, for tests)
const CONSENT_KEY = 'bm-threads-consent';
// What a start downloads, for the keep-files question: 375 MB over about 940 files, measured by tools/keep_check.mjs
// (2026-11-09, a fresh browser, desktop graphics).
const KEEP_MB = 375;
const AUTOSAVE_EVERY = 20;   // seconds of play between the saves Continue picks up
const title = new Title();
window.bmTitle = title;

// ---- job pool ----------------------------------------------------------------------------------------------

// (From 11 on, the Tripo monsters' groups: src/core/tripo-monsters.js.)
// How far off a death still pays you its experience: your spells, your party and your dead all fight well inside it.
const KILL_REACH = 90;
// The hour it is at the Drawbridge Gate the first time Lisandra's door sets you down there (the door, below).
const PHOBOS_FIRST_HOUR = 8;
const XP_LAIRS = LAIRS.filter((l) => l.xpScale);
const FOE_NAMES = ['KNIGHT OF VELSCOUR', 'KNIGHT OF TESSARIEL', 'GREAT CRAB', 'GRAVEHART', 'BONE HYDRA', 'THE RISEN', 'OGRE', '', '', 'WEREWOLF', 'ABYSSAL MOUTH',
  ...GROUP_KEYS.map((g) => GROUPS[g].name)];

// A picture to decode is passed straight to the thread with the fewest in hand: the decoding is the browser's, off to one
// side, and the thread is free again at once. Anything else is work that keeps its thread until it's done, so those wait
// in a line and each thread takes one at a time: a picture then never waits behind more than one piece of it (the land is
// cut into small pieces for that, src/gfx/renderer.js load).
class Pool {
  constructor(size) {
    this.size = 0;
    this.workers = [];
    this.waiting = new Map();
    this.next = 1;
    this.line = [];        // work waiting for a thread
    this.working = [];     // which threads have a piece of work
    this.decoding = [];    // how many pictures each has in hand
    this.leaving = [];     // lent for the load, and to go once idle
    for (let i = 0; i < size; i++) this.add();
  }

  add() {
    const i = this.workers.length;
    const w = new Worker(new URL('./sim/job.worker.js', import.meta.url), { type: 'module' });
    w.onmessage = (e) => {
      const { id, result, error } = e.data;
      const p = this.waiting.get(id);
      this.waiting.delete(id);
      if (!p) return;
      if (p.light) this.decoding[i]--; else { this.working[i] = false; this.hand(); }
      this.dismiss(i);
      if (error) p.reject(new Error(error)); else p.resolve(result);
    };
    w.onerror = (e) => { console.error('job worker', e.message); };
    this.workers.push(w);
    this.working[i] = false; this.decoding[i] = 0;
    this.size = this.workers.length;
  }

  /** More threads for the load: the two kept for the simulation and the drawing have little to do until the game is up. */
  lend(n) { for (let k = 0; k < n; k++) this.add(); return n; }

  /** And given back once the load is done: each as soon as it has nothing in hand. */
  takeBack(n) {
    this.size -= n;
    for (let i = this.size; i < this.size + n; i++) { this.leaving[i] = true; this.dismiss(i); }
  }

  dismiss(i) {
    if (this.leaving[i] && !this.working[i] && !this.decoding[i]) { this.workers[i].terminate(); this.leaving[i] = false; }
  }

  // (pin: the one thread this work always goes to, waiting for it if it's busy: a kind of work that needs a great deal
  // loaded to do it, Phobos's near cells, is then loaded on one thread and not on each in turn.)
  run(type, args, transfer, pin) {
    const id = this.next++;
    return new Promise((resolve, reject) => {
      const job = { id, type, args, transfer, resolve, reject, light: type === 'decode', pin };
      if (job.light) {
        let to = 0;
        for (let i = 1; i < this.size; i++) if (this.decoding[i] < this.decoding[to]) to = i;
        this.decoding[to]++;
        this.send(to, job);
      } else { this.line.push(job); this.hand(); }
    });
  }

  /** The next pieces of work, to whichever threads have none. */
  hand() {
    for (let i = 0; i < this.size && this.line.length; i++) {
      if (this.working[i]) continue;
      const k = this.line.findIndex((j) => j.pin === undefined || j.pin % this.size === i);
      if (k < 0) continue;
      this.working[i] = true;
      this.send(i, this.line.splice(k, 1)[0]);
    }
  }

  send(i, job) {
    this.waiting.set(job.id, job);
    this.workers[i].postMessage({ id: job.id, type: job.type, args: job.args }, job.transfer || []);
  }

  startPlanners(buffer, budget, interval, threads = this.size) {
    this.workers.slice(0, threads).forEach((w, index) => w.postMessage({ id: 0, type: 'plan', args: { buffer, index: index + 1, budget, interval } }));
  }
}

// ---- thread budget ---------------------------------------------------------------------------------------------

function threadPlan(mobile) {
  const cores = navigator.hardwareConcurrency || 4;
  // Leave one logical core for the OS and browser, two on a phone where heat is the real limit.
  const spare = mobile ? 2 : 1;
  const usable = Math.max(2, cores - spare);
  // (A phone: two, and no more. Every thread is a copy of the land's code and data and a heap of its own, 25 to 95 MB
  // apiece measured, and four of them working through the land at once was 400 MB of a load that a phone's browser ends
  // the page for. README.md, "When the browser closes the game".)
  // On iOS the single land worker also handles the load to avoid a second peak heap.
  const pool = isIOS() ? 1 : Math.max(1, Math.min(usable - 2, mobile ? 2 : 30));
  return { cores, usable: pool + 2, pool };
}

// ---- gate ---------------------------------------------------------------------------------------------------------

const state = { started: false, paused: false, gameShown: 0 };

async function enableIsolation() {
  if (window.crossOriginIsolated || !('serviceWorker' in navigator) || !window.isSecureContext) return false;
  // One try. If the page comes back still not isolated, the game runs on message passing instead.
  // (And with no session storage to remember the try by, none: a reload that can't know it's been tried could loop.)
  try {
    if (sessionStorage.getItem('bm-coi-tried')) return false;
    sessionStorage.setItem('bm-coi-tried', '1');
  } catch { return false; }
  try {
    const reg = await navigator.serviceWorker.register(settings.keep === 'yes' ? 'coi-sw.js?keep=1' : 'coi-sw.js');
    const sw = navigator.serviceWorker;
    // Reloaded only once the worker's really there to answer the reload: it's taken the page (controllerchange), or at
    // least it's active, so the next load goes through it. Not there in time, the game starts as it is, on messages,
    // rather than flash white and come back no better off.
    const ready = () => !!sw.controller || reg.active?.state === 'activated';
    if (!ready()) {
      await new Promise((resolve) => {
        const to = setTimeout(done, 8000);
        function done() { clearTimeout(to); sw.removeEventListener('controllerchange', done); resolve(); }
        sw.addEventListener('controllerchange', done);
        const w = reg.installing || reg.waiting || reg.active;
        if (w) w.addEventListener('statechange', () => { if (w.state === 'activated' || w.state === 'redundant') done(); });
      });
    }
    if (!ready()) return false;
    location.reload();
    return true;
  } catch (e) {
    console.warn('no service worker, so threads will talk by message', e);
    return false;
  }
}

// ---- keeping the game on this device (coi-sw.js) -------------------------------------------------------------------

const canKeep = () => 'serviceWorker' in navigator && window.isSecureContext && 'caches' in window;

/** Asked once, before the title. Kept, the next start reads the files from here and downloads only what has changed. */
function askKeep() {
  return new Promise((resolve) => {
    $('card').style.display = '';
    $('card').innerHTML = `<b>Keep Bellmourn on this device?</b><br>
      The game downloads about ${KEEP_MB} MB as it starts. Kept here, the next start reads those files from your device and
      downloads only what has changed since (it checks once, at the start). Not kept, they come down every time.
      <div class="small">They're kept in this browser's storage for this site. You can change your mind in Settings, under Game files, which also clears them.</div>`;
    $('buttons').innerHTML = '<button class="big" id="keepYes">KEEP IT HERE</button><button class="alt" id="keepNo">Download each time</button>';
    const pick = (v) => {
      title.unlock();
      settings.keep = v;
      saveSettings();
      const sel = document.querySelector('[data-k="keep"]');
      if (sel) sel.value = v;
      $('card').textContent = 'Preparing...';
      $('buttons').innerHTML = '';
      resolve(v);
    };
    $('keepYes').onclick = () => pick('yes');
    $('keepNo').onclick = () => pick('no');
  });
}

/** The service worker as the player wants it: keeping the files, or not. (It also lends shared memory where the host can't.) */
async function useStore(keep) {
  if (!canKeep()) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const keeping = ((reg?.active || reg?.waiting || reg?.installing)?.scriptURL || '').includes('keep=1');
    if (keep !== keeping && (keep || reg)) await navigator.serviceWorker.register(keep ? 'coi-sw.js?keep=1' : 'coi-sw.js');
    if (keep) navigator.storage?.persist?.().catch(() => { /* the browser's call */ });
    else await Promise.all(['bm-files-v1', 'bm-meta-v1'].map((k) => caches.delete(k)));
  } catch (e) { console.warn('game files', e); }
}

function showFail(message) {
  $('card').innerHTML = `<b>This game needs WebGPU.</b><br>${message}<div class="small">Current versions of Chrome, Edge and Safari have it, on PC and on phones. Firefox has it on Windows. If yours is up to date, check that hardware acceleration is on.</div>`;
  $('buttons').innerHTML = '';
}

async function main() {
  const mobile = isMobileDevice();
  const plan = threadPlan(mobile);
  if (!navigator.gpu) { showFail('This browser does not offer it.'); return; }
  // (?keep: keep the files, unasked, for tests of coi-sw.js.)
  if (AUTO) { if (params.has('keep')) { settings.keep = 'yes'; await useStore(true); } boot(plan, plan.pool); return; }
  // The title comes up once the page won't reload under it for shared memory, and the game loads behind it.
  const go = async (pool) => {
    if (settings.keep === 'ask' && canKeep()) await askKeep();
    await useStore(settings.keep === 'yes');
    if (!window.crossOriginIsolated && (await enableIsolation())) return;
    $('gate').classList.add('gone');
    title.start();
    boot(plan, pool);
  };
  // (Storage can refuse even to be read: a private window, a phone's settings. Then it's asked each time, and that's all.)
  const consentGet = () => { try { return localStorage.getItem(CONSENT_KEY); } catch { return null; } };
  const consentSet = (v) => { try { localStorage.setItem(CONSENT_KEY, v); } catch { /* not kept */ } };
  const consented = consentGet();
  if (consented === 'all') { go(plan.pool); return; }
  if (consented === 'few') { go(1); return; }
  $('card').innerHTML = `<b>Bellmourn is asking to use your hardware.</b><br>
    ${plan.usable} of your ${plan.cores} CPU threads${mobile ? ' (some left free, so your phone stays cool)' : ''}, and your GPU at its highest performance setting.
    One thread runs the world, one draws it, and the rest load the game and plan the enemy's moves.
    <div class="small">Browsers have no pop-up for this, so this is the question. Shared memory between threads may need one quick page reload. You can change your mind later by clearing this site's data.</div>`;
  $('buttons').innerHTML = '<button class="big" id="allow">ALLOW</button><button class="alt" id="few">Use fewer threads</button>';
  // (the click also lets the title's sound play, so it needn't ask for one)
  $('allow').onclick = () => {
    title.unlock();
    consentSet('all');
    $('card').textContent = 'Preparing...';
    $('buttons').innerHTML = '';
    go(plan.pool);
  };
  $('few').onclick = () => {
    title.unlock();
    consentSet('few');
    $('buttons').innerHTML = '';
    go(1);
  };
}

function failOnTitle(message) {
  title.hide(true);
  $('gate').classList.remove('gone');
  $('bar').style.display = 'none';
  $('card').style.display = '';
  $('card').textContent = message;
}

// (A lost GPU, src/main.js boot: when it last happened, and that Continue's to be offered once the page is back.)
const GPU_LOST_AT = 'velscour.gpuLostAt', GPU_LOST_OFFER = 'velscour.gpuLostOffer', GPU_LOST_NOTE = 'velscour.gpuLostNote';
let keepForReset = null;          // saves the game for Continue, once there's a game to save
let gpuNote = null;               // what the GPU was doing as it went: told when Continue's offered, for the next fix
let leaving = false;              // the page going away: a GPU lost then is only the page shutting
addEventListener('pagehide', () => { leaving = true; });

async function boot(plan, poolSize) {
  $('card').style.display = 'none';
  $('buttons').innerHTML = '';
  $('bar').style.display = 'block';
  // The bar only goes forward, and holds short of the end until the game is ready to play: 100% is shown as the title's
  // menu comes up, and not before. (It used to count past 100%, to 114%, on a guess at how many steps the load had.)
  // Under it, the file coming down: every thread's fetches are told to `files` (src/core/files.js).
  let shown = 0, fileAsked = false;
  const files = new FileWatch();
  const paint = () => {
    const pct = Math.floor(shown * 100);
    $('bar').firstElementChild.style.width = `${pct}%`;
    $('file').textContent = files.name;
    if (title.up && shown < 1) title.progress(pct, files.name);
  };
  const setProgress = (t, msg, final = false) => {
    shown = final ? 1 : Math.max(shown, Math.min(0.99, t));
    if (msg) $('status').textContent = msg;
    paint();
  };
  // (Files come and go by the dozen: the name on screen is brought up to date once a frame.)
  const fileNoted = (f) => {
    files.note(f);
    if (fileAsked) return;
    fileAsked = true;
    requestAnimationFrame(() => { fileAsked = false; if (shown < 1) paint(); });
  };
  watchFiles(fileNoted);
  setProgress(0.02, 'Waking the GPU...');
  let gpu;
  // (A PC whose browser closed the game, or lost its GPU, soon after it loaded last time starts Auto a step lighter or two.)
  try { gpu = await initGPU(settings.gfx, { light: RUN.light }); } catch (e) { failOnTitle(''); showFail(e.message); return; }
  console.info(`graphics: ${gpu.tier.name} (${settings.gfx === 'auto' ? 'auto' : 'set'}) on ${gpu.name || gpu.info?.vendor || 'an unnamed GPU'}${gpu.shared ? ', which shares the computer\'s memory' : gpu.laptop ? ', a laptop\'s card' : ''}${gpu.mem ? `; ${gpu.mem} GB of RAM` : ''}${gpu.lightened ? '; lighter for the last run' : ''}`);
  // (A phone whose browser closed the game last time loads lighter: src/core/lastrun.js.)
  if (gpu.mobile && !gpu.ios && RUN.light) gpu.tier = lighten(gpu.tier, RUN.light);
  noteRun({ stage: 'loading' });
  // On iOS wait for an explicit return to title after a device loss. Other
  // platforms still reload once and guard against repeated resets.
  let pauseForReset;
  // A reported OOM can leave invalid textures before device.lost fires.
  // Stop submissions and save once, even if both signals arrive.
  const recoverIOS = async (oom = false) => {
    if (leaving || gpu.stopped) return;
    gpu.stopped = true;
    pauseForReset?.();
    const note = (oom ? 'The GPU ran out of memory. ' : '') + (gpuNote?.() || '');
    noteRun({ ended: document.hidden ? 'hidden' : 'gpu', gpu: note });
    try {
      sessionStorage.setItem(GPU_LOST_OFFER, '1');
      sessionStorage.setItem('velscour.skipSplash', '1');
      sessionStorage.setItem(GPU_LOST_NOTE, note);
    } catch { /* recovery is still available without session storage */ }
    failOnTitle('Graphics interrupted. Checking your save…');
    $('gate').style.zIndex = '10000';
    await Promise.race([Promise.resolve().then(() => keepForReset?.()), new Promise((r) => setTimeout(r, 3000))]).catch(() => {});
    failOnTitle(oom ? 'Graphics memory ran out. Return to the title screen to reload the game.'
      : 'Graphics interrupted. Return to the title screen to reload the game.');
    $('buttons').innerHTML = '<button class="big" id="gpuReload">RETURN TO TITLE</button>';
    $('gpuReload').onclick = () => { leaving = true; location.reload(); };
  };
  gpu.device.lost.then(async (info) => {
    if (leaving) return;
    console.error('device lost', info.reason, info.message);
    renderDiagnostics.fail(new Error(info.message || 'no message'), `device lost (${info.reason})`);
    // An invalid device cannot draw again. Stop submitting before saving.
    // On iOS never reload the game behind the player's back, even on the
    // first loss. This can handle device loss, not a browser process kill.
    if (gpu.ios) return recoverIOS();
    let last = 0, noStore = false;
    try { last = +sessionStorage.getItem(GPU_LOST_AT) || 0; } catch { noStore = true; }
    // (Nor a third time in ten minutes, however far apart: a device that keeps taking its GPU back isn't going to stop.)
    let times = [];
    try { times = JSON.parse(sessionStorage.getItem(GPU_LOST_AT + 's') || '[]'); if (!Array.isArray(times)) times = []; times = times.filter((t) => Date.now() - t < 600000); } catch { noStore = true; }
    // (And with no storage to count them in, never by itself: a reload that can't remember the last would loop. The
    // player's asked instead.)
    if (noStore || Date.now() - last < 60000 || times.length >= 2) {
      noteRun({ ended: document.hidden ? 'hidden' : 'gpu', gpu: gpuNote?.() || '' });
      failOnTitle('The graphics reset again. Reload the page to carry on: your game is kept for Continue.');
      $('buttons').innerHTML = '<button class="big" id="gpuReload">RELOAD</button>';
      $('gpuReload').onclick = () => { leaving = true; location.reload(); };
      await Promise.race([keepForReset?.(), new Promise((r) => setTimeout(r, 3000))]).catch(() => {});
      return;
    }
    try { sessionStorage.setItem(GPU_LOST_AT + 's', JSON.stringify([...times, Date.now()])); } catch { /* no storage */ }
    try {
      sessionStorage.setItem(GPU_LOST_AT, String(Date.now())); sessionStorage.setItem(GPU_LOST_OFFER, '1'); sessionStorage.setItem('velscour.skipSplash', '1');
      sessionStorage.setItem(GPU_LOST_NOTE, gpuNote?.() || '');
    } catch { /* no storage */ }
    // (Taken back while the page was put away, as a phone does to any page: no sign the game was too much for it, so not
    // noted as a loss, which would load the next start lighter for good.)
    noteRun({ ended: document.hidden ? 'hidden' : 'gpu', gpu: gpuNote?.() || '' });
    failOnTitle('The graphics reset. Keeping your game, and starting again...');
    await Promise.race([keepForReset?.(), new Promise((r) => setTimeout(r, 3000))]).catch(() => {});
    // (Out of sight, it waits to be looked at again: loading the whole game where nobody's watching is the surest way to
    // have the browser let the page go, and a phone often takes the GPU back just because the page was put away.)
    if (document.hidden) await new Promise((r) => document.addEventListener('visibilitychange', () => { if (!document.hidden) r(); }));
    leaving = true;
    location.reload();
  });
  let gpuErrors = 0, outOfMemory = false;
  gpu.device.addEventListener('uncapturederror', (e) => {
    window.__gpuErrors = ++gpuErrors; renderDiagnostics.fail(e.error, 'GPU validation'); if (gpuErrors < 6) console.error('GPU error:', e.error.message);
    gpu.fresh?.suspect(e.error);   // (just after views were made fresh: theirs, likely, so that stops: src/gfx/freshviews.js)
    // The GPU saying it has no memory left for something asked of it: what's drawn with that is missing or black from here
    // on, and the next thing may be the device lost. Noted, so the next start loads lighter (src/core/lastrun.js), and the
    // game kept now, while it can be.
    if (!outOfMemory && typeof GPUOutOfMemoryError !== 'undefined' && e.error instanceof GPUOutOfMemoryError) {
      outOfMemory = true;
      if (gpu.memory) gpu.memory.oom = true;
      noteRun({ oom: true, memory: gpu.memory?.snapshot() });
      console.warn('memory: the GPU is out of memory; the next start loads lighter');
      if (gpu.ios) return recoverIOS(true);
      keepForReset?.().catch(() => {});
    }
  });
  const canvas = $('view');
  // Each thread of the load holds some 100 MB while it works and a good part of it after (measured at the Medium setting,
  // November 2026: fifteen threads loaded in 11 s and left the page at 2.6 GB, five in 14 s and left it at 1.6). So a
  // computer whose GPU shares its memory, or that has little, or is on a lighter setting, loads with three; any other with
  // eight at most, past which the load is no quicker.
  const tight = gpu.shared || (gpu.mem && gpu.mem <= 8) || gpu.tier.texScale < 1;
  if (!gpu.mobile) poolSize = Math.min(poolSize, tight ? 3 : 8);
  const pool = new Pool(poolSize);
  // While the game loads, the threads kept back for the simulation and the drawing work on it too (not on a phone, where
  // every thread is memory and heat, nor on a computer short of memory, nor when fewer threads were asked for).
  const lent = !gpu.mobile && !tight && poolSize === Math.min(plan.pool, 8) ? pool.lend(Math.max(0, Math.min(2, plan.cores - 1 - poolSize))) : 0;
  const isolated = window.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined' && !params.has('nosab');
  const buffer = isolated ? new SharedArrayBuffer(TOTAL_BYTES) : null;
  const shared = buffer ? mapShared(buffer) : mapShared(new ArrayBuffer(TOTAL_BYTES));
  const input = new Input(canvas, shared.input);
  // The world holds still under the title.
  if (!AUTO) shared.input[INPUT.PAUSE] = 1;
  setProgress(0.05, `Loading with ${poolSize} threads...`);

  const renderer = new Renderer(gpu, canvas, pool);
  renderer.openingEnabled = OPENING_ENABLED;
  setOpeningTerrain(OPENING_ENABLED);
  const simWorker = new Worker(new URL('./sim/sim.worker.js', import.meta.url), { type: 'module' });
  pauseForReset = () => {
    shared.input[INPUT.PAUSE] = 1;
    if (!buffer) simWorker.postMessage({ input: shared.input.slice() });
  };
  // The townsfolk, on a thread of their own (src/folk/). The sim has where they stand, to bump you off them.
  const town = new TownClient(BASE, isolated, !!gpu.mobile, gpu.tier.folkCrowd || 0);
  renderer.folk = new FolkBodies(renderer, town.map);
  town.onReady = (m) => renderer.folk.setBeds(m.beds);
  if (town.buffer) simWorker.postMessage({ type: 'folk', buffer: town.buffer });
  const audio = new Audio(BASE, title.ctx, title.out, settings.ambience);
  // The music of where you are, and a fight's (src/music.js), down the title's music line: the Music setting is its volume.
  const music = new Music(BASE, title.ctx, title.musicBus, () => settings.music);
  let latestSnap = null;
  // Saves and loads are asked of the simulation thread, and answered by id.
  const calls = new Map();
  let callId = 0;
  const simCall = (type, data) => new Promise((resolve, reject) => {
    const id = ++callId;
    calls.set(id, { resolve, reject });
    simWorker.postMessage({ type, id, data });
  });
  const simReady = new Promise((resolve, reject) => {
    simWorker.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'ready') resolve();
      else if (m.type === 'error') { console.error(m.message); reject(new Error(m.message)); }
      else if (m.type === 'file') fileNoted(m);
      else if (m.type === 'snap') {
        // The worker keeps stepping if the page stalls. Give its one transfer
        // buffer back immediately, keeping the page's snapshot readable.
        if (m.recycle) {
          latestSnap ??= new Float32Array(m.snap.length);
          latestSnap.set(m.snap);
          simWorker.postMessage({ type: 'recycleSnap', snap: m.snap }, [m.snap.buffer]);
        } else latestSnap = m.snap;
        if (m.events) pendingEvents.push(m.events);
      }
      else if (m.type === 'look') { input.yaw = m.yaw; input.pitch = m.pitch; }
      else if (m.type === 'heroPlay') game?.heroPlay?.onMessage(m);
      else if (m.type === 'heroState') { const c = calls.get(m.id); calls.delete(m.id); c?.resolve(m.heroes); }
      else if (m.type === 'warrens') { game?.party?.onWarrens(m); renderer?.setScenery?.(m.flipped); }
      // (What monsters have marked on the ground and thrown, near you: src/sim/perils.js. Auto-play steps out of it.)
      else if (m.type === 'perils') { if (game) game.perils = { marks: m.marks, shots: m.shots, order: m.order || null, at: performance.now() }; }
      else if (m.type === 'hall') game?.hallUI?.onHall(m);
      else if (m.type === 'hallSummoned') game?.hallUI?.onSummoned(m);
      else if (m.type === 'restart') { input.yaw = m.yaw ?? Math.PI; input.pitch = 0; hud.reset(); renderer.clearBlood(); game?.drops.clear(); game?.spellSound?.clearZones(); }
      else if (m.type === 'placed') {
        const c = calls.get(m.id);
        calls.delete(m.id);
        if (c) { if (m.error) c.reject(new Error(m.error)); else c.resolve(m.data); }
      }
    };
    simWorker.onerror = (e) => { console.error('sim worker', e.message); reject(new Error(e.message)); };
  });
  const pendingEvents = [];
  const hz = gpu.tier.sim;
  // The other Tessariels this session (src/core/heroes.js): who they are is kept, so the same people are about next time.
  // How many: HERO_SLOTS, unless the player's own setting says fewer (or ?heroes=N for tests).
  const heroCount = params.has('heroes') ? Number(params.get('heroes')) : settings.heroes === 'off' ? 0
    // (The same on every device and tier, and never fewer for a browser that closed the game last time: OWNER RULE, "DO NOT
    // REDUCE THE NUMBER OF NPC PLAYERS". The party for the Warrens is hired from these, too. tests/crash-party.test.mjs.)
    : settings.heroes === 'few' ? 8 : HERO_SLOTS;
  let cast = [];
  if (heroCount > 0) {
    try {
      const [roster, kit, names] = await Promise.all(['roster', 'kit', 'names'].map((n) => getFile(`${BASE}assets/game/heroes/${n}.json`, 'json')));
      // (What the party's gear is rolled from: their weapons and shields, your own gear sets' colours, the bodies. src/items/partygear.js.)
      const looks = await getFile(`${BASE}assets/game/heroes/looks.json`, 'json').catch(() => ({ sets: [] }));
      useKit(kit, looks, roster);
      let kept = null;
      try { kept = JSON.parse(localStorage.getItem('bm.heroes') || 'null'); } catch { /* none */ }
      const seed = kept?.seed || Math.floor(Math.random() * 2 ** 31);
      try { localStorage.setItem('bm.heroes', JSON.stringify({ ...(kept || {}), seed })); } catch { /* full */ }
      cast = withBrokers(makeCast(roster, kit, names, Math.min(heroCount, HERO_SLOTS), seed, params.get('bodies')?.split(',') || null), roster, kit, !!gpu.tier.lean);
    } catch (e) { console.warn('heroes', e); cast = []; }
  }
  renderer.heroCast = cast;
  simWorker.postMessage({ type: 'boot', buffer, hz, recycle: !buffer, base: BASE, opening: OPENING_ENABLED, heroes: cast, hour: renderer.hour, lean: !!gpu.mobile, rigs: gpu.tier.tripoRigs || 0 });

  const hud = new Hud(gpu, plan, poolSize, isolated, input);
  const start = performance.now();
  let swordList, game = null, simMs = 0;
  try {
    await Promise.all([
      getFile(`${BASE}assets/game/items/swords.json`, 'json').then((j) => { swordList = j; }),
      renderer.load(BASE, (t) => setProgress(0.05 + t * 0.9, 'Building the village...')),
      simReady.then(() => { simMs = performance.now() - start; }),
      audio.load().catch((e) => console.warn('audio', e)),
    ]);
  } catch (e) {
    if (gpu.stopped) return;
    failOnTitle(`Failed to load: ${e.message}`);
    console.error(e);
    return;
  }
  if (gpu.stopped) return;
  const loadMs = performance.now() - start;
  if (renderer.astc.on) {
    const a = renderer.astc.stats;
    console.info(`graphics: ${a.packed} pictures packed to ASTC on the GPU, ${Math.round(a.plainMB)} MB to ${Math.round(a.packedMB)}; ${a.kept} kept plain, ${a.masks} of them for a mask in their alpha (src/gfx/astc.js)`);
  }
  pool.takeBack(lent);
  setProgress(0.99, 'Opening the gates...');
  // Tasks for the pool once the load is done: thinking about the fight.
  if (buffer) {
    shared.ctrl[CTRL.PLAN_RUN] = 1;
    // On a phone every thread awake is heat the GPU then can't spend, so the planners take far less: the fight doesn't
    // need many rollouts to read, and they never slowed the frame on a PC.
    // (And every thread kept is memory: each holds its own copy of the land's code and data, 25 MB at rest and up to 95 after
    // working. So the load's threads are let go once it's done. A phone, or the Low setting, keeps one, for the land laid
    // again round you, and plans nothing: the one knight whose tactics the planners weigh fights as well on even weights.
    // A PC keeps four for planning, however many cores it loaded with, and one more for the land.)
    if (gpu.tier.lean) {
      shared.ctrl[CTRL.PLAN_RUN] = 0;
      pool.takeBack(pool.size - 1);
      renderer.landPool = pool;
    } else {
      pool.takeBack(Math.max(0, pool.size - 4));
      pool.startPlanners(buffer, 4, 40);
      // (The planners keep their threads for good, so the land laid again round you out in the countries has one of its own.)
      renderer.landPool = renderer.landPool || new Pool(1);
    }
  } else pool.takeBack(pool.size - 1);   // (no shared memory, so no planners: one thread, for the land)

  // ---- the render thread's loop --------------------------------------------------------------------------------------

  game = new GameView(renderer, shared, input, audio, hud, gpu, simWorker, buffer);
  game.town = town;
  town.on((e) => game.townEvent(e));
  addPart('town', { save: () => town.save(), load: (d) => town.load(d) });
  renderer.folk.load(BASE).catch((e) => console.warn('townsfolk', e));
  const pack = new Pack();
  pack.load(null);
  const worldMap = new WorldMap(BASE, input.touch, renderer.landPool);
  worldMap.load(null);
  worldMap.input = input;
  game.worldMap = worldMap;
  // What of the land you've seen.
  addPart('map', { save: () => worldMap.save(), load: (d) => worldMap.load(d) });
  game.gemFx = new GemFx(renderer);
  // The gilded critters crawling about the hillsides (src/core/critters.js; drawn by src/gfx/critters.js). A click on one, or
  // a tap, catches it for what it's worth: input.onPick, game.pickCritter. (Sat on the ground as it's drawn, its own grid.)
  game.critters = new CritterField({ ground: (x, z) => meshHeight(x, z, renderer.terrainCell || 2) });
  game.critterLook = new CritterLook(renderer);
  game.critterWords = new CritterWords({ renderer });
  // (A tap on the quest tracker first: on a phone the stick's layer lies over it, so its taps come this way. src/ui/tracker.js)
  input.onPick = (sx, sy, how) => game.tracker?.tapAt(sx, sy) || game.pickCritter(sx, sy, how);
  input.onHover = (sx, sy) => game.hoverCritter(sx, sy);
  const GEM_COLOR = (g) => ({ ruby: '#d8362c', topaz: '#e2a63a', emerald: '#3fb56a', sapphire: '#3f7fe0', amethyst: '#a45ad6', diamond: '#cfe6ee' }[g.kind]);
  // (bm.wear('crimson_regalia') dresses the whole body in one set, to look at it; bm.wear() goes back to what's worn.)
  let forcedSkin = null;
  const wearSkins = () => {
    const skin = renderer.bodySkin;
    if (!skin) return;
    skin.ready.then(() => skin.wear(forcedSkin ? Object.fromEntries(SKIN_PARTS.map((p) => [p, forcedSkin])) : pickSets(skin.sets, pack.slots))).catch((e) => console.warn('body skin', e));
  };
  game.wearSkin = (id) => { forcedSkin = id || null; wearSkins(); };
  const arm = () => {
    writeWeapon(shared.input, pack.slots.main, gearTotals(pack.slots), levelPerks(pack.level));
    shared.input[INPUT.LEVEL] = pack.level;
    // (GOD MODE, from the skull: everything dies at one blow.)
    if (game.lands?.cheats.god) for (const k of [INPUT.POWER, INPUT.W_MIN, INPUT.W_MAX]) shared.input[k] *= 1000;
    // (Bare hands: the gauntlet code is still in the renderer, nothing asks for it.)
    renderer.gauntlets = null;
    const off = pack.slots.off, skull = pack.slots.skull;
    shared.input[INPUT.SHIELD] = off ? 1 : 0;
    shared.input[INPUT.SKULL] = skull ? 1 : 0;
    $('bWide').style.display = off && !skull ? 'flex' : '';
    renderer.offHand = off && !skull ? off.base : null;
    // (What the body you see in third person holds: src/gfx/renderer.js selfItems.)
    renderer.mainHand = pack.slots.main && hands(pack.slots.main.base) === 3 ? pack.slots.main.base : null;
    // And what it wears: the robes in the pack's slots, by the sets of gear made for them (src/gfx/bodyskin.js).
    wearSkins();
    renderer.board.sword = off ? off.base : null;
    if (off) renderer.sword('surf_arm');     // (Ready before the first landing.)
    renderer.skull = skull ? skull.base : null;
    renderer.skullItem = skull ? settleSkull(skull) : null;
    if (skull) renderer.sword('skull_gems');
    renderer.board.glow = off?.gems?.length ? GEM_COLOR(off.gems[0]) : null;
    showLevel();
    // (Your level may have changed: the points it's earned, on the book's button and in the book.)
    if (game.spellbar) { game.spellbar.skills.fit(); game.spellbar.draw(); if ($('spellbook').classList.contains('open')) game.spellbar.drawMenu(); }
  };
  const showLevel = () => {
    // (The level in its medal, and round it how far to the next: src/ui/hud.css #levelBox.)
    // (Three figures sit smaller in it, so 100 to 200 fit the medal; at the top there's no next, and the ring is full.)
    $('levelNum').innerHTML = `<em>Level </em>${pack.level}`;
    $('levelNum').classList.toggle('three', pack.level >= 100);
    const top = pack.level >= MAX_LEVEL;
    const lo = xpFor(pack.level), hi = xpFor(pack.level + 1), far = top ? 100 : Math.max(0, Math.min(100, (pack.xp - lo) / (hi - lo) * 100));
    $('xpBar').firstElementChild.style.width = `${far}%`;
    $('levelBox').style.setProperty('--xpf', far.toFixed(1));
  };
  // A kill's worth of experience, and whatever that buys. The sim only says something died.
  // (kind: what it leaves, drops.js; what: 1 + what it was. A Tripo monster's worth goes by its life too, so the tough ones
  // out in the countries pay for the time they take: src/core/tripo-monsters.js GROUPS.)
  // (x, z: where it died. Only a death near you is yours: the sim says when anything dies anywhere, and a knight of his
  // put down by Bellmourn's guard while you were in Phobos, nine kilometres off, paid you six hundred.)
  // (A delve's worth to one over its level: a fifth less a level, to a quarter, for its kills and its clear alike. The
  // Playhouse at 18 was 6,000 xp, three levels, and the Gallowswood's last camps done five over. cleared, below.)
  const overDelve = (d) => (d?.level ? Math.max(0.25, 1 - 0.2 * Math.max(0, (pack.level || 1) - d.level)) : 1);
  game.gainXp = (kind, what = 0, x = null, z = null) => {
    const s = game.currentSnap();
    if (s && x !== null && Math.hypot(x - s[H.PX], z - s[H.PZ]) > KILL_REACH) return;
    renderer.skullEyes?.feel('glee', 3);
    const g = what - 1 >= TRIPO_KIND ? GROUPS[GROUP_KEYS[what - 1 - TRIPO_KIND]] : null;
    // (Down a delve made for a new player, a kill's worth is that delve's share of it, xpScale: the Redoubt under the Sill's
    // knights are the castle's, worth a castle knight's, and it's met at five. src/core/delve-redoubt.js.)
    // (The same of a lair made low for a new player: the Sill's, src/core/tripo-monsters.js LAIRS.)
    const d = s && delveOf(s[H.PX], s[H.PZ]), l = x !== null && XP_LAIRS.find((q) => Math.hypot(x - q.x, z - q.z) < q.r + 40);
    game.addXp(Math.max(1, Math.round(Math.max(XP_OF[kind | 0] ?? 10, g ? Math.round(g.hp * 0.35) : 0) * (d?.xpScale ?? (l ? l.xpScale : 1)) * overDelve(d))));
  };
  // So much experience, for whatever earned it (a kill above; a tear sealed, an outpost cleared: src/ui/wilds.js).
  game.addXp = (amount) => {
    if (!stepXp(pack, amount)) { showLevel(); return; }
    arm();
    game.party?.levelled();
    levelledUp();
  };
  // A new level, however it came (a kill above, a quest's pay below in giveXp): it fills you up, as it should, and is
  // marked: a gold ring thrown off you and a column of light up through you, a rising chime, the edge of the view lit gold a
  // moment (src/gfx/post.js), and its word. (On Velscour's ground the gold's a plain pale light: nothing of Tessariel's
  // there. src/core/velscour-ground.js.)
  const levelledUp = () => {
    shared.input[INPUT.HEAL] += 9999; shared.input[INPUT.MANA_UP] += 9999;
    const snap = game.currentSnap();
    if (snap) {
      const x = snap[H.PX], y = snap[H.PY], z = snap[H.PZ], plain = velscourGround(x, z), gold = plain ? 16 + 7 : 16 + 5;
      // (The ring: thrown flat along the ground, outwards. The column: straight up through you, slow. And the motes about
      // you, a healer's green and a spirit's pale blue, or bone-pale with the rest on his ground.)
      renderer.emit(gold, 140, x, y + 0.15, z, 0, 0.05, 0, 3.2, 4, 7.5, 0.014, 0.03, 0.45, 0.8);
      renderer.emit(gold, 90, x, y + 0.2, z, 0, 1, 0, 0.18, 2.5, 6.5, 0.016, 0.034, 0.9, 1.6);
      for (const e of plain ? [7] : [4, 10]) renderer.emit(16 + e, plain ? 80 : 40, x, y + 1, z, 0, 1, 0, 1.6, 1, 5, 0.012, 0.03, 0.5, 1.4);
      audio.accent('level', null, 0, 0, 0, 1);
    }
    renderer.goldFlash = 1;
    audio.play('draw', null, 0, 0, 1, 0.6, false);
    hud.banner(`Level ${pack.level}`, '+1 Skill Point, +1 Party Point');
    hud.tip(`Level ${pack.level} — +1 Skill Point, +1 Party Point. Your spells bite harder and your well runs deeper: spend the point in your spellbook${input.touch ? '' : ' (B)'}.`, 5);
  };
  arm();
  // The living land: what's happening out there, told and paid for (src/ui/wilds.js; the sim's side is src/sim/wilds.js).
  // The folk on the roads, and travellers in a fix on one (src/ui/roadfolk.js): bodies on the town's thread.
  game.roadFolk = new RoadFolk({ town, snap: () => game.currentSnap?.(), paused: () => state.paused || !!game.idle, yaw: () => input.yaw,
    busy: () => !!(game.wilds?.state?.fight || game.wilds?.bossOn) });
  game.wilds = new WildsUI({ touch: input.touch, xp: (n) => game.addXp(n), drop: (x, y, z, kind) => game.drops?.fromKill(x, y, z, kind), log: (t) => game.chatLog?.system(t),
    pos: () => { const s = game.currentSnap?.(); return s ? [s[H.PX], s[H.PZ]] : null; },
    // (A sting of the music's for what's begun and what's won; a word over a posted villager's head: src/ui/folk.js event.)
    stinger: (k) => game.music?.stinger(k),
    folkSay: (id, text) => { const t = game.townUI, i = t?.people.findIndex((q) => q.id === id) ?? -1; if (i >= 0) t.event({ type: 'say', i, text, dur: 6 }); },
    // (The road's own: travellers in a fix, src/ui/roadfolk.js; and a world boss's calls, bar, map mark and fall,
    // src/sim/worldboss.js: the emergency ticker, the boss bar, a red crown on the maps, and any quest waiting on it.)
    rescue: (kind, x, z, left) => game.roadFolk?.rescue(kind, x, z, left),
    call: (t) => game.party?.ticker?.push(t),
    bossBar: (name, slot, title) => game.party?.showWorldBoss(name, slot, title),
    bossMark: (B, x, z, called, name) => worldMap.setBoss(B ? { x, z, name, called } : null),
    bossDown: (key) => game.townUI?.quests.boss(key) });
  hud.wildName = (model) => renderer.tripo?.wildName(model);
  addPart('wilds', { save: () => game.wilds.save(), load: (d) => game.wilds.load(d) });
  const inventory = new Inventory(pack, swordList, BASE, input.touch, {
    change: arm,
    drop: (item) => { const snap = game.currentSnap(); game.drops.fromPlayer(item, snap[H.PX], snap[H.PY], snap[H.PZ], input.yaw); },
    sound: (k) => audio.play({ open: 'packOpen', close: 'packClose', socket: 'gemLand' }[k] || k, null, 0, 0, 0.55, 1, false),
    // (The beacon stone, right-clicked or double-clicked: src/ui/beacon.js. It begins once the pack's shut.)
    useBeacon: () => game.beacon?.use(),
  });
  Object.assign(game, { pack, inventory });
  // The chat log (src/ui/chatlog.js): the other Tessariels' words, and Lisandra's.
  const chatLog = game.chatLog = new ChatLog({ settings, touch: input.touch });
  // What the other Tessariels say, and their names over their heads.
  if (cast.length) {
    game.heroTalk = new HeroTalk({ base: BASE, cast, renderer, sim: simWorker, settings, touch: input.touch, chatLog,
      playerName: () => { try { return openingHUD?.name || 'Tessariel'; } catch { return 'Tessariel'; } }, playerSkull: () => !!pack.slots.skull,
      // A word with a hero (E): the same menu hold as the townsfolk's panel.
      ui: {
        opened: () => { input.menu = true; input.releaseControls(); if (document.pointerLockElement) document.exitPointerLock(); },
        closed: () => { input.menu = false; resume(); },
        click: () => title.chime?.(),
        // (The Free Company: a quartermaster's books, and your own party: src/ui/party.js.)
        broker: (h) => game.party?.talkTo(h),
        isMember: (slot) => !!game.party?.member(slot),
        dismiss: (slot) => game.party?.dismiss(slot),
      } });
    game.heroTalk.fetchScript();
    game.party = new PartyUI({ base: BASE, cast, sim: simWorker, pack, heroTalk: game.heroTalk, level: () => pack.level,
      chatLog, viewProj: () => renderer.frameData,
      // (An Elder God's line, said aloud if it has a recording: src/core/god-voiced.js.)
      godVoice: (key) => { if (key) audio.voice(`gods/${key}`, 1); else audio.hush(); },
      firstHero: () => renderer.firstHero, tip: (t, s) => hud.tip(t, s),
      opened: () => { input.menu = true; input.releaseControls(); if (document.pointerLockElement) document.exitPointerLock(); },
      closed: () => { input.menu = false; resume(); },
      click: () => title.chime?.(),
      // (Each delve pays its own: src/core/dungeon.js DELVES' pay. The Warrens 1,500 xp and 250 gold, the Deeps and the keep more.)
      // (Less of the tale the further over its level you go down: overDelve. The Sporehold's 3,000 at level 14 was three
      // levels at once, and the next country's work was done five over.)
      cleared: (d) => { const pay = d?.pay || { xp: 1500, gold: 250 }; giveXp?.(Math.round(pay.xp * overDelve(d))); pack.gold += pay.gold; hud.tip(`The Free Company pays out ${pay.gold} gold for ${d?.short || 'the Warrens'}, and the tale is worth more.`, 5); autosave(); },
    });
    addPart('party', { save: () => game.party.save(), load: (d) => game.party.load(d) });
    // Their gear: on their bodies and in their hands (src/gfx/herolook.js), dropped for them by the dead and in the bosses'
    // chests (src/items/partygear.js), and their book, K (src/ui/partybook.js).
    game.party.looks = (slot, entry, kp) => renderer.heroLooks?.apply(slot, entry, kp);
    game.party.drop = (item) => { const s = game.currentSnap(); game.drops.fromPlayer(item, s[H.PX], s[H.PY], s[H.PZ], input.yaw); };
    game.drops.party = () => game.party.members.map((m) => game.party.whoOf(m));
    game.chests.bonus = (ch) => ((ch.loot | 0) >= BOSS_CHEST ? partyDrops(game.drops.rng, (ch.loot | 0) >= LAST_CHEST ? 21 : 20, game.drops.party(), 1.6) : []);
    // (In the pack, a piece none of your party nor your old companions can wear is greyed: src/ui/inventory.js.)
    inventory.hgWearable = (item) => { const P = game.party, all = [...P.members.map((m) => P.whoOf(m)), ...P.roster.map((e) => P.whoOfEntry(e))]; return !all.length || all.some((w) => fits(item, w)); };
    game.partyBook = new PartyBook({ party: game.party, pack, inventory, base: BASE, touch: input.touch, tip: (t, s) => hud.tip(t, s),
      canOpen: () => townUI.act?.canMenu?.() ?? true,
      opened: () => { input.menu = true; input.releaseControls(); if (document.pointerLockElement) document.exitPointerLock(); },
      closed: () => { input.menu = false; autosave(); resume(); },
      click: () => title.chime?.(), gold: { have: () => pack.purse(), pay: (n) => pack.pay(n) } });
  }
  // A word with the town (src/ui/folk.js): E to someone, J for the quest log.
  const giveXp = (n) => {
    if (!stepXp(pack, n)) { showLevel(); return; }
    arm();
    game.party?.levelled();
    levelledUp();
  };
  const townUI = new TownUI({
    town, renderer, pack, input, hud, inventory, spellbar: null, party: () => game.party,
    act: {
      sound: (k) => audio.play(k, null, 0, 0, 0.7, 1, false),
      triumph: () => music.stinger('triumph'),
      // What Lisandra says to you, into the chat log (src/ui/folk.js speak).
      log: (who, text) => chatLog.line('her', who, text),
      heal: (n) => { shared.input[INPUT.HEAL] += n; },
      hp: () => { const s = game.currentSnap(); return s ? s[H.HP] / (s[H.MAX_HP] || 1) : 1; },
      // A night's sleep: dawn, mended, and the game kept.
      sleep: () => {
        // (Slept from the evening: the morning is the next day's. The town's clock only counts a day on its own as it turns past midnight.)
        if (renderer.hour > 6.1) { town.day++; town.lastHour = -1; }
        renderer.setHour(6.1); shared.input[INPUT.HEAL] += 9999; shared.input[INPUT.MANA_UP] += 9999; autosave(); },
      give: (item) => {
        if (pack.add(item)) return;
        const snap = game.currentSnap();
        game.drops.fromPlayer(item, snap[H.PX], snap[H.PY], snap[H.PZ], input.yaw);
        townUI.note('Your pack is full: it is on the ground at your feet.', 'hint');
      },
      xp: giveXp,
      day: () => town.day,
      hour: () => renderer.hour,
      opened: () => { input.menu = true; input.releaseControls(); if (document.pointerLockElement) document.exitPointerLock(); },
      closed: () => { input.menu = false; resume(); },
      saved: () => autosave(),
      // Lisandra's unbinding (src/ui/folk.js unbind): every point spent, back. game.respecs is each kind of point there is
      // ({ spent(), reset() }): the spellbook's now, and the Pinnacle points' when they're made (docs/PHOBOS.md, chunk 15).
      spentPoints: () => (game.respecs || []).reduce((n, r) => n + r.spent(), 0),
      respec: () => { for (const r of game.respecs || []) if (r.spent() > 0) r.reset(); },
      canMenu: () => input.enabled && !input.menu && !state.paused && !naming,
      click: () => title.chime?.(),
      // A charm for a quest (src/ui/lands.js), into the pouch.
      charm: (k) => !!game.lands?.addCharm(k, true),
      // The quest log: what auto-play is working on (src/ui/autoplay.js), and the big map framed on where a quest is.
      auto: () => game.autoplay?.current(),
      map: (p) => { if (!worldMap.open) toggleMap(); worldMap.showPlace(p); },
      // (Whether the land's laid round you: Lisandra's door holds its fade till it is. renderer.landReady)
      landReady: () => { const s = game.currentSnap(); return !s || renderer.landReady(s[H.PX], s[H.PZ]); },
      // Lisandra's door of candles (src/ui/folk.js lisDoor): you and your party set down at `to` (out of any delve), or, with
      // nowhere given, home by Bellmourn's seal. Through it to the gate, and the Sill's seal knows you: you can travel back.
      door: (to, morning = false) => {
        const at = to || BEACON_HOME;
        lands.o.cmd(28, at.yaw, at.x, at.z);
        // (morning: the door east, out of the dark or the evening, opens on the next morning: the first sight of his city is a
        // lit one. As a night's sleep turns the day. src/ui/folk.js lisDoor.)
        // The first time through, whatever the hour, it's eight in the morning there (the next morning, if it's past eight
        // here): the owner's ask, so his streets are full when you first walk down into them, not shut up for the night.
        const first = morning && !lands.awake.has('sill');
        if (first) { if (renderer.hour > 8) { town.day++; town.lastHour = -1; } renderer.setHour(PHOBOS_FIRST_HOUR); }
        else if (morning && (renderer.hour < 6.5 || renderer.hour > 16.5)) { if (renderer.hour > 6.1) { town.day++; town.lastHour = -1; } renderer.setHour(7.5); }
        if (first) { lands.awake.add('sill'); lands.showPortals(); }
      },
      // (Abandoning a quest: asked first, in the title's "are you sure" box.)
      confirm: (o) => title.confirm(o),
      // (A quest's count, shown in the tracker under the map: its line there lights, and no notice says it again.)
      tracked: (id) => !!game.tracker?.bump(id),
    },
  });
  game.townUI = townUI;
  // What a quest wants gathered, handed to the sim to put a light over (src/sim/wilds.js draw; INPUT.QMARKS): the nearest
  // few of them, looked at twice a second, which is as often as the quest book looks at where you are.
  setInterval(() => {
    const snap = game.currentSnap?.(), marks = townUI.quests.marks();
    if (snap && marks.length > GATHER_SHOWN) marks.sort((a, b) => Math.hypot(a.x - snap[H.PX], a.z - snap[H.PZ]) - Math.hypot(b.x - snap[H.PX], b.z - snap[H.PZ]));
    const n = Math.min(GATHER_SHOWN, marks.length);
    for (let i = 0; i < n; i++) { shared.input[INPUT.QMARKS + i * 2] = marks[i].x; shared.input[INPUT.QMARKS + i * 2 + 1] = marks[i].z; }
    shared.input[INPUT.QMARK_N] = n;
  }, 500);
  // The quests you track, under the map (src/ui/tracker.js): one clicked opens the quest log on it.
  const tracker = new Tracker({ el: $('qTrack'), quests: townUI.quests, pack, day: () => town.day,
    open: (id) => { if (townUI.book || !townUI.act.canMenu()) return false; townUI.openBook('active', id); return true; } });
  tracker.setOn(settings.tracker !== 'off');
  game.tracker = tracker;
  game.music = music;
  // The gold trail on the ground to the quest you follow (or, in the opening, down the road after Lisandra).
  game.questTrail = new QuestTrail({ renderer, townUI, town });
  addPart('folk', { save: () => townUI.save(), load: (d) => townUI.load(d) });
  // Out past the town: the seals, the charms, the countries' sounds, and Velscour's Skull (src/ui/lands.js).
  const lands = new Lands({
    shared, input, hud, audio, pack, worldMap,
    found: () => music.stinger('found'),
    cmd: (code, a = 0, b = 0, c = 0) => { shared.input[INPUT.ASPECT] = code; shared.input[INPUT.CMD_A] = a; shared.input[INPUT.CMD_B] = b; shared.input[INPUT.CMD_C] = c; shared.input[INPUT.CMD] += 1; },
    snap: () => game.currentSnap(),
    hour: () => renderer.hour,
    // The hearths, braziers and torches (the lights that flicker like a fire does), for their crackle.
    flames: renderer.lights.filter((L) => L.flicker >= 0.79),
    opened: () => { input.menu = true; input.releaseControls(); if (document.pointerLockElement) document.exitPointerLock(); },
    closed: () => { input.menu = false; resume(); },
    canMenu: () => input.enabled && !input.menu && !naming,
    arm: () => arm(),
    level: (d) => {
      pack.level = Math.max(1, Math.min(MAX_LEVEL, pack.level + d));
      pack.xp = xpFor(pack.level);
      arm();
      return `Level ${pack.level}.`;
    },
    gear: (kind) => {
      const rng = makeRng((Math.random() * 4294967296) >>> 0);
      const tiers = kind === 'god' ? [3, 4, 5] : [0, 1, 2];
      const items = [];
      for (const r of tiers) {
        items.push(rollSkull(rng, { rarity: r }), rollWeapon(rng, { rarity: Math.min(r, 4) }), rollShield(rng, { rarity: Math.min(r, 4) }));
        if (Object.keys(ROBES).length) items.push(rollRobe(rng, { rarity: Math.min(r, 4) }));
        // (The gods' kit: the three finest cuts, the last two of them only ever made otherwise. rollGem keeps it to a cut there is.)
        items.push(rollGem(rng, { grade: r - tiers[0] + (kind === 'god' ? 2 : 0) }));
      }
      const snap = game.currentSnap();
      let dropped = 0;
      for (const it of items) if (!pack.add(it)) { game.drops.fromPlayer(it, snap[H.PX], snap[H.PY], snap[H.PZ], input.yaw); dropped++; }
      pack.gold += kind === 'god' ? 25000 : 2500;
      inventory.render();
      return `${items.length} things of ${tiers.map((r) => RARITIES[r].name).join(', ')}, and ${kind === 'god' ? '25,000' : '2,500'} gold${dropped ? `; ${dropped} on the ground at your feet, the pack being full` : ''}.`;
    },
    // The skull's Ready for Phobos (src/ui/phobos-ready.js): the level, the quests, a full set of kit on you (what you had on,
    // into the pack or at your feet), and the road outside the Drawbridge Gate.
    ready: (r) => {
      pack.level = Math.max(1, Math.min(MAX_LEVEL, r.level)); pack.xp = xpFor(pack.level);
      const begun = readyQuests(townUI.quests, r);
      const rng = makeRng((Math.random() * 4294967296) >>> 0), [lo, hi] = r.rarity;
      const wear = { main: rollWeapon(rng, { rarity: Math.min(hi, 4), sockets: 3 }), off: rollShield(rng, { rarity: Math.min(lo, 4) }), skull: rollSkull(rng, { rarity: hi, sockets: 3 }) };
      if (Object.keys(ROBES).length) for (const slot of ['head', 'chest', 'shoulders', 'legs', 'feet']) wear[slot] = rollRobe(rng, { rarity: Math.min(lo, 4), slot });
      const snap = game.currentSnap();
      const keep = (it) => { if (it && !pack.add(it)) game.drops.fromPlayer(it, snap[H.PX], snap[H.PY], snap[H.PZ], input.yaw); };
      for (const [slot, it] of Object.entries(wear)) { if (!it) continue; keep(pack.slots[slot]); pack.slots[slot] = it; }
      for (let k = 0; k < 4; k++) keep(rollGem(rng, { grade: Math.min(4, hi - 1) }));
      pack.gold += r.level * 250;
      arm(); game.party?.levelled(); inventory.render();
      lands.o.cmd(19, 0, OUTSIDE[0], OUTSIDE[1]);
      return `${r.name}: level ${pack.level}, ${RARITIES[hi].name.toLowerCase()} kit on you${begun.length ? `, and ${begun.length} quest${begun.length > 1 ? 's' : ''} in your log` : ''}. Phobos is through the gate ahead.`;
    },
    // PHOBOS SUMMONS ME (src/ui/phobos-ready.js summon): everything at once, you and your party, outside the Drawbridge Gate.
    summon: () => {
      const snap = game.currentSnap();
      const keep = (it) => game.drops.fromPlayer(it, snap[H.PX], snap[H.PY], snap[H.PZ], input.yaw);
      const r = summon({ pack, party: game.party, book: townUI.quests, rng: makeRng((Math.random() * 4294967296) >>> 0), keep });
      pack.xp = xpFor(pack.level);
      arm(); game.party?.levelled(); inventory.render();
      lands.o.cmd(19, 0, OUTSIDE[0], OUTSIDE[1]);
      return `Phobos summons you. Level ${pack.level}, in legendary gear and a mythical skull, every socket full, every cell of your pack let out${r.hired ? `; ${r.hired} of the Free Company hired` : ''}${r.dressed ? `; ${r.dressed} of your party dressed as well` : ''}${r.begun.length ? `; ${r.begun.length} quests into the city in your log` : ''}. The gate's ahead. Velscour waits.`;
    },
  });
  lands.load(null);
  game.lands = lands;
  // The Test Dungeon's three counters (src/ui/testhall.js): off till the main menu's Test Dungeon.
  game.hallUI = new HallUI({
    base: BASE, sim: simWorker, pack, renderer, audio,
    party: () => game.party, heroTalk: () => game.heroTalk, inventory: () => inventory, skills: () => game.spellbar?.skills,
    give: (item) => {
      if (pack.add(item)) { inventory.render(); return; }
      const snap = game.currentSnap();
      game.drops.fromPlayer(item, snap[H.PX], snap[H.PY], snap[H.PZ], input.yaw);
      hud.tip('Your pack is full: it is on the ground at your feet.', 2.5);
    },
    fill: () => { shared.input[INPUT.HEAL] += 9999; shared.input[INPUT.MANA_UP] += 9999; },
    level: (d) => { pack.level = Math.max(1, Math.min(MAX_LEVEL, pack.level + d)); pack.xp = xpFor(pack.level); arm(); game.party?.levelled(); },
    tip: (t, secs) => hud.tip(t, secs),
    opened: () => { input.menu = true; input.releaseControls(); if (document.pointerLockElement) document.exitPointerLock(); },
    closed: () => { input.menu = false; resume(); },
    click: () => title.chime?.(),
  });
  if (game.party) game.party.freeHire = () => !!game.hallUI?.on;
  addPart('lands', { save: () => lands.save(), load: (d) => lands.load(d) });
  // The beacon stone: H, fifteen seconds standing still, and you and your party are home at Bellmourn's seal (src/ui/beacon.js).
  game.beacon = new Beacon({ pack, shared, input, hud, renderer, audio, cmd: (...a) => lands.o.cmd(...a), party: () => game.party,
    firstHero: () => renderer.firstHero, gameState: () => game.gameState(), snap: () => game.currentSnap(), testing: () => testMode, saved: () => autosave() });
  window.bm = game.api(shared, simWorker, buffer, pool);
  // (For tests: bm.critters is the field, its list each of them; bm.pickCritter(x, y) clicks the screen there.)
  window.bm.critters = game.critters;
  // (The talk panel and its quest book, and the seals: for playing a quest line through from the console.)
  window.bm.townUI = townUI; window.bm.lands = lands;
  window.bm.pickCritter = (x, y, how = 'cursor') => game.pickCritter(x, y, how);
  // How long the start took, part by part (tools/load_time.mjs).
  window.bm.loadLaps = [['the simulation ready', Math.round(simMs)], ...renderer.loadLaps];
  gpuNote = () => `Before it went, the GPU took ${Math.round(renderer.stats.busyMs || 0)} ms a frame (${Math.round(renderer.worstMs)} ms at worst), with ${renderer.inFlight} frames waiting; the picture was ${renderer.W}x${renderer.H}.`;
  renderDiagnostics.attach(() => ({
    'Simulation tick': buffer ? Atomics.load(shared.ctrl, CTRL.TICK) : latestSnap?.[H.TICK],
    'GPU queue': `${renderer.inFlight} pending; last submit ${Math.round(performance.now() - renderer.lastSent)} ms ago; last done ${Math.round(performance.now() - renderer.lastDone)} ms ago`,
    'GPU frame': `${Math.round(renderer.stats.busyMs || 0)} ms on average, ${Math.round(renderer.worstMs)} ms at worst lately`,
    'Graphics': `${gpu.tierName} ${renderer.W}x${renderer.H}; MSAA ${renderer.msaa}; scale ${renderer.scale}`,
    'State': `idle=${!!game.idle}; paused=${!!shared.input[INPUT.PAUSE]}; shared=${!!buffer}`,
    'Render stage': renderer.stage || 'not started',
  }));
  game.pendingEvents = pendingEvents;
  game.getNonSharedSnap = () => latestSnap;

  let naming = false;
  const openingHUD = OPENING_ENABLED ? new OpeningHUD(() => {
    naming = false;
    input.menu = false;
    simWorker.postMessage({ type: 'openingName' });
    if (!input.touch && !AUTO) input.lock();
  }, { audio, renderer, log: chatLog, touch: input.touch, onSkip: () => { noteEvent('held to skip'); simWorker.postMessage({ type: 'openingSkip' }); } }) : null;
  const enter = async (fresh = true) => {
    noteRun({ stage: 'playing' });
    title.hide();
    game.idle = false;
    state.paused = false;
    document.body.classList.remove('paused');
    $('pause').style.display = 'none';
    shared.input[INPUT.PAUSE] = 0;
    audio.setAmbience(settings.ambience);
    $('gate').classList.add('gone');
    $('hud').style.display = 'block';
    if (input.touch) { $('touch').style.display = 'block'; shared.input[INPUT.TOUCH] = 1; }
    input.enabled = true;
    document.body.classList.add('playing');
    audio.start();
    music.unlock(); music.play();
    if (!openingHUD || (!fresh && openingHUD.name)) input.lock();
    if (input.touch && document.documentElement.requestFullscreen) {
      try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); await screen.orientation?.lock?.('landscape'); } catch { /* optional on this device */ }
    }
    try { game.wake = await navigator.wakeLock?.request('screen'); } catch { /* optional */ }
  };

  // ---- saving, loading and the menus ---------------------------------------------------------------------------------

  // What a save holds, part by part (saves.js): where you stand and which way you face, the time played, and the pack and
  // what's on the body. Quests will be a part of their own. What's lying on the ground isn't kept: a load starts the world fresh.
  let played = 0, playT = 0, runT = 0, noteT = 0;   // (runT: played this run of the page; noteT: since the run's note was last written)
  addPart('player', {
    save: () => {
      const s = game.currentSnap();
      return { x: s[H.PX], y: s[H.PY], z: s[H.PZ], yaw: input.yaw, pitch: input.pitch, ...openingHUD?.save(s) };
    },
    load: (d) => { openingHUD?.reset(d?.openingRevision === OPENING_REVISION ? d.name : ''); return simCall('place', d); },   // (a fresh world, and you where the save says; null: where a new game starts)
    summary: () => 'Bellmourn',
  });
  addPart('stats', {
    save: () => ({ played: Math.round(played) }),
    load: (d) => { played = d?.played || 0; },
    summary: (d) => `${Math.floor(d.played / 60)}:${String(d.played % 60).padStart(2, '0')} played`,
  });
  addPart('pack', {
    save: () => pack.save(),
    load: (d) => { game.beacon?.stop(''); pack.load(d); arm(); game.drops.clear(); },
  });
  // (A save from before the party had bags of their own: the party gear in your pack goes to theirs, where it fits anyone.)
  addPart('partyBags', {
    save: () => 1,
    load: (d) => {
      if (d || !game.party) return;
      for (const e of pack.entries.filter((x) => x.item.type === 'hgear')) if (game.party.stow(e.item)) pack.remove(e);
      arm();
    },
  });
  addPart('chests', { save: () => game.chests.save(), load: (d) => game.chests.load(d) });
  addPart('doors', { save: () => game.doors.save(), load: (d) => game.doors.load(d) });
  addPart('phdoors', { save: () => game.phDoors.save(), load: (d) => game.phDoors.load(d) });
  addPart('clock', { save: () => ({ hour: renderer.hour }), load: (d) => renderer.setHour(d?.hour ?? 6) });
  // Not while you lie fallen.
  // (Nor in the Test Dungeon: nothing of it is kept, and Continue stays the game you were playing.)
  let testMode = false;
  const canSave = () => input.enabled && !!game.currentSnap() && game.gameState() !== 2 && !testMode;
  const snapshot = () => (canSave() ? capture().catch((e) => { console.warn('save', e); return null; }) : Promise.resolve(null));
  // The game keeps itself as it's played: that's Continue.
  const autosave = async () => { const data = await snapshot(); if (data) saves.writeAuto(data); };
  keepForReset = autosave;
  // A save's card in the Save and Load windows (src/saves.js setCard): who, their level, where, the quest followed, the time played,
  // and a small picture of the game as it was. The picture is taken as the game is paused, and every minute and a half of play.
  let thumb = null, thumbT = 0;
  // (One at a time: a second asked for while one waits on its frame gets the same. And a frame that never comes, the page
  // hidden, gives the hook back rather than leaving it on.)
  let grabbing = null;
  const grabThumb = () => grabbing || (grabbing = new Promise((res) => {
    if (!input.enabled || title.up) { res(null); return; }
    const prev = game.onFrame;
    const hook = () => {
      game.onFrame = prev;
      prev?.();
      clearTimeout(to);
      try {
        const src = renderer.canvas, w = 192, h = 108, c = document.createElement('canvas');
        c.width = w; c.height = h;
        const k = Math.max(w / src.width, h / src.height), cw = w / k, ch = h / k;
        c.getContext('2d').drawImage(src, (src.width - cw) / 2, (src.height - ch) / 2, cw, ch, 0, 0, w, h);
        thumb = c.toDataURL('image/jpeg', 0.62);
      } catch (e) { console.warn('save picture', e); }
      res(thumb);
    };
    const to = setTimeout(() => { if (game.onFrame === hook) game.onFrame = prev; res(null); }, 1500);
    game.onFrame = hook;
  }).finally(() => { grabbing = null; }));
  setCard(() => {
    const s = game.currentSnap();
    return { name: townUI.name || '', level: pack.level || 1, where: s ? whereWords(s[H.PX], s[H.PY], s[H.PZ]) : '', quest: followedFor(townUI.quests)?.title || '', played: Math.round(played), thumb };
  });
  game.onTaken = autosave;
  if (openingHUD) game.drawOpening = (snap, cam) => openingHUD.feel(snap, cam);
  game.onTick = (dt) => {
    if (openingHUD) {
      const snap = game.currentSnap();
      if (snap) {
        const active = input.enabled && !state.paused;
        openingHUD.draw(snap, active, dt);
        // While the story has the camera: its view, no hands, no HUD. (Paused, it holds the last view.)
        if (active && !game.entryCam) game.overrideCam = openingHUD.direct(snap, dt, input);
        // (A camera set for a review picture, bm.setCam, holds through the story's.)
        if (game.reviewCam) game.overrideCam = game.reviewCam;
        renderer.hideVM = openingHUD.cinematic(snap) && !openingHUD.handsUp(snap);
        if (active && snap[H.OPENING] === OPENING.NAME && !naming && !openingHUD.name) {
          naming = true;
          input.menu = true;
          input.releaseControls();
          if (document.pointerLockElement) document.exitPointerLock();
        } else if (snap[H.OPENING] !== OPENING.NAME && naming) {
          naming = false;
          input.menu = false;
        }
      }
    }
    const named = openingHUD?.name;
    if (named && named !== townUI.name) { townUI.name = named; town.setName(named); }
    if (input.enabled && !state.paused) {
      const night = town.day * 2 + (renderer.hour < 12 ? 0 : 1);
      if (townUI.quests.wantsWarden(renderer.hour) && townUI.wardenAsked !== night) { townUI.wardenAsked = night; simWorker.postMessage({ type: 'warden' }); }
    }
    tracker.update(dt);
    if (!input.enabled || state.paused) return;
    // (Never backwards: a frame whose clock stepped back left the pause card saying "Played -1 h -1 min".)
    if (dt > 0) { played += dt; playT += dt; runT += dt; noteT += dt; }
    // Lisandra's door east, due at twelve minutes played whatever Bram's errand has come to: the first visit to Phobos is to
    // come in the game's first quarter hour (src/folk/first-visit.js DOOR_DUE). Once her own work's taken, so she's met.
    const Q = townUI.quests;
    if (played > DOOR_DUE && Q.q.lisandra_work && !Q.q.the_door_east && !Q.done('bed_and_bell') && !Q.flags.has('door_due')) {
      Q.flags.add('door_due');
      if (Q.follow !== 'off') Q.follow = 'door';
      townUI.note('Lisandra has a door to show you. She waits where the Long Road comes into town.', 'quest');
      Q.on.change();
    }
    if ((thumbT += dt) > 90) { thumbT = 0; grabThumb(); }
    if (playT > AUTOSAVE_EVERY) { playT = 0; autosave(); }
    // The run's note (src/core/lastrun.js): how long it's been played and where you stand, for the start after a death.
    if (noteT > 8) {
      noteT = 0;
      const s = game.currentSnap();
      noteRun({ stage: 'playing', memory: gpu.memory?.snapshot(), mins: runT / 60, where: s ? `at (${Math.round(s[H.PX])}, ${Math.round(s[H.PZ])})` : '', gpu: gpuNote?.() || '' });
    }
  };
  const loadInto = async (data) => {
    leaveTest();
    try { await restore(data); } catch (e) {
      await title.confirm({ title: 'Could not load', text: e.message, yes: 'Back', no: false });
      return false;
    }
    hud.reset(); renderer.clearBlood(); playT = 0;
    return true;
  };
  const startFrom = async (data) => { if (await loadInto(data)) enter(false); };
  // Back after the GPU was lost (above): Continue, offered once, with a word on why. (A tap, which also lets the sound back
  // on in a browser that wants one first.)
  // On a PC, what the graphics are doing about it: a step lighter on Auto (initGPU light), or, set by hand, a word on the setting.
  const lighterWords = () => (gpu.mobile ? '' : gpu.lightened
    ? ` This time the graphics are on ${gpu.tierName === 'mobile' ? 'Low' : gpu.tier.name}, which needs less memory. Settings, Graphics sets them back.`
    : settings.gfx !== 'auto' && settings.gfx !== 'mobile' ? ' Graphics are set by hand in Settings: Auto, or a lower setting, needs less memory.' : '');
  // Back after the browser closed the game (src/core/lastrun.js): said, with Continue if there's a game kept.
  const diedOffer = async () => {
    if (!RUN.died || AUTO) return;
    console.warn('the last run was ended by the browser', RUN.died);
    await new Promise((r) => setTimeout(r, 700));
    const kept = !!saves.newest();
    const { memory, streaming, oom } = RUN.died;
    const text = `The game stopped unexpectedly ${deathWords(RUN.died)}.`
      + (oom ? ' The GPU reported running out of memory.' : '')
      + (memory ? ` Estimated graphics memory was ${memory.gpuMiB} MiB${streaming ? ' while loading ' + streaming.replaceAll('_', ' ') : ''}.` : '')
      + (RUN.died.trail?.length ? ` ${trailSentence(RUN.died)}` : '')
      + (gpu.mobile && RUN.light ? ' Smaller textures are enabled.' : '')
      + lighterWords()
      + (kept ? ' Continue loads your latest save.' : '');
    if (await title.confirm({ title: 'The game was closed', text, yes: kept ? 'Continue' : 'Back', no: kept ? 'Main Menu' : false }) && kept) {
      const d = saves.newest();
      if (d) startFrom(d);
    }
  };
  const gpuLostOffer = async () => {
    let ask = false, note = '';
    try { ask = sessionStorage.getItem(GPU_LOST_OFFER) === '1'; note = sessionStorage.getItem(GPU_LOST_NOTE) || ''; sessionStorage.removeItem(GPU_LOST_OFFER); } catch { /* no storage */ }
    if (!ask || AUTO || !saves.newest()) return;
    await new Promise((r) => setTimeout(r, 700));
    const text = `Continue loads your latest save.${lighterWords()}${note ? ` (${note})` : ''}`;
    if (await title.confirm({ title: 'The graphics reset', text, yes: 'Continue', no: 'Main Menu' })) {
      const d = saves.newest();
      if (d) startFrom(d);
    }
  };
  const slotOptions = () => ({ canSave: canSave(), inGame: input.enabled, snapshot, restore: (d) => (input.enabled ? loadInGame(d) : startFrom(d)) });
  const loadInGame = async (d) => { if (await loadInto(d)) resume(); };
  // (With the mouse free, Tab's or auto-play's, there's no lock to take again: straight back.)
  const resume = () => { if (input.touch || AUTO || input.loose) input.onPauseChange(false); else input.lock(); };
  const toTitle = async () => {
    game.autoplay?.toggle(false);
    await autosave();
    leaveTest();
    input.enabled = false;
    state.paused = false;
    shared.input[INPUT.PAUSE] = 1;
    input.cursor = false;     // (the next game starts with the mouse looking)
    if (document.pointerLockElement) document.exitPointerLock();
    $('pause').style.display = 'none'; $('hud').style.display = 'none'; $('touch').style.display = 'none';
    document.body.classList.remove('playing', 'paused');
    game.idle = true;
    audio.setAmbience(0);
    audio.surf(0, false);
    music.stop();
    noteRun({ stage: 'title' });
    title.toMenu();
  };
  title.onMenu = async (a) => {
    if (a === 'new') {
      if (saves.auto() && !(await title.confirm({ title: 'New Game', text: 'Start the fight over from the beginning? The game you were playing is let go from Continue. Anything saved in a slot is kept.', yes: 'New Game', danger: true }))) return;
      saves.clearAuto();
      openingHUD?.reset();
      shared.input[INPUT.RESTART] += 1;   // (taken up on the first step after the world is let go)
      played = 0; playT = 0;
      game.beacon?.stop('');
      pack.load(null);
      arm();
      game.drops.clear();
      game.chests.load(null);
      game.spellbar.load(null);
      game.doors.load(null);
      game.phDoors.load(null);
      worldMap.load(null);
      townUI.load(null);
      town.load(null);
      game.party?.load(null);
      // (The seals woken and the hour of the day are the old game's too.)
      game.lands?.load(null);
      renderer.setHour(15);
      enter(true);
    } else if (a === 'continue') {
      const d = saves.newest();
      if (d) startFrom(d);
    } else if (a === 'load') title.slots('load', slotOptions());
    else if (a === 'test') enterTest();
  };
  // The Test Dungeon (src/core/testhall.js): a white hall for trying the monsters, with all the gear and a party for nothing.
  // A fresh pack and a fresh world, the story long over; nothing kept, so the game you were playing is still in Continue.
  async function enterTest() {
    testMode = true;
    game.hallUI.setOn(true); hud.testHall = true; game.questTrail.off = true;
    played = 0; playT = 0;
    game.beacon?.stop('');
    pack.load(null); arm(); game.drops.clear();
    game.chests.load(null); game.spellbar.load(null); game.doors.load(null); game.phDoors.load(null);
    townUI.load(null); town.load(null);
    game.party?.load(null);
    renderer.setHour(12);
    simWorker.postMessage({ type: 'hall', cmd: 'enter' });
    const [x, z] = hallAt(SPAWN.x, SPAWN.z), name = openingHUD?.name || 'Tessariel';
    openingHUD?.reset(name);
    try { await simCall('place', { x, y: HALL.y, z, yaw: SPAWN.yaw, pitch: 0, openingRevision: OPENING_REVISION, opening: OPENING.ARRIVED, guide: [0, 0, 0, 0], name }); } catch (e) { console.error('test dungeon', e); }
    hud.reset(); renderer.clearBlood();
    await enter(false);
    if (!input.touch && !AUTO) input.lock();
    hud.tip('The Test Dungeon. Captain Vale keeps the stores, Aldous Fenn the Free Company, and Ysolde Marr by the door summons whatever you would fight. E to talk.', 9);
  }
  // Out of it, back to the title: whatever was hired goes back on the books, and the hall's own are sent home.
  function leaveTest() {
    if (!testMode) return;
    testMode = false;
    game.party?.load(null);
    simWorker.postMessage({ type: 'hall', cmd: 'leave' });
    game.hallUI.setOn(false); hud.testHall = false; game.questTrail.off = false;
  }
  // (For tests and review pictures: bm.testDungeon() goes in as the title's Test Dungeon does.)
  if (window.bm) window.bm.testDungeon = enterTest;
  for (const b of $('pause').querySelectorAll('[data-p]')) {
    b.onclick = () => {
      title.chime();
      const a = b.dataset.p;
      if (a === 'resume') resume();
      else if (a === 'save' || a === 'load') title.slots(a, slotOptions());
      else if (a === 'settings' || a === 'howto') title.panel(a, b);
      else if (a === 'arrange') game.arrange.open();
      else if (a === 'menu') toTitle();
    };
  }
  // The card beside the pause menu (src/ui/pausecard.js): who you are, where, and the quest you follow, with the way to the log.
  const pauseCardEl = $('pause').querySelector('.pz-card');
  const drawPauseCard = () => {
    const s = game.currentSnap();
    pauseCardEl.innerHTML = pauseCard({ name: townUI.name, level: pack.level, xp: pack.xp, where: s ? whereWords(s[H.PX], s[H.PY], s[H.PZ]) : '', played, gold: pack.gold, copper: pack.copper,
      day: town.day, hour: renderer.hour, quest: followedFor(townUI.quests), Q: townUI.quests, mats: pack.mats, today: town.day });
  };
  pauseCardEl.addEventListener('click', (e) => {
    if (!e.target.closest('[data-p="quests"]')) return;
    title.chime();
    input.onPauseChange(false);
    if (townUI.act.canMenu()) townUI.openBook('active');
  });
  const applySetting = (k, v) => {
    if (k === 'look') input.sens = v;
    else if (k === 'ambience' && input.enabled) audio.setAmbience(v);
    else if (k === 'perf') hud.setDebug(v === 'on');
    else if (k === 'res') {
      game.fixedScale = v !== 'auto';
      if (game.fixedScale) renderer.scale = Number(v);
    } else if (k === 'ticker') {
      document.documentElement.style.setProperty('--tk-k', String(v));
      game.party?.ticker?.refit();
    } else if (k === 'background' || k === 'bgSound') {
      awayChanged();
    } else if (k === 'keep') {
      useStore(v === 'yes');
    } else if (k === 'tracker') {
      tracker.setOn(v !== 'off');
    }
    // (Graphics and Other Tessariels wait on a restart: the settings window says so, with Restart now, title.onRestart.)
  };
  title.onSetting = applySetting;
  // Restarting for a setting: where you are is kept for Continue first.
  title.onRestart = async () => { await autosave(); title.reload(); };
  applySetting('look', settings.look);
  applySetting('res', settings.res);
  applySetting('ticker', settings.ticker);
  if (settings.perf === 'on') hud.setDebug(true);
  input.onPauseChange = (paused) => {
    if (!input.enabled || inventory.open || naming || townUI.open || townUI.book || game.heroTalk?.open || game.party?.open || game.hallUI?.open) return;
    if (paused && !state.paused) { input.releaseControls(); autosave(); game.spellSound?.clearZones(); }
    state.paused = paused;
    document.body.classList.toggle('paused', paused);
    $('pause').style.display = paused ? 'flex' : 'none';
    // (The save made as it paused has the picture from before: given this one, once it's taken.)
    if (paused) { drawPauseCard(); grabThumb().then((t) => { const a = t && saves.auto(); if (a?.card && a.card.thumb !== t && state.paused) { a.card.thumb = t; saves.writeAuto(a); } }); }
    // (Back in play, no button keeps the focus that Tab walked it to on the pause screen: Enter would press it.)
    if (!paused && document.activeElement?.closest?.('button, #pause')) document.activeElement.blur();
    shared.input[INPUT.PAUSE] = paused ? 1 : 0;
  };
  input.onLockRefused = () => input.onPauseChange(true);
  const openPack = () => {
    state.paused = true;
    shared.input[INPUT.PAUSE] = 1;
    input.menu = true;
    input.releaseControls();
    inventory.show();
    if (document.pointerLockElement) document.exitPointerLock();
  };
  // viaEsc: a browser won't lock the pointer again off the Esc key, so that stops at the pause screen, which will on a click.
  const openBook = () => {
    state.paused = true;
    shared.input[INPUT.PAUSE] = 1;
    input.menu = true;
    input.releaseControls();
    if (!bookOpen) audio.play('bookOpen', null, 0, 0, 0.7, 1, false);
    bookOpen = true;
    $('spellbook').classList.add('open');
    if (document.pointerLockElement) document.exitPointerLock();
  };
  const closeBook = (viaEsc) => {
    if (bookOpen) audio.play('bookClose', null, 0, 0, 0.7, 1, false);
    bookOpen = false;
    $('spellbook').classList.remove('open');
    input.menu = false;
    if (viaEsc === true && !input.touch && !AUTO && !input.loose) input.onPauseChange(true); else resume();
  };
  let bookOpen = false;
  game.spellbar = new SpellBar(shared, input, { openBook, closeBook, tip: (t) => hud.tip(t, 2.5), level: () => pack.level,
    gold: { have: () => pack.gold, pay: (n) => { pack.gold -= n; } }, sound: (k) => audio.play(k, null, 0, 0, 0.6, 1, false) });
  // What's learned in the six trees goes to the sim, which casts the spells with it (Casting.setSkills).
  game.spellbar.onSkills = (ranks) => simWorker.postMessage({ type: 'skills', ranks });
  // (What Lisandra can unbind: see townUI's act.respec. Free spells, the ones you start with and read from scrolls, aren't spent.)
  game.respecs = [{ spent: () => game.spellbar.skills.spent, reset: () => game.spellbar.skills.unlearn() }];
  game.spellbar.refresh();
  addPart('spells', {
    save: () => game.spellbar.save(),
    load: (d) => game.spellbar.load(d),
  });
  game.closeBook = closeBook;
  townUI.spellbar = game.spellbar;
  // First person or third: V, the eye by the spell bar, VIEW on a phone.
  // A life bar over every enemy's head (the interface's own is a boss's only: Hud.update).
  game.foeBars = new FoeBars({ renderer, heroCount: () => renderer.heroCast?.length || 0 });
  game.dmgNums = new DmgNums({ renderer });
  hud.dungeonBoss = () => !!game.party?.boss;
  game.viewSwitch = new ViewSwitch({ input, shared, settings, save: saveSettings, tip: (t, s) => hud.tip(t, s), busy: () => state.paused || naming });
  // Auto-play, the Auto button under the skull or P: the game plays itself (src/ui/autoplay.js, src/ui/autobrain.js).
  game.autoplay = new AutoPlay({
    base: BASE, opening: OPENING_ENABLED, game, shared, input, hud, audio, pack, inventory, townUI, lands, renderer, town,
    spellbar: () => game.spellbar, paused: () => state.paused, pause: (on) => input.onPauseChange(on), foeNames: FOE_NAMES, settings, saveSettings,
  });
  // (For tests: bm.autoplay.begin('quests') starts it, as its menu does: tools/firstvisit/play.mjs.)
  if (window.bm) window.bm.autoplay = game.autoplay;
  // First sight of Phobos, from the Sill: auto-play stops and the camera goes to look (src/ui/firstsight.js).
  game.firstSight = new FirstSight({ game, input, settings, renderer, tip: (t, s) => hud.tip(t, s), autoOn: () => !!game.autoplay?.on, paused: () => state.paused });
  if (window.bm) window.bm.firstSight = (t = 0) => { const s = game.currentSnap(); if (s) { game.firstSight.begin(s); game.firstSight.t = t; } };   // (from t seconds in)
  // Playing as one of your party: the ▶ by their life bar (src/ui/heroplay.js, src/sim/heroplay.js).
  if (game.party) {
    game.heroPlay = new HeroPlayUI({ sim: simWorker, input, party: game.party, hud, chatLog: game.chatLog, viewSwitch: game.viewSwitch, autoplay: game.autoplay, renderer,
      playerName: () => { try { return openingHUD?.name || 'Tessariel'; } catch { return 'Tessariel'; } },
      foeName: (i, snap) => { const co = CHARS_START + i * C_SIZE; return renderer.tripo?.wildName?.(snap[co + C.MODEL]) || FOE_NAMES[snap[co + C.KIND]] || 'Foe'; } });
    game.party.buildFrames();
  }
  // Move Buttons, on the pause screen: every button, bar and the map where the player wants them, kept for every game after
  // (src/ui/arrange.js). The game stays paused under it; the pause screen comes back when it's done.
  game.arrange = new Arrange({
    touch: input.touch, input,
    onOpen: () => { $('pause').style.display = 'none'; },
    onClose: () => { if (state.paused) $('pause').style.display = 'flex'; },
  });
  // The quest log (J): beside the spellbook's B on the spell bar, and on a phone QUESTS beside PACK (the only way to it there).
  const questBtn = document.createElement('div');
  questBtn.id = 'questOpen';
  questBtn.title = 'Quest log (J)';
  questBtn.dataset.ic = 'journal';     // (the painted journal goes over it: src/ui/skin.js)
  questBtn.innerHTML = `${icon('journal')}<kbd>J</kbd>`;
  const questLog = (e) => { e.preventDefault(); e.stopPropagation(); if (townUI.book) townUI.closeBook(); else if (townUI.act.canMenu()) townUI.openBook(); };
  questBtn.addEventListener('mousedown', questLog);
  questBtn.addEventListener('touchstart', questLog, { passive: false });
  $('spellOpen').after(questBtn);
  game.partyBook?.addButton(questBtn);
  const closePack = (viaEsc) => {
    inventory.hide();
    input.menu = false;
    autosave();
    if (viaEsc && !input.touch && !AUTO && !input.loose) input.onPauseChange(true); else resume();
  };
  $('invClose').onclick = () => closePack(false);
  $('invX').onclick = () => closePack(false);
  // (The party's book from the pack, where their gear is: on a phone the only way to it. src/ui/partybook.js.)
  if (game.partyBook) {
    const b = document.createElement('button');
    b.id = 'invParty'; b.title = "Your party's gear and skills (K)"; b.textContent = 'PARTY';
    $('invSort').before(b);
    b.onclick = () => { closePack(false); game.partyBook.show(); };
  }
  $('bPause').addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); input.onPauseChange(true); }, { passive: false });
  // Out of sight (another tab, the window put down, a phone on another app), the world keeps going, auto-play with it, unless
  // Settings says to pause (or to keep going only in auto-play). The frames are a worker's beat meanwhile: src/core/beat.js.
  const awayHeld = () => document.hidden && (settings.background === 'pause' || (settings.background === 'auto' && !game.autoplay?.on));
  game.awayHeld = awayHeld;
  function awayChanged() {
    const hidden = document.hidden;
    shared.input[INPUT.PAUSE] = awayHeld() || state.paused || game.upright ? 1 : 0;
    const mute = hidden && (settings.bgSound === 'off' || awayHeld());
    if (mute && audio.ctx) audio.ctx.suspend(); else if (audio.ctx && (input.enabled || title.up)) audio.ctx.resume();
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      input.releaseControls();
      // (Put away, a phone's page may never be heard from again: the browser lets go of pages it can't see when it wants
      // their memory, with nothing said. So the game is kept now, not at the next twenty seconds' turn.)
      if (input.enabled && !AUTO) autosave().catch(() => {});
      // Release the drawable and intermediate textures while Safari is in
      // the background. The first visible frame will allocate them again.
      if (gpu.ios) renderer.rest();
    } else if (gpu.ios) game.idleFrames = 0;
    awayChanged();
  });
  // A phone stood upright. The manifest asks for landscape and the lock's asked for too (above, and src/title.js), but an
  // iPhone grants a page neither, so it can still be turned. Upright, the world holds still and nothing's drawn (index.html
  // #rotate covers it), and what it's drawn into is let go for the while (Renderer.rest): turned back, the next frame makes
  // it again at the screen's size.
  const turned = () => {
    const up = input.touch && window.innerHeight > window.innerWidth;
    if (up === !!game.upright) return;
    game.upright = up;
    // (And what's over the world goes too, not only covered: a phone keeps a picture of each piece, at the old size and the
    // new as it turns, under the cover as much as over the world. index.html body.upright.)
    document.body.classList.toggle('upright', up);
    if (up) renderer.rest();
    // (Under the title only a few frames are drawn, and then none: turned back, a few again, or the village behind it is gone.)
    else game.idleFrames = 0;
    noteEvent(up ? 'turned upright' : 'turned back sideways');
    if (!input.enabled) return;     // (under the title, the world's held still already)
    if (up) input.releaseControls();
    shared.input[INPUT.PAUSE] = up || awayHeld() || state.paused ? 1 : 0;
  };
  window.addEventListener('resize', turned);
  window.addEventListener('orientationchange', turned);
  turned();
  // What came just before, if the browser closes the game (src/core/lastrun.js noteEvent): a touch, a size, a field typed in.
  if (input.touch) {
    addEventListener('touchstart', () => noteEvent('touched'), { capture: true, passive: true });
    addEventListener('resize', () => noteEvent(`size ${innerWidth}x${innerHeight}`), { passive: true });
    addEventListener('focusin', (e) => { if (e.target?.matches?.('input, textarea')) noteEvent('typing'); });
  }
  // The game's own panels (the talk, the shops, the seals, the skull's menu, the book, the pack): a tick under the pointer and a
  // click as one's pressed (MenuSFX, by Kevin Fowler). The title and the pause menu have their own (src/title.js chime, tick).
  let uiHover = null;
  const ownUI = (e) => { const b = e.target.closest?.('button'); return b && !b.disabled && !b.closest('#title, #pause, .t-btn') ? b : null; };
  document.addEventListener('pointerover', (e) => { const b = ownUI(e); if (b && b !== uiHover && e.pointerType === 'mouse') audio.play('uiHover', null, 0, 0, 0.18, 1, false); uiHover = b; });
  document.addEventListener('click', (e) => {
    const b = ownUI(e);
    if (b) audio.play(/^\s*(stay|close|cancel|back|leave|no|goodbye|farewell)\b/i.test(b.getAttribute('aria-label') || b.textContent) ? 'uiCancel' : 'uiConfirm', null, 0, 0, 0.35, 1, false);
  }, true);
  // The big map unrolled and rolled up again.
  const toggleMap = () => {
    const was = worldMap.open;
    worldMap.toggle();
    const now = worldMap.open;
    if (now !== was) audio.play(now ? 'mapOpen' : 'mapClose', null, 0, 0, 0.6, 1, false);
  };
  worldMap.onClose = toggleMap;
  // With the mouse free (Tab, or auto-play's), a click on the corner map opens the big one, as M does. (On a phone, PMAP's
  // over it: src/ui/thumbs.js.)
  $('mapMini').addEventListener('mousedown', (e) => {
    if (e.button !== 0 || input.touch || !input.enabled || input.menu || state.paused || naming || document.pointerLockElement) return;
    e.preventDefault(); e.stopPropagation();
    toggleMap();
  });
  // Tab: the mouse let go, to click what's on the screen (the corner map, the skull, Auto, the spell bar and the rest), the
  // keys still walking you and the game going on. Tab again, a click on the world itself (not on a button, the map or a
  // critter), or Esc, and the mouse looks about again; Esc once looking is the pause. A browser's Tab walks its focus off the
  // page, which takes the pointer lock with it, and that was the pause: now only Esc pauses (input.loose).
  const freeTip = 'The mouse is free: click the map, the skull, Auto or a spell. Click the world, Tab or Esc to look about.';
  const lookTip = 'Click to look about again. Esc for the menu.';
  // viaEsc: a browser won't lock the pointer off the Esc key, so a refusal there leaves the mouse looking, waiting on a click.
  const mouseFree = (on, viaEsc = false) => {
    if (input.touch || AUTO || on === input.cursor) return;
    input.cursor = on;
    if (on) {
      input.softOn(false);
      if (document.pointerLockElement) document.exitPointerLock();
      hud.tip(freeTip, 4);
    } else if (input.free) hud.tip('Auto-play has the mouse while it plays. It looks about again once auto-play stops.', 4);
    else {
      if ($('tip').textContent === freeTip) hud.tip(freeTip, 0);     // (its word goes with it, not anyone else's)
      // (A browser that won't take the mouse back this once: it stays free, and Tab tries again.)
      input.lock(viaEsc ? () => hud.tip(lookTip, 3)
        : () => { input.cursor = true; hud.tip('The browser kept the mouse free that time. Tab again to look about.', 3.5); });
    }
  };
  // A click on the world itself with Tab's free mouse (src/input.js): the mouse looks about again, and the click is that alone.
  input.onLooseClick = () => { if (!input.menu && !state.paused) mouseFree(false); };
  // (For tests: bm.mouseFree() says whether Tab's free mouse is on; bm.mouseFree(true or false) sets it as Tab would.)
  if (window.bm) window.bm.mouseFree = (on) => { if (on !== undefined) mouseFree(!!on); return input.cursor; };
  // A panel or a window that Esc shuts is up (its own keys see to it), or a name's being written.
  const panelUp = () => input.menu || naming || inventory.open || bookOpen || townUI.open || townUI.book || !!game.heroTalk?.open
    || !!game.party?.open || !!game.hallUI?.open || lands.isOpen || !!game.partyBook?.open || game.arrange.isOpen || !!title.top();
  // (Caught before the panels' own keys, so it's the panels as they were before this key that count.)
  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.defaultPrevented || !input.enabled || input.touch || AUTO) return;
    // (Not while writing in a box on the screen: a word for the skull, a name. One that's gone but kept the focus doesn't count.)
    const box = e.target?.closest?.('input, textarea, select');
    if (box && (box.checkVisibility ? box.checkVisibility() : box.getClientRects().length > 0)) return;
    if (e.code === 'Tab' && !state.paused) {
      e.preventDefault();
      if (!panelUp()) mouseFree(!input.cursor);
    } else if (e.code === 'Escape' && !input.free && !state.paused && !panelUp()) {
      // With Tab's mouse free, Esc gives it back to the looking (no pause). Back looking but with no lock to let go of (the
      // browser wouldn't take it off Esc): Esc is the pause. (Held by the game, the browser's own Esc lets go, and that pauses.)
      if (input.cursor) { e.preventDefault(); mouseFree(false, true); }
      else if (document.pointerLockElement !== input.canvas) { e.preventDefault(); input.onPauseChange(true); }
    }
  }, true);
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyR' && input.enabled && !input.menu && shared.snaps && game.gameState() !== 0) shared.input[INPUT.RESTART] += 1;
    if (!input.enabled || e.repeat || naming) return;
    if (e.code === 'KeyI') { if (inventory.open) closePack(false); else if (!state.paused) openPack(); }
    if (e.code === 'KeyB') { if (bookOpen) closeBook(); else if (!state.paused) openBook(); }
    if (e.code === 'Escape' && bookOpen) closeBook(true);
    if (e.code === 'Escape' && inventory.open) closePack(true);
    if (e.code === 'KeyE' && !input.menu && !state.paused) game.takeNearest();
    if (e.code === 'KeyM' && !input.menu && !state.paused) toggleMap();
    if (e.code === 'KeyH' && !input.menu && !state.paused) game.beacon?.use();
    if (e.code === 'F3') { e.preventDefault(); hud.toggleDebug(); }
  });
  $('bPack').addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); if (input.enabled && !state.paused && !naming) openPack(); }, { passive: false });
  // The rest of a phone's top row: the spellbook and the quest log, which a keyboard has B and J for.
  $('bBook').addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); if (input.enabled && !input.menu && !state.paused && !naming) openBook(); }, { passive: false });
  $('bQuests').addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); if (input.enabled && !input.menu && !state.paused && !naming) questLog(e); }, { passive: false });
  $('bMap').addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); if (input.enabled && !state.paused && !naming) toggleMap(); }, { passive: false });
  $('bTake').addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); if (input.enabled && !state.paused && !naming) game.takeNearest(); }, { passive: false });
  $('touch').addEventListener('touchstart', () => {
    const snap = game.currentSnap();
    if (input.enabled && snap && snap[H.GAME] !== 0 && snap[H.GAME_T] > 1.5) shared.input[INPUT.RESTART] += 1;
  });
  // A phone's screen (src/ui/hud.css, src/ui/thumbs.js): each button in its place with its picture, and what's said in the
  // middle of the top (the foe's bar, a great foe's, the hall's word, the notes, the tips) gathered one under the other.
  placeThumbs();
  paintIcons();
  if (input.touch) for (const id of ['raidWarn', 'foe', 'bossFrame', 'hallStatus', 'folkNotes', 'tip']) { const el = $(id); if (el) $('topStack').appendChild(el); }
  // The painted pieces of the art kit, where they've come back (tools/ui/, assets/ui/kit/): never waited for.
  loadSkin(BASE);
  game.run();
  $('controls').innerHTML = input.touch
    ? 'Left thumb moves. Right thumb looks, on or off the buttons. The big button fires your <b>staff</b>; round it are <b>dodge</b>, <b>jump</b> and, with a shield on and no skull, <b>guard</b>. The six <b>spells</b> stand in a ring round those: tap one to cast it, hold to keep casting. Along the top: the <b>menu</b>, your <b>pack</b>, your <b>spellbook</b> and your <b>quest log</b>; tap the map in the corner to open the big one. <b>Auto</b>, beside the map, lets the game play itself.'
    : '<kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> move &nbsp; <kbd>Space</kbd> jump, hold it to ride your shield &nbsp; <kbd>Shift</kbd> run &nbsp; <kbd>Q</kbd> dodge &nbsp; <kbd>1</kbd>-<kbd>6</kbd> cast, hold to keep casting &nbsp; <kbd>F</kbd> cast the last again &nbsp; <kbd>Wheel</kbd> choose &nbsp; <kbd>B</kbd> spellbook: learn spells and set your bar &nbsp; <kbd>Alt</kbd> cursor, to click a spell &nbsp; <kbd>Tab</kbd> free the mouse to click the map, the skull or Auto; click the world, Tab or Esc to look again &nbsp; <kbd>Left click</kbd> fire your staff &nbsp; <kbd>Right click</kbd> shield up with a shove, hold to keep it up (not with a skull in hand) &nbsp; <kbd>I</kbd> pack &nbsp; <kbd>M</kbd> map &nbsp; <kbd>E</kbd> take, open, shut or talk &nbsp; <kbd>J</kbd> quest log: what each quest is, where on the map, what auto-play is on &nbsp; <kbd>P</kbd> auto-play: the game plays itself';
  // Loaded: the title's menu comes up (once Bellmourn's logo is in).
  game.idle = !AUTO;
  watchFiles(null);
  files.last = '';
  setProgress(1, `Ready in ${(loadMs / 1000).toFixed(1)} s.`, true);
  title.ready(() => ({ continue: !!saves.newest(), load: saves.any() }));
  noteRun({ stage: AUTO ? 'playing' : 'title' });
  gpuLostOffer();
  diedOffer();
  if (AUTO) { $('gate').classList.add('gone'); $('hud').style.display = 'block'; input.enabled = true; audio.start(); music.play(); if (input.touch) { $('touch').style.display = 'block'; shared.input[INPUT.TOUCH] = 1; } }
}

// ---- HUD --------------------------------------------------------------------------------------------------------------

class Hud {
  constructor(gpu, plan, poolSize, isolated, input) {
    this.gpu = gpu; this.plan = plan; this.poolSize = poolSize; this.isolated = isolated; this.input = input;
    this.debug = params.has('debug');
    this.t = 0;
    this.frames = 0; this.fps = 0; this.lastFpsT = performance.now();
    this.worst = 0; this.worstShown = 0;
    $('debug').style.display = this.debug ? 'block' : 'none';
    document.body.classList.toggle('debug-on', !!this.debug);
    this.msgShown = 0;
    this.tips = [];
    this.tipT = 0;
    this.hpEl = $('hp').firstElementChild;
    this.hpNum = $('hpNum'); this.hpShown = -1;
    this.foeHp = $('foeHp').firstElementChild;
    this.foeArm = $('foeArmor').firstElementChild;
    this.stamEl = $('stam').firstElementChild;
  }

  reset() { this.msgShown = 0; $('msg').style.opacity = 0; $('msg').innerHTML = ''; }

  setDebug(on) { this.debug = on; $('debug').style.display = on ? 'block' : 'none'; document.body.classList.toggle('debug-on', !!on); }

  toggleDebug() { this.setDebug(!this.debug); }

  // A bar is scaled, not resized: that's the compositor's work alone, where a width means layout and paint on the
  // thread that's drawing the game.
  setBar(el, v) {
    if (Math.abs(v - el.shown) < 0.004) return;
    el.shown = v;
    el.style.transform = `scaleX(${v.toFixed(3)})`;
  }

  tip(text, secs) {
    if (hushed()) { afterHush(() => this.tip(text, secs)); return; }
    $('tip').textContent = text;
    $('tip').style.opacity = 1;
    clearTimeout(this.tipTimer);
    this.tipTimer = setTimeout(() => { $('tip').style.opacity = 0; }, secs * 1000);
  }

  // A word across the middle of the view for a moment (a level gained): in #msg, which says when you've fallen, and never over that.
  banner(text, sub, secs = 3.2) {
    if (this.msgShown === 2) return;
    const m = $('msg');
    m.innerHTML = `${text}<small>${sub}</small>`;
    m.style.opacity = 1;
    clearTimeout(this.bannerT);
    this.bannerT = setTimeout(() => { if (this.msgShown !== 2) m.style.opacity = 0; }, secs * 1000);
  }

  crossHit() {
    const c = $('cross');
    c.classList.add('hit');
    clearTimeout(this.crossT);
    this.crossT = setTimeout(() => c.classList.remove('hit'), 140);
  }

  update(dt, snap, stats) {
    this.frames++;
    const now = performance.now();
    if (now - this.lastFpsT > 500) {
      this.fps = this.frames * 1000 / (now - this.lastFpsT);
      this.frames = 0; this.lastFpsT = now;
      this.worstShown = this.worst; this.worst = 0;
      // (And the worst of the last 20 s, which would show a stall every so often, as a round of src/gfx/freshviews.js might.)
      (this.worsts ||= []).push(this.worstShown); if (this.worsts.length > 40) this.worsts.shift();
      this.worst20 = Math.max(...this.worsts);
    }
    this.worst = Math.max(this.worst, dt * 1000);
    this.t += dt;
    const onWound = snap[H.AIM_WOUND] > 0.5;
    if (onWound !== this.onWound) { this.onWound = onWound; $('cross').classList.toggle('wound', onWound); }
    if (this.t < 0.08) return;
    this.t = 0;
    this.setBar(this.stamEl, clamp(snap[H.STAMINA] / 100, 0, 1));
    this.setBar(this.hpEl, clamp(snap[H.HP] / snap[H.MAX_HP], 0, 1));
    const hp = Math.max(0, Math.ceil(snap[H.HP]));
    if (hp !== this.hpShown) { this.hpShown = hp; this.hpNum.textContent = hp; }
    // The bar on the interface is a boss's, and only a boss's: the nearest that means you harm (isBoss in src/ui/foebars.js;
    // a dungeon's boss has its own frame, src/ui/party.js, and this gives way to it). Everything else that can be fought
    // carries its life over its head (FoeBars).
    const BOSS_FAR = 34;
    let co = CHARS_START, near = BOSS_FAR;
    for (let i = 0; i < snap[H.NCHARS]; i++) {
      const o = CHARS_START + i * C_SIZE;
      if (snap[o + C.ACTIVE] < 0.5 || !snap[o + C.HOSTILE] || snap[o + C.STATE] === 10 || !isBoss(snap[o + C.KIND] | 0, snap[o + C.MAX_HP])) continue;
      const d = Math.hypot(snap[o + C.X] - snap[H.PX], snap[o + C.Z] - snap[H.PZ]);
      if (d < near) { near = d; co = o; }
    }
    const hpf = clamp(snap[co + C.HP] / snap[co + C.MAX_HP], 0, 1);
    $('foe').style.opacity = near < BOSS_FAR && !this.dungeonBoss?.() ? 1 : 0;
    // (One of the land's new kinds says its own name: src/core/wilds.js.)
    let foeName = this.wildName?.(snap[co + C.MODEL]) || FOE_NAMES[snap[co + C.KIND]] || '';
    // (Down a delve that has its own names for its kinds, by those: the Elder Gods' voidwhelps. src/core/dungeon.js names.)
    const names = delveOf(snap[H.PX], snap[H.PZ])?.names;
    if (names) for (const g in names) if (GROUPS[g]?.name === foeName) foeName = names[g];
    if (foeName !== this.foeNameShown) { this.foeNameShown = foeName; $('foeName').textContent = foeName; }
    this.setBar(this.foeHp, hpf);
    this.setBar(this.foeArm, clamp(snap[co + C.ARMOR], 0, 1));
    const bleeds = snap[co + C.N_BLEEDS];
    const bleedText = bleeds >= 3 ? 'BLEEDING OUT' : bleeds >= 1 ? 'BLEEDING' : '';
    if (bleedText !== this.bleedText) { this.bleedText = bleedText; $('bleed').textContent = bleedText; }
    const g = snap[H.GAME];
    if (g !== this.msgShown) {
      this.msgShown = g;
      const m = $('msg');
      const again = this.testHall ? 'Back to the hall in a moment' : this.input.touch ? 'Tap to play again' : 'R to play again';
      if (g === 2) { m.innerHTML = `You have fallen<small>${again}</small>`; m.style.opacity = 1; }
    }
    if (this.debug) {
      const k = this.gpu.tier;
      const fv = this.gpu.fresh;
      // (Short lines, in the bottom left corner on a desk, the chat stepped up over them: src/ui/hud.css. They used to be long
      // lines down the right, across the quests you track.)
      const dbg = $('debug');
      dbg.textContent = `${this.fps.toFixed(0)} fps   worst ${this.worstShown.toFixed(0)} ms (${(this.worst20 || 0).toFixed(0)} in 20 s)
gpu busy ${stats.busyMs.toFixed(1)} ms${stats.gpuMs > 0 ? `   timer ${stats.gpuMs.toFixed(1)} ms` : ''}
${this.gpu.info.vendor || ''} ${this.gpu.info.architecture || ''}  tier ${k.name}${fv ? `\nviews made fresh: ${fv.on ? `${fv.rounds} rounds` : `off (${fv.why})`}` : ''}
render ${stats.W}x${stats.H}  scale ${stats.scale.toFixed(2)}  msaa ${stats.msaa}
effects -${stats.demoted}  refresh ${stats.vsync.toFixed(1)} ms
threads ${this.plan.cores} logical, ${this.poolSize + 2} used, shared ${this.isolated ? 'yes' : 'no'}
sim ${stats.sim ? `${stats.sim.ms.toFixed(1)} ms a tick, worst ${stats.sim.worst.toFixed(1)}, ${stats.sim.rate.toFixed(0)} a second${stats.sim.paced ? ', by the frames' : ` (own clock, ${k.sim} Hz)`}` : `${k.sim} Hz`}${stats.sim?.town ? `\ntown ${stats.sim.town.ms.toFixed(1)} ms, ${stats.sim.town.rate.toFixed(0)} a second` : ''}  rollouts ${(snap[H.ROLLOUTS] / 1000).toFixed(0)}k
knight ${STATE_NAMES[snap[co + C.STATE]]}  tactic ${TACTICS[snap[H.TACTIC]]}
hp ${snap[co + C.HP].toFixed(0)}  stam ${snap[co + C.STAM].toFixed(0)}  gashes ${snap[co + C.GASH_COUNT]}  bleeds ${bleeds}`;
      const dh = dbg.offsetHeight;
      if (dh !== this.debugH) { this.debugH = dh; document.body.style.setProperty('--debug-h', `${dh}px`); }
    }
  }
}

// ---- view ---------------------------------------------------------------------------------------------------------------

class GameView {
  constructor(renderer, shared, input, audio, hud, gpu, sim, buffer) {
    Object.assign(this, { renderer, shared, input, audio, hud, gpu, sim, buffer });
    this.evSeen = 0;
    this.last = performance.now();
    this.cam = { x: 0, y: 2, z: 0, fx: 0, fy: 0, fz: 1, ux: 0, uy: 1, uz: 0 };
    this.bobT = 0; this.swayX = 0; this.swayY = 0; this.sway = new Float32Array(16);
    this.sway.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    this.heartPrev = new Float32Array(MAX_CHARS);
    this.smokeT = 0; this.moteT = 0; this.overrideCam = null;
    this.govT = 0; this.govMs = 0; this.govN = 0; this.frozenSnap = null;
    this.prevSnap = new Float32Array(SNAP_FLOATS);
    this.drops = new Drops(renderer, audio);
    this.clock = new Clock($('clock'));
    this.chests = new Chests(renderer, audio, this.drops, renderer.things);
    this.nearChest = null;
    // (The town's doors, and the land's: the bell tower's and the Bellwright's, src/core/belltower.js.)
    this.doors = new Doors(renderer, audio, renderer.things.concat(buildSites().doors), { set value(m) { shared.input[INPUT.DOORS] = m; } });
    // (And City State Phobos's, every house's and tower's: src/items/phobos-doors.js.)
    this.phDoors = new PhobosDoors(renderer, audio, (m) => this.sim?.postMessage(m));
    this.nearDoor = null;
    // (The bell tower's bells, that you ring from its belfry floor.)
    this.bells = new Bells(renderer, audio);
    this.nearRope = null;
    setHomes(renderer.interior.data.homes);
    this.underfoot = 'dirt';
    // A house's lamps lit again as someone comes home or wakes: heard if you're near.
    renderer.homeLights.onLit = (L) => {
      const c = this.cam;
      if (L && Math.hypot(L.p[0] - c.x, L.p[2] - c.z) < 16) audio.play('kindle', L.p[0], L.p[1], L.p[2], 0.7);
    };
    this.nearDrop = null;
    this.nearFolk = null;
    this.takeShown = null;
    this.hudStats = { gpuMs: 0, busyMs: 0, W: 0, H: 0, scale: 1, msaa: 1, demoted: 0, vsync: 0 };
    // Frames queued beyond this are only input lag. A phone's governor, and what it goes by.
    this.maxInFlight = gpu.ios ? 1 : gpu.tier.lean ? 2 : 3;
    this.vsyncMs = 1000 / 60; this.rafLast = 0; this.rafGaps = new Float32Array(45); this.rafN = 0; this.rafSkip = 0;
    // The sim's ticks go by the screen's frames (pace), except on a phone, which keeps the sim's own clock (it takes every other
    // frame of a fast screen, and its ticks cost more). ?unpaced, or view.unpaced = true, for the old way, to compare.
    this.unpaced = gpu.mobile || params.has('unpaced');
    this.paceAt = -1; this.snapSlot = 0; this.snapUs = 0; this.pacedSnap = false;
    this.simT = 0; this.simStats = { ms: 0, worst: 0, rate: 0, paced: false };
    if (gpu.mobile || gpu.tier.lean) this.governor = new Governor({ apply: (s) => { renderer.scale = s; }, demote: () => renderer.demote(), ...(gpu.mobile ? { steps: PHONE_ONLY_STEPS, start: 0 } : {}) });
    this.busySum = 0; this.busyN = 0; this.timed = []; this.benched = false;
    renderer.onBusy = (ms) => {
      this.busySum += ms; this.busyN++;
      // (Not a frame that finishes after the phone's stood upright: what it's drawn into is let go then, Renderer.rest.)
      if (this.idle && !this.benched && !this.upright) this.timeFrame(ms);
    };
  }

  // Under the title, before anyone's looking: what does this GPU make of this village? So the first fight already starts
  // where it can hold. (The first frames are pipelines being built, so they don't count.)
  timeFrame(ms) {
    if (!this.governor || this.fixedScale) { this.benched = true; return; }
    this.timed.push(ms);
    if (this.timed.length < 14) return;
    const typical = this.timed.slice(6).sort((a, b) => a - b)[4];
    this.timed.length = 0;
    const r = this.renderer;
    // Well over budget, multisampling goes (while it still can), and it's timed again without.
    if (typical > 25 && r.msaa > 1) { r.dropMSAA(); return; }
    this.governor.seed(typical);
    r.resize();
    this.benched = true;
  }

  // Asks the sim (src/sim/sim.worker.js, its loop) for this frame's time: how long since the last frame began, up to a tenth of a
  // second. After a gap longer than a quarter of one (a hidden tab), the sim has kept its own time, so nothing's asked for it.
  pace(now) {
    if (!this.buffer || this.unpaced) { this.paceAt = -1; return; }
    const ctrl = this.shared.ctrl, ms = now - this.paceAt;
    if (this.paceAt >= 0 && ms > 0 && ms < 250) {
      Atomics.store(ctrl, CTRL.PACE_US, (Atomics.load(ctrl, CTRL.PACE_US) + Math.round(Math.min(ms, 100) * 1000)) | 0);
      Atomics.add(ctrl, CTRL.PACE_SEQ, 1);
      Atomics.notify(ctrl, CTRL.PACE_SEQ);
    }
    this.paceAt = now;
  }

  // What the sim's ticks have cost, each second, for the Frame rate readout.
  watchSim(dt) {
    if (!this.buffer || (this.simT += dt) < 1) return;
    const c = this.shared.ctrl, n = Atomics.exchange(c, CTRL.STEPS, 0), us = Atomics.exchange(c, CTRL.STEP_US, 0), worst = Atomics.exchange(c, CTRL.STEP_MAX, 0);
    Object.assign(this.simStats, { ms: n ? us / n / 1000 : 0, worst: worst / 1000, rate: n / this.simT, paced: !this.unpaced && this.paceAt >= 0 });
    const town = this.town?.takeCost();
    this.simStats.town = town ? { ms: town.ms, rate: town.n / this.simT } : null;
    this.simT = 0;
  }

  // What the display refreshes at, from the time between callbacks.
  watchRefresh(now) {
    if (this.rafLast) {
      this.rafGaps[this.rafN++] = now - this.rafLast;
      if (this.rafN === this.rafGaps.length) { this.rafN = 0; this.vsyncMs = this.rafGaps.slice().sort()[this.rafGaps.length >> 1]; }
    }
    this.rafLast = now;
  }

  // What the town says back (src/folk/client.js).
  townEvent(e) {
    if (e.type === 'door') this.doors.byFolk(e.id, e.open);
    else if (e.type === 'stall') this.renderer.stallOpen(e.id, e.open);
    else if (e.type === 'dish') this.renderer.dish(e.id, e.on, e.kind, e.at, e.yaw);
    else if (e.type === 'work') {
      // (The iron into the smith's slack tub: a hiss. A blow on his anvil: its ring, and sparks off the iron if it's hot.)
      if (e.kind === 'quench') this.audio.play('splash', e.at[0], e.at[1], e.at[2], 0.45, 1.6);
      else this.audio.play(e.kind, e.at[0], e.at[1], e.at[2], e.kind === 'chop' ? 1.1 : 0.8, e.kind === 'anvil' ? 1.25 : 1);
      if (e.kind === 'anvil') this.renderer.folk?.tools.blow(e.hot);
    }
    else if (this.onTownEvent) this.onTownEvent(e);
  }

  // A door with a lock on it, and no key for it yet. (The Sexton's Door: Silas gives you its key with The Dead Can't Wait.)
  locked(door) {
    return door.lock === 'sexton' && !door.open && !this.townUI?.quests.state('dead_cant_wait');
  }

  // What a death leaves (EV.LOOT): a scatter on the ground; or, from one of the party dungeons' bosses (its hoard, 20, or the
  // last boss's, 21: src/sim/dungeon.js), a chest where it fell, its front to you (src/items/chests.js add, rollChest 3 and 4).
  loot(x, y, z, kind) {
    if ((kind | 0) >= 20 && inDelve(x, z)) {
      const s = this.currentSnap();
      const yaw = s ? Math.atan2(s[H.PX] - x, s[H.PZ] - z) : 0;
      this.chests.add({ x, y, z, yaw, loot: (kind | 0) >= 21 ? LAST_CHEST : BOSS_CHEST });
      this.hud?.tip?.('A chest lies where it fell.', 3);
      return;
    }
    this.drops.fromKill(x, y, z, kind);
  }

  // The nearest thing on the ground, into the pack if there's room for it.
  takeNearest() {
    const d = this.nearDrop;
    if (!d) {
      if (this.lands?.use()) return;
      if (this.nearStation) { this.hallUI.talk(this.nearStation.key); this.takeShown = undefined; return; }
      if (this.nearChest) this.chests.open(this.nearChest);
      else if (this.nearFolk) { if (!this.nearFolk.busy) { this.townUI.talk(this.nearFolk.i); this.takeShown = undefined; } }
      else if (this.nearHero) { if (!this.nearHero.busy) { this.heroTalk.talkTo(this.nearHero.h); this.takeShown = undefined; } }
      else if (this.nearRope) this.bells.pull(this.nearRope);
      else if (this.nearDoor) {
        if (this.nearDoor.ph) { this.phDoors.toggle(this.nearDoor); this.takeShown = undefined; return; }
        if (this.locked(this.nearDoor)) { this.hud.tip('Locked, and solid. Silas Crane at the coffin yard keeps the key.', 3); return; }
        this.doors.toggle(this.nearDoor); this.takeShown = undefined;
      }
      return;
    }
    if (d.item.type === 'spell') {
      const name = nameOf(d.item);
      // (A scroll past your level stays where it lies, for when you can read it.)
      if (!this.spellbar.known.has(d.item.spell) && !this.spellbar.canRead(d.item.spell)) { this.hud.tip(`${name}: you can't make sense of it yet. Level ${TIER_LEVEL[TIER_OF[d.item.spell]]}.`, 3); return; }
      if (this.spellbar.learn(d.item.spell)) this.hud.tip(`${name} read: its first rank is yours, for no point. B: your spellbook.`, 3.5);
      else { this.pack.gold += 40; this.hud.tip('You know that one already. Sold for 40 gold.', 2.5); }
    } else if (d.item.type === 'hgear') {
      // (Gear for your party goes in the bag of whoever it's for, not your pack: src/ui/party.js stow.)
      const got = this.party?.stow(d.item);
      if (!got) { this.hud.tip(this.party ? this.party.noRoom(d.item) : 'Nobody to carry it.', 3); return; }
      this.hud.tip(got.with ? `${d.item.name}: into ${got.entry.name}'s bag.` : `${d.item.name}: kept for ${got.entry.name}, with the Company.`, 2.5);
    } else if (!this.pack.add(d.item)) { this.hud.tip('Your pack is full.', 2); return; }
    this.drops.take(d);
    this.nearDrop = null;
    if (this.onTaken) this.onTaken();
  }

  // The gilded critters: about you while you're out on the land (not in the opening, a delve, the Test Dungeon, or under the
  // ground), still while the game is, and drawn either way.
  updateCritters(dt, snap) {
    const f = this.critters, look = this.critterLook;
    if (!f || !look) return;
    const px = snap[H.PX], py = snap[H.PY], pz = snap[H.PZ], o = snap[H.OPENING], cell = this.renderer.terrainCell || 2;
    const out = !(o > 0 && o < OPENING.ESCORT) && !inDelve(px, pz) && !inHall(px, pz) && py > meshHeight(px, pz, cell) - 2.5;
    const still = !!this.shared.input[INPUT.PAUSE] || !!this.idle;
    // (A Prismatic Wisp come near you: its own chord, low.)
    f.onRipe ||= (c) => { const s = this.currentSnap(); if (c.K.one && s && Math.hypot(c.x - s[H.PX], c.z - s[H.PZ]) < 34) this.audio.chime?.('prism', -7, 0.7); };
    if (!still) f.step(dt, out ? { x: px, z: pz, fx: this.cam.fx, fz: this.cam.fz } : null);
    // The crosshair over one a click would catch: a gold grab mark, and it lights up. (Fifteen times a second.)
    if ((this.critterAimT = (this.critterAimT || 0) - dt) <= 0) {
      this.critterAimT = 1 / 15;
      const aiming = out && !still && !this.input.loose && !this.input.soft && !this.input.touch && document.pointerLockElement === this.input.canvas;
      const u = aiming ? this.critterUnder(-1, -1, 'aim') : null, grab = !!(u && u.reach);
      document.getElementById('cross')?.classList.toggle('grab', grab);
      if (!this.input.loose) look.hover = grab ? u.c : null;
    }
    look.step(still ? 0 : dt, f, this.overrideCam || this.cam, out, cell, px, pz);
    // The first one near enough to see well: what they are, once.
    if (out && !still && !this.critterTold && this.input.enabled && !this.input.menu) {
      const c = f.list.find((q) => q.alive && q.born > 0.9 && Math.hypot(q.x - px, q.z - pz) < 16);
      if (c) {
        this.critterTold = true;
        let told = false;
        try { told = localStorage.getItem('bm.critterTold') === '1'; localStorage.setItem('bm.critterTold', '1'); } catch { /* no storage */ }
        if (!told) this.hud.tip(`Gilded critters! A red arrow marks a ripe one: ${this.input.touch ? 'tap' : 'click'} it when its arrow turns gold, before it gets away. Ripe ones pay well; a Golden Scarab pays gold.`, 7);
      }
    }
  }

  // The gilded critter at (sx, sy) on the screen that a click there (how: 'aim', the crosshair; 'cursor', the free mouse;
  // 'soft', Alt's; 'tap', a thumb looking about; 'stick', a thumb on the stick's side) would be on, if any, as { c, reach }
  // (reach: near enough you to be caught). Not one you can't see (behind a trunk, a boulder or the brow of the hill), and
  // with the crosshair never in a fight: a foe within 25 m, or on the screen within 40 pixels of it, and the click's a shot.
  critterUnder(sx, sy, how) {
    const f = this.critters, m = this.renderer.frameData, s = this.currentSnap();
    if (!f || !f.list.length || !m || !s || this.input.menu || this.shared.input[INPUT.PAUSE]) return null;
    const W = innerWidth, Ht = innerHeight, py = m[37];
    const screen = (x, y, z) => {
      const cx = m[0] * x + m[4] * y + m[8] * z + m[12], cy = m[1] * x + m[5] * y + m[9] * z + m[13], cw = m[3] * x + m[7] * y + m[11] * z + m[15];
      if (cw < 0.1) return null;
      return [(cx / cw * 0.5 + 0.5) * W, (0.5 - cy / cw * 0.5) * Ht, (py * Ht * 0.5) / cw];
    };
    if (how === 'aim') {
      const r = document.getElementById('cross')?.getBoundingClientRect();
      sx = r && r.width ? r.left + r.width / 2 : W / 2; sy = r && r.width ? r.top + r.height / 2 : Ht / 2;
      if (this.foeNear(s, screen, sx, sy)) return null;
    }
    const eye = [m[144], m[145], m[146]], cell = this.renderer.terrainCell || 2, ground = (x, z) => meshHeight(x, z, cell);
    const seen = (c) => { const q = c.middle(); return lineClear(eye[0], eye[1], eye[2], q[0], q[1] + 0.04, q[2], ground); };
    // (The crosshair: its body, or 10 pixels round it if that's more. A pointer, a little round it; a thumb, more round a ripe
    // one than one not.)
    // (PICK_ROOM: made a good deal bigger, so a far one, tiny on the screen, isn't a fiddle to hit.)
    const P = PICK_ROOM, two = P[how];
    const room = Array.isArray(two) ? (q) => (q.ripe ? two[0] : two[1]) : two || P.cursor;
    const c = f.pick(screen, sx, sy, room, seen, how === 'aim' ? P.aimBody : P.body);
    return c ? { c, reach: Math.hypot(c.x - s[H.PX], c.z - s[H.PZ]) <= CRITTER_REACH } : null;
  }

  // A foe near you (within 25 m), or on the screen near (sx, sy). screen(x, y, z): where a point is on it.
  foeNear(s, screen, sx, sy) {
    const px = s[H.PX], pz = s[H.PZ];
    const near = (x, y, z) => { if (Math.hypot(x - px, z - pz) < 25) return true; const q = screen(x, y, z); return !!q && Math.hypot(q[0] - sx, q[1] - sy) < 40; };
    for (let i = 0; i < s[H.NCHARS]; i++) {
      const o = CHARS_START + i * C_SIZE;
      if (s[o + C.ACTIVE] < 0.5 || s[o + C.STATE] === 10 || !s[o + C.HOSTILE] || !(s[o + C.HP] > 0)) continue;
      if (near(s[o + C.X], s[o + C.Y] + 1, s[o + C.Z])) return true;
    }
    for (let i = 0; i < MAX_SLIMES; i++) {
      const o = SLIMES_START + i * SLIME_FLOATS;
      if (s[o] >= 0.5 && near(s[o + 1], s[o + 2] + 0.4, s[o + 3])) return true;
    }
    return false;
  }

  // The free mouse over the screen at (sx, sy): a gilded critter under it in reach lights up and the pointer's a hand; one
  // out of reach, the pointer says not yet.
  hoverCritter(sx, sy) {
    const u = this.input.loose ? this.critterUnder(sx, sy, 'cursor') : null;
    if (this.critterLook) this.critterLook.hover = u && u.reach ? u.c : null;
    if (this.input.canvas) this.input.canvas.style.cursor = u ? (u.reach ? 'pointer' : 'not-allowed') : '';
  }

  // A click or a tap on the screen at (sx, sy), how as critterUnder: if a gilded critter's there, it's caught, and what it was
  // worth is yours. True if one was (or one too far off was, and there's a word for it).
  pickCritter(sx, sy, how) {
    const u = this.critterUnder(sx, sy, how);
    if (!u) return false;
    const c = u.c;
    if (!u.reach) {
      // (Too far off: the crosshair's click is a shot as ever, and a thumb on the stick's side moves you; the mouse's or a
      // look-about thumb's, a word.)
      if (how === 'aim' || how === 'stick') return false;
      // (Said once in eight seconds at most.)
      const now = performance.now();
      if (!(now - (this.critterFarT || -1e9) < 8000)) {
        this.critterFarT = now;
        this.hud.tip(c.ripe ? `Too far off to catch. Get nearer: its arrow turns gold when it's in reach.` : `Too far off to catch. Get nearer.`, 2);
      }
      return true;
    }
    const m = c.middle(), got = this.critters.take(c, landLevel(c.x, c.z));
    if (!got) return false;
    noteEvent('pick critter');   // (for the trail, should the browser close the game just after: src/core/lastrun.js)
    this.critterLook.caught(c);
    if (this.critterLook.hover === c) this.critterLook.hover = null;
    // A run of ripe catches, each within four seconds of the one before: each one's bell a semitone higher, up to eight. (One
    // not ripe rings low and soft, and is no part of a run.)
    const now = performance.now() / 1000, ch = (this.critterChain ||= { n: -1, t: -9 });
    if (c.ripe) { ch.n = now - ch.t < 4 ? Math.min(8, ch.n + 1) : 0; ch.t = now; }
    this.audio.chime?.(c.key, c.ripe ? ch.n : 0, c.ripe ? 1 : got.none ? 0.25 : 0.45);
    // (Not ripe, and caught so many of late it's worth nothing: a word, no more.)
    if (got.none) { this.critterWords.add(m[0], m[1] + 0.25, m[2], 'tired', '#9a9a9a', 0.6); return true; }
    const pack = this.pack;
    if (got.gold) { pack.gold += got.gold; this.audio.play('coin', null, 0, 0, c.ripe ? 0.9 : 0.5, 1, false); }
    else this.addXp(got.xp);
    const color = got.gold ? '#ffd040' : c.K.color;
    this.critterWords.add(m[0], m[1] + 0.25, m[2], `+${got.gold || got.xp} ${got.gold ? 'gold' : 'XP'}`, color, c.ripe ? 1 : 0.7);
    // Its motes fly to where it went: the level's medal for experience, the pack for gold.
    this.critterWords.fly(m[0], m[1], m[2], got.gold ? 'bPack' : 'levelBox', color, c.ripe ? 8 : 3);
    if (c.ripe) this.chatLog?.system(`Caught a ${c.K.name}: ${got.gold || got.xp} ${got.gold ? 'gold' : 'experience'}${got.tired ? ', half: you have caught a great many of late' : ''}.`);
    return true;
  }

  updateDrops(dt, snap) {
    this.drops.low = snap[H.HP] / (snap[H.MAX_HP] || 1) < 0.35;
    this.drops.dry = snap[H.MANA] / (snap[H.MAX_MANA] || 1) < 0.3;
    this.drops.onGrab ||= (g) => {
      if (g.coins) this.pack.gold += g.item.amount;
      else if (g.item.type === 'mat') { this.pack.addMat(g.item.kind, g.item.n); this.townUI?.noteMat(g.item.kind, g.item.n, this.pack.mats[g.item.kind]); }
      // (A life orb is worth more the more life you have to lose; a mana orb is a third of the plain pool.)
      else this.shared.input[g.item.kind === 'life' ? INPUT.HEAL : INPUT.MANA_UP] += g.item.kind === 'life' ? Math.round(20 + 0.1 * (this.currentSnap()?.[H.MAX_HP] || 160)) : 25;
    };
    if (this.pack && this.input.enabled) this.gemFx?.step(dt, snap, this.cam, this.pack);
    this.nearDrop = this.input.enabled && !this.input.menu ? this.drops.update(dt, snap[H.PX], snap[H.PY], snap[H.PZ]) : null;
    const d = this.nearDrop;
    const ch = this.chests.update(dt, snap[H.PX], snap[H.PY], snap[H.PZ], this.input.yaw);
    this.nearChest = this.input.enabled && !this.input.menu ? ch : null;
    const door = this.doors.update(dt, snap[H.PX], snap[H.PY], snap[H.PZ], this.input.yaw);
    // (Phobos's after Bellmourn's: their swung leaves join the drawn doors that that's just started afresh.)
    const phDoor = this.phDoors.update(dt, snap[H.PX], snap[H.PY], snap[H.PZ], this.input.yaw);
    this.nearDoor = this.input.enabled && !this.input.menu ? door || phDoor : null;
    // (Which bosses have ever died, told to the sim when it changes: Castle Velscour's gates that a death opens. src/sim/dungeon.js open.)
    const fl = this.townUI?.quests.flags;
    this.renderer.bossFlags = fl;
    if (fl && (fl !== this.flagsSent || fl.size !== this.flagsN)) { this.flagsSent = fl; this.flagsN = fl.size; this.sim?.postMessage({ type: 'bossesDown', keys: [...fl].flatMap((f) => (f.startsWith('boss:') ? [f.slice(5)] : /^(key|latch):/.test(f) ? [f] : [])) }); }
    // (The world bosses a quest of yours is waiting on, and where each rises for it, told to the sim when that changes:
    // src/sim/worldboss.js setWant.)
    if (this.townUI && (this.wantT = (this.wantT || 0) - dt) <= 0) {
      this.wantT = 2;
      const list = this.townUI.quests.wantedBosses(), w = JSON.stringify(list);
      if (w !== this.wantSent) { this.wantSent = w; this.sim?.postMessage({ type: 'wantBoss', list }); }
    }
    // (A lookout of the castle's or the city's, stood on for the first time: its name, and what the sight's worth.
    // src/core/castle-finds.js.)
    if (fl && (this.vistaT = (this.vistaT || 0) - dt) <= 0) {
      this.vistaT = 0.5;
      const v = vistaAt(snap[H.PX], snap[H.PY], snap[H.PZ]);
      if (v && this.townUI.quests.flag(`vista:${v.id}`)) {
        const n = castleVistas().filter((q) => fl.has(`vista:${q.id}`)).length;
        // (Down a delve it's a place found, not a view.)
        const what = v.delve ? 'Found' : 'Lookout found';
        this.hud.tip(`${what}: ${v.name}. (${n} of ${castleVistas().length})`, 7); this.chatLog?.system(`${what}: ${v.name}.`);
        this.addXp?.(v.xp); this.music?.stinger?.('triumph');
      }
    }
    const rope = this.bells.update(dt, snap[H.PX], snap[H.PY], snap[H.PZ], this.input.yaw);
    // Someone to talk to, if there's nothing to take or open first.
    const free = this.input.enabled && !this.input.menu && !d && !this.nearChest;
    let folk = free && this.townUI ? this.townUI.nearest(snap[H.PX], snap[H.PY], snap[H.PZ], this.input.yaw) : null;
    // Or one of the other Tessariels: E stops them for a word (src/ui/heroes.js talkTo). Whichever of the two is nearer.
    let hero = free && this.heroTalk ? this.heroTalk.nearest(snap[H.PX], snap[H.PY], snap[H.PZ], this.input.yaw) : null;
    if (folk && hero) {
      const w = this.townUI.whereOf(folk.i);
      if (w && hero.h.dist < Math.hypot(w.x - snap[H.PX], w.z - snap[H.PZ])) folk = null; else hero = null;
    }
    // Or, in the Test Dungeon, one of its counters (src/ui/testhall.js): before anyone, and its people are only at them.
    const station = free && this.hallUI?.on ? this.hallUI.nearest(snap[H.PX], snap[H.PY], snap[H.PZ], this.input.yaw) : null;
    if (station || (hero?.h.p.broker && this.hallUI?.on)) { folk = null; hero = null; }
    this.nearStation = station;
    this.nearFolk = folk; this.nearHero = hero;
    this.nearRope = free && !station && !folk && !hero ? rope : null;
    const near = d || this.nearChest || station?.label || (folk && folk.label) || hero?.label || this.nearRope?.label || this.nearDoor;
    if (near === this.takeShown) return;
    this.takeShown = near;
    $('take').style.display = near ? 'block' : 'none';
    $('bTake').style.display = near && this.input.touch ? 'flex' : 'none';
    const shuts = !d && !this.nearChest && !station && !folk && !hero && !this.nearRope && this.nearDoor?.open;
    const locked = !d && !this.nearChest && !station && !folk && !hero && !this.nearRope && this.nearDoor && this.locked(this.nearDoor);
    const [pic, word] = d || !near ? ['take', 'Take'] : station || folk || hero ? ['talk', 'Talk'] : this.nearRope ? ['take', 'Pull'] : shuts ? ['shut', 'Shut'] : locked ? ['locked', 'Try'] : ['open', 'Open'];
    setIcon($('bTake'), pic, word);
    if (near) $('take').innerHTML = `${this.input.touch || folk?.busy || hero?.busy ? '' : '<kbd>E</kbd> '}${d ? `<span style="color:${colorOf(d.item)}">${nameOf(d.item)}</span>` : this.nearChest ? 'Open the chest' : station ? station.label : folk ? folk.label : hero ? hero.label : this.nearRope ? this.nearRope.label : shuts ? 'Shut the door' : locked ? 'Try the door' : 'Open the door'}`;
  }

  gameState() { const s = this.currentSnap(); return s ? s[H.GAME] : 0; }

  currentSnap() {
    if (this.buffer) {
      const { ctrl, snaps } = this.shared;
      if (Atomics.load(ctrl, CTRL.TICK) === 0) return null;
      // The writer can publish between reading LATEST and reserving the slot.
      // Recheck before using the pose so the GPU never reads an overwritten palette.
      let latest;
      do {
        latest = Atomics.load(ctrl, CTRL.LATEST);
        Atomics.store(ctrl, CTRL.READING, latest);
      } while (Atomics.load(ctrl, CTRL.LATEST) !== latest);
      this.snapSlot = latest;
      return snaps[latest];
    }
    return this.getNonSharedSnap();
  }

  run() {
    // ?timer=1 keeps the loop alive in an occluded window, for automated review.
    const useTimer = params.has('timer');
    const schedule = useTimer ? (f) => setTimeout(() => f(performance.now()), 16) : requestAnimationFrame.bind(window);
    // away: a beat while the page is hidden (src/core/beat.js). All of it but the picture, which is drawn once a second (so
    // what the renderer keeps is let go of) and otherwise only has its day turned.
    const draw = (now, away = false) => {
      if (this.gpu.stopped) return;
      renderDiagnostics.stage = 'input';
      if (away) this.rafLast = 0; else this.watchRefresh(now);
      this.input.update();
      if (!this.buffer) this.sim.postMessage({ input: this.shared.input.slice() });
      // (A phone stood upright draws nothing: see turned.)
      if (this.upright) { this.last = now; return; }
      // A phone on a 120 Hz screen takes every other refresh: a steady 60 is as smooth to the eye, and the battery and the
      // heat are what would slow it down later.
      if (!away && this.gpu.mobile && this.vsyncMs < 10 && (this.rafSkip++ & 1)) return;
      // Paced (see pace): this frame draws the world the last frame asked for, and then asks for its own frame's time. Taken
      // before asking, so a quick tick can never land in it: every frame is the same one step on from the last.
      renderDiagnostics.stage = 'snapshot';
      const paced = this.buffer && !this.unpaced ? this.currentSnap() : null;
      if (paced) this.snapUs = Atomics.load(this.shared.ctrl, CTRL.SNAP_US + this.snapSlot);
      this.pace(now);
      this.pacedSnap = !!paced;
      // Don't get ahead of the GPU: what's on its way to the screen is already out of date. (Unless a browser has stopped
      // saying when the GPU's done, which mustn't freeze the game: after 5 s of it saying nothing, a frame a second. A GPU
      // that's only slow still says so now and then, and isn't sent more than it can take: frames piled on one that had
      // stalled went with an iPad's GPU being lost in the road's fight.)
      if (!away) { const r = this.renderer, t = performance.now();
        if (r.inFlight >= (this.idle ? 1 : this.maxInFlight) && (t - r.lastDone < 5000 || t - r.lastSent < 1000)) return; }
      const dt = Math.min((now - this.last) / 1000, 0.1);
      this.last = now;
      this.watchSim(dt);
      const snap = paced || this.currentSnap();
      if (!snap) return;
      // Under the title the village isn't drawn: a few frames, so the pipelines are built (and on a phone, timed), then nothing.
      if (this.idle) { if (this.idleFrames > (this.governor && !this.benched ? 40 : 3)) return; this.idleFrames = (this.idleFrames || 0) + 1; } else this.idleFrames = 0;
      if (this.onTick) this.onTick(dt);
      if (this.input.touch && this.input.enabled && !this.shared.input[INPUT.PAUSE]) this.aimAssist(dt, snap);
      renderDiagnostics.stage = 'scene update';
      this.processEvents(snap);
      this.viewSwitch?.frame(snap);
      this.updateCamera(dt, snap);
      this.emitAmbient(dt, snap);
      this.emitBleeds(dt, snap);
      this.beacon?.frame(dt, snap);
      this.updateTrail(dt, snap);
      this.updateDrops(dt, snap);
      this.updateCritters(dt, snap);
      this.autoplay?.frame(dt, snap);
      this.firstSight?.frame(dt, snap);
      const c = this.overrideCam || this.cam;
      if (this.town) this.town.frame(snap, c, this.renderer.hour, !!this.shared.input[INPUT.PAUSE] || !!this.idle);
      this.questTrail?.frame(dt, snap);
      renderDiagnostics.stage = 'renderer';
      this.renderer.delveState = this.party?.warrens;   // (which bosses are down: a delve's way out lights when its last is)
      // Background auto-play still advances the clock, but must not recreate
      // the targets released on visibilitychange, even on a late rAF.
      if (this.gpu.ios && document.hidden) this.renderer.turnDay(snap[H.TIME]);
      else if (!away) this.renderer.frame(c, snap, this.sway, dt);
      else if (now - (this.awayDrawn || 0) > 1000 && this.renderer.inFlight < this.maxInFlight) { this.awayDrawn = now; this.renderer.frame(c, snap, this.sway, dt); }
      else this.renderer.turnDay(snap[H.TIME]);
      // Who's drawn, body or shadow: the world poses them every tick (if near) and everyone else less often.
      { const seen = this.shared.input, rc = this.renderer.chars; for (let i = 0; i < MAX_CHARS; i++) seen[INPUT.SEEN + i] = rc[i]?.casts ? 1 : 0; }
      // The townsfolk are paced the same way, but asked once the renderer has drawn them: their next poses have until the next
      // frame to be ready.
      if (!this.unpaced) this.town?.pace(now);
      renderDiagnostics.presented();
      renderDiagnostics.stage = 'HUD';
      this.drawOpening?.(snap, c);
      this.townUI?.frame(dt, c, snap[H.PX], snap[H.PY], snap[H.PZ], this.input.yaw, !!this.shared.input[INPUT.PAUSE] || !!this.idle, snap);
      this.lands?.frame(snap);
      // (Nothing of the music's begins in the opening, which has its own sound, till you're on the road with her.)
      this.music?.frame(dt, snap, !!this.shared.input[INPUT.PAUSE] || !!this.idle, snap[H.OPENING] > 0 && snap[H.OPENING] < OPENING.ESCORT);
      this.audio.listener(c.x, c.y, c.z, c.fx, c.fy, c.fz, c.ux, c.uy, c.uz);
      if (!this.idle) this.govern(dt);
      const r = this.renderer, hs = this.hudStats;
      hs.gpuMs = r.stats.gpuMs; hs.busyMs = r.stats.busyMs; hs.W = r.W; hs.H = r.H; hs.scale = r.scale; hs.msaa = r.msaa; hs.demoted = r.demoted || 0; hs.vsync = this.vsyncMs;
      hs.sim = this.simStats;
      this.hud.update(dt, snap, hs);
      this.foeBars?.update(snap, !this.idle && !this.input.menu && this.input.enabled, dt);
      this.dmgNums?.update(dt, !this.idle && !this.input.menu);
      this.critterWords?.update(dt, !this.idle && !this.input.menu);
      this.clock.set(r.hour);
      // (Down a delve there's no sun to tell the hour by, and nothing of the land's to track: the clock is put away.)
      const deep = inDelve(snap[H.PX], snap[H.PZ]);
      if (deep !== this.deepWas) { this.deepWas = deep; this.clock.el.style.display = deep ? 'none' : ''; }
      // (The first time into the Elder Gods' void: the eye comes in from high over the whole of it, the islands and their
      // beacons and the Maw, down to your own in six seconds. A step, a look or a key ends it.)
      if (this.wantEntry && deep) {
        this.wantEntry = false;
        const D = delveOf(snap[H.PX], snap[H.PZ]);
        if (D?.key === 'elder' && !this.entrySeen && !this.reviewCam) {
          this.entrySeen = true;
          const ex = D.x + 90, ey = D.y + 70, ez = D.z - 60, tx = D.x - ex, ty = D.y - 10 - ey, tz = D.z - 260 - ez, tl = Math.hypot(tx, ty, tz);
          this.entryCam = { t: 0, x: ex, y: ey, z: ez, fx: tx / tl, fy: ty / tl, fz: tz / tl, px: snap[H.PX], pz: snap[H.PZ], yaw: this.input.yaw };
        }
      }
      const ec = this.entryCam;
      if (ec) {
        ec.t += dt;
        const moved = Math.hypot(snap[H.PX] - ec.px, snap[H.PZ] - ec.pz) > 0.4 || Math.abs(this.input.yaw - ec.yaw) > 0.05;
        if (ec.t > 6 || moved || !deep || this.reviewCam) { this.entryCam = null; if (!this.reviewCam) this.overrideCam = null; }
        else {
          const u = ec.t / 6, s = u * u * u * (u * (u * 6 - 15) + 10), c = this.cam, mix = (a, b) => a + (b - a) * s;
          let fx = mix(ec.fx, c.fx), fy = mix(ec.fy, c.fy), fz = mix(ec.fz, c.fz); const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
          let rx = -fz, rz = fx; const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
          const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy, sg = Math.sign(uy) || 1;
          this.overrideCam = { x: mix(ec.x, c.x), y: mix(ec.y, c.y), z: mix(ec.z, c.z), fx, fy, fz, ux: ux * sg, uy: uy * sg, uz: uz * sg };
        }
      }
      this.chatLog?.update(dt, !this.idle && (!this.input.menu || !!this.heroTalk?.open));
      if (this.heroTalk) {
        // (Names and bubbles stay up while a hero is talking to you: the panel is theirs.)
        this.heroTalk.update(dt, snap, r.hour, !this.idle && (!this.input.menu || !!this.heroTalk.open));
        this.party?.update(dt, snap);
        this.heroPlay?.update(dt, snap);
        // The sim keeps the heroes' day by this clock.
        if ((this.hourT = (this.hourT ?? 0) - dt) <= 0) { this.hourT = 2; this.sim.postMessage({ type: 'hour', hour: r.hour }); }
      }
      if (this.spellbar) this.spellbar.update(snap);
      if (this.worldMap) this.worldMap.update(dt, snap, this.input.yaw, !this.idle && this.input.enabled && !this.input.menu && !(snap[H.OPENING] > 0 && snap[H.OPENING] < OPENING.ESCORT));
      if (this.spellSound) this.spellSound.channel(snap[H.CAST_HELD] | 0);
      if (this.onFrame) this.onFrame();
    };
    const loop = (now) => {
      schedule(loop);
      try { draw(now); } catch (error) {
        renderDiagnostics.fail(error);
      }
    };
    schedule(loop);
    // (Out of sight: twenty beats a second, while the world's running. And the screen's kept on while auto-play plays.)
    if (!useTimer) beat(50, (now) => {
      if (this.awayHeld?.()) { this.shared.input[INPUT.PAUSE] = 1; return; }
      if (this.shared.input[INPUT.PAUSE]) return;
      try { draw(now, true); } catch (error) { renderDiagnostics.fail(error); }
    });
    setInterval(() => keepAwake(!!this.autoplay?.on && !this.idle), 2000);
  }

  // Thumbs can't track a moving target the way a mouse can, so the view drifts onto the nearest enemy's chest.
  aimAssist(dt, snap) {
    const inp = this.input;
    let best = 0.42, target = null;
    for (let i = 0; i < snap[H.NCHARS]; i++) {
      const co = CHARS_START + i * C_SIZE;
      if (snap[co + C.ACTIVE] < 0.5 || snap[co + C.STATE] === 10 || !snap[co + C.HOSTILE]) continue;
      const dx = snap[co + C.X] - snap[H.PX], dz = snap[co + C.Z] - snap[H.PZ], d = Math.hypot(dx, dz);
      if (d > 5.5) continue;
      const dy = snap[co + C.Y] - snap[H.PY];
      if (Math.abs(dy) > 2.2) continue;
      const yaw = Math.atan2(dx, dz);
      const pitch = Math.atan2(dy + (i < 2 ? 1.32 : 0.9) - 1.62, Math.max(d, 0.8));
      const off = Math.hypot(wrapAngle(yaw - inp.yaw), pitch - inp.pitch);
      if (off < best) { best = off; target = { yaw, pitch }; }
    }
    if (!target) return;
    const strength = 1 - Math.exp(-dt * (snap[H.SWINGING] > 0.5 ? 2.2 : 0.8));
    inp.yaw += wrapAngle(target.yaw - inp.yaw) * strength;
    inp.pitch += (target.pitch - inp.pitch) * strength * 0.7;
  }

  // Dynamic resolution: hold the display's refresh rate, spend what's left on pixels. (PCs: gfx/deskscale.js. Phones:
  // gfx/governor.js.)
  govern(dt) {
    const r = this.renderer;
    this.govT += dt; this.govMs += dt * 1000; this.govN++;
    if (this.govT < (this.governor ? 1 : 1.5)) return;
    const frameMs = this.govMs / this.govN;
    const busyMs = this.busyN ? this.busySum / this.busyN : 0;
    this.govT = 0; this.govMs = 0; this.govN = 0; this.busySum = 0; this.busyN = 0;
    if (document.hidden) return;
    if (this.fixedScale) return;
    if (this.governor) {
      // A 90 Hz screen has no 60: it's 90 or 45, and 45 isn't worth a lot of resolution to escape.
      this.governor.lateMs = this.vsyncMs > 10 && this.vsyncMs < 13.5 ? 24 : 1000 / 60 * 1.14;
      this.governor.update(frameMs, busyMs, performance.now() / 1000);
      return;
    }
    const step = Math.max(0, DESK_STEPS.indexOf(r.scale));
    this.deskScale ||= {};
    r.scale = DESK_STEPS[deskStep(this.deskScale, r.stats.gpuMs || busyMs, frameMs, step, () => r.demote())];
  }

  updateCamera(dt, snap) {
    const inp = this.input;
    const yaw = inp.yaw, pitch = inp.pitch;
    const sx = snap[H.SHAKE_X], sy = snap[H.SHAKE_Y], sr = snap[H.SHAKE_R];
    const y2 = yaw + sx, p2 = pitch + sy;
    const cp = Math.cos(p2);
    const fx = Math.sin(y2) * cp, fy = Math.sin(p2), fz = Math.cos(y2) * cp;
    // Roll the camera about its forward axis for shake.
    const rx = -Math.cos(y2), rz = Math.sin(y2);
    const uxb = -Math.sin(y2) * Math.sin(p2), uyb = cp, uzb = -Math.cos(y2) * Math.sin(p2);
    // Leans into a sidestep.
    this.dodgeLean = damp(this.dodgeLean || 0, snap[H.DODGE] > 0 ? (inp.moveX || 0) * -0.11 : 0, 16, dt);
    const roll = sr + this.dodgeLean;
    const cr = Math.cos(roll), srn = Math.sin(roll);
    const ux = uxb * cr + rx * srn, uy = uyb * cr, uz = uzb * cr + rz * srn;
    const sp = snap[H.SURF] > 0.5 ? 0 : snap[H.GROUND_SPEED];    // (No steps, on the shield.)
    this.bobT += dt * sp * 1.25 * (snap[H.ON_GROUND] > 0.5 ? 1 : 0);
    const bobA = clamp(sp / 6, 0, 1);
    const bobY = Math.sin(this.bobT * 2) * 0.03 * bobA;
    const bobX = Math.cos(this.bobT) * 0.018 * bobA;
    // The eye is put where the player is now, on from where the snapshot has them: by the frames' time since it (paced: a frame,
    // the same every frame), or else by the clock since it was written.
    let age = 0;
    // (In third person your body is drawn where the snapshot has it, and the camera keeps to it: THIRD below.)
    const third = snap[H.TP] > 0.5;
    if (third) age = 0;
    else if (this.buffer && this.pacedSnap && this.snapUs) {
      age = clamp(((Atomics.load(this.shared.ctrl, CTRL.PACE_US) - this.snapUs) | 0) / 1e6, 0, 0.04);
    } else if (this.buffer) {
      const now = (performance.timeOrigin + performance.now()) % 2147483647;
      age = clamp((now - Atomics.load(this.shared.ctrl, CTRL.PUB_MS)) / 1000, 0, 0.02);
    }
    const eyeX = snap[H.PX] + snap[H.VX] * age + rx * bobX;
    const eyeY = snap[H.PY] + 1.62 + bobY - snap[H.CAM_DROP] - Math.min(snap[H.DODGE], 0.2) * 0.45;
    const eyeZ = snap[H.PZ] + snap[H.VZ] * age + rz * bobX;
    this.audio.surf(snap[H.SURF] > 0.5 && inp.enabled ? Math.hypot(snap[H.VX], snap[H.VZ]) : 0, snap[H.ON_GROUND] > 0.5, this.renderer.boardMarks?.ground || 'dirt');
    // What's under your own feet, for their sound (onEvent STEP), looked up a few times a second.
    if (!(this.groundT-- > 0)) { this.groundT = 8; this.underfoot = groundAt(snap[H.PX], snap[H.PY], snap[H.PZ]); }
    // Third person (src/core/third.js): from a step to the right of the eye and a little over it, back along the same line
    // you look along, as far as the sim found room for and the wheel asks (src/ui/view.js). Coming up to a wall it closes in
    // at once, and eases back out after; the wheel's nearer glides in.
    let cx = eyeX, cy = eyeY, cz = eyeZ;
    if (third) {
      const ask = this.viewSwitch ? this.viewSwitch.zoom : THIRD.dist;
      this.zoomed = this.zoomed === undefined || ask >= this.zoomed ? ask : this.zoomed * (ask / this.zoomed) ** (1 - Math.exp(-10 * dt));
      const room = Math.min(clamp(snap[H.TP_DIST], THIRD.near, THIRD.far), this.zoomed), side = THIRD.side * snap[H.TP_SIDE];
      this.boom = this.boom === undefined ? THIRD.near : room < this.boom ? room : Math.min(room, this.boom + (room - this.boom) * (1 - Math.exp(-6 * dt)) + 0.4 * dt);
      const px = snap[H.PX] + rx * side, py = snap[H.PY] + 1.62 - snap[H.TP_DROP] + THIRD.up, pz = snap[H.PZ] + rz * side;
      cx = px - fx * this.boom; cy = py - fy * this.boom; cz = pz - fz * this.boom;
    } else this.boom = this.zoomed = undefined;
    this.renderer.third = third;
    this.renderer.thirdNear = third && this.boom < THIRD.hide;
    if (snap[H.SURF] > 0.5 && !third) {
      const hs = Math.hypot(snap[H.VX], snap[H.VZ]);
      if (hs > 0.5) { this.boardX = snap[H.VX] / hs; this.boardZ = snap[H.VZ] / hs; } else if (this.boardX === undefined) { this.boardX = 0; this.boardZ = 1; }
      boardPose(this.renderer.board.mat, snap[H.PX] + snap[H.VX] * age, snap[H.PY], snap[H.PZ] + snap[H.VZ] * age, this.boardX, this.boardZ, snap[H.ON_GROUND] > 0.5);
    }
    // The lens, as wide as the moment says (H.FOV, degrees past the world's own: a run, a dodge, a blink, a Firebolt
    // gathering. src/sim/player.js). The hands keep their own camera, so only the world opens.
    this.cam.fov = (64 + (snap[H.FOV] || 0)) * Math.PI / 180;
    Object.assign(this.cam, { x: cx, y: cy, z: cz, fx, fy, fz, ux, uy, uz });
    // The sword lags your hands a little. (It rides your steps in its own clip, great_idle.) And it leans with a strafe,
    // held in the hands and not bolted to the eye: a little roll against the way you step, eased in and out.
    this.swayX = damp(this.swayX, clamp(inp.yawVel * 1.5, -0.05, 0.05), 11, dt);
    this.swayY = damp(this.swayY, clamp(inp.pitchVel * 1.5, -0.05, 0.05), 11, dt);
    this.strafeRoll = damp(this.strafeRoll || 0, snap[H.SURF] > 0.5 ? 0 : -(inp.moveX || 0) * 0.025 * (snap[H.ON_GROUND] > 0.5 ? 1 : 0.5), 8, dt);
    inp.yawVel = 0; inp.pitchVel = 0;
    const vy = (snap[H.SURF] > 0.5 ? 0 : Math.min(0, snap[H.VY]) * 0.002) + this.swayY;
    const vx = -this.swayX + this.strafeRoll * 0.3;
    const m = this.sway;
    const vmRoll = -this.swayX * 0.6 + this.strafeRoll;
    m[0] = Math.cos(vmRoll); m[1] = Math.sin(vmRoll); m[4] = -Math.sin(vmRoll); m[5] = Math.cos(vmRoll);
    m[12] = vx; m[13] = vy; m[14] = 0;
    // (A new level's gold round the screen's edge, beside a guard's: src/gfx/renderer.js, the composite.)
    this.renderer.goldFlash = Math.max(0, (this.renderer.goldFlash || 0) - dt / 1.2);
  }

  // The blade's arc over the last moments, as a strip from hilt to tip.
  updateTrail(dt, snap) {
    const pts = this.trail || (this.trail = []);
    for (const p of pts) p.age += dt;
    while (pts.length && pts[0].age > 0.16) pts.shift();
    if (snap[H.SWINGING] > 0.5 && pts.length < 60) {
      pts.push({ age: 0, r: [snap[H.ROOT_X], snap[H.ROOT_Y], snap[H.ROOT_Z]], t: [snap[H.TIP_X], snap[H.TIP_Y], snap[H.TIP_Z]] });
    }
    const d = this.renderer.trailData;
    let n = 0;
    for (const p of pts) {
      const a = (1 - p.age / 0.16) ** 2;
      d[n * 4] = p.r[0] * 0.45 + p.t[0] * 0.55; d[n * 4 + 1] = p.r[1] * 0.45 + p.t[1] * 0.55; d[n * 4 + 2] = p.r[2] * 0.45 + p.t[2] * 0.55; d[n * 4 + 3] = a; n++;
      d[n * 4] = p.t[0]; d[n * 4 + 1] = p.t[1]; d[n * 4 + 2] = p.t[2]; d[n * 4 + 3] = a; n++;
    }
    this.renderer.trailCount = n;
  }

  emitAmbient(dt, snap) {
    const r = this.renderer;
    this.smokeT += dt;
    if (this.smokeT > 0.09) {
      this.smokeT = 0;
      for (const s of r.village.smoke) r.emit(4, 1, s.p[0], s.p[1], s.p[2], 0.1, 1, 0.08, 0.22, 0.45, 0.8, 0.09, 0.17, 7, 12);
      // (And every other town's and farm's chimneys out on the land, within a kilometre: a few of them a tick, in turn, in
      // fuller wisps than Bellmourn's, to be seen from the road. src/core/sites.js Kit.house. The world once-over.)
      const ls = this.landSmokes || (this.landSmokes = buildSites().smokes || []), c0 = this.cam;
      if (c0 && ls.length) for (let k = 0, n = 0; k < 6 && n < ls.length; n++) {
        const s = ls[(this.smokeAt = ((this.smokeAt || 0) + 1) % ls.length)];
        const dx = s[0] - c0.x, dz = s[2] - c0.z;
        if (dx * dx + dz * dz > 1e6 || (Math.abs(s[0]) < 140 && Math.abs(s[2]) < 140)) continue;
        r.emit(4, 1, s[0], s[1], s[2], 0.12, 1, 0.08, 0.25, 0.5, 0.9, 0.22, 0.5, 9, 14); k++;
      }
      // (The spray where Brightwater's falls land, white and drifting off the pool, near enough to see: src/core/sites.js.)
      const ms = this.landMists || (this.landMists = buildSites().mists || []);
      if (c0) for (const [mx, my, mz, mw] of ms) {
        if ((mx - c0.x) ** 2 + (mz - c0.z) ** 2 > 360000) continue;
        // (Thicker, and a low churn of it lying over the water round the foot, rolling out: round 2, the critics.)
        for (let k = 0; k < 4; k++) r.emit(4, 1, mx - 1 - Math.random() * 4, my + 0.3 + Math.random() * 2.5, mz + (Math.random() - 0.5) * 2.2 * mw, -0.8, 1, (Math.random() - 0.5) * 0.4, 0.6, 0.9, 2.8, 1.8, 4.2, 3.0, 5.5, -1);
        for (let k = 0; k < 2; k++) r.emit(4, 1, mx - Math.random() * 3, my + 0.2, mz + (Math.random() - 0.5) * 2.4 * mw, -1, 0.12, (Math.random() - 0.5) * 0.8, 0.5, 0.6, 1.4, 2.2, 4.0, 4.0, 7.0, -1);
      }
      // (City State Phobos's hub yards: the Ashwardens' pyre, the Pennyless' cookfire, steam off the dye works' madder vat;
      // only near enough to see: src/core/phobos-hubs.js HUB_SMOKE.)
      const cm = this.cam;
      if (cm && cm.x > 9200) for (const s of HUB_SMOKE) {
        if (Math.abs(s.x - cm.x) > 450 || Math.abs(s.z - cm.z) > 450) continue;
        if (s.steam) r.emit(1, 2, s.x + (Math.random() - 0.5) * 1.2, s.y, s.z + (Math.random() - 0.5) * 1.2, 0, 1, 0, 0.3, 0.9, 1.7, 0.25, 0.7, 2.2, 3.6);
        else r.emit(4, s.big > 0.8 ? 2 : 1, s.x, s.y, s.z, 0.08, 1, 0.05, 0.25 * s.big + 0.1, 0.6 + 1.2 * s.big, 1.3 + 1.6 * s.big, 0.2 * s.big + 0.08, 0.45 * s.big + 0.12, 8, 14);
      }
    }
    this.sparkT = (this.sparkT || 0) + dt;
    if (this.sparkT > 0.11) { this.sparkT = 0; r.fireSparks(this.cam); }
    this.moteT += dt;
    if (this.moteT > 0.06) {
      this.moteT = 0;
      const a = Math.random() * 6.28, d = 2 + Math.random() * 16;
      r.emit(5, 1, this.cam.x + Math.cos(a) * d, this.cam.y - 1.4 + Math.random() * 4, this.cam.z + Math.sin(a) * d, 0, 1, 0, 1, 0.02, 0.1, 0.005, 0.011, 5, 9);
    }
  }

  emitBleeds(dt, snap) {
    const r = this.renderer;
    for (let i = 0; i < snap[H.NCHARS]; i++) {
      const co = CHARS_START + i * C_SIZE;
      const n = snap[co + C.N_BLEEDS];
      if (!n) continue;
      const heart = snap[co + C.HEART];
      const phase = heart - Math.floor(heart);
      const pulse = Math.pow(Math.max(Math.sin(phase * Math.PI * 2), 0), 3);
      const beat = this.heartPrev[i] < 0.25 && phase >= 0.25;
      this.heartPrev[i] = phase;
      const dead = snap[co + C.STATE] === 10;
      const strength = dead ? 0.35 : 1;
      for (let b = 0; b < n; b++) {
        const o = co + C_BLEEDS + b * 8;
        const x = snap[o], y = snap[o + 1], z = snap[o + 2];
        const nx = snap[o + 3], ny = snap[o + 4], nz = snap[o + 5];
        // A steady pour, and an arterial jet on each heartbeat, stronger for a fresh wound.
        const flow = snap[o + 6];
        const rate = (420 + 3000 * pulse) * strength * flow;
        const count = rate * dt + Math.random();
        const speed = 0.4 + 3.2 * pulse * strength;
        r.emit(0, count | 0, x, y, z, nx, ny + 0.1, nz, 0.3, speed * 0.4, speed, 0.0012, 0.0055, 1.6, 3);
        if (Math.random() < dt * 22 * strength) r.emit(1, 1, x, y, z, nx, ny, nz, 0.5, 0.3, 1.1, 0.02, 0.06, 0.4, 1);
        if (beat && !dead) {
          r.emit(0, Math.round(220 * flow), x, y, z, nx, ny + 0.22, nz, 0.055, 2.6, 5.4, 0.0014, 0.0065, 1.2, 2.4);
          r.emit(1, 4, x, y, z, nx, ny + 0.2, nz, 0.3, 0.8, 2, 0.02, 0.05, 0.3, 0.7);
          if (b === 0) this.audio.gore(x, y, z, 0.3, 0.22, 700);
        }
      }
    }
  }

  processEvents(snap) {
    if (this.buffer) {
      const { ctrl, events } = this.shared;
      const head = Atomics.load(ctrl, CTRL.EV_HEAD);
      if (head - this.evSeen > EV_CAPACITY) this.evSeen = head - EV_CAPACITY;
      while (this.evSeen < head) {
        const o = (this.evSeen % EV_CAPACITY) * EV_FLOATS;
        this.onEvent(events[o], events[o + 1], events[o + 2], events[o + 3], events[o + 4], events[o + 5], events[o + 6], events[o + 7]);
        this.evSeen++;
      }
    } else if (this.pendingEvents) {
      for (const list of this.pendingEvents) {
        for (let o = 0; o < list.length; o += 8) this.onEvent(list[o], list[o + 1], list[o + 2], list[o + 3], list[o + 4], list[o + 5], list[o + 6], list[o + 7]);
      }
      this.pendingEvents.length = 0;
    }
  }

  // What one of the other Tessariels' moves does that only this thread can (HFX in src/sim/heroskills.js): at (x, y, z).
  // A boss's key, the first time it's had (src/core/castle-keys.js; the quests keep it: src/folk/quests.js boss).
  castleKey(k) {
    const q = this.townUI?.quests;
    if (!k || !q || q.flags.has(k) || !CASTLE_KEYS[k]) return;
    this.hud.tip(CASTLE_KEYS[k].got, 9); this.chatLog?.system(CASTLE_KEYS[k].got);
  }

  heroFx(code, x, y, z, a, b, c) {
    const r = this.renderer, au = this.audio;
    switch (code) {
      case 1: {
        // Blood thrown from a cut, the way (a, c) with how much (b): a gout along it, and a spatter every way. It falls and soaks in.
        // (Jets of it, in drops big enough to be seen across a field.)
        // (A third of what it was, and not thrown so far: a fight of knives was a red fan with nobody to be seen in it.)
        const n = Math.ceil(50 + 110 * b);
        r.emit(0, n, x, y, z, a * 1.5, 0.8, c * 1.5, 0.45, 1.8, 4.5 + 2 * b, 0.004, 0.02, 0.6, 1.5);
        r.emit(0, Math.ceil(n * 0.4), x, y, z, 0, 1, 0, 1.4, 1, 5, 0.003, 0.014, 0.5, 1.3);
        au.play('splat', x, y, z, 0.3 + b * 0.35);
        break;
      }
      // A lute's string (a: semitones from its lowest, b: how loud), and a bell-like one for the paladin's light.
      case 2: au.pluck(x, y, z, a, b || 0.5); break;
      case 4: au.pluck(x, y, z, a, b || 0.5, true); break;
      // Sparks off steel (a: how many).
      case 3: r.emit(2, Math.ceil(a || 30), x, y, z, 0, 0.4, 0, 1.4, 1.5, 6, 0.002, 0.005, 0.15, 0.5); break;
      // Something heavy coming down.
      case 5: au.play('land', x, y, z, 0.8 + (a || 0) * 0.6, 0.7); r.emit(3, 30, x, y + 0.03, z, 0, 1, 0, 1.4, 0.6, 2.6, 0.06, 0.16, 0.5, 1.3); break;
      default: break;
    }
  }

  // A cue for the feel of a thing (EV.CUE; its codes, CUE in src/core/layout.js).
  onCue(code, x, y, z, a) {
    const r = this.renderer, au = this.audio;
    // (Velscour's ground: the cool and the gold go plain there, as the edge of the view does. src/core/velscour-ground.js.)
    const plain = velscourGround(x, z);
    switch (code | 0) {
      case CUE.MOTE: {
        au.accent('mote', x, y, z, 0.5);
        r.emit(16 + (plain ? 7 : 10), 12, x, y + 0.2, z, 0, 1, 0, 0.7, 0.8, 2.4, 0.01, 0.024, 0.25, 0.55);
        const m = $('mana');
        if (m && !m.classList.contains('dry')) { m.classList.remove('gain'); void m.offsetWidth; m.classList.add('gain'); }
        break;
      }
      case CUE.DRY: au.accent('dry', x, y, z, 0.7); break;
      case CUE.MARK: au.accent('tick', x, y, z, a ? 1 : 0.8); break;
      case CUE.CLEARED: au.accent('cleared', null, 0, 0, 0, 0.8); break;
      case CUE.PORTAL:
        au.accent('cleared', x, y, z, 1);
        r.emit(16 + (plain ? 7 : 2), 60, x, y + 1, z, 0, 1, 0, 1.2, 0.6, 2.6, 0.012, 0.03, 0.6, 1.4);
        break;
      default: break;
    }
  }

  onEvent(type, a, b, c, d, e, f, g) {
    const r = this.renderer, au = this.audio;
    switch (type) {
      case EV.SWING: break;
      case EV.HERO: this.heroTalk?.onEvent(a, b, c, d, e, f); break;
      case EV.HERO_FX: this.heroFx(a | 0, b, c, d, e, f, g); break;
      // (A boss down is told to the quests too: src/folk/quests.js QuestBook.boss.)
      // (An outpost emptied is told to the quests too: src/folk/quests.js QuestBook.cleared.)
      case EV.WILD: if ((a | 0) === WILD_CLEARED) this.townUI?.quests.cleared(OUTPOSTS[b | 0]?.key); this.wilds?.on(a, b, c, d, e, f, g); break;
      case EV.DELVE:
        if ((a | 0) === DELVE_CODE.ENTER) this.wantEntry = true;
        // (Through a delve's door either way: what was laid on the ground on the other side isn't heard on this one.)
        if ((a | 0) === DELVE_CODE.ENTER || (a | 0) === DELVE_CODE.LEAVE || (a | 0) === DELVE_CODE.CLEAR) this.spellSound?.clearZones();
        this.party?.onDelve(a, b, c, d); if ((a | 0) === DELVE_CODE.BOSS_DOWN) { this.castleKey(DELVE_BOSSES[b | 0]?.gives); this.townUI?.quests.boss(DELVE_BOSSES[b | 0]?.key); this.music?.stinger('triumph'); }
        // (A way unbarred from its far side, for good: src/core/castle-keys.js.)
        if ((a | 0) === DELVE_CODE.LATCH && DELVE_LATCHES[b | 0]) { this.townUI?.quests.flag(DELVE_LATCHES[b | 0]); this.hud.tip(latchWord(DELVE_LATCHES[b | 0].slice(6)), 6); this.chatLog?.system(latchWord(DELVE_LATCHES[b | 0].slice(6))); }
        break;
      case EV.HERO_LEVEL: case EV.HERO_DUEL: break;
      case EV.SPELL_CAST:
        this.heroTalk?.onSpell(b);
        r.castFlare = performance.now();
        if (!this.spellSound) this.spellSound = new SpellSound(au);
        this.spellSound.gather(a);
        if (this.town) this.town.cast++;   // (The town's never seen real magic: src/folk/talk.js.)
        break;
      case EV.SPELL_LOOSE:
        if (!this.spellSound) this.spellSound = new SpellSound(au);
        this.spellSound.loose(a, c, d, e, SPELLS[b]?.key ?? null);
        break;
      case EV.SPELL_ZONE:
        this.spellSound?.zone(SPELLS[b]?.key, c, d, e, f);
        break;
      case EV.SPELL_HIT:
        this.heroTalk?.onSpellHit(f);
        this.spellSound?.hit(a, b, c, d);
        this.dmgNums?.add(b, c + 0.5, d, e, a, 12 * (this.pack?.level ? 1 + (this.pack.level - 1) * 0.07 : 1) * 3, g | 0);
        r.emit(16 + a, 16, b, c, d, 0, 0.4, 0, 1.4, 1, 5.5, 0.008, 0.02, 0.2, 0.6);
        // (A reaction (REACT in src/sim/casting.js, the flag's low bits) has a voice of its own over the blow's.)
        if ((g & 7) === 1) au.accent('sizzle', b, c, d, 0.9);
        else if ((g & 7) === 2) au.accent('zap', b, c, d, 0.9);
        else if ((g & 7) === 3) au.accent('pop', b, c, d, 1);
        if (a !== 0 && a !== 9) this.hud.crossHit();
        break;
      case EV.SPELL_BOOM: {
        this.spellSound?.boom(a, b, c, d, e);
        const big = Math.min(4, e);
        r.emit(16 + a, Math.ceil(70 * big), b, c, d, 0, 0.5, 0, 1.6, 2 + big * 1.4, 7 + big * 3.5, 0.012, 0.03 + big * 0.012, 0.3, 0.9 + big * 0.22);
        if (a === 0) r.emit(6, Math.ceil(26 * big), b, c, d, 0, 1, 0, 1, 0.8, 3 + big, 0.012, 0.03, 0.8, 2.4);
        if (a === 11) { r.emit(3, Math.ceil(28 * big), b, c, d, 0, 0.7, 0, 1.2, 1, 4.5, 0.08, 0.26, 0.7, 1.7); r.emit(4, 3, b, c + 0.3, d, 0, 1, 0, 1, 0.2, 0.6, 0.5, 1, 1.6, 2.6); }
        if (a === 0 && e > 1.5) r.emit(4, Math.ceil(8 * big), b, c, d, 0, 1, 0, 1, 0.4, 1.8, 0.4, 1.1, 1.6, 3.4);
        break;
      }
      case EV.CUE:
        this.onCue(a, b, c, d, e);
        break;
      case EV.SPELL_FIZZLE:
        if (!this.spellSound) this.spellSound = new SpellSound(au);
        this.spellSound.fizzle();
        // (Yours comes with no place. One with a place is a caster of the dead's working, broken by a blow
        // (src/sim/undead.js interrupt): heard, but it's not your mana that ran out.)
        if (!a && !b && !c) { this.hud.tip('Not enough mana.', 1.2); const m = $('mana'); m.classList.remove('dry'); void m.offsetWidth; m.classList.add('dry'); }
        break;
      case EV.WHOOSH:
        au.play('attack', d === 1 ? null : a, b, c, d === 1 ? 0.8 : 0.9, d === 1 ? 0.92 : 1.05);
        break;
      case EV.BITE:
        // One of the other Tessariels' blows landing (src/sim/hero.js): (x, y, z, how hard 0-1, flesh). Heard and seen
        // where it lands; nothing on your HUD, since it isn't your hit.
        au.play('impact', a, b, c, 0.55 + d * 0.5, 0.95 + Math.random() * 0.12);
        if (e) {
          if (d > 0.4) au.play('splat', a, b, c, 0.35 + d * 0.3);
          r.emit(0, Math.ceil(50 + 150 * d), a, b, c, 0, 0.3, 0, 0.9, 0.6, 3.5, 0.0014, 0.008, 0.5, 1.4);
        } else r.emit(2, Math.ceil(10 + 30 * d), a, b, c, 0, 0.3, 0, 1.1, 1, 5, 0.0018, 0.005, 0.15, 0.45);
        break;
      case EV.GASH:
        au.play('impact', a, b, c, 1.1, 0.92);
        if (r.chars[g]?.flesh) {
          // Rotten meat: no steel to ring or throw sparks, only the blood it was holding.
          au.gore(a, b, c, 0.8, 0.34, 1600);
          au.play('splat', a, b, c, 0.8);
          r.emit(0, 220, a, b, c, d, e + 0.1, f, 0.6, 0.8, 5.5, 0.0014, 0.009, 0.8, 2);
        } else {
          au.play('blocked', a, b, c, 0.7, 1.2);
          r.emit(2, 42, a, b, c, d, e, f, 0.9, 1.4, 6.5, 0.0018, 0.005, 0.2, 0.6);
        }
        r.emit(6, 8, a, b, c, d, e, f, 0.6, 0.3, 1.1, 0.004, 0.01, 0.5, 1.3);
                this.hud.crossHit();
        break;
      case EV.PUNCTURE: {
        au.play('impact', a, b, c, 1.2, 0.72);
        au.gore(a, b, c, 1.2, 0.5, 1100);
        au.gore(a, b, c, 0.9, 0.34, 2200);
        if (r.chars[g]?.flesh) au.play('squelch', a, b, c, 1);
        r.emit(0, 900, a, b, c, d, e + 0.1, f, 0.5, 0.8, 6.8, 0.0014, 0.011, 1.2, 3);
        r.emit(0, 80, a, b, c, d, e, f, 0.1, 5.5, 9, 0.002, 0.01, 1, 2);
        r.emit(1, 22, a, b, c, d, e, f, 0.9, 0.4, 2.5, 0.03, 0.08, 0.4, 0.9);
        if (!r.chars[g]?.flesh) r.emit(2, 30, a, b, c, d, e, f, 1.0, 1, 4.5, 0.002, 0.004, 0.2, 0.5);        this.hud.crossHit();
        break;
      }
      case EV.BLOCK:
        au.play('blocked', a, b, c, 1.2, 0.85);
        r.emit(2, 90, a, b, c, d, e, f, 1.1, 1.5, 6, 0.0022, 0.005, 0.2, 0.6);
        break;
      case EV.PARRY:
        au.play('parry', a, b, c, 1.3);
        // (d: your own guard up in time. A crisp ring of steel over it, and a brighter spray: src/sim/player.js blockBlow.)
        if (d === 1) { au.accent('ring', null, 0, 0, 1); r.emit(2, 90, a, b, c, 0, 0.5, 0, 2, 3, 10, 0.002, 0.005, 0.15, 0.5); }
        r.emit(2, 200, a, b, c, 0, 0.3, 0, 1.6, 2, 8, 0.0022, 0.0055, 0.2, 0.8);
        break;
      case EV.WALL:
        au.play('blocked', a, b, c, 0.8, 0.7);
        r.emit(2, 26, a, b, c, d, e, f, 1, 1, 4, 0.002, 0.004, 0.15, 0.4);
        r.emit(3, 12, a, b, c, d, e, f, 1, 0.3, 1.2, 0.05, 0.12, 0.5, 1.1);
        break;
      case EV.GROUND:
        au.play('land', a, b, c, 1.0, 0.8);
        r.emit(3, 34, a, b + 0.03, c, 0, 1, 0, 1.3, 0.6, 2.4, 0.06, 0.15, 0.5, 1.3);
        r.emit(2, 10, a, b + 0.05, c, 0, 1, 0, 1, 1, 3, 0.002, 0.004, 0.15, 0.3);
        break;
      case EV.HURT:
        au.play('impact', a, b, c, 1.2, 1.15);
        au.gore(a, b, c, 0.6, 0.25, 900);
        r.emit(0, 60, a, b, c, 0, 0.2, 0, 1.2, 0.8, 2.6, 0.0025, 0.006, 0.8, 1.5);
        break;
      case EV.STEP: {
        // Each on what it's walking on: dirt, stone, boards or water (src/ui/places.js). Dust only off dry ground.
        const loud = d;
        if (f === -1) { au.play(`${loud > 0.7 ? 'run' : 'walk'}_${this.underfoot}`, null, 0, 0, 0.2 + loud * 0.15, 1, false); break; }
        const g = groundAt(a, b, c), dust = g === 'dirt';
        if (e === 2) {
          au.play(`armorWalk_${g}`, a, b, c, 0.35 + loud * 0.35, 1.55);
          if (loud > 0.6 && dust) r.emit(3, 1, a, b + 0.05, c, 0, 0.5, 0, 1, 0.15, 0.5, 0.05, 0.1, 0.4, 0.8);
        } else {
          au.play(`${loud > 0.6 ? 'armorRun' : 'armorWalk'}_${g}`, a, b, c, 0.75 + loud * 0.4);
          if (loud > 0.45 && dust) r.emit(3, 2, a, b + 0.05, c, 0, 0.5, 0, 1, 0.15, 0.5, 0.05, 0.1, 0.5, 1);
        }
        break;
      }
      case EV.ROLL:
        au.play('armorRun', a, b, c, 1.3, 0.8);
        r.emit(3, 22, a, b + 0.08, c, 0, 0.6, 0, 1.2, 0.3, 1.4, 0.07, 0.17, 0.6, 1.5);
        break;
      case EV.GRUNT:
        if (d === 2) { au.gore(a, b, c, 0.5, 0.45, 3400); au.gore(a, b, c, 0.4, 0.3, 240); }
        break;
      case EV.CRAB_DIE:
        au.play('armorLand', a, b, c, 1.5, 0.6);
        au.gore(a, b, c, 0.9, 0.7, 500);
        r.emit(3, 50, a, b, c, 0, 0.6, 0, 1.6, 0.5, 2.4, 0.1, 0.25, 0.9, 2);
        break;
      case EV.DEATH:
        // (Now and then a man goes down the way they do in the pictures.)
        if (Math.random() < 0.04) au.play('wilhelm', a, b, c, 1.1);
        au.play('armorLand', a, b, c, 1.4, 0.75);
        au.play('impact', a, b, c, 1.3, 0.5);
        au.gore(a, b, c, 1, 0.9, 500);
        r.emit(3, 40, a, b - 0.8, c, 0, 0.6, 0, 1.5, 0.4, 2, 0.08, 0.2, 0.8, 1.8);
        break;
      case EV.GLINT:
        r.emit(2, 3, a, b, c, 0, 1, 0, 2, 0.1, 0.5, 0.004, 0.008, 0.1, 0.2);
        break;
      case EV.JUMP: au.play(`jump_${this.underfoot}`, null, 0, 0, 0.32, 1, false); break;
      case EV.DODGE: au.play(`run_${this.underfoot}`, null, 0, 0, 0.5, 1.15, false); break;
      case EV.HYDRA_NOTICE: break;
      case EV.FIRE: {
        // One head's breath, this instant. A hiss under it, not on every puff, and a roar of flame as a gout begins.
        if (performance.now() - (this.breathAt || 0) > 700) au.play('torchStrike', a, b, c, 1.4, 0.65);
        this.breathAt = performance.now();
        r.emit(7, 8, a, b, c, d, e, f, 0.13, 9, 16, 0.07, 0.24, 0.5, 0.95);
        if (Math.random() < 0.35) r.emit(6, 2, a, b, c, d, e + 0.15, f, 0.3, 4, 10, 0.012, 0.03, 0.6, 1.3);
        if (Math.random() < 0.2) r.emit(4, 1, a + d * 2, b + e * 2 + 0.5, c + f * 2, 0, 1, 0, 0.5, 0.4, 1.2, 0.4, 0.8, 1.2, 2.4);
        if (Math.random() < 0.2) au.gore(a, b, c, 0.32, 0.3, 2600);
        break;
      }
      case EV.FIRE_HIT:
        r.emit(7, 4, a, b + 0.1, c, 0, 1, 0, 1.2, 1, 3.2, 0.14, 0.34, 0.3, 0.7);
        if (Math.random() < 0.3) r.emit(4, 1, a, b + 0.3, c, 0, 1, 0, 0.8, 0.4, 1, 0.5, 0.9, 1.4, 2.6);
        break;
      case EV.BURN:
        au.gore(a, b, c, 0.4, 0.2, 1800);
        r.emit(7, 8, a, b, c, 0, 1, 0, 1, 0.8, 2.6, 0.08, 0.2, 0.25, 0.55);
        break;
      case EV.SEVER:
        // It comes off with a crack of bone, and everything that was in the neck comes after it.
        au.play('impact', a, b, c, 1.5, 0.7);
        au.play('boneSnap', a, b, c, 1.3, 0.85);
        au.play('squelch', a, b, c, 1, 0.9);
        au.gore(a, b, c, 1, 0.8, 420);
        r.emit(0, 170, a, b, c, d, e + 0.6, f, 1.1, 1.5, 6, 0.004, 0.012, 0.8, 1.7);
        r.emit(1, 30, a, b, c, 0, 0.5, 0, 1.4, 0.4, 1.8, 0.1, 0.28, 0.7, 1.4);
        r.emit(2, 22, a, b, c, d, e, f, 1.2, 1, 5, 0.003, 0.006, 0.2, 0.5);
        break;
      case EV.STUMP:
        r.emit(0, Math.ceil(14 * g), a, b, c, d, e, f, 0.3, 1.6 + 2.6 * g, 3 + 4 * g, 0.004, 0.01, 0.7, 1.3);
        break;
      case EV.CHUNK_LAND:
        au.play('armorLand', a, b, c, 0.5 + d * 0.9, 0.5);
        r.emit(3, Math.ceil(30 * d), a, b + 0.05, c, 0, 1, 0, 1.3, 0.4, 2.2, 0.08, 0.2, 0.5, 1.2);
        break;
      case EV.BEAST_NOTICE: break;
      case EV.ROAR:
        // A stag's roar, far too big: a groan under a rasp, carrying a long way.
        au.gore(a, b, c, 1.6 * d, 1.7, 130); au.gore(a, b, c, 1.2 * d, 1.4, 240); au.gore(a, b, c, 0.5 * d, 1.1, 620);
        break;
      case EV.LOOT: this.loot(a, b, c, d); this.gainXp?.(d, e, a, c); this.heroTalk?.onPlayerKill(e ? e - 1 : d); this.townUI?.kill(a, b, c, d | 0, e > TRIPO_KIND ? GROUP_KEYS[e - 1 - TRIPO_KIND] || null : null); this.autoplay?.kill(e ? FOE_NAMES[e - 1] || 'FOE' : d === 9 ? 'JELLY OR SMALL TUMBLER' : d === 6 ? 'BIG TUMBLER' : d === 8 ? 'CHAMPION' : d >= 20 ? 'HOARD' : 'FOE'); break;
      case EV.CHAMPION: this.renderer.emit(2, 4, a, b, c, 0, 1, 0, 1.6, 0.25, 0.6, 0.01, 0.03, 0.25, 0.5); break;
      case EV.EMPTY_HANDS: this.hud.tip(`Nothing in your hands. ${this.input.touch ? 'Open your pack' : 'Press I'} to take up a staff.`, 3); break;
      case EV.GROAN:
        // A throat with nothing behind it: a low drone under a wet rasp. d is how big the chest is.
        au.gore(a, b, c, 0.5 + 0.5 * d, 0.7 + 0.5 * d, (150 + Math.random() * 90) / (0.6 + 0.4 * d));
        au.gore(a, b, c, 0.22, 0.45, 520 + Math.random() * 300);
        break;
      case EV.DIRT:
        // The ground giving way. d is how much of it.
        if (d >= 1) au.gore(a, b, c, 0.5, 0.55, 240);
        r.emit(3, Math.ceil(26 * d) + 3, a, b + 0.05, c, 0, 1, 0, 1.2, 0.5, 2.6 * d + 0.5, 0.05, 0.16, 0.5, 1.3);
        break;
      case EV.CHANT:
        au.gore(a, b, c, 0.9, 1.4, 96); au.gore(a, b, c, 0.45, 1.2, 190);
        break;
      case EV.BLINK:
        au.gore(a, b, c, 0.5, 0.25, 1500);
        r.emit(4, 16, a, b, c, 0, 1, 0, 1.3, 0.3, 1.2, 0.2, 0.5, 0.4, 0.9);
        break;
      case EV.UNDEAD_DIE:
        au.gore(a, b, c, 0.8, 0.6, 300);
        au.play('crunch', a, b, c, 1.1, 0.85);
        r.emit(3, 26, a, b, c, 0, 0.6, 0, 1.4, 0.4, 1.6, 0.08, 0.2, 0.7, 1.5);
        break;
      case EV.LOSE:
        this.spellSound?.clearZones();
        au.play('armorLand', null, 0, 0, 1, 0.7); this.music?.stinger('fell');
        // (Cut down in Bellmourn's streets, with the town looking on.)
        if (inTown(a, c, 10)) { au.play('crowdGasp', a, b, c, 1.6); au.play('crowdPanic', a, b, c, 1.2); }
        break;
      case EV.LAND: au.play(`land_${this.underfoot}`, null, 0, 0, 0.25 + d * 0.4, 1, false); break;
      case EV.ALERT: au.play('unsheath', a, b, c, 1.2); break;
      case EV.SHIELD_BREAK:
        au.play('blocked', a, b, c, 1.4, 0.55);
        r.emit(2, 60, a, b, c, 0, 0.2, 0, 1.5, 1, 5, 0.0022, 0.005, 0.2, 0.6);
        // (Yours, out of breath; or a knight's, opened up by a blow or a spell on his board.)
        // (Only one near enough to be your doing, or your party's beside you.)
        if (d > 0.5) this.hud.tip('Your guard is broken: out of breath.', 2);
        else { const sn = this.currentSnap(); if (sn && Math.hypot(a - sn[H.PX], c - sn[H.PZ]) < 16) this.hud.tip('His guard is broken!', 2); }
        break;
      default: break;
    }
  }

  // A small console API, for playing with the scene and staging screenshots.
  api(shared, sim, buffer, pool) {
    const view = this;
    const cmd = (code, a = 0, b = 0, c = 0) => {
      shared.input[INPUT.ASPECT] = code;
      shared.input[INPUT.CMD_A] = a; shared.input[INPUT.CMD_B] = b; shared.input[INPUT.CMD_C] = c;
      shared.input[INPUT.CMD] += 1;
    };
    return {
      view, renderer: this.renderer, input: this.input, shared, pool, pack: this.pack, inventory: this.inventory, drops: this.drops,
      // bm.give('frost_sword', { rarity: 3, sockets: 4 }) or bm.give('gem', { kind: 'ruby', grade: 2 }), into the pack.
      // bm.give('vesperglass_epic'): all five pieces of that set of gear.
      give: (base, opts = {}) => {
        const rng = makeRng((Math.random() * 4294967296) >>> 0);
        if (ROBE_SETS[base]) return SET_PARTS.map((slot) => { const it = rollRobe(rng, { set: base, slot }); return view.pack.add(it) ? it : null; });
        const item = base === 'gem' ? rollGem(rng, opts) : SHIELDS[base] ? rollShield(rng, { base, ...opts }) : SKULLS[base] ? rollSkull(rng, { base, ...opts }) : ROBES[base] ? rollRobe(rng, { base, ...opts }) : rollWeapon(rng, { base, ...opts });
        return view.pack.add(item) ? item : null;
      },
      // Lays one on the ground beside the player: bm.lay('fluked_greatsword', { rarity: 2 }).
      lay: (base, opts = {}) => {
        const rng = makeRng((Math.random() * 4294967296) >>> 0);
        const s = view.currentSnap();
        view.drops.fromPlayer(base === 'gem' ? rollGem(rng, opts) : SHIELDS[base] ? rollShield(rng, { base, ...opts }) : SKULLS[base] ? rollSkull(rng, { base, ...opts }) : ROBES[base] ? rollRobe(rng, { base, ...opts }) : rollWeapon(rng, { base, ...opts }), s[H.PX], s[H.PY], s[H.PZ], view.input.yaw);
      },
      snap: () => view.currentSnap(),
      cmd,
      // The living land's own (src/sim/wilds.js debug): bm.wild(1, n) a meeting of the nth kind ahead of you; bm.wild(2) to the
      // nearest open tear; bm.wild(3, n) to the nth outpost; bm.wild(4, n) to the nth standing battle; bm.wild(6, n) a raid on the nth town.
      wild: (a, b = 0, c = 0) => cmd(50, a, b, c),
      look: (yaw, pitch) => { view.input.yaw = yaw; view.input.pitch = pitch; },
      attack: () => { shared.input[INPUT.ATTACK] += 1; },
      // Starts the run over (with the opening on, from the first breath in the cave).
      replay: () => { shared.input[INPUT.RESTART] += 1; },
      // For testing the opening: skip a scene, or hold Lisandra in a pose ({ at: [x, z], face, clip, from, hold, rate }; null lets go).
      skip: () => sim.postMessage({ type: 'openingSkip' }),
      pose: (b) => sim.postMessage({ type: 'openingPose', b }),
      wide: () => { shared.input[INPUT.WIDE] += 1; },
      spell: (i) => { const n = typeof i === 'number' ? i : SPELLS.findIndex((s) => s.key === i); view.spellbar.pick(n); return n; },
      // Puts a spell in a slot of the bar, as the book does (0 to 11: keys 1 to 9, then 0, - and +, which take Utility spells
      // only): bm.slot(9, 'mend'). False if it won't go there. bm.slot() is what's on the bar, by key.
      slot: (k, i) => {
        const sb = view.spellbar;
        if (k === undefined) return sb.loadout.map((s) => SPELLS[s]?.key ?? null);
        return sb.assign(k, typeof i === 'number' ? i : SPELLS.findIndex((s) => s.key === i));
      },
      cast: (held = 0) => { shared.input[INPUT.CAST_N] += 1; shared.input[INPUT.CAST] = held; },
      castKey: () => shared.input[INPUT.CAST],
      book: () => $('spellbook').classList.toggle('open'),
      // The six trees, for tests: skills() is what's learned; skills('spend', id), skills('give', n) points, skills('all') learns
      // everything, skills('unlearn'), skills('level', n) sets your level.
      skills: (cmd, a) => {
        const S = view.spellbar.skills;
        if (cmd === 'spend') return S.spend(a) || S.why(a);
        if (cmd === 'give') S.give(a | 0);
        if (cmd === 'all') S.learnAll();
        if (cmd === 'unlearn') S.unlearn();
        if (cmd === 'level') { view.pack.level = Math.max(1, Math.min(MAX_LEVEL, a | 0)); view.pack.xp = xpFor(view.pack.level); view.spellbar.refresh(); }
        return { level: view.pack.level, points: S.points, spent: S.spent, ranks: { ...S.ranks } };
      },
      jump: () => { shared.input[INPUT.JUMP] += 1; },
      setCam: (c) => { view.overrideCam = c; view.reviewCam = c; },
      // The third-person body dressed whole in one set of gear (src/gfx/bodyskin.js), to look at it: wear() for what's really worn.
      wear: (id) => view.wearSkin(id),
      setTime: (h) => view.renderer.setHour(h),
      // The town run on by so many seconds at once (src/folk/client.js runOn), to look at someone further into their work.
      townRun: (s) => view.town?.runOn(s),
      hour: () => view.renderer.hour,
      fixScale: (s) => { view.fixedScale = true; view.renderer.scale = s; },
      // The other Tessariels, for review: heroes('dump') lists them; near, at, task, surf, gesture, skill, freeze stage scenes.
      heroes: (cmd = 'dump', o = {}) => {
        const id = Math.floor(Math.random() * 1e9);
        sim.postMessage({ type: 'heroDebug', cmd, id, ...o });
        if (cmd !== 'dump' && cmd !== 'undead') return Promise.resolve(cmd);
        // (undead: where every zombie and caster is and what it's doing, and the other monsters' places.)
        return new Promise((resolve) => { const on = (e) => { if (e.data.type === 'heroState' && e.data.id === id) { sim.removeEventListener('message', on); if (e.data.undead) { resolve({ undead: e.data.undead, others: e.data.others }); return; } window.bmHeroFx = { zones: e.data.zones, shots: e.data.shots, dots: e.data.dots }; resolve(e.data.heroes); } }; sim.addEventListener('message', on); });
      },
      // Your party and the Hollowfang Warrens, for tests: hire(n) takes the first n offered (a tank and a healer first);
      // warrens('enter' | 'boss', { n }) goes straight in, or to the nth boss's door; warrens('hurt', { n, frac }).
      // (Any delve: warrens('enter', { delve: 'blackvigil' | 'deeps' }), warrens('boss', { boss: 'maldrec' }),
      // warrens('room', { room: 'bv_hall' }) to a room's middle. src/sim/dungeon.js debug)
      hire: (n = 4) => { const P = view.party; if (!P) return []; P.makeOffers(); const by = (r) => P.offers.filter((o) => (o.cls === 'lancer') === (r === 'tank') && (o.cls === 'paladin') === (r === 'heal'));
        for (const o of [...by('tank').slice(0, 1), ...by('heal').slice(0, 1), ...by('dps')].slice(0, n)) P.hire(o, true); return P.members; },
      warrens: (cmd = 'enter', o = {}) => sim.postMessage({ type: 'warrensDebug', cmd, ...o }),
      warrensState: () => view.party?.warrens,
      // The Test Dungeon, for tests: hall('summon', { list: [{ id: 'tripo:kobold_1', n: 3 }] }), hall('kill') drops everything
      // past the door, hall('clear') empties the arena; hallState() is the sim's last word on it.
      hall: (cmd, o = {}) => (cmd === 'summon' && view.hallUI ? view.hallUI.send(o.list || []) : sim.postMessage({ type: 'hall', cmd, ...o })),
      hallState: () => view.hallUI?.hall,
      heroSay: (slot, trig) => view.heroTalk?.say(view.heroTalk.heroes[slot], trig, null, {}),
      shot: (name) => new Promise((resolve) => {
        view.onFrame = () => {
          view.onFrame = null;
          view.renderer.canvas.toBlob(async (blob) => {
            await fetch(`/shot?name=${encodeURIComponent(name)}`, { method: 'POST', body: blob });
            resolve(name);
          }, 'image/png');
        };
      }),
    };
  }
}

main().catch((e) => { console.error(e); showFail(e.message); });
