// Auto-play: the game plays itself. The Auto button sits under Velscour's Skull whenever you're playing, its picture and its glow
// taken from Velscour (Agilancer/velscour assets/ui/btn_auto.webp, css/style.css .hbtn). The button or P turns it on and off;
// moving yourself (the keys or the stick) takes the controls back for a moment. The head is src/ui/autobrain.js.
//
// The button (or P) brings up a menu first: Complete Quests, Grind monsters for XP (and where: GRINDS), Dungeon Runs (round
// every party dungeon whose portal the player has found, easiest first, until it's stopped: DUNGEONS; begun down one, through
// that one first) or Auto Fight (monster to monster round where he is, waiting for more when none are near). Clicking the status line while it plays brings the menu
// back, to change what it's at. While it's on, the mouse is left free (no pointer lock), so the button and its menu can be
// clicked; Esc pauses and resumes. On the quests with every quest done, a menu asks where to grind (GRINDS), and keeps the last
// choice if nobody answers.
//
// It's made to be watched (Settings' Auto-play): the camera stands behind him and is directed (src/ui/autocam.js; or it's first
// person, through his eyes: V while it plays), what he's at
// is narrated, with banners for what's worth one and a recap of what he got done (src/ui/autoshow.js), a line said to him is
// left up to be read. The world's clock is never run faster for it: he walks and rides at the pace anyone does.
// The menu also sets his temperament, Careful or Bold (Brain.bold in src/ui/autobrain.js).
//
// Settings' Interface in auto-play, Hidden until you tap: while it plays and nobody's touched anything for a few seconds, the
// interface is put away (body.ui-bare, src/ui/hud.css), all but the map and the chat if those are kept (Map in auto-play, Chat
// in auto-play: body.bare-map, body.bare-chat). A tap, a click, a key or the mouse moved brings it all back at once.
//
// The C beside the button while it plays is the Critter camera (src/ui/crittercam.js): the interface all away but the C, and
// the view free to drag round him and catch critters with.
import { H, INPUT } from '../core/layout.js';
import { delveOf } from '../core/dungeon.js';
import { RULES } from '../folk/quests.js';
import { Brain, DUNGEONS, FOCI, GRINDS, MODES, finishedDungeons } from './autobrain.js';
import { AutoLog } from './autolog.js';
import { AutoShow } from './autoshow.js';
import { AutoCam } from './autocam.js';
import { CritterCam } from './crittercam.js';

const BTN = 'assets/ui/btn_auto.webp';
const MENU_WAIT = 12;   // seconds the menu waits for a choice before it keeps the last one
// Its line (what it's about) holds still to be read: a new line is shown once it's been wanted SAY_SETTLE seconds and the
// last has been up SAY_HOLD; one that goes back to the line just shown waits SAY_BACK. (The owner: "the stupid back and
// forth thinking". A thought that came and went in a moment, a Mend between two shots, used to flash up and away, and two
// jobs it weighed in turn took turns on the line.) These are said at once: SAY_NOW.
const SAY_HOLD = 2.4, SAY_SETTLE = 0.8, SAY_BACK = 5;
const SAY_NOW = /^(You have the controls|Auto-play off|Fallen|Beaten back)/;
/** Two lines of its that say the same but for their numbers. (Pure: tests/desk-hud.test.mjs.) */
export const sameThought = (a, b) => !!a && !!b && a !== b && a.replace(/\d+(\.\d+)?/g, '#') === b.replace(/\d+(\.\d+)?/g, '#');
const BARE_AFTER = 4;   // seconds left be before the interface is put away, with Settings' Interface in auto-play: Hidden until you tap
// Each school's colour on the menu's Build focus (Best: gold).
const FOCUS_COLOR = { best: '#ffd27a', fire: '#ff7a3a', ice: '#8fd8ff', earth: '#d6a460', arcane: '#c48bff', lightning: '#a9a4ff' };

