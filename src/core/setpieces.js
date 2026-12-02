// The land's set pieces: twenty lairs that aren't a handful of something to shoot, but a fight with one rule of its own
// that no other fight has. Each stands at a lair that was there already (src/core/tripo-monsters.js LAIRS, by `lair`), so
// nothing in the land moves for them. Both threads read this; the fights themselves are src/sim/setpieces.js, the page's
// part (the words, the pay) src/ui/wilds.js, and auto-play's src/ui/autowarrens.js (the sim tells it what a player who
// knew the rule would do: `order`).
//
// What every one of them holds to:
// - One rule, said in a sentence (`rule`), told as you come on it (`tell`: what to do, with a verb in it, not a riddle)
//   and again as it happens (`calls`); and the rule itself said again the first time not knowing it costs you.
// - The rule is how it's won well, never the only way it's won: not knowing it costs time and life, and nothing locks.
// - A gold ring under a monster means the same thing in all twenty: it's open, strike now.
// - Everything that hurts is a mark or a shot of sim.perils, so the party and auto-play read it as they read every other.
//
// name: the place's fight, as the page says it. lvl isn't here: it's the lair's own (LAIR_LEVEL).
// verb: what it asks of your hands, one word, no two alike (tests/setpieces.test.mjs holds them to that).
export const SETPIECES = [
  { key: 'lantern_child', lair: 'lost_children', name: 'The Lantern-Child', verb: 'first',
    rule: 'Kill the one that carries the light first: the rest see by it, and go blind without.',
    tell: 'One of them carries the light and keeps behind the others. Kill that one first: the rest go blind.',
    calls: { out: 'The light is out. They grope about, slow and blind.', flees: 'The one with the light runs from you. After it!' } },
  { key: 'powder_cache', lair: 'goblin_camp', name: 'The Powder Cache', verb: 'lure',
    rule: 'Stand on their powder till the fire-pot is in the air, then run: it blows them up, not you.',
    tell: 'Their powder is the ring in the middle of the camp. Stand on it till the fire-pot is thrown, then run.',
    calls: { thrown: 'The pot is in the air, and you are on the powder. Run!', lit: 'The powder is lit. Get clear!', blown: 'The cache goes up, and the camp with it.', wasted: 'The powder burned with none of them by it.' } },
  { key: 'little_choir', lair: 'dark_children_s', name: 'The Little Choir', verb: 'close',
    rule: 'When one sings, run to the singer: the only quiet place is at its feet.',
    tell: 'When one of them sings, run TO it. The song hurts everywhere but right beside the singer.',
    calls: { sings: 'One draws breath to sing. Run to the singer and stand beside it!', hoarse: 'It has sung itself hoarse. Strike it!', walks: 'Now the singer walks as it sings. Keep with it!' } },
  { key: 'millers_company', lair: 'mill_dolls', name: 'The Miller\'s Company', verb: 'look',
    rule: 'Hard as fired clay while they stand. Turn on one that is moving and it cracks.',
    tell: 'They only move when you are not looking, and stood still they are hard as clay. Turn on one as it creeps.',
    calls: { rings: 'Your spell rings off it. It was standing quite still.', caught: 'Caught mid-step: it cracks! Strike it!', creak: 'Something creaks behind you. Turn on it!', blinks: 'It could not hold still any longer.' } },
  { key: 'greymuzzle', lair: 'werewolf', name: 'Greymuzzle', verb: 'punish',
    rule: 'Spells barely bite while it runs. Step out of its pounce and strike it while it is winded.',
    tell: 'Your spells barely bite while it runs. Sidestep its pounce, and strike it while it lies winded.',
    calls: { winded: 'It bit the air and landed badly. Strike it now!', fed: 'It has your blood, and is the stronger for it.' } },
  { key: 'ring_of_horns', lair: 'goat_ring', name: 'The Ring of Horns', verb: 'redirect',
    rule: 'Spells slide off the Ram-Father. Stand between him and another goat, so its charge runs on into him.',
    tell: 'Spells slide off the big one. Stand between him and another goat, and step aside as it charges.',
    calls: { horns: 'Horn on horn! The Ram-Father reels. Strike him!', glance: 'Your spell slides off the Ram-Father. Make a goat ram him.', alone: 'None of his own left to butt. Sidestep his charge instead.', winded: 'He ran on into nothing, and stands blown.' } },
  { key: 'cairn_keeper', lair: 'cairn_keepers', name: 'The Keeper of the Cairns', verb: 'break',
    rule: 'When he chants, strike him three times before the ring fills, or he raises more dead.',
    tell: 'When he stops to chant, strike him three times before the ring at his feet fills.',
    calls: { chants: 'The Keeper chants. Three blows on him, quickly!', broken: 'The word breaks in his mouth. Strike him!', raised: 'The chant is finished. The cairns open.', twice: 'One! Twice more!', once: 'Two! Once more!' } },
  { key: 'cindermaw', lair: 'falls_drake', name: 'Cindermaw', verb: 'spend',
    rule: 'Too hot to hurt while it has fire in it. Its breath is short: stand just past its end, and it spends all three.',
    tell: 'Too hot to hurt. It breathes at anything near, but not far: stand at the very end of your reach, and it runs dry.',
    calls: { two: 'Two breaths left in it.', one: 'One breath left in it.', spent: 'It has no fire left. Its scales go dull: strike!', fed: 'It burned you, and that breath is not spent. Stand further back.', stoked: 'The fire is back in it. Three breaths.' } },
  { key: 'stragglers_fever', lair: 'thorn_stragglers', name: 'The Stragglers\' Fever', verb: 'tag',
    rule: 'When the fever is on you, run one of them down and touch it: the fever is theirs again, and worse.',
    tell: 'They will cough a fever onto you. When they do, chase one down and touch it to give it back.',
    calls: { yours: 'The fever is on you. They back away: run one down and touch it!', given: 'You gave it back. It burns in them worse.', hurry: 'The fever is rising. Touch one of them, quickly!', burst: 'The fever broke in you.' } },
  { key: 'drowned_bride', lair: 'sallow_drowned', name: 'The Drowned Bride', verb: 'outrun',
    rule: 'In the lake nothing bites her. When she reaches for you, be out of her reach: it drags her ashore.',
    tell: 'Nothing bites her in the lake. When she reaches for you, run back out of her reach: it hauls her ashore.',
    calls: { reaches: 'The Bride reaches for you. Back, out of her reach!', pulled: 'She has you by the ankle, and drags you to the water.', stranded: 'She caught nothing, and it hauled her up the shore. Strike!', comes: 'The Bride comes up the shore for you herself.', cold: 'The lake is theirs. Get out of the water!' } },
  { key: 'wayhouse_dead', lair: 'wayhouse_dead', name: 'The Wayhouse Dead', verb: 'finish',
    rule: 'What falls here gets up again. Strike it three times as it lies there, or once with fire.',
    tell: 'What falls here gets up again. Strike a fallen one three times where it lies, or once with fire.',
    calls: { falls: 'It is down, not dead. Finish it where it lies!', rises: 'It is up again, and angrier.', ash: 'Finished: that one stays down.', spent: 'He has no more raisings in him.', guarded: 'His dead stand between: your spells barely reach him.' } },
  { key: 'shared_grave', lair: 'barrow_lords', name: 'The Two Who Share a Grave', verb: 'together',
    rule: 'Kill one and he only kneels. Wear both down, then kill them within a breath of each other.',
    tell: 'Neither lord will die without the other. Wear both of them down, then kill them one after the other.',
    calls: { kneels: 'He kneels, and does not die. The other, quickly!', rises: 'He is up again. Wear them both down first.', both: 'Both of them, in one breath. The grave has them.' } },
  { key: 'toll_taker', lair: 'toll_ambush', name: 'The Toll-Taker', verb: 'withhold',
    rule: 'While his hand is out, every blow you give him comes back on you. Give him nothing.',
    tell: 'When he holds out his hand, do not strike HIM till he lowers it: every blow comes back on you.',
    calls: { hand: 'His hand is out. Do not strike HIM for three seconds!', paid: 'He gives your blow back to you.', short: 'You gave him nothing. He stands there cheated: strike!' } },
  { key: 'blind_bat', lair: 'rust_bat', name: 'The Blind Bat', verb: 'still',
    rule: 'It finds you by its shriek. Stand still and cast nothing as the sound goes over you.',
    tell: 'It has no eyes. When it shrieks, stand still and cast nothing till the ring of sound has gone over you.',
    calls: { shriek: 'It shrieks. Stand still! Not a step, not a spell!', lost: 'It has lost you, and comes down to listen. Strike!', heard: 'It heard you move.' } },
  { key: 'moor_walker', lair: 'moor_golem', name: 'The Moor-Walker', verb: 'leap',
    rule: 'Spells barely mark it. It stamps and a ring runs out: jump the ring and it staggers.',
    tell: 'Spells barely mark it. When it stamps, a ring runs out along the ground: jump the ring and it staggers.',
    calls: { stagger: 'You jumped it. The Moor-Walker staggers: strike!', twice: 'It stamps twice now. Jump both rings.', felt: 'The ring caught you. Jump it next time.' } },
  { key: 'fungal_mother', lair: 'fungal_brood', name: 'The Fungal Mother', verb: 'away',
    rule: 'Her brood guards and feeds her inside her ring. Lead them out of it before you kill them.',
    tell: 'Whatever of her brood dies inside her ring, she eats. Lead them out of the ring, then kill them.',
    calls: { feeds: 'It died in her ring. She eats it, and mends.', starved: 'It died out of her reach. She reels, cheated: strike her!', births: 'She drops more of them.', guarded: 'Her brood is about her: your spells barely reach her.' } },
  { key: 'sitters', lair: 'gallows_demons', name: 'The Three Who Sway', verb: 'odd',
    rule: 'Two of the three are not there. They sway together: strike the one that sways the other way.',
    tell: 'Three sway before you, and two are not there. Strike the one that sways the other way from the rest.',
    calls: { shade: 'That one was never there. It answers with fire.', real: 'That one bleeds. Strike it!', shuffle: 'They sit again, somewhere else. Find the one out of step.' } },
  { key: 'maiden_coven', lair: 'maiden_coven', name: 'The Maiden Coven', verb: 'switch',
    rule: 'One ward between three, and it jumps away from whoever you hurt. Strike the one with the gold ring.',
    tell: 'They share one ward. Strike whichever has the gold ring under her: hurt her and it jumps to another.',
    calls: { passes: 'The ward jumps. Find the gold ring.', slides: 'Your spell slides off her ward.', two: 'Two left: the ward has only one way to go.', last: 'The last of them has no ward at all.', answers: 'She turns your wasted spells back on you.' } },
  { key: 'lancers_line', lair: 'waste_lancers', name: 'The Lancers\' Line', verb: 'flank',
    rule: 'Their shields stop everything from the front, and they turn slowly. Walk round behind one.',
    tell: 'Shields stop everything in front. They turn slowly: walk round behind one, and the gold ring shows.',
    calls: { front: 'Your spell breaks on the shield. Get round behind him.', back: 'In the back: that told.', lances: 'Lances down! Step aside, and he runs past you.' } },
  { key: 'old_gulper', lair: 'fen_worm', name: 'Old Gulper', verb: 'bait',
    rule: 'Under the mud it comes up where your last spell landed. Throw one away from you.',
    tell: 'When it dives, throw a spell at the ground away from you: it comes up where the spell landed.',
    calls: { under: 'It has gone under. Throw a spell somewhere you are not!', gape: 'It came up on nothing, and gapes. Strike!', found: 'It heard no spell, and found you by your feet.', heard: 'It heard that land. Keep clear of the ring.' } },
];

