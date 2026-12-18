// Phobos's street crowd who give a quest, or are gone to for one (src/folk/lines/quests.js givers, the talk steps of
// src/folk/quests.js RULES). A phone keeps only the first few of the crowd about the streets (crowdCap: src/folk/brain.js,
// src/gfx/folk.js), and these are mostly far down the list: on a phone they never stood up, and their quests could be
// neither taken nor finished, auto-play going to their district and back for ever. So these come up past the cap, but
// only in their own district, while you're in it: a district has seven of them at most, so what a phone holds stays bounded.
// (tests/phobos-crowd.test.mjs says if this list has fallen out of step with the quests.)
import { PHOBOS } from '../core/phobos-data.js';

export const QUEST_CROWD = new Set([
  'ph_adze', 'ph_barge', 'ph_beak', 'ph_binder', 'ph_bolt', 'ph_brann', 'ph_cart', 'ph_cleaver', 'ph_clerk', 'ph_curry', 'ph_dowager',
  'ph_eel', 'ph_flask', 'ph_flay', 'ph_fletch', 'ph_flop', 'ph_fop', 'ph_gall2', 'ph_garrow', 'ph_glassb', 'ph_glove', 'ph_heave',
  'ph_hettie', 'ph_keys', 'ph_knave', 'ph_lady', 'ph_mag', 'ph_mail', 'ph_major', 'ph_nettle', 'ph_oar', 'ph_orrery', 'ph_ostler',
  'ph_pawn', 'ph_pie', 'ph_pilgrim', 'ph_relic', 'ph_rind', 'ph_salt', 'ph_sexton', 'ph_shoe', 'ph_sift', 'ph_silk', 'ph_soot',
  'ph_stew', 'ph_tap', 'ph_tide', 'ph_toll', 'ph_tutor', 'ph_wake', 'ph_wash', 'ph_woad', 'ph_wren',
]);

const DISTRICT = Object.fromEntries(PHOBOS.districts.map((d) => [d.key, d]));
// How far past its edge a district still counts as the one you're in: up as you come into it. And let go of (the
// renderer's body for them) once you're LET_GO past it, so walking its edge doesn't load and unload them over and over.
export const QUEST_PAD = 60, QUEST_LET_GO = 260;

/** Whether p (a crowd person) is one of these, and you, at (px, pz), are in their district, pad metres past its edge at most. */
export function questUp(p, px, pz, pad = QUEST_PAD) {
  if (!p || !QUEST_CROWD.has(p.id)) return false;
  const d = DISTRICT[p.area];
  return !!d && Math.hypot(px - d.x, pz - d.z) < d.r + pad;
}
