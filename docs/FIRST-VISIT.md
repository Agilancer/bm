# The first visit to Phobos

Lisandra opens the door of candles after Bram's errand or twelve minutes of play. You and your party arrive
five metres from Wenna Coyle, facing her with the Drawbridge Gate behind her. The first crossing sets the clock
to eight in the morning and wakes the Sill's fast-travel seal.

## How it runs

| Quest | Giver | What to do | Reward |
|---|---|---|---|
| A Door in the East (`the_door_east`) | Lisandra | Step through the candle door and talk to Wenna by the drawbridge. | 30 g, 60 XP |
| Through the Drawbridge Gate (`fv_the_way_down`) | Wenna | Cross the bridge, visit the Barbican and Chainmarket, then find Fennick in the Cinder Quarter. | 40 g, 290 XP, Wenna's Lamp-Iron |
| The Chain-Thieves (`fv_chain_thieves`) | Fennick | Kill five chain-thieves behind Chainmarket. | 30 g, 50 XP |
| Under the Rookeries (`fv_gutter_nest`) | Fennick | Kill four gutter spiders by the West Drains. | 35 g, 60 XP |
| The Toll's Runners (`fv_toll_runners`) | Fennick | Kill five toll-runners near the Barbican. | 30 g, 50 XP |
| The Candle Door (`fv_home`) | Wenna | Report all three yards to Wenna, take the door home and speak to Lisandra. | 60 g, 80 XP, a scroll |

The three yards contain level 3–4 enemies away from the high-level haunts. Fennick offers all three jobs
together. The two outdoor hunts' 190 XP and the old Redoubt staff now come from meeting Fennick, before
the fighting starts. The Sill, its lairs and the Redoubt remain open for exploration. Loading an older save
removes retired errands from the journal and tracker and preserves city progress and earned items.

The rules live in `src/folk/first-visit.js` and the dialogue in `src/folk/lines/first-visit.js`.

If you end up on the wrong side of the door, Lisandra and Wenna each offer it again while their quest is open (`root()`).

**Within the first fifteen minutes.** Bram's errand ends with a night at the Tolling Bell. Then everything sends you to
Lisandra:

- Bram's last line says she was in asking after you.
- You wake to "Lisandra has a door to show you".
- The gold trail goes to her (`follow: 'door'` in `src/folk/quests.js`, set when `bed_and_bell` is done, until the door is taken).
- (Her own lines are recorded in her voice, `assets/voice`, so they're left as they are.)

If Bram's errand still isn't done twelve minutes into the game (`DOOR_DUE` in `src/folk/first-visit.js`, 720 s of
play time, counted by `played` in `src/main.js`), the flag `door_due` is set. Lisandra then offers the door anyway, the
note "Lisandra has a door to show you" comes up, and the gold trail turns to her. The rule's `due` reads that flag
(`needsMet()` in `src/folk/quests.js`). A run whose Silas was out of auto-play's reach in the evening, up in the inn,
only came to the door at eighteen minutes.

Before the door, auto-play hires a party from Aldous Fenn by the square, as many as it can pay for, a tank and a healer
first (`hireJob(b, m, true)` in `src/ui/autowarrens.js`), so they come through with it; it won't say yes to the door while
there's one still to hire that it can pay. The owner: "make sure the character picks up the NPC players before heading to
Phobos for the first time". It used to go alone, the Free Company's hiring being for level six and up.

Auto-play takes the door straight after Bram's errand: it's level 1 in its plan, next after `bed_and_bell`. In the town it
takes Lisandra's work, then Bram's errand, before any other offer in the square (`offerJob` in `src/ui/autobrain.js`), and
her round of the givers starts at Bram (`questJob`; `src/ui/trail.js` leads a player the same way). A run that took every
other offer first came to the door at a quarter past.

During the visit, `Brain.visitJob` picks up any missed offers before leaving Fennick and clears the yards in
the order above. It postpones the return to Wenna until all the fighting is done. Seals, chests, side hunts,
sales and unrelated dungeons can wait. With fewer than ten free cells in its pack it leaves gear lying.

Through the door the first time, auto-play stops for the city's first-sight fly-by (`src/ui/firstsight.js`): five
minutes, the owner's length. Its cameras keep outside the castle and above the spires now. The castle grew after they
were laid out, and three of the five beats were looking at the inside of a wall. "Any key rides on" shows large for its
first seconds, then settles into the corner.

When the door opens, Lisandra's talk closes (`lisDoor` in `src/ui/folk.js`). Auto-play used to open it again during the
fade, and it stayed up over the whole fly-by. Her list doesn't show the door twice (`root()`).

While the visit is under way, the city's own (Fennick and the rest, `PHOBOS_RULES`) offer nothing. Their work is for level
20 and up.

At the gate, Wenna's corner (`src/core/sites.js sillCorner`) has the following props.

- her lean-to and oil casks
- her lantern
- the door's candles, a ring of stubs where you're set down

## Optional exploration of the Redoubt under the Sill

`src/core/delve-redoubt.js` (fights in `src/sim/redoubt-fights.js`) is a level-5 castle delve, gone into alone or not (`party: false`: no party needed, though a hired one comes along). Its
portal is at the foot of the Sill's north cliff (9038, 262), facing the city; the delve box is at x 8620–8782, z
-5926 to -5680. It has nine rooms:

- the Cliff Gate (portcullis, plate on stands)
- the Toll Hall (toll bar, counter, coin, ledgers)
- the Debtors' Pens (nine man-high iron cells along each long wall, their doors open, whoever couldn't pay slumped in
  some; chains down from the roof; 12 m high)