export const setByKey = (key) => SETPIECES.find((s) => s.key === key) || null;
export const setByLair = (lair) => SETPIECES.find((s) => s.lair === lair) || null;
// (The calls cross to the page by their place in this list: src/core/wilds.js WILD.SET_CALL. RULE_CALL: not a call but
// the rule itself, said again when not knowing it has just cost you.)
export const setCalls = (S) => Object.keys(S.calls);
export const RULE_CALL = 255;

// Who they are: bigger copies of the land's own bodies with a name (as the Warrens' bosses are: VARIANTS in
// src/core/tripo-monsters.js, where these are added). No body is new, so nothing more is loaded at the start.
export const SET_VARIANTS = {
  sp_ramfather: { src: 'goatman_black', height: 2.8, name: 'THE RAM-FATHER' },
  sp_greymuzzle: { src: 'werewolf_brown', height: 2.5, name: 'GREYMUZZLE' },
  sp_cindermaw: { src: 'dragonling_black', height: 2.1, name: 'CINDERMAW' },
  sp_keeper: { src: 'necromancer_2', height: 2.2, name: 'THE KEEPER OF THE CAIRNS' },
  sp_bride: { src: 'possessed_woman_2', height: 2.3, name: 'THE DROWNED BRIDE' },
  sp_tolltaker: { src: 'mannequin_2', alt: 'mannequin_1', height: 2.6, name: 'THE TOLL-TAKER' },
  sp_feverknight: { src: 'plague_knight_black', height: 2.5, name: 'THE FEVER-BEARER' },
  sp_wayhouse: { src: 'necromancer_f1', height: 2.1, name: 'THE WAYHOUSE KEEPER' },
  sp_gravelord_a: { src: 'necromancer_lord', height: 2.3, name: 'LORD HASK OF THE BARROW' },
  sp_gravelord_b: { src: 'necromancer_lord_2', height: 2.3, name: 'LORD ORME OF THE BARROW' },
  sp_blindbat: { src: 'werebat', height: 3.1, name: 'THE BLIND BAT' },
  sp_moorwalker: { src: 'bone_golem', height: 4.4, name: 'THE MOOR-WALKER' },
  sp_fungalmother: { src: 'flesh_spider_demon', height: 3.4, name: 'THE FUNGAL MOTHER' },
  sp_gulper: { src: 'worm_1', height: 5.2, name: 'OLD GULPER' },
};