const CSS = `
#autoBtn { position: fixed; top: 268px; right: 22px; width: 52px; height: 56px; z-index: 45; border: 0; background: none; cursor: pointer; padding: 0; display: none; }
body.playing #autoBtn { display: block; }
#autoBtn img { display: block; width: 100%; height: 100%; filter: drop-shadow(0 2px 3px #000); transition: filter .12s, transform .12s; pointer-events: none; }
#autoBtn:hover img { filter: drop-shadow(0 0 5px rgba(255,190,90,.75)) brightness(1.15); }
#autoBtn:active img { transform: scale(.94); }
#autoBtn.on img { filter: drop-shadow(0 0 4px #2ab0ff) drop-shadow(0 0 2px #8fe0ff) hue-rotate(160deg) saturate(1.6) brightness(1.15); animation: autoglow 1.6s ease-in-out infinite; }
@keyframes autoglow { 50% { filter: drop-shadow(0 0 9px #4fd0ff) drop-shadow(0 0 3px #bff0ff) hue-rotate(160deg) saturate(1.8) brightness(1.3); } }
#autoStatus { position: fixed; top: 330px; right: 10px; z-index: 45; max-width: min(46vw, 320px); text-align: right; display: none; pointer-events: none; }
body.playing #autoStatus.shown { display: block; }
#autoStatus b { display: inline-block; padding: 2px 8px; border: 1px solid #2a6a8a; border-radius: 4px; background: rgba(4,20,30,.72); font: 700 12px Georgia, serif; color: #8fe0ff;
  letter-spacing: .3px; text-shadow: 0 0 4px #000; max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#autoStatus small { display: block; margin-top: 3px; font: 11px Georgia, serif; color: #9fb8c4; text-shadow: 0 1px 2px #000; }
#autoStatus u { pointer-events: auto; cursor: pointer; color: #8fe0ff; text-decoration: underline dotted; margin-left: 6px; }
#autoLog { position: fixed; z-index: 48; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(760px, 96vw); max-height: 90vh; overflow: auto; display: none;
  background: rgba(8, 12, 16, .97); border: 1px solid #2a6a8a; box-shadow: 0 10px 40px #000c; color: #d8e6ec; font: 13px Georgia, serif; padding: 16px 18px; box-sizing: border-box; }
#autoLog.on { display: block; }
#autoLog h2 { margin: 0 0 6px; font: 700 18px Cinzel, Georgia, serif; color: #8fe0ff; }
#autoLog h3 { margin: 14px 0 4px; font: 700 12px Cinzel, Georgia, serif; color: #8fb8c8; letter-spacing: .1em; text-transform: uppercase; }
#autoLog table { border-collapse: collapse; width: 100%; font-size: 12px; }
#autoLog th, #autoLog td { text-align: left; padding: 3px 6px; border-bottom: 1px solid #1c3440; }
#autoLog th { color: #8fb8c8; font-weight: 400; }
#autoLog .foot { display: flex; justify-content: flex-end; gap: 8px; margin-top: 12px; position: sticky; bottom: -16px; background: rgba(8,12,16,.97); padding: 8px 0; }
#autoLog .foot button { font: inherit; color: #d8e8ee; background: #142028; border: 1px solid #2a4a5a; padding: 7px 12px; cursor: pointer; }
#autoLog .foot button:hover { border-color: #8fe0ff; }
#autoStatus.live { pointer-events: auto; cursor: pointer; }
/* (Its head and its foot stay put and the middle scrolls: on a phone's short screen Begin was below the fold. And it keeps
   clear of a phone's notch, as every menu does.) */
#autoMenu { position: fixed; z-index: 47; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(820px, 96vw); width: min(820px, calc(100vw - 2 * max(env(safe-area-inset-left), env(safe-area-inset-right), 8px))); max-height: 90vh; max-height: 90dvh; overflow: hidden; display: none;
  background: linear-gradient(180deg, rgba(10,18,24,.97), rgba(6,10,14,.97)); border: 1px solid #2a6a8a; box-shadow: 0 10px 40px #000c, 0 0 18px rgba(42,176,255,.18);
  color: #e2eef4; font: 14px Georgia, serif; padding: 0; box-sizing: border-box; }
#autoMenu.on { display: flex; flex-direction: column; }
#autoMenu > .top, #autoMenu > .foot { flex: none; }
#autoMenu > .cols, #autoMenu > .solo { flex: 1 1 auto; min-height: 0; overflow: auto; overscroll-behavior: contain; }
#autoMenu .top { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; padding: 14px 20px 10px; border-bottom: 1px solid #1d3a48; }
#autoMenu h2 { margin: 0; font: 700 21px Cinzel, Georgia, serif; color: #8fe0ff; letter-spacing: .06em; }
#autoMenu .now { font-size: 12px; color: #93acb8; text-align: right; }
#autoMenu .now b { color: #8fe0ff; font-weight: 400; }
#autoMenu p { margin: 0 0 12px; color: #a8c0cc; }
#autoMenu .cols { display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr); }
#autoMenu .col { padding: 14px 20px 16px; min-width: 0; }
#autoMenu .col + .col { border-left: 1px solid #1d3a48; background: rgba(14,28,36,.35); }
#autoMenu h3 { margin: 0 0 9px; font: 700 11px Cinzel, Georgia, serif; color: #8fb8c8; letter-spacing: .14em; text-transform: uppercase; }
#autoMenu h3:not(:first-child) { margin-top: 16px; }
#autoMenu .cards { display: grid; grid-template-columns: 1fr; gap: 7px; }
#autoMenu .card { position: relative; font: inherit; color: inherit; text-align: left; background: #0e1a22; border: 1px solid #23485a; padding: 9px 12px 9px 34px; cursor: pointer; border-radius: 4px; transition: border-color .12s, background .12s; }
#autoMenu .card::before { content: ''; position: absolute; left: 12px; top: 13px; width: 10px; height: 10px; border: 1px solid #4a7a8e; border-radius: 50%; box-sizing: border-box; }
#autoMenu .card.sel::before { background: #8fe0ff; border-color: #8fe0ff; box-shadow: 0 0 6px #4fd0ff; }
#autoMenu .card b { display: block; color: #e8f6fc; margin-bottom: 2px; }
#autoMenu .card span { display: block; font-size: 12px; color: #93acb8; line-height: 1.35; }
#autoMenu .card:hover { border-color: #4fd0ff; background: #12242e; }
#autoMenu .card.sel { border-color: #8fe0ff; background: #10232d; box-shadow: inset 0 0 14px rgba(79,208,255,.18); }
#autoMenu .card:disabled { opacity: .45; cursor: default; border-color: #23485a; background: #0e1a22; }
#autoMenu .card i { display: block; margin-top: 4px; font-size: 11px; color: #8fe0ff; font-style: normal; }
#autoMenu .seg { display: grid; grid-template-columns: 1fr 1fr; border: 1px solid #23485a; border-radius: 4px; overflow: hidden; }
#autoMenu .seg button { font: inherit; color: #b8ccd6; background: #0e1a22; border: 0; padding: 8px 6px; cursor: pointer; }
#autoMenu .seg button + button { border-left: 1px solid #23485a; }
#autoMenu .seg button:hover { background: #12242e; color: #e8f6fc; }
#autoMenu .seg button.sel { background: #173444; color: #fff; box-shadow: inset 0 -2px 0 #8fe0ff; }
#autoMenu .hint { margin: 6px 0 0; font-size: 12px; color: #8ea6b2; line-height: 1.4; min-height: 2.8em; }
#autoMenu .foci { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
#autoMenu .foci button { --c: #8fe0ff; font: inherit; font-size: 13px; color: #d8e6ec; background: #0e1a22; border: 1px solid #23485a; border-left: 3px solid var(--c); border-radius: 4px; padding: 7px 8px; cursor: pointer; text-align: left; }
#autoMenu .foci button:hover { background: #12242e; border-color: var(--c); }
#autoMenu .foci button.sel { background: color-mix(in srgb, var(--c) 18%, #0e1a22); border-color: var(--c); color: #fff; box-shadow: 0 0 8px color-mix(in srgb, var(--c) 35%, transparent); }
#autoMenu .foot { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 10px 20px 14px; border-top: 1px solid #1d3a48; }
#autoMenu .foot > span:last-child { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; }
#autoMenu .wait { font-size: 12px; color: #7f9aa6; }
#autoMenu .foot button { font: inherit; color: #d8e8ee; background: #142028; border: 1px solid #2a4a5a; padding: 7px 12px; cursor: pointer; }
#autoMenu .foot button:hover { border-color: #8fe0ff; }
#autoMenu .foot button.go { color: #04131b; background: #8fe0ff; border-color: #8fe0ff; font-weight: 700; padding: 7px 18px; }
#autoMenu .foot button.go:hover { background: #bff0ff; }
#autoMenu .solo { padding: 14px 20px 14px; }
#autoMenu .cards.grind { grid-template-columns: repeat(2, minmax(0, 1fr)); }
@media (max-height: 480px) {
  #autoMenu .top { padding: 8px 16px 6px; }
  #autoMenu h2 { font-size: 17px; }
  #autoMenu .col { padding: 10px 16px; }
  #autoMenu .solo { padding: 10px 16px; }
  #autoMenu h3:not(:first-child) { margin-top: 10px; }
  #autoMenu .hint { min-height: 0; margin-top: 4px; }
  #autoMenu .foot { padding: 6px 16px 8px; }
  #autoMenu .cards.grind { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
/* (One column only on a screen too narrow for two: a small phone on its side, 667 wide, keeps both in sight.) */
@media (max-width: 560px) { #autoMenu .cols { grid-template-columns: 1fr; } #autoMenu .col + .col { border-left: 0; border-top: 1px solid #1d3a48; } #autoMenu .foci { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
`;

