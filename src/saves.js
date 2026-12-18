// Saved games: ten slots, and the game as it was last played (Continue), in localStorage under velscour.* so they
// never meet Bellmourn's saves on a shared host.
//
// A save is a set of named parts, each written and read by the system it belongs to:
//
//   { v: SAVE_VERSION, at, summary: [lines for the slot list], card: {...}, parts: { player: {...}, stats: {...}, ... } }
//
// Among them (main.js): `player`, where you stand and which way you face, `stats`, the time played, `pack`, what you carry
// and have on, and `spells`, your bar and what you've learned in the six trees. Quests and the world's own state come in later as parts of their own, with addPart. A part
// missing from a save (one made before the part existed) is loaded with null, and starts as in a new game. When a
// part's shape changes, raise SAVE_VERSION and add a step to MIGRATIONS that brings the older saves up to it.
//
// A save also says where the church stood when it was made (`church`, CHURCH_X and CHURCH_Z: src/core/church.js). If it's
// been moved since, and the save has you inside it, in the cathedral or anywhere under it, you go with it, to the same spot.

import { CHURCH_X, CHURCH_Z, inChurchFrame } from './core/church.js';

export const SAVE_VERSION = 3;
export const SLOT_COUNT = 10;

// version -> (save) => the save at the next version.
const MIGRATIONS = {
  // Version 1 saves were made with the church where it was first built, on the edge of the town.
  1: (d) => { d.church = [0, 0]; d.v = 2; return d; },
  // Version 2 saves were made when every spell was known from the start. The six trees came with version 3: such a save keeps
  // its level and its bar, knows the six first spells, and has every point its level has earned to spend (src/ui/spellbar.js load).
  2: (d) => { if (d.parts.spells) { delete d.parts.spells.known; d.parts.spells.skills = null; } d.v = 3; return d; },
};

const parts = new Map();
let cardOf = null;

/** A part of every save. save() -> data (or a promise of it); load(data or null, whole save); summary(data) -> a line
 * for the slot list, or nothing. Parts load in the order they were added. */
export function addPart(name, part) { parts.set(name, part); }

/** What a save's card in the Save and Load windows shows (src/title.js renderSlots): fn() -> { name, level, where, quest,
 * played, thumb } (thumb: a small picture of the game as it was, a data: URL), or null. Kept beside the parts, not one of them. */
export function setCard(fn) { cardOf = fn; }

/** Everything there is to save, now. */
export async function capture() {
  const out = { v: SAVE_VERSION, church: [CHURCH_X, CHURCH_Z], parts: {} };
  for (const [name, p] of parts) out.parts[name] = await p.save();
  out.summary = [...parts].map(([name, p]) => p.summary?.(out.parts[name])).filter(Boolean);
  try { out.card = (await cardOf?.()) || null; } catch (e) { console.warn('save card', e); out.card = null; }
  return out;
}

/** Puts a save back, part by part. Throws on a save this version can't read. */
export async function restore(data) {
  const d = withChurch(migrate(structuredClone(data)));
  for (const [name, p] of parts) await p.load(d.parts[name] ?? null, d);
}

// Where you stood, moved with the church if you were in it and it's stood somewhere else since.
function withChurch(d) {
  const [ox, oz] = Array.isArray(d.church) ? d.church : [CHURCH_X, CHURCH_Z], p = d.parts.player;
  if ((ox !== CHURCH_X || oz !== CHURCH_Z) && p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z) && inChurchFrame(p.x - ox, p.y, p.z - oz)) {
    p.x += CHURCH_X - ox; p.z += CHURCH_Z - oz;
  }
  d.church = [CHURCH_X, CHURCH_Z];
  return d;
}

function migrate(d) {
  if (!d || typeof d.v !== 'number' || !d.parts) throw new Error('This save can\'t be read.');
  if (d.v > SAVE_VERSION) throw new Error('This save is from a newer version of the game.');
  while (d.v < SAVE_VERSION) {
    const step = MIGRATIONS[d.v];
    if (!step) throw new Error(`Saves from version ${d.v} can't be read any more.`);
    d = step(d);
  }
  return d;
}

// ---- where they're kept ----------------------------------------------------------------------------------------

const SAVE_PREFIX = new URLSearchParams(location.search).has('opening') ? 'velscour.opening' : 'velscour';
const SLOT_KEY = (i) => `${SAVE_PREFIX}.save.${i}`;
const AUTO_KEY = `${SAVE_PREFIX}.autosave`;
const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
// (Only what could be a save: an object with a time it was made. Anything else in the key, cut short or not ours, is none.)
const parse = (k) => {
  try {
    const d = JSON.parse(get(k) || 'null');
    return d && typeof d === 'object' && !Array.isArray(d) && Number.isFinite(d.at) ? d : null;
  } catch { return null; }
};
// (Storage full: tried again without the card's picture, the biggest thing in a save and the one it can do without.)
const put = (k, data) => {
  const write = (d) => localStorage.setItem(k, JSON.stringify({ ...d, at: Date.now() }));
  try { write(data); return true; } catch (e) {
    if (data?.card?.thumb) {
      try { write({ ...data, card: { ...data.card, thumb: null } }); console.warn('save: written without its picture, storage is full'); return true; } catch { /* still full */ }
    }
    console.warn('save', e);
    return false;
  }
};
const del = (k) => { try { localStorage.removeItem(k); } catch { /* no storage */ } };

export const saves = {
  read: (i) => parse(SLOT_KEY(i)),
  write: (i, data) => put(SLOT_KEY(i), data),
  clear: (i) => del(SLOT_KEY(i)),
  any() { for (let i = 1; i <= SLOT_COUNT; i++) if (this.read(i)) return true; return false; },
  auto: () => parse(AUTO_KEY),
  writeAuto: (data) => put(AUTO_KEY, data),
  clearAuto: () => del(AUTO_KEY),
  // The newest game there is: the one kept as it was played, or a slot saved after it.
  newest() {
    let best = this.auto();
    for (let i = 1; i <= SLOT_COUNT; i++) { const d = this.read(i); if (d && (!best || d.at > best.at)) best = d; }
    return best;
  },
};
