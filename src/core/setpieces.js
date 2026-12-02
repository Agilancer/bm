// The land's set pieces: twenty lairs that aren't a handful of something to shoot, but a fight with one rule of its own
// that no other fight has. Each stands at a lair that was there already (src/core/tripo-monsters.js LAIRS, by `lair`), so
// nothing in the land moves for them. Both threads read this; the fights themselves are src/sim/setpieces.js, the page's
// part (the words, the pay) src/ui/wilds.js, and auto-play's src/ui/autowarrens.js (the sim tells it what a player who
// knew the rule would do: `order`).
//
// What every one of them holds to:
// - One rule, said in a sentence (`rule`), told as you come on it (`tell`) and again as it happens (`calls`).
// - The rule is how it's won well, never the only way it's won: not knowing it costs time and life, and nothing locks.
// - A gold ring under a monster means the same thing in all twenty: it's open, strike now.
// - Everything that hurts is a mark or a shot of sim.perils, so the party and auto-play read it as they read every other.
//
// name: the place's fight, as the page says it. lvl isn't here: it's the lair's own (LAIR_LEVEL).
// verb: what it asks of your hands, one word, no two alike (tests/setpieces.test.mjs holds them to that).
export const SETPIECES = [
  { key: 'lantern_child', lair: 'lost_children', name: 'The Lantern-Child', verb: 'first',
    rule: 'Put out the one that carries the light and the rest can\'t find you.',
    tell: 'One of them carries a light, and keeps behind the others. They see by it.',
    calls: { out: 'The light is out. They grope for you.', flees: 'The one with the light runs from you.' } },
  { key: 'powder_cache', lair: 'goblin_camp', name: 'The Powder Cache', verb: 'lure',
    rule: 'Stand on their powder when the fire-pot is thrown, and be gone when it lands.',
    tell: 'They keep their powder in the middle of the camp, and one of them throws fire.',
    calls: { lit: 'The powder is lit. Run!', blown: 'The cache goes up, and the camp with it.', wasted: 'The powder burned with nobody by it.' } },
  { key: 'little_choir', lair: 'dark_children_s', name: 'The Little Choir', verb: 'close',
    rule: 'When one sings, the only quiet is right beside it.',
    tell: 'They sing in turn. Where the song is loudest there is one still place: at the singer\'s feet.',
    calls: { sings: 'One of them draws breath to sing. To its feet!', hoarse: 'It has sung itself hoarse.', walks: 'Now the singer walks as it sings.' } },
  { key: 'millers_company', lair: 'mill_dolls', name: 'The Miller\'s Company', verb: 'look',
    rule: 'They harden while you watch them. Look away, let one come, and catch it mid-step.',
    tell: 'They only move when you aren\'t looking, and while you look they are hard as fired clay.',
    calls: { rings: 'Your spell rings off it. It was standing quite still.', caught: 'Caught mid-step: it cracks!', creak: 'Something creaks behind you.' } },
  { key: 'greymuzzle', lair: 'werewolf', name: 'Greymuzzle', verb: 'punish',
    rule: 'Too quick to hurt while it runs. Step out of its pounce and it lands winded.',
    tell: 'It is too quick for your spells to bite. It has to land somewhere.',
    calls: { winded: 'It bit the air and landed badly. Now!', fed: 'It has your blood, and is the stronger for it.' } },
  { key: 'ring_of_horns', lair: 'goat_ring', name: 'The Ring of Horns', verb: 'redirect',
    rule: 'The Ram-Father\'s hide turns spells. Stand so one of his own rams him.',
    tell: 'Your spells slide off the big one. But they put their heads down for anything, and each other is harder than you are.',
    calls: { horns: 'Horn on horn! The Ram-Father reels.', glance: 'Your spell slides off the Ram-Father\'s hide.', alone: 'None of his own left to butt: the Ram-Father goes wild.' } },
  { key: 'cairn_keeper', lair: 'cairn_keepers', name: 'The Keeper of the Cairns', verb: 'break',
    rule: 'When he chants, hit him hard and at once, or the cairns give up more of their dead.',
    tell: 'He stops to chant over the cairns. A word broken in the mouth raises nothing.',
    calls: { chants: 'The Keeper begins to chant. Break it!', broken: 'The word breaks in his mouth.', raised: 'The cairns open. More of them.' } },
  { key: 'cindermaw', lair: 'falls_drake', name: 'Cindermaw', verb: 'spend',
    rule: 'Its scales are too hot to hurt while it has fire in it. It has three breaths: stand close enough to draw them, and be out of each.',
    tell: 'The heat off its scales eats your spells. It can only hold so much fire, and it can\'t help spending it on whatever stands close.',
    calls: { two: 'Two breaths left in it.', one: 'One breath left in it.', spent: 'It has no fire left. Its scales go dull: now!', fed: 'It burned you, and is stoked again.', stoked: 'The fire is back in it.' } },
  { key: 'stragglers_fever', lair: 'thorn_stragglers', name: 'The Stragglers\' Fever', verb: 'tag',
    rule: 'When the fever is on you, run one of them down and give it back.',
    tell: 'They carry a fever and will give it to you. It goes by touch, and it goes both ways.',
    calls: { yours: 'The fever is on you. They back away: catch one!', given: 'You gave it back. It burns in them worse.', burst: 'The fever broke in you.' } },
  { key: 'drowned_bride', lair: 'sallow_drowned', name: 'The Drowned Bride', verb: 'ground',
    rule: 'In the water they mend and nothing bites them. Stay up the shore and make them come to you.',
    tell: 'The lake is theirs: in it they mend as fast as you hurt them. They dry quickly.',
    calls: { pulled: 'She has you by the ankle. Out of the water!', dry: 'It is drying out: now!', comes: 'The Bride comes up the shore for you herself.' } },
  { key: 'wayhouse_dead', lair: 'wayhouse_dead', name: 'The Wayhouse Dead', verb: 'burn',
    rule: 'What he raises gets up again unless fire finishes it.',
    tell: 'What falls here doesn\'t stay down. Only what is burned stays down.',
    calls: { rises: 'It gets up again, and angrier. Fire keeps them down.', ash: 'Burned: that one stays down.', spent: 'He has no more raisings in him.' } },
  { key: 'shared_grave', lair: 'barrow_lords', name: 'The Two Who Share a Grave', verb: 'together',
    rule: 'Kill one and he only kneels. They die within a breath of each other or not at all.',
    tell: 'Two lords and one grave between them: neither will lie in it without the other.',
    calls: { kneels: 'He kneels, and does not die. The other, quickly!', rises: 'He is up again. Wear them both down first.', both: 'Both of them, in one breath. The grave has them.' } },
  { key: 'toll_taker', lair: 'toll_ambush', name: 'The Toll-Taker', verb: 'withhold',
    rule: 'When his hand is out, whatever you give him he gives back. Give him nothing.',
    tell: 'He takes a toll on everything, and pays back in kind. When his hand is out, keep yours to yourself.',
    calls: { hand: 'The Toll-Taker holds out his hand. Give him nothing!', paid: 'He gives it back to you, with interest.', short: 'Short-changed! He stands there with his hand out.' } },
  { key: 'blind_bat', lair: 'rust_bat', name: 'The Blind Bat', verb: 'still',
    rule: 'It finds you by its shriek. Be still and silent as the sound goes over you.',
    tell: 'It has no eyes. It shrieks, and listens for what moves.',
    calls: { shriek: 'It shrieks. Not a step, not a spell!', lost: 'It has lost you, and comes down to listen.', heard: 'It heard you.' } },
  { key: 'moor_walker', lair: 'moor_golem', name: 'The Moor-Walker', verb: 'leap',
    rule: 'It stamps, and stands on what the ground gives back. Leap the ring and it gets nothing.',
    tell: 'Bone on bone: nothing gets between. It stamps to feel where you are.',
    calls: { stagger: 'The moor gave it nothing back. It staggers!', twice: 'It stamps twice now.', felt: 'It felt you.' } },
  { key: 'fungal_mother', lair: 'fungal_brood', name: 'The Fungal Mother', verb: 'away',
    rule: 'What dies near her feeds her. Draw her brood off before you kill them.',
    tell: 'She eats her dead. Nothing that falls beside her is wasted.',
    calls: { feeds: 'She feeds on it, and swells.', starved: 'It died out of her reach. She gets nothing.', births: 'She drops more of them.' } },
  { key: 'sitters', lair: 'crown_sitters', name: 'The Sitters', verb: 'watch',
    rule: 'Two of the three are not there. Watch them: the real one cannot keep quite still.',
    tell: 'Three sit here, and two of them are not there. Stone keeps still when it is watched. One of these can\'t.',
    calls: { shade: 'That one was never there. It answers.', real: 'That one bleeds.', shuffle: 'They are somewhere else. Look again.' } },
  { key: 'maiden_coven', lair: 'maiden_coven', name: 'The Maiden Coven', verb: 'switch',
    rule: 'One ward between three of them, handed round. Strike whichever stands bare.',
    tell: 'They have one ward between them and pass it hand to hand. One of them is always without.',
    calls: { passes: 'The ward passes on.', slides: 'Your spell slides off her ward.', two: 'Two left: it passes faster.', last: 'The last of them has no one to pass it to.' } },
  { key: 'lancers_line', lair: 'waste_lancers', name: 'The Lancers\' Line', verb: 'flank',
    rule: 'Nothing gets through their shields from the front, and they turn slowly. Get behind them.',
    tell: 'Shields to the front, and nothing passes them. They are slow to turn.',
    calls: { front: 'Your spell breaks on the shield.', back: 'In the back: that told.', lances: 'Lances down!' } },
  { key: 'old_gulper', lair: 'fen_worm', name: 'Old Gulper', verb: 'bait',
    rule: 'Under the mud it comes for the last spell it heard. Throw one, and be somewhere else.',
    tell: 'Under the mud it can\'t see you. It comes up where it last heard a spell.',
    calls: { under: 'It has gone under. It is listening.', gape: 'It came up on nothing, and gapes. Now!', found: 'It found you by your feet.', heard: 'It heard that.' } },
];

export const setByKey = (key) => SETPIECES.find((s) => s.key === key) || null;
export const setByLair = (lair) => SETPIECES.find((s) => s.lair === lair) || null;
// (The calls cross to the page by their place in this list: src/core/wilds.js WILD.SET_CALL.)
export const setCalls = (S) => Object.keys(S.calls);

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
  crown_sitters: { n: 3, tricks: false },
  maiden_coven: { n: 3, tricks: true },
  waste_lancers: { n: 3, tricks: false },
  fen_worm: { boss: ['sp_gulper'], n: 0, tricks: false },
};