const lower = (s) => s[0].toLowerCase() + s.slice(1);
const el = (tag, id, cls, html) => { const e = document.createElement(tag); if (id) e.id = id; if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

export class AutoPlay {
  // o: { base, opening, game, shared, input, hud, audio, pack, inventory, townUI, lands, renderer, town, spellbar(), paused(), pause(on),
  //   settings (src/title.js: autohide, autohideMap, autohideChat) }
  constructor(o) {
    this.o = o;
    this.on = false; this.brain = null;
    this.yieldT = 0; this.calm = true;
    this.mode = 'quests';   // what it was last set to (MODES): the menu starts on it
    try { const k = localStorage.getItem('bm-auto-mode'); if (MODES[k]) this.mode = k; } catch { /* no storage: quests */ }
    this.bold = false;      // his temperament (the menu): careful, or bold
    try { this.bold = localStorage.getItem('bm-auto-bold') === '1'; } catch { /* no storage: careful */ }
    this.asking = false;    // the menu is up before it's on: the game's hands off, the mouse free to choose
    const style = el('style'); style.textContent = CSS; document.head.append(style);
    this.btn = el('button', 'autoBtn', null, `<img src="${BTN}" alt="Auto" draggable="false">`);
    this.btn.type = 'button';
    this.btn.title = 'Auto-play (P): he plays on his own';
    // (Its card: a heading with what it's set to and the log; what it's about; under that, from src/ui/autoshow.js, what that
    // amounts to and the last few things worth telling; and its level and quests. On a phone the heading is put away.)
    this.statusEl = el('div', 'autoStatus', null, '<div class="as-head"><i></i><span>Auto-play</span><u>log</u></div><b></b><small></small>');
    this.statusEl.title = 'What auto-play is about. Click to change what it does.';
    this.menu = el('div', 'autoMenu');
    this.logEl = el('div', 'autoLog');
    this.log = new AutoLog();
    document.body.append(this.btn, this.statusEl, this.menu, this.logEl);
    // (On a desk, Auto is at the end of the spell bar, down with the buttons it's used with: src/ui/hud.css. It was under the
    // skull, by the map. The P on its corner is its key.)
    if (!o.input.touch) { const bar = document.getElementById('spells'); if (bar) { bar.append(this.btn); this.btn.style.order = '20'; } }
    this.sayShown = ''; this.sayAt = 0; this.sayWant = ''; this.sayPend = ''; this.sayPendAt = 0; this.sayPrev = '';
    this.show = new AutoShow({ statusEl: this.statusEl, pack: o.pack, townUI: o.townUI, settings: o.settings, isOn: () => this.on });
    this.cam = new AutoCam({ game: o.game, shared: o.shared, settings: o.settings, townUI: o.townUI });
    this.critter = new CritterCam({ game: o.game, input: o.input, isOn: () => this.on, paused: () => this.o.paused() });
    const press = (e) => { e.preventDefault(); e.stopPropagation(); this.btn.blur(); this.press(); };
    this.btn.addEventListener('click', press);
    this.btn.addEventListener('touchend', press, { passive: false });
    // (The pointer over it: a head start on the nav thread, which takes a few seconds to come up.)
    this.btn.addEventListener('pointerenter', () => this.wake());
    for (const t of [this.btn, this.statusEl, this.menu, this.logEl]) {
      t.addEventListener('pointerdown', (e) => e.stopPropagation());
      t.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
    }
    this.statusEl.addEventListener('click', (e) => {
      e.stopPropagation();
      if (e.target.tagName === 'U') this.showLog();
      else if (this.on) this.askMode();
    });
    addEventListener('keydown', (e) => this.key(e));
    // The interface put away while it plays comes back the instant anything's touched (and the touch does nothing else: what
    // was under it wasn't on the screen).
    this.bare = false; this.since = 0;   // (since: when the interface was last wanted, by the clock: a slow frame isn't a longer one)
    const back = (e) => { if (!e.isTrusted) return; this.since = 0; this.setBare(false); this.show.touched(); };
    for (const t of ['pointerdown', 'touchstart', 'keydown', 'wheel']) addEventListener(t, back, { capture: true, passive: true });
    let mx = -1, my = -1;
    addEventListener('mousemove', (e) => {
      if (Math.abs(e.clientX - mx) + Math.abs(e.clientY - my) > 6 && mx >= 0) back(e);
      mx = e.clientX; my = e.clientY;
    }, { capture: true, passive: true });
  }

  // Put away or brought back (body.ui-bare), keeping the map and the chat on the screen if the settings say so.
  setBare(on) {
    const s = this.o.settings || {}, c = document.body.classList;
    c.toggle('bare-map', s.autohideMap !== 'off');
    c.toggle('bare-chat', s.autohideChat !== 'off');
    if (on === this.bare) return;
    this.bare = on;
    c.toggle('ui-bare', on);
  }

  // Every frame: whether the interface should be put away now. (Only the player's own hands count as being busy with it: a
  // chest or a word it opens itself is up over the bare picture, as it would be over the interface.)
  bareStep() {
    const want = this.on && !this.critter.on && this.o.settings?.autohide === 'on' && !this.asking && !this.o.paused()
      && !this.menu.classList.contains('on') && !this.logEl.classList.contains('on') && !this.show.card.classList.contains('on') && !document.body.classList.contains('arranging');
    if (!want) { this.since = 0; if (this.bare) this.setBare(false); return; }
    const now = performance.now();
    if (!this.since) this.since = now;
    if (now - this.since > BARE_AFTER * 1000) this.setBare(true);
  }

  // Its head, and the thread it finds its way with (a few seconds to build: started the first time it's wanted, not before, so a
  // game nobody hands over to never pays for it).
  wake() {
    const o = this.o;
    this.brain ||= new Brain({
      game: o.game, shared: o.shared, input: o.input, pack: o.pack, inventory: o.inventory, townUI: o.townUI, lands: o.lands,
      get spellbar() { return o.spellbar(); }, renderer: o.renderer, town: o.town, base: o.base, opening: o.opening,
      heroCount: () => o.renderer.heroCast?.length || 0, foeNames: o.foeNames,
      // (What it has to tell, on a desk, goes in its own card's list, not the notices over the middle of the screen, which are
      // for what happens to you: src/ui/folk.js note.)
      say: (t) => this.status(t), note: (t) => this.tell(t), allDone: () => this.askGrind(), log: this.log,
      settings: o.settings, event: (k, d) => this.show.event(k, d),
      // (The party's own upkeep, every few seconds out of a fight: their gear and their points, as Settings allow. src/ui/party.js.)
      party: (b) => {
        const got = o.game.party?.upkeep?.({ gear: b.allow('aiPartyGear'), skills: b.allow('aiPartySkills') }) || [];
        for (const t of got) this.tell(`Auto-play: ${t}`, 'Party');
      },
    });
    this.brain.bold = this.bold;
  }

  key(e) {
    if (e.repeat) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    const { input } = this.o;
    if (this.asking && (e.code === 'KeyP' || e.code === 'Escape')) { e.preventDefault(); this.cancel(); return; }
    if (e.code === 'KeyP' && input.enabled && !input.menu) { e.preventDefault(); this.press(); return; }
    // With the mouse left free, Esc is the pause (there's no pointer lock for the browser to take back).
    if (e.code === 'Escape' && this.on && input.enabled && this.calm) {
      if (this.menu.classList.contains('on')) { this.closeMenu(); return; }
      if (this.logEl.classList.contains('on')) { this.logEl.classList.remove('on'); return; }
      if (this.show.shut()) return;
      this.o.pause(!this.o.paused());
    }
  }

  // The button or P: off, the menu (what should it do?); on, it stops.
  press() {
    if (this.on) { this.toggle(false); return; }
    if (this.asking) { this.cancel(); return; }
    if (!this.o.input.enabled) return;
    this.askMode();
  }

  // Started from the menu, at what was chosen.
  begin(mode) {
    this.mode = mode;
    try { localStorage.setItem('bm-auto-mode', mode); } catch { /* not kept: fine */ }
    this.wake();
    const b = this.brain;
    const was = b.mode;
    b.mode = mode;
    if (mode !== was || mode === 'dungeons') { b.job = null; b.jobKey = ''; b.runState = null; b.runKey = null; b.laps = 0; }
    b.fightHere = null; b.seekOn = null;   // (Auto Fight: here, where it's chosen.)
    this.release();
    if (this.on) { this.o.hud.tip(`Auto-play: ${lower(MODES[mode].name)}.`, 3); this.showSay(this.sayShown); return; }
    this.toggle(true);
  }

  toggle(v = !this.on) {
    if (v === this.on) return;
    const { input, hud } = this.o;
    this.on = v;
    this.btn.classList.toggle('on', v);
    document.body.classList.toggle('auto-on', v);
    if (v) {
      this.wake();
      // (Its line under the button, from the first time it's on: what it's about, and the log.)
      this.statusEl.classList.add('shown');
      input.free = true;
      if (document.pointerLockElement) document.exitPointerLock();
      this.brain.start();
      this.brain.bold = this.bold;
      this.show.start();
      if (this.o.paused()) this.o.pause(false);
      this.brain.mode = this.mode;
      hud.tip(`${MODES[this.mode].name}. ${input.touch ? 'Use the stick to take over for a moment; Auto to stop.' : 'Move to take over for a moment; P or the Auto button stops it. Esc pauses. V: first person, or behind him.'}`, 5);
      if (this.mode === 'quests' && this.brain.allQuestsDone()) this.askGrind();
      this.showSay(this.sayWant || this.brain.said || '');
    } else {
      this.brain?.stop();
      this.critter.set(false);
      if (this.o.game.viewSwitch) this.o.game.viewSwitch.auto = null;
      this.since = 0; this.setBare(false);
      this.show.stop();
      this.log.endFight(); this.log.save();
      input.free = false;
      input.releaseControls();
      this.closeMenu();
      this.status('Auto-play off.');
      // The mouse back to the game (a lock needs this press), or the pause screen if the browser won't.
      if (!this.o.paused()) input.lock();
    }
  }

  // What it's about, from its head (src/ui/autobrain.js say): held to be read (settleSay), unless it's off, or it's said at once.
  status(text) {
    this.sayWant = text || '';
    if (!this.on || !this.sayShown || SAY_NOW.test(this.sayWant)) this.showSay(this.sayWant);
  }

  // Each frame: the line it wants shown, once it's held long enough, and the last has been up long enough.
  settleSay() {
    const w = this.sayWant, now = performance.now();
    if (w === this.sayShown) { this.sayPend = ''; return; }
    // (The same thought with its numbers moved on, "Fighting 21 foes." to "Fighting 24 foes.", "4 more to put down" to 3: its
    // numbers changed where it stands, not held back, nor lit as a new thought.)
    if (sameThought(w, this.sayShown)) { this.showSay(w, true); return; }
    if (w !== this.sayPend) { this.sayPend = w; this.sayPendAt = now; }
    const back = w === this.sayPrev && now - this.sayAt < SAY_BACK * 1000;
    if (now - this.sayAt >= SAY_HOLD * 1000 && now - this.sayPendAt >= (back ? SAY_BACK : SAY_SETTLE) * 1000) this.showSay(w);
  }

  showSay(text, same = false) {
    if (!same && text !== this.sayShown) { this.sayPrev = this.sayShown; this.sayAt = performance.now(); }
    this.sayShown = text; this.sayPend = '';
    const b = this.statusEl.querySelector('b');
    if (b.textContent !== text) { b.textContent = text; if (!same) { b.classList.remove('as-new'); void b.offsetWidth; b.classList.add('as-new'); } }
    const Q = this.o.townUI.quests, all = Object.keys(RULES), n = all.filter((id) => Q.done(id)).length;
    this.statusEl.classList.toggle('live', this.on);
    const head = this.statusEl.querySelector('.as-head span');
    if (head) head.innerHTML = this.on ? `Auto-play · <span class="as-mode">${MODES[this.mode]?.name || ''}</span>` : 'Auto-play';
    const small = this.statusEl.querySelector('small');
    small.textContent = this.on ? `Level ${this.o.pack.level} · quests ${n} of ${all.length} done${this.o.input.touch ? ' · tap to change' : ''}` : '';
    small.insertAdjacentHTML('beforeend', '<u>log</u>');
  }

  // Something it has to tell: on a desk in its card's list (src/ui/autoshow.js note), on a phone, where the card has no list,
  // among the notices.
  tell(text, label = 'Note') {
    if (this.o.input.touch) { this.o.townUI.note(text, 'hint'); return; }
    this.show.note(label, String(text).replace(/^Auto-play: /, ''));
  }

  // Every frame of play.
  frame(dt, snap) {
    const { input, townUI, lands, inventory } = this.o;
    this.calm = !input.menu && !townUI.open && !townUI.book && !lands.isOpen && !inventory.open;
    if (this.menuT > 0 && this.menu.classList.contains('on') && !this.o.paused()) {
      this.menuT -= dt;
      const w = this.menu.querySelector('.wait');
      if (w) w.textContent = `Keeps to ${lower(GRINDS[this.brain.grind].name)} in ${Math.ceil(this.menuT)} s`;
      if (this.menuT <= 0) this.pickGrind(this.brain.grind);
    }
    if (this.asking && !input.enabled) this.cancel();
    this.bareStep();
    if (this.on) this.settleSay();
    // The view behind him while it plays, and the director's shots over that (src/ui/autocam.js): eased out when it stops. Or
    // through his eyes (Settings' Camera in auto-play: First person; V or the eye while it plays: src/ui/view.js).
    const vs = this.o.game.viewSwitch;
    if (vs) vs.auto = this.on ? (this.critter.on ? 'third' : this.cam.view) : null;
    if (snap) this.cam.frame(dt, snap, this);
    // (The Critter camera's view, where it was left, over all that.)
    this.critter.frame(dt, snap);
    if (!this.on || !snap) return;
    if (!input.enabled) { this.toggle(false); return; }
    if (this.o.shared.input[INPUT.PAUSE]) { this.brain.halt(); return; }
    // (Stood in awe at first sight of Phobos, while the camera's away looking: src/ui/firstsight.js.)
    if (this.o.game.firstSight?.active) { this.brain.halt(); return; }
    // Hands on the keys: theirs, for a moment.
    if (input.handsOn) {
      if (this.yieldT <= 0) this.status('You have the controls.');
      this.yieldT = 1.5;
      input.auto = null;
      return;
    }
    if (this.yieldT > 0) { this.yieldT -= dt; if (this.yieldT > 0) return; input.auto = this.brain.auto; this.brain.goal = null; this.brain.sub = null; this.brain.fightHere = null; this.showSay(this.brain.said || ''); }
    try { this.brain.step(dt, snap); } catch (err) { console.error('auto-play', err); this.brain.halt(); }
    this.show.frame(dt, snap, this.brain, this.brain.me(snap));
  }

  // ---- the menu: what it should do

  // Before it's on, the game's hands are off and the mouse is free to choose (as with any of the game's panels).
  hold() {
    const { input } = this.o;
    if (this.on || this.asking) return;
    this.asking = true;
    input.free = true;
    input.menu = true;
    input.releaseControls();
    if (document.pointerLockElement) document.exitPointerLock();
  }

  release() {
    if (!this.asking) return;
    this.asking = false;
    this.o.input.menu = false;
    if (!this.on) this.o.input.free = false;
  }

  // Shut without a choice: back to the game as it was.
  cancel() {
    const was = this.asking;
    this.closeMenu();
    this.release();
    if (was && !this.on && !this.o.paused()) this.o.input.lock();
  }

  // The menu: what he does (MODES) on the left, how he fights on the right: his temper, his combat style (Settings' Auto
  // combat style: Cinematic or Full Auto) and the school he builds in (Settings' Build focus: FOCI). The right-hand choices
  // take hold at once, and are kept; a mode is picked, then begun with the button (or a double click on it).
  askMode() {
    this.wake();
    this.hold();
    const { townUI, game } = this.o;
    const st = this.o.settings || {};
    // (Down a dungeon now: that one's run first, from where he is, found portal or not: src/ui/autobrain.js dungeonJob.)
    const snap = game.currentSnap?.(), here = snap ? delveOf(snap[H.PX], snap[H.PZ]) : null;
    const done = finishedDungeons(townUI, game, here?.key);
    const rest = done.filter((d) => d.key !== here?.key);
    const runs = here ? `Through ${lower(here.name)} first, from where he stands${rest.length ? `; then round the rest: ${rest.map((d) => lower(d.name)).join(', ')}` : ''}.`
      : done.length ? `In this order, round and round: ${done.map((d) => lower(d.name)).join(', ')}.` : `No dungeon portal found yet: ${DUNGEONS.length} of them lie out in the land, and each counts once you've come upon its portal.`;
    this.pick = MODES[this.mode] && !(this.mode === 'dungeons' && !done.length) ? this.mode : 'quests';
    const cards = Object.entries(MODES).map(([k, v]) => {
      const off = k === 'dungeons' && !done.length;
      return `<button type="button" class="card${k === this.pick ? ' sel' : ''}" data-m="${k}"${off ? ' disabled' : ''}><b>${v.name}</b><span>${v.line}</span>${k === 'dungeons' ? `<i>${runs}</i>` : ''}</button>`;
    }).join('');
    const seg = (attr, opts, now) => `<div class="seg">${opts.map(([k, name]) => `<button type="button" data-${attr}="${k}"${k === now ? ' class="sel"' : ''}>${name}</button>`).join('')}</div>`;
    const focus = FOCI.some(([k]) => k === st.autoFocus) ? st.autoFocus : 'best';
    const foci = FOCI.map(([k, name]) => `<button type="button" data-f="${k}" style="--c:${FOCUS_COLOR[k]}"${k === focus ? ' class="sel"' : ''}>${name}</button>`).join('');
    const now = this.on ? `<span class="now">Now: <b>${MODES[this.mode]?.name || ''}</b></span>` : `<span class="now">He plays on his own. ${this.o.input.touch ? 'The Auto button' : 'P'} turns it on and off.</span>`;
    const foot = this.on
      ? '<button type="button" data-a="recap">Recap</button><button type="button" data-a="log">Balance log</button><button type="button" data-a="stop">Stop auto-play</button><button type="button" class="go" data-a="go">Carry on</button>'
      : '<button type="button" data-a="cancel">Cancel</button><button type="button" class="go" data-a="go">Begin</button>';
    this.menu.innerHTML = `<div class="top"><h2>Auto-play</h2>${now}</div>
      <div class="cols">
        <div class="col"><h3>What he does</h3><div class="cards">${cards}</div></div>
        <div class="col">
          <h3>Temper</h3>${seg('t', [['careful', 'Careful'], ['bold', 'Bold']], this.bold ? 'bold' : 'careful')}<p class="hint" data-h="t"></p>
          <h3>Combat style</h3>${seg('s', [['cinematic', 'Cinematic'], ['full', 'Full Auto']], st.autoStyle === 'full' ? 'full' : 'cinematic')}<p class="hint" data-h="s"></p>
          <h3>Build focus</h3><div class="foci">${foci}</div><p class="hint" data-h="f"></p>
        </div>
      </div>
      <div class="foot"><span class="wait"></span><span>${foot}</span></div>`;
    const M = this.menu, all = (q) => M.querySelectorAll(q);
    const goLabel = () => { const g = M.querySelector('[data-a="go"]'); if (g && this.on) g.textContent = this.pick === this.mode ? 'Carry on' : `Switch to ${MODES[this.pick].name}`; };
    for (const b of all('[data-m]')) {
      b.onclick = () => { if (b.disabled) return; this.pick = b.dataset.m; for (const q of all('[data-m]')) q.classList.toggle('sel', q === b); goLabel(); };
      b.ondblclick = () => { if (!b.disabled) this.pickMode(b.dataset.m); };
    }
    for (const b of all('[data-t]')) b.onclick = () => { this.setBold(b.dataset.t === 'bold'); this.menuHints(); };
    for (const b of all('[data-s]')) b.onclick = () => this.setSetting('autoStyle', b.dataset.s);
    for (const b of all('[data-f]')) b.onclick = () => this.setSetting('autoFocus', b.dataset.f);
    this.wire();
    M.querySelector('[data-a="go"]').onclick = () => (this.on && this.pick === this.mode ? this.closeMenu() : this.pickMode(this.pick));
    goLabel();
    this.menuHints();
    M.classList.add('on');
    // (On a short screen the middle scrolls: what's chosen is in sight as it opens.)
    M.querySelector('.card.sel')?.scrollIntoView?.({ block: 'nearest' });
    this.menuT = 0;
    this.o.audio.play?.('uiOpen', null, 0, 0, 0.4, 1, false);
  }

  // A choice of how he fights, taken now and kept with the rest of Settings.
  setSetting(k, v) {
    const st = this.o.settings;
    if (!st || st[k] === v) return;
    st[k] = v;
    this.o.saveSettings?.();
    this.menuHints();
  }

  // The right-hand column's marks and the line under each: what the choice means, and what a change of build will cost.
  menuHints() {
    const M = this.menu, st = this.o.settings || {};
    const style = st.autoStyle === 'full' ? 'full' : 'cinematic', focus = FOCI.some(([k]) => k === st.autoFocus) ? st.autoFocus : 'best';
    for (const b of M.querySelectorAll('[data-t]')) b.classList.toggle('sel', (b.dataset.t === 'bold') === this.bold);
    for (const b of M.querySelectorAll('[data-s]')) b.classList.toggle('sel', b.dataset.s === style);
    for (const b of M.querySelectorAll('[data-f]')) b.classList.toggle('sel', b.dataset.f === focus);
    const say = (k, t) => { const e = M.querySelector(`[data-h="${k}"]`); if (e) e.textContent = t; };
    say('t', this.bold ? 'Takes fights two levels early and stays in to finish a kill. More close calls, and more falls.' : 'Runs from what he can\'t yet beat, falls back when he\'s hurt, and comes back two levels stronger.');
    say('s', style === 'full' ? 'Fights to win: only the spells that pay on his bar, his cooldowns as they come ready, fillers and the staff between.' : 'Fights to be watched: every spell he knows takes its turn, the big ones kept for the moment worth seeing.');
    const S = this.o.spellbar?.()?.skills;
    const fee = S && S.spent > 0 ? ` If his points are already spent elsewhere, he unlearns them once, for ${S.respecCost} gold.` : '';
    const words = FOCI.find(([k]) => k === focus)[2];
    say('f', focus === 'best' && style === 'cinematic' ? 'A little of every school, so every spell gets its turn.' : `${words}${focus === 'best' && !fee ? '' : fee}`);
  }

  // His temperament, kept for next time.
  setBold(on) {
    this.bold = !!on;
    try { localStorage.setItem('bm-auto-bold', on ? '1' : ''); } catch { /* not kept: fine */ }
    if (this.brain) { this.brain.bold = this.bold; this.brain.job = null; this.brain.jobKey = ''; }
  }

  pickMode(k) {
    if (k === 'grind') { this.askGrind(true); return; }
    this.closeMenu();
    this.begin(k);
  }

  // The footer's buttons, whichever menu is up.
  wire() {
    const on = (a, f) => { const b = this.menu.querySelector(`[data-a="${a}"]`); if (b) b.onclick = f; };
    on('stop', () => { this.closeMenu(); this.toggle(false); });
    on('cancel', () => this.cancel());
    on('keep', () => (this.menuT > 0 ? this.pickGrind(this.brain.grind) : this.closeMenu()));
    on('back', () => this.askMode());
    on('log', () => { this.closeMenu(); this.showLog(); });
    on('recap', () => { this.closeMenu(); this.show.recapNow(); });
  }

  // Where to grind: chosen from the menu (chosen), or asked once every quest is done (it keeps the last after a while).
  askGrind(chosen = false) {
    this.wake();
    if (chosen) this.hold();
    const g = this.brain.grind;
    const head = chosen ? `<div class="top"><h2>${MODES.grind.name}</h2></div><div class="solo"><p>Where should he grind?</p>` : `<div class="top"><h2>Every quest is done</h2></div><div class="solo"><p>Nothing's asked of him now but to get stronger. Where should he grind?</p>`;
    const foot = chosen ? `<button type="button" data-a="back">Back</button>${this.asking ? ' <button type="button" data-a="cancel">Cancel</button>' : ''}` : '<button type="button" data-a="log">Balance log</button> <button type="button" data-a="stop">Stop auto-play</button> <button type="button" data-a="keep">Keep grinding</button>';
    this.menu.innerHTML = `${head}
      <div class="cards grind">${Object.entries(GRINDS).map(([k, v]) => `<button type="button" class="card${k === g ? ' sel' : ''}" data-g="${k}"><b>${v.name}</b><span>${v.line}</span></button>`).join('')}</div></div>
      <div class="foot"><span class="wait"></span><span>${foot}</span></div>`;
    for (const b of this.menu.querySelectorAll('[data-g]')) b.onclick = () => this.pickGrind(b.dataset.g, chosen);
    this.wire();
    this.menu.classList.add('on');
    this.menu.querySelector('.card.sel')?.scrollIntoView?.({ block: 'nearest' });
    this.menuT = chosen ? 0 : MENU_WAIT;
    this.o.audio.play?.('uiOpen', null, 0, 0, 0.4, 1, false);
  }

  pickGrind(k, chosen = false) {
    if (!this.brain || !GRINDS[k]) return;
    this.brain.grind = k;
    this.brain.job = null; this.brain.jobKey = '';
    this.closeMenu();
    if (chosen) this.begin('grind');
    this.o.hud.tip(`Grinding: ${lower(GRINDS[k].name)}.`, 3);
  }

  closeMenu() { this.menu.classList.remove('on'); this.menuT = 0; }

  // What it's working on, for the quest log (src/ui/folk.js): { on, quest, offer, say, mode } (src/ui/autobrain.js doing).
  current() {
    if (!this.on || !this.brain) return { on: false };
    return { on: true, ...this.brain.doing() };
  }

  // A kill of the player's, by what it was (src/main.js EV.LOOT): for the log, while it's playing.
  kill(name) { if (this.on) { this.log.kill(name); this.show.kill(name, this.brain); } }

  // The balance log: what the run has come to so far, and a way to keep it.
  showLog() {
    this.logEl.innerHTML = `<h2>Auto-play log</h2>${this.log.html()}<div class="foot"><button type="button" data-a="save">Save as JSON</button><button type="button" data-a="reset">Start a new log</button><button type="button" data-a="close">Close</button></div>`;
    this.logEl.querySelector('[data-a="close"]').onclick = () => this.logEl.classList.remove('on');
    this.logEl.querySelector('[data-a="reset"]').onclick = () => { this.log.reset(); this.showLog(); };
    this.logEl.querySelector('[data-a="save"]').onclick = () => {
      this.log.save();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(this.log.d, null, 1)], { type: 'application/json' }));
      a.download = `bm-autoplay-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
    this.logEl.classList.add('on');
  }
}