// What each set piece changes of its lair: who stands there (boss first; `all`, every body by name, one of each, in
// place of the lair's draw), and that their kinds' own tricks are off (the fight calls the moves itself). A lair's
// quests count kills there, so nobody's left with fewer bodies than a quest asks for (tests/setpieces.test.mjs).
export const SET_LAIRS = {
  lost_children: { n: 4, tricks: false },
  goblin_camp: { n: 4, tricks: false },
  dark_children_s: { n: 3, tricks: false },
  mill_dolls: { n: 3, tricks: false },
  werewolf: { boss: ['sp_greymuzzle'], n: 0, tricks: false },
  goat_ring: { boss: ['sp_ramfather'], n: 2, tricks: false },
  cairn_keepers: { boss: ['sp_keeper'], n: 3, tricks: false },
  falls_drake: { boss: ['sp_cindermaw'], n: 2, tricks: false },
  thorn_stragglers: { boss: ['sp_feverknight'], n: 3, tricks: false },
  sallow_drowned: { boss: ['sp_bride'], n: 4, tricks: false },
  wayhouse_dead: { boss: ['sp_wayhouse'], n: 3, tricks: false },
  barrow_lords: { all: ['sp_gravelord_a', 'sp_gravelord_b', 'zombie_boy_1', 'zombie_girl_1', 'zombie_boy_2'], tricks: true },
  toll_ambush: { boss: ['sp_tolltaker'], n: 4, tricks: false },
  rust_bat: { boss: ['sp_blindbat'], n: 2, tricks: false },
  moor_golem: { boss: ['sp_moorwalker'], n: 2, tricks: false },
  fungal_brood: { boss: ['sp_fungalmother'], n: 4, tricks: false },
  // (Three, where two stood: the fight wants two that aren't there and one that is.)
  gallows_demons: { n: 3, tricks: false },
  maiden_coven: { n: 3, tricks: false },
  waste_lancers: { n: 3, tricks: false },
  fen_worm: { boss: ['sp_gulper'], n: 0, tricks: false },
};
