// Where everything on a phone's screen sits (index.html #touch, src/ui/hud.css). One table, so the page and the test that
// checks nothing overlaps (tests/touch-hud.test.mjs) read the same numbers.
//
// Everything is measured in units: a unit is a pixel on a phone 390 high, and shrinks or grows with the height of the screen
// (unitOf). The right thumb's buttons are placed from the middle of the biggest of them, the staff: so many units to its left
// (dx) and above it (dy). The staff is in the corner, dodge, shield and jump are in a ring round it, the first six spells are
// in a wider ring round that, one to six from the bottom up, each the same way from the next, and the run is over spell six.
// Seven to nine are in a third ring, between the word over the gold Take button and the run; and the three Utility slots (0,
// - and +: src/ui/spellbar.js) in a fourth ring round that. (Not out along the bottom: a phone's left 42% is the stick's.)
//
// A phone's own edges are used (hud.css --hl, --hr, --hb): the thumbs sit in the corners, past the safe area a phone keeps
// for its notch and its home bar, as the owner laid them out on one.
export const UNIT_AT = 390;
/** A unit, in pixels, on a screen so high. */
export const unitOf = (h) => Math.min(1.3, Math.max(0.8, h / UNIT_AT));

// The staff's middle, from the right and the bottom edges (inside the safe area).
export const HOME = { right: 48, bottom: 48 };
const at = (r, deg, s) => { const a = (deg * Math.PI) / 180; return { dx: +(r * Math.cos(a)).toFixed(1), dy: +(r * Math.sin(a)).toFixed(1), s }; };
const INNER = 74, OUTER = 132;
// deg: 0 is straight left of the staff, 90 straight above it. Both rings are even about 45 degrees, so the corner's the same
// from the bottom and from the side.
const SPELL_FROM = -8, SPELL_STEP = 21.2;
export const SLOT_SIZE = 46;
// (Seven to nine: from clear over the Take button's word, #take in hud.css, round to clear of the run. The Utility ring the
// same, a slot further out.)
const THIRD = 186, MORE_FROM = 36, MORE_STEP = 20;
const FOURTH = 236, UTIL_FROM = 28, UTIL_STEP = 18;
export const SLOTS = [
  ...[0, 1, 2, 3, 4, 5].map((k) => at(OUTER, SPELL_FROM + k * SPELL_STEP, SLOT_SIZE)),
  ...[0, 1, 2].map((k) => at(THIRD, MORE_FROM + k * MORE_STEP, SLOT_SIZE)),
  ...[0, 1, 2].map((k) => at(FOURTH, UTIL_FROM + k * UTIL_STEP, SLOT_SIZE)),
];
const RUN = 54;
export const ARC = {
  bAttack: { dx: 0, dy: 0, s: 84 },
  bCast: { dx: 0, dy: 0, s: 84 },          // (the opening's own cast, in the cave: nothing else is there then)
  bDodge: at(INNER, -4, 56),
  bWide: at(INNER, 45, 56),
  bJump: at(INNER, 94, 56),
  bSprint: { dx: SLOTS[5].dx, dy: +(SLOTS[5].dy + SLOT_SIZE / 2 + 4 + RUN / 2).toFixed(1), s: RUN },   // (straight over spell six)
  bTake: { dx: 196, dy: 28, s: 58 },
};

// The top of the screen: your life on the left, the corner map on the right, and the row of small buttons beside it, each the
// same gap from the next. Auto sits under the map, beside the skull.
export const TOP = { pad: 8, side: 5, medal: 44, bars: 150, mini: 92, dock: 38, gap: 3, auto: 32 };
// Auto's place: so far from the right edge, its top level with the skull's.
export const AUTO = { right: 40, top: TOP.pad + TOP.mini - 12 };
// The clock, on the map's lower left corner (hud.css's #clock carries the same numbers): so far from the right edge, so far
// down, and so big.
export const CLOCK = { right: TOP.side + TOP.mini - 20, top: TOP.pad + TOP.mini - 30, s: 34 };
// The Critter camera's lens (src/ui/crittercam.js), while auto-play plays: on the clock's left, level with Auto (it stood
// under the clock's face, over its lower third): so far from the right edge, so far below Auto's top, and so big.
export const CRIT = { right: 113, top: 0, s: 26 };
// The left thumb: where the stick's ring waits.
export const LEFT = { stick: { left: 86, bottom: 42, s: 112 } };
// Your party's frames on the left (src/ui/party.js; hud.css #partyFrames), so far down from the top. Over the stick's side of
// the screen, so they're laid over the stick's layer (#touch), and a tap on them is theirs, not the stick's: the ▶ by each
// that puts you in their body (src/ui/heroplay.js), its picture so big and reaching so far round it for a thumb; and under
// them the party's four calls (Go, To me, Wait, Help: Z X C G on a keyboard), each a button so big.
export const PARTY = { top: 78, play: 36, reach: 10, call: 40 };

