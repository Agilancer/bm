// Experience and levels. A kill pays by what it was; each level makes every spell bite harder and deepens your life, and
// your mana a very little: a deep or a quick well of mana is a matter of what you wear (src/sim/spells.js MAX_MANA).
// It's kept in the pack's save, and worked out on the render thread: the sim only gets what it comes to (writeWeapon).

// (Two hundred: every level's spell power, life and mana, and a point for the six trees and one for each of your party's.)
export const MAX_LEVEL = 200;

// By the kind the sim reports for a kill: 0 the black knight, 1 the silver knight, 2 a crab, 3 the Gravehart, 4 the Hydra, 5 a zombie, 6 the ogre, 7 a caster, 8 a champion.
// (20 and 21: the hoard of one of the Warrens' bosses, and of their dragon: src/sim/dungeon.js. A boss is the end of a long
// way down, and pays like it: more than a champion of the land's, and the dragon near enough a level of the middle game.)
export const XP_OF = { 0: 600, 1: 180, 2: 80, 3: 900, 4: 1200, 5: 14, 6: 70, 7: 45, 8: 110, 9: 16, 20: 650, 21: 1400 };

// The experience the start of a level takes, in all. A level is about half as long again as the one before it, early on.
export const xpFor = (level) => (level <= 1 ? 0 : Math.round(90 * (level - 1) ** 1.75));

export const levelPerks = (level) => {
  const n = Math.max(level, 1) - 1;
  return { power: 1 + n * 0.07, life: n * 8, mana: n, regen: 1 };
};

// Adds to the pack's total. Returns whether that was a new level.
export function stepXp(pack, amount) {
  pack.xp += amount;
  let up = false;
  while (pack.level < MAX_LEVEL && pack.xp >= xpFor(pack.level + 1)) { pack.level++; up = true; }
  return up;
}
