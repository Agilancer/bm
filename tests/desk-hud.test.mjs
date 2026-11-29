// The interface on a desk (src/ui/hud.css, "a desk"), and what came with it: the notices that say a thing once, the tracker's
// cards, auto-play's card and its line held still to be read, and the quest log's parts of the world. What a page is needed
// for was looked at headless at five screen sizes (README, "The interface, and a phone's screen"); this keeps the rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { QuestBook, RULES } from '../src/folk/quests.js';
import { Tracker } from '../src/ui/tracker.js';
import { zoneHere, zoneOf } from '../src/ui/questlog.js';
import { DESK_PLACES, clean } from '../src/ui/arrange.js';
import { sameThought } from '../src/ui/autoplay.js';

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const css = read('../src/ui/hud.css');
const desk = css.slice(css.indexOf('a desk ====='));
const rule = (sel) => { const i = desk.indexOf(`${sel} {`); assert.ok(i >= 0, `no rule for ${sel}`); return desk.slice(i, desk.indexOf('}', i)); };

test('your frame and party are top left, the map top right, the diagnostics off the tracked quests', () => {
  assert.match(rule('body:not(.touch) #levelBox'), /top: calc\(var\(--edge\)/);
  assert.match(rule('body:not(.touch) #levelBox'), /bottom: auto/);
  assert.match(rule('body:not(.touch) #partyFrames'), /top: calc\(var\(--edge\) \+ var\(--st\) \+ var\(--medal\)/);
  assert.match(rule('body:not(.touch) :is(#mapMini, #mapRing)'), /width: var\(--mini\)/);
  // (The skull and the Critter camera's button each with its middle on the frame's foot.)
  assert.match(rule('body:not(.touch) #vskull'), /var\(--mini\) - var\(--skull\) \* \.55/);
  assert.match(rule('body:not(.touch) #critCam'), /var\(--mini\) - var\(--crit\) \* \.55/);
  // (They lay down the right over the tracker: now bottom left, the chat stepped up over them.)
  assert.match(rule('body:not(.touch) #debug'), /right: auto; top: auto; bottom: var\(--lfoot\)/);
  assert.match(desk, /\.debug-on #heroChat \{ bottom: calc\(var\(--lfoot\) \+ var\(--debug-h/);
  // The phone's places aren't touched by any of it.
  assert.ok(!/^body\.touch/m.test(desk.split('the quests you track (src/ui/tracker.js)')[0]), 'a desk rule for a phone');
});

test('Auto is at the end of the spell bar on a desk, and its card is bottom right', () => {
  const auto = read('../src/ui/autoplay.js');
  assert.match(auto, /if \(!o\.input\.touch\) \{ const bar = document\.getElementById\('spells'\)/);
  assert.match(rule('body:not(.touch) #spells > #autoBtn'), /position: relative/);
  assert.match(rule('body:not(.touch) #autoStatus'), /right: calc\(var\(--edge\)/);
  // A desk layout made before the places moved is let go, once.
  assert.deepEqual(clean({ v: 1, desk: { map: { x: 5, y: 0 } } }).desk, {});
  assert.equal(clean({ v: 1, d: DESK_PLACES, desk: { map: { x: 5, y: 0 } } }).desk.map.x, 5);
});

test('auto-play\'s line holds still to be read', () => {
  const auto = read('../src/ui/autoplay.js');
  const [, hold, settle, back] = /const SAY_HOLD = ([\d.]+), SAY_SETTLE = ([\d.]+), SAY_BACK = ([\d.]+);/.exec(auto).map(Number);
  assert.ok(hold >= 2 && settle >= 0.5 && back > hold, 'a new line waits, and one going back to the last waits longer');
  assert.match(auto, /if \(this\.on\) this\.settleSay\(\);/);
  // (Its numbers moving on is the same thought: changed in place, not held back as a new one.)
  assert.ok(sameThought('Fighting 21 foes.', 'Fighting 24 foes.'));
  assert.ok(sameThought('Pines: 4 more to put down.', 'Pines: 3 more to put down.'));
  assert.ok(!sameThought('Fighting 2 foes.', 'Backing away from 2 foes, shooting.'));
  assert.ok(!sameThought('Mending.', 'Mending.'));
});

test('a quest\'s count isn\'t a notice while the tracker shows it, and its card there has the count\'s bar', () => {
  const toasts = [];
  const Q = new QuestBook({ change() {}, toast: (t, kind, o) => toasts.push({ t, kind, o }), done() {} });
  const id = Object.keys(RULES).find((k) => RULES[k].steps[0].kill && RULES[k].steps[0].n > 2);
  Q.begin(id);
  Q.q[id].n = RULES[id].steps[0].n - 2;
  Q.kill(0, 0, 0, 0, null);   // (counted or not by where it fell: the toast's shape is what's checked, when there is one)
  for (const x of toasts.filter((q) => q.kind === 'count')) assert.equal(x.o?.quest, id, 'a count names its quest');
  const folk = read('../src/ui/folk.js');
  assert.match(folk, /if \(kind === 'count' && o\?\.quest && this\.act\.tracked\?\.\(o\.quest\)\) return;/);
  assert.ok(Q.watching(id), 'a quest taken on is tracked');
  const el = { addEventListener() {}, classList: { toggle() {}, contains: () => true }, getClientRects: () => [] };
  const T = new Tracker({ el, quests: Q, pack: { mats: {}, level: 1 }, day: () => 0 });
  const html = T.html();
  assert.match(html, new RegExp(`data-q="${id}"`));
  assert.match(html, /<em>\d+\/\d+<\/em><\/span><u><s style="width:\d+%"><\/s><\/u>/);
});

test('the quest log puts where you are first', () => {
  assert.equal(zoneHere(2, 3), 'Bellmourn');
  for (const id of Object.keys(RULES).slice(0, 40)) assert.equal(typeof zoneOf(id), 'string');
  const folk = read('../src/ui/folk.js');
  assert.match(folk, /\.sort\(\(a, b\) => \(b === here\) - \(a === here\) \|\| zoneRank\(a\) - zoneRank\(b\)\)/);
  for (const k of ['all', 'tracked', 'ready', 'here']) assert.ok(folk.includes(`data-show="\${k}"`) || folk.includes(`['${k}',`), k);
});
