// Your first visit to City State Phobos, in the first quarter of an hour (docs/FIRST-VISIT.md): their workings, as
// src/folk/quests.js RULES (spread into it); every word of them is in src/folk/lines/first-visit.js.
//
// A single trip across the drawbridge. Wenna sends you to Fennick, who gives all three
// yards together. She pays for the cleared yards and opens the candle door home.
export const FIRST_VISIT_RULES = {
  // (due: or once that flag's set, Bram's errand or no: DOOR_DUE.)
  the_door_east: { needs: 'bed_and_bell', due: 'door_due', door: 'sill', steps: [{ talk: 'fv_wenna', say: 'Lisandra sent me. Through a door of candles.', end: true }], gold: 30, xp: 60 },
  // The two retired outdoor hunts' 190 XP now come from reaching Fennick, before the fights.
  fv_the_way_down: { needs: 'the_door_east', steps: [{ visit: ['ph:barbican', 'ph:market'] }, { talk: 'ph_penny', say: 'Wenna at the Drawbridge Gate says her lamps are lit.', end: true }], gold: 40, xp: 290, item: 'staff', named: "Wenna's Lamp-Iron", seed: 0xf1a5e },
  fv_toll_runners: { needs: 'fv_the_way_down', steps: [{ kill: 'lair:ph_toll_runners', n: 5 }, { talk: 'fv_wenna', say: "Fennick's toll-runners off the Barbican are dead.", end: true }], gold: 30, xp: 50 },
  fv_chain_thieves: { needs: 'fv_the_way_down', steps: [{ kill: 'lair:ph_chain_thieves', n: 5 }, { talk: 'fv_wenna', say: 'The yard behind Chainmarket is clear, for Fennick.', end: true }], gold: 30, xp: 50 },
  fv_gutter_nest: { needs: 'fv_the_way_down', steps: [{ kill: 'lair:ph_gutter_nest', n: 4 }, { talk: 'fv_wenna', say: "Nothing's coming up the Rookeries' drain now.", end: true }], gold: 35, xp: 60 },
  // One return to Wenna for all three payments and the way home.
  fv_home: { needs: ['fv_toll_runners', 'fv_chain_thieves', 'fv_gutter_nest'], door: 'home', steps: [{ talk: 'lisandra', say: "I've seen his city. Wenna says the lamps are lit.", end: true }], gold: 60, xp: 80, item: 'scroll' },
};
// The order of the yards is a loop from Fennick back to the gate.
export const FIRST_VISIT_LEVELS = [
  ['the_door_east', 1], ['fv_the_way_down', 1], ['fv_chain_thieves', 3], ['fv_gutter_nest', 4], ['fv_toll_runners', 3], ['fv_home', 1],
];
// Lisandra's door is offered after Bram's errand, or at twelve minutes played whatever that errand has come to (the 'door_due'
// flag, set by src/main.js), so the first visit comes inside the game's first quarter hour however the evening's gone. A run
// came to Silas while he sat upstairs in the inn and waited on him till morning, and came to the door at eighteen minutes.
export const DOOR_DUE = 720;
// Wenna's, in the order she gives them (auto-play keeps to them while it's out there: src/ui/autobrain.js).
export const FIRST_VISIT = FIRST_VISIT_LEVELS.map(([id]) => id);
// Beside the last lamp before the drawbridge. Face Wenna, with the gate behind her.
export const WENNA_POST = [9264, 7];
export const SILL_DOOR = { x: WENNA_POST[0] - 5, z: WENNA_POST[1] + 1, yaw: Math.atan2(5, -1) };
// What you say to go through it (src/ui/folk.js; auto-play says it too, src/ui/autobrain.js).
export const DOOR_STEP = 'Step through.';