- the Hall of Harness (empty plate on stands)
- the Cut Court (34 m high; three shafts of daylight down from slots in the roof, the sky in each slot a steady pale
  overcast, `slate:flame`, set in a stone reveal so it reads as a hole and not a lamp; wall-walks with fire baskets)
- the Red Forge (casting pit, anvils, the quench trough, his plate on two racks half made; the bellows-kobolds at the
  pit's edge, not in it)
- the Red Chapel (his, not hers: no crosses or bells)
- the Watch Stair
- the Commander's Hall (his war table off to the side, the light down a shaft before his seat, the way out beside the
  dais). His seat is the stone throne at twice the size, on a plinth (`stonethrone`, `s: 2, plinth: true` in
  `src/core/delve-build.js`), so it holds its own against a 3.5 m man.

His mark down there is his skull banner, hung flat on the wall with a basket of red fire either side (`skullmark`,
`src/core/delve-props-rd.js`). It used to be an iron ring with flames, which read as a cog, or her sun.

Outside on the Sill, the gibbets are black-tarred posts with a brace under the arm, not lamp-posts, and the carrion
perches are forked, with a nest of drums in every other fork (a ring of sticks round a perch read as a crossbar: a T).

Outside, the gatehouse is set into the cliff, with rough cheeks of rock and a brow over it. Two of his knights stand at its
foot (lair `redoubt_gate`). They're a step over the delve's own knights (`tough: { hp: 1, damage: 0.6 }` on the lair,
against the delve's 0.9 and 0.45). By the land's level 4 alone they hit two and a half times as hard as any knight
inside, and a level-5 run alone came away from them on a sliver of life.

Auto-play fights them: a Tripo kind in one of the Sill's low lairs counts as fightable at the lair's level (`inLowLair` in
`src/ui/autobrain.js`), though Velscour's knights are level 15+ anywhere else. It comes at the gate square between the
rock cheeks (the delve's `approach`, read by `src/ui/autowarrens.js`), not into them. The boulders that lay before its steps are rolled aside (`src/core/rocks.js offGate`), never
taken away. Its portal burns his red, not the stock blue: `portalHue: 'ember'` on the delve, drawn by
`src/gfx/renderer.js` (`EMBER`) with the whirl's and runes' blues turned to embers in `src/gfx/materials.js`.

Packs: nine, of Velscour's knights in Oxblood and Sable:

- gaolers in the pens
- clerks and priests who cast
- bellows-kobolds in the forge, with two overseers who come to them
- a patrol walking the court
- the stair's guard, with the pair from the Commander's door coming down to it

That makes 18 knights, and 26 foes before the bosses.

Bosses:

- **The Pen-Warden** swings a ring of keys, slams his club and drags his chain. Twice he opens the cages and his debtors
  come out; the fight's order then sends you off the cage wall.
- **Sir Oswin Carrow** charges, cleaves and stamps (jump the ring). Twice the empty harness walks, and the order is to cut
  it down.
- **Knight-Commander Rothgar, the Red Hand** (3.5 m) fights with his blade, a charge, a quake, and fire branded under
  you and round the hall. His guard comes at 75%. At half life an empty harness plants his banner before his seat, and
  while it stands, he mends: cut it down. He waits on the other two (`needs`).

`node tools/dungeon/fight.mjs redoubt` now fights a `party: false` delve alone, the hard case (it used to hire a party for every delve; SOLO=1 does it for any).
At levels 4 and 5, alone, all nine packs and all three bosses are won (`LEVEL=4` / `LEVEL=5`). Rothgar leaves you at
about 55–60% life.

In a fight down a delve, the third-person camera keeps inside the rooms: walls and roof (`src/sim/sim.worker.js`, from
the delve's own shape). It used to look out through the rock when a boss had you against a wall.

A boss's opening lesson is read by itself. Level-ups, finds and quest toasts wait till it's gone (`src/ui/hush.js`).

## Experience

The six quests award 590 XP in total. Combat experience comes from the three yards. For optional exploration,
the following limits still apply.

- **The Redoubt.** Its knights are the castle's, and a kill is worth what its kind is worth. So the delve has
  `xpScale: 0.1`, read by `src/main.js` gainXp for any delve that sets it. Its pay is 100 xp, not 900.
- **The Sill's lairs.** Their kinds are the city's, made low for a new player, so a kill there pays a share too: the
  lair's `xpScale` in `src/core/tripo-monsters.js` (gibbets 0.5, carrion 0.4, gate-wards 0.25).
- **Far kills.** Every death in the simulation paid the player, wherever it was. A Knight of Velscour put down by
  Bellmourn's guard, two minutes after each load, paid 600 to a player standing in Phobos. Now a death more than
  `KILL_REACH` (90 m) from the player pays nothing. That is game-wide: your spells, your party and your summoned dead all
  fight well inside 90 m.

For pictures of the rooms, `bm.warrens('calm', { delve: 'redoubt' })` puts the delve's packs to sleep and counts them
cleared (`src/sim/dungeon.js debug`), so the hurt-red of a fight isn't over every shot.

## Checks

- `node --test tests/first-visit.test.mjs tests/east-paths.test.mjs`
- `node tools/dungeon/check.mjs redoubt`: walkable, 69,669 triangles
- `node tools/autoplay/check.mjs`
- `node tools/lands/check-vt.mjs`
- `node tools/roads/lay.mjs`, then `node tools/roads/bed.mjs`, then `node tools/lands/check-sites.mjs`
- `node tools/firstvisit/play.mjs <save.json> [port] [minutes] [name]` plays it with auto-play in a real Chrome off
  screen, from a save, logging every quest's state and taking a picture a minute.

Auto-play: `FIRST_VISIT_LEVELS` is in its plan. Within 1.5 km of the gate it does Wenna's work first, before anything a
country away, and hires nobody (the only hiring is in Bellmourn). Back through the door, it tells Lisandra before it takes
the town's own errands and offers. It says "Step through." at the door.

The way home sets you down 2.2 m from Lisandra, facing her. Nine kilometres off she isn't in the snapshot, so the door
uses where she waits: the Long Road's end, `routeAt(ESCORT_LEN)` from `src/core/escort.js`.

## Known

- Dying out there sends you back to Bellmourn, as dying anywhere does. The Sill's seal is awake, so it's one seal-travel
  back.
- `tools/dungeon/check.mjs` fails on the Iron Barracks, on main too, so the failure isn't from this work.
- In a git worktree, `tests/touch-hud.test.mjs`'s spec.json check fails on CRLF line endings. That's an old trap.
- The critics never approved. Round 1: 6/6/6. Round 2: 6.5/7/6.5. Round 3: 7/7.5/7. Round 4's fixes went in without a
  fourth review, on the owner's word to finish. Left from their lists:
  - the forge's plate racks still read as buckets;
  - the Pens' cells read as a railing, and their floor shackles as pans;
  - the Hall of Harness's stands are a drum and a box on a post;
  - Rothgar is the slim possessed knight with a glaive (his calls now say glaive);
  - no fill light on bodies down in the dark;
  - the landing ring is small, and Wenna's lantern post isn't at it;
  - the lettered signs on The Way Down (older Phobos work);
  - a pack full at the reward, and no trader on the Sill.
- Rothgar's banner: a standard (pole, flag and iron socket) rises beside its bearer when the fight turns
  (`src/core/delve-props-rd.js standard`, scenery `rd_banner_up`/`rd_banner_down`). A second bar, "His banner", sits under
  his (`DELVE.BARS`, `src/ui/party.js`), and the call on the ticker begins "CUT DOWN HIS BANNER!".