/** Each button's box on a screen w by h (CSS pixels, no safe area): { id, x, y, r } with x, y its middle (square: a square of
 * side 2r, not a round). For the test. */
export function boxes(w, h) {
  const u = unitOf(h), out = [];
  const cx = w - HOME.right * u, cy = h - HOME.bottom * u;
  for (const [id, p] of Object.entries(ARC)) out.push({ id, x: cx - p.dx * u, y: cy - p.dy * u, r: (p.s / 2) * u });
  SLOTS.forEach((p, k) => out.push({ id: `slot${k + 1}`, x: cx - p.dx * u, y: cy - p.dy * u, r: (p.s / 2) * u }));
  const m = TOP;
  out.push({ id: 'mapMini', x: w - (m.side + m.mini / 2) * u, y: (m.pad + m.mini / 2) * u, r: (m.mini / 2) * u, square: true });     // (the corner map is a square: r is half its side)
  out.push({ id: 'autoBtn', x: w - (AUTO.right + m.auto / 2) * u, y: (AUTO.top + m.auto / 2) * u, r: (m.auto / 2) * u });
  out.push({ id: 'clock', x: w - (CLOCK.right + CLOCK.s / 2) * u, y: (CLOCK.top + CLOCK.s / 2) * u, r: (CLOCK.s / 2) * u });
  out.push({ id: 'critCam', x: w - (CRIT.right + CRIT.s / 2) * u, y: (AUTO.top + CRIT.top + CRIT.s / 2) * u, r: (CRIT.s / 2) * u });
  // The skull, beside Auto under the map (src/ui/lands.js; its place is hud.css's #vskull).
  out.push({ id: 'vskull', x: w - (2 + 15) * u, y: (m.pad + m.mini - 12 + 15) * u, r: 15 * u });
  // The dock, right to left from the map: the menu, the pack, the book, the journal, the view.
  ['bPause', 'bPack', 'bBook', 'bQuests', 'bView'].forEach((id, k) => {
    out.push({ id, x: w - (m.side + m.mini + m.pad + m.dock / 2 + k * (m.dock + m.gap)) * u, y: (m.pad + m.dock / 2) * u, r: (m.dock / 2) * u });
  });
  return out;
}

/** The table as the stylesheet's own numbers: what src/ui/hud.css reads as var(--t-...). (It carries the same numbers as
 * fall-backs, so the page is right before this has run: tests/touch-hud.test.mjs holds the two together.) */
export const VARS = {
  'home-r': HOME.right, 'home-b': HOME.bottom,
  pad: TOP.pad, side: TOP.side, medal: TOP.medal, bars: TOP.bars, mini: TOP.mini, dock: TOP.dock, gap: TOP.gap,
  auto: TOP.auto, 'auto-r': AUTO.right, crit: CRIT.s, 'crit-r': CRIT.right, 'crit-t': CRIT.top,
  'stick-l': LEFT.stick.left, 'stick-b': LEFT.stick.bottom, 'stick-s': LEFT.stick.s,
  'party-top': PARTY.top, 'party-play': PARTY.play, 'party-reach': PARTY.reach, 'party-call': PARTY.call,
};

/** Hands the page the table, and each button its place (--dx, --dy, --s). */
export function place(doc = document) {
  for (const [k, v] of Object.entries(VARS)) doc.documentElement.style.setProperty(`--t-${k}`, v);
  for (const [id, p] of Object.entries(ARC)) {
    const el = doc.getElementById(id);
    if (el) { el.style.setProperty('--dx', p.dx); el.style.setProperty('--dy', p.dy); el.style.setProperty('--s', p.s); }
  }
}
export function placeSlot(el, k) {
  const p = SLOTS[k];
  el.style.setProperty('--dx', p.dx); el.style.setProperty('--dy', p.dy); el.style.setProperty('--s', p.s);
}
