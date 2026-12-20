# bm

Bellmourn v2.

## Direction: Tessariel is a wizard

The game is now ranged spell combat. Everything below about swords and armour describes files and code kept on the repo but out of play.

- **Out of play:** one and two-handed swords (`BASES` rows with grade `retired`, never rolled) and the armour suits and gauntlets (`GEAR`, `rollArmor`, `assets/fp/gauntlets_*`). Hands are bare. An old save's swords and armour are removed on load.
- **Right hand:** staffs. Left click fires the staff's bolt. Spells are on `1`-`9`, nine at a time, and three of the Utility school on `0`, `-` and `+`, chosen in the spellbook from the ones you've learned.
- **Six schools:** Fire, Ice, Earth, Arcane, Lightning and Utility, ten spells each (sixty in all), in skill trees in the spellbook (`B`). You start with the first spell of each, and every level brings a point to spend. See "Spells" below.
- **Left hand:** skulls, the catacomb models (`tools/wizard/build_items.py`, `skull_hold.py`, `fix_arm.py`), in the same five rarities with rolled stats and sockets. Held in a claw: the hand over the crown, the skull hanging under it.
- **Shield:** riding it (hold Space as you jump) is a core mechanic. With a skull equipped the shield still goes under your feet, but the skull is what you hold, you can't guard, and the shield's gems give no stats. With no skull, the right button raises it with a shove, staff still in the other hand. Each blow it takes comes out of your breath, and with none left the guard breaks: the screen says **Your guard is broken: out of breath.** (A knight's guard breaking beside you says **His guard is broken!**; both used to say the same thing, so it read as yours every time.) **Not enough mana.** is only ever about your own casts now: it used to come up whenever a blow broke one of the dead's workings, too.
- **Robes:** hats, hoods, robes, jackets, coats, mantles, capes, pants, wraps and boots in five palettes (`ROBES`, `tools/wizard/build_items.py`). Every robe found is a piece of one of the 125 **sets of gear**, each with its own look on the third-person body and bonuses for wearing two, three and all five of it: see "Gear on the body".
- **Gems:** socket into staffs, skulls and shields. Each kind has its own stat, particles, motion and light (`src/gfx/gemfx.js`), and a Flawless stone adds a flourish. A shield's show when you ride it. They come in five cuts: Rough, Cut and Flawless are found and sold (the finer the deeper you go: `setFind`), and Brilliant and Perfect are only ever made. Three loose gems of the same kind and cut combine into one of the next: set one down on another like it in the pack (with a third there), or press **Combine gems** at the top of the pack, which does every three there are, and what that makes in its turn (`Pack.combine`, `combinable` and `combineAll` in `src/items/pack.js`). A gem in a socket is there for good and isn't counted. A Brilliant stone does the Flawless flourish harder and throws glints; a Perfect one does it twice over, with a crown of four glints turning round it. Their pictures aren't painted by hand: `python tools/ui/fine_gems.py` makes the `fine_gems` sheet out of the painted Flawless stones, and `python tools/ui/import_kit.py` on a folder holding it cuts it in like any other sheet. Auto-play combines before it sockets, and doesn't sell a gem that has another of its kind and cut beside it.
- **Levels:** kills pay XP (`src/items/levels.js`). Each level adds 7% spell damage and 8 life (and a point of mana), fills you up, and brings a skill point (two at every fifth level). It's kept in the save.
- **Mana runs out:** the pool is 100 (`MAX_MANA` and what follows it in `src/sim/spells.js`) and it's what you wear, not your level, that deepens it (sapphires, "of the Well"), quickens it (topaz, "of the Spring": +250% at most) or makes a cast cheaper (amethyst, "Frugal": 40% off at most). It comes back at 3 a second in a fight, not at all while a spell is held or for a second and a half after one begins, and at 12% of the pool a second once you've cast no spell for five seconds. A kill gives back 2, a mana orb 25 (they fall twice as often when you're under a third). Spells spend it and the staff earns it: a shot costs 2 (an elemental staff's, half what it used to), one that strikes gives back 4 (always two more than it cost), and with no mana at all it still fires, for nothing, at 60% of its bite. What you wear adds at most 200% to spell damage. `node tools/dungeon/fight.mjs` says how much of each fight the player was out of mana (`dry`) and on the staff. The mana bar pulses under a quarter and flashes when a cast fizzles.
- **The land gets harder as you go out:** every lair's monsters have 7% more life and 5% more bite for each level of the land they stand in (`levelTough`, `lairLevel` in `src/core/tripo-monsters.js`: a lair's own `lvl`, or its distance from Bellmourn), which is what a level gives you. What their casters throw, and what the dragons breathe, bites harder with them. What mends you (a life orb, Renew, Aegis, rest) is a share of your life, not a number that a hundred levels leave behind. A hired hero's book and gear add at most 150% to their blows and their life and 60% to their mending.
- **Numbers:** what each of your spells takes leaps off what it struck, in the spell's colour (`src/ui/dmgnums.js`).

## Play: Velscour's Throne

Run `play.bat`, or `python tools/serve.py`, and open `http://localhost:8402/`. It needs a WebGPU browser: current Chrome,
Edge and Safari on PC and phones, or Firefox on Windows. On a static host it reaches the same state through `coi-sw.js`.

**Game files kept on the device.** The first start asks once whether to keep the game here (a start downloads about
375 MB). Kept, `coi-sw.js` stores each file as it first comes down; every start after that reads `files.json` (every
file's version, about 130 KB) and downloads only the files that changed. Settings, "Game files", turns it off and clears
them. `tools/serve.py` makes `files.json` fresh on each request, so an edit shows at the next start. On a static host,
run `python tools/files.py` each time the game is put up (it's never committed: a stale one would hide changes).
Without `files.json` every file comes from the network as before. Checked by `node tools/keep_check.mjs` (three starts:
375 MB, then the page's first files only, then just the file that was touched).

**The start.** While the game loads, the title shows how far it is and the file coming down. Everything is asked for at
once and comes in side by side (`src/gfx/renderer.js` `load`): the pictures a few at a time, the models fetched a few
ahead of the ones being built, and the land worked out in the pool's threads meanwhile, in bands of sixteen rows so a
thread is never long on one. A phone has fewer in hand at once (two pictures, one model being built) because every
decoded picture is held whole in memory; a PC has six and four, and lends the load the two threads kept for the
simulation and the drawing. What's built is still put together in the one order the simulation counts on. Every file
goes through `src/core/files.js`, which is what names it on the screen. `node tools/load_time.mjs` times two starts
(nothing cached, then the cache full) and says when the simulation, the land, the pictures and the models were ready,
and whether any file came over the network twice. On a 4-core machine with a software GPU, where the processor does the
GPU's work too, the start went from 84 s to about 48 s at a PC's graphics and from 41 s to about 19 s at a phone's; no
real GPU or phone has been timed. What's left, by size: the simulation and the renderer each read every model (the
second read is from the browser's cache, about 236 MB of it); a phone downloads the same full-size pictures as a PC and
shrinks them to a quarter; and the far land's map is 15 s of one thread's work on a PC, split across the pool.

| | PC | Phone |
| --- | --- | --- |
| Move | `W` `A` `S` `D` | Left thumb |
| Look | Mouse | Right thumb |
| Jump | `Space` | The arrow, above the staff's button |
| Run | `Shift` | The chevrons on the left, or push the stick past its edge |
| Dodge | `Q` | The dash, left of the staff's button |
| Fire your staff | Left click | The big button, bottom right |
| Raise the shield and bash, hold to block, let go and it drops at once. With no shield, a wide swing | Right click | The shield, between the dodge and the jump |
| Cast the spell in a slot | `1` to `9`, or click its button | Tap it, in the two rings round those; hold to keep casting |
| Cast the Utility spell in one of the last three slots (Utility spells only) | `0`, `-` and `+` (the `=` key), or click its button | Tap it, in the outermost ring |
| Spellbook: the six trees, your points, and what's on the bar | `B` | The book, in the top row |
| Pack: staffs, skulls, robes and gems | `I` | The pack, in the top row |
| Beacon stone: stand still for fifteen seconds and you and your party are home by Bellmourn's seal. Once every ten minutes | `H`, or right-click the stone in the pack | Double tap the stone in the pack |
| Take up what's on the ground, open a chest or a door, or talk | `E` | The gold button that comes up beside the ring |
| Quest log | `J` | The page, in the top row |
| The big map | `M`, or click the small one in the corner with the mouse free | Tap the small one in the corner |
| Free the mouse to click what's on the screen (the corner map, the skull, Auto, a spell), the keys still moving you and the game going on; again and the mouse looks about | `Tab` | (A thumb's free already) |
| Pause: save, load, settings | `Esc` (the only key that pauses: with the mouse free too) | The bars, in the top row |
| First person or third, once you're out of Lisandra's cave | `V`, or the eye by the spell bar (hold `Alt` to free the mouse for it) | The figure (or the eye), at the end of the top row |

Moving backward while cutting gives a rising backhand, running gives an overhead chop, and cutting in the air gives a slam.

A cut opens a gash in the plate, exactly where the blade crossed it on screen. A second blow on that gash goes through, and
the knight bleeds from that spot on every heartbeat. Your X turns red over a cut you could go through. Blood loss weakens
without finishing the knight, so you still have to land the end of it. A blade flashes before it falls: dodge, or swing into
it to parry. Slams and chops break a guard faster than cuts, and running, dodging and swinging all spend your breath. Hitting
the silver knight makes an enemy of them too.

The black knight reads your swings after a human reaction time, and reads the ones you repeat sooner. They answer with the
shield, a roll to clear ground on your flank, or a step back, and punish whiffs with a lunge. They feint, keep a wounded side
turned away, and when badly hurt fall back behind a house and come around the corner fast. Their plans show in how they hold
themselves: bait drops the shield and dares you.

Knight fights are the template for every knight to come (`ATTACKS`, `NEXT` and `STYLES` in `src/sim/knight.js`). Besides
the shipped sword clips they have moves from Lisandra's pack, retargeted onto the master skeleton: a slash, an overhand
chop, a kick, a pounce, two shield blows, a stalk, a run, a point, a taunt and three flinches. Each knight has a style.
Velscour's is a brute who stalks in, kicks and hacks in runs of up to three. Tessariel's is a duellist who leads with the
shield and answers every blocked blow. A run of blows branches on how the last one went: into a raised shield comes a boot
or a board to break it, through a broken guard the big one, and after a pounce the chop (or the overhead, against you).
Every blow is gated by its measured reach (`TIP`): a knight closes to where it lands and no closer, so nobody swings at air
or ends up chest to chest (knights keep 1.3 m apart, and 1.5 m from you). The shield arm keeps its guard through blows whose
clip has an empty left hand. A shield is carried as the period sources show it: at ease the arm hangs palm to thigh and the board
hangs against his left side, face out, its top a hand below the shoulder; on guard it stands upright before him, top at
the chin; in a shield blow it is driven square at the foe instead of rolling with the fist. Each hold is found on each
knight's own body when he loads. Big blows wind up slow and land fast, a heavy or a broken guard can put a knight on his back
(once in ten seconds at most), and he taunts only over a man he's put down. Against spells, a knight raises his shield to
fire from the front and walks in behind it. Great crabs keep the shore of the pool under Brightwater Falls, and come at you
from different sides.

Two animals keep their own ground and want nothing to do with the duel. The Gravehart holds the north: it warns you off, lets
you leave if you do, and stalks you if you don't. The Bone Hydra lies at the bottom of the rift under the catacombs, and its heads can be cut off.

F3 shows frame time, threads and what the knight is thinking. On a phone, turn on **Frame rate readout** in Settings.

### The two sides

- **V is Velscour**, the bad guy, the demon lord: essentially Satan.
- **T is Tessariel**, the good guy: essentially Jesus.

They don't go together. Anything with a V on it is never found anywhere near anything with a T. The cathedral and its catacombs are the church of Velscour, so they carry V items only: no T banners, no T marks, none of Tessariel's blue and gold. Check the picture, not the file name, before placing a banner, a window or any marked art. In the stained glass cut for the cathedral, only `glass_a_1`, `glass_b_1` and `glass_e_1` are Velscour's, with his angels beaten down beneath him; the other panes give the angels the picture, and stay out of his church.

### How it plays

You start on the road south of town with a common staff of a random kind (a different one most games: `rollStarterStaff` in `src/items/items.js`) and a plain kite shield, and no skull or gems; your first skull is Bram Kettle's reward for A Bed and a Bell. The town is safe ground: nothing out of it follows you in (`inTown` in `src/core/town.js`, the box from x = -62 to 95 and z = -58 to 62). Velscour's knight stands at the foot of the cathedral steps, out east of the town, and lets you go 20 m from it, or once you're back in town. Four of Tessariel's knights walk the village streets, one in each of the other suits, and a man-at-arms in plain plate with Velscour's shield keeps the west road (`TOWN_KNIGHTS` in `src/core/knights.js`). Out in the woods, packs climb out of the ground ahead of you (`stepWoods` in `src/sim/undead.js`): 6 to 12 undead in two waves, a champion with every other pack. Every zombie outside the catacombs comes up out of the earth (`Zombie.rise`); four burial grounds in the woods break open as you come near (`stepGraves`, `GRAVEYARDS`). You know the first spell of each of the six schools, and learn the rest with the points your levels bring (see "Spells"). A scroll teaches one spell of a school's second or third tier for no point, once you're of a level to read it; one you can't read yet stays where it lies, and one you know already sells for 40 gold. Gold and orbs collect as you walk over them, and better loot comes from further out and deeper down (`setFind`).

### The feel of it

A pass over how things answer you, none of it a new model, picture or render target (`node --test tests/game-feel.test.mjs`):

- **Jumping and dodging** (`jumpStep`, `dodgeStep` in `src/sim/player.js`). The ground counts as under you for `COYOTE`
  (0.11 s) after it's gone, a jump pressed up to `JUMP_BUFFER` (0.12 s) before you land goes as you land, and the Wingbell
  rings only once the coyote's moment is past. A dodge pressed up to `DODGE_BUFFER` (0.15 s) early goes the moment its
  cooldown's out, needs 60% of its breath, and cuts short the follow-through of a shot or a cut already loosed.
- **The lens** (`H.FOV`): three degrees wider at a run, kicked five wider by a dodge, a Blink or a Stormstep and easing
  back, two and a half narrower while a Firebolt gathers. The view model sways and rolls a little as you strafe. The kept
  shadow cascades are planned at the unkicked width, so a kick doesn't rebuild them (`src/gfx/renderer.js`).
- **The edge of the view** (`src/gfx/post.js`, the composite's spare floats): gold for a perfect guard (with a 0.06 s hold
  and a ring) and a new level; cool for a Blink, a Stormstep or Stillness. On Velscour's ground both are a plain steel-white
  (`src/core/velscour-ground.js`: his church and under it, and the east, Phobos and the castle).
- **Reactions** (see "How spells meet each other"), each body's own flash under a blast that takes many, and a kinder aim
  for a staff's shot or a bolt (`AIM_DESK` 3.5 degrees, `AIM_TOUCH` 5.5, within `REACH`, only to what's turned on you, so
  it never wakes a sleeping jelly, and never off a body the crosshair is already on).
- **Numbers and bars**: a blow that shatters a freeze, takes a third of a life or the last of it is pale gold and pops
  larger (steel-white on Velscour's ground); a reaction says its name over its number; numbers fan out, each drifting the other way from the last
  (`src/ui/dmgnums.js`). Life bars keep a pale ghost of what was lost and show what's on the body (see "Life bars").
- **A staff's mana back** shows as a cool mote where the shot struck, with a soft swell on the mana bar; a shot with no mana
  for it clicks dry (`EV.CUE`, `CUE` in `src/core/layout.js`; the sounds are `Audio.accent`'s, oscillators and the noise
  already kept, no new buffers).
- **Loot**: coins, orbs and stuff come from 2.8 m and fly to your waist in 0.18 s; epic and better stands under a pillar of
  motes and lands with a deep bell (`src/items/drops.js`). Every legendary staff fires a grander shot of its own
  (`STAFF_GRAND`), and a Warrens boss's hoard pays 650 experience, its dragon's 1,400 (`XP_OF`).
- **A new level**: a ring thrown off you and a column up through you, a rising chime, the gold edge, and its word across
  the middle of the view: "Level X: +1 Skill Point, +1 Party Point" (`levelledUp` in `src/main.js`).
- **Monsters**: a mark that would kill (35 or more) or must be jumped brightens at its rim in its last 0.18 s and ticks once
  if you're in it; a wave is cleared by feet 0.18 m up, or by a roll (`src/sim/perils.js`). A pack woken together waits
  0.25 to 1.35 s each before its first blow, and takes turns: past two at you within 3.5 m, the rest circle a moment
  (`mayStrike` in `src/sim/tripo.js`; not the bosses, nor a pack's leader). Each starts its idle at its own point, shifts
  between idles, and comes back to its feet from a blow in 0.12 s.
- **Delves**: a room's pack all down sounds two low notes; the way out by the last room opens two seconds after the last
  boss falls, with a word, a sound and a swirl of light on the floor before it (`OUT_ARM` in `src/sim/dungeon.js`); the
  Elder Gods' seals say which god holds them.
- **Phobos's districts** each have their own lamplight (`LAMP_TINT` in `src/core/phobos-build.js`: ember, madder, bone,
  a sick green on the Mages' Rise; never Tessariel's blue and gold), and its sewer mouths and gates are lit in pairs to be
  seen down a street. The day has a white noon (12:30) and a golden hour (16:12) before dusk (`src/gfx/daylight.js`).
- **Sound**: what a spell laid on the ground has still to play is cleared at the pause, a death, a start again and a delve's
  door (`SpellSound.clearZones`), and every layered spell sound is pitched a little differently each time.

### Third person

`V` (or the eye at the end of the spell bar, or the figure at the end of a phone's top row) stands the camera behind you, and the same again brings it
back. The controls don't change: you look, move, shoot, cast, guard and ride as before, and the X in the middle of the
screen is still what you hit. Which view you left it in is kept with the settings.

The **mouse wheel** does it too, with the mouse held by the game (`ViewSwitch.wheel` in `src/ui/view.js`): a notch out of
first person stands the camera just behind you (`THIRD.close`, 1.5 m), and each notch out takes it 1.22 times further
back, up to 12 m (`THIRD.far`, three times V's 4 m). Each notch in brings it nearer, and one more once it's as near as it
goes is first person again (only once the wheel's been still a moment with it there, so a spin in stops at your back).
How far back you left it is kept with the settings (`zoom`) and V goes back to it; after the wheel's taken you into
first person, V's own 4 m. Coming in it glides; walls and the ground still bring it in at once. Under a roof, in the
church, a delve, the test hall or anywhere down below it goes no further back than 4 m, since the ceilings aren't in
what the camera's tested against. **Shift** and the wheel turn the spell bar.

- **Not in Lisandra's cave.** The switch isn't shown until you're out and the walk down has begun (`thirdAllowed` in
  `src/core/third.js`), and `V` only says so. Your staff and spells wait for the same moment (`Sim.unarmed` in
  `src/sim/sim.worker.js`): from giving your name until the cave has fallen in, a click or a cast does nothing. The waking
  scene's own cast is left as it was.
- **The body** is the owner's Tripo wizard, `assets/game/player/wizard.glb`. It came as an FBX with a walk, a run and a fall;
  `tools/player/build.mjs` (Node, with `three` and `sharp`: the usage is at its top) makes the GLB from it, in metres, sized
  so its eyes stand at the first-person eye, the walk's and run's travel taken out, colour and normal at 2048.
- **Everything he does** is `src/sim/playerbody.js`, on the sim thread, written into a character slot of the snapshot like
  anyone else's (the slot after Lisandra's, not counted in `H.NCHARS`: everything that walks that list is looking for
  someone else). Nothing is posed while the view is first person.
  - *Standing* is the bind pose with the arms let down, breathing.
  - *The legs* are the file's walk and run, mixed by pace and kept in step, played backwards going backwards. The hips turn
    the way you're going and the chest keeps to where you look. A jump hangs in the run's flight. The fall is the death.
    The game's run (5.6 m/s) and sprint (8.6) are well over the clip's own 4.2, so the legs only quicken so far (`QUICKEN`)
    and past it the feet slide a little.
  - *The hands* are put where they hold things by a two-bone solve from the shoulder, the fingers shut round them (`HOLD`):
    the staff as a walking staff in the right fist, the skull under the left hand in a claw (as first person has it), or,
    with no skull, the shield on the left forearm, raised across the chest when you guard. An empty hand swings as the clip
    has it.
  - *The shield on the back.* With the skull in hand the shield is slung on his back, leaned over so its point is down
    toward one hip (`BACK_AT`, `BACK_LEAN`). On a ride it's under his feet instead.
  - *The casts* (`CASTS`) are poses of the arms and chest alone, timed by the first-person hands' own clips, so they play
    standing, walking or running, and a spell leaves on the same tick in either view: the staff's shot (a dip, straight
    up, tipped forward as it fires); a spell thrown with one hand (the staff drawn back by the ear and thrust out) or
    pushed with both (staff and skull, or open hand, or shield, shoved out together); one raised with one hand or with
    both. A held spell keeps the pose, with a tremor.
  - *The shield ride*: side on to the way the board's going, left foot ahead, knees bent, feet on the board's own slope,
    head turned down the hill. His arms are a surfer's (`HOLD.rideFront`, `rideBack`; `RIDE_ARMS`): the leading hand out
    over the nose and a little to his toes, at his belt; the trailing arm cocked out behind him to his heels, a little
    higher. Neither elbow is locked or folded and the two don't match. A lean onto his toes takes the leading hand down
    to the ground on that side and the trailing one up and out; onto his heels the trailing hand goes down behind him and
    the leading one up; off a crest both go up. A raised hand is kept out from him, never up by his head (that's a wave).
    - *The forearms.* The forearm's skin is all on the one joint (the rig's twist joints carry none of it), so it can't
      turn along its length: a hand turned on its forearm is turned in the few centimetres of skin at the wrist, and a
      hand off the forearm's line is a kink there. So on the board an open hand lies along its own forearm wherever the
      arm has gone (`along` and `flat` on a hold), let fall a few degrees, and is half turned, palm down and in, which is
      how the forearm has it with the elbow let down. The fingers are closed up and shut a little more each from the
      first to the little one (`fall`), the thumb in beside the first (`tuck`).
    - *The staff* is carried low, like a lance (`PlayerBody.staffAlong`): the fist at his hip, the forearm level and
      square to it, its head up the way the board's going and turned out to his toes (so it isn't end on to the camera
      behind him), its foot trailed behind. It lies on the board's own slope, and the fist is lifted where the foot would
      come within 0.3 m of the ground. Held upright, as it used to be, the fist had to be at his shoulder to keep the foot
      off the ground, which stood the forearm up steeply and bent the wrist 75 degrees.
    - *The skull* is held out ahead of him over the board, off his knee, and looks down the hill as he does.
    - `node --test tests/player-body.test.mjs` holds all of that: how far each elbow's bent, each hand off its forearm's
      line and turned on it, where the hands go in a lean and in the air, and the staff's foot over the ground on the
      level and on 20 degree slopes every way, leaning or not.
- **Put away.** Out of a fight nothing's in his hands (`STOW` in `src/sim/playerbody.js`, `Sim.stepStow`): the staff is on
  his back, nearly upright with its head over the right shoulder, under the shield; the shield on his back over it; the
  skull at his left hip. Each swings out round him on its way there and back. On the board the staff lies further over,
  across his back. See "Weapons put away" below.
- **What he holds** are the items' own models (the ones that lie on the ground), drawn where the sim says his hands and
  back are (`PlayerBody.hold`, `selfItems` in `src/gfx/renderer.js`). The first-person arms aren't drawn.
- **The camera** (`THIRD` in `src/core/third.js`, `GameView.updateCamera`) looks along the same line you do in first person,
  from a point a step to the right of your eye and a little over it, 4 m back. So the X is still your aim: the sim
  aims from that same point (`Casting.eye`), and bolts leave the staff's head or the palm you can see
  (`Casting.bodyPalm`) for whatever is under the X. The sim finds how far back there's room (walls, the ground, a low roof
  indoors) and the camera closes in at once and eases back out. Closer than a metre, the body isn't drawn.
- `tools/player/view.html` shows the body alone with what it holds, every pose on a button, and makes sheets of stills:
  `?sheet=idle,run,throw2,raise2_run&views=front,side,back&t=0.3`. A view can be written out too, as where the camera
  stands and what it looks at (`&views=-0.5:1.9:-3.2:0:1:0`, which is about where the game's own camera is on a ride). The
  ride is `away_ride` (hands empty) and `ride` (staff and skull); `away_carve` and `ride_carve` lean with `t` (1.57 is
  full onto his toes, 4.71 onto his heels), `away_air` and `ride_air` are off a crest, `rideslope` is downhill. It loads
  three.js from a CDN. `node --test tests/player-body.test.mjs` checks the poses with no GPU: feet on the ground, things in
  the hands, the shield where it should be, the ride's arms, the casts, and the cave's lock.

#### Gear on the body

The robes you wear show on him. A **set** of gear is one picture: his whole colour map with the hat, mantle (the shoulder guards, the sleeves under them and the collar), tunic, legs
and boots painted new. `assets/game/player/parts.png` says which of those five every texel of the map is, so the pieces
mix: wear the Crimson hat and the Ashen boots and he has one set's hat and another's boots (`src/gfx/bodyskin.js`: the
map is mixed on a canvas when what you wear changes, and the body's colour swapped for it). Which set a piece wears is
`pickSets`: a set says what it's `wears` for, robes of a palette (and only some shapes, if it names them) or named items.
A slot with no robe in it, or a robe nothing was made for, is as the sculpt came. Skin, hair and eyes never change. The
shapes don't either: a hood wears the hat's paint.

**Sets of gear.** A set with a rarity (`rarity` in `sets.json`: its `set.json` says it, or the end of its id does, as in
`hedgeway_common`) is gear of its own: 125 of them, common to mythical, listed for the dice in `src/items/robesets.js`
(written by the importer, not by hand). Each of its five pieces is an item to find, buy, sew or be paid with: a robe of
the set's palette that names its set (`{ type: 'robe', base, set }`), called for it ("Vesperglass Pointed Hat"), always
of the set's rarity, and dressed in that set's look whatever else is worn (`pickSets` looks at `item.set` first). Every
robe rolled is a piece of some set (`rollRobe` in `src/items/items.js`: the rarity comes up, then a set that comes that
rare; one legendary roll in eight is mythical, as with skulls). The five `_regalia` sets have no rarity: they dress the
plain robes of older saves, by palette.

**Held back.** Every set was put before two critics of textures, three rounds, and reworked between them
(`art/player/skins/<id>/recipe.json` is each one as it stands). The 22 that still failed one of them are out of the game
until they're better: `art/player/skins/held.json` lists them with what each critic said was wrong and how to mend it,
and `held.jpg` beside it shows them. Their recipes are kept. `python tools/player/skins/import_set.py --hold <ids>`
takes a set out like that, and `--release <ids>` followed by `rebake.py <ids>` puts one back.

**Set bonuses.** Wearing two, three and all five pieces of one set each add a stat (`setBonuses`): ward, life, spell
damage, mana regeneration, mana or mana cost, three different ones for each set, picked by its id, and bigger the rarer
the set (`SET_UNIT`; the five-piece bonus is three measures). `gearTotals` counts them, so the sim, the tooltip (which
lists them, lit when they're on) and auto-play's choice of what to wear all see them. In the Test Dungeon, the Hall
Stores' **Gear sets** tab hands over all five pieces of any set.

- The game ships a set for each of the five palettes (`assets/game/player/skins/`, listed in `sets.json`). Their recipes
  are `tools/player/skins/kit/recipes/`.
- **The skin kit** (`tools/player/skins/`) is how sets are made, by the owner with ChatGPT or by anyone:
  - Tripo cut his colour map into hundreds of scraps, so nobody paints on it. Each part is said one of two ways, or both:
    a **skin file**, a picture painted over that part's template (`templates/<part>_lines.png`: its outlines from six
    sides on one sheet, one file for each part), which the bake puts back on him from those six sides; or a **recipe**,
    what the part's cloth, gilt trim and leather become (a colour, or a tiling picture laid over him in 3D), a
    second-colour pattern in the cloth, and emblems projected onto named places (chest, back, tabard, hat, shoulders,
    knees). The kit's `scripts/make_set.py` bakes it, keeping the sculpt's own folds on top, and zips the set with a
    preview.
  - `python tools/player/skins/build_kit.py` (after `node tools/player/skins/pose.mjs tools/build/player_posed.f32`)
    makes `tools/build/wizard_skin_kit.zip`: the template (his map, the parts, where each texel lies on him, the preview
    views, the emblem places), the five parts' paint-over templates, the scripts, `README.md` and `PROMPT.md` (what to paste into ChatGPT with the zip), and
    the five example sets. It also writes `parts.png`. The parts are told apart in `tools/player/skins/parts.py`, by
    what moves each triangle, where it is and how it's painted.
  - **A set comes back as one zip** (`set.json`, `color.jpg`, `preview.jpg`, `source/`).
    `python tools/player/skins/import_set.py that.zip [more.zip]` checks it, writes `skins/<id>.webp`, lists it in
    `sets.json` (the same id replaces), and keeps its recipe and pictures in `art/player/skins/<id>/`. `--list` and
    `--remove <id>` do what they say.
  - A folder works as well as a zip: a set unzipped, or a folder of them however deep. `--rarity rare <ids>` says how
    rare sets come that don't say so themselves.
  - `python tools/player/skins/rebake.py <ids>` (or `--all`) bakes sets again from `art/player/skins/<id>/recipe.json`
    after a recipe or one of its pictures has been changed, and writes a four-sided `preview.jpg` beside it. It needs
    the kit built in `tools/build/` (the two commands above).
  - `bm.wear('crimson_regalia')` in the console dresses him whole in one set, whatever's in the pack; `bm.wear()` goes back.
- `node --test tests/body-skin.test.mjs` checks the picking and that the shipped sets are whole.

Known limits:

- Nobody has played it by hand. It was driven by script in Chromium on a software GPU, on the Mobile and High tiers, and
  the poses judged from stills, not motion. Foot sliding at a sprint and the blends between poses want an eye on them.
- The staff in his hand has no glow at its head and nothing dangles from it: those are the first-person staff's own.
  A skull's gems and burning eyes aren't on the one he carries either.
- A set changes colours, cloth, pattern and emblems, not shapes: every hat is his pointed hat, and Tripo's sculpt has
  short sleeves, so his forearms are bare. Only colour is changed, not the normal or roughness maps: new cloth keeps the
  old cloth's sheen.
- The other spells that start from the eye (the cone of Arcane Blast, a Blink's line) still do, half a step left of the
  camera's line.
- Indoors the roof is kept out of the camera's way by holding it low, not by testing the ceiling: looking steeply down in
  a house brings it in close.

### The walk down, and the quest trail

Lisandra's cave is high on a shoulder of the hill over the Long Road, its mouth looking out over the valley to the town (`src/core/opening.js`). It's where she lives: a hearth with her pot over it and a fire that catches with the candles, a worktable under a rail of herbs and pans, a pantry of jars, a desk and two bookcases, a bed, rugs, a chest, and a glass she keeps a cloth over (`CLUTTER`, drawn in `src/gfx/opening.js`). The rock is the hill's own granite at one scale on every surface, with stones along the foot of the walls and stone teeth hung from the roof; each cloth is cut from the middle of its picture, so no woven edge or texture seam shows. Until she sends you out, the view is hers, but from the flash on you can look a little way round it (the mouse, eased back when you let go). The script is in `docs/OPENING-SCRIPT.md`; `node tools/opening/play.mjs` plays the whole opening out with no page and prints when each line comes. With a prompt cast the spark lands at 0:48, the name prompt arrives at 1:48 and the simulated run reaches town at about 4:55. The road, the fight and the name entry take as long as the player needs.

**Lisandra's dialogue.** During the directed scenes, subtitles sit at the foot of the picture. The chat log collects the lines and reappears once you can walk, along with the usual speech bubbles. The simulation animates her mouth from the rhythm of the text (`mouthAt` in `src/core/opening-script.js`) on rigs with a jaw. Her recordings remain off to save phone memory. The opening uses the reading clock in `src/core/opening-cave.js`.

**Safari on iPhone and iPad.** The mobile preset applies even with a saved desktop choice. The render target starts at up to 600,000 pixels and steps down after unclean exits. Large rig files load one at a time per mobile roster. When shared memory is unavailable, each worker sends one set of poses and waits for its buffers to come back before sending another. If WebGPU reports device loss, the game attempts to save and shows a Return to Title button. An operating system termination can bypass that handler.

After the cave falls in, she leads you down to Bellmourn (`escort` in `src/sim/opening.js`, the way itself in `src/core/escort.js`): along a shelf cut across the hillside, down four flights of stone steps that double back on each other, along a path at the foot of the hill, and then the Long Road, about 440 m in all (`WAY` in `src/core/opening.js`; the land is cut and banked to it in `src/core/terrain.js`, and the steps are laid on the slope you walk). She keeps about 5 m ahead of you at your own pace. Stop, and once she's a few steps on she stops too, turns round and looks at you; she turns back and goes on when you've come up to within a few steps of her, or gone past, and hurries to get in front again. Fall well back or wander off and she waits the same, and calls you on after a while. You keep to a walk on the shelf and the steps. Ride your shield and she jumps on one of her own (the Old Tree kite shield, green with a silver tree: no V, no T) and rides about 9 m ahead, so you never get past her. She talks the whole way: her lines (`CUES` in `src/core/opening-script.js`) wait their turn and never overlap, and a place on the way (the shelf, the head of the steps, the road, the pines, the town in sight) brings its own.

A little below the pines, where the hillside is open on both sides of the road, the dead come up out of the ground (`fight` in `src/sim/opening.js`, `openingRaise` in `src/sim/undead.js`): eight, four at a time, turn about on one side of the road and the other; when three or fewer are left, six more and four of their children; when four or fewer of those are left, a necromancer out from behind the nearest trees past the open ground on each side (`necroSpot`), who raise what's fallen. All of them are easy, and on the way down you can't die. The road's two necromancers are easy too (`easy` in `src/sim/undead.js`): they don't mend themselves and raise the fallen only a few times. Lisandra stands with you and throws a weak fire bolt every couple of seconds, and she doesn't go on until every one of them is down (`H.OPENING_FIGHT` is how many are left: auto-play stays for them all, and goes after any that hang back). Bodies are kept for it (`reserve` in `BODIES`: nine more of the dead, ten children, two necromancers), and the woods' own packs hold off until she has you in town. Then she tells you why the dead walk, at your own pace (it used to hold you to hers), and you go on to the town's edge and her quest; what she was to him is told only if there's road left for it.

Her steps double back on themselves, and each flight's ground is its own: at a turn the flight beside you is a good deal higher or lower, so the land takes its height from the stretch you're on (`WAY_OWN` in `wayLevel`), and each slab stops where the next flight's ground begins (`stairReach` in `src/gfx/opening.js`). The way itself goes round each turn in a short curve on the landing (`ROUTE.corners` in `src/core/escort.js`); she slows for it, and on the steps she gives you longer before she takes a pause for a stop. Auto-play walks to each landing, turns there and goes on; from the foot of the steps it rides its shield down the last hill and a little way into the flat at the bottom (`RIDE_FROM`, `RIDE_TO` in `src/ui/autobrain.js`), and is off it again before the dead come up.

A gold dotted line on the ground leads to whatever the quest you follow wants of you now (`src/ui/trail.js`, drawn in `src/gfx/trail.js`). In the quest log (J), **Follow trail** on a quest follows it, and **Hide trail** puts it away; a new quest is followed as you take it, unless you're on Lisandra's round of the town, which stays followed (it leads to whoever you've still to see, nearest first). Before any work, it leads to Lisandra where the road comes into town, or to Bram at the inn. In the opening it runs down the road after Lisandra. In town it goes round the houses by the townsfolk's own walking grid (a route asked of `src/folk/folk.worker.js`), out past the town along the roads and paths where they're shorter, and into the cathedral by its own way down to the Bell Crypt (by the Sexton's Door once you have his key).

### The quest log

**J**, or the scroll beside the spellbook's **B** on the spell bar (on a phone, **QUESTS** beside PACK), opens the quest log
(`drawBook` in `src/ui/folk.js`; its workings, testable without a page, in `src/ui/questlog.js`, checked by
`tests/quest-log.test.mjs`). J, Esc or its × shuts it.

- **Each quest you've taken on** has a card: its name, who gave it and what it pays (and the level auto-play takes it at,
  as a suggestion, when that's above yours), what it's about (`about` on each quest in `src/folk/lines/`), its steps so far
  (the ones done ticked off, the one you're on with its count), and where it takes place now.
- **Map** shuts the log and opens the big map framed on that place, with a gold pin and its name on each spot (`showPlace`
  in `src/ui/map.js`): the person to see (followed as they walk about), the Sexton's Door, the catacombs, a site out in the
  land with a ring round it where anywhere near counts, or every seal still to wake. It shows the place whether you've been
  there or not, the land instead of a chart when you're under a roof and it isn't, and an arrow at the rim for a spot that's
  off the edge. The pins go when the map's shut.
- **Follow trail** lays the gold trail to it (see above); the quest followed is marked.
- **Auto-play.** Along the top: what it's working on (and, when that isn't a quest, what it's set to do: grinding or
  dungeon runs), or that it's off. The quest it's on has a blue mark and its own line
  of what it's doing (`doing` in `src/ui/autobrain.js`, which tags every job with the quest it's for; `current` in
  `src/ui/autoplay.js`). The log is drawn again when that changes.
- **Hint**, below, while you've nothing taken on: what you should be doing (`hintOf`). In the cave, hear Lisandra out; on
  the road, follow her down; in town, see her where the road comes in, or Bram at the inn; after that, everyone with work to
  give you, the work that suits your level first, each with a Map (and the woods, for a level or two, when it's all beyond
  you yet); and once every quest is done, the Warrens and the knight on the cathedral steps.
- **Finding your way in it** (the owner: "make the quest journal nicer and easier to navigate"). Over the Active list, four
  filters, each with its count: **All**, **Tracked**, **Ready** (to hand in) and **Here** (the part of the world you're
  in), and the keys 1 to 4 for them. The part of the world you're standing in comes first, marked *You are here*, and each
  part's heading counts what's ready to hand in there. **Fold all** folds every part away (and **Open all** back); Page Up
  and Page Down go a part at a time, Home and End to the first and last (`zoneHere` in `src/ui/questlog.js`).
- Then the quests done, the papers kept, and the satchel.
- **On a phone** (held sideways, as the game wants) it takes nearly the whole screen inside the notch, a little tighter,
  with buttons a thumb can hit; its head (and the ×) stays put while the rest scrolls under a finger. It's opaque, and the
  skull and Auto, which sit over every panel, step out of its way, and off the big map's buttons while that's up. Checked at
  667 × 375 (an SE), 740 × 360, 844 × 390, 932 × 430 and an iPad's 1024 × 768: it fits, scrolls, nothing covers it, and its
  Map and the map's × work by touch. On a narrow phone the spell bar sits a little further left, clear of GUARD.

### Weapons put away

Nobody walks about with a weapon in hand unless there's been a fight (`src/core/stow.js`). In a fight, and for 15 seconds after the last of it in case there's more, arms are out; then they're put away, and drawn again in a fifth of a second when they're wanted. Under a roof of stone (the church and its catacombs, the Hollowfang Warrens, the Test Dungeon: `armedGround`) and in Lisandra's cave they're never put away.

- **You** (`Sim.stepStow` in `src/sim/sim.worker.js`): out for a shot, a spell, a guard, a blow taken, or anything awake and at you within 22 m. In first person the staff, the skull's arm and the shield's go down out of the view (`H.STOW`, with the staff's own lowering in `src/gfx/renderer.js`); in third person they're on your back and at your hip (above). A click still fires: the staff is in your hand by the time the shot leaves it.
- **The other Tessariels** (`src/sim/hero.js`): a long arm (a spear, a lance, a maul, a bow) on the back, nearly upright, under the board; a sword, a mace, a knife or a boomerang at the hip, the main hand's at the left and the other's at the right; a shield-bearer's board on the back. A bard's lute was already there.
- **The knights** (`src/sim/knight.js`): the sword at the left hip, point down and back, and the board on the back, on their rounds; in hand when the alarm's up or the black knight's about.
- Shields are a little bigger than they were on everyone (`SHIELD_SIZE`, `HERO_SHIELD`, `shieldScale`).

### The places in the land

What stands at each place in `SITES` (`src/core/lands.js`) is plain geometry made in code: `src/core/sites.js` builds the old places (a function for each country) and `src/core/places.js` holds the pieces they're dressed with and the newer places. The pieces are methods mixed into the sites' `Kit` (`PIECES`): an arch (whole, broken, or in a wall), a wall with windows and doors cut in it (`pierced`), steps and decks you walk on (`steps`, `deck`: floors like the portals' terraces), tents, carts, stalls, gravestones, boats, barrels and crates, lanterns, banners, a roofed well, a palisade, a plank bridge, rocks, cairns, ricks, racks, ladders. No piece makes a cross or a T; a place's letter decides its stone and cloth (Velscour's black stone and red, Tessariel's pale stone and gilt sunburst, plain folk's neither).

- **The Bell Tower of the Four Watches** is a battered plinth, a buttressed shaft with slits under string courses, a belfry of paired arches with the four bronze bells in their frame, a parapet with pinnacles and a copper spire; steps and a porch on the south, a walled yard with the Bellwright's house, well, wood and oil stores and his ladder, and a ring of watch-stones on the knoll. The two paladins' beats are before the steps (`K.spots.bellwright`, `K.spots.hale`, z = -530.4).
- **Thornwick** (Gallows Road) and **Cinderford** (Vigil Road) are the two small towns: a palisade and gates, an inn, a market square, a watch platform, fields; a ford and bridge, a stockade and watchtower to the west, charcoal clamps, a refugees' camp. Each has a seal inside its wall.
- **New lesser places**: the Howling Mouth, the Cairnfield, the Sunken Mile, Ravens' Tor (its stair can be climbed), the Charred Mill, and three beside roads: the Moor Wayhouse, the Old Toll, Ossery Quarry. Paths lead to the ones off a road (`ROUTES`).
- **Blackvigil's outside** has towers along its curtain, galleries on corbels, slits, a portcullis, and out on the approach a spiked ditch-line with a bridge and a barbican. The ditch is a walled bed of stakes at grade: the land isn't dug.
- Somebody can be stood at a place by its spot (`buildSites().spots`, `[x, y, z, yaw]`): `thornwick_inn`, `thornwick_cross`, `thornwick_gate`, `cinderford_watch`, `cinderford_kiln`, `cinderford_camp`, `frostwatch_yard`, and one at most other places (`node tools/lands/check-sites.mjs --spots` lists them).

`node tools/lands/check-sites.mjs` fails if a collider stands on a road, a seal, a spot or the ground kept for a dungeon's portal (before Blackvigil's gate, the Howling Mouth's middle), and prints the triangle count. The places out in the land are about 75,000 triangles (15,000 before this pass), drawn in the village's one call. Looked at in headless pictures on a software GPU (`tools/world/views.mjs`); not walked by a person, and not measured for frame time.

**Inside the Bell Tower.** The tower and the Bellwright's house are hollow, built in `src/core/belltower.js` (`buildTower`, `buildHouse`; `belltower` in `src/core/sites.js` calls them). Each has a real door, E to open and E to shut: the tower's pointed oak door (id 19) and the house's (id 20) are leaves from `assets/game/items/doors.glb`, swung by `src/items/doors.js` like the town's; the land's doors come from `buildSites().doors`, and `World` stands their shut and open boxes in the site grid. Door ids go in a 24-bit mask (`INPUT.DOORS`), so keep new ones under 24. In the tower a stone flight and seven oak ones climb the walls round the open well, landing at each corner, lit by lamps on the landings and by the slits; the stair is one stacked floor (`stack` on a platform: the highest of its rects at or under your feet), which only the player is given a height on, so nothing else climbs it. At the top, the belfry floor under the frame: four oak posts, the beams the bells' gudgeons turn on, and four bells (`BELLS`: the tenor, D, on the south; the third, E; the second, F sharp; the treble, G), each on a headstock with a wheel and its rope down to the floor through an iron guide. Stand at a rope, E: `src/items/bells.js` swings that bell, and each pull swings it higher (to 62 degrees); at each end of a swing, if it's swinging past 16 degrees, the sound bow meets the clapper and it strikes, louder the higher it swings, until it dies away (about 12 seconds to a third). The bells are the render thread's alone, like the doors: their models are `assets/game/items/bells.glb`, made in Blender by `tools/belltower/bells.py`, and their sound is made in the page (`bell` in `src/audio.js`: a bell's partials over the note, the hum an octave down ringing longest, heard far off). The house has a hearth, a bed, a table and a shelf, and windows with shutters. Inside both, the light is a room's (`INDOORS`, read by `src/gfx/shaders.js`) and the third-person camera stays low (`underRoof`, read by `src/sim/sim.worker.js`). Seen in a real Chrome off screen: the climb takes about ten seconds; never played by a human, nor heard by one.

**More than two kinds of stone.** The places and the party dungeons were built from two paintings of masonry, `stone` and `rubble`, and their tinted copies: Blackvigil's outside was 84% one of them, the abbey 83%, the keep's halls 57%. Four more are in the static array now, taken from the catacombs' own paintings (none with a mark on it) by `python tools/village/more_stone.py`, which lays each three across and two up in the array's shape and adds it to the end of `assets/game/tex/manifest.json`: `block` (coursed blocks), `course` (rough coursed wall), `ashlar` (big dressed stone) and `flags` (a flagged floor). They take the tints like any other (`dark:block`, `pale:ashlar`, `frost:course`), and `TILE` in `src/core/sites.js` says how far one repeat goes (a third number for a floor's other way). Where they went: Blackvigil's curtain in black blocks, its towers coursed or dressed and the great block of the keep dressed; the dungeons' portal terraces; the abbey's long walls dressed and its west front in blocks; Khel's wall and towers; Frostwatch's wall; the bell tower's shaft; the obelisks' ring flagged; and inside the dungeons each room can have its own (`rock`, `seam`, `foot`, `ground` on a room: the keep's wards and halls in grey block and ashlar on flags, black where his sorcerers, his chapel and his throne are; the Warrens' feasting hall and thrones flagged; the Deeps' Goat-King's hall rimed coursework). `node --test tests/lair-dress.test.mjs` checks that every painting asked for exists and that no one painting is most of a dungeon. The four cost about 12 MB of texture each on a PC (a quarter of that on a phone). Seen in headless pictures on a software GPU only.

**What lies about the lairs.** The 101 lairs stood on bare ground. `src/core/lair-dress.js` (`dressLairs`, called last by `buildSites`) gives each what its kind would leave, by who lives there (`lairKind`): a goblins' or kobolds' camp its fire, logs, midden, bones and a ring of stakes; spiders their dead poles with strands strung between and what they've wrapped; the dead children, the possessed and the necromancers a plot of leaning stones and turned earth; goat men and demons a ring of black stones round a slab; a dragon or a worm a banked, scorched bed with ribs standing in it; harpies and bats their perches and a nest; a wolf its den under boulders; Velscour's knights and the plague's a picket of stakes and a cold fire. It's for the eye only: nothing in it has a collider, so no fight and no path changes; it's kept low or out at the rim; nothing is laid on a road, in water, on a seal, on a spot where somebody stands or inside anything built; and it has no cloth and no mark of either side. About 33,000 triangles in all (the places are 261,000 with it: `node tools/lands/check-sites.mjs`).

### Roads and paths

The land has one road system now (`src/core/roads.js`), and everything uses it: the ground's shader draws it, both maps draw it, the other Tessariels walk it, and so do auto-play and the quest trail.

- **The ways.** The old ones stay (the town's paths and the Long Road in `src/core/terrain.js`, the named roads and outpost trails in `ROUTES`, `src/core/lands.js`). On top of them, `node tools/roads/lay.mjs` lays about 1,000 more, some 237 km of roads, lanes and footpaths, into `src/core/roads-data.js`. It links every place, every delve's portal, the standing battles, the hunting grounds, the lairs and camps in the woods round Bellmourn, a ring of waymarks round the town and a lattice over the open country. It also lays footpaths out to the outposts and the things to find. Each way is the cheapest walk over an 8 m grid: slopes cost more, water and anything built can't be crossed, and a square already on a road costs a third, so the new ways join the old ones instead of running beside them. No way crosses a lair out in the land (no closer than its width plus the lair's plus 8 m), a tear's spot (8 m clear) or a thing to find (4 m clear). Nor does a way cross a delve's terrace or the flight up it (`portalStair(d).boxes` in `src/core/sites.js`): they're walked on, so they were never among the walls the tool kept off, and four ways ran over them. A way to a portal ends a few strides out in front of the foot of its steps. Each way is cut short of anything built it would run into. **Never edit `roads-data.js` by hand.** After moving a place, a lair, an outpost or a road, run the tool again, then `node tools/lands/check-sites.mjs` and `node --test tests/roads.test.mjs`.
- **What they're laid with.** Each way's class (`great`, `road`, `lane`, `path`) and where it runs decide its surface (`surfaceOf`): flagstones on the great roads near the towns and in stretches along them, setts on the roads and lanes coming into a town, gravel and stones between, earth on the footpaths, black cinders in the Ashen Waste and planks on the fen's lanes and paths. The seven surfaces are desert tiles from `assets/desert`, palette-swapped to this country's greys and browns by `python tools/roads/build_tex.py`. They are ground layers 18 to 24 in `assets/game/tex/manifest.json`. On a PC they add about 78 MB of texture, on a phone about 5 MB.
- **Drawn sharp at any distance.** The ground's shader no longer reads the roads from the far ground map (5.5 m to a texel, so they blurred into nothing) or from a 128 m patch round you. It works each way out per pixel from two storage buffers (`roadSegments`: every stretch, filed in 64 m squares, at most `RD_MAX` per square). A way has a hard edge, ragged on earth and nearly straight on stone, a darker worn verge, ruts down the earth ones, and its own ground. Setts, flags and planks are laid square to the way. A far way is drawn a little wider, so from a hilltop it still reads as a line across the land. Trees are cleared from the new ways, and kerb stones line them, as they did the old roads (`src/core/forest.js`, `src/core/rocks.js`).
- **What lines them.** `src/core/roadside.js` (`dressRoads`, called last by `buildSites`) adds:
  - a signpost at each crossing, its arms (plain boards, each at its own height) down the ways that leave it
  - a squat milestone every half kilometre or so on the bigger roads
  - lanterns on posts and lengths of fence coming into a town, with hayricks, troughs, woodpiles, goods and benches in its fields
  - lights for the dark, only where they're called for: lanterns down both sides of a road or lane coming into a town (every other stretch close in, every third out to about 320 m, and on a footpath only its last 60 m), a lantern at each crossing of lanes or bigger roads, and one across from every other milestone on the roads, so a long dark road has a light to walk to every kilometre or so. Out in the wilds the odd waystop fire on a road or lane is still burning. Each lantern is a light the renderer can light (`buildSites().lamps`, joined to the town's in `src/gfx/renderer.js`): about 200 lanterns and a handful of fires, a warm pool some 4 m round under each. The nearest few are lit, as in town (12 on a PC, 2 on a phone); a phone has the lanterns but not the fires
  - out in the wilds, now and then: a boulder at the edge, a cart (whole, loaded or wrecked), a cold fire with a log either side, stumps, a cairn

  Nothing stands on a way, in water, on a steep bank, in a town or a place, at an outpost or a lair, or in anything built. What would stop a body (posts, fences, carts, big rocks) is built on phones too; the rest is a PC's. That is about 1,700 pieces and 160 signposts.
- **On the maps.** `src/ui/map.js` draws every way as a line over the papers (`drawWays`), sharp at any zoom, styled by class: great roads wide with a dark edge, roads and lanes narrower, footpaths broken until you're close. Where you haven't been yet, the great roads, roads and lanes show faintly through the dark (you know there's a road, not what's on it). The town's paper never drew the roads out of town; the cathedral's paths on the map were the hunters' paths drawn as faint dirt.
- **Walked.** `roadGraph` (a node every 20 m along every road and path, joined where they meet; not the Fall) and `overLand` (A*, a metre over open ground costing `off` metres of road) are shared by:
  - **The other Tessariels** (`src/sim/hero.js`). They leave town by its streets and go down the roads to their hunts, and come home by the roads too. A new pastime, the **journey** (`ACTIVITIES`, and the `journey` places in `PLACES`), walks one or two of them at a stroll to a town or place down the roads (Millhaven, Thornwick, Cinderford, Sallowmere, the Moor Wayhouse and others; none of Velscour's), keeps them there a while, and brings them home. About a third start the session already out on a road somewhere. They talk on the road with `travel_chatter` only; `script.json` is unchanged.
  - **Auto-play** (`planWay` in `src/ui/autobrain.js`). Its long way is worked out on the same graph: onto the nearest point of a road (`onRoad`, a point along a stretch, not only a node), along the roads, and off at the point nearest where it's going. Across country costs 4 metres of road a metre (it was 1.6, and it went straight across country most of the time). Ground it's keeping off (a lair it isn't ready for, as far as its monsters would see it pass; a knight's post) costs 25 a metre walked through it, by road or not. It goes through the woken seals as before, in a few milliseconds (about 6 at level 1, with hundreds of lairs to keep clear of: it was 19, and over 100 with every seal awake). See "Getting about" under Auto-play.
  - **The quest trail** (`src/ui/trail.js`). It uses the same `overLand` instead of its own copy of the roads.

Checked: `node --test tests/roads.test.mjs` covers the laid ways, the shader's squares, that from Bellmourn the roads reach every town (at most 1.45 times the straight line, at least 85% of it on a road), that the roadside dressing is the same each time and a phone is stopped by what a PC is, and the journeys. Seen in headless Chrome shots (`node tools/roads/shoot.mjs <views.json> <port>`), with the heroes run headless (every sample of a hero on the road out or home was within 30 m of a road). The road lights are checked there too (a light in every lantern, each on a way, a few hundred, no fires on a phone) and were seen in night shots. **Not yet:** walked by a person; seen on a phone; the heroes' journeys watched in the game; the extra textures and buffers measured with `tools/phone_memory.mjs`; whether the lanterns are bright enough, or too many, for the owner's taste (their light: `lantern` in `src/core/roadside.js`).

### The land: who lives in it, what besets it, and the quests that take you out

**Monsters by country.** `LAIRS` in `src/core/tripo-monsters.js` holds 101 lairs now (30 before): something at or near every place that isn't a safe town, and beside every road every few hundred metres to a kilometre, 45 to 110 m off to one side so a traveller sees it and isn't on top of it. Each country has its own (goblins, kobolds, spiders, wolves and goat men in the Darkwood and on the Downs; the drowned on the fen and the Sunken Mile; red goblins, kobolds in Ossery Quarry and a warband of seven in the Rustwood; Velscour's patrols thickening along the Vigil Road, with his lancers, casters, plague knights and bone giants out on the Waste; the dead and their keepers on the Barrow Moor; white goat men, wolves, the things at the Howling Mouth and the queen on Ravens' Tor in the fells; plague, demons and the possessed in the Gallowswood). They're few and weak near Bellmourn and many and hard far out, and all 68 models stand somewhere. A lair's lists are thinned to what the roster holds when it's stood up (`lairFor`), so a body that isn't made yet can be named. `node tools/monsters/place-lairs.mjs` finds a sound spot for a wanted lair: off the roads, the places, the water, steep ground and the tumblers' and jellies' camps, Velscour's knights half a kilometre from any seal, and no spot's neighbours within 235 m more than the twelve body slots can stand up. Every far lair has its glade (`src/core/hunts.js`, now looked up through a grid: every pine asks). The jellies have a camp at the Sunken Mile; the other Tessariels hunt at three of the nearer lairs (`PLACES` in `src/core/heroes.js`), though a lair only stands while you're within its `wake`, so they find one empty unless you're there.

**People out in the land.** Seven villagers are posted in the small towns and the fort: Dorcas Pym, Osric Thorne and Wymond Ebb at Thornwick; Sergeant Hasket, Colm Burrage and Ysolt Marrow at Cinderford; Hew Garrick at Frostwatch (`POSTED` in `src/folk/people.js`; who they are: `tools/folk/cast.md`). They're townsfolk in every way that shows: the same bodies (recoloured copies: `tools/folk/posted_swaps.py`), the same thread and buffer, so the talk panel, the marks over their heads, balloons, shadows, bumping and the trail to them all work as in Bellmourn. What's different is one job, `posted` (`src/folk/brain.js`): no house, bed or day; they stand at their post on the land as it lies, day and night, look at you when you're near, turn to you when you're close, and never run. They take the last seven of the folk buffer's 48 places (`FOLK_MAX`), so an eighth needs it raised. Ser Hale Orrowick, Paladin of the Fifth Watch, stands beside the Bellwright and is talked to the same way he is (`BEYOND` in `src/folk/lines/beyond.js`; his body is the knight flagged `hale` in `src/core/knights.js`).

**Quests.** Forty more (`src/folk/land-quests.js`, every word in `src/folk/lines/land.js`): four that send you out of Bellmourn to the new people (every hub is led to by a quest: a `talk` step to its giver, with the trail and the mark across the land), four that pass you on from one person of a hub to the next and end with them (`end: true` on a `talk` step: paid where it's said), four troubles out in the land given in Bellmourn, the troubles round each small town and the fort (their own lairs, by key), two more in the catacombs, four in the Hollowfang Warrens, four in the Howling Deeps, and six in Blackvigil Keep (Sergeant Hasket's to its portal, then Ser Hale's five, ending with the Castellan). New kinds of step (`src/folk/quests.js`): `enter`, `kill` and `visit` take any of the land's places by its key, a party dungeon by its (`warrens`, `blackvigil`, `deeps`: down inside it) or `lair:<key>`, the ground round a lair; `kill` takes `foe`, the monsters' groups that count; `boss` is done when that dungeon boss dies (the sim's `DELVE.BOSS_DOWN`, handed on in `src/main.js`; one that fell before the quest was taken counts, and is kept in the save as a flag); `bring` takes `at`. The trail leads to a lair's glade, a place, or a dungeon's portal out in the land (`placeSpot`); down in a dungeon it leads nowhere, and the chart does.

**And eight more for the four later delves** (see "Four more delves"), two each: one to the place, in at its portal and
to its first boss, and one for the rest of it down to its last. Sabine Moss's, after the Sunken Mile, for the Drowned
Vaults (Under the Mile, What Sank the Mile); Orrin Vey's, after the quarry, for the Sporehold (The Ring Below, What It
Fruits From); Dorcas Pym's at Thornwick for the Hollow Playhouse, whose players took her six rooms three winters back
and owe her for eleven suppers (The Winter Company, Last Night of the Run); and Jory Pell's, after the wayhouse, for
the Kingsbarrow (Sung Open, The King Under the Moor). Each second one tells you its bosses' rules in the giver's own
words before you go.

Checked: `node --test tests/quests-beyond.test.mjs` takes, walks and hands in every one of the forty-eight with made-up reports, checks every giver, place, lair, monster group and boss they name, the lines' lengths, that neither letter is named beside the other in any line, that no lair is in a place, on a road or in water or crowds the slots, runs the posted through a day and a night on the town's own brain, and checks that every posted person, hub and dungeon is where some quest that can be come by from Bellmourn sends you. In the headless game the posted people stand at their posts with their marks over them (one seen, at Thornwick's inn; the townsfolk's bodies load nearest you first, so a small town's are there when you arrive). Auto-play knows all of it (see "Auto-play"). Nobody has played a quest through by hand in the browser; the risen in the woods have no ground at the Cairnfield or the barrows (their graveyards are the town's own); the map shows no quest marks.

### The living land: outposts, tears, meetings and the sides at war

The land between the roads was empty: 101 lairs over 120 square kilometres. Now something stands, opens or walks up
every few hundred metres of it (`src/core/wilds.js` says who and what, `src/core/wilds-data.js` where, written by
`node tools/wilds/place.mjs`; `docs/LIVING-LAND.md` is the state of the work and what's left). Skyrim's land and RIFT's
rifts and invasions are what it's after.

- **A hundred new kinds of monster** (`WILD_VARIANTS`): each an old body in a new palette, at a new size, under a new
  name, with numbers, tricks and a spell of its own. Mossback, mire, Emberfang and frost goblins; delver, snow, rust and
  ash kobolds and a storm-shaman; grave waifs, barrow thralls, bone sentinels, the Barrow King; the drowned; wood, frost,
  rust and ash spiders and spiderlings; hill, rime and cinder rams; wolfkin and white howlers; dusk bats; storm harpies;
  cinder whelps, marsh, frost and ash drakes (the dragons' models at half size), sand, ice and bog worms; dream-eaters,
  scarecrows, hollow effigies; the plague's own; cultists, pyromancers, rime witches, storm-callers, stone-seers, each
  casting its own element; Velscour's sergeants, sorcerers and magisters; six tear lords and three colossi. Fifteen new
  palettes are in `assets/monsters/tripo/palettes.json`. The life bar shows a new kind's own name. All 68 models live
  somewhere.
- **388 outposts** held by 35 factions, each country its own (`COUNTRY_FACTIONS`): goblin stockades, kobold diggings,
  graveyards, barrows, stone rings, covens, spiders' hollows, roosts, dens, drakes' beds, haunted ruins, scarecrow
  fields, pest camps, and in the Ashen Waste only, Velscour's black forts and watchtowers with his knights, lancers and
  sorcerers. Each is a lair with a chief (so it has its glade, wakes, sleeps and comes back like any other, in eight
  minutes), built by `src/core/wild-dress.js`. 171 have a trail from the nearest road, drawn on the map with a lozenge
  for each outpost. Finding one pays a little; emptying one pays more and leaves a chest's worth.
- **Tears.** 221 spots where the world can tear, two kinds a country out of six (ember, rime, the grave, rot, the brood,
  storm), 42% open at any time and turning over every thirteen minutes. An open one is a column of light you see from
  170 m. Walk into it: a first wave, a second under a leader, a bonus wave against a 45 second clock if the first two
  took under 80, then its lord; every third sealed, a colossus. Sealing pays experience and a hoard. Leave and it waits.
- **Meetings.** Walk for a while with nothing about and one of seven things is stood 70 to 95 m ahead: a pack on the
  prowl, a skirmish between two sides, a warband marching the road at you, a named chief out with two of his own, a
  ritual to stop inside 50 seconds (or fight what it raises), two sorcerers duelling, a drake.
- **The sides at war.** Monsters of different sides (`side` on a faction; `TRUCES` for who leaves whom alone) fight each
  other where they meet, and leave you be unless you hurt one or walk into it. Twelve battles stand beside the roads for
  good and come back five minutes after they're done. What they kill leaves you nothing.
- **Raids on the small towns.** Stand in or by Thornwick, Cinderford, Frostwatch, Millhaven or its farm for a minute or
  two and something comes down the road at it: a chief and four, then a second band from another side. Up to three of
  the other Tessariels who've nothing on come out of the town's seal to hold it with you (`answer` in `src/sim/hero.js`:
  whole idle parties or loners, never anyone hired or in your sight), fight the raiders as they would a hunting ground's,
  and go home after. Holding it pays well; walking away is told too. Not again at that town for ten or fifteen minutes.
- **Help at a tear.** Six times in ten, one or two of them come to a tear's second wave.
- **A bounty.** Walk into Bellmourn or one of those towns with none in hand and its people name the chief of an outpost
  some way off. The tracker shows how far and which way whenever nothing else is on; emptying that outpost pays three
  times over and a hoard. Kept in the save.
- **Auto-play does all of it** (`wildJob` in `src/ui/autobrain.js`, from what `calls` in `src/ui/wilds.js` says is
  on): it holds a town that's raided, walks into an open tear it's within a level of (only when it's whole, and gives one
  up for ten minutes once it's had to run), goes over to anything left lying within sixty metres, and when it has
  nothing nearer to do goes after the bounty in hand if it's up to it. Hiring a party, its quests and its errands still
  come first. `node tools/autoplay/check.mjs` fails if the land calls it to something it has no answer for
  (`WILD_CALLS`). Watched in the browser with nothing able to hurt it: a tear found, walked into and sealed; a raid on
  Thornwick held; a bounty walked to, fought and paid; a tear above its level left alone.
- **The posted villagers say something** over their heads when their town is raided, at the second band and when it's
  held (`RAID_WORDS` in `src/ui/wilds.js`); they keep their posts. The music stings when a raid begins, a colossus
  comes, a tear is sealed, a town is held, a bounty is paid and an outpost is found.
- **247 small things to find**: a broken cart, a lonely grave, a cairn, a cold camp, a hide, a well. Each glints, and
  pays the first time you walk up to it.

A banner tells what's begun and ended and a tracker under it shows a tear's wave, count and clock (`src/ui/wilds.js`).
What you've found and opened is kept in the save. Checked: `node --test tests/wilds.test.mjs` and
`node tools/wilds/play.mjs`, which plays all of it in the sim with no page. Seen in the browser: a fort, a stockade, a
graveyard, diggings, a barrow, a watchtower, a ruin, a scarecrow field, a pest camp, a wrecked wagon, a tear by day and by
night, a skirmish, a raid's banner and a bounty's, and the tracker in a phone's top stack. GPU time a frame at three spots
(1024x768, this machine) was 9.4 to 12.3 ms, against 11.3 to 14.7 ms on a build from before any of this: no cost that
shows. The places are 342,000 triangles on a PC (261,000 before); a phone's land leaves the outposts' fences, tents and
stones out and is no bigger than it was (`tests/sites-lean.test.mjs`). **Nobody has played it by hand; a coven, a nest,
a roost, a den and a drake's bed haven't been looked at; no real phone has run it.**

### The set pieces: twenty lairs with a rule of their own

A lair of the land was three to five of something, shot for ten to thirty seconds: `node tools/setpieces/play.mjs
lair:dark_wolf_w` plays one with a scripted wizard of its level in decent gear, and of six tried, that wizard won five
standing still. Twenty of the lairs are now a **set piece** each: a fight with one rule that no other fight has
(`src/core/setpieces.js` says which lairs, and each rule in a sentence; `src/sim/setpieces.js` is the fights). Nothing in
the land moved for them: each stands at a lair that was there, with the same quests sending you to it.

| Level | Where (lair) | The fight | What it asks of your hands |
| --- | --- | --- | --- |
| 1 | `lost_children` | The Lantern-Child | Kill the one that carries the light first: the rest go blind |
| 2 | `goblin_camp` | The Powder Cache | Stand on their powder till the fire-pot's thrown, then run: it blows them up |
| 4 | `dark_children_s` | The Little Choir | Run *to* the singer: the only quiet is at its feet |
| 5 | `mill_dolls` | The Miller's Company | Hard while they stand still: turn on one as it creeps |
| 6 | `werewolf` | Greymuzzle | Sidestep the pounce, strike it while it's winded |
| 6 | `goat_ring` | The Ring of Horns | Stand between the Ram-Father and a goat, so its charge runs on into him |
| 6 | `cairn_keepers` | The Keeper of the Cairns | Three blows on him before his chant's ring fills |
| 8 | `falls_drake` | Cindermaw | Stand close and be out of three breaths: then it's spent |
| 9 | `thorn_stragglers` | The Stragglers' Fever | Fevered, run one of them down and touch it |
| 9 | `sallow_drowned` | The Drowned Bride | Be out of her reach when she reaches: it hauls her out of the lake |
| 9 | `wayhouse_dead` | The Wayhouse Dead | Finish what falls where it lies: three blows, or one of fire |
| 10 | `barrow_lords` | The Two Who Share a Grave | Wear both down, kill them within eight seconds of each other |
| 11 | `toll_ambush` | The Toll-Taker | Don't strike him while his hand's out |
| 11 | `rust_bat` | The Blind Bat | Stand still and cast nothing as its shriek goes over you |
| 12 | `moor_golem` | The Moor-Walker | Jump the ring its stamp sends out |
| 13 | `fungal_brood` | The Fungal Mother | Lead her brood out of her ring before you kill them |
| 13 | `gallows_demons` | The Three Who Sway | Three sway together, two aren't there: strike the one out of step |
| 14 | `maiden_coven` | The Maiden Coven | One ward between three: strike the one with the gold ring, and follow it |
| 15 | `waste_lancers` | The Lancers' Line | Walk round behind a lancer: his shield only faces front |
| 16 | `fen_worm` | Old Gulper | When it dives, throw a spell at the ground away from you: it comes up there |

**What they all hold to.**

- **One rule, told three times.** As you come on it, a banner with its name and what to do (`tell`: an instruction with a
  verb in it, not a riddle: the first draft's were riddles, and a critic said so). As it happens, a line on the ticker
  (`calls`). And the rule itself, said again on the ticker, the first time not knowing it costs you (`T.call(F, name,
  every, true)`).
- **A gold ring under a monster means one thing in all twenty:** it's open, strike now (`T.open`). A zero-damage mark is
  also the fights' only instrument panel: a ring filling at a chanter's feet, a hollow ring while a hand is out, three
  embers behind a drake for its three breaths, the reach round the Fungal Mother.
- **Nothing locks.** A player who never learns the rule still wins, slower and bloodier; each fight's comment says how
  (`// Not knowing:`), and `tests/setpieces.test.mjs` fails a fight that doesn't say.
- **Everything that hurts is a mark or a shot of `sim.perils`**, so the party and auto-play read it as they read any
  other. What isn't a mark to be out of is said by `order(F, body)`: what someone who knew the rule would do just now
  (somewhere to be, not a step, which of them to strike or none, which way to look). The party does the first two
  (`src/sim/hero.js`), auto-play all of it (posted with the perils, `src/sim/perils.js` post; `tactics` in
  `src/ui/autowarrens.js`; `delve` and `combat` in `src/ui/autobrain.js`).
- **No new body, picture or sound.** The named ones (`SET_VARIANTS`: the Ram-Father, Greymuzzle, Cindermaw, Old Gulper
  and ten more) are the land's own bodies at a new size, as the Warrens' bosses are, loaded when you come near and not
  before. A set piece's bodies have more life than their kind (`life` on each fight: a rule has to come round three
  times to be a rule).
- **Paid once in full.** The first time one falls: experience, three drops and a count of how many of the twenty you've
  done, kept in the save; after that, as a lair's chief is (`WILD.SET_DOWN` in `src/ui/wilds.js`).

**The hooks they needed** (each one line, each for anything to use): a body's `take(sim, fromX, fromZ, elem)` (how much
of a spell gets through, by where it came from) and `onSpell(sim, dealt, elem, fromX, fromZ, x, z)` (its answer to being
struck) in `Casting.hurt`; `castAt`, `castN`, `landAt` and `landN` on the casting (when you last loosed a spell, and where
a bolt last landed); a mark's `then(mark, perils, inside, struck)` now says whom it hurt as well as who stood in it (a
roll through it isn't a hit); a lair's `all` (every body by name) in `TripoWorld.wake`.

**How they're judged, since nobody can measure fun.** `node tools/setpieces/play.mjs` plays each fight in the sim with no
page, four ways: a wizard who **knows** the rule (does what `order` says), one who's **naive** (shoots what's nearest),
one who's **slow** (knows, but sees everything half a second late, as a person does) and one who stands **still**. All
keep out of what's marked except the last. `node tools/setpieces/judge.mjs` reads its numbers and holds each fight to
nine things a fight that's any good has: *fair* (knowing wins), *humane* (so does slow), *teeth* (still dies), *worth*
(naive pays for it in time, blood or losses), *no lock* (everyone finishes), *length* (30 to 120 s), *tension* (life
goes under 85% and not under 15%), *rhythm* (the rule comes round four to fourteen times a minute, never twelve seconds
without hurting something) and *payoff* (open a tenth to a half of the fight). The first three failing means broken;
the rest mean dull. Two critics read the designs cold before any of that, and their notes rebuilt three fights and
changed something in every one of the other seventeen. After eleven rounds: 5 pass all nine, 15 fall short of one to
three, none is broken. Most of the shortfall is `worth` and `tension`, which a test player with perfect reflexes can't
help passing wherever the rule is drawn on the ground (`docs/SET-PIECES.md` has each fight's numbers, and the three to
doubt first). The woods' own dead hold off from a set piece while it stands (`stepWoods` in `src/sim/undead.js`): they
were killing whoever fought Greymuzzle. So do the jellies (`GRUDGE`, `KEEP_OFF` in `src/sim/slimes.js`): none takes you
for prey by sight while one stands within eighty metres, and the calm ones keep off; Old Gulper's fen is a camp's own
ground, and its jellies were what killed whoever fought him.

**Checked:** `node --test tests/setpieces.test.mjs` (each whole, at its lair, words short enough, no two alike, enough
bodies for every quest that counts kills there, Velscour's own only in his country), the two tools above, and
`node tools/autoplay/check.mjs`. **Not seen:** any of it, on a screen. They were made on a machine whose software GPU
loses its device in seconds, so no picture of one exists. Whether a gold ring under a goat reads at a glance, whether the
dolls' creak is heard, and whether any of it is fun in the hand are for whoever plays it first; `docs/SET-PIECES.md`
lists what to look at.

### The cathedral and the catacombs

Out east of the village, along the church road and 60 m past the last of the town, through the great door at x = 156: the nave, the pulpit, the back office, a long stair, then the Bell Crypt, Reliquary, Gallery, Ossuary, Founders' Hall, Abbots' Gallery and Tomb. Undead are stood at the catacombs' spawn points as you go down (`stepCatacombs` in `src/sim/undead.js`), reusing bodies, because there are more places than bodies. Each place is filled once while you're down there, and again once you've been up out of the catacombs four minutes (`RISE_AGAIN`). Your hired party fights there with you; the other Tessariels keep out of the church.

Where it all stands is two numbers, `CHURCH_X` and `CHURCH_Z` in `src/core/church.js`. `build_interior.py` lays the church out where it was first drawn (the door at x = 66) and moves every piece of it by them; the game reads them wherever it cares where the church is: the ground it's levelled on, the knight, the Hydra's pit, the catacombs' lords, the shaders' `indoorAt`, the map, saves made inside it. To move it again, change them, rebuild the interior and run the checks below. Its first ground, x = 58 to 124, is left levelled and clear of pines for the town.

Below, what makes it a catacomb is built, not painted: tiers of burial niches (loculi) in the Gallery, arched wall tombs (arcosolia) cut back into the walls, two side chambers (cubicula), light wells (lucernaria) in the Gallery, Hall and Tomb, candelabras and hanging wheels of candles, kerbs, gutters, ledger slabs and a lit lane to each altar. Tiles marked `deep` in `manifest.json` are weathered by the `params.z < 0` block in the STATIC shader: deeper relief, mortar and cavities, damp runs, a tide line and standing water. Value 2 also mixes two shifted copies of the tile so it stops repeating; keep that off anything with block courses, or the wall reads as mush. The village has no such tiles, so it's untouched. Underground the frame lights twice the tier's count of lamps (a phone keeps its two). Each room's flames have their own colour: see `hue` in `below()`.

- `tools/interior/cut_sheets.py` cuts the texture sheets, `build_assets.py` makes the game's textures, and `build_interior.py` builds the geometry when run in Blender.
- `node tools/interior/check.mjs` walks the whole route and checks every spawn can be reached. The spawns past the Mourning Rift's gap are left out, since nothing can walk there.
- `node tools/interior/homes.mjs` walks in, up, round, down and out of every house. `node tools/interior/gulf.mjs` crosses the rift: the gap at a run and at a walk, the fall, the scaffold back up, and where the dead can't go.
- Build the village first if the houses moved: `tools/interior/build_interior.py` reads `homes` from `village.json`. In Blender with `-b --factory-startup`: `tools/village/run_build.py`, then `tools/interior/run_build.py`.
- `tools/interior/walk.js` walks the route on the player's own keys and camera, logs stuck spots and hits, and saves first-person shots. It tops up the player's health as it goes.
- `tools/interior/tour.js` and `sheet.py` take and tile the review shots. Set the page to a real size first: a tiny canvas gives blurred shots.
- `indoorAt` in the shaders treats anything below y = -6 as underground, so a catacomb ceiling must stay under that or the sun lights it.

The Mourning Rift is a side branch off the north gate of the Founders' Hall, 30 m across and 20 m down, its terraces stepping down to a narrow floor and a burning stream. The rope bridge sags 2.3 m and is missing 3 m of planks a third of the way over: a run and a jump clears it, and a jump from a walk only does from the very lip. A fall leaves you on your last legs, never dead (`FALL_SAFE` in `src/sim/player.js`), and a scaffold stair along the rift, with a brazier at its foot, brings you back up. The room across has a chest and six undead, and there's another chest on the rift floor. The design follows the Mourning Gulf in the Bellmourn repo, built here with this game's textures and his red in place of its blue. The bridge is static, it doesn't sway. The dead walk the bridge and shelves up to the gap and won't step off (a floor marked `pit`, read by `inPit` in `src/core/interior.js`). Only the player can be under the bridge, so the floors in the rift are an entry in `homes`, chosen by how high you are (`homeFloor`).

**The hill over the crypt.** The land east of the cathedral rises over the Bell Crypt and the passages beyond it, thirty metres down, and the Hill Road begins just past it. A floor down there used to be everyone's floor at any height (`floorAt` in `src/core/interior.js` has one height for each x and z), so walking over the hill dropped you through the ground into the crypt, and a step off a floor's edge in the catacombs stood you on the hill. Now whoever has their feet on the land stays on the land (`heightFor` for the player, `groundFor` for the party, the dead and the land's monsters, `groundBy` for what comes up out of the ground beside you: `src/sim/world.js`), and down below the player is put back on the last floor instead (`keepUnder` in `src/sim/player.js`). `node --test tests/over-the-crypt.test.mjs`. Found by auto-play on its way to the Bell Tower: it fell in, came up, and went round between the two for as long as it was watched.

### The village's houses and chests

All fifteen houses can be entered: furnished, with a stair and an upper floor, built in `class Home` in `tools/interior/build_interior.py`. Colliders with a `b` only stop feet above that height, which is how an upstairs has its own walls. Every door is a model (`tools/doors/model.py`, in Blender, from the pictures by way of `tools/doors/trace.py`), shut until you press E at it, and E shuts it again. `src/items/doors.js` swings them; a shut one stops you, spells and sight.  The dead and the surface creatures don't come in.

Chests (`src/items/chests.js`, placed by `chest(...)` in the builder) open on `E`, the lid swings up on its hinge and gold, gems and gear spill out. Which are open is saved. Gold is counted in the pack.

Their outsides are `house(...)` in `tools/village/build_village.py`, each drawn a quarter bigger than its plan about its front wall (`HOUSE_SCALE`), roof and all: a roof whose ridge runs front to back has a frame of its own, scaled the same about the middle of the house. The house's own timber (corner posts, the girt under the upper floor, barge boards, fascias, door frames: the material `timber`) is cut from a beam that runs the width of one of the wall paintings, so it's the same oak as the timber painted on the walls, and so is everything else of wood in the town: stalls, carts, crates, barrels, fences, the well's frame, the coffins. A piece wider than a beam (a crate's side, a counter, a coffin's lid) is cut into boards side by side, and a round one into staves (`timber_planks`). `wood`, a redder plank, is left only for the cut ends of the logs in the woodpiles. The girt is as deep as the gap between the two floors' walls. After a build, `tools/village/shots.mjs` photographs every house in the game from the front and the back (it says how, on a machine with no GPU), and `node tools/village/fences.mjs` and `paths_clear.mjs` check the fences and the lanes. Nothing indoors may reach the outside face of a wall, or it flickers through it from outdoors: one bed did (`tools/interior/patch_bed.py`).

### How the townsfolk get about

`src/folk/ground.js` works the town into a walking grid at half a metre and finds each walk with A*. A step isn't just its length: over grass it costs most of twice what it does on a road, a lane or the worn square (`GRASS`; the ways are `PATHS` in `src/core/terrain.js`, the ones the land is painted with), and more again within three cells of a wall, a fence or a stall (`BESIDE`). So people keep to the lanes where the lanes serve, cut across where the lane goes a long way round, and don't rub along walls. The way is then pulled straight only where the straight line costs no more than the way round, and its corners are rounded so nobody walks to a point and turns on it. Indoors every step costs the same: rooms are too close for it. On the way (`walkTo` in `src/folk/brain.js`), someone ahead going the same way is followed at their pace, and someone coming the other way is stepped round to the right at once. The main thread's asks for a way (auto-play's walking, the quest trail) get the plain shortest one.

`node tools/folk/tracks.mjs out.png` runs a day in the town without drawing it and puts every step anyone took outdoors on a map, over the roads and walls, with how much of the walking was on a road and how much beside a wall (82% and 3%; 31% and 21% when every way was the shortest one). `node tools/folk/life_test.mjs` runs the same day and lists anyone who got stuck (nobody for long: with the smith's day now out in his yard, two waits of a few seconds at the inn's door in a day, each walked round), and `node tools/folk/town_check.mjs` whether every door, bed, seat and work place can be walked to.

### The smith in his yard

Homunculus works outdoors, under the lean-to on the north side of his house and on the ground east of it, where the south road can see him. He is the Homunculus of VELSCOUR (Agilancer/velscour): he kept the forge at Herrington Hollow two hundred years ago and hasn't aged a day, and the reason hangs on a rack in his yard. `tools/folk/cast.md` has his history; what he and the axe say to each other is `src/folk/lines/smithy.js`.

What's there, and what he does at each:

- **The fire.** The village's stone hearth, with a bed of coals in an iron ring, and a great pair of bellows on a trestle at his right, worked by a pole overhead with a rope down to his hand. He takes the tongs up off the hearth's edge, where they lie with the iron's end in the coals, and pulls the rope: the board lifts, the leather opens, the coals come up from a dull glow to yellow, the hearth's light with them, embers go up, and the iron in the coals takes its heat.
- **The anvil**, on a block of oak banded with iron (the one that stood in his house, horn to his left). He carries the iron to it in the tongs, lays it on the face, takes his hammer up off the anvil and works a run of blows, each one down on the iron with the ring of it timed to the moment it lands and sparks off it by how hot it still is. The iron cools as he works it. Two or three heats, back to the fire between.
- **The slack tub**, half a cask of water by the eave. The iron goes into it: a hiss, and steam.
- **The bench**, along the house's wall, with a board of tools hung over it. He files the blade that lies on it, his other hand holding it down.
- **The grindstone**, out in the open. He carries the blade to it and holds it across the stone in both hands; the stone turns, and throws a stream of sparks.
- **The great axe**, hung by a chain from a rack on a slab of rimed stone: Varrow's, double-bitted, its edges like ice, a death's head on each face, runes cut in its blades that are lit of themselves. First thing every day, and now and then after, he takes the rag from his belt to it and wishes it good morning. Its runes come up while he's at it, and its light with them. It answers: a balloon of its own, over the rack. Four of the seven chains that were on it hang from the bar, and by it stands the bucket he offered it for a vessel.
- **Lights**: four torches on stakes round the yard, a lantern on a chain under the lean-to, the fire, and the axe's own cold one. The coal's in a bin by the hearth, where Dusty works; the iron's stood in a rack by the west post; the staffs he's made stand along a rail by the east one, where Wren watches him.

Everything's put back where it lives before he goes anywhere: the iron in the fire, the hammer on the anvil, the blade and the file on the bench, the rag in his belt. They stay there when he's not.

How it's made:

- `src/folk/smithy.js` holds what all of it shares. `STATIONS` is where he stands for each piece of work and which way he faces; each station has a frame of its own (he at its origin, facing +z, his left +x), and everything at it is laid out in that frame: the anvil's face, the coals, the bellows' hinge and pole, the tub, the bench, the stone, the rack. The yard is built from those numbers, the clips are made from them and the moving parts are placed by them, so they can't disagree. It also has how his hands hold things (`gripOf`), where each tool lies (`REST_AT`), the moving parts for a pull of the rope or a turn of the stone (`machines`), and `SmithKit`, which keeps the fire, the iron's heat, the stone's turning and the axe's light going and says where every piece is at any moment.
- `src/core/smithyard.js` builds what never moves, with the land's own kit in the town's own paintings (`smithYard`, called from `buildSites`), so it's drawn with the village. The hearth itself, its chimney and the lean-to's roof are the village's (`tools/village/build_village.py`). What stops a body and what lights the place (`YARD_COLLIDERS`, `YARD_LIGHTS`) have to be in `assets/game/village.json`, where the sim, the townsfolk's walking and the map look: `node tools/village/smithyard.mjs` writes them there (marked `yard`), and takes the old block-and-iron anvil and barrel out of `village.glb`. Run it after a village build, or after moving anything in the yard; `--check` says if the files have fallen behind, and so does the test.
- `src/folk/smithkit.js` has the shapes of what moves or is carried: three small meshes of rigid pieces (the tools, the bellows, the stone and the axe; the iron in the tongs; the coals), each corner on one joint of the kit (`KIT`), painted from one strip of colours (`PAINT`). A colour marked `glow` is lit of itself by as much as its mesh is told: the iron by its heat, the coals by the fire, the runes by the axe's mood. The shader for that is the bodies' own with two lines changed (`ARMOR_KIT` in `src/gfx/materials.js`): cold, such paint is iron-black; coming up, a dull deep shade of itself; at the top, its own colour and bright enough to bloom. The axe's runes are no letters (`RUNES`; the test holds them to no V and no T).
- The clips he works by are made, not taken from Lisandra's: `node tools/folk/smith_clips.mjs` works out where each hand's tool has to be at each moment on his own body, bends both arms and his back to put them there, and writes the result into `assets/game/folk/clips.*` as turns of her bones like every other clip. Run it after `tools/folk/pack_clips.py`, and after moving anything he works at. `--check` only reports how near each tool comes, and which hand can't reach what: he's a broad man with short arms (0.47 m from shoulder to wrist), which is why the bench is a high one and he stands so near the axe.
- His day is `forge` in `src/folk/brain.js`: `me.kit` says what's in his hands and what he's at. Between the clips that place his hands themselves, what he's holding is held as he carries it (`tongs_carry`, laid over his walk from the left shoulder down, or over his right hand alone for a fist). The town's thread writes the kit's joints after his own in his slot, and a few numbers after them (`KD`: fire, heat, glow, grinding, steam); `src/gfx/folktools.js` draws the meshes from that, turns the hearth's light and the axe's up and down, and throws the sparks, the steam and the embers. The blows and the quench are `work` events, as the woodpile's axe is.
- To look at him: `tools/folk/smithy.html` (served by `tools/serve.py`) shows the yard as the game builds it, his kit and Homunculus himself through the game's own pose code, drawn plainly with three.js. `?clip=bellows&at=fire` plays one clip at one station; `?live&hour=7` runs his day as the town's thread lives it. `window.smithView` drives it from a script. In the game, `bm.townRun(seconds)` runs the town on at once, to see him an hour into his work, and `tools/village/shots.mjs` takes `RUN=` and `FRAMES=` for that.
- `tests/smithy.test.mjs` runs a morning of it: the axe comes first, every blow lands on the iron, the iron's in the coals while he blows them, the blade's on the stone while it's ground, nothing leaves the yard in his hands, everything's back where it lives at dinner, the tub hisses, and the axe answers him.

The `push` clip is gone from the town: nobody's work asks for it, and it's out of the packed clips (so is `cleave`, the smith's old swing, a left-handed chop that stopped at chest height). The anvil indoors is still there, with nothing on it.

### Sound

Everything is MP3 in `assets/game/audio/`, named in `BANKS` in `src/audio.js`. The fight's and the dirt steps' sounds load before the
game starts; the rest come in the background once it has.

Music (`src/music.js`, files in `assets/game/music/`: the first Bellmourn's 29 tracks, as they were there) streams
through `<audio>` players into the Music setting's line: a set of tracks for where you are (`SETS`: the town, open
country, woods, the grim lands, the fells, the Ashen Waste, under the ground), one at a time with a quiet between; the
action tracks over it while two or more are at you (`H.THREAT`, counted in the sim's `stepStow`); and three stingers (a
seal woken, your death, a quest done or a delve's lord felled). Nothing of it plays in the opening's cave. By day the
land's voice changes every few minutes (`DAY_VOICES` in `src/ui/lands.js`: birds, cicadas in the heat, the woods' birds,
or only the wind). The calm wind plays with everything under 500 Hz cut (`BED_CUT` in `src/audio.js`): it was a low hum
under the whole game.

- **TomMusic's Free Fantasy SFX Pack** (all 204 files, `tools/audio/build_fantasy_sfx.py`): footsteps on dirt, stone, boards and water
  (`src/ui/places.js` says which is underfoot; knights in plate get the chain ones), doors and the cathedral's great doors, the
  Sexton's lock, chests, the woodpile's axe and the smith's hammer on the anvil (`blows` in `src/folk/folk.worker.js`), a lamp lit as someone
  comes home, the nearest fire's crackle, and a layer over each spell's own made sound (`src/spellsound.js`). Its 60 s beds play by
  where you are (`sounds` in `src/ui/lands.js`): the woods by day and by night, rain on the Weeping Fen and on Sallowmere's shore, a
  storm over Velscour's keep, a house's quiet, the cathedral with the storm on its roof, the catacombs, the Rift, the falls.
  The portcullis is the Test Dungeon's door. Not used anywhere yet: the sea's three beds, the beach's plain and stormy ones, the rain and storm beds
  for a house, the cave in the rain, the river stream, the chest closing, the sword sheathed, the bow's shot and its block.
- **400 Sounds Pack** (`tools/audio/build_extra_sfx.py`; the zip carries no licence): coins, gems and orbs picked up and landing, a
  scroll, robe, skull or staff taken, the spellbook and the quest log, the big map, bone snapping and gore on the undead.
- **MenuSFX** by Kevin Fowler (CC BY): the clicks of the game's own panels (`ui_*`). The title and the pause menu keep their own.

### The title, saves and settings

`src/title.js`, from Bellmourn's title screen: Blastorama Gaming's card, then Jamie Herrington's, each with glints flaring on
the edges of its letters, a sheen, gold dust and a tinkle of glass bells for every glint; then Bellmourn's logo with its
church bells ("Orthodox Church Bells Ringing", Free Sounds Library, CC BY 4.0) and the title's song ("Frozen Hearts", from
Bellmourn's music). A click, a tap or a key skips a card. The game loads behind the black, and the village isn't drawn
until you start: the title stays on black.

**New Game**, **Continue**, **Load**, **Test Dungeon** (below), **Settings**, **How to Play**. Esc (or the bars in a phone's top row) pauses: **Resume**, **Save Game**,
**Load Game**, **Settings**, **Move Buttons** (below, under the interface), **How to Play**, **Main Menu**. There are ten save slots, and the game keeps itself every 20 s
of play, whenever you pause, and when you close the pack or take something up; Continue picks up the newest of those. A save
holds where you stand and which way you face, the time played, and your pack and what's on you: loading starts the world
fresh and puts you there, so whatever was lying on the ground is gone. Saves live in `localStorage` under
`velscour.*`, so they never meet Bellmourn's on a shared host.

A save is a set of named parts (`src/saves.js`), each written and read by the system it belongs to; `player`, `stats` and
`pack` are added in `src/main.js`. Quests and the world's own state are meant to come in as parts of their own with
`addPart`: a save made before a part existed loads it as `null`, as in a new game. When a part's shape changes,
raise `SAVE_VERSION` and add a step to `MIGRATIONS`, so older saves are brought up to date as they load.

Settings: volume, music, ambience, look speed, resolution (Auto lets the frame-rate governor choose), graphics (Auto
picks from your GPU; changing it restarts the game, back to the menu with your game kept for Continue) and the frame rate
readout. **Interface in auto-play**: Always shown, or Hidden until you tap: while auto-play plays and you've left it be for
four seconds, everything over the picture is put away (`body.ui-bare`), and a tap, a click, a key or the mouse moved brings
it all back at once (that touch does nothing else). **Map in auto-play** and **Chat in auto-play** keep the corner map, and
the chat log with the speech bubbles and names over heads, on the screen while the rest is away (both kept unless set to
Hidden with the rest). A chest or a word auto-play opens itself still shows over the bare picture, and so do its banners.
**Camera**, **Talk**, **Long walks** and **Banners in auto-play**: see "Made to be watched" under Auto-play. `src/ui/autoplay.js`
(`setBare`, `bareStep`), the rules at the end of the phone part of `src/ui/hud.css`.

To change the difficulty, the numbers to reach for are `hp` and `delay` (crabs) at the top of `src/sim/sim.worker.js`, `hp` in
`Player.reset`, and `dmg` in `ATTACKS` in `src/sim/knight.js`.

### Life bars

Every enemy carries its life over its head, in the world (`src/ui/foebars.js`): each body in the snapshot that isn't one of
yours, each jelly, and each tumbler that's awake. Red once it means you harm, dull gold while it hasn't seen you. What
means you harm or has been hurt shows from 34 metres, what hasn't seen you from 18, the nearest 28 at once. Tessariel's
knights have none unless one turns on you. The bar sits over the head the sim wrote (`C.HEAD_Y`: a knight's own head, the
top of a monster, `src/sim/beast.js`), or by its kind (`TALL`); a jelly's and a tumbler's life is the last float of its
block. They're drawn over the picture, so one shows through a wall; and they stay when auto-play puts the interface away.
What a blow took stays a moment as a pale ghost on the bar and then runs down to the life (`ghostStep`); under it, a dot
for each thing on the body: burning, chilled or frozen, rotting, stunned (`C.AFF`, written by the sim from the spells'
afflictions).

The only life bar on the interface is a boss's: the frame at the top (`#foe`) is for Velscour's knights, the Gravehart,
the Bone Hydra, the werewolf, the Abyssal Mouth and any monster with 400 life or more (`isBoss`), from 34 metres; it used
to be for whatever was nearest. A dungeon's boss keeps its own frame (`src/ui/party.js`), and the other gives way to it.
Your own bars and your party's frames are as they were. `node --test tests/foe-bars.test.mjs`. Seen headless on a phone's
screen in a fight in the woods; not looked at closely over each kind of body, so check the height on the big ones.

### The interface, and a phone's screen

Everything shown over the picture is laid out by `src/ui/hud.css`, after the page's own first rules in `index.html`. The
game draws every piece of it itself, in lines (`src/ui/icons.js` for buttons and menus, `src/ui/spellglyphs.js` for the
sixty spells), so it needs nothing downloaded; painted pieces go over the drawn ones when they've been made (below).

**On a desk** (the owner's is 3440 × 1360: "clean up the interface on PC a bit"), everything grows with the screen's height
(`--du` in the desk part of `src/ui/hud.css`: a pixel on a screen 860 high or less, half as much again from about 1290 up):

- **Top left:** your frame, the level in its medal ringed by how far it is to the next, and beside it life (with its
  number), the well, breath and experience, bigger than they were. Under it your party under a heading, each frame with
  its ▶, and under the frames the four **orders** under their own heading, two by two, each a plate with its key on a cap:
  Go! (Z), To me! (X), Wait! (C) and Help! (G), with what each does on the pointer (`placeCalls` in
  `src/ui/heroplay.js` keeps them under the frames, however many). They used to lie along the foot of the screen, across
  your life bar.
- **Top right:** the corner map, bigger (212 units), the clock beside it with the time of day under it. On the map's
  frame, each with its middle on the frame's foot as a stone set in it: Velscour's skull on the lower right corner, and on
  the lower left, while auto-play plays, the Critter camera's button (a lens, gold-rimmed like the others; it was a blue C).
  Under them, the quests you track.
- **Bottom middle:** the spell bar, now in the middle, and at its end **Auto**, big, with P on its cap.
- **Bottom right**, while auto-play plays: its card (see "Auto-play"). On a screen twice as wide as it is high or wider it
  sits beside the bar, down in the corner; on a narrower one, over the bar's line. The tracked quests stop short of it.
- **Bottom left:** the chat, and under it, when they're on, the diagnostics, in short lines (they were long lines down the
  right, across the tracked quests). On a narrower screen these two stand over the bar's line too, and the chat's lines go
  out of sight at the top before they'd reach the orders.

When a boss fight's calls drop the red bar along the top (`src/ui/ticker.js`), your frame and party come down out of its
way with the map, the skull and the lens, as the clock always did (`MAKE_ROOM`).

Seen headless at 1280 × 720, 1720 × 680, 1920 × 1080, 2560 × 1080 and 3440 × 1360, with a party, auto-play and the
diagnostics up, and a phone's 844 × 390 to see it's as it was; not looked at by the owner yet.

**On a phone** (`body.touch`: `src/input.js` decides) the screen is laid out for two thumbs, and everything scales with
the screen's height, so a small phone and a tablet get the same picture:

- **Bottom right, the right thumb.** The staff's button is the big one in the corner. Round it, in reach without
  stretching: dodge to its left, jump above it, and between them the shield, when there's one on your arm and no skull in
  your hand. Round those, in a wider ring, spells one to six from the bottom up; further out, seven to nine; and
  outermost, a little smaller and edged in pale bone, the three Utility slots, 0, − and + (`SLOTS` in
  `src/ui/thumbs.js`): **a tap casts, a hold keeps casting**, as a key does on a desk (there's no separate cast button any
  more, but for the one cast the opening asks of you in the cave). The spells of each ring are evenly spaced. Over spell
  six, the run. Every button steers too: a thumb that lands on one can go on to look about.
- **Beside the ring**, only when there's something in reach: a gold button that takes, talks, opens, shuts or tries the
  door, with a picture and a word for which, and what it is said just above it.
- **Bottom left, the left thumb.** The stick comes up wherever the thumb lands, and nothing of it is drawn until a thumb is
  on it. Under where it waits, by the bottom edge, what the other Tessariels say.
- **Top left:** the medal and the three bars; what's on you under them; your party under those.
- **Top right:** the corner map, a square, which opens the big one at a tap, with the clock on one of its lower corners
  and Velscour's skull on the other, Auto beside the skull and auto-play's line under them. While auto-play plays, the
  Critter camera's lens is on the clock's left, level with Auto (`CRIT` in `src/ui/thumbs.js`; it stood over the clock's
  lower third, which the table didn't know of: the clock is in it now, `CLOCK`). Auto-play's menu keeps its head and its
  foot in place and scrolls its middle (`src/ui/autoplay.js`): on a phone Begin was below the fold, and a small phone
  got one long column. Beside the map, a row, each
  the same gap from the next: the menu (pause, save, load, settings), the pack, the spellbook (gold, with a count,
  when there are points to spend), the quest log and the view.
- **The screen's own edges.** All of it sits by the edges of the glass, not the safe area a phone keeps for its notch and
  its home bar (`--hl`, `--hr`, `--hb` in `src/ui/hud.css`): the corners are clear of a notch, and that's where thumbs
  are. Menus and panels keep the safe area.
- **Top middle, one under the other:** the bar of whoever means you harm, a great foe's own bar, what's just happened
  ("Quest begun"), and what the game has to tell you.

**The notices** (the plates over the middle, top: `note` in `src/ui/folk.js`) say only what's worth reading, and once (the
owner: "not just constantly screaming stuff... don't repeat things unless it's needed"). A quest's count (2 of 3) isn't a
notice while that quest is in the tracker, which counts it already: its card there lights instead (`bump` in
`src/ui/tracker.js`); untracked, it's one notice a quest with its count changed in place. Goods picked up are one notice
a kind, added up while it's up ("+7 iron (52)", `noteMat`), not one a pickup. The same words aren't said again within 30
seconds (a hint, two minutes), and three are up at most. Auto-play's own news, on a desk, goes in its card, not here. While
one of auto-play's banners is up, the notices stand under it and the bounty line steps out of its way.
- **A menu, the pause or the big map** has the whole screen: the thumbs and the frame are put away while it's up
  (`body.menu-up`, `body.paused`, `body.map-open`). A word with someone lays what you can say out as rows a thumb can't
  miss, with no key names; the pack's cells are as big as the height allows, with the charm pouch in its heading and
  what's in your hands said in the bar beneath; the pause and the title's menu are two columns of plates.
- **Your party**, on the left under your life: each one's frame with the ▶ that puts you in their body, and under the
  frames the four calls, Go!, To me!, Wait! and Help! (Z X C G on a keyboard), as buttons. They're over the stick's side
  of the screen, so they're laid over the stick's layer (`#touch`): a tap on them is theirs and never takes up the stick.
  So is the bar of a hero you're playing, at the top. The chat's lines under the calls grow up only as far as them.

The numbers for all of it are one table, `src/ui/thumbs.js`: where each button is from the staff's, how big, the top
row, the stick. `place()` hands them to the stylesheet, and `node --test tests/touch-hud.test.mjs` checks with them that
nothing overlaps anything else on phones from 568 x 320 up to a tablet, that the right thumb's buttons keep out of the
stick's side of the screen, that every button has a picture and something listening, and that the stylesheet's own
fall-back numbers are the table's. To move something, change the table.

**Move Buttons** (on the pause screen, a desk's or a phone's) lets the player put any of it where they like: every button
of both thumbs, each of the twelve spell slots, the stick, the top row one by one, the map, the skull, Auto and its line, the medal
and its bars, what's on you, the party, the chat and the foe's bar on a phone; on a desk the spell bar, the medal and bars,
the map, the clock, the skull, Auto, the party, the chat and the foe's bar. Drag a piece's dashed box to move it; tap one and
Bigger or Smaller grows it about its middle (60% to 180%); Reset this, Reset all, Cancel, Save. The box of buttons can be
dragged by its top out of the way. The game stays paused under it, with whatever isn't up just now (the take button, the
shield, the party, Auto's line) shown so it can be placed. Save keeps it in `localStorage` (`velscour.layout`, one layout
for a touch screen and one for a desk), and it's put up every time the game starts. Put the stick on the right half of the
screen and a thumb on the right takes up the stick instead (`input.stickRight`); a button wherever it's put still answers
its own thumb. A layout is kept as shifts from the table's places, so when the table moves (`TOUCH_PLACES` in
`src/ui/arrange.js`, put up by one each time), a phone's older layout is let go and the new places are put up. A desk's the
same, by `DESK_PLACES`: put up to 1 when your frame and party went to the top left, so a desk layout from before is let go
once.

How it moves things (`src/ui/arrange.js`): each piece keeps its place from the table and the stylesheet, and is shifted from
there by CSS's own `translate` and `scale` properties, written to one sheet (`#arrangeCss`), so the transforms the game's rules
already use (a pressed button, a centred bar) are left alone. Nothing else in the game may use those two properties (the test
says so). The shift is in units, so a layout keeps its shape from phone to phone, and anything a smaller screen would push off
its edge is brought back on as it's put up, without changing what's kept. What's read back is made safe first (`clean`): only
pieces there are, in bounds. `node --test tests/arrange.test.mjs` checks that every piece is on the page, the stylesheet it
writes, the reading back, the stick and auto-play's hiding. A new button on the HUD wants a line in `PIECES` there (the test
fails for a `.tbtn` that can't be moved).

(A slot's picture is drawn again as it's pressed, so nothing inside a button takes a touch: a thumb that landed on a
picture since replaced would never be heard lifting, and the cast would stay held.)

### The art kit: painted pieces from ChatGPT

`art/ui/bellmourn_ui_kit.zip` is the kit that goes to ChatGPT (or anyone) to paint the interface: twenty sheets, each
with its size template, what's in every cell, and the exact words for the image tool, all under one art style lock.
Inside it: `PROMPT.md` (the message to paste, with the zip attached), `STYLE.md` (the lock, and why each part of it is
there), `PROMPTS.md` (every sheet), `templates/` (one for each sheet, at its exact size, with the game's own drawing of
each picture faint in its cell), `reference/` (the painted pieces the game has already, which the set must match; a
phone's screen with each place named for its piece), and `scripts/check.py`, which the painter runs: it cuts the sheets
as the game will, shows each picture small on a button and each frame stretched, puts a phone's screen together from
what's been made, and zips the sheets to hand back.

| Sheets | What | Priority |
| --- | --- | --- |
| `buttons`, `icons_actions`, `icons_menus`, `panel` | The round buttons, the 32 icons on them and in the menus, the window frame | A: these change the whole look |
| `spells_fire` ... `spells_utility` (six), `sockets`, `rings`, `plates`, `bars` | An icon for each of the sixty spells, a school to a sheet; the spells' sockets, the level's medal, the corner map's frame, the stick; button plates, tabs, the rule; the bars | B |
| `paper`, `icons_slots`, `icons_goods`, `gems`, `icons_marks`, `app_icon` | Parchment; what goes in an empty gear slot; goods, materials and charms; the eighteen gems (six kinds, three grades; the two finest cuts are the `fine_gems` sheet, made by `tools/ui/fine_gems.py`); the marks over the heads of those with work, and what a hired companion is for; the home screen's icon | C |

Any part of it can come back, in any order. To bring it in:

    python tools/ui/import_kit.py path/to/bellmourn_ui_art.zip
    python tools/ui/import_kit.py --list            what's in, sheet by sheet

That cuts each sheet into its pictures (`tools/ui/kit/scripts/uikit.py`, the same code the kit's check runs: nothing
from the zip is run), writes them to `assets/ui/kit/` as webp, lists them in `assets/ui/kit/manifest.json`, keeps the
sheets in `art/ui/sheets/` so they can be cut again (`--recut`), and writes a contact sheet for each to
`tools/build/ui_import/` to look at. The game reads the manifest as it starts (`src/ui/skin.js`) and puts each painted
picture over its drawn one: a frame, bar or ring by `html.art-<piece>` and `--art-<piece>`, which `src/ui/hud.css`
reads; an icon over anything marked `data-ic="<name>"`; a spell's over its glyph. An empty manifest, as now, changes
nothing. `--remove <sheet>` takes one back out. The app's icon also goes into `manifest.webmanifest` and the page's head.

The list of sheets is `tools/ui/pieces.mjs`; `node tools/ui/build_kit.mjs` makes the kit from it (the templates are
drawn in a headless browser), and `tools/ui/spec.json`, which the Python reads. `--mock DIR` draws every sheet in plain
lines as stand-in art, which is how the whole round was first tried.

**All twenty sheets have come back from ChatGPT and are in the game** (`assets/ui/kit/`, 174 pictures; the sheets as
painted are in `art/ui/sheets/`). They came with true transparent backgrounds, at 1254 x 1254 where 1024 was asked for
(the cutter fits a sheet to its template), and every picture was in its cell. What was fitted to the art once it was
seen, all in the painted-pieces part of `src/ui/hud.css`: the window frame is cut 72 from each edge, its sides laid end
to end so the beading isn't drawn out; a plate's garnet ends are kept whole; the paper doll's cells are cut in nine, so
the tall one for the staff keeps its corners; the icons sit a little bigger on their buttons and are lifted, since the
leather ones are dark on a dark boss; the corner map's frame is let out a little and the map drawn in to sit inside it.
One thing in the cutter: a tab's box caught the foot of the plate above it, so a piece in a box is now the unbroken run
of rows and columns round the box's middle (`run_bbox`), and a neighbour straying into the margin is left out. Seen
with the art on an emulated phone (844 x 390) and a desk (1280 x 720): the HUD, the pack, the spellbook, a word with
someone, a letter, the journal, the pause, the big map, the skull's panels and auto-play's. Not seen on a real phone.

Check the pictures, not the file names, against the two sides (above): the frames and buttons sit over both sides'
places, so they carry neither's marks, and no lettering at all.

### The map

`src/ui/map.js`. A square map in the corner turns with you (north slides round its edge); **M** (or a tap on it, on a phone) opens the big one, and M or its × shuts it. Only what you've walked near is drawn, and what you've seen is kept in a save.

The big map is looked about freely. The **wheel** (or a **pinch**, or its + and − buttons, or the + and − keys) brings it nearer and further, from 60 m across to the whole land. A **drag** moves it: with the mouse held by the game, hold the left button and move the mouse (the sword stays still while the map's up, `mapUp` in `src/input.js`). It follows you until you move it; a double click, a double tap, **Home** or the ring button brings it back to you, and when you're off its edge a small arrow on the rim points your way. Opened from the quest log's **Map**, it's framed on where that quest takes place, with gold pins (see "The quest log"). It has a title (the country, or the place), a scale bar and north.

Under a roof both maps show the place's own chart instead, as Bellmourn's map does below ground: the passages and rooms come out of the dark as you walk them (`src/ui/undermap.js`). There's one chart each for the cathedral and its catacombs, each party dungeon (the Hollowfang Warrens, Blackvigil Keep, the Howling Deeps: one for every delve in `DELVES`) and the Test Dungeon, half a metre to a cell, made from the place's own shape: the church's floors and colliders in `interior.json`, the delves' and the hall's fields. The filling-in runs along the floor from where you stand, 16 m at most, so it stops at walls and you never see into a room you haven't found the way to. Stone is warm near the surface and cold deep down, stairs are banded, a drop is red, doors are gold ticks, and rooms are named once you've stood in them. A new place under a roof wants a `Chart` there and a line in `chartAt`.

### Auto-play

The **Auto** button sits at the end of the spell bar on a desk (bigger than the slots, P on its cap), and under Velscour's
Skull on a phone, whenever you're playing, taken from Velscour (`assets/ui/btn_auto.webp`,
and its blue glow from Velscour's `css/style.css`). The button, or **P**, brings up a menu asking what it should do, and
stops it once it's on; it needs no word. With the mouse held by the game, press P, or free the mouse (Tab, or hold Alt) and click
it. Its nav thread takes a few seconds to come up, so it isn't started until auto-play is first wanted (the pointer over the
button is enough to start it).

The menu (`MODES` in `src/ui/autobrain.js`) has four choices, and starts on the one picked last time:

- **Complete Quests.** The whole game, as below: the quests in order, the black knight, the party and the Warrens. A party
  dungeon waits for the quest that sends it down (`delveOwed` in `src/ui/autobrain.js`): it used to go down the first it
  was fit for, the Warrens at level 7 with none of its quests in hand, and came out four levels up with the quests of
  levels 4 to 12 not begun and every dungeon to do again for each quest.
- **Grind monsters for XP.** It asks where (the grinding grounds below), and does only that: no quests taken, talked
  through or handed in. It still sells, buys, mends and hires a party, and fights what comes at it.
- **Dungeon Runs.** Round every dungeon you've finished, one after another, and round again, until it's stopped
  (`DUNGEONS`, `dungeonJob` and `sweep`). The catacombs count once *The Dead Can't Wait* is done, the Bell Crypt once
  *The Toll of the Bell* is, and the Hollowfang Warrens once Venomaw has died (the clears are kept in the save with the
  party, `clears` in `src/ui/party.js`, so a Warrens cleared before this was added counts only from the next clear). A run
  of the catacombs or the crypt walks to every spot in them and puts down what's there (fifteen minutes at most, ninety
  seconds at most to reach a spot); a run of the Warrens goes through to Venomaw and out by the far portal, or on to the
  next dungeon if it's beaten back three times. Without a party fit for the Warrens it hires one if it can pay, else
  skips them that lap. With nothing finished the choice is greyed out.
- **Auto Fight.** Right where it's begun: at the nearest monster, then the next (`fightJob`, `seek`), out to 45 m, then out
  to 110 m within twice its ground. With none of those it goes round the ground it fights over, a short way each time, till
  more come (`FIGHT_ROUND`): it used to go back to where it began and stand there, "waiting for more to come".

Clicking its status line while it plays brings the menu back, to change what it's at. Esc, P or Cancel shuts the menu
without starting anything.

While it's on, the game plays itself as a player would. It works the same controls as you: the move keys, the look, the staff,
the casts, jump, dodge and E. Nothing is moved or handed to it.

- **The opening.** It waits out the cave and answers Lisandra with a name (Jamie, if nobody has yet). It walks out (and runs, once the tunnel starts coming down and she shouts for it), then
  follows her down to Bellmourn (her shelf, her steps, the path and the Long Road), a few strides behind her as she
  leads, coming up to her when she stops for it. It walks her steps; once on the road it rides its shield down the
  steep stretches, so she rides hers; and it fights the road's waves of the dead as it fights the woods'. In town it
  takes her round of the townsfolk first.
- **Quests.** It takes every quest the town has, talks each step through, and hands in. The quest log (J) marks the one
  it's working on, and says what it's doing about it. It does them in an order that suits
  its level (`PLAN` in `src/ui/autobrain.js`), and does night work by night. When something waits on the morning, it sleeps
  at the Tolling Bell.
  - **Face to face, never through a wall.** The game's own E only measures how far off someone is, so from the street
    it could take a quest, or hand one in, through the side of a house. It doesn't: before a word with anyone it asks
    the nav thread whether there's a wall or a shut door between them (`within` in `src/ui/autobrain.js`), and if there
    is it goes in at the door and round to them. A stall's keeper it still talks to over the counter. The same goes for
    a chest, anything it picks up, and the Free Company's quartermasters.
- **Getting about.** The catacombs are reached by the Sexton's door, kept well clear of the black knight's post. Down there
  it walks every room but the Mourning Rift and the room across it (`RIFT_AT`, `catacombSpots`), this floor's spots
  before the next floor's, and when a whole round of them finds nobody it leaves them for five minutes (`DRY_FOR`) and
  does other work till their dead have risen again (see "What a watched run found"). It works its way round walls and
  stands of pines by short paths a stretch at a time.
  - **By the roads, as a person goes** (`planWay` in `src/ui/autobrain.js`). Off somewhere that isn't a few strides
    off, in the town or under it, it walks to the nearest point of a road, goes down the roads, lanes and footpaths, and
    leaves them where they come nearest to where it's going. It goes through the seals it has woken when that's shorter
    (it steps onto each one it passes near). A metre across country costs it four of road (`ACROSS`), so it only leaves
    the roads where they go four times as far, or where there's no road at all. The Sorrowhorn's crown is the one place
    like that: a kilometre from the head of its stair. In the woods round the town it walks their paths, a short path from
    the nav thread to each point down them, the next one asked for as it comes up to this one, so it doesn't stop at each.
    Down a road it walks to a point at each bend (`BEND`) and every 30 m along a straight. Dragged 40 m off its road by a
    fight, it works its way out again from where it stands. It used to go straight across country whenever the roads were
    half as long again as the line: over the Sorrowhorn from the Bone Fields to the chapel, and through the woods to every
    lair.
  - **Through a seal, and on.** Through a seal for a job, it keeps to that job on the far side (`SEAL_HOLD`), and the
    lair it stops at on a long walk (`viaLair`) is one on the stretch it walks, up to the seal if there's one, and never
    one it would step through a seal to get to. Five seals in five minutes and it's going round them: it goes on foot by
    the roads for ten (`HOPS`). It used to take the lair on the straight line to the job, which from Brightwater to work
    by Bellmourn runs two kilometres over the hills: it stepped through the seal home to get to it and out by another,
    gave the lair up on the far side, chose afresh there, and went round Bellmourn, Brightwater and the Crown of Teeth
    for good (`tests/auto-roads.test.mjs`).
  - **Lairs on the way.** A lair it isn't ready for it keeps clear of by as far as its monsters would see it go by (their
    wander and their sight, and ten metres: `lairPass`), not by the whole of its wake. The roadside lairs stand 45 to
    110 m off their roads so a traveller can pass, and when it kept out of every wake it left nearly every road out of
    the town for the country: at level 1 under a quarter of its way was on a road, now it's 97%. (The wake still decides
    where it hunts and which chests it goes for.)
  - **Up a delve's steps** (`stairsOf`, from `portalStair` in `src/core/sites.js`). To a portal, or anyone on a terrace,
    it goes to a few strides out in front of the foot of the flight, then walks square on up the middle of it. Leaving,
    it goes down the middle and out from the foot first, whichever way it's then going. It used to come at a terrace from
    wherever its way left the road. On the town's ground (the Warrens') its path took no notice of the terrace at all:
    it walked into the parapet, hopped, and scrambled up the side. Its short paths across country go round a terrace
    when they're bound somewhere off it (`OVER` in `src/sim/nav.worker.js`). Before, from beside one it went up the
    steps at the terrace's end, over it, down the front, and turned to go up them again.
  - Watched headless (drawing stubbed, nothing able to hurt it but once at level 3): the town to the Warrens and back,
    to Millhaven farm at level 3 (97% of 1.9 km on the road, no fight), Thornwick (96% of 3.4 km), and up to the
    portals of Blackvigil, the Deeps, the Vaults, the Playhouse and the Kingsbarrow and back down. On every flight it was
    within 0.25 m of the middle. A hired party behind it is taken in with it before it's on the steps; going out, they
    follow its trail down. `node --test tests/auto-roads.test.mjs`.
  - **It doesn't walk into walls.** In the town, the woods round it and the catacombs it goes by a path and nothing
    else (`path` in `src/sim/nav.worker.js`). It used to walk straight at where it was going until its path came, and
    whenever there was no path at all; now it waits a moment for one, and with no way there it leaves that errand for
    later. A path keeps to the middle of a street or a room where there is one, never draws a line nearer a wall than
    a body's width and a little, and ends where a body can stand (not at someone behind a counter, or a chest in a
    corner, to be walked at).
  - **It takes corners at the corner.** It turns for the next stretch once it's at the corner, not a stride short of it,
    and it walks rather than runs by a wall, through a door, and coming up to a sharp turn (a run takes a corner wide,
    into the far wall). Down a long straight street it still runs.
  - **No turning back to where it asked from** (`trimWay`, `aheadOn` in `src/ui/autobrain.js`). A way from the nav thread
    starts where it stood when it asked, and it's gone on since. It used to turn back to that first point, touch it and
    turn round again each time a way came in: in Phobos, whose ways take the thread seconds to work out, it walked ten
    metres on and ten back down every street, every seven seconds (the owner's "weird back and forth"). Now the next of
    Phobos's ways is asked for from a point 14 m on down the one it's walking and joined on there, and any way that comes
    in is taken up from the stretch it's beside, not its first point. `node tools/autoplay/trace.mjs` watches it play
    headless and counts the turns about (`tools/autoplay/trace-read.mjs`). The town's paths and the stretches across
    country are asked for again the same way, from a point on down the one in hand.
  - **Done with a point once it's gone by** (`passWay` in `src/ui/autobrain.js`, `tests/passway.test.mjs`). The sim
    walks it on 120 times a second and auto-play thinks once a frame, so on a slow frame, at a run, it went a metre and
    more past a point between one thought and the next, and turned round to go back and touch it. Now it's done with a
    point when it's near it, when the line it went along since last frame passed by it, or when it's already on down the
    stretch after it (at that stretch's height, in Phobos). Never from the inside of a sharp bend, so it doesn't cut a
    corner into the wall the way went round; a doorway and a stair are still come at square on. Down the land's roads
    the same, wider on the shield: carving four to ten metres past a bend's point, it used to turn about and go back
    uphill to it. And it only stops to turn on the spot for what's well behind it; less than that, it slows as it turns.
    In Phobos it waits a few seconds for its first way while the city's map comes in, and a map still coming in isn't
    "No way there from here." `node tools/paths/trips.mjs` walks Phobos as auto-play does (`HITCH=n`: it thinks only
    every n-th step; `LAG=s`: each way comes in s seconds after it's asked for) and counts the turns about.
  - **Phobos by its streets** (`WAY_COST` in `src/sim/east-nav.js`). In the city a metre of the King's Mile, Ash Lane, the
    Low Road, the High Loop or the Corpse Quay costs a metre; a metre of the alleys between the blocks costs two and a
    half, and one through a house, up a stair or along the wall-walk four. It used to take whatever was shortest: from
    Chainmarket to the Pennyless' Purse, 360 m of back alleys and not a metre of street. Now 95% of its way across the
    city is on a street (`node tools/paths/streets.mjs`, `tests/east-streets.test.mjs`). Outside the wall, on the plain
    under the Sill, it keeps to the Throne Road down to the Drawbridge Gate (`plain`: a metre off the land's roads costs
    1.5 there): it used to cut straight across the plain, 13% of the way on the road, now 91%.
  - **Not back into what it ran from** (`DREAD_FOR`, `DREAD_R`). Something it can't beat yet, which it runs from, is kept
    32 m clear of, where it was last seen, for 45 s, and its way is worked out again round it. It used to run, then walk
    straight back the way it had been going, into its sight again: two minutes to and fro at the east edge of the town
    before one of Velscour's knights, on its way to the catacombs.
  - **Not torn between two jobs** (`SEAL_NEAR`, `SEAL_KEEP`, `FLIP_HOLD`). A seal it sets out to wake within 90 m it keeps to
    out to 140 m: inside the Drawbridge Gate the way to the Barbican's seal went round the gatehouse, out past 90 m, and it
    turned to a hunt whose way brought it back inside, and turned again, for fifteen minutes. And whenever its job flips
    back to one it left within forty seconds, it keeps to the one it has for thirty (`FLIP_WINDOW`; it used to take three
    turns about in twenty seconds, and the owner watched the "back and forth thinking" in between). Only turns it makes
    count: a turn held off isn't one. (They were counted as they were held off, so a hold renewed itself every think, and
    in a watched run it stood seven and a half minutes pressed into a wall on its way to Jory Pell, held to him.) And a hold
    that's getting it nowhere, ten seconds without three metres gone, is let go.
  - **Not stood talking in circles.** An option it's taken three times on the same line in one talk isn't taken again:
    one that changed nothing, chosen over and over, ran a talk to its forty turns, a minute and a half stood before Nan Dray
    at the Forkstone with things to sell.
  - **A moment at each spot of a hunt's round** (`PATROL_LOOK`), its eyes on its way: it used to stand four seconds at each,
    spinning on the spot, which down the catacombs' passages was its eyes going round and round the walls.
  - **Not into a wall when it backs off in a fight** (`escape`). It asks the nav thread how clear each of sixteen ways
    round it is (`ring` in `src/sim/nav.worker.js`) and backs off where there's room, not into the catacombs' walls.
  - **Through a door, square on, from outside and from in.** A path that goes through a doorway is taken to a place a
    pace before its middle and then to one a pace beyond (`DOORWAYS`), so it comes up to the door facing it, opens it,
    and walks through down the middle, and leaves a house the same way. It opens only the doors its path goes through,
    not every one it passes. A door it can't open yet (the Sexton's, before his quest) its paths keep clear of.
  - **Where a path ends.** At the nearest place to where it's going that a body can stand and get to: not a gap shut in
    behind a bed, which is often the nearest free floor to a chest in a corner. Going to something it means to put a
    hand to or have a word with (a chest, a thing on the ground, someone), the path ends where nothing stands between
    it and that, so it isn't sent to the far side of a wall from it. One house chest stands behind a screen with a way
    in too narrow for its half-metre grid: that one it leaves at once.
  - **Out of a pocket.** A pocket the grid calls shut in can be got into all the same. Behind the partition in the house
    with door 6 (10.75, 17.76) is a closet whose way in, between the partition's end and the corner of a crate, a body
    takes on the slant: the sim pushes a body off a box's corner as a round one (`resolve` in `src/sim/world.js`), and the
    grid's boxes have square corners (`inside`), so to the grid the gap is shut. Its paths never go in there, but a body
    can be put there (`bm.cmd(19, 0, 4, 18)` does it), walked in by hand, or shoved in. In there it used to have no path
    to anywhere, gave up every errand, and its way out (below) stopped half a metre on, still inside. A path from a pocket
    now begins with the way out of it, on the nav thread's finer grid with the corners round (`outOf` and `escape` in
    `src/sim/nav.worker.js`), walked, not run, and goes on from where that comes out. Of the forty pockets on the nav
    ground, every one a body can walk out of now has a path out; the three it hasn't, no body gets out of either
    (`tests/nav-ground.test.mjs`).
  - **One errand at a time.** Sent somewhere new, it goes there, even when that's a stride or two from where it was
    going: it used to carry on to whoever stood outside a door when it meant the chest just inside it.
  - **Its eyes are on the way it's going.** With an errand to talk to someone in hand and a chest to fetch first, its
    look used to stay on the door it had just opened, and it stood there unable to turn and walk through, till it gave
    the chest up. A turn on the spot that goes on past two seconds now lets its look go, and counts as being stuck.
  (The nav thread used to read the world's list of pines and boulders three numbers at a time where there are four to
  each, so across the northern half of the land every wood read as solid: no path through it, no way to back off in a
  fight there. It reads them right now.)
- **The shield.** Before a long downhill stretch it takes a run, jumps and holds Space to ride the shield, and carves with the
  move keys along the way it's going. It steps off where the ground levels out and it's slowing, near where it's going, or
  when there's a fight.
- **Fighting, as a person would.**
  - It takes a moment to settle on a new target and only lets fly once its aim is on. The aim leads a moving target, and is a
    little off, more so on something quick. Its eyes follow that point from where it stands each frame, so a sidestep or a
    ride on the shield doesn't drag its aim off.
  - **It never shoots through a wall or round a corner.** Before anything leaves its hands it has a clean line to its mark:
    clear of walls, corners, pines and the rise of the ground, by a hand's width either side (`sight` in
    `src/sim/sight.js`, asked of the nav thread a few times a second for everything it might shoot). With no line it steps
    out for the shot: a step or two to the side when that opens it (round the corner, out from behind the pine), else round
    by the way it would walk there. It picks a mark it has a line to before one it hasn't, one nearly down before a fresh
    one, and it stays on the one it's on.
  - It backs off from what's close while it shoots, steps side to side, and closes on what's far. When something gets on it,
    it walks backwards toward open ground, still facing it and shooting as it goes (backwards is a walk, as it is for you, a
    little slower while it shoots). Only when it can't back away (something quicker than that at its heels, something right
    on it, a crowd all round, a wall behind) does it get clear another way: on its shield (below), or it turns and runs a
    few strides, then turns back. Hurt, it backs away from something slow the same way, and runs from anything quicker.
  - **The shield in a fight.** It dodges a knight's blade flash, or takes it on its shield. With a shield on its arm and no
    skull in that hand, it turns square on to what's on it and raises the shield with a shove, holds it a moment, and
    backs off to shoot again. The shove throws back everything in front of it seven metres deep, so the shield comes up
    for what's closing on it a few strides off, as well as for what's at its elbow. The guard takes each blow out of its
    breath and breaks when the breath is gone, so it raises it only with half its breath or more and its hands free of a
    spell, lowers it before the breath runs out, and lets it go at once if it didn't come up. (It used to raise it on
    almost none, and the guard broke on the first blow, every time.) It steps aside from a tumbler rolling at it, which can't turn
    quickly.
  - **It rides the shield in a fight, now and then** (`riding` in `src/ui/autobrain.js`). A few strides' run, a jump with
    Space held, and it slides off faster than it can back away, looking where it likes: its staff and its spells stay on
    them all the way, and it carves with the move keys round its mark.
    - To get clear, when something's on it and the ground allows (most times, not every time).
    - Across them, once or twice a minute in a long fight, down the side the ground falls away on.
    - Through them, when a fight meets it already riding down a hill: it rides on past, shooting, rather than stepping off
      among them.
    - Only under the sky, with breath for the run and the jump, never uphill, and only where the nav thread says the way
      is open for a dozen metres. It steps off as it slows, at anything in its way, or after five seconds.
  - **The staff between spells, and all twelve spells on its bar.** The staff is what it fights with while a spell cools. A
    spell comes as often as its mana allows: every second or two with its mana full, every several with it low, and at
    once when it's in trouble (a Mend when it's low; a Frost Nova, a Thunderclap or Turn the Dead, whichever it knows and
    has ready, when it's surrounded). It won't cast a spell that isn't ready again yet. It keeps mana back for a Mend
    when it's been hurt, doesn't spend a Meteor on something nearly dead, and takes up sooner a spell that hasn't been in
    its hands for a while, so all twelve get used.
  - **It presses the keys as a player does.** A Firebolt is held while it gathers and a channel while it pours (never
    past the mana it has for it). Everything else is a tap, and only with its hands free of the last spell and the last
    staff shot. A key held on casts again the moment the first cast is done, and a hitch in the frames while it was down
    used to cast the spell over and over till the mana was gone. It keeps count of mana it has spent that the game
    hasn't taken yet, so a staff shot and a spell don't spend the same mana twice and fizzle.
  - **It spends its skill points**, as you do in the book (B), by a build written down for it (`BUILD` in
    `src/ui/autobrain.js`), each thing as soon as it can be bought: a Mend first; Lightning to a Thunderclap by level 6,
    for when they're on it; Turn the Dead for the packs; a Thunderbolt at 11, which is what it takes to the black knight's
    shield; then Fire, to a Meteor at 18; then masteries, more ranks, and Ice to a Frost Nova. Past the end of the build a
    point goes into the known spell with the fewest ranks. Every point it spends is in the balance log.
  - **It sets its own spell bar** from what it has learned, and casts from it as the keys 1 to 9, 0, - and + do, so the
    nine between them cover a fight and the three on 0, - and + hold its Utility spells (`bar`):
    - What it always keeps, once it knows them: Firebolt (the opener, and from range); Mend; the first it has of a Frost
      Nova, a Thunderclap or Turn the Dead (when they're on it); and the first it has of a Meteor or a Thunderbolt (a
      crowd, something big, or a raised shield). Mend, and Turn the Dead, go in the three.
    - Then the rest of the nine, one of each kind in turn till they're full. For a crowd or a line of them (`SLOT_A`): Chain Lightning, Gravity Well, Ball Lightning, Blizzard, Bone Lance,
      Plague Flask, Wall of Fire, Earthsplitter, and of the new ones Cinderburst, Ring of Fire, Phoenix, Cone of Cold,
      Frozen Orb, Deadwinter, Rolling Boulder, Grasping Vines, Earthquake, Starfall, Forked Lightning, Thunderstorm and
      the rest of their kind.
    - To pour on a single mark or get it out of trouble (`SLOT_B`): Arcane Blast, Frost Shards, Magic Missiles, Fire
      Beam, Spirit Blades, Blink, and of the new ones Flame Wyrm, Cinder Brand, Rime Lance, Stone Shard, Monolith, Spark,
      Stoneskin and the rest of their kind. What's still empty takes anything else it knows that isn't Utility.
    - The three, on 0, - and + (`UTIL_TURN`): Mend and Turn the Dead when it knows them, then Renew, Aegis, Sanctuary,
      Stillness, Empower, Fleetfoot and Life Drain in their turn. Nothing but a Utility spell goes there, as for you; a
      Utility spell they've no room for goes in the nine if any of those is still empty. Wisp Light it never slots: it's
      cast from the book, down among the dead.
    - The lists change every four minutes, so in time every spell it knows has been in its hands and in the log.
    - Stormstep it never slots: it would carry it in among them, and it fights from a distance.
    - With a healer hired, Mend comes off and another Utility spell has its slot: the healer mends it. With a tank as well,
      the nine start with two crowd spells, as the tank holds them in a knot.
  - It picks the spell that suits the moment from what's on its bar (`USE` in `src/ui/autobrain.js`, a rule for each of
    the sixty). Some of them:
    - The first Firebolt of a fight is gathered a second and a half, as you'd hold it on something that hasn't seen you.
    - Arcane Blast, Cone of Cold, Thunderclap or Turn the Dead when they're close; Stoneskin or an Aegis when it's hurt
      and they're on it.
    - Bone Lance, Earthsplitter, a Phoenix or Disintegrate down a line of them.
    - Gravity Well, Blizzard, an Earthquake, a Thunderstorm, Starfall or a Meteor into a crowd.
    - A Monolith, a Thunderbolt or a Cinder Brand on something big.
    - **One after another, as a player strings them:** a Meteor, an Arcane Blast or an Earthsplitter straight onto what a
      Frost Nova has frozen (frozen things take half again from every blow); a Meteor or a Blizzard onto what a Gravity
      Well has drawn together.
    - Life Drain, Renew or a Sanctuary when it's hurt; Shatter only on what a Frost Nova has frozen or its own cold has
      just slowed.
    - Frost Shards, a Rime Lance or a Spark on something quick.
    - Blink out from among them when it turns to run, if Blink is on its bar.
  - It runs from what it can't beat yet: the knights of Velscour, the Gravehart, the Hydra, the dragons and anything else too
    strong for its level.
- **The camera** turns like a hand on a mouse: it eases into and out of every turn, at no more than about 3 rad/s walking,
  4.2 in a fight and 1.6 on the shield. It moves through `Input.look`, so the hands sway as they do for the mouse.
  - Getting about, it faces the way it's going and walks forward (W, with a touch of A or D to keep its line). Its eyes run
    a few strides on along its path, so it looks round a bend before its feet get there. Turned well away from its way (a
    sharp corner, somewhere new to go), it turns on the spot first. It looks a little down at the ground ahead, and up or
    down a hill with the slope.
  - It looks elsewhere only for a reason: at what it's fighting, at a door it's opening (it stops, turns to the door and
    opens it), at whoever it's talking to, at a chest, and at Lisandra when she stops on the road.
- **The black knight.** From level 11, when its build has a Thunderbolt, it goes after Velscour's knight on the cathedral
  steps (it was level 8 when every spell was known from the start, and it had a Meteor):
  - It stands on his flank, just past the 20 m he keeps from his door.
  - It works on him with the staff and with Thunderbolts, and later Meteors, which fall from the sky where his shield can't
    stop them and reach the thirty paces it stands off at. Bolts wait till he's turned from it.
  - If he comes out after it, it backs off, shooting all the way, and runs a few strides when he gets close.
  - If he beats it back to the town, it tries again two levels stronger.

  Before the six trees, at level 8 with a Meteor, he went down in 36 seconds once and in about a minute and a half the next
  time, without the bot falling below 80% of its life. With the trees it was run once, headless, set to level 12 in the gear a new game starts with: it brought thirteen Thunderbolts down on him over about three minutes, between packs of the risen, was never beaten back, and went on to hire a party (his end is read from its status line, which went from "90 of 520 left" to its next job and a new level). An earlier build with only a Wall of Fire couldn't reach him from where it stands, which is why Thunderbolt is in the build and the level is 11. The balance log keeps every attempt.
- **Its party.** From level 6, once it can pay, it walks to the nearest quartermaster of the Free Company (the town's, the
  Warrens', or one at a later delve's portal), opens his books
  with E, and hires a lancer first, then a paladin, then the best two others it can afford (`hiring` in
  `src/ui/autowarrens.js`). With them at its back it plays as a group does (`helpPick`, `tankNear`, `partyStrong` in
  `src/ui/autobrain.js`):
  - It takes what's on the healer, or on one of the others, off them first: the healer before anyone, then whoever's
    lowest. What's on the tank it leaves to him.
  - Otherwise it shoots what the tank is holding, so the damage goes on one and nothing it pulls is loose.
  - What's on one of them is its fight too, out to 30 m, even on its way somewhere.
  - When something's on it, it backs off toward the tank, so he can take it, rather than off into open ground.
  - With a tank and another standing near, it stands up to what it could take two levels on. Velscour's knights and the
    Gravehart it still judges at its own level.
  - It lets its tank get up with it before it starts on something that hasn't seen them (a few seconds at most), so what
    comes, comes onto him.
  - What the tank's holding stands still with the rest about it: that's where its Meteor, Blizzard, Gravity Well and
    Plague Flask go. Nothing it casts hurts its own party.
  - One of them down, it stays by them till they're up again, a few seconds after the fight (six seconds at most).
  - Down the Warrens it goes on to the next room only with the party up and with it (up to eight seconds' wait: it was
    twenty, every room), and in a boss fight it takes the rank and file off the healer after the adds.
  - **No standing about between fights** (the owner: "make sure the player isn't just standing around waiting for events
    to happen after clearing enemies"). On a hunt (a quest's, a lair's, a tear's waves, a world boss's ground) it goes at
    once after anything it can take within 60 m of it and of the hunt's ground (`HUNT_SEEK`, `chase`), before it goes on
    round the hunt's spots; it used to stand a moment at each spot, and at a hunt with one spot, a tear's, till the next
    came to it. Before a boss's door it gathers the party only till they're up enough (life seven-tenths, its well half
    full) and ten seconds at most (`GATHER_MOST` in `src/ui/autowarrens.js`): it used to wait for everyone all but whole
    and its well four-fifths full, a minute and more after a hard room. The tank's catch-up before a pull is two and a
    half seconds at most.

  It reads who each monster is after, and what each of its party is on, from the snapshot (`C.AFTER`, written by
  `writeAfter` in `src/sim/sim.worker.js`).
- **The Hollowfang Warrens.** From level 7 with a full party it goes in by the portal and walks the caves room by room,
  by the caves' own flow field (the nav thread's grid stops at the edge of the world). Before each boss's room it waits
  for the party to gather and mend. In a fight it answers the boss's calls (`tactics`): out of whatever's marked on the
  ground before anything else, across the way of what's thrown, over a ring that runs along the floor (`perilStep`, which
  it does anywhere in the game), off Venomaw's shoulder and well out when she's down, at her whelps while she swoops and
  dives, behind the pillar away from her perch when she makes for it, away from Skrat's whirlwind, the adds first (diggers, whelps), and the healthier twin. When a boss turns on it, it gets
  behind the tank from it (or well out of its reach with no tank up) and shoots it as it comes. Three wipes count as beaten back: it
  leaves by the way in and comes back two levels stronger. Once Venomaw's dead it goes out by the far portal.
- **Blackvigil Keep and the Howling Deeps.** It goes down these as it goes down the Warrens, with a full party, by each
  one's own portal, way through (`WAYS` in `src/ui/autowarrens.js`), last boss and far portal, and at each one's own level
  (the Deeps from 10, the keep from 14). It picks the dungeon a quest in hand wants (to go in, to kill there, or a boss
  of it: `delveWants` in `src/ui/autobrain.js`), else the first it's of a level for. In their boss fights it has only the
  rules that hold in any fight (out of marks, across shots, over rings, the adds first, behind the tank when a boss
  turns on it), and two of their own: round behind Maldrec while his shield is set, and of the Brothers the one who
  isn't covered. Sorvane's Unmaking it answers only by striking him as it would anyway; nothing particular to the
  Castellan's dark or the Deeps' three. Watched headless (drawing stubbed, nothing able to hurt it, so this says it finds
  its way and does the work, not that it lives): at level 16 over the bridge and in by the keep's arch, the packs, round
  behind Maldrec, Maldrec and Sorvane down and on up the Great Stair in six minutes; at level 14 the whole of the Deeps,
  its three bosses, out by the far portal and off to Frostwatch to hand in. Not watched: the Brothers or the Castellan.
  Able to be hurt, it was watched once: at level 13 with a hired party it cleared the Warrens whole, the twins and
  Venomaw with them, and set off for the Deeps. `tools/autoplay/watch.mjs` is how (its head says what to give it).
- **The land's quests.** The forty quests of the small towns, the lairs and the dungeons are in its plan at the levels
  they want. It walks out to a villager posted in Thornwick, Cinderford or Frostwatch, or to Ser Hale, once it's of a
  level for their work; hunts a lair's glade for a quest that names one, and Velscour's patrols along the Vigil Road for
  one in the Waste; and every lair has a level in `LAIR_LEVEL`. Of two errands it takes the nearer, and a quest's work
  close by before a hand-in a country away. Watched the same way at level 9: to Thornwick, a word with the reeve posted
  at its gate, the innkeeper and the hedge-priest (two quests that end with them), the goat men's lair hunted for the
  reeve, handed in, his next taken. From a new game it took the new quests Bellmourn's people offer along with the old.
  Not watched: Cinderford, Frostwatch's and Ser Hale's own work, the Waste, a lair with its tricks on.
- **The run.** Shift is held for the run whenever it's going somewhere more than a few strides off, in long stretches:
  it lets go when its breath is short and takes it up again once it's back, rather than flickering between the two.
- **Loot and gear.** It picks up what falls and opens every chest near by: out in the land, in the woods round the town,
  and down in the catacombs (a hand to the chest with nothing between, and what spills out picked up). **Never one of
  Bellmourn's own** (`bellmourns`): the chests in the town's houses are its people's, and it leaves them shut. It used to
  go in at their doors and empty them, one after another, the owner's "robbing everyone in the main town". (Elsewhere,
  in a town it opens only a chest it's passing, within `TOWN_CHEST` metres, one at a time, `TOWN_CHEST_GAP` apart.) Once
  it's going for a chest it keeps to that one till it's open or given up. A chest upstairs it leaves: it doesn't take
  stairs. It wears the best of what it carries, sets gems
  in open sockets, sells what it won't wear, and buys upgrades, scrolls it lacks and a mending in the town's shops.
- **Grinding.** It grinds for levels when no quest suits it yet.
- **The Test Dungeon.** It fights whatever's been summoned, going in after it once the door's up, and otherwise waits in the
  hall, mended. It never summons anything itself (`hallRun`).

Its status shows under the button on a phone, with its level and how many quests are done. On a desk it's a card of its own
in the bottom right corner while it plays: a heading with what it's set to and **log**; what it's about, large; what that
amounts to; the last few things worth telling, its own news among them (beaten back, a dungeon done, the party's new gear:
these used to be notices over the middle of the screen); and its level and quests. A click on it brings the menu back.
**Its line holds still to be read** (`settleSay` in `src/ui/autoplay.js`): a new line is shown once it has been wanted most
of a second and the last has been up a couple of seconds, and one that goes back to the line just shown waits five. A
thought that came and went in a moment, a Mend between two shots, used to flash up and away, and two jobs it weighed in
turn took turns on the line (the owner: "the stupid back and forth thinking"). Being stopped, handing over the controls,
falling and being beaten back are said at once. On the quests, when every quest is done
and there's nothing left but grinding, a menu asks where (the same grounds Grind monsters for XP offers):

- the woods round Bellmourn
- the catacombs
- the monster lairs it can take
- the jelly camps
- roaming the land

That menu keeps the last choice after 12 seconds.

**Made to be watched.** Each of these is a line in Settings and is on to begin with.

- **The camera** (`src/ui/autocam.js`; Camera in auto-play: Directed, Behind him, First person, or As you left it). While
  it plays the view stands behind him, as third person does (`ViewSwitch.auto`: lent, your own view kept, and yours again
  when it stops). **V**, or the eye by the spell bar, while it plays chooses between that and first person, through his
  eyes: no shots are taken then, and the choice is kept.
  Directed, it's taken off his shoulder now and then for a shot: over his shoulder at whoever he's talking to; low
  behind the shield when he rides it somewhere; once round him when something big goes down or a level comes; up and
  back over the road as he comes into a new country; alongside him, then out ahead of him, on a long walk. Only the
  picture moves: his aim is his own look and the sim's own camera, which a shot never touches, and no shot is taken in a
  fight. A shot is only taken with a clean line from his head to where the camera would stand (the nav thread's `sight`),
  is looked at again a few times a second, and is let go when something's between; out of doors it's kept off the
  ground. In third person the X is the camera's, a step to his right, so the head turns its look that much
  (`thirdLead`) to put the X on its mark.
- **The Critter camera** (`src/ui/crittercam.js`). While it plays a small lens button (the kit's painted lens, `plus`; it
  was a blue C) sits on the corner map's frame, its lower left corner, on a desk, and on the Auto button's left under the
  map on a phone (`CRIT` in `src/ui/thumbs.js`). Pressed, the whole interface goes (`body.critter-cam`: every
  layer of the page but the picture, the button and the words a catch is worth) and the button moves to the top left corner. The view
  is then yours: drag anywhere, with the mouse or a finger, and it swings round him, up over him and down to the ground;
  the wheel or a pinch brings it nearer or further; a tap or a click catches a gilded critter there. A full-screen pad
  takes every touch, so neither the stick nor a button wakes under it. Where it's left it stays, the same way round him
  and as far, as he walks on (never swung back behind him), out of doors kept off the ground. No director's shot is taken
  meanwhile, and only the picture moves: his aim is his own. The C again, auto-play stopped, or the pause, and it's as it
  was. `node --test tests/critter-cam.test.mjs`.
- **The narrator** (`src/ui/autoshow.js`; Banners in auto-play). Under its line, what that amounts to: how many are on
  him and how much life he has left, how far there is to go. Below that, the last few
  things worth telling (not on a phone). The same things come large over the picture for a few seconds: a level, a
  quest done, a spell learned, something big put down, a new country, a fall. The banners stay when the interface is
  put away.
- **Talk** (Talk in auto-play). A line said to him is left up as long as it takes to read (`readTime`, by its length)
  before he answers it; at a counter, a moment. It used to answer every line inside a second.
- **Long walks.** At his own pace, always: the world's clock is never run faster for him (it used to be, at twice its
  pace, with a setting to turn it off; both are gone).
- **The recap.** A card of what a stretch came to: the time, the levels, the quests done, what was put down, the closest
  call, the best thing put on, the gold. It comes when auto-play is stopped after a minute or more, when you touch
  anything after leaving it be for three minutes (While you were away), and from **Recap** in the menu.
- **His temperament**, in the menu under what he should do, and kept: **Careful**, as he always was, or **Bold**. Bold,
  he takes on what he'd have left two levels more (`BOLD_LEVELS`: foes, lairs, posts and quests alike; the black knight
  still waits for his Thunderbolt), stays in a fight down to a fifth of his life, a tenth with his mark nearly down, and
  is beaten back one level instead of two. The log keeps his own level either way.
- **In a fight**, careful or bold: he rides the shield across them and clear of them more often and sooner again, opens
  on a crowd or something big with the heaviest spell he has, and ends something big with it.

`node --test tests/auto-show.test.mjs` checks the shots (he's in every one), the turn of the look, the reading time, the
recap, the settings and the clock. Run headless, drawing stubbed (as below): the view behind him, a talk framed, the
ride, the walk's and the arrival's shots, the banners, the tally, and a chest in the town
no longer holding him. Seen on a phone's screen: the banner, the narrator's line, the recap card and the menu. Nobody
has watched the shots themselves drawn, or the desk's layout of the feed: look at those first.

**What a watched run found.** Auto-play was run headless from a new game, and again from level 18 with only the keep's last two quests left, with its stuck, lost and given-up moments printed (and each other Tessariel's `stuck` seconds). What stopped it, and is mended:

- It gave up on anyone it was walking to after 75 s from setting out, so nobody more than a minute's walk off was ever reached (Ser Hale is 2.4 km from the square): the 75 s run from when it last got nearer (`approach`).
- Within 140 m of the square any quest-giver counted as an errand in the town, even one in Cinderford; past 140 m the work in hand took over again. It turned back and forth on that line for ten minutes. Only a giver who's near counts (`errand`).
- It kept its record of a foe by id for ever, so the next body with a dead one's id was "not being hurt" at first sight and left alone for 45 s (`engage` in `combat`).
- Across country its short paths could not end on a dungeon portal's terrace and its probe turned it aside at the step, so it paced before Blackvigil's portal and the Howling Mouth's (`solidAt`, `local` and `clearFor` in `src/sim/nav.worker.js`; `tests/portal-approach.test.mjs`).
- Wedged in the nook behind Silas Crane's hearth, its way out began through the partition. From a snug corner a path starts toward ground it can walk to in a straight line (`freeNear`), and stopped twice in one place it asks the nav thread for a way out on a finer grid (`escape`; `lost` and `motor` in the brain).
- Put in the closet behind the partition in the house with door 6 (by `bm.cmd(19, 0, 4, 18)`, which stands it at 4, 18.2, inside it), it said "Wedged in a corner: working its way out." for several minutes. The chest it went for first (6, 25.26) wasn't what took it there: that chest's path ends out in the room. The way out stopped at the first free place on the walking grid, which from inside a pocket is the pocket, so it walked half a metre, stopped, and asked again. The way out now goes to ground the rest of the grid is joined to, through gaps a body fits on the slant (a box's corners round, as the sim has them), and a path from inside a pocket starts with it (see "Out of a pocket" above).
- It went down a dungeon ahead of the quests that send it there (see Complete Quests above).

**Stuck in the catacombs.** Run headless again, set to grind the catacombs at level 14 with a hired party, and at level 6 alone with the Sexton's second quest and the tailor's in hand (`tools/autoplay/watch.mjs`). It went round the Bell Crypt and the Reliquary, eighteen empty spots, for as long as it was watched. Three things made that, and a fourth showed beside them:

- Each place down there is filled with one of the dead once, and it kept clear of everything within 60 m of the Hydra, measured straight through the rock: that left it the top floor's eighteen places, and the Sexton wants twenty-eight put down between his two quests, and the tailor silk off more than that. Once they were down there was nobody, and nothing told it so. It keeps clear of the rift itself now (the passage north out of the Founders' Hall, and the bridge), which is the only way to the Hydra, and walks the Founders' Hall, the Abbots' Gallery and the Tomb as it grows (`RIFT_AT`, `catacombSpots` in `src/ui/autobrain.js`).
- Its paths kept 46 m off the Hydra the same way, which shut the passage to the Abbots' Gallery and the Tomb: "no way there", every time.
- A round of every spot with no fight in it now means the catacombs are empty (`dries` on the job, `dryRun` in `hunt`): it says so, leaves that work for five minutes, and goes on with the next quest, or the woods if it's grinding.
- The same at the millpond, a country away: five jellies there, the miller wants eight, and a wiped camp fills again in ten minutes. It stood on the bank for those ten minutes. Any quest's hunt that has looked round all its spots, for forty seconds at least (`DRY_LOOK`: a lair's bodies take a moment to come up), without a fight is left for ten minutes (`HUNT_DRY_FOR`) and the next quest taken up.
- It took a spot on the floor above before the next one along the hall, being nearer through the rock, and went up and down the second stair for it. A floor's height counts in how far off a spot is (`hunt`, `sweep`).

And three in the game itself:

- **The hill over the catacombs had their walls in it.** The catacombs' walls are built forty metres tall, which stood them up through the hill east of the cathedral, where nothing of them shows: walking over it, by hand or not, you ran into the Reliquary's walls. Auto-play, off east to the Bell Tower, paced to and fro there for six minutes, until it was stopped. Everything of the church out past the cathedral's own ground is marked as under the land (`under` in `src/sim/world.js`), and whoever has their feet on the land goes over it (`onLand`: the push out of walls, the lines of sight, and the nav thread's `solidAt`). Down below they're walls still. `node --test tests/over-the-crypt.test.mjs`. Auto-play also gives up a stretch across country it has got no nearer the end of in half a minute (`progress` in `walk`): it only knew it was stuck when it stood still.

- **The catacombs' dead rise again** once you've been up out of them four minutes (`RISE_AGAIN`, `catacombsAway` in `src/sim/undead.js`; `node --test tests/catacombs-rise.test.mjs`). While you're down there what you've cleared stays clear, as it did. Before, each place was filled once in a game (till you died or loaded), so a second run of the catacombs, by hand or by Dungeon Runs, found nobody, and the wax, silk and iron three quests want could run out for good. The lords and the casters still come the once.
- **Your party fights down there.** The other Tessariels leave alone whatever stands on a floor of the church or a house, and that rule took in your own hired party: they walked the catacombs at your heels and never lifted a hand. While you and they are in the church, what's on its floors is theirs to fight (`below` and `fightable` in `src/sim/hero.js`). The other Tessariels still keep out.

Watched after, headless as before, one run at a time (`tools/autoplay/watch.mjs` prints each time it's stuck, lost or gives something up):

- At level 14 with a party, nothing able to hurt it: down through both floors and along to the Tomb, the party's lancer holding the dead and the rest on them; a round with nobody left, out to the woods, and back down five minutes on to find them risen.
- From a new game, able to be hurt, 33 minutes: the town's round, the pines, the Sexton's eight in the catacombs at level 5, a party hired, the Warrens through to Venomaw, the black knight at 18, and off east, where it met the hill.
- From level 6 alone with the Sexton's second quest and the tailor's, able to be hurt, 29 minutes: both done (the silk on a second visit, the dead risen), a party, the Warrens, and out to the millpond.
- From level 18 with a party, nothing able to hurt it, 47 minutes: over the hill to the Bell Tower, back by its seal, the Warrens, the millpond (left, and finished on a later visit), Thornwick and three of its quests, the Cairnfield, Cinderford and one of its quests, and setting out for the Frozen Shrine.

In those three it was never stuck or lost once the hill was mended. Not watched: Frostwatch, the Waste, the keep and the later delves in this pass, a night's work, Dungeon Runs, and none of it by a person. One thing seen and left: when a hunt it gave up comes due again it turns round for it, even a country away from where it has got to.

And in the game itself, which a person would have met too: the hill over the Bell Crypt (see "The cathedral and the catacombs"); Velscour's knight given his life back by anyone else's blow (`hit` in `src/sim/hero.js`: with a party at your side he couldn't be killed); a dungeon's boss left without a place to stand when the halls round it held all twelve (`freeSlot` and `wake` in `src/sim/tripo.js`, `stepBosses` in `src/sim/dungeon.js`: the Hollow Brothers never stood up, so the keep couldn't be finished); and the other Tessariels' way out of town (see "The Free Company").

**For balancing.** Auto-play keeps a log, for reading a whole run afterwards. Open it with **log** under its status line, or
**Balance log** in the menu. It lists:

- each level and how long it took
- each quest, from taken to done, with the level at each end and how often it was beaten back
- fights by level: how many, how long, life lost, kills, lowest life, and where
- kills by foe, the bosses it's been at, and every spell, staff shot and raised shield
- every time it was beaten back, and what it was doing

The log is kept in this browser across reloads until you start a new one, and **Save as JSON** downloads it. When a quest beats
it back, it comes back to it two levels stronger, so the log shows where the difficulty jumps.

While it's on, the mouse is left free: no pointer lock, so the button and the menu can be clicked. Esc pauses and resumes.
Pressing a move key (or the stick) takes the controls back for as long as you hold it.

**Keeping it up with the game.** It has to be taught what's added to the game. Quests, steps, places, foes, lairs, spells
and shops are listed in `src/ui/autobrain.js` (`PLAN`, `area`, `HUNTS`, `fightable`, `LAIR_LEVEL`, a spell's use in `USE`
and its slot on the bar in `SLOT_A` or `SLOT_B`, `BUILD` for its points, and the Test Dungeon's counters in `HALL_COUNTERS`); the Warrens' rooms, packs
and bosses in `src/ui/autowarrens.js` (`WAY`, `KNOWN`, `tactics`). `coverage()` there lists
whatever the game has that it doesn't know, in the console when auto-play starts, and from `node tools/autoplay/check.mjs`,
which fails until the list is empty. Until it's taught, it makes do:

- a new quest goes on the end of its plan, at a level guessed from what it pays
- a new foe is judged by its life against its own level
- a new place is found from `SITES`

The check also names a new kind of quest step, a spell it has no use for or that stands in no tree, a build that can't be
bought as written (it's played through from level 1 to 50), and a new block of monsters in the snapshot it doesn't read yet.

**Files.**

- `src/ui/autoplay.js`: the button, the status line and the menu.
- `src/ui/autocam.js`: the director's camera. `src/ui/autoshow.js`: the narrator, the banners and the recap.
- `src/ui/autobrain.js`: the head.
- `src/sim/sight.js`: a clean line for a shot, for auto-play and the other Tessariels alike (`tests/sight.test.mjs`).
- `src/ui/autowarrens.js`: hiring a party, and the Hollowfang Warrens.
- `src/ui/autolog.js`: the balance log.
- `tools/autoplay/check.mjs`: does it know the whole game?
- `src/sim/nav.worker.js`: its paths (through the doors, off the walls), and its lines of sight (`tests/nav-ground.test.mjs`). This is the sim's own `World` on a thread of its own, with a half-metre grid worked out
  as paths need it. The sim's grid is a metre, made wide for a knight, and is too coarse for the Sexton's passage. Out in the
  countries it lays a fresh half-metre grid round each short stretch, at the land's own height.
- `Input.auto` and `Input.free` in `src/input.js`.

**Known limits.**

- It doesn't take stairs, so it only talks to people on a ground floor. Someone upstairs, or asleep upstairs, is left until
  later.
- It leaves Velscour's man on the west road alone until level 18.
- The far countries are a long walk until their seals are woken.
- It has been run headless on a software GPU with the drawing switched off, not by a person watching it. Watch the first
  hour of a new game with it.
- The party and the Warrens were watched the same way (headless Chromium on a software GPU, `?auto&noopening&timer`, the
  renderer's frame stubbed so the game runs at full speed): from level 7 it hired a party, cleared every pack, beat
  Grubnash and the twins first time, wiped once on Venomaw's flight (since fixed: see the Warrens), killed her on the next
  go and left by the far portal. On the Fall it boarded at the top, carved down at up to 19 m/s and hopped the rises.
  Nobody has watched it with their own eyes.
- Its fighting (clean lines, the shield, rides in a fight, the bar and the strings of spells) was watched the same way,
  from level 1 with the start kit, in the woods round Bellmourn alone and with a hired party of four, and against goblins
  five at a time in the Test Dungeon. Over those runs: no staff shot left without a clean line known; the shield came up
  and held with no guard broken; it rode the shield across a fight three times in two and a half minutes and shot from
  it; and neither "Not enough mana" nor a broken guard came up once. It has not been watched down the Warrens or at the
  black knight since, nor by a person at all: watch a fight or two with it.
- Its walking in the town (doors, walls, the houses' chests, a word only face to face) was watched the same way, against
  a second copy of the world kept on the page to judge it by. In the last run, four minutes from a new game: thirteen
  goings through house doors, none more than 0.17 m off a doorway's middle and all square on (before: up to 0.44 m off,
  which rubs the jamb); five house chests opened, each from within a metre and a half with nothing between; three quests
  taken, none through a wall; nothing got it stuck; and it was against a wall for 1.1% of the time it was walking (5.2%
  before). Two faults showed in the runs before that one and are mended: it stood at a door unable to turn from it
  when it had someone to talk to next, and it walked to whoever stood outside a door when it meant the chest inside.
  Not watched: a quest handed in indoors, the shops, and the catacombs' doors since. Nobody has watched it with their
  own eyes.
- **It keeps to the paths in town.** When it walks to an errand in or near Bellmourn (a shop, someone with a quest, its bed), it asks the nav
  worker for a polite way (`politePath`, `src/sim/nav.worker.js`). Inside Bellmourn and 24 m round it, grass costs 2 more
  per metre (three times a metre of road), less where the ground is worn. It was 0.8, and in a watched run two thirds of
  its walking in the town, on its way out to the woods, was round the backs of the houses (the owner: "stays on the paths
  in town, not cutting around the outside of the buildings"; `node tools/autoplay/town-grass.mjs` reads a run for it). The roads, lanes and the square are free (the same `PATHS` and `allWays()` the
  townsfolk keep to). When the path is straightened, a shortcut is only taken if it crosses no more grass than the path it
  replaces, so it doesn't cut round the sides of houses. Indoors and out in the land nothing changes, and neither do
  its lines on a foe. `tests/town-polite.test.mjs` walks eight trips across the town: 11 m on grass in all (41 m at 0.8),
  where the shortest ways had 317 m, none of them more than 20 m longer.
  `node tools/autoplay/polite-sweep.mjs` checks the polite way against the plain one on 4,085 trips across the town
  (26 s). The polite way reached every place the plain one did, and only one took over 60 ms. 33 go much further round
  (more than 1.8 times as far, and 10 m): to a back garden or a field with no way to it, it goes by the ways to the
  nearest point and over the grass from there.
- **The beacon stone.** When the job it has picked is in Bellmourn (to sell, to be mended, a quest to hand in) and is
  more than 300 m off, the stone is lit, and nothing is within 20 m, it uses the stone instead of walking. It stands
  still for the fifteen seconds unless something comes within 14 m, and then it fights. Settings' auto-play "Getting
  home" can set it to walk back instead (`aiBeacon`).
- **Pack room.** In town, with coin to spare, it has Wes Harrow let the pack out, a cell at a time, up to six on a
  visit, while the next cell costs no more than a tenth of its purse. It never asks Lisandra to unbind it.

### The Free Company: a party of your own

Six quartermasters of the Free Company hire out the other Tessariels: Aldous Fenn by the square, Captain Merrow Vale at
the Hollowfang Warrens' portal, and one on the terrace of each of the four later delves' portals, with a word of their
own about the place: Sergeant Hobb Marlow at the Drowned Vaults, Ensign Wren Aldery at the Sporehold, Sergeant Maud
Halloway at the Hollow Playhouse and Corporal Edric Fenn, Aldous's brother, at the Kingsbarrow (`BROKERS` in
`src/core/heroes.js`, `BROKER_SPOTS` and `POSTS` in `src/core/dungeon.js`; a delve gets one by having a `post`). The keep
and the Deeps have none. E opens his
books (`src/ui/party.js`): up to four at a time, each with a name of the Company's and a level near yours, paid once, in
gold by their level (`hirePrice`). Their levels go up with yours. The party is kept in the save, and down the left of the
screen is a frame for each, with their life.

- **Lancers tank, paladins heal, everyone else does the damage** (`roleOf` in `src/core/dungeon.js`). The tank holds what
  he hits and every few seconds turns anything loose on the rest of you onto himself (`tauntBy` in `src/sim/foes.js`). The
  healer keeps nine metres back and mends whoever needs it most, with a quick light or, for someone low, a great one. The
  rest take the fight's adds first, then what the tank's holding, then what you're shooting.
- **They go where you go, each their own way** (`heel` in `src/sim/hero.js`; `node --test tests/company-own.test.mjs`).
  On the road most keep a few strides back along your own path, so they come round corners after you, at your pace (they
  run when you do), and every so often one or two run on ahead of you for a while (out of doors only; the light-footed
  most, plate and the healer least: `LEAD_EAGER`). They face the way they walk, never the way you look. When you stop
  they stop about where they are, and each finds something to do (`idleBit`): keeps watch some way, turns to you or to
  one of the others for a word, strolls a few steps, goes off to look at something and comes back, stretches or folds
  their arms, sits down after a while, or, a bard, plays. Turning your head moves nobody. Anything that needs doing (a
  fight, something marked on the ground, you setting off) ends it (`endBit`). Left far behind, or through a portal
  without them, they catch you up.
- **They ride the shield with you.** When you get on your board, they get on theirs, beside and behind you, and step off
  when you do (`updateFreeSurf`).
- **They fall and get up.** One who falls lies there till the fight's over, then gets up with half their life.
- **They carry a light.** A spirit-light floats over each one's shoulder, as your Wisp Light does over yours
  (`partyLights` in `src/sim/hero.js`). By night, in the Warrens and below ground it lights them and a pool round their
  feet, so you can see them in the dark; by day it's a small glow over them and lights nothing. The renderer keeps their
  lights a place of their own ahead of the spells' (`FX_CARRIED`, `carried` in `src/gfx/spellfx.js`), so the torches
  and the fighting never put them out: four of them, or the nearest two on a phone.
- What they kill is yours: its loot and its experience.
- A word with one of them (E) lets them go back to the Company.

**How they fight** (all the other Tessariels, hired or out on their own: `src/sim/hero.js`):

- **Nothing through a wall or round a corner.** An archer, a bard, a boomerang knight, and anyone with something to
  throw, charge with or leap with, looks first for a clear line to their foe (`lineTo`, the same `cleanLine` auto-play
  asks of `src/sim/sight.js`: clear of walls, corners, pines and the rise of the ground by a hand's width either side).
  With none, they walk on toward it round whatever's between till there is one. They used to loose at anything in range.
- **What's shot stops at a wall.** An arrow, a throwing star or a bard's note that meets a wall, a corner or a pine ends
  there with a puff; a paladin's hammer turns for home there (`stepShots`). They used to fly through.
- **Knives go in the back.** A rogue or a ninja whose foe is on someone else works round to its back between blows, a
  step at a time round its flank, where a blow counts nearly double (`FLANKERS`, `backstab`).
- **The hurt fall back to the tank.** One of your damage-dealers below a third of their life, with something on them,
  goes back behind the tank from it, where his taunt takes it off them and the healer can reach them, and fights on from
  there (`fallBack`).

- **They stand round what they're fighting, not in a queue.** Coming in on a foe with someone already between him and
  it, a hero comes in a stride round from them. Two who shoot don't stand shoulder to shoulder: one steps off
  (`elbowRoom`).
- **The fight is looked at again as it goes** (`rethink`, a little under once a second). A lancer or a paladin turns onto
  whatever is on one of his own who's below half their life (you too, if you're near), and a lancer calls it onto
  himself. Anyone finishes what's nearly down beside them rather than leave it standing.
- **The move that suits the moment** (`chooseSkill` in `src/sim/heroskills.js`). They used to use the first move that
  was ready. Now each ready move is weighed by what it's for: one that strikes many by how many there are, one that
  closes a gap by the gap, a finisher by the foe's last third, one that saves him by his own hurt, the great ones kept
  for a boss, a champion or a crowd, and anything that would knock a foe off its stride used at once on one that's
  working a spell. What's gone longest unused is liked a little more, so a fight shows all of them. A breath between
  two moves, so their ordinary blows are still most of a fight.
- **What each does between its blows** (`classRoutine`). A rogue goes in, cuts three or four times, and runs back out
  five strides, to come back with a leap. A ninja runs round his foe throwing stars of every kind as he goes, then goes
  in with both blades, then round again. A boomerang knight is never still between throws. Anyone light on their feet
  rolls out from under a blow now and then.
- **Your party use their moves from where they're put.** One of yours fighting from a place it was given (the healer's
  distance, a dragon's flank) used only its ordinary blows there. It now uses any move that doesn't take it off that
  place; the healer too, between mendings.

**Leaving town, and getting nowhere.** A party's way out of town went by a point 52 m from the square in the direction it was bound (`route` in `src/sim/hero.js`); toward the north-east that point is inside a house, and two parties stood against its walls for five minutes and more. The point is moved to the nearest open ground (`openAt`), and any of them pressing at something for eight seconds without getting nearer lets that goal go: a road's leg is passed over for the next, anything else is picked again. `bm.heroes('dump')` gives each one's `stuck` seconds.

### Their moves

Every class has its first moves (`SKILLS` in `src/sim/hero.js`) and eight to twelve more (`MORE_SKILLS` and `CAST` in
`src/sim/heroskills.js`), after how the same class plays in Velscour, the isometric game (its `src/data/skilldata.js`;
it has no rogue or ninja, so those two are from its ranger's tricks, its bard's trickery and its boomerang knight's
bladework). 87 new ones in all.

**They grow with their level.** Each move is come by at a level (`lvl`, 1 to 17; all of a class's by 17), and its numbers
grow with the hero's rank, one every five levels (`rank`): more hammers round the paladin, more boards round the
lancer, more bounces, wider novas. Your party's levels follow yours as before, and the quartermaster's books say how
many moves each one has (hover for their names); when your level brings one of yours a new move, you're told. The other
Tessariels out in the world now keep pace with you as well, each a few levels either side of yours and never below
where they began (`keepPace`): they used to stay the level they were made at.

| Class | New moves (level come by) |
| --- | --- |
| Paladin | Zeal (2), Blessed Shield (3: his board thrown, from foe to foe and home to his arm), Holy Nova (4), Crusader's Charge (5), Fist of the Heavens (6), Divine Shield (7), Heaven's Fury (8), Judgment Beam (9), Solar Hammer (12), Storm of Hammers (15) |
| Lancer | Lance Barrage (2), Tower Shields (3: boards of light turning round him, that cut what they touch and call everything near onto him), Sweeping Cleave (4), Shield Throw (5), Sunspear (6), Bulwark Nova (7), Lance of Light (8), Valiant Leap (9), Phalanx Rush (10: three runs), Spear Wall (12), Charge of the Order (16) |
| Archer | Disengage (1: sprung back out of reach, feet first and the bow never off the mark, three arrows before she's down), Piercing Arrow (2), Split Shot (3), Guided Arrow (4), Explosive Arrow (5), Frost Arrow (6), Sniper Shot (7), Constellation Shot (9), Arrow Storm (12), Black Hole Arrow (15) |
| Rogue | Backflip (1), Flip Strike (2), Fan of Knives (4), Rupture (5), Whirling Blades (6), Smoke Bomb (7), Shadow Dance (9), Death from Above (11), Eviscerate (13) |
| Ninja | Twin Fangs (1: both blades), Fire Star (2), Spin Kick (3), Star Storm (3), Frost Stars (4), Whirlwind (5), Storm Star (6), Rising Dragon (7), Spirit Star (8), Kick Chain (9), Substitution (10), Great Shuriken (12) |
| Dragoon | Lance Flurry (2), Dragon Dive (3), Spearstep (3), Spiral Lance (4), Sweeping Lance (5), Comet Dive (6), Lance Barrier (8), Storm Dive (9), Spear Rain (10), Dragon Breath (12), Dragonfall (14), Heaven's Rain (17) |
| Boomerang Knight | Cross Cut (1: both at once), Energy Boomerang (2), Wind Slash (3), Chakram (4), Orbiting Boomerangs (5), Homing Salvo (6: fifteen small ones that turn on the mark), Tempest Dash (7), Blade Ring (8), Bladestorm Dance (9), Golden Boomerang (10), Razor Tornado (12) |
| Bard | Power Chord (2), Fan of Notes (3), Shockwave Riff (3), Echo (4), Dancing Notes (5), Bass Drop (6), Swashbuckle (6: the sword), Resonance Beam (7), Lullaby (8), Sonic Boom (9), Crescendo (10), The Grand Finale (14) |

- **The dragoon's spear is the one he's holding.** His leap used to draw a spear of light from his hand. Now the spear
  in his fist is pointed up on the rise and down the dive (`aim`), lit on the dive only (its head and the top of its
  haft, a tail of light off the point), driven into the ground a stride and a half before him at the slant it came down
  on (it leaves his hand and stands there: `free`), with his fist still on the haft (`gripAt`), and is back in his hand
  as it breaks out. Where he means to land is marked on the ground from the moment he's up (`mark`). Each of the five
  dives has its own look: fire wound round the spear in two ribbons and left burning where he lands; a white-gold point
  with a comet's tail and scorched ground; a bolt down the spear and bolts from it to everything near; wings of fire and
  a sign burning on the ground.
- **The paladin's board and the lancer's are their own too.** Thrown, off the arm that carries it, the board leaves that
  arm, flies (flat like a discus for the paladin, standing and turning for the lancer), strikes, hangs there a moment
  turning, and goes for the next slower than it left him; the line it has taken is left in the air behind it, corner to
  corner; then it comes home to the arm, which braces to take it. A paladin who carries a maul throws a board of light.
- **Hammers are hammers, stars are stars.** The paladin's hammers were a glowing rock. They, the ninja's stars, the
  boomerangs and the spears that fall are now built of two new spell shapes, `BOX` and `SHARD` (`src/gfx/spellfx.js`):
  gold-headed hammers with wooden hafts that tumble end over end (`hammer3`), steel stars edged in the ninja's violet or
  stars of their element's own colour (`star3`), gold boomerangs whose arms narrow to their tips with the blur of their
  turning under them (`rang3`), steel spears with a spear's head (`pike3`). An arrow has a shaft (`arrow3`). A third
  shape, `GLYPH`, draws signs in light: the bards' notes, the arcs of their sound, the crescent a blade leaves, a pair
  of wings, a cross.
- **A move is performed, not only cast.** Each has a gather (light drawn in to his feet: `gather`), a moment it lands
  on, and a pose held after it. A clip can be begun part-way in and held at one place for as long as the move wants
  (`from` and `hold` on `startSwing`): the mace held to the sky while what it called down is still coming, the shield
  braced behind a beam. Blows that come in a string are each their own short clip, one after another (`chain`). And
  what no clip has in it the arms do themselves, after the pose is made (`afterPose` in `src/sim/hero.js`):
  - `pointAt`: the weapon arm out along a line and the weapon down it. The paladin's beam comes off the head of his
    levelled mace; the dragon's breath off the point of a levelled spear; a spear is held to the sky for the rain.
  - `toss`: a throw from either arm, standing or at a run, the shoulders turning into it. The ninja throws across his
    body at what he's running round, one hand and then the other; the boomerang knight's left hand throws its own; the
    board leaves the shield arm.
  - `poseBow`: the archer side-on behind the bow, the bow arm out straight at the mark (or at the sky, for arrows meant
    to fall), the string hand back to the cheek as far as it's drawn, an arrow on the string, and the arm left up a
    moment after it's gone.
  - `poseSpread`: both arms out wide in a spin, so the blades are where the arcs are.
  A throw leaves the hand as the hand comes past the shoulder (a quarter of the way into the clip, `THROW`), not after.
- **Flips are the whole body turned over** (`bodyFlip`, `bodyRoll` and `tumble` in `src/sim/hero.js`), after the pose is
  made: a rogue's forward somersault onto a foe, his backflip away, a cartwheel through them with both knives out, two
  turns from the height of an eave. A leap that means to land on something goes up fast, hangs a moment and comes down
  faster than it rose (`snap`), no higher than it needs.
- **Where a blow lands.** A spark in the class's own colour at the point of it; a heavy blow takes one of the dead off
  its stride, and the heaviest, near you, holds the world a beat (`Hero.hit`). A cut leaves a streak across what it cut
  (`slash`, two crossed where two blades went through the same thing: `xcut`): crimson and violet for the rogue, violet
  for the ninja, gold for the boomerang knight. A rogue's cuts, and anything else that bleeds a foe, throw its blood out
  along the blow: the render thread's own blood, which falls and soaks into the ground (`EV.HERO_FX`, `heroFx` in
  `src/main.js`). Rupture goes on throwing it for three seconds.

### Their gear, their book, and old companions

- **The dead drop gear for your party** (`src/items/partygear.js`). Now and then a kill leaves a piece for one of the
  party you have with you, and every boss's hoard in a delve has two (the last boss's, three, rare or better: `partyDrops`,
  and `bonus` in `src/items/chests.js`). Nothing of theirs ever drops in Velscour's church: it's Tessariel's own. A weapon or
  shield is one of the heroes' own models (`assets/game/heroes/kit`) in a dye of its own (`PROP_PALS`); a piece of armour
  is plate, mail or light (who wears which: `WEIGHT_OF`), cut from one hero body (`shape`) and dyed in one of your own
  gear sets' colours (`look`, a set of `assets/game/player/skins` as `tools/heroes/looks.py` boils them into
  `assets/game/heroes/looks.json`). Each class leans to colours of its own (`TONE`: a paladin's ivory, a lancer's steel
  blue, an archer's woods...), by the set's colours for the part it's for. On the ground it hovers and turns as every drop
  does, glowing the more the rarer it is (the glow's rim widens and strengthens with distance, so it reads far off too,
  and is softer at your feet); a coat lies tipped back so its front shows, a dark one is lifted to be seen on the dirt,
  and on the ground a dye keeps a third of its colour, or a strong one alone is a toy. Plate leg pieces are Tassets: on these bodies they're the plates and tabard off the belt.
- **On them** (`src/gfx/herolook.js`). A piece cut from a body of the wearer's own class and sex puts its shape on them as
  well as its colours: the group is lifted off that body, fitted to theirs by the two bodies' bind poses, and its picture
  laid beside theirs (never more than three bodies borrowed at once). On anyone else of its weight, only its colours show.
  What they wear is dyed as one outfit (`outfitRamps`): every piece in their coat's colour, with its own set's light and
  dark, and the rarer the richer. Of the coat's own set, a sleeve and its gold are the set's own and its other colours the
  coat's; all six of one set is the set worn whole, every piece in its own colours, accents and all. The dye keeps each
  texel's own light and dark against the rest of the piece (measured without its gold), keeps gold trim gold (a weak gold
  on metal too, `trimOf`) and skin skin (`src/gfx/recolour.js`), and the padded coat under their clothes takes their coat's colour (`coverCode`). A paladin's
  is pale whatever its set (`PALE`: a breath of the set's colour, leaning to ivory, its darks lifted more than its lights
  and its blackest drawn up to a dark steel, all of it drawn toward its middle so its painted shading isn't a mottle,
  only long gold kept gold: flecks and curls painted out with the plate round them, the rest of its old gold, a dull
  ochre, made as light as its piece first (`matchLum`) and given its piece's metal and roughness, rust not spared as
  skin; its trim lines grown over their own darker shading and made a polished gold, `growInto` and `polishGold`), on them, on the ground and in the pictures: a cream cloth (on them, lifted and warmed
  toward ivory, cloth to plate by how metal it is rather than a switch), silver plate, gold trim. Anyone else's dyed metal is a little lighter than their dyed cloth, so the plate
  reads over it (its darker steel lifted most, its lightest drawn down, so a pale plate isn't a white), and their cloth a
  little greyer than the dye. Their weapon and shield are whatever they've been given of their own
  kinds; a painted weapon more often than not goes with their coat, a shield nearly always (a paladin's is Bleached
  steel); one that doesn't is plain steel, Bleached (faded: its darks lifted, near its picture's light) or Blackened.
  A painted one's metal is guessed from its picture before it was painted (`propMetal`, carried in its alpha): by its
  paint a bleached board was all steel, a mirror of the ground. A mace, put away, hangs at
  their side, clear of a cape.
- **The pictures** in the pack and the book are drawn in Blender by `tools/heroes/icons.py` (into
  `assets/game/heroes/icons`, from the GLBs' own arrays: no glTF import) and dyed in the page as the bodies are
  (`src/ui/hgicons.js`). After changing a hero body or the kit, run it again.
- **Their bags** (`bag` on each roster entry in `src/ui/party.js`, 24 pieces). Party gear you pick up never goes in your
  pack: it goes in the bag of one of your party it's for (whoever it's an upgrade for first, then whoever has most room;
  failing them, an old companion who can use it, kept for them with the Company). If nobody who can use it has room, it
  stays on the ground and you're told why. A shop buys what's in the bags of those with you, through you; auto-play
  sells what nobody would be the better for. A save from before the bags hands the party gear in your pack to them.
- **The party's book: K** (or PARTY in the pack; `src/ui/partybook.js`). Each of your party and old companions: their eight
  slots (a piece out of their bag, or a bag of the party's with you, goes on with a click, better and worse marked; "Put
  on their best from their bag"), their bag (wear or drop each piece), the sets they're wearing more than one piece of
  and what's still to be found of each, what their gear and tree come to, and their tree.
- **Their trees** (`src/core/partytree.js`). Three branches a class, each of its moves (the first ones learned already,
  the rest opening at their level), two passives and a capstone; a point a level. They spend their own (`autoSpend`, by
  role) unless you switch that off, and every point back costs gold. A move's rank in the tree is its rank in the fight
  (`moveRank` in `src/sim/heroskills.js`), and a move not learned isn't used.
- **Old companions** (`roster` in `src/ui/party.js`). Everyone you've had along stays on your books with their gear, and
  the quartermasters offer them again. They level with you while they're away, and for every four levels you've gone past
  where you last had them, they come by a moderate piece of their own (`catchUp`).
- **Auto-play** puts their best on them and spends their points unless Settings say otherwise (the AI parts in
  `src/title.js`: your gear, gems, skill points and spell bar, your party's gear and points, hiring, looting, chests,
  selling, sleeping, raids, riding and teleporting each turn off on their own).
- **Levels go to 200** (`MAX_LEVEL` in `src/items/levels.js`). Monsters don't yet keep pace past the twenties.

### The bards' lutes

Each of the six bards has one of the owner's six lutes (`tools/heroes/lutes.py` cuts them from the sheet, finds which
way each soundboard faces, thins each to 3,200 triangles and gives it a colour map of its own; `kit.json` `lute`). A hero
now carries four things, not three (`PROPS_PER_CHAR`).

- It rides across the bard's back, over the board, till it's played. Then it comes round his right side to before his
  belly, neck up to his left, and both hands come to it: the left closes on the neck, the right is at the strings
  (`poseLute`, `reachTo`: the arms are turned to reach, shoulder to elbow to wrist, whatever the clip had them doing).
  The sword goes to his left hip while both hands are busy, and is back in his hand after.
- **Three ways of playing** (`tune.v`): a steady strum, the hand well past the strings each way so the elbow's seen to
  work, the shoulders turning against it and the head coming down on the downstroke; picking, the hand small and quick
  and the body bent right over the neck, head down, the left hand running up and down it; and the great wheeling strum,
  the arm thrown out and up above his own shoulder, held there a moment with his back arched, and brought down through
  every string and past them to the hip.
- **What comes off it** (`strumFx`). On every stroke a note is thrown off the strings, out from the lute's belly and
  away before him (never up in his own face). Each way of playing has its own: a strum's notes, with the sound of it
  going out along the ground in arcs on the downstroke; picking, a quick run of small single notes and nothing else;
  the wheeling strum, three big ones at once and the ground rung under him. And the string is heard:
  a plucked string made in the page (`pluck` in `src/audio.js`), walking up and down a five-note scale, each bard from
  their own place in it.
- A bard's ordinary blow is now a few bars and a note off the strings. The three songs are played as well as sung, and
  so is a song at the well.
- The quartermasters and the Test Dungeon's keeper wear bards' bodies, but carry no lute (`withBrokers`).

The bodies are the other Tessariels' own (`makeCast` now puts a lancer and a paladin first, so even a small world has
both). The quartermasters are six more bodies after them, and the Test Dungeon's keeper one more: 103 bodies in all
on a desktop with your own, in a snapshot that holds 104 (`MAX_CHARS` in `src/core/layout.js`; the sim refuses to start
with more than it holds, where it used to write the extra over the slimes).

### The lancer's hold, the dragoon's and the maul's

A lancer used to thrust his lance like a punch at head height, over what he was fighting, with his shield arm waving
behind him, and his charge was a low sliding squat inside a beam of light. No clip in the bank holds a lance, a spear in
two hands or a maul, so the arms are now placed after the pose is made (`lanceHold` and `poseLance` in `src/sim/hero.js`),
on top of whatever the legs are doing:

- **The lancer on guard.** The tower shield up before him on the left arm: the elbow down at his side, the forearm level
  across behind the board, the fist near his middle, the board hung from the forearm so its top is at his chin and he
  sees over it, his left shoulder behind it. The lance gripped behind its vamplate at his right side, high enough that
  its butt lies back under the forearm, level at what he faces. Hands are shut on what they hold (`shutHand`: the clips'
  hands are all one half-open hand).
- **The thrust** is the arm's (`jab`): drawn back with the shoulders turned away and his eyes kept on them over the
  board, then driven out to full reach with the right shoulder and his weight behind it, held a moment, and home. The
  lance doesn't slide through his fist. Measured (`node tools/heroes/lance_measure.mjs`): the fist travels 0.9 m and the
  point 1.0 m, and nothing jumps between ticks.
- **Something inside his point** gets the board, not the lance through it: the lance is raised over its head and the
  ordinary blow becomes a bash. The bash is the board punched out upright with the shoulder behind it (`punch`), not laid
  flat on a head, begun at once, and what it strikes is shoved back out to where the point can find it: the next blow is
  a thrust. The lance passes outside the board's right edge, not through it (the board sits a hand to his left of the
  forearm's middle with that edge turned back).
- **Hands shut on what they hold** (`shutHand`). The armour tool had bound every hand whole to its wrist, so a hand was
  always the open hand it was modelled as: a knife lay along a flat palm, four straight fingers stood past a shield's
  rim. `python tools/heroes/fingers.py` (after `build.py`, `rebind.py` and `mail.py`; a second run changes nothing) binds
  each finger's vertices to that finger's own joints, moving nothing, and the game turns the joints in on a grip: a
  sword's, a knife in each fist, a bow's, a board's, a shaft's. A hand that has thrown what it held is open till it's
  back; at ease the hands are as modelled.
- **What hangs at the hips stays there** (`hipFrame`). A sword, a knife or a boomerang put away at the hip was kept by the
  pelvis bone, and some of the gesture clips turn that bone right round: a bard's sword swung to the other hip, point
  first, while he waved. It's kept now by where the hips stand (the joints either side and the spine above). And a bard's
  sword is put away at his hip whatever his lute is doing: while the lute was coming off his back or going back to it, the
  sword was left part-way between his open hand and his hip.
- **The charge** (`lanceRush`) is a run: sprint legs, bent in behind the board, the lance couched and level, his fist at
  one height so the point doesn't nod with his stride. It ends: he stops with his point's reach a little into them,
  plants, drives the point out, and what it's driven into is thrown back down the lance. He used to run on through them.
  The Phalanx Rush is three of these. The light on it is a spark on the point and the air torn behind him: the lance is
  seen.
- **At ease** the lance is in his hand, the board on his back: there's nowhere on a man to put a three-metre lance away.
  Standing, it's grounded: its butt by his right foot, his hand on the shaft at his chest, as a guard stands with a
  spear. Walking, it's sloped on his right shoulder, his hand low on it before him and its point up behind
  (`carryAim`, `CARRY`, and the at-ease part of `poseLance`; the lance slides through his fist between the two,
  `carryBack`). It used to hang upright from a fist at his hip, held by nothing: the arm's at-ease pose was written
  and never run. It goes to his back, beside the board, only for what needs both hands or the whole body (sitting, a
  dance, the ride down the Fall).
- **Between blows** (`poseReady`, `node --test tests/hero-poses.test.mjs`) the fight's one stance for everyone, its off arm
  held straight out, is mended where it doesn't suit what's in the hands. An archer holds her bow upright before her on
  a bent arm, not out at arm's length. A bard, a sword in one hand and nothing in the other, keeps the empty hand in by
  his hip, not held out open. A paladin with a mace and a board keeps the board up before his chest in reach of a foe
  (short of a block: it turns no blows), where it used to hang at his side.
- **A dragoon** holds his spear in both hands, the rear one at his hip and the other a forearm's length up the shaft,
  thrusts with both, and sweeps its head across before him. The lead hand never lets go: it slides up the shaft as the
  rear fist draws back and back down it as the thrust goes out (it used to come off the spear, open, for the whole of the
  draw). **A paladin with a maul** carries it head up before him, both
  hands on the haft, and the left hand stays on it through his blows wherever a left hand could be.
- **Dashes are runs.** A paladin's charge, a dragoon's step and a boomerang knight's dash used to slide in a crouch;
  they run now (`dash` in `src/sim/heroskills.js`). Lunges that ended all but lying down are played part-way
  (`SOFT_CLIPS`). The chest no longer snaps round in one tick when a whole-body clip ends (`chestOff` in
  `src/sim/knight.js`, for every knight).
- Also: boomerangs hang flat at the thighs, not crossed over the belly; a bard's lute rests on the board's face, not in
  the air behind it; a bow's string is drawn where the bow is, in the hand or on the back; an archer's string hand snaps
  back past the cheek as she looses; blood thrown by the heroes' cuts is a third of what it was; a hero's painted plate
  takes a share of the sky's light on its shaded side (`heroLook` in `src/gfx/materials.js`).

`tests/hero-skills.test.mjs` has a test of the lancer's hold: level lance, board before him and facing them through
guard, thrust and run; the thrust drawn back and driven out; the run stopping short and ending in a thrust. Another that
a dragoon's lead hand stays on the shaft through guard, draw and thrust, and another that a bard's sword put away is at
his left hip through the gesture clips and with the lute part-way off his back.

**Who looked at this** (2026-11-11 and 12): two critics over three rounds, from frames of all 44 bodies (twelve views
each) and every move, filmed in the real game on the real GPU. One briefed as an armourer of thirty years, who read up on
how a harness is built and worn before judging; one as a specialist in animation and textures.

| Round | Armour | Animation | Textures |
| --- | --- | --- | --- |
| 1 | fail, 6 | fail, 5.5 | 6 |
| 2 | fail, 7.5 | fail, 6.5 | 7 |
| 3 | fail, 8.5 | fail, 7.5 | 7.5 |

Neither passed it. Both said from the first round that the lancer fights with his lance, and by the third the animation
critic would sign the lancer whole. The third round failed on one thing each: a bard's sword beside his open hand at ease
(the lute, above) and the dragoon's lead hand leaving the spear in the draw (above). Both were mended after it and no
critic has judged the mending. Left as they are, and theirs to say: the suits' own designs (separated cups, heels,
pauldrons as big as the helm, no scabbards), several recolours the texture critic would change (lancer_m3 and lancer_m4's
plain back plates, boomerang_f3, bard_m3, paladin_f2, dragoon_f1 and dragoon_f3, a few near-twins), skirts that go flat
in a jog, leaps that hang in the air, thrown things with no throwing arm, and the paladin's long wind-ups.

### Looking at their moves, and who looked

`node tools/heroes/moves.mjs all [classes]` plays every move of every class in the real game on a headless browser (a
hero put on the lawn south of a house, practice dead raised before them, the world stepped a fixed number of ticks
between frames through a long lens) and saves the frames; `python tools/heroes/sheet.py` lays each move's frames side by
side, numbered. A plan file names particular strips instead (`node tools/heroes/moves.mjs plan.json`); `--plan` prints
the plan it would run. The bards' lutes are also taken close, from before and to one side, once with what they throw off
and once the hands alone. `node --test tests/hero-skills.test.mjs` plays every move with no page, on the real bodies and
clips, and fails on anything drawn or heard at a place that isn't a number.

The sheets went twice to two reviewers briefed as animators of twenty years (one for the body: anticipation, timing,
weight, contact; one for what's seen at a distance: staging, the scale of effects against the body, colour, cause and
effect), each given what can and can't be changed and asked for a verdict and a fix for every move.

- **The first round** said, of nearly everything: the caster stands idle while the effect plays; foes don't react;
  upright hoops read as portals; leaps are too high and float; thrown things can't be seen or leave the hand late; the
  lance is handled like a sword; hammers are glowing cubes. And of particular moves: the golden boomerang whites out the
  screen, the lancer's shield wall shows nothing, the archer never draws, the lute's hands can't be seen. What was done
  about it is the section above ("A move is performed", "Where a blow lands", and the rest).
- **The second round** found most moves better, a handful the same and almost none worse. What it asked for and got: no
  blow ends folded face down, heavy blows shove what they land on, thrusts draw back between stabs, flashes never show
  their corners, leaps a third lower again, arrows and knives that find their marks, slashes for those with knives and
  not a fist held out, star throws with the arm over the shoulder, boomerangs gold and seen to turn, a hero who stands
  to what he's thrown till it's home, the wheeling strum out to the side.
- **Still open after it** (asked for, and not done or not checked): the dead don't slump for the lullaby or burn in the
  dragon's breath (they have no such poses); a boomerang knight has no catch pose of his own, only a brace; the practice
  dead sometimes show black against the brightest bursts; blood already on the ground is the game's own and stays as
  long as it always has; and nothing of this has been seen on a real GPU or heard, only on a software one, with no
  sound: the timings are from the sim's clock, the look from frames a fifth of a second apart.

### The heroes' armour: what's between the plates

A hero's plates are rigid, so where two part as a joint bends, something has to show. `tools/heroes/mail.py` makes it for
all 44 bodies from each one's own plates (run it again after `build.py`): a mail liner under the torso, one sleeve down
each arm and leg, a coif, armpit gussets and a skirt, every end closed. On lancers, paladins, dragoons and boomerang
knights it's drawn as ring mail, bright on a bright suit and blackened on a dark one (and bright on a pale outfit, a
paladin's, whatever body it was cut from: the coat's code in `info.z` says so); on archers, bards, rogues and ninjas as a
dark quilted coat; inside a helm as shadow. The inside of a plate is dark iron, not its outer paint (a pale lining with a
little light of its own on a pale outfit, and its cloth's inside a little light too) (`heroLook` in
`src/gfx/materials.js`; `docs/RENDERING.md`). The rings are laid along each tube from its own `uv.y` (less 100 on the
deep ones): taken in proportion rather than as a step, it came out at nought, and close up the mail was the black
between its rings. They're drawn only while each is some pixels across, edges as soft as a pixel, the dark between them
not a black, so they don't swim as the hero moves.

- **A chest put back on the body.** On six bodies (lancer_f2, archer_f2, archer_f4, archer_f5, rogue_m1, rogue_m4) the
  armour tool had cut the chest onto the limbs: the two halves of the breastplate rode the upper arms, the belly and
  skirt a thigh. Arms down, the chest swung up to the ears and left a hole. `python tools/heroes/rebind.py` finds a
  chest cut that way and gives it a coat's weights instead: the trunk by height, only the shoulder caps on the arms, the
  skirts shared between the legs. It also mirrors an arm plate that's on one side only (paladin_f2's right vambrace).
  Run it before `mail.py`, after `build.py`.
- **Every piece checked against the bone it sits on** (`misplaced` in `rebind.py`, all 44 bodies): besides those six
  chests, two boomerang knights had a chest strap bound to the left upper arm; it's on the trunk now. Nothing else
  was bound to the wrong part of the body.
- **Knee and elbow cops ride the bend** (`cops` in `rebind.py`): on 34 bodies the small plates over the knees and
  elbows were each wholly on one bone, so they swung off the joint in a bend. They're bound half to each bone now, and
  stay rigid.
- **Where there's no plate at all.** The bodies are built from the armour parts of the source suits and nothing else:
  no body under them. Where a suit shows bare arm or midriff (paladin_f2's upper arms: the single-suit female paladin
  has none there either), there is nothing to restore, and the mail or the quilted coat is what covers it. Bodies made
  from parts of several suits show more of it at rest (5.3% of the outline, against 3.2% for single-suit bodies).
- `python tools/heroes/gaps.py [ids] --out DIR` poses each body with the game's clips, skins it as the GPU does, and
  counts what shows from four sides: see-through holes, the insides of plates, and the covers. Over all 44 bodies and six
  poses, holes fell from a mean of 0.15% of the outline to under 0.1%, and lancer_f2's chest (2.5%, standing still)
  closed. With her coat back on her, archer_f4's crouch went from 2.5% to 0.01%.
- It was reviewed twice by two reviewers briefed as character artists of thirty years (2026-11-10), from game frames
  taken headless. Left undone from their lists: the lower back in a deep crouch (easing the liner onto the cuirass
  sooner was tried and showed more cover, not less), and the lances' black and yellow stripes (the owner's item art).
- The frames were of ten bodies on a software GPU at one sample a pixel; nobody has looked at the result on a real GPU.

**What hangs on them, and their paint** (2026-11-11, after two critics went over all 44 bodies in game pictures:
`tools/heroes/review.py`). The order to make a body is `build.py roster`, `rebind.py`, `mail.py`; `rebind.py` and
`mail.py` can be run again on the built bodies at any time.

- **Quivers stay on the back** (`hangers` in `rebind.py`). The archers' quivers (five bodies) were bound to the right
  upper arm and collar, as the source's weights had them. Arms down, a quiver swung with the arm to lie flat across the
  shoulders, its foot out through the far side of the chest (archer_f5). They're bound to the trunk now, as a cuirass
  is, and so stay as they were made: steep, the foot at the far kidney.
- **Streamers hang from the shoulder** (`hangers`). dragoon_f1's sleeve tails, two thirds of a metre of cloth tied
  round each upper arm, were rigid on the arm (they swung in across her back as the arm came down) and one piece of the
  left one was on the thigh (a scrap in the air by her hip). Each is moved whole in along the arm to the shoulder and
  made cloth that rides the trunk by its height.
- **A cloak hangs from the body, not the arms** (`cloaks` in `rebind.py`, a dozen bodies and more). Cloth keeps its weight on an arm
  only where it's the arm's own (within a few centimetres of the bone and not behind it); a collar bone carries at most
  45% of a cloak's top; the rest rides the trunk by its height. Before, a raised arm dragged paladin_m2's cloak up into
  one flat sheet, and with the arms down it lay across his back.
- **Skin and hair are never dyed** (`Source.bare`, `BARE` in `build.py`). A palette turned any strong colour outside
  the band of leather and gold, and a cheek's blush and a fingertip are redder than that band: rogue_m4's fingertips
  and cheeks were blue. Three sources show skin (the bare-headed rogue, the two ninjas' eyes and fingers); on those, a
  head's flesh-coloured and dark-haired UV islands and a hand's flesh-coloured texels are left out of every palette.
- **A turned colour keeps its depth** (`recolour` in `build.py`). It holds to most of the brightness it had and not
  its HSV value (navy turned to orange at the same value is three times as bright: the lancers' back plates were one
  loud flat block); saturation eases toward full and never clips; a texel that's a near thing goes with its neighbours
  (a red cloak's orange-brown shadows were left as rust in a cloak turned teal, a brown glove's redder texels were
  speckled blue); gilding in shadow turns with the bright gilding where a palette turns gold. The `ash` palette brings
  whites down to an off-white and draws their shading out (`white`), and three new palettes lacquer or dye the bare
  steel and grey cloth as well (`enamel`: `moss`, `plum`, `garnet`).
- **The roster, where the dice were unkind** (`ROSTER_FIX` in `build.py`). dragoon_f4 was parts of five suits in five
  colours; she's the black suit now with the red one's helm and pauldrons. dragoon_m4's legs come with his arms (no
  white tassets), bard_m2 wears the black suit's whole top, boomerang_f2 is the dark suit with blue-enamelled arms and
  boomerang_f3 the pale suit whole, turned to ice. Four near twins have a colour of their own: rogue_m3 moss green,
  ninja_m3 plum, lancer_f3 green, boomerang_m3 garnet.
- `python tools/heroes/look.py ID --pose cheer --yaw 20,180 --out PIC.png` draws a body in a pose, in its own paint,
  from any side, with no game and no GPU (`--dir A --dir2 B` puts two builds side by side). The before and after
  pictures of all of this are from it; none of it has been seen in the game yet.

### The Hollowfang Warrens

The first party dungeon of seven (`src/core/dungeon.js`, `src/sim/dungeon.js`; the others are "Blackvigil Keep", "The
Howling Deeps" and "Four more delves", below, and "Party dungeons: one engine" says how they share the code): a cave system the kobolds dug and the goblins took,
with Venomaw, the green dragon, asleep on her hoard at the bottom. Its portal stands in a heap of rock in the woods
north-east of the town, near the kobolds' den (`PORTAL`), with Captain Vale beside it. Its terrace is dug into the hillside, and
you can walk onto it from every side but the wall's: a wide flight of sixteen steps comes down its front to meet the hill
(a path through the woods ends at its foot), and its two ends are level with the ground or open to it (`portalWall` in
`src/core/sites.js`). It lets in only a full party: four
with you, a lancer and a paladin among them. Inside, a portal by the way in takes you back out at any time, and one behind
the hoard opens once Venomaw is dead. Clearing it pays 1,500 experience and 250 gold, and it all stands again after.

- **Where it is.** Out past the edge of the world and fifty metres under it, so nothing on the surface is ever near it. Its
  shape is nine rooms and the tunnels between them (`ROOMS`, `TUNNELS`, `PILLARS`), made into one field of how far each
  point is from the rock. The sim walks against that field (`src/sim/world.js`), monsters and the party find their way by
  a flow field of its own (`CaveNav`), and its walls, floor, roof, stalagmites and torches are built from it with the
  world's places (`caveShell` in `src/core/delve-build.js`), lit by its fires: about a hundred wall torches (one every seven
  metres round a room, every six down a tunnel) and thirty-odd braziers on posts round the bigger rooms (`torches`,
  `braziers` in `src/core/dungeon.js`). What they burn on and how a flame is drawn: "The delves' lights and dressing". Down there a frame lights the thirty nearest of them (two and a half times the
  tier's count; a phone keeps its two), and a frame's lamps went from 28 to 36 for it (`MAX_LIT` in
  `src/gfx/shaders.js`).
- **What's in the rooms.** Each has what its name promises (`src/core/delve-warrens.js`, drawn by `PROPS` in
  `src/core/delve-build.js`): the Diggings their shoring, carts on rails, picks and spoil heaps; the Tallow Pit three
  vats, the pit itself with a skin on it, candles on every ledge; Grubnash's Dig props at his diggers' holes and what they
  threw out; the Warren hide tents and a seep of water; the Feasting Hall tables, a carcass on a spit over a fire that
  lights the room, barrels; the Twin Thrones two seats of piled stone with backs of bone, a different cloth on each; the
  Bone Stair long bones laid as steps down the tunnel and heaps of them below; Venomaw's Hoard gold either side of her
  perch and along the back wall, clutches of eggs, the bones of who came before. Stalactites hang from every roof, longer
  where it's high; where roof and floor are near enough a column stands; eight blind niches are cut off the rooms; and
  five rooms have a rock of their own, some with a seam of another through it (`rock`, `seam` in `ROOMS`). Only the vats,
  the feast's two tables and the two thrones are solid, all at their rooms' edges: the floors the fights use and the ways
  auto-play walks are as they were.
- **The packs.** Five rooms of kobolds and goblins, which wake as you come into them and stay dead till the Warrens reset.
  They're a party's work, not one wizard's: each has sixteen times the life of its cousin in the woods and hits two and a
  half times as hard (`PACK_TOUGH` in `src/core/dungeon.js`), and between its blows it plays its kind's tricks: a kobold
  lobs a rock (a circle that follows you a moment, then stays where the rock will land) or splits the floor along a
  line; a goblin throws a fan of knives (five from one in armour) or a pot of fire that burns where it breaks.
- **Grubnash the Tunnel-King**, a kobold three times the size. Every four seconds or so, one of: the roof comes down (a
  circle under each of you, and more wherever); his pick splits the floor along a line, three lines once he's under half
  his life; a boulder at whoever's furthest off, which bursts into eight shards where it lands; a stamp that sends a ring
  out along the floor, to be jumped; rubble coming up in a row at one of you. At seven tenths and a third of his life he
  calls his diggers out of three holes round his dig; they run to him, and each one that reaches him is eaten and makes
  him hit harder. Kill them.
- **Skrit and Skrat**, goblin twins. They share their pain: whichever has less life left takes half of what lands on it,
  so keep them even. Skrit is fire: three pots in a row across whoever's stood longest in one place (two seconds or more,
  the tank aside; else across one of you), each leaving a pool that burns 40 a second for eight seconds, more than the
  healer can mend (`POTS` in `src/sim/dungeon.js`); two fans of bolts (the second through the
  gaps of the first), a wheel of four bars of fire that turns about where he lit it for six seconds, and a row of bolts
  coming on abreast with one way through. Skrat is blades: a whirlwind that cuts all within reach and throws blades off
  as it turns, a line marked to one of you that he then comes down, and blades flung out all round, twice. When one dies
  the other goes wild, and its moves come nearly twice as often.
- **Venomaw, Mother of the Warren.** Only the tank should face her. On the ground, every four seconds or so, one of: her
  breath, a cone before her that's aimed as she draws it and held there; acid spat high at three of you, a pool where
  each gob lands; her tail, coiled to one side and then swung right round behind her as she turns (everything behind her
  shoulders, and then a ring along the floor to jump); her claws, three furrows fanned out before her; her wings beaten,
  fourteen gobs flung out all round, twice; a stamp, three rings out from her one after another. At six tenths of her
  life she takes to the air and her whelps hatch: she swoops the length of the hoard twice, each along a strip that's
  marked first and left burning, makes for her perch and breathes across the whole cavern (only rock between you and
  her keeps that off, so hide behind a pillar), then dives onto one of you: a circle that follows you a while, and a
  ring along the floor as she lands. Then she's frenzied: her moves come faster, and with them venom raining from the
  roof and gobs poured out of her in turning streams.
- **Her body's part in it** is new too. The tail whip is laid over whatever clip she's in (`bendTail` in
  `src/sim/moves.js`): the tail's joints are found by name and turned one after another, so it coils, lashes and
  ripples. In the air she noses down as she comes on and rolls onto a wing as she turns (`tipBody`), rises on her `jump`
  clip, swoops on `fly2` and comes down on `land`: clips her model had and the game never played. Her claws, breath,
  wings and stamp each play a clip of their own (`TripoMonster.perform`).
- **A boss leaves a hoard**, on top of what its body drops (`rollLoot` 20 and 21 in `src/items/items.js`). Grubnash, and
  the twins: a rare staff or better (epic, one time in three), two more pieces as good from skull, shield and robe, a
  gem, a scroll and 150 to 260 gold. Venomaw: an epic staff, skull and shield at the least, a robe, one thing more
  that's legendary, two gems, two scrolls and 400 to 700 gold, besides the dragon's own drop.
- **They come for you too.** The tank doesn't hold everything for ever. Every seventeen seconds or so a boss turns from
  him to you (Venomaw every twenty-two): it's called out, you have a breath to get behind the tank or out of its
  reach, and for four or five seconds nothing holds it (`turnOn` in `src/sim/dungeon.js`, `fixOn` in
  `src/sim/foes.js`). It doesn't turn while it flies, spins or breathes, and Venomaw holds her breath while her head's
  on you. Among the packs, now and then one breaks off the tank and comes for you for a few seconds, two at most at once
  (`stepPacks`); the tank goes after what's loose and takes it back.
- **Every mechanic is called out** on the screen as it happens, with what to do about it (`WARNINGS`), and each boss has a
  bar of its own at the top of the screen.
- **A wipe** stands you and your party at the way in, with everything you'd killed still dead and the boss you fell to at
  its full life again. A save made inside loads at the portal outside.
- **The bosses** are bigger, recoloured copies of the rank and file (`VARIANTS` in `src/core/tripo-monsters.js`): the same
  models and clips, a height and a palette of their own.

`node tools/dungeon/check.mjs` walks it, and the other two: every room reachable from the way in, every pack's and boss's
place in the open, the portals clear of the rock, the roofs high enough and under the line the shaders call underground,
no delve inside another's box or under the land, every prop a kind the builder knows, every move a deck names and every
call a fight makes there to be made, and how many triangles each delve costs.

`node tools/dungeon/fight.mjs` plays the fights out, with no page and no GPU (`fight.mjs warrens` for these; with nothing
named it plays all three delves, a process each; a boss's or a pack's key plays that one): the sim booted in Node as its worker boots
it, a level 8 party hired (lancer, paladin, archer, rogue), and a player who shoots Firebolt at what the party's on, walks
out of whatever's marked, steps across the way of shots and jumps the rings. `--slow` has that player see each mark and
shot half a second late, as a person does; `--still` never moves. It fails on an error in a tick or a shape with a bad
number in it. What it gave when the Warrens were tuned, over two to twenty-one fights of each:

| | Seeing it at once | Half a second late | Standing still |
| --- | --- | --- | --- |
| A pack of four | 21 to 29 s, the player all but untouched | 27 to 29 s | won, the player down to two thirds |
| Grubnash | 85 to 97 s, player down to 70% | 63 to 94 s, down to 37% | dead, or alive on a sliver |
| Skrit and Skrat | 68 to 78 s, down to 32% | 61 to 85 s, down to 5%; fell once in 21 fights | dead in 30 to 60 s |
| Venomaw | 145 to 148 s, down to 16% | 132 to 165 s, down to 16% | dead in 33 to 83 s, once alive at the end with nothing left |

Since then the party's new moves have made it about a quarter stronger: by the time of the facing fix the twins fell in 54
to 63 s, Grubnash in about 75 and Venomaw in about 90, and standing still lived through the twins four fights in five. Two
things were wrong besides. A paladin's or lancer's board coming home overdue to a thrower on the move gained half again
every tick until it stood 10^38 m off, which this tool found, one Venomaw fight in five, as a shape with a bad number
(`stepShotX` in `src/sim/heroskills.js`: it comes home at the pace it left the hand now). And a pool pushed whoever stood
in it out across its edge (see "Monsters' attacks"), so nobody burned in one. With those fixed, the twins at 3,600 life
each (were 2,900) and Skrit's pots as the twins are told above, it gives: the twins in 64 to 71 s seeing it at once, the
player down to two thirds; 64 s half a second late, untouched; standing still, dead in 22 to 47 s (five fights of five). Grubnash and Venomaw are as
the party left them: about 72 s and 90 to 100 s; standing still Venomaw kills you in some 46 s, and Grubnash leaves you on
a quarter.

Before this pass the same player took 136 s over Grubnash, 124 s over the twins and 166 s over a Venomaw of 9,000 life
(she had 16,000, and took nearly five minutes by the notes then), and standing still lived through the twins and the
dragon. The bosses' lives are `BOSSES` in `src/core/dungeon.js`, the fights and their numbers `src/sim/dungeon.js`. That
player aims perfectly and never tires, and its Firebolt is not a person's whole bar, so read the times against each other
more than as what a person will get. **Nobody has played these fights by hand, and none of it has been seen drawn in
the game**: see "Monsters' attacks" below.

### The lancers' spinning shields

The boards a lancer calls up round himself (Tower Shields, Bulwark Nova, Charge of the Order, and a hired
lancer's Shield Wall) are real golden shields, not kites of light: the four from VELSCOUR's Lancer (a round one, a
diamond, a kite and a tower), each with a worked face and a rear of dark hide and gold grips, so a ring of them shows
fronts on the near side and backs on the far side as it turns. The sim draws one with `shield3` (`src/sim/heroskills.js`),
which is the shape `FX.SHIELD` (`src/sim/spells.js`: its age is which of the four, `SHIELDS`); the renderer builds the
four meshes from their outlines and draws them lit, with their element's light on the rim (`src/gfx/spellfx.js`).

VELSCOUR's shields are 44x56 pixel turntables (kept in `art/lancer_shields/`), far too small to enlarge as pictures, so
`python tools/shields/lancer_spin.py` (pillow, numpy, scipy; `--sheet` writes `tools/build/lancer_shields.png` to look
at) takes each one's proportions and wear from its sheet, draws its outline clean and works its face in relief. It writes
`assets/game/fx/lancer_shields.webp` and `src/gfx/shieldshapes.js`: don't edit either by hand. Nothing on them reads as
a letter (the V and T rule). Test: `node --test tests/lancer-shields.test.mjs`. To look at them in the game:
`node tools/heroes/moves.mjs all lancer`. The paladin's Divine Shield and Crusader's Charge are still boards of light.

### Party dungeons: one engine

There are seven party dungeons now, and one engine for them. A dungeon is a *delve* (`DELVES` in `src/core/dungeon.js`):
a key (`warrens`, `blackvigil`, `deeps`, and `vaults`, `sporehold`, `playhouse`, `kingsbarrow`: see "Four more delves"), its own place out past the world's edge and under it, its own field, box,
rooms, tunnels, pillars, props, packs, bosses, way in, two portals inside, portal out on the land, last boss, level,
packs' toughness and pay. The Warrens' layout is in `dungeon.js` itself, as it was; the keep's is
`src/core/delve-blackvigil.js` and the Deeps' `src/core/delve-deeps.js`, plain data. To add another: a file like those
(`src/core/delve-lay.js` has the pieces a layout is written with), a line on the end of `DELVES`, its bosses' bodies in
`VARIANTS`, its fights in `src/sim/delve-fights.js`, its way through in `WAYS` and its packs and bosses in `KNOWN`
(`src/ui/autowarrens.js`), and a quest for its first boss and its last (`tests/quests-beyond.test.mjs` wants them).

- **By where you are.** Everything that takes a world point (`caveRoom`, `caveFloorY`, `caveRoofY`, `caveKeep`,
  `caveClear`, `caveRay`, `roomAt`, `inDungeon`) finds the delve by its box, so the sim, the player, the heroes and the
  renderer never ask which. `delveAt(x, z)` gives its key (or null), `delveOf` the delve. The names without a delve in
  them (`ROOMS`, `PACKS`, `PILLARS`, `ENTRY`, `EXIT_IN`, `EXIT_OUT`, `PORTAL`, `PERCH`, `DUNGEON_BOX`, and `CaveNav`,
  `grid`, `toWorld`, `torches`, `braziers` with no delve passed) are the Warrens' own, which is what auto-play reads.
  `BOSSES` is one list across all three, the Warrens' first, so `EV.DELVE, DELVE.BOSS_DOWN, n` means what it did;
  `WARNINGS` grew at its end (`WARN` finds the new ones by name) and the Warrens' numbers hold.
- **A field each, built when first asked for,** half a metre a cell and kept as Int16 (4 mm a count): the three together
  are 3.6 MB a thread, where one grid over all of them would have been the size of the world. A field is worked out a
  four-metre block at a time from only what reaches the block: 200 to 400 ms each here. A walking field each too
  (`World.caveNav`).
- **Two kinds of shell** (`style`): a cave is round lumpy rooms and winding tunnels; a castle is rooms with four straight
  walls (`hx`, `hz`), level floors, straight passages of one width, a roof that's level over each room, floor raised a
  step (`daises`), alcoves (`nooks`), a room whose floor is a stair (`tz`). What stands in a room is a prop (`props`:
  kind, place, and `solid: true` if it's rock to the field); `src/core/delve-build.js` builds both shells and every
  kind of prop, out of `sites.js`. `portalWall` stands a terrace anywhere now: only the Warrens' is dug into its hill.
- **The sim** (`src/sim/dungeon.js`: one `Warrens` for all of them, `sim.warrens`, with `delve` the one you're in): each
  delve's portals, wipe (stood at that delve's way in) and reset (a quarter of an hour after you left it, or as you
  leave it cleared) are its own. A save made in any of them loads at its portal outside. A pack may stand somewhere in
  its room (`at`), each on a spot of its own (`spots`), be led by an elite (`elite`), walk a beat till it sees you
  (`walk`), and be joined by more through a door part way through (`more`).
- **A boss as data** (`src/sim/delve-fights.js`, run by `run` and `play`): its opening call, its deck of moves (each: whom
  it's for, the clip the body plays, when in it the move goes off, its call, and a line or two of `MOVES` and
  `sim.perils`), adds at so much of its life and where they come from, its enrage, how often it turns on you, and a
  `step` of its own for what's particular. The Warrens' three are still the methods they were.
- **The rest follows**: the shaders call each box underground (`indoorAt`), the renderer lights each delve's fires in its
  own colour (`look`: the keep's burn redder and wider, the Deeps' are blue-white and don't flicker; a flame can be
  tinted as a painting can, `dark:flame` and `frost:flame`), the map has a chart for each, the party's words at the door
  are the delve's (`words`), and clearing one pays its own (`pay`).
- **What the later four added to it** (see "Four more delves"): a boss that keeps away until others are dead (`needs`,
  and `shut`, what its empty room says); a boss stood somewhere in its room other than the middle (`at`); a pack's own
  toughness and way of fighting (`tough`, `ai`), and a delve's own names for its rank and file (`names`); a fight's
  `order` (where a body should be, or that it mustn't move), which the hired party obeys and auto-play is sent; marks
  to stand in and blows shared (`soak`, `share` in `src/sim/perils.js`); a body's own say in whether it dies
  (`lastStand` in `src/sim/tripo.js`); a tunnel left dark (`dark`); three more kinds of lamp (`look.lamp`: a bracket
  of fungus, a corpse-light, a stone bowl), two more tints for the paintings (`mire:`, `spore:`), a castle's banners in
  the delve's own cloth or none (`look.banner`).
- **A plan of each as a picture**: `node tools/dungeon/chart.mjs [delve ...] [--out dir]` draws the floor as the field
  has it, every room with its walk from the way in, the packs, the bosses, what's solid, and the doors a fight's adds
  come through (into `tools/build/delves/`; needs Playwright's Chromium).
- **For looking**: `bm.warrens('enter', { delve: 'blackvigil' })`, `bm.warrens('boss', { boss: 'sorvane' })` (its door,
  the bosses before it down), `bm.warrens('room', { room: 'bv_hall' })`, `bm.warrens('reset', { delve })`.

### The delves' lights and dressing

Every fire down the seven delves was a cone in the flat flame colour: a pyramid. Now what burns is a flame and what it
burns on is a thing (2026-11-13, three passes with two critics: below).

- **Flames.** A flame isn't built. `fire()` in `src/core/delve-build.js` puts it in `K.fires` (root, half width, height,
  kind, the delve's `look.flame`), `buildDelveFires` in `src/gfx/interior.js` makes one buffer of them with a run for each
  delve, and the glow pipeline that draws the houses' hearths draws the run of the delve you're in, added over the
  picture. Three kinds: a `flame` (a card that turns about its own upright to face you, noise climbing it, pinched to a
  tip and torn at the top, deep in its colour at the root and edges with a paler heart, leaning with a draught), a `glow`
  (a soft round that faces you whole: the lit air round a light) and a `wisp` (a rounder, slower flame that bobs). An open
  fire is three cards (`blaze`), wide and low under two tongues. Each delve's colour is in `HUES`. Open fires near you
  throw sparks (`fireSparks` in `src/gfx/renderer.js`, from `emitAmbient`).
- **What they burn on** (`fires()`): in the Warrens a stave jammed in the rock with a wrapped head, braziers on three
  lashed legs, and every third a fire on the floor in a ring of stones; in the keep cressets, a cage of bars on an arm or
  a clawed stand, coals in them; in the Playhouse sconces of three candles and stands of six (`lamp: 'candle'`); the
  Kingsbarrow's bowls on corbels and standing stones; the Deeps' six-sided crystals of ice on a boss of rime with the
  cold light in the heart of the tall ones; the Vaults' wisps over a low wet stone; the Sporehold's brackets in tiers
  sunk into the wall and its caps. A fixture is put at the wall it hangs on (`back`), not a set way before it.
- **Fires hung over the great rooms** (`'hang'` in `braziers()`, `src/core/dungeon.js`): three or four over a cavern
  eighteen metres and more across, a grid of them down a castle's room twelve and more wide, about five metres up: an
  iron basket on chains, a wheel of candles, a stone bowl, a cluster of icicles, caps grown down from the roof, three
  wisps. Their light is from under the fixture, reaches seventeen metres and is five times a brazier's, since it falls
  off by the square of the way; and a frame with more lights than it can light keeps a far-reaching one before a small
  one (`writeFrame`). The portals' own fires inside a delve burn as that delve's do.
- **Dressing** (`src/core/delve-dress.js`, worked out from each delve's field, nothing placed by hand, none of it
  solid, all of it at the edges but what lies flat). A castle: a frame to every doorway (jambs, imposts, lintel and
  relieving stones; joinery in the Playhouse; a trilithon in the Kingsbarrow, `megalith`), piers along the walls between
  the lights with beams across from pier to pier and lighter ones between (slabs on corbels where `look.beam` is stone,
  timber with purlins in the Playhouse), a plinth and a string course on every straight wall (`castleShell`), and in the
  bays the keep's chains and shackles, the Playhouse's leaning flats, sandbags and rope (`bays`), the Kingsbarrow's bones
  on shelves (`loculi`). A cave: walls that lean back as they climb with their upper half in the roof's stone, a roof
  lumpier than the field's (`roofLump`, seen only), ribs of rock every so far, fallen rock along the foot of every wall,
  something across the tunnels (`span`: the kobolds' shoring, the Vaults' broken piers, roots, icicles), litter by the
  walls (`litter`: bones, pots, crates and staked rags; drifts and frozen falls; pools, reeds, broken columns and mooring
  posts; caps and threads) and flat on the open floor (planks, cart rails on sleepers, ice, pools with scum on them,
  steps going down into the wet, rings of caps). Stalagmites and stalactites have a collar, two lengths with a kink and
  a point (`tooth`); caps a foot, a skirt, gills and a cap in two rounds; a hoard is slumped tiers of coin in a gold of
  its own (flat material 115); the wardrobe's costumes are skirts, bodices and sleeves.
- **Drawn apart.** The delves and the Test Dungeon are a run of their own in the static mesh (`K.deep`, `under` in
  `buildSites`, `staticRuns` in the renderer): down there only that run is drawn, on the land only the land's. The land
  used to draw all 337,000 of the delves' triangles in every frame; it draws none of the 700,000 there are now. The sun's
  shadow maps still take the delves' rock, or daylight shafts leak into them (seen: a grey haze in every hall). Scenery that
  comes and goes down a delve (`Kit.group`: the Gravewarden's stones) says which run its corners are in (`under`).
- **Counted and looked at.** `node tools/dungeon/check.mjs`: the Warrens 81,000 triangles (47,000 before), the keep
  136,000 (63,000), the Deeps 107,000 (42,000), the Vaults 70,000 (42,000), the Sporehold 152,000 (58,000), the Playhouse
  79,000 (36,000), the Kingsbarrow 75,000 (51,000). `node tools/dungeon/looks.mjs [delve ...]` prints the arguments
  for `tools/world/views.mjs` that look across three rooms of each delve and close at a wall light and a standing one,
  with the player left at the way in so nothing wakes. One browser a delve: a headless one loses its GPU after two.

**Three passes, two critics.** After each pass two reviewers, briefed apart and shown only the pictures (35 a pass,
headless, software GPU, 960 by 600), took it to pieces: one for the lights, one for detail and dressing. Out of ten,
the original, then after each pass:

| | Lights | Detail |
| --- | --- | --- |
| The Warrens | 4, 6.5, 6.5, 7.5 | 3, 4.5, 5, 5.5 |
| Blackvigil Keep | 3, 5, 5.5, 7 | 3, 5, 5.5, 5.5 |
| The Howling Deeps | 4, 5.5, 7.5, 7 | 3, 3.5, 6.5, 6.5 |
| The Drowned Vaults | 4, 6.5, 6.5, 6.5 | 2.5, 4.5, 4.5, 5 |
| The Sporehold | 3, 5.5, 5.5, 7 | 3.5, 4, 5.5, 6.5 |
| The Hollow Playhouse | 4, 6, 4.5, 6 | 4, 5, 6, 6 |
| The Kingsbarrow | 3, 6, 4.5, 7.5 | 3, 4.5, 5, 5.5 |

(Each round's reviewer marked the rounds before it again, so a column isn't one hand's.) What they changed: after
the first, the grey haze (found from their complaint of fog), fires that fill their bowls, the keep's red and the
barrow's green, lights hung in the great rooms, crystals with faces, wisps with nothing under them, fixtures fixed to
their walls, ribs, beams, shelves, scatter, the Playhouse's inside walls (it wore a house front), narrower boards.
After the second: hung lights that reach the floor, each delve's own light colour, ambient cut in the Playhouse and
gone from the Kingsbarrow, the cave's wall going up into its roof, bays, trilithons, drowned masonry, frozen falls,
rails, costumes, the keep's pale panels. After the third only what was quick: the sconces' plates, the ribs' steps,
the frozen falls made ribbons, the hung lights' point lower.

**Not done, and said by them at the last:** the middle of every room is still an open floor with trim round it (it's
where the fights are, and nothing here is solid, so only flat things lie there); a cave's lower wall still reads as a
built band under rock; the Playhouse's plaster is lit by its ambient more than its candles and its floor takes little
light; the Deeps' hung cores are a bluer blue than its crystals; the Vaults' new masonry wasn't in any picture;
the castles' walls are flat above the string course; flat tops of boulders and stumps stretch their paintings. **The
last quick changes were seen in two pictures only** (a crystal in the Deeps, a cresset in the keep), not put before the
critics. Nothing was looked at on a phone or measured for frame time, and nobody has walked any of it by hand.

### Blackvigil Keep

The second party dungeon (key `blackvigil`; `src/core/delve-blackvigil.js`), for a party of level 14 and up: Velscour's
castle at the end of the Vigil Road. Its gate stays shut; the way in is a portal on a terrace before it, facing down the
road (`portal`, at -4914, 200). Inside it's a castle and not a cave: sixteen rooms with straight walls of coursed stone
on a foot of his black stone, flagged floors, roofs up to 22 m, his red hung down the long walls of every high room, his
fire redder than a torch's. 806 m from the way in to the way out (the Warrens are 494). Clearing it pays 4,200 experience
and 700 gold.

- **The rooms**, in the order you walk them: the Gate Passage (the portal, a portcullis drawn up over the way on), the
  Guardroom, the Lower Ward (a pillared hall, cages hung from its roof), the Warden's Gate, the Barracks (and off it the
  Armoury, a dead end worth its pack), the Sorcerers' Gallery (five alcoves a step up, east and west by turns), the
  Black Library, the Magister's Sanctum, the Chapel of Velscour (pews, his altar under two teeth of black glass; his
  things only), the Great Stair (twelve metres up in forty-eight steps), the Great Hall (six long tables, the high table
  on its dais, two hearths, three wheels of fire hung from the beams), the Hollow Court, the Banner Walk, the Antechamber
  and the Throne Room.
- **Tons of his knights and sorcerers** means fourteen packs of four to six, at five times their cousins' life and a third
  harder a blow (`tough`), two to a room in the Lower Ward and the Great Hall, three that walk a beat (the gallery, the
  stair, the banner walk), two that are joined by more through a door once half of them are down (the barracks, the high
  table), and the gauntlet: five necromancers stood one to an alcove down the gallery, with knights walking it between
  them. Three are led by a necromancer lord. They're drawn from every knight the roster has (nine today: the three and
  their six look-alikes), necromancers, plague knights. Only twelve Tripo bodies stand at once, so a pack that wakes when
  the slots are full stands when there's room. The knights have a sweep of the blade, the shield shoved forward and the
  lance run home as well as their blood lance and wall of bolts (`TRICKS` in `src/sim/moves.js`).
- **Ser Maldrec the Hollow, Warden of the Gate.** He sets his shield and stands behind it five seconds: what's in front
  of it burns, blows glance off him, and the party goes round behind him. Between: his lance lowered down a line at
  whoever's furthest, a sweep, a stamp whose ring you jump, three lances of blood fanned. At seven tenths and a third of
  his life the portcullis guard comes through the side doors, two knights and then three.
- **Magister Sorvane**, a necromancer lord. Circles drawn under two of you that burn on for fourteen seconds, bone
  marching up three lines, lights that follow you, cold rings, a wall of bolts with a gap. Every half minute he stands
  and speaks the Unmaking for six seconds: take a twentieth of his life off him before the last word and it breaks and
  he reels, taking half as much again for a while; else it lands on everyone. There's nothing on the floor to run from
  then: the answer is to strike him. At three quarters and four tenths he raises knights out of the floor.
- **The Hollow Brothers**, Ser Garrow with the sword and Ser Gault with the lance, at once. One covers the other, turn
  about every eighteen seconds and called out: the covered one takes a seventh of what lands on him, so strike the one
  who covers (the hired party does: `focus`). Twice they stand back to back in a wheel of fire. Which you kill first
  matters, and differently from Skrit and Skrat: Garrow left alone takes up the lance, gets a quarter of his life back
  and fights with both decks; Gault left alone goes berserk, hitting half as hard again and nearly twice as often.
- **The Castellan of Blackvigil**, the last and largest (3.4 m). On foot: sweep, charge, three rings of a stamp, lances,
  a wall of bolts. At six tenths he goes back up to his throne, where little hurts him, and the hall fights for him for
  twenty seconds: the banners burn and fall, a strip of fire right across the floor from every other one and then from
  the ones between, and the possessed come down from five doors, four and then four more. Then he comes down into the
  dark: he hits harder, and red eyes open at the edge of the room in pairs and come after you, and embers rain.
- **The bosses' bodies** are the possessed knights (a villager's head on a knight's body, eyes that glow:
  `possessed_knight_1` to `_3`), grown to 2.7 to 3.4 m as `VARIANTS`, each falling back to the plain knight it's made
  on in a roster without them. Each leaves a hoard (`rollLoot` 20; the Castellan 21).

### The Howling Deeps

The third (key `deeps`; `src/core/delve-deeps.js`), for a party of level 10 and up: a frozen cavern under the Rimeholt
Fells. Its portal stands at the Howling Mouth (880, 3990), facing the path from Frostwatch. A cave as the Warrens are,
in rime and ice: frosted rock, icicles for stalactites, pillars of ice from floor to roof, sheets of it on the floor,
shards in the walls with a cold blue-white light in them where the Warrens have torches, crystals where they have
braziers. 548 m end to end. Clearing it pays 2,600 experience and 420 gold.

- **The rooms**, in order: the Howling Mouth, the Wind Galleries, the Frozen Herd (beasts caught in the ice where they
  stood, horns and ribs standing out of it), the Goat-King's Hall, the Webbed Gallery, the Frozen Falls (a river caught
  as it fell), the Brood Pit, the Lightless Stair (no fires at all), and the Sleeper's Lake, sixty metres of level ice
  with dark shapes under it.
- **The packs**, by what lives in the cold, at five and a half times their cousins' life: goat men, werewolves (two more
  come out of a side gallery), six spiders and a flesh demon in the webs, goat men and a wolf at the falls, three night
  demons on the stair (which stand still while you look at them, as they do anywhere). No harpies: a flyer under a
  roof wasn't tried.
- **Hrymgar the Goat-King** (3.1 m). Horns down along a line at whoever's furthest; three charges one after another at
  three of you; a stamp of three rings; a ring to jump; ice from the roof on each of you; a block of it thrown, that
  bursts. At two thirds and a third his herd comes down two galleries.
- **The Brood Mother**, a spider 2.9 m high. Webs thrown under two of you that hold their ground thirteen seconds,
  threads out from her five ways and again between, two fans of spit that leave puddles, a cone of venom, venom rained.
  At eight tenths, just over half and three tenths a brood hatches at the room's edge: four, five, six spiderlings.
- **The Sleeper Under the Ice**, a night demon 3.7 m high (it doesn't freeze when watched: a boss fights by its deck).
  Cracks across the lake through one of you that stay open nine seconds and bite what crosses, the dark come after you,
  cold rings, ice from the roof, a wail with a still place close in against it. At six tenths it goes under the ice,
  out of sight and reach, and comes up three times beneath one of you (a circle that follows, then a ring to jump); the
  third time it stays up, the lake cracks six ways, it hits harder and cracks the ice five ways at a time. At three
  tenths two of its dreams walk.

`node tools/dungeon/fight.mjs` on both, a party of lancer, paladin, archer and rogue a level over the delve's (11 and
15), one to three fights of each:

| | Seeing it at once | Half a second late | Standing still |
| --- | --- | --- | --- |
| The Deeps' five packs | 33 to 44 s, the player never under 48% | 33 to 40 s, never under 43% | (one tried) won at 33% |
| Hrymgar | 121 s, down to 29% | 125 s, down to 26% | dead in 86 and 100 s |
| The Brood Mother | 99 s, down to 47% | 92 s, down to 46% | dead in 28 s; once alive on 9% |
| The Sleeper | 133 and 134 s, down to 37% | 127 to 131 s, down to 28% | dead in 45 and 56 s |
| The keep's fourteen packs | 22 to 57 s (the gauntlet 120), never under 56% | 23 to 84 s; the barracks killed the player once in four | (one tried) won at 49% |
| Maldrec | 131 s, down to 71% | 142 s, down to 41% | dead in 81 and 87 s; twice alive on 5 and 8% |
| Sorvane | 99 s, down to 62% | 95 s, down to 28% | dead in 38 s; once alive on 4% |
| The Hollow Brothers | 113 s, down to 56% | 106 s, down to 39% | dead in 42 and 89 s |
| The Castellan | 151 and 171 s, down to 42% | 141 and 173 s, down to 36%; fell once in three | dead in 71 to 97 s |

**That table is from before the other Tessariels had their skills** (merged from main after it was made): with them a
party kills these bosses in 60 to 125 s, and a player who never moved outlived five of the seven. So what the new bosses
mark and throw now lands harder (`BITE` in `src/sim/delve-fights.js`: 1.45 times, the Brood Mother 1.25, Sorvane and the
Sleeper as they were). Played again after that, three fights of each seeing at once and three half a second late: all
won but one of Sorvane's (seeing at once, before his bite was put back to 1) and one of the Brood Mother's (late, at
1.45); with the bites as they are now Sorvane, the Brood Mother and the Sleeper were played three and three again and
all won. Standing still, two fights of each: dead every time to Maldrec, Sorvane, the Castellan, Hrymgar and the Sleeper;
once in two to the Brood Mother; the Hollow Brothers leave him alive on about 30%. The packs were not played again.

The Sleeper and the Castellan were turned down after their first runs (a late player died to each) and the keep's
bosses' marks turned up (a still player lived through Maldrec and the Castellan); the barracks was cut from six and
three to five and two after the last of these, and the possessed made lighter, and **those two changes and the knights'
three new tricks have not been played since**. The first three bosses of the keep were measured at 78, 40 and 58 a blow
and now have 88, 46 and 66. `tools/dungeon/check.mjs` passes for all three delves (the keep 57,000 triangles, the Deeps
42,000, the Warrens 45,000 with their new dressing, where they were 36,000). **Nobody has played either dungeon by hand.**
Not done: no quartermaster stands at either new portal (hire in town or at the Warrens' and walk your party there); the
keep's braziers don't really go out in the Castellan's last phase (only the words say so); auto-play knows neither (see
`node tools/autoplay/check.mjs`, which says so and fails until it does).

### Four more delves

Four more party dungeons on the same engine, one for each country that had none: the Drowned Vaults (the Weeping Fen),
the Sporehold (the Rustwood), the Hollow Playhouse (the Gallowswood) and the Kingsbarrow (the Barrow Moor). None of them
is either letter's: no red of his, no gilt of the other's, nobody's mark (README "The two sides"). Each has its own
shape, its own look and light, its own names for what lives in it, three bosses, and a portal standing at a place that
was already on the land. Their monsters are the roster's, recoloured, resized and renamed (five new palettes in
`palettes.json`: Drowned, Sporebloom, Porcelain, Verdigris, Gravegilt; the bosses and the smaller things as `VARIANTS`).

**What's new about their bosses** is that each has one thing that isn't a mark to be out of. A mark is still drawn for
it where there's something to draw, but the answer is somewhere to *be*, or not moving, and the fight says so as it
goes (`order` in `src/sim/delve-fights.js`: `{ to: [x, z], urgent }` or `{ still: true }`). The hired party does as it's
told (`companion` in `src/sim/hero.js`), auto-play is sent the same with the fight (`tactics` in
`src/ui/autowarrens.js`), and the player in `tools/dungeon/fight.mjs` obeys it too, so the fights can be played out
headless. Every one is called out on the screen in words, as the Warrens' are.

| | Level | Shape | Way in to way out | Pays |
| --- | --- | --- | --- | --- |
| The Drowned Vaults (`vaults`) | 9 | a coil of caves round a sump | 426 m | 2,300 xp, 380 gold |
| The Sporehold (`sporehold`) | 11 | a trefoil of caves off a hub | 307 m by the short way; about 620 m walked | 3,000 xp, 480 gold |
| The Hollow Playhouse (`playhouse`) | 13 | a theatre, front of house to attic | 341 m | 3,800 xp, 620 gold |
| The Kingsbarrow (`kingsbarrow`) | 16 | a ring of walks round a vault | 164 m by the stair; about 560 m walked | 5,200 xp, 860 gold |

#### The Drowned Vaults

Under the Sunken Mile (`src/core/delve-vaults.js`; its portal by the causeway's broken arch, -430, -2717). The old
causeway's toll had a strongroom cut into the one hard rock in the fen, and when the causeway sank the fen came in after
it. Wet green-black rock, standing water in every room (set toward the Sump's side), corpse-lights for torches.

- **The rooms** wind once round the Sump and down into it: the Sunken Stair, the Drowned Toll, the one long gallery
  (round and smooth: something bored it), the Reed Galleries, the Bloat's Wallow, the Great Cistern (and off it the
  Strongroom, a dead end worth its pack), the Tidehall, the Sluice, and the Sump, which is two caverns run together
  with the causeway's piers standing in a line down it. All the way round there are signs of what's at the bottom
  before it's met: its bores, falling steeply away, the holes it has left in the floors, which look as the holes
  in its own fight do, and two barred drains, in the Reed Galleries and the Great Cistern, down which the Sump's light
  and water are seen from above.
- **The packs**: the drowned (the possessed, in the fen's colours), drowned children, mudlarks (kobolds) who work the
  gallery on a beat, bog drakes, and the Vault-Keeper in the Strongroom.
- **The Bloat** (a plague giant, 4.4 m). Bile in pools, a gout of it along the floor, a cone, a stamp. As he's cut down
  he swells for five seconds, four times in all, and bursts on everyone he can see: be behind one of his wallow's four
  rocks. What runs down the back of a rock that sheltered anyone fouls it for a minute and a half, so each burst wants
  another rock, and the party is sent behind one clean one together.
- **Mother Sallow, the Tidecaller.** At every fifth of her life she walks to the north wall of her hall and calls the
  tide: everything but the high rock (eight metres across, off to one side) is under for seven seconds, and from where
  she stands she cuts the rock in two, and then again to one side. Between: hands out of the water that hold, lines,
  a wave with a gap, eddies that walk across the floor, a wail. The drowned climb out of two drains.
- **The Leviathan of the Mile** (a worm, 6.4 m). Every forty seconds or so it goes under and comes up beneath one of
  you three times, four, five, and every place but the last is a hole in the floor for a minute and a half (six at
  most), so there's less and less of the Sump to stand on; where it comes up last it sticks, and takes more. It draws
  breath and drags everyone toward a bite round its head (run: the pull is slower than you are, and never across a
  hole). Its spawn come up at under half its life.

#### The Sporehold

Under the Fungal Ring (`src/core/delve-sporehold.js`; its portal on the hill beside the ring, 2861, -4290). The ring on
the hill is the fruit; this is what it fruits from. Rock with violet in it, caps for lamps with their gills alight,
bracket fungus on the walls where a torch would be.

- **The rooms** are a trefoil: the Sinkhole and the Root Stair down to the Ring Below, a great cavern with caps the
  height of a house, and three ways off it, each dressed at its mouth for what's down it. West, wide and lit: the Mould
  Kennels and down to Mouldfang's den, and back to the hub by the den's own run (narrow, dark, with hounds in it).
  East: the Pod Gardens and up to Mother Morel's bower, and back the same way about (sporelings). North, narrow and
  off to one side: the Veil, and the Heart of the Ring, which stays shut until both the others are dead.
- **The packs**: sporelings (kobolds), cap spiders, rooted husks (mannequins: the ones in the hub stand still while
  you look at them, as their kind does; the rest come on), mould hounds (small werewolves).
- **Mouldfang** (a werewolf, 3.3 m). He howls his pack down one of his den's two runs, by name (north or west), and
  puts the bloom on one of you: a circle that rides them five seconds and bursts, and what it leaves spreads. Carried
  into the mouth of that run, the pack comes through it and only two get out; burst anywhere else, four come, and it's
  only more floor gone. Between: a pounce down a line, a rake, a cone bite, a slow ring of spores from his coat.
- **Mother Morel.** Her pods: three at a time (four once she's hurt), ripening seven seconds, on clean floor. One with
  somebody stood on it as it ripens is trodden flat; one left bursts into spores, a cloud that stays, and sporelings.
  The pod nearest you is yours and the party takes the rest, worked out afresh each second. Nothing new is thrown
  while they ripen. Between: rot that spreads, roots in rows, rings, spit, spores that follow.
- **The Heart of the Ring** (5 m) stands where it grew. While any of its rooted husks stand (three of six places
  round the room, then four, then five, then all six) it takes a tenth of every blow; they lash out with threads at whoever's
  cutting them down. With all of them down it's bare for sixteen seconds and takes double. Threads sweep the middle of
  the room throughout, short of the husks' places.

#### The Hollow Playhouse

In the Twisted Grove (`src/core/delve-playhouse.js`; its portal by the stone table, 3087, 4493). A company of players
wintered in the wood and gave one play to whoever came; nobody went home. A castle's shell in plaster and board, not
stone: wooden floors, plum cloth, candles and chandeliers.

- **The rooms**, as a theatre is used: the Foyer (the doors of the House are chained), round by the Cloakroom, up the
  Gallery of Faces (the company on their plinths), into the House (the audience seated in the stalls, prompters in the
  corners by the stage) with the Wardrobe off its cross-aisle one side and the Property Store the other; the Stage,
  across the whole front of the House; and behind, the green room (reached from the wing or through the back of the
  Store), the fly stair, the nursery, and the Dollmaker's attic, a long roof-space. The Leading Man won't come on
  until the Seamstress is dead, nor the Dollmaker until he is (`needs`), so the stage is passed dark first and come
  back to lit.
- **The Seamstress** (2.9 m). Every half minute she goes to the middle of her ring of six dress forms and ties a thread
  to each of two of you: it burns and pulls for seven seconds and then reels you in, unless a dress form stands in
  its line. Between: three flights of needles, stitches across the floor and again between, shears, pins, a hem of
  blades with a gap.
- **The Leading Man** (3.1 m). At three quarters, a half and a quarter of his life the house lights go down (an act
  each): the only light is his own, five and a half metres of it, and he walks his marks on the boards in it for
  twelve seconds while roses come down inside it. Between: a bow, a speech that follows you, an exit down a line,
  and the curtain, whose hem comes down the stage from the back wall and is jumped. Understudies come on from the
  wings.
- **The Dollmaker.** Every half minute her music box slows (a chime under each of you to get out of) and stops: for
  four seconds the whole room is still (she, her dolls, everything on the floor), she takes a third of a blow, and
  whoever takes a step is hurt for it, and again for the next. Under four tenths of her life it sometimes only slows
  and picks up. Between: strings that sweep, tin soldiers in rows, a look, chimes. Dolls out of the cupboards at each
  quarter of her life.

#### The Kingsbarrow

In the great mound of the Barrows (`src/core/delve-kingsbarrow.js`; its portal at the mound's foot, -2910, 3439). A king
older than either letter, shut in with his guard standing, his hounds, his queens and what he rode, and sung awake.
Drystone bleached pale, lintels, stone lamps with a pale flame; no banners.

- **The rooms** are a ring. The dromos comes out on the South Walk at the head of the king's stair, with the seal's
  four singers stood round it. Four walks twelve metres wide go round the vault, a chamber at each corner with that
  corner's pack (the Cup-Bearers' Rest, the Queens' Chamber, the Hound-Grave, the Shield-Hall): the east walk has the
  guard's dead standing in their niches, the west is stacked with bone, so they're told apart coming home. Off the
  far side of the North Walk, past the Crossing, are the two halls that hold the seal: the Warden's and the Ossuary.
  So it's right round to the back of the mound by one walk and home by the other, and down the stair to a vault that
  was seen empty on the way in.
- **The Gravewarden** (4.3 m). His plate turns three fifths of every blow. He lowers his head along a line that
  follows one of you for two and a half seconds and then comes down it: with a standing stone anywhere in the strip
  (six in a ring in his hall) he strikes it, is stunned five seconds, and his plate is cracked a step (four steps to
  none). The stone breaks, and is no use again: six cracks at most. It knits a step every forty seconds he isn't made
  to. Between: a sweep, his shield shoved, a ring to jump,
  bone in rows. The barrow guard come through two doors at half his life.
- **The Ossuary Golem** (4.7 m). It refuses to die twice. It falls apart, and three of its bones (then four) get up in
  the bays at the two ends of its hall, by turns, and walk back to where it fell, fighting nobody; each takes twenty
  seconds over the walk, and each that arrives gives it back an eighth of its life and makes it hit a tenth harder.
  All of them put down, it drags itself up with nothing and takes half as much again. Between: a stamp, splits in the
  floor, turning bars, and a cage of ribs round one of you whose middle is the one safe place, and then isn't.
- **Ossivar, the Barrow Wyrm** (an undead dragon, 6.4 m). Only the tank before its breath. Turn about: the grave, a
  circle on one of you, which lands on every one of you wherever you are, shared by however many stood in it (stand
  together); and the pyre, a fire riding each of you that burns whoever's in it as it goes out (stand apart). At
  fifty-five hundredths of its life it takes to the air for three strafing passes and a dive, tomb drakes come out
  of the walls, and after that the rite is both at once: a fire on one of you, the grave for the rest.

#### Played out, and looked at

`node tools/dungeon/fight.mjs` on all four (`fight.mjs vaults`, or a boss's or a pack's key), a party of lancer, paladin,
archer and rogue a level over the delve's, the player doing what each fight orders of it as the hired party does. One
fight of each unless it says more:

| | Seeing it at once | Half a second late | Standing still |
| --- | --- | --- | --- |
| The Bloat | 84 and 96 s, down to 20% | 103 s, down to 66% | dead in 43 s |
| Mother Sallow | 107 and 121 s, down to 67% | 108 s, down to 82% | dead in 10 s |
| The Leviathan | 114 and 126 s, down to 57% | 122 and 145 s, down to 64% | dead in 38 and 66 s |
| Mouldfang | 91 s, down to 51% | 107 s, down to 39% | dead in 37 s |
| Mother Morel | 91 s, down to 58% | 117 s, down to 54% | dead in 25 s |
| The Heart of the Ring | 101 s, down to 75% | 124 s, down to 44% | dead in 9 s |
| The Seamstress | 84 s, untouched | 78 s, down to 65% | dead in 27 s |
| The Leading Man | 111 s, down to 48% | 108 s, down to 78% | dead in 30 s |
| The Dollmaker | 118 to 144 s (three), down to 62% | 112 to 138 s (three), down to 33% | dead in 20 to 60 s (five of five) |
| The Gravewarden | 87 and 99 s, down to 71% | 87 to 102 s (three), down to 30% | dead in 11 to 36 s (four of four) |
| The Ossuary Golem | 94 to 102 s (three), down to 79%; the rogue fell once | 74 to 101 s (three), down to 61% | dead in 11 to 38 s (four of four) |
| Ossivar | 114 and 116 s, down to 11% | 115 to 124 s (three), down to 41% | dead in 63 to 103 s (four of four) |
| The thirty-one packs | 12 to 44 s, never under 47% | not played | not played |

How it got there: the first numbers had the party killing each in 40 to 115 s (it does about 150 a second to a boss
that stands still at these levels, twice what the Deeps' table assumed), so their lives went up by half to double. Then
a fault of the fights' own: a special asked for on a clock was only asked while the boss stood idle, so the clock only
ran while it stood idle, and Mouldfang bloomed once in 97 seconds. The later twelve's clocks now run whatever the body
is doing and are answered when it's free (`due` in `src/sim/delve-fights.js`; the keep's and the Deeps' are as they
were). With that right, the Leviathan killed a player who dodged everything (its eruptions were eased), and rows of
marks from the Dollmaker and the Gravewarden took a late player from full to nothing in two (those three bite at 1.15
to 1.2 where the rest bite at 1.45: `BITE`). **The whole table was played again after the last change to any fight**, and after main's own changes to the
heroes and the bosses were merged in. Those runs found four of the twelve could by then be stood through (the Dollmaker,
the Gravewarden, the Golem and Ossivar: the healer kept a player who never moved on his feet), which a fight here
mustn't allow, so what each of those does to someone who doesn't move was made to bite: the Gravewarden's charge, his
quake and his bones; the middle of the Golem's cage when it closes; Ossivar's strafing and what falls from the vault;
and the Dollmaker's chime, which now rings twice where you stood, the second stroke the heavy one, so that leaving it
late costs nothing and never leaving it costs both. The numbers above are after that. One fight in it reads close:
Ossivar took a player who did everything at once down to 11% in one of two.
The player in it aims perfectly, never tires, and is
told where to stand; a person isn't. **Nobody has played any of the four by hand.**

Looked at, headless, on a software GPU (`tools/world/views.mjs`, which draws here: it didn't on the machine the first
three were made on): the Tidehall with its rock, the Sump from the sluice's race, the Ring Below, the House looking to
the stage, the Wardrobe, the head of the king's stair, and the vault. The corpse-lights, the violet light and the pale
grave-lamps draw as meant, the two tints take, the plum cloth hangs. Two things were wrong and were put right from the
pictures: the tide rock was a striped disc with a square of floor through it (round now, and cobbled), and the great
caps' whole undersides were white (a lit rim and collar now).

The bosses' marks have been seen drawn since, with `node tools/dungeon/shots.mjs [boss ...]`: it loads the game for
each boss asked for, puts you in its room with nothing able to hurt you (alone, or with a hired party if `PARTY=1`),
and takes three pictures from under the roof, the boss put down to 60% and 30% of its life on the way. Seen so: the
Bloat's bile pools and the ring of his swelling; the Leading Man's light riding him across the stage with a rose
marked outside it; the Gravewarden's line down the hall; the Heart's husks' crosses and circles, a ring of spores going
out and the far portal behind its trunk; Mother Sallow's tide as a bright edge round the dry rock, and her cone; Ossivar
on the vault floor; the Dollmaker's attic; Mother Morel's bower and the Sump mid-fight. Every shape the fights use (circle, ring, line,
cone, cross) draws, bright-edged and readable against all four floors. What the pictures also show: the Leading Man's
"dark" doesn't darken the stage (the lamps are as lit as before; only the words and the ring say so), as with the
keep's braziers. **Not looked at:** the Kennels, the bower, the attic, the Ossuary, or anything on a phone.

**Auto-play** has the four in its ways through (`WAYS`, `KNOWN` in `src/ui/autowarrens.js`), their eight quests in its
plan, and one rule for all twelve bosses: it does what the fight orders (`tactics`). Watched headless with drawing
stubbed and nothing able to hurt it (`tools/autoplay/watch.mjs`, as the head of that file says): at level 12 with a
hired party and Under the Mile in hand it went in at the Vaults' portal, through the Toll, the gallery and the Reeds,
killed the Bloat (going where the fight sent it when he swelled), the Cistern's pack, Mother Sallow (onto the rock for
her tide), the Sluice's pack and the Leviathan, and left by the far portal, in about eight and a half minutes.
The other three the same way, each with its first quest in hand and set down at its portal (the Playhouse's and the
Kingsbarrow's quests put on to the step that wants the dungeon, since they begin with a walk to the Grove and the
Barrows): the Sporehold at level 13 (Mouldfang, Mother Morel, the Heart of the Ring; out by the far portal in under
eleven minutes), the Hollow Playhouse at 15 (the Seamstress, the Leading Man, the Dollmaker, standing still when her
music stopped; ten minutes) and the Kingsbarrow at 18 (the Gravewarden, the Ossuary Golem, Ossivar; a little over ten).
In every one it took the rooms in the order `WAYS` gives, waited for the party at each boss's door and went where the
fights sent it. What these runs don't show is whether it lives: nothing could hurt it. And one thing seen that isn't
the delves': with a party hired and no quest in hand that wants a dungeon it goes down whichever it's fit for, the
Warrens first, however far off (it left the Grove for them, five kilometres, with the Playhouse's portal beside it),
and in that run, coming at the Warrens from the north-east at level 16, it stood five minutes at about (280, -165)
changing its mind between dungeons before the run was stopped.

#### Three passes at the design, with two critics

The four were laid out three times over. After each pass two reviewers, briefed separately and working only from the
plans (`tools/dungeon/chart.mjs`), the layout files and the fights' code, took them apart: one for flow and space
(walks, sightlines, what's skippable, what repeats), one for the encounters (does the room suit the fight, is the rule
fair, what's a copy of something the game already has). What changed because of them:

- **After the first pass.** The Vaults went from a 647 m string of caves to a 407 m coil close round the Sump, with one
  deliberately long gallery and the rest short. The Sporehold went from a mirrored wheel, where one wing was always
  entered by its back door, to a trefoil of loops, lopsided on purpose. The Playhouse got its side cloakroom, a longer
  House so its two seated packs can't be pulled together, and the players' way round through the Store and the green
  room. The Kingsbarrow's stair moved from the far side of the ring to opposite the way in, its vault grew to 48 by
  56 m, its walks to twelve metres, and its packs into corner chambers. Among the fights: Mouldfang was called the
  weakest (Hrymgar's deck again) and was rewritten round aiming the bloom at a run; the Leading Man's light became
  his own, walking with him, so it isn't Sallow's rock again; Ossivar lost wings, tail and stamp (Venomaw's) for the
  grave and the pyre; the Golem's hidden sixteen-second clock became bones that visibly walk back; the Gravewarden's
  charge follows a called target instead of whoever is furthest, and his plate knits. Packs were given their own
  toughness (a pack of dead children was paper beside a pack of drakes at one multiplier).
- **After the second.** The Sporehold's two returns were re-cut so neither boss room is a hairpin, and the way north
  was moved off the entry's line. The Kingsbarrow's two halls went to the back of the mound, off the North Walk: with
  the stair at the south they had made half the ring skippable. The Dollmaker was made to wait for the Leading Man,
  or the stage was a spur. Rules that didn't bind were found by reading the code: the Bloat's fouled rocks came clean
  before he could swell again (thirty seconds against thirty-six); the Leviathan's holes never gathered; its inhale
  pulled nobody who was in its bite and couldn't pull anyone else in; the Dollmaker's stop was four seconds of free
  blows; the grave hurt nobody who simply left it; pods could land in a pool. The stock filler moves the twelve shared
  (a boulder at the farthest was in six of them) were cut down and each given one of its own.
- **After the third**, what was left is in the list below.

**Done since, of what that list had left:**

- **The Sump is seen before the sluice.** The Reed Galleries and the Great Cistern each have a drain cut through to it
  (a tunnel with `drain`, written from the Sump up so its head comes out level with the room's floor), lined as a square
  culvert of coursed stone with a headwall and iron bars at each end (`culvert` and `grate` in
  `src/core/delve-build.js`), and a corpse-light standing in line with its foot. From the bars you look down it to that
  light and the Sump's water. Nothing walks it: `tools/dungeon/check.mjs` fails if the middle of a drain can be reached
  from the way in, and leaves a drain's floor out of its count of slopes too steep to walk. The walk to the Sump is the
  417 m it was. The Wallow's crack is still blind. (The cave's own walls don't close on a floor that steep, which is
  why the culvert is built inside it.)
- **A standing stone breaks, and is seen to.** Scenery could not change once built: everything out in the countries is
  one buffer. Now a piece of it can be a group (`Kit.group(key, on, fn)` in `src/core/sites.js`), which the renderer
  folds away or brings back by writing those corners again (`setScenery` in `src/gfx/renderer.js`); the sim says which
  are the other way from how they were built (`Warrens.flip`, sent with the party's post). The Warden's six stones are
  the first to use it (`wardstone`): each breaks the first time he strikes it, leaving a stump with a slanted stub and
  its pieces lying round, and is no use after, so there are six cracks to be had and no more. A lost fight stands them
  up again; a won one leaves them lying till the barrow has had its rest. What stops a body is unchanged: a broken
  stone's stump is still in the way. The keep's braziers and the Leading Man's lamps could go out the same way and
  don't yet.
- **A quartermaster at each of the four portals** (see "The Free Company"): Sergeant Hobb Marlow, Ensign Wren Aldery,
  Sergeant Maud Halloway and Corporal Edric Fenn, each with a word about the place. Auto-play hires of whichever post
  is nearest. Watched, headless as before: set down by the Vaults' portal at level 12 with gold, no party and Under the
  Mile in hand, it said "To Sergeant Hobb Marlow at The Drowned Vaults, to hire a party", had its four within half a
  minute, went in, and in the six minutes watched was through the Toll, the Reeds (past the first drain) and the Bloat
  and into the Cistern. All four stand on their terraces in pictures (the land round them isn't drawn by this machine's
  renderer, so that's all those show). The keep and the Deeps still have none.
- **A fight in a long room no longer ends because everyone is in its far corner.** Who's still in a boss's fight was
  measured from the room's middle by its short side; the Dollmaker's attic and the Ossuary are twice as long as they
  are wide, and their corners fell outside it. It's by the room's diagonal now (`stepBosses` in `src/sim/dungeon.js`).
  Found by the pictures: a player alone in the attic's corner had the Dollmaker walk off.

### Monsters' attacks: marks on the ground, and what flies

Everything a monster throws or marks on the ground is one system, `sim.perils` (`src/sim/perils.js`), which anything in
the game can call:

```js
sim.perils.mark({ shape: 'cone', x, z, yaw, r: 12, half: 0.6, fuse: 1.2, dmg: 40, elem: ELEM.FIRE });
sim.perils.shot({ x, y, z, yaw, speed: 14, dmg: 12, look: 'blade' });
MOVES.fissure(sim.perils, monster, target, monster.opts.damage);   // a named attack: src/sim/moves.js
```

- **A mark** is a warning drawn on the ground in one of five shapes (`src/core/perils.js`): a circle, a ring with a safe
  middle, a cone, a strip, or crossed strips. It fills from where it starts to its far edge as its fuse runs out, then
  lands on everyone in it. After that it can stay and burn (`dps`: a bite every half second, from the mark itself and with
  no knock, so it holds whoever stands in it; it used to bite from whoever threw it, and every blow puts you back a step,
  so a pool pushed its victim out across its edge in four seconds), turn (`spin`), travel (`vx`, `vz`), spread (`grow`),
  or bite what touches it (`touch`); it can ride a body and point where that points (`ride`), follow someone until part
  of its fuse has run (`follow`), or keep pointing at them (`aim`). One marked `jump` is cleared by a leap.
- **A shot** flies: it hurts the first of you it meets, a raised shield turns it, and it may home, fall, skip off the
  ground, go through, or leave a mark where it ends. `look` is an orb, a rock, a blade, a flask or a lance.
- **Patterns** made of those: `fan`, `nova`, `spiral` and `wall` (shots); `lob`, `rain`, `march`, `rings` and `wave` (marks).
- **Moves** (`MOVES` in `src/sim/moves.js`) are the named attacks made of those, twenty-six of them, each taking the
  monster, its target and how hard: `rockLob`, `fissures`, `stompRings`, `quakeWave`, `boulder`, `knifeFan`, `bladeNova`,
  `bloodLance`, `seekers`, `boltWall`, `spiral`, `firepots`, `fireWheel`, `spitFan`, `venomCone`, `plagueCross`,
  `wailRing`, `boneMarch`, `threads`, `howlWave`, `ram`, `tailWhip` and the rest.
- **Tricks** (`TRICKS`, same file) say which moves each of the eighteen kinds of Tripo monster has and how often. A
  monster plays them only where its lair has `tricks: true`: the Warrens' packs and whelps, and whatever is summoned in
  the Test Dungeon, where every kind can be tried. **Out in the countries they're on only at the far, hard lairs**
  (the champions, the night demons, Velscour's patrols and casters in the Ashen Waste: 17 of the 101): a lair in `LAIRS`
  (`src/core/tripo-monsters.js`) gets them by adding `tricks: true` to its line, and nothing else is needed.
- **Both hurt you and every other Tessariel standing there.** The party steps out of marks wherever it is (`danger` in
  `src/sim/perils.js`, from `companion` in `src/sim/hero.js`); auto-play steps out of marks, across the way of shots,
  and jumps rings, anywhere in the game (`perilStep` in `src/ui/autowarrens.js`), from what the sim posts ten times a
  second.
- **Drawn** as one new shape, `FX.MARK` in `src/gfx/spellfx.js`: a bright edge, the ground inside darkened and lit in the
  element's colour, and a line that runs from its start to its far edge as the fuse runs. A frame's shapes went from 256
  to 384 for it (`MAX_FX` in `src/core/layout.js`); the most a fight here used was 251.

**Facing.** A Tripo monster now turns to whoever its blow is for all through the wind-up (it used to turn for the first
third at a rate that couldn't finish, and swing beside them), won't start a blow until it's roughly square on, and looks
at its mark rather than along its path once it's within a few strides. The undead, the crabs and the field creatures
turn faster into their blows too.

That was the sim's facing, and it was right; the bodies weren't. 47 of the 69 models (every goblin, four of the five kobolds,
the dead children, the possessed, the harpies, the necromancers, the plague and Velscour's knights, two of the mannequins,
the dragonlings, the Bone Knight) hang their skeleton and mesh under a node of their own, `node_0`, a quarter turn about the
up axis, with the skin bound without it. The rig reads only the joints, so the turn was lost and they ran, and swung, side
on to where they were going. `prepareRig` in `src/sim/tripo.js` (`underParents`) now puts whatever stands above a top joint
onto it, at rest and in every clip, as a glTF viewer does; the goatmen, the werewolf, Grubnash's kobold and the rest, which
carry their turn on the hips, are as they were. And a monster turned away from where it's going comes round (at 6 rad/s,
was 3.5) before it gets up to speed, rather than sliding off sideways. `node --test tests/tripo-facing.test.mjs` plays
every model's walk and run with arms through the game's rig and fails if its shoulders aren't square to its yaw.

`node --test tests/perils.test.mjs` checks the shapes, the way out of each, and that every kind of monster's tricks are
moves there are. Known limits: the mark's shader was compiled by Chromium's own compiler for both tiers and its five shapes
drawn to a picture with it, but **the game itself couldn't be drawn on the machine this was made on** (its software GPU
is lost while the game loads, with or without these changes), so the marks, the shots, the tail whip and the flight have
not been seen in the game, by anyone. The sounds are the game's existing ones (a whoosh, a thud, a roar, a spell let
go). The catacombs' dead and the beasts that aren't Tripo monsters have none of this yet beyond the facing.

### Dead bodies fall

Whatever dies goes limp where it stands and falls (`src/sim/ragdoll.js`): no death clip. The joints that matter become points with weight, held at the lengths they had and kept from folding flat; they fall, land on the ground, are eased out of walls and trees, and lie as they landed, thrown a little the way the killing blow came from (`struck`, called wherever a blow lands). The skeleton is read back off the points, so it works for any rig with no table of its bones: knights, the dead, casters, every Tripo monster, the crab, the Gravehart, the Hydra. Fingers and twist bones ride their parents; a two-legged body's knees (found by name) only bend the right way. A body is where it lies (`x`, `z` follow it), so loot, corpse spells and raising find it there; raised, it gets up as before. A fallen body stops costing anything within seven seconds. Not the other Tessariels or you: they keep their own deaths.

`node tools/ragdoll/check.mjs` kills one of every kind in the sim with no page (and `tripo 80` for the whole roster) and fails if a body doesn't go limp, goes through the ground, flies off, comes apart or never rests. `node tools/ragdoll/shots.mjs` photographs eleven of them falling in the game (`bm.cmd(27, knight, weight)` kills one outright, the nearest with -1), and `python tools/ragdoll/sheet.py` puts the pictures on one sheet. Seen so far only in those pictures, on open ground: not in a fight, down a delve, on stairs, or on a phone. The dragon ends up rather folded.

### The Test Dungeon

**Test Dungeon** on the main menu is a place for trying out the monsters. You're stood at the south end of a bright white
hall, tiled, with a darker line in the floor every five metres to judge a distance by, and a big iron door at its north
end. Three people stand behind counters, and E at a counter talks to them:

- **Captain Merrow Vale, the Hall Stores.** Any staff, skull, shield, robe or gem in the game, at any rarity, for nothing:
  pick a rarity, then what you want, and it goes in your pack (at your feet if the pack's full). Under **Yourself**: your
  level, set to anything from 1 to 50; skill points for nothing (5 or 20 more), every spell learned in full with a branch
  of each, or everything unlearned; your life and mana filled; the pack emptied; gold. No V or T shields: those are the
  knights' own.
- **Aldous Fenn, the Free Company.** The quartermaster's own books (src/ui/party.js), and in here nobody's paid. With the
  other Tessariels off in Settings there's nobody on them.
- **Ysolde Marr, the Summoning.** A book of every monster in the game (`src/core/testhall-foes.js`): the risen and their
  masters, the great crabs, the Gravehart, the Bone Hydra, the Abyssal Mouth and Velscour's knights, every Tripo model by
  its group (the Warrens' bosses with them), every slime and every tumbler. What's summoned here plays its kind's
  tricks (see "Monsters' attacks"), so this is where to see them. Choose one, how many (and a size, or colours),
  add it to the summoning, and add more. **Summon** stands them in the arena past the door, and the door rises on them.

Once everything past the door is down (whatever they raised or split into as well), and you're back on this side of it, the
door comes down again and you can summon more. A fall stands you back at the start a moment later, with the arena cleared and
the door down. Nothing in the Test Dungeon is kept: no save is made while you're in it, so **Continue** is still the game you
were playing, and **Main Menu** from the pause screen takes you out.

How many can stand at once is what the world has bodies for (each line of the book says): 12 Tripo monsters in all, the risen
23 (the four kinds of them share their bodies), 40 slimes, 48 tumblers, 3 crabs, and one each of the rest. The one-of-a-kind
beasts are the world's own bodies, brought here with their ground moved under them (the Hydra's pit is the arena), and sent
home after. The Hydra is too big for the door: go in to it.

- `src/core/testhall.js`: where it all is, out past the world's west edge and fifty metres down, the far side of the world
  from the Warrens. Like theirs, its shape is a field the sim walks (`hallRoom`), with the door's way through open or shut,
  and its walls, floors, counters and lights are built from the same numbers (`buildHall`, for `src/core/sites.js`). The
  shaders light it white (`indoorAt` gives it 3).
- `src/sim/testhall.js`: the sim's side: the summoning, the door, what counts as down, a fall. `src/ui/testhall.js`: the
  counters' panels and the line at the top of the screen. `src/core/testhall-foes.js`: the keeper's book.
- `bm.hall('summon', { list: [{ id: 'tripo:kobold_1', n: 3 }] })`, `bm.hall('kill')` and `bm.hallState()` in the console,
  for tests.
- `node tools/testhall/check.mjs` walks the hall (every counter reached, the arena shut off with the door down and reached
  with it up, the doorway wide enough for a dragon) and fails until the book has every monster in the game. **A new
  monster, group, slime or tumbler goes in the book** (`src/core/testhall-foes.js`), and if it's a new family of body, in
  `spawn` in `src/sim/testhall.js`.

Auto-play knows it: in the Test Dungeon it fights whatever's been summoned, going in after it when the door's up, and
otherwise waits in the hall. It never summons, dresses or hires there: that's for whoever's testing.

Known limits: it has been driven through by a script in headless Chromium on a software GPU, on the Low and High tiers
(every counter; a summoning of every kind of body, 19 at once; the door up and down; a fall; auto-play clearing a pack and
coming back through the door; back to the title and a new game), not played by hand, and nobody has heard it. The monsters'
models come in as they're summoned, so the first summoning of a kind waits a moment for them. The Keeper is one more of the
Company's bodies, loaded with the rest whenever the other Tessariels are on.

### Velscour's knights told apart, the possessed knights, and Ser Hale

Models made from models, with no Blender: `tools/monsters/meshkit.py` reads a one-piece skinned glb into arrays, cuts it
(by a plane, a bone's weights, any number per corner), joins pieces, poses it by one of its clips, draws it to a picture
and writes it back over the same skeleton and clips.

- **Nine knights where there were three** (`python tools/monsters/knight_variants.py`, `--look DIR` for pictures). On
  the first knight: `velscour_knight_3` (hornless, the cloak cut to a ragged mantle, blued plate, a little rust, tall)
  and `velscour_knight_4` (long horns, big shoulders, bloodied). On the second: `velscour_knight_5` (hornless but for
  the helm's own spike, a charred black cloak, heavy rust, tall) and `velscour_knight_6` (stub horns, a short oxblood
  mantle, dark plate, small shoulders). On the lancer: `velscour_lancer_2` (the crown cut off for a tail of red
  horsehair, a short cloak, a warm temper) and `velscour_lancer_3` (a taller crown, a black cloak, rust and blood).
  Rust and blood are laid by where on the body a bit of the sheet is, not where on the sheet, so they run across its
  scraps. Three palettes for them besides: `Sable`, `Oxblood`, `Rust` (`palettes.json`).
- **The possessed knights** (`python tools/monsters/possessed_knights.py`): `possessed_knight_1` and `_2` (the two
  swordsmen with the possessed men's heads) and `possessed_knight_3` (the lancer with a possessed woman's). The helm is
  cut off where the head bone takes over, which leaves its bevor and collar as a gorget; the villager's head is cut
  through the neck, sized up an eighth and hung wholly off the knight's head bone; its colour map goes in the empty
  corner of the knight's sheet with the purple of the possession turned red. Blackvigil's bosses are these, drawn
  bigger (`VARIANTS`).
- **Their eyes glow.** A small disc before each eye is marked in the alpha of the model's metal/rough map, and the body
  shader (`ARMOR` in `src/gfx/materials.js`) adds a fixed red wherever that alpha isn't whole, bright enough to bloom.
  Every other body's map has no alpha (all 676 were checked), so it costs them one multiply and lights nothing. The
  red is the shader's, so a palette can't wash it out.
- **Ser Hale Orrowick, Paladin of the Fifth Watch** (`python tools/knights/fifthwatch.py`,
  `assets/game/knights/paladin_fifthwatch.glb`): a lancer's body whole (blue steel and gilt), a paladin's lion pauldrons
  and white cloak moved from that body's bones onto this one's, no helm, and a villager's head (`old_man`) on the head
  bone, the mail coif cut down to a collar. Three sheets on one, a quarter each; the head's quarter of the metal map
  is no metal, or the skin would go black. He's a town knight flagged `hale` (`src/core/knights.js`), on the other
  side of the tower's door from the Bellwright.

A new id is a line in `roster.json` (the scripts write it, copied from the knight it's made on, so every clip and weapon
is his) and nothing else: the Test Dungeon's book reads the roster.

### Swords, gems and the pack

You start with a common staff in hand, a kite shield on the arm, and only the beacon stone in the pack (`startingKit` in `src/items/pack.js`; see "The beacon stone, pack room and unbinding"). `I` (or the pack in a phone's top row) opens it and holds the fight. Click or drag to
move things, right-click or double tap to equip or stow, and click outside the panels to drop. A gem set on a sword goes in an
open socket, for good. Only the Sword slot does anything yet; the others wait for items. The pack stays with you through a new
fight, and only New Game starts it over.

`TEST_KIT` in `src/items/pack.js` is off. Set it true to start with a few rare staffs and skulls, a gem of each kind and some robes
to try out.

There are twelve swords from three Tripo sheets, 8 one-handed and 4 two-handed. Each is one model, used in the hand and on the
ground, where it's drawn at the size the knights carry theirs. A sword rolls a rarity (Common 60%, Uncommon 26%, Rare 10%, Epic 3.4%,
Legendary 0.6%), affixes and sockets. Four sockets only come on a Legendary sword, about one sword in 1,100. Gems come in six kinds and five
grades. The black knight drops a Rare or better sword and shield and a gem, the silver knight an Uncommon or better sword and a Rare or better shield, and a crab a sword (60%)
or a shield or gem (40%). Damage is weighed against a sword of 20, which the swings were balanced on, in `Player.bite`.

To change the rolls, see the tables at the top of `src/items/items.js`, and run `node tools/items/check.mjs` to test them. To add
swords, add the sheet to `tools/swords/sheets.py`, run `separate.py` and `render_icons.py` in Blender and `atlas.py` with Python. `lengthen.py` draws out the one-handers' blades.

Five suits of armour come apart into six pieces each: helm, cuirass, pauldrons, gauntlets, tassets and greaves, in slots of their own. A piece rolls the same five rarities, with its
suit's armour value and affixes, and lies on the ground as a small copy of itself, hovering, slowly turning, and glowing its rarity's colour. Knights and crabs sometimes drop one. Velscour's
side only ever drops the plain Knight's suit: see "The two sides". A chest can hold a piece too: a house's any suit, the priest's and what the dead keep only the Knight's, since those are in Velscour's church. Breakable boxes and pots aren't in the game yet.

### The beacon stone, pack room and unbinding

Every game starts with a **beacon stone** in the top-left cell of the pack. A save made before it existed is given one when
it loads, or as soon as there is a free cell. Press `H`, right-click the stone in the pack, or double tap it on a phone,
and it takes fifteen seconds. Blue light gathers at the feet of you and of everyone alive in your party. It climbs and
closes in until it covers you all at fifteen seconds. Then you are all set down together 5.5 m from Bellmourn's seal, on
the town side, and the light fades off you there. Anyone in your party who had fallen is brought back. A bar under the
middle of the screen counts the seconds down.

You have to stand still for it. Walking more than 0.8 m, jumping, dodging, the staff, a spell or the shield stops it, and
that costs nothing. A blow doesn't stop it unless it knocks you off your spot. While the pack or the pause menu is open,
it waits and carries on afterwards. It won't start in the Test Dungeon, while you lie fallen, or before Lisandra has
brought you down to the town. Used from a delve, it ends the run the way leaving does.

After it is used, the stone is dark for ten minutes of play. Its card in the pack says how long is left. The time is kept
in the pack, so a save keeps it. Nobody will buy the stone and it can't be dropped. The stone is
`src/items/beacon.js`, the channel and its light are `src/ui/beacon.js`, the light's motes are orbit kind 11 in
`src/gfx/post.js`, and the move is sim command 28 (`src/sim/dungeon.js` `home`).

**Pack room.** Wes Harrow the tanner lets your pack out: "Could you let my pack out?" buys one more cell at a time, or
five at once. The cells are added as new rows under the pack's eight rows, filled from the left; cells not bought yet
are drawn hatched. The first cell costs 30 gold, and each one after costs a tenth more than the last, up to 48 more
cells (about 2,650 gold for the last one, 28,800 for all of them; `slotPrice` and `MAX_EXTRA` in `src/items/pack.js`).
What you've bought is kept in the save. Pinnacle points' bag space can add to `pack.extra` the same way.

**Unbinding.** Lisandra will undo everything you've learned: "Could you undo what I've learned?" takes back every point
in the six trees for 5 gold plus 2 per level (25 gold at level 10). The option only shows once you've spent a point. The
spellbook's own Unlearn button still works, anywhere, at its higher price. Pinnacle points, once they're in, add
themselves to `game.respecs` in `src/main.js`, and her unbinding resets them too.

### Gauntlets over the hands

The equipped gauntlets go over both first-person hands, in every swing and cast, from `assets/fp/gauntlets_<suit>.glb`. They're metal, and metal doesn't bend. So `tools/gear/gauntlets.py` cuts a
suit's arm into plates, one to a bone, carries each from its bone's frame on the suit to the same bone's on each rig, sizes it once, and weights it wholly to that one joint. The clips aren't touched, and nothing warps.

- The forearm and the back of the hand are the suit's own model. The upper arm is a second copy of its forearm, since a suit's own is modelled over mail. It comes with the gauntlets.
- Each joint of a finger is a round lame on the suit's steel, with a round cap at the tip. A suit's own finger plates hardly reach the first joint of a rig's long fingers, and come to points. `SUIT_FINGERS = True` puts them back on the first two joints.
- All the arm's skin is drawn dark, as leather, in a depth band just behind the plates, so it shows only in gaps, and on the palm.
- The game's depth is reversed, and `swings.html` and `spells.html` have regular depth, so a viewer can't show a band that's the wrong way round. **Judge gauntlets in the game.** Load `?auto&timer`, then `(await import('/tools/gear/game_sheet.js')).suitSheet('knight')` writes the sheets to `tools/build/shots/`.

To add a suit: its file and its gauntlets' segments in `SUITS` at the top of `gauntlets.py`, and its values in `COOL`, `GAIN`, `METAL` and `RELIEF`. Then `python tools/gear/gauntlets.py` and `python tools/gear/check.py`. `?gauntlet=<suit>` on `swings.html` and `spells.html` previews one.

Known limits: a socketed gem only shows on the icon, not on the 3D sword. The two-handers' handles were drawn out ×1.30 to ×1.43
so both fists fit. The sabre is single-edged, but its swings alternate edges as the other swords' do. Nothing is carried in the off
hand. There's no punch: with empty hands, a click tells you to open the pack.

### The forest, the hill and the hours of the day

The town stands in a clearing in a forest of pines, about 16,000 of them out to 1 km, with six big oaks inside the clearing. `src/core/forest.js` says where each pine stands, the same on every thread, so what's drawn is what you walk into. `src/gfx/pines.js` draws one tree in three meshes: full boughs under about 84 m, big cards to 232 m, three crossed paintings past that. Only the two nearer rings throw shadows. Paint the bough and the far tree with `python tools/village/build_pines.py`, which needs nothing but numpy and Pillow.

**The hunting grounds** (`src/core/hunts.js`). Where the woods' monsters stand, round Bellmourn (the six lairs, the four burial grounds, the casters' posts, the ogre's, the Gravehart's and the Abyssal Mouth's) and at every lair out in the countries, the pines open into a glade, the wood stands about half as thick for some thirty metres round it, and the pines left within about fifty metres have their boughs off below two fifths of their height (`TRIM_BELOW` in `src/gfx/pines.js`: the same mesh, its low boughs folded away on a trimmed tree), so you can see what you're fighting under them. No boulder lies in a glade's middle, and the opened floor has stumps, rough grass and ferns over it, none of it over the knee (`debrisInCell` in `src/core/rocks.js`). Eighteen paths (`HUNT_PATHS`, part of `PATHS`) lead in to the grounds from the south and north-east tracks, the foot of the Long Road and of the Fall, and the sexton's way, and one goes on up the hill to the foot of the Warrens' steps: nothing grows on them, the trail follows them and the map draws them. The two roads up the hill run on steep-sided ridges, so the ways west go up the hollows either side of the Fall. Move a monster's place and move its ground in `HUNT_GROUNDS`; `node --test tests/hunts.test.mjs` checks the lairs and field creatures have theirs, every ground has a path that joins the old ones, and nothing grows on a path.

The land now goes on for 600 m either way (`LAND_EDGE`), and the hill to the west, at (-512, 166) and 146 m up, has two roads from the town, in `ROADS` in `src/core/terrain.js`. Both have a signpost where they leave the town, and a cairn with a fire on it where they end.

- **The Long Road** leaves by the hunter's house: 1,080 m, winding, never over about 9 degrees. On a shield it holds a walking pace or a little better, and you have to bring the speed yourself.
- **The Fall** leaves by the weaver's, with a rag on its post: 525 m, nearly straight, each pitch steeper than the last, up to about 28 degrees, about 19 m/s on a shield at the fastest. A short rise stands at the foot of each pitch. The shield clings on over these rather than leaving the ground, so use Space to hop.

The roads have a 2 m grid of their own in the terrain mesh (`src/core/ground-patches.js`, built by `buildTerrain` in `src/sim/job.worker.js`), and so have the woods round the town out to about 255 m, with a half-metre grid on the hillside round the Warrens' portal (4 m and 1 m on a phone). You walk on the land's own height and the stones lie on it, but the mesh is flat between its corners, and the one great grid's cells are 3 to 12 m across out in the woods: before these patches the drawn ground was as much as 1.5 m off where you stood at the portal on a PC (3.5 m on a phone) and half a metre off in the glades. `node --test tests/ground-mesh.test.mjs` builds the mesh and holds it to within 0.15 m at the portal and 0.25 m in the woods (0.35 and 0.6 on a phone). It costs about 75,000 more triangles of ground on High. Past the woods and out in the countries there were none, and the great grid is laid again only when you're 420 m from its middle, where its cells are ten metres across and more: the drawn ground was 3.6 m off west of the woods on a PC, 6 m north of the town and 9 m on the Sorrowhorn (12 to 20 m on a phone), so people stood in it to the knee and stones hung in the air over the brow of a hill. Now two patches go with you wherever you are (`groundPatches(cell, here)`; `followLand` in `src/gfx/renderer.js`): 160 m round you at the patches' cell and 352 m at twice it, laid again in a pool thread once you're 48 m from their middle (the pines only when the great grid moves), leaving the town, the hill, the church and the portal to the patches that are always there. The great grid stops at their edge (`lap`). The same test holds the ground round you to 0.4 m anywhere (2 m at a crag, a cliff's lip or a barrow's foot, which no grid follows; three times that on a phone). About 100,000 triangles and 2.6 MB on the GPU on High, 25,000 and 0.7 MB on a phone; a patch's heights are now worked out once each, not five times, so laying the land again takes about what it did. And `farMap`, a coarse map of all the land, gives them and the forest floor their colour past the fine map of the village. Grass blades still stop at 128 m from the middle of the map. Nothing that hunts you goes past `NAV_EDGE`, 250 m out.

Measured on the one machine in the table below, at 1024x768: the forest adds about 3 ms of GPU time a frame in the town and 7 ms among the trees. It has not been measured at a higher resolution or on a phone.

A day is 24 minutes (`src/gfx/daylight.js`: an hour is `SECONDS_PER_HOUR`, the colours are the keys at the top). It starts at 15:00, runs only while the world does, and is kept in a save. The sun gets as far as 6 degrees above the horizon and no lower, so shadows stay within the maps; between sun and moon, the light swaps while there's none of it to see. The sky is painted again every 10 s of play (30 s on a phone). The clock in the corner is `src/clock.js`. In the console: `bm.setTime(21)`.

### Gilded critters

VELSCOUR's clickable critters, in 3D: twenty of them crawl, walk and drift about you on open ground wherever you are, never in a town, on a seal or portal dais, in water or on ground steeper than about 40 degrees. There are four kinds:

- **The Gilded Wisp** (45 in a hundred). A faceted crystal shell round a gold heart, with gold rings and beads, and a tail of nine flame beads. The shell is drawn as light (`src/gfx/critterglass.js`): lit at its rim, along its edges and by the sun.
- **The Starmoth** (25). Indigo-to-silver wings with gold eye spots. It crawls with them spread, and flutters up and off a few metres every few seconds.
- **The Golden Scarab** (22). Bronze-to-gold wing cases with gold flecks and a turquoise seam and inlay, on six legs in a tripod gait. It pays gold.
- **The Prismatic Wisp.** A tall rainbow crystal round a pink heart: the rare one. It isn't one of the odds but comes on its own clock: the first 2 to 3⅓ minutes after you're out among them, then 3 to 5 minutes after the last has gone. It turns up ripe, 14 to 24 m ahead of you, with a chord.

All twenty glow, and the ones not ripe wink with the sun every few seconds, so they show across a hillside. Only up to three at a time are **ripe**, as VELSCOUR's few were. A ripe one has a red arrow over it (gold for a Prismatic Wisp), a beacon ring on the ground, rising glitter and its own two lights. Where a pine's boughs or the brow of a hill is in front of the arrow, a ghost of it shows through, so a ripe one can always be found. A new one ripens every 7 to 13 s, 9 to 30 m off, and stays ripe for 14 to 20 s (a Prismatic Wisp for 12 to 15 s). In its last 5 s its ring beats fast and it flashes, and then it gets away: a wisp rises, a moth flies off, a scarab digs in. One that comes in where you can see it comes no nearer than 15 m, and comes down out of the sky or up out of the ground; one left 52 m behind fades.

**Catching one.** Click it, or tap it on a phone, within 16 m of you: in reach, its arrow turns gold-white and beats. That works with the cursor while auto-play plays (or once Tab frees the mouse), and with the crosshair. With the crosshair it must be on the body itself (or within 10 pixels), in plain sight of your eye (ground, trunks and rocks are in the way), and with no foe within 25 m of you or near the crosshair. Otherwise the click is a shot. The crosshair turns to a gold plus when a click would catch, and the free cursor shows a hand. On a phone only a tap catches (the thumb up again inside 300 ms, having moved less than 12 pixels), never a drag to look about or move. A caught one flashes and bursts, its motes fly to the level medal (or the pack, for gold), its worth rises in words, and a bell rings that goes up a step for each ripe catch within 4 s of the last.

**What one is worth** comes from the land it was caught on (`landLevel`), not from you. A kill-scale of 18 + 3 for each land level past the first:

| Kind | Ripe | Land 1 |
|---|---|---|
| Wisp | 0.8 of the scale | about 14 XP |
| Moth | the scale | about 18 XP |
| Prismatic Wisp | 4 times the scale | about 72 XP |
| Scarab | 11 + 1 gold per land level | — |

One not ripe pays 15% of that. After 8 ripe catches in two minutes, they pay half; after 8 not ripe in a minute, those pay nothing.

Auto-play leaves them alone.

The rules and numbers are in `src/core/critters.js` (on the render thread), and the bodies are in `src/core/critter-models.js`. The look is in `src/gfx/critters.js`, the words, motes and grab mark in `src/ui/critterwords.js`, and the bells in `audio.chime`. In the console:
- `bm.critters`: the field.
- `bm.pickCritter(x, y)`: click a point on the screen.

`node --test tests/critters.test.mjs` checks:
- the twenty, their shares and where they may be;
- how near one turns up;
- the ripe three, and the Prismatic Wisp's clock;
- turning, heights and shyness;
- picking and line of sight;
- what each is worth, and the caps;
- the bodies.

Not tested:
- a real phone (only Chrome emulating one, where a tap catches on both halves of the screen and one too far off gives a word);
- the sound, by ear;
- the phone graphics tier.

### The world build-out: what has and hasn't been seen

Blackvigil Keep, the Howling Deeps, the Warrens' dressing, the rebuilt places and the two small towns, the villagers
posted in them, Ser Hale, the possessed knights and the new knight bodies, the seventy-one new lairs and the forty quests
of the land were made on a machine with no GPU and looked at in headless Chromium on a software one (`tools/world/views.mjs`
for pictures: it can stand the player apart from the eye and aim at a monster once its model is in, which takes two or
three minutes there; `tools/autoplay/watch.mjs` for auto-play).

- **Seen in the game:** Ser Hale by the tower's door; the keep's halls and the Deeps' caves; Velscour's knights in several
  of the new bodies fighting in Maldrec's hall with Maldrec bare-headed among them; a villager at her post in Thornwick;
  the Warrens' thrones and hoard; most of the places from the road.
- **Not seen:** a possessed knight's face square on, so the colour of its eyes' glow (it was a pale streak at its first
  strength and was made a deeper red after, unseen; and the keep's sheen on plate was eased after it showed blown out up
  close, unseen since); any of the new lairs; the yard of Frostwatch, the barrows' doors and a few more places; anything
  at all on a real GPU or a phone. The places' geometry is about five times what it was, and what that costs a frame is
  not measured. The white ground in some headless pictures is the far land's map still baking after a teleport, there
  before any of this.
- **Nobody has played any of it by hand.** No new line has a recorded voice.

### Textures without their repeat

The owner (November 2026): "far too many shots where it's just the same textures repeated over and over again on the
ground, houses, castles". Every painting tiles, and the eye finds the tile: the same blotch in a grid across a meadow,
the same stone in the same place up a curtain, the same stain in every bay of a timbered front. What's done about it, in
`src/gfx/materials.js` and the paintings themselves:

- **The ground** (TERRAIN, on a PC): every ground painting is laid by `untile()`, not read once. The land is cut into
  patches along the contours of a slow noise; each patch has its own copy of the painting, slid its own way; where two
  meet, the copy that stands higher there by the painting's own height shows, over an edge a few hundredths wide, so a
  join runs round a stone or a tussock and never cross-fades one painting through the other (that ghosted the flagstones'
  joints and greyed the grass). What blending there is keeps the painting's contrast (mixed about its own mean and scaled
  back up). The second read is paid only along the joins. Setts, flags and planks laid square to their way are slid only
  along it. Cliff faces take their painting from the two sides blended by how much they face each, and only what's steep
  is a face. Over it, the meadows' own lie, some tens of metres a patch: dry stretches gone to straw, lush dark ones, worn
  places where plain grey-brown earth shows, more where the ground tilts. On a phone the one painting each ground reads is
  bent out of line by a slow warp instead (a couple of metres over some tens: no grid, and no more reads of the paintings).
- **The castles and the places** (STATIC). Their masonry and boards read two copies of the tile, slid along their courses
  by a noise laid in the world's own space, meeting in the mortar (as Phobos's already did; now everywhere, the delves
  too). Then, outdoors, weather where weather puts it, never in clouds: each stone or board its own tone on its face, the
  joints left dark; a slow drift of tone so no two stretches of curtain are one stone; damp risen and dirt splashed up the
  foot of a wall, a ragged band to about a metre, greener on what faces north (where the ground under it is known: each
  place's levelled pad, `GROUNDS`; nowhere else); thin rain runs down masonry here and there along it; lichen on wall tops.
  The church's own masonry (`wall_ashlar`, `wall_rough`, `src/gfx/interior.js`) takes the slide and the stone-by-stone tone
  and no weather, since the same stone lines its inside. On a phone, the drift of tone only.
- **Never the houses.** None of it touches a house: not a painted front or its timber, not any roof's painting (-2.25 in the
  layer table, `src/gfx/renderer.js`), nor anything standing in the town (`house` in STATIC). The houses' paintings (the
  fourteen timbered fronts, `door_wall`, and the `stone` and `rubble` of the stone houses) are as they were painted, and the
  land's houses start their fronts, doors and roofs where they always did (`Kit.quad`). The owner, after seeing the
  houses with it on them, weathered bay by bay and then their framing laid again at one scale: back to the originals.
- **The land's walls** (`src/core/sites.js`): a long wall is built of boxes some eight metres long, overlapping. Each began
  its painting its own way, so a curtain read as panels with a seam every eight metres; now u runs on along the wall's
  line by the metre, and round a drum it's a whole number of repeats. The ends between two boxes of one wall aren't built
  (seen edge on, flush with the face, they drew a thin dark line down every join). The coursed stone (`course`) is laid half
  again as big, about 40 cm a course.
- **The paintings** (`python tools/world/unrepeat_tex.py`, reading each from the commit before, so it can be run again):
  the grass's pale netting strands toned down and their relief eased; the castles' masonry (`block`, `course`, `ashlar`,
  `flags`) with its broad light and dark half divided out, so no blotch marks the period of the tile. Same sizes, so
  nothing more is held: no memory measured, none added.

**Looked at:** `tools/world/repeats.mjs <round>` photographs the same fourteen places every round (the square, a lane, a long
timbered house near and far, the roofs from above, the meadow by the church, the hill road, the downs, Blackvigil,
Gatewatch, Greywarden, Frostwatch, the abbey, Khel) in a real Chromium window on a virtual screen with a software GPU,
about four minutes a picture; `BASE=<commit>` serves every changed game file, the textures included, as it was then, for
a place's "before"; `python tools/world/repeats_sheet.py <before> <after>` lays two rounds side by side.

**Three rounds, two critics** (2026-11-20). After each round two reviewers, briefed apart, each with thirty years of
level design and texturing behind them, judged the fourteen places against the original: one for the scene as a whole
(art direction and level design), one for the materials up close. Round 1 (the ground's offset copies, the slide on all
masonry, weathering in world space) broke the repeat but laid grime in clouds with no cause, camouflage on Greywarden,
with a hard cut down every round tower where its projection switched, and a cross-fade that ghosted flagstones; the
owner, seeing it: the timbered fronts looked awful, a soot cloud dragged across a gable's beams. Round 2 put the weather
where weather goes, left the fronts' timber and glass alone, made the ground's joins height-led, and evened the paintings;
both found it much cleaner but turned it down for rain streaks that ran as pinstripes, flat stone at Greywarden, dark lines
at Blackvigil's joins (there in the original: the boxes' ends), an orange stain by the abbey's stairs, the khaki of the
meadow's dry grass, and the downs still one carpet. Round 3 fixed those. **The level designer approved it; the texture
critic did not**, though calling it better than the original nearly everywhere and fit to ship. Left, and said by them:

- Greywarden's curtain still lines its joints up in columns at one stone's width (they'd stagger the courses); a faint tan
  ring by the abbey's stairs; a small streak in the corner of the near ground at Khel; the downs' patches could be
  stronger. What they said of the houses (each bay of a front painted to the same stain, a front's framing at a different
  scale from storey to storey, a few painted posts down over stone) is left as painted: the owner wants the houses as they
  were.
- Seen only in pictures from a software GPU at 1280 by 720. Not looked at on a real GPU or a phone, and not measured for
  frame time: the ground reads two copies only along its joins, and a wall's weather is a few more reads of the small
  noise and the PH2 pack's decals.

### When the GPU is lost

A phone or tablet can take its GPU back from a page: its memory wanted elsewhere, a frame it gave up on, the browser put
away. Safari calls every such loss `destroyed`, the reason a page's own `destroy()` gives, so the game takes any loss as
real (it never destroys its own device). It keeps the game as it was a moment before (the simulation is untouched), says
so on the screen, and reloads; back at the logo, a dialog offers **Continue**, which picks up from there (`device.lost`,
`gpuLostOffer` in `src/main.js`). The tap on it is also what lets the sound back on in Safari. The dialog says what the GPU
was doing as it went: its time a frame on average and at worst lately, and how many frames were waiting. A second loss
within a minute (on the way back in, say) doesn't reload again: it says to reload by hand, the game kept for Continue.

Seen on the owner's iPad (November 2026): the device lost in the road's fight as the necromancers came, with six frames
waiting on the GPU. A phone keeps two in flight, but a frame was let through every second whatever the count, for a
browser that might stop saying when the GPU's done; on a GPU that had stalled that piled frames on it. Now one is let
through only once the GPU's said nothing for five seconds (`lastDone` in `src/gfx/renderer.js`). The render diagnostics
show the GPU's time a frame, at worst lately, and when it last finished one. What stalled it isn't known: the road's
bodies are all built while loading (`BODIES` in `src/sim/undead.js`), so the fight makes nothing new on the GPU.

### When the browser closes the game

A browser can close a page under memory pressure without first giving the game a chance to save. An unfinished
session tells us that the game ended unexpectedly. Only an explicit GPU error or a device log can confirm the cause.

**What it was.** Measured in headless Chromium made to look like a phone (an iPhone's name and screen, so the Mobile tier;
a software GPU, so the sizes are honest and the speeds aren't), every thread's memory read over the debugger and every
texture and buffer the game asks the GPU for counted:

| | Before | After |
| --- | --- | --- |
| Script memory as the load ends, all threads (it varies with when the browser collects its garbage) | 866 MB | 407 to 540 MB |
| The same once garbage is collected | 582 MB | 301 MB |
| The page's process as the load ends | 1,925 MB | 1,360 to 1,530 MB |
| The page's process once garbage is collected | 1,405 MB | 1,057 MB |
| Textures on the GPU, in the town | 306 MB | 232 MB |
| Buffers on the GPU, in the town | 312 MB | 239 MB |

`NODE_PATH=$(npm root -g) node tools/phone_memory.mjs` prints these (`TOP=20` for the GPU's biggest by the code that made
them, `WHO=1` for each thread's heap and typed arrays by the code that allocated them, which is how each of these was
found). Run it after anything that adds to what's loaded.

- **The lands' and the delves' scenery** (`src/core/sites.js`) was built as plain lists of numbers, 1.75 million corners
  of them since the delves' three passes, and kept for good by both threads that built it: 150 MB in the page, which only
  wants them until they're on the GPU, and 150 MB in the simulation, which never draws anything. Now they're built in
  typed arrays (`Grow`), the simulation builds none (`buildSites()`; `buildSites(true)` for the land's corners), and the
  renderer lets its own go once they're uploaded (`dropSiteGeometry`). `node --test tests/sites-lean.test.mjs` holds the
  two builds to the same colliders, floors, fires and spots.
- **The delves a delve at a time.** All seven delves' corners and the Test Dungeon's were in the one vertex buffer with
  the land's: 62 MB on the GPU for good, and drawn into every shadow map, for the one delve you might go down. Now the
  land's are alone in it (16 MB), and the delve the eye is down is built and put up when it goes down (`buildUnder` in
  `src/core/sites.js`, `useUnder` in `src/gfx/renderer.js`: 5 to 12 MB, 60 to 190 ms to build on a PC, so a moment's
  pause in the portal on a phone). The last one's kept while you're up. The stones that break (`Kit.group`) are folded
  in that buffer, and one built after they broke is built with them broken. The same test builds each delve alone and
  all together and holds them to the same corners.
- **The trees over the knights' plates** (`PlateBVH` in `src/sim/world.js`), an object for every node: 30 MB, now 8 in two
  typed arrays (`tests/plate-tree.test.mjs`).
- **Sound that was never let go** (`src/audio.js`). A loop is some 17 MB decoded, there are thirty of them (the woods by
  day and by night, in rain and in storm, the houses, the caves, the sea), and each one ever heard played on in silence
  for good: an hour's walking held 300 MB, which is a game that dies after a while rather than at the start. A bed or a
  spot silent for ten seconds is stopped and its sound dropped; it comes back the moment it's wanted. And of the one-off
  sounds it decodes as they're first heard, a phone keeps 24 MB, the longest unheard going first
  (`tests/audio-kept.test.mjs`).
- **Models' pictures on a phone** (`mapScale`, `texCap` on the Mobile tier in `src/gfx/gpu.js`; `bitmapTexture` in
  `src/gfx/renderer.js`). None is over 256 a side, or 512 for what's seen close (`texCapNear`, since the third pass below;
  some bodies' colours came 4096 across, 1024 after the tier's shrink),
  and a body's normals and its metal and roughness are half its colours' size again. The arms and what's held in them
  keep theirs.
- **A body built once for all who wear it** (`cloneCharacter`). The seven quartermasters each had a body of their own;
  on a phone they wear two between them (`withBrokers` in `src/core/heroes.js`), and any two of the cast in the same body
  share its mesh and pictures.

**What's left**, biggest first: the skinned bodies' buffers (about 130 MB: 100 bytes a corner, every monster of the road
and the woods loaded at the start, where the models themselves would have to be made coarser for a phone), the interiors
(36 MB), the townsfolk (some 40 MB), and the simulation's rigs and walking fields (about 150 MB).

**The note the game leaves** (`src/core/lastrun.js`). Since nothing can catch the kill, the game writes down what it's
doing as it goes: loading, at the title, playing, for how long and where, every eight seconds of play. Leaving the page or
putting it away marks the note; one found unmarked at the next start is a page the browser killed. The title then says so
(when, and where you stood), offers **Continue** from the last autosave, and on a phone loads lighter: no model's picture
over 192 a side (256 for what's seen close), and after another, 160 (192). It never has fewer of the other heroes about: a
party for the Warrens is hired from them (four, with a tank and a healer), so a cast cut down would leave no way into a
dungeon. The level is kept in this browser (`velscour.light`); `?light=0` puts it back, `?light=2` tries the lightest. If it
still happens, what the title says is what to pass on: whether it died loading or playing, after how long, and (since the
third pass below) the last few things that happened just before, a touch, a turn, the screen's size, a field to type in.

**Measured again, honestly (November 2026, the second pass).** The owner said it was still crashing, on phones and on
laptops whose GPU is on the processor. Two things were wrong with the numbers above. The game had grown (Phobos, the
monsters, the townsfolk of the city); and the tool that measured it was holding some 600 MB of its own: Playwright keeps a
copy of every file each thread downloads, which a player's browser never does. `tools/memory/raw.mjs` drives a plain
Chrome over the debugger's socket with nothing else attached (`PHONE=pixel node tools/memory/raw.mjs steps.json`, the
server up; steps `mem`, `threads` with `ATTACH=1`, `dump` for Chrome's own account by allocator, `regions`, `top`, `shot`,
`eval`, `log`). By it, the page's process, and what's asked of the GPU:

| | Before | After |
| --- | --- | --- |
| A phone's settings: most while loading | 1,946 MB | 1,250 to 1,400 MB |
| A phone's settings: settled (and once garbage is collected) | 1,378 MB | about 1,100 MB (870) |
| A phone's settings: threads | 9 | 5 |
| Medium, a laptop's (1920 x 1080): settled | 3,300 MB | 1,740 MB (1,140 collected) |
| Ultra: settled | 3,360 MB | 1,960 MB |
| The longest the page stood still while loading | 4.9 s | 0.4 s, and one of 1.1 to 1.3 s as the game begins (not yet found) |
| Asked of the GPU on a phone's settings | 570 MB | the same |
| Asked of the GPU at Medium, and at Ultra | 1.85 GB, 5.8 GB | the same |

What it was, biggest first:

- **Threads.** Every thread is its own copy of the land's code and data and a heap of its own: 25 MB at rest, up to 95
  after working, and some 100 MB each while the load runs. A phone loaded with four and kept them all, two of them
  planning one knight's duel for good; a 16-thread PC loaded with fifteen. Now a phone loads with two and keeps one, with
  no planners; a PC keeps four planners; and a computer whose GPU shares its memory, or with 8 GB or less, or on a lighter
  setting, loads with three (eight at most anywhere: `threadPlan` and `boot` in `src/main.js`).
- **Whole files held for a skeleton.** The simulation and the townsfolk's thread read every model's file, pictures and
  all, for its bones: a dozen at once in the one, all 153 (185 MB) at once in the other, and each held till the collector
  came round. `dropFile` (`src/core/files.js`) gives a file's bytes back the moment it's been read
  (`ArrayBuffer.transfer(0)`): only once nothing reads it through a view, so what's kept of a file is copied out first.
  The renderer does the same as each model is built, and the arms keep copies of their meshes, not their files.
- **The land built on the page.** `buildSites` was five seconds of the main thread on a PC, and left the page holding
  sixty-six thousand colliders it never asks for. It's built on a thread of its own now and handed over
  (`buildSitesApart`, `src/core/sites.worker.js`), and that thread ended, which gives back all it used at once. Phobos's
  near cells are built the same way, one asked for at a time (`src/gfx/phobos-near.js`): each was a tenth to a fifth of a
  second's stop on a PC. A phone keeps six of them up, not thirty (fewer once its browser has closed the game: see
  "Coming out of a seal by Phobos" below), and its builder's thread is ended when it's had nothing to build for 3 s.
- **A function that keeps what it named.** A function that makes others which live on keeps every variable any of them
  names: the road bed's build list, 6.5 MB, in every thread. Emptied by hand (`src/core/roadbed.js`).
- **What's found at start, found once.** Each seal's flattest ground was searched for as the file was read, 0.75 s in
  every thread before a line of the game ran; it's written down (`SEAL_AT` in `src/core/sites.js`; the test says when the
  land has moved under it).
- **GPU buffers** are written with the queue, a few megabytes at a time, not mapped as they're made (`makeBuffer`).

**What's left, and the next cut.** The GPU's share is untouched, and it's the bigger one everywhere but on a phone: every
picture is held uncompressed, four bytes a pixel. Compressed pictures (KTX2, transcoded to BC on a PC and ASTC or ETC2 on
a phone) would be a quarter to an eighth of it, and are the one change that would move a laptop's whole game under 2 GB.
After that: the skinned bodies' buffers (100 bytes a corner), the interiors (36 MB), and what the simulation's rigs hold.

**Not known:** which of these the owner's phone was dying of, or how much it allows. Nothing here has been run on a phone:
the pictures looked at were the town and three delves in headless Chromium at a phone's settings.

**The third pass: a touch, or a turn (November 2026).** Still white and back to the start, the owner said, after three to
five minutes of the story playing itself, the moment the screen was touched or the phone turned. It's an iPhone, the game
played from its home screen (the owner said so): an app put there never keeps to the sideways the manifest asks for (iOS
doesn't lock a web app's turn), so every accidental turn is a real one, and a white page that loads again is WebKit's way
when it ends one for its memory. (Such an app has no browser bar, and its storage is its own, Safari's apart: the note
below is kept in the app. The site on GitHub Pages has no `files.json`, so the service worker fetches every file fresh:
the app runs what's on `main`.) An iPhone counts against the page more than a PC's browser
does: every texture and buffer the game asks of the GPU, and a picture for every layer the page is drawn in, at three
pixels to the point (one the size of the screen is 11 MB). So this pass measured those as well
(`tools/memory/README.md`: `layers`, `GPUDUMP=1`, `snap`), in plain Chrome made an iPhone, 60 s into the story:

| | Before | After |
| --- | --- | --- |
| The page's process, once garbage is collected | 790 MB | about 700 MB |
| From the title by New Game, 45 s into the story (collected) | 897 MB | 765 to 807 MB |
| Layers, at an iPhone's three pixels to the point | 82 MB | 36 MB |
| Layers a touch adds | 23 MB | none |
| Textures asked of the GPU | 290 MB | 240 MB |
| The simulation's buffers | 166 MB | 125 MB |

- **Pictures over the picture.** Each see-through thing over the game's canvas is a layer of its own, and an iPhone keeps a
  picture of it. Several were the size of the screen and showed nothing:
  - the opening's white flash at nothing;
  - the townsfolk's words and marks, whose boxes were the screen (now a point at its corner, what's in them hung off it);
  - the tail of her speech bubble, drawn from the screen's corner, and over the bubble's own layer, so the compositor gave it
    one as big as the screen (now inside the bubble and the size of the tail: `src/ui/speech.js`; the bubble keeps a small
    layer of its own, so the story's isn't painted again each frame it moves);
  - the loading screen, faded to nothing but still there over everything, with its gradient (now hidden once it's faded);
  - the emergency bar, up out of sight with its grain running forever (now still, and not painted, while it's up).

  And a blur of what's behind (`backdrop-filter`) over a live canvas copies and blurs the screen every frame, and lays
  everything over it in layers of their own. The waking haze in the opening blurs only while it's there (its first
  seconds), and on a touch screen the spell book and the cards are dark glass rather than frosted.
- **Overlays put away while the phone's upright** (`body.upright` in `index.html`, set by `turned` in `src/main.js`). Turned
  the wrong way, a cover asks for it back; what was under it is no longer painted, so a turn doesn't keep a dozen layers at
  the new size under it. The cover's painted picture sits above its words (it was laid over them) and nods the way to turn.
- **A field to type in leaves the picture be** (`resize` in `src/gfx/renderer.js`). An iPhone's keyboard takes half the
  screen's height in landscape, and a height held for 0.3 s was the screen's pictures made again at it, and again when the
  keyboard went. The name the story asks for, where it waits for as long as it takes, was such a field. While a text field
  in sight has the keys, the picture is kept and only the view takes the shorter screen's shape, so nothing's squashed; and
  on Answer the field lets go of them and the page goes back to its top (`src/ui/opening.js`).
- **A hold skips only on the words that say so, on a touch screen** (`src/ui/opening.js`: "Hold here to skip"). Any finger
  held a second anywhere was a skip, and a skip in the story's middle moves you to the road and builds it at once. The
  words are a pill to hold, 44 points at least, and clear of the strip at the screen's foot an iPhone keeps for its home
  swipe (`index.html`, `env(safe-area-inset-bottom)`).
- **Sound in one channel on a phone** (`slim` in `src/audio.js`, the title's too). A place's sounds go through a panner,
  which hears one; the beds lose a width a phone's speakers barely had. The two are summed at 1/√2 each, so a sound
  through the panner is as loud as it was. Half of 75 to 95 MB.
- **Clips at their own rate** (`ArmsRig` in `src/sim/anim.js`). The monsters' clips are keyed at 24 or 30 a second and were
  made again at 60: the same curve in twice the memory. The grid is now the closest two keys' rate, if every key falls on
  it, and 60 a second if not. The witch's keys are at a rate that doesn't go into 60, and a 60 Hz grid cut across them by
  up to ten degrees; now every clip tested is within a twentieth of a degree of its keys. And all a clip's tracks in one
  block, not forty thousand (`tests/arms-rig-rate.test.mjs`).
- **One set of the screen's pictures on a phone** (`resize` in `src/gfx/renderer.js`), and a phone's governor never above
  its tier's pixels (`PHONE_ONLY_STEPS` in `src/gfx/governor.js`): each step up was the screen's pictures made again,
  half as big again, with the last ones kept.
- **Models' pictures on a phone 256 a side** (`texCap`), and 512 for what's seen close (`texCapNear`: Lisandra, your own
  body, her book, the cave's walls and floor). After a crash, 192 (256 close), then 160 (192 close): never sharper.
- **What came just before** (`noteEvent` in `src/core/lastrun.js`). The note the game leaves now keeps its last eight
  happenings on a phone: a touch, a turn, the screen's size, a field to type in, a skip, the picture stepped down. After a
  death the title says the last four, with the seconds between them ("Just before: touched (x3), then 4 s later size
  844x190, then…"), which is what to pass on. Nothing notes the kill itself, so how long after the last it came isn't known.
- **The browser's bar leaves the picture be** (`resize` in `src/gfx/renderer.js`). Sideways, an iPhone shows its bar for a
  tap near the screen's edge: the same width, a few dozen points less height, and every target was made again for it,
  and again when it went. A phone's picture is the same number of pixels whatever the screen's shape, so it's kept, and
  only the view takes the screen's shape (`viewAspect`; the sim's aim too, `VIEW_ASPECT` in `src/input.js`).
- **Every one of the other Tessariels on a phone** (`HERO_SLOTS` in `src/core/heroes.js`). OWNER RULE: "DO NOT REDUCE
  THE NUMBER OF NPC PLAYERS". A phone had eight to a PC's sixteen, and a PC stepped down to the Mobile tier after a crash
  had eight too. Now it's sixteen everywhere, each in a body of their own, and only the player's own setting has fewer
  (the setting now reads "All of them (16)"). Sixteen in eight bodies was tried first and dropped: twins with the same
  weapons side by side read as a fault. The eight more bodies cost about 19 MB of the GPU's memory, measured as an iPhone
  (buffers 288 to 307 MB, textures 240 to 243) (`tests/crash-party.test.mjs`).

Turned upright and back, and touched, in the story: the page's memory, the layers and the GPU's textures and buffers
stayed where they were, and no render target was made again. **Not known, still:** whether the owner's iPhone now holds.
None of this has run on one, and Chrome made to look like one is not WebKit: its layers, its sound and its garbage are its
own. What's left, biggest first: the GPU's buffers (some 290 MB: the bodies of the undead, the land, the townsfolk, the
interiors), the land's map papers (21 MB of canvas), and the threads' heaps.

**A phone's pictures packed (November 2026).** On a phone, the game's pictures now take less than half the memory they
did: in the story, the graphics chip's pictures came to 109 MB where they were 229. Nothing about how it looks was meant to
change: side by side, the packed pictures are hard to tell from the plain ones; grass and leaves are a little softer up
close. **It has not run on a real iPhone yet.** On one, look out for pictures gone black, rainbow-coloured or speckled with
noise: that would be the packing read wrong. To guard against that, the game packs a little test picture of its own
before it loads anything, reads it back, and if this phone doesn't give it back as it was, it packs nothing and plays on
plain pictures, as before (the crash line on the title then says "phone pictures left unpacked"). A home-screen app can't
take an address with `?astc=0` on it, so that check is the way out. A PC's graphics chip can't read packed pictures at
all, so a PC is just as it was.

For the code (`src/gfx/astc.js`; `tools/astc/README.md` has the working). The format is ASTC, 16 bytes for every 4x4
block, a quarter of plain 8-bit colour; every iPhone with WebGPU reads it, and so do most Android phones. The files are
unchanged: each picture is made as before (decoded, shrunk, mips drawn), then a compute pass on the phone's own GPU packs
it and the plain one is let go once the GPU's done with it; a land array is packed a layer at a time.

- **Packed:** the land's and the interiors' colours, the cave's colours, every model's colour, normal and metal-roughness
  picture, the heroes' painted pictures, the worn skins and the crowds' tinted skins. In the story, as an iPhone on
  Chrome's software GPU (the one GPU on a PC that reads ASTC): 568 pictures, 164 MB to 41, and the GPU's textures 229 MB
  to 109; in the village, 242 to 108, and the GPU process 1015 MB to 801.
- **Kept plain:** Lisandra's pictures, as the owner made her (`buildCrabs`' `plain`). The detail maps of the land and the
  cave: their normal, roughness and height are each their own, and one line through a block's four channels kept too
  little of them. A normal or metal-roughness map with anything in its alpha: a shader may read it as a mask (the
  possessed knights' eyes), so the packer looks, and keeps it plain if so. Data the game writes as it goes; render targets.
- **The check** (`check`/`trial` in `src/gfx/astc.js`): a 12x8 picture of six blocks the packing should give back near
  exactly, sRGB and not, with mips down to 1x1, into the second layer of an array, read back through a draw as the game
  reads its pictures. Any error the GPU raises, a shader that won't build, or a read-back that's off turns the packing
  off; tried with the packing broken on purpose, it does. Its error scopes close round its own calls only, so the game's
  errors still reach the game. It reads through a draw, not a compute pass: Chrome's software GPU reads a packed texture
  as all zeros in a compute pass, though it draws it right.
- **How close**, each picture packed and read back by a decoder that isn't the packer's (SwiftShader's), mip by mip
  (`tools/astc/check.html`), in PSNR, where over 40 dB is hard to see and the low 30s only up close: an archer's colour
  41.0 dB at 512, its normals 38.3; a possessed knight's colour 41.2; the townsfolk's colour 37.0; the land's colours at
  a phone's 448x256 37-42 (bark, stone), grass 33.4, leaves 35.0 where they're seen. (Lisandra's, before she was kept
  plain: 40.6.) The village side by side, from one moment with the clock stopped, packed and plain: the timber, plaster,
  stone, road and the oak's leaves the same.
- **Load time:** not measured on a phone. On the software GPU, as an iPhone, the story was up in 13.1 s packed and 16.9 s
  plain, so the packing at least isn't the slow part there. On a phone, it waits for the GPU after each picture, packed or
  not, as the load always did.
- `?astc=0` turns it off; `?astc=1` turns it on for any tier whose GPU reads ASTC. `?soft=1` runs the game on the software
  GPU (slowly), which is how it's seen on a PC.

**Looked at, left:** the interface's layers in play. Four elements the size of the screen (`#hud`, `#touch`, `#spells`
and the auto-play banner) hold the buttons and bars at its corners, and each is a picture of the whole screen in Chrome,
11 MB at an iPhone's 3x. Each cluster given a layer of its own changed nothing: the containers stay screen-sized. Making
them as small as what's in them means laying out the interface again, the Move Buttons positions with it, and how WebKit
makes its layers can't be measured here.

**Twenty-one minutes in: the iPhone's browser keeping a note of every frame (November 2026).**

*For the owner, in short.* The likeliest reason the phone closed the game at 21 minutes is a fault in the iPhone's
browser: it keeps a small note of every frame the game draws and never throws them away, so after twenty minutes or so
they use up the memory the phone allows the game. The game now clears those notes itself every twenty seconds, on an
iPhone or iPad (and Safari on a Mac) only. Nothing on screen should change; a stutter or the picture going soft every
twenty seconds, or black flashes, would mean it's costing something it shouldn't. **It hasn't run on an iPhone yet**:
everything below was measured on a PC acting as one. The home-screen app has no switch to turn it off; it turns itself
off if the phone's graphics ever object to it.

To try it: close the app fully (swipe it away) and open it again, so it loads the new game. In the game's Settings, under
Everything else, set Frame rate readout to On: its second line should say "views made fresh" with a count that goes up
every 20 seconds (if it says "off", take a screenshot). Then play for 30 minutes or more. If it lasts, say so. If it
closes again, take a screenshot of the message the game shows when it opens again, and note how long you'd played,
whether the phone was hot, and the iOS version (Settings > General > About).

And if you can, the phone's own record of a crash: Settings > Privacy & Security > Analytics & Improvements > Analytics
Data, the newest file whose name begins `JetsamEvent`. Tap it, then the share button, and send it. (If the list is
empty, turn on Share iPhone Analytics on the page before it; it only keeps what happens after.) That says which part of
the browser was too big, which settles whether this was the cause. The one from the 21-minute crash may still be there.

*What was found.* With the pictures packed, the owner played 21 minutes before the phone closed the game, where it had
been three to five. The title said what came just before: the picture's size stepping back up, x0.66 to x1, four seconds
a step. That step is real, but small: the picture's targets and the canvas are some 9 MB more at x1 than at x0.66 on a
phone. Standing in the town, nothing the game holds grows: as an iPhone in Chrome, ten minutes in, it asked the GPU for
the same 246 MB of textures and 301 of buffers as at the start. Out questing it does grow, as new places and what's in
them load: over 25 minutes of auto-play, from 245 to 276 MB of textures and 298 to 348 of buffers, some 80 MB, against
the hundreds the bug below adds. Whether that levels off over a longer journey hasn't been looked at yet.

What likely grows is in WebKit, the engine of Safari and of every browser on an iPhone. A bug in its WebGPU
(bugs.webkit.org 329399, reported on iOS 27.2 in October 2026, fixed in WebKit's code on 4 November; in no iOS yet that
we know of) has every texture view keep the number of every command encoder it was used in (as a pass's attachment, or
in a bind group set in a pass) and let none go while the view lives. Its reporter measured 65 MB for 32 views over
70,000 frames, about 30 bytes a number. The game makes its views once, as it loads, and draws with them every frame:
about 277 views an encoder in the town, at 66 encoders a second, some 18,000 numbers a second: 23 million by 21 minutes,
about 650 MB that the game never asked for. That is the likeliest reading, **not proven**: the numbers are kept in
WebKit's GPU process, not the page, and had iOS closed only that, the game would have lost its GPU and said "the
graphics reset", where it said the browser had closed it. iOS may have closed the page with it, or the cause is
elsewhere. The `JetsamEvent` file above would say. The reporter also had runs with no growth at all: it doesn't happen
every time, which may be why one session lasts longer than another. Chrome on a PC or an Android phone has its own engine, no such bug,
and doesn't run what follows; Chrome on an iPhone is WebKit, and does.

*What the game does now* (`src/gfx/freshviews.js`, on WebKit only). Every 20 seconds it makes again the views and bind
groups used since the last round, and hands passes the new ones; the old ones are let go, and WebKit's numbers with them
once the browser tidies them away (the bug's reporter saw the memory come back that way). A view made again is the same texture seen the same way, so nothing looks different. The game itself goes on holding
and using what it made, untouched; bind groups it makes after a round are made with the newest views.

- A round is spread over frames: at most a millisecond's work before each frame's encoder.
- What's under five seconds old, destroyed, or the canvas's own is left alone.
- Nothing made is handed out until the GPU has said it was made without error (no validation, out-of-memory or internal
  error). If it says it is out of memory, the next start loads lighter, as any other time it does; any objection at all
  puts everything back as the game made it, for good, and the crash title then says "views no longer made fresh". So
  does an error in a round's own code, and any GPU error in the three seconds after stand-ins are handed out (one that
  shows only when they're used).
- `?fresh=0` turns it off, `?fresh=1` on anywhere (as with `?light`, a home-screen app can't be given either).
- The Frame rate readout's first line gives the worst frame of the last 20 seconds; its second says how many rounds have
  run, or why it stopped.

Tried as an iPhone in Chrome, with the bug modelled (`tools/memory/init.js` keeps each view's numbers until the view is
collected; `__leak()` counts them):

| | Without | With |
| --- | --- | --- |
| Numbers held after 45 s, in the town (collection forced) | 2.2 million (63 MB at 30 bytes) | 0.6 million (17 MB) |
| After 5 minutes, in the town (collection forced) | 7.1 million (203 MB), rising 19,500 a second | 0.3 to 0.55 million (9 to 16 MB) |
| 25 minutes of auto-play questing, no collection forced | some 27 million (770 MB), at that rate | 0.24 to 0.44 million (7 to 13 MB), no climb: 0.41 million at the end, 75 rounds |
| Encoders a second | 66 | 65 |
| GPU errors | 0 | 0 |

With the PC's processor slowed four times, a round's work came to about 5 ms in all, a millisecond a frame over five
frames (the first round, with everything made since the load, takes longer). The worst frames around the rounds were
23.5 and 8.1 ms, where the game's own worst elsewhere in the same minute were 38 and 275 ms. The story's opening and the
village look as they did, and `node --test tests/freshviews.test.mjs` holds the swapping on a stand-in WebGPU. **Not
tried on an iPhone**: Chrome can't show WebKit's numbers, only the model of them. And the 25-minute run counts on
Chrome's collector letting the old views and bind groups go; on an iPhone it's Safari's, and WebKit's numbers go only when
it collects them. If it does that seldom, a round's worth (some 10 MB) gathers for each 20 seconds between its
collections. That is the main thing left to see on a phone.

The crash title now says the picture's size as its sharpness, and steps the same way, no more than ten seconds apart, as
one: "the picture's sharpness eased back up, 66% to 100% over 12 s" (a turn the other way reads on, "..., then back up,
76% to 100% over 8 s"; a gap of a minute and a half or more is said in minutes). And from the note kept every eight
seconds while the game is seen, it says whether the game kept going after the last thing it noted: "Just before: ..." if
not, else "The last things the game noted: ... It kept going about 3 more minutes after that." So the last thing noted
gives context for the failure. The trail alone cannot identify its cause.

**Looked at, left:** the picture's size climbing back. Each step makes the picture's targets again, at most about 9 MB
more on a phone. The way to make it nothing would be targets made once at the full size and drawn into smaller, which
reaches into every pass; with the views made fresh, the step is small beside what it's spared.

#### What a long quest kept

The 25-minute run above counted the game's own asks of the GPU too, and those grew as it travelled: about 80 MB.
Followed for 40 minutes of auto-play questing, with each thing on the GPU traced to what made it, they grew 190 MB
(textures 255 to 318 MB, buffers 301 to 428), and were still rising at the end. About 100 MB of it was loot:
- Every weapon, shield, staff and piece of gear that ever fell was loaded onto the GPU the first time it lay on the
  ground, and kept there for good. Picking it up, selling it or walking away let none of it go.
- Each was loaded whole: for the ground, and for the hand and the raised arm as well, though most loot is never held.
  The hand's models take about three times the GPU memory of the one on the ground.

The fix is in `src/gfx/renderer.js` (`sword`, `trimSwords`, `armSword`):
- **Let go when no longer asked for.** The game asks for a drop's model every frame while it's in the list of what lies
  on the ground (up to 64, anywhere in the land, not only what's on screen), so walking away still lets nothing go. What
  is picked up, sold, cleared away, or pushed off the 64 by newer loot stops being asked for. One not asked for in 30
  seconds is let go, but for the eight most recently asked for, kept for a quick swap back. What's worn (in either hand,
  the board, the skull), the arms' own models and Lisandra's board are kept; one still loading is left be. What's let go
  is destroyed two seconds later, as a frame already on its way may still draw it.
- **The hand only when it's held.** Loot has only its ground model until a hand wants it. Equip it and its hand is made
  then, from its file again. With the game kept on the device (the first start's question), the file is there. If not,
  the browser's own copy is used if it still has one, however old (GitHub Pages tells the browser to keep a file only
  ten minutes, but the game asks for its copy anyway, with `force-cache`); only with none is it downloaded again. The
  same goes for one let go and made again.
- **A file that failed to load is tried again**, after 5 seconds, then twice as long each time up to 2 minutes. This goes
  for what's worn too: it's the one way something worn is let go, and it's made again at once.
- The file is read, and its three pictures found in it, before any picture is made, and if one picture fails, those
  already made are destroyed, so a bad file leaves nothing behind.

What a player may notice: something let go and then asked for again (equipped, or dropped again) is loaded again, so it
appears a fraction of a second late, as anything seen for the first time does. Equipping is done in the pack, which
pauses the game, and what you put on is made while it's open, so it's there when you close it.

The monsters' weapons (`src/gfx/tripo-slots.js`) were the same. Their models and skins were already let go past 10 and 12
not in use, but the weapons they hold were kept for good, one for each new pair of monster and weapon. Now at most 16
are kept in all (more only while more are in use at once), the longest unused let go first. And a monster that changes
from A to B and back to A quickly no longer puts in the first A when that finishes loading late (its weapon may have
been let go meanwhile): each change is counted, only the latest load is put in, and the others are freed.

| 40 minutes of auto-play questing, emulated iPhone | Before | After |
| --- | --- | --- |
| Growth of the game's own GPU asks | 190 MB (textures +63, buffers +127) | 99 MB (textures +36, buffers +63) |
| Of which loot | about 100 MB, still rising | about 18 MB, level from 20 to 40 minutes: 30 kept, with 49 to 54 lying about |

That is the growth about halved, not stopped. Two auto-play runs don't go the same way, so the monsters' share differs
between them (about 35 MB in the first, 50 in the second); their models, skins and now weapons are each capped. The rest
of the 99 MB is the party's looks (one each, made again when their gear changes), the delve under the player (one at a
time) and the delves' fires (made once): each is bounded, but 40 minutes isn't long enough to show them level off. The
party's own props (`src/gfx/herolook.js`, a hero's weapon in a new colour) are still kept for good: about 2 MB in the 40
minutes.

Auto-play doesn't go the same way twice, and in the second 40-minute run the page process (the browser's own count of
the page, which an iPhone also holds to a limit) ended higher than in the first (1462 MB against 1142). So the same
thing was done by script on both, round after round: 12 weapons never dropped before laid down around the player, 8
seconds, cleared away, one of them equipped, 40 seconds. Memory was read after a forced collection, every 4 rounds, on
an emulated iPhone. From round 9 on the 107 weapons come round again, so on this branch nearly each is one let go and
made again: far more loot let go and made again than a quest asks for. (It drops only weapons: the monsters' weapons,
let go now too, aren't in it.)

| | `main`, 12 rounds | This branch, 12 rounds | This branch, 24 rounds |
| --- | --- | --- | --- |
| Items kept at the end (the arms', shield and staff with them) | 110 | 12 | 12 |
| Growth of the game's GPU asks | +218 MB (textures +111, buffers +107) | +13 MB | +11 MB |
| GPU process, every 4 rounds (MB) | 1599, 1751, 1781 | 1471, 1471, 1476 | 1468, 1474, 1472, 1470, 1470, 1469 |
| Page process, every 4 rounds (MB) | 797, 860, 877 | 762, 770, 849 | 787, 810, 854, 740, 729, 778 |
| GPU errors | 0 | 0 | 0 |

The page process wanders, by as much as 125 MB between readings. In 12 rounds it rose on both, by about the same (80 MB
on `main`, 87 on the branch), the branch's a little lower at each reading, which is within that wander. Over 24 rounds
(288 weapons dropped, most of them let go and made again) it didn't climb: 787 at the fourth round, 778 at the last. So
making things again leaves nothing behind in the page that shows at this scale (a whole file kept each time would be
some 10 MB a round; under half a megabyte a weapon wouldn't show), and the second long run's higher page doesn't look
like the weapons' letting go. What it was, two runs that don't go the same way can't say.

`node --test tests/sword-trim.test.mjs` (7 tests) holds the letting go, the trying again, the hand's waiting, the
monsters' cap and the A-to-B-to-A guard. In the game (an emulated iPhone, with the shield raised to bring the weapon
out, as it's put away outside a fight): the starting staff, a staff never seen before equipped from nothing, and a sword
with the shield up all look as on `main`. Twelve weapons dropped and then cleared away left 13 not asked for (the
riptide staff, equipped earlier, too); 45 seconds on, 5 had been let go and the 8 newest kept; one of them equipped
again was made again; no GPU errors came of any of it. A staff let go and then equipped with the game paused, as the
pack pauses it, was made again and ready within 3 seconds while the old one was still in the hand, and was in the hand
0.6 seconds after the game went on. On a phone the pictures are packed (`src/gfx/astc.js`), so loot
costs less there in textures and the same in buffers. **Not run on an iPhone.**

#### Files kept in the page

Two kinds of model file were kept whole in the page's own memory (which an iPhone counts with the GPU's) after their
mesh and pictures had gone to the GPU:
- **The monsters' files** (`src/gfx/tripo-slots.js`, `model`): a model is kept for the next monster of its kind (at most
  10 in all, more only while more are in use, the longest unused let go first), and it kept its whole file with it, 2.9
  MB on average and up to 8.4. All a model needs of it later is its colour picture, for a skin in a new palette. Now
  that picture, copied out, is all that's kept: 0.46 MB on average.
- **The party's body files** (`src/gfx/herolook.js`, `body`): a party hero's look in gear cut from other bodies is made
  from those bodies' files, and each file was kept for good once used: 2 MB apiece, 44 bodies in all. A file is needed
  only while a look is made from it (its mesh and pictures are copied into the look's own). Now at most 6 are kept in
  all (more only while more are in use at once, as when the whole party is dressed together), the longest unused let go
  first. One let go is fetched again when a look needs it, from the browser's copy (`force-cache`), or from the game's
  own store when it's kept on the device.

And a monster model or skin that failed to load is no longer kept as failed. It was, and every later monster of that
kind (or that kind and palette) stayed invisible until it aged out. The one whose load failed is still unseen until its
place goes to another monster, but the next of its kind loads afresh. A model that fails gives back what it had made.
And every model's shared mesh came with three pose buffers of its own that are never drawn from (each monster gets its
own copies), which nothing let go of, a model let go or failed included: 0.3 MB of the GPU's a model on average, up to
1.8. They're given back as soon as the mesh is made.

How much this saves depends on how long you play and how much changes. In 12 minutes of ordinary auto-play on `main`,
these held 1 monster model (2.7 MB) and no body files at all. They fill as you meet more kinds of monster (new lands,
delves) and as the party changes gear: up to about 114 MB on `main`. So this caps a slow pile-up in long sessions. It
doesn't lower what a short session holds, and nothing here shows it was behind the 21-minute crash.

The worst case, by script, on both, on an emulated iPhone: 12 kinds of monster loaded, then 14 looks made that between
them use all 44 bodies.

| | `main` | This branch |
| --- | --- | --- |
| Hero body files kept | 44, 86.0 MB | 6, 11.9 MB |
| Monster files kept (10 models) | 28.3 MB whole | 3.4 MB of colour pictures |
| Page heap's growth | +112 MB | +15 MB, and −1 MB in a second run |
| Page process, before and after (MB; it wanders by up to 125 MB, above) | 992, 1057 | 999, 926; again 1011, 974 |

Made a second time, all 14 looks came out with the same vertex and index counts (their pictures weren't compared). All
44 bodies were fetched again for it: 6 kept can't hold a run through 44, so each was let go before its turn came round.
Every one came from the browser's copy, none over the network. Three looks made at once, sharing bodies, left nothing
marked in use and 6 kept. Plain and dyed skins of four monsters were made from the kept picture alone, at the same sizes
as on `main`. **Not run on an iPhone.**

What a player may notice: when a party hero's new gear needs a body that was let go, its file is read again, which
takes a little longer than having it in memory. The hero keeps their old look until the new one is ready, as before, so
it's their armour that lands a moment later, never a hero half made. If the phone has thrown that copy away and is
offline, the look can't be made, and the hero stays as they were until they're next dressed, by new gear or a level
(keeping the game on the device, the first start's question, avoids that). Monsters look as before.

Left for later, as it changes what you see: a monster's skin in a palette other than its own (a dyed one) is baked in a
worker (`src/gfx/bake.worker.js`) that doesn't hold it to the phone's cap of 256 across, as the plain skin is held. The
necromancers, the possessed knights and the Velscour knights and lancers, whose pictures are 4096, come out 1024 across
on a phone when dyed, and the dragons (2048) 512. Almost every named delve boss is one of these in a dye of its own (the
Castellan of Blackvigil, the Iron Marshal, Magister Sorvane, Ossivar and others). Capping them at 256 would save roughly
10 to 16 MB on an iPhone, but make the bosses visibly softer: it wants a change of its own, judged by eye on a phone,
perhaps with 512 for every big monster, plain and dyed alike.

#### The big pictures, decoded small

What this changes is how much picture work a phone does, and how its models' pictures look; not how much memory the page
holds at its height, which came out the same, and it is not shown to help the iPhone's crashes. A model's pictures come
inside its file at 2048 or 4096 a side, and a phone shows none of them over 1024: a quarter of the picture, and no more
than 256 or 512 across after that (the phone tier's `texScale`, `texCap` and `texCapNear`, `src/gfx/gpu.js`). To shrink
a picture the game first decoded it whole, 64 MB for a 4096 picture and 16 MB for a 2048, and a load decoded 94 of them.

Now a phone (and any tier that shrinks its pictures, as a laptop's Medium) decodes a copy made at 1024 instead
(`tools/lean_pictures/make.py` writes them to `assets/lean/`: 158 pictures, 37 MB), and shrinks it the rest of the way
in halves, which Chrome filters (a shrink of more than a half in one go it doesn't). What it makes is sized from the
original's sides, not the copy's, so every texture comes out exactly the size it was (`src/gfx/renderer.js`
`decodePicture`, `src/gfx/gpu.js` `decodeScaledBitmap`). A dyed skin's bake worker is handed the copy and the scale that
makes it that size, where one scale on both sides can (`src/gfx/lean-pictures.js` `forScale`). A copy is used only where
what's to be made is no bigger than it: the Medium tier's 2048 from a 4096 picture still comes from the original, and
Ultra and High never look. The copies are found by the original's own bytes (`pictureKey`), not by file name, so a
picture shared by two models has one copy, and a copy whose original has since changed is never used over the new
picture. If a copy can't be fetched or decoded, or decodes smaller than its list says, the original is decoded as
before. A model's copies start coming down as its file is asked for (`src/core/files.js` `fetchAhead`, and the monsters'
own fetch in `src/gfx/tripo-slots.js`), so on a slow line they aren't waited for one model at a time as the models are
built. `?lean=0` turns them off, to set the two side by side (in Safari: the home-screen app can't be given it).

Not Lisandra's (`assets/game/lisandra/`): she is shown as the owner made her, file for file, and no copy is made of any
picture that is also hers. So her four 4096 pictures and two 2048 are still decoded whole in every load, and in a new
game's opening so are her spellbook's three 4096 pictures.

The tool leaves alone, and the game decodes as before, any picture a copy would change: one turned by its EXIF, one with
a see-through pixel or a colour keyed see-through (a resize mixes colour by its alpha, and some maps keep data there), a
CMYK JPEG, a 16-bit PNG or a lossless WebP (none of the game's is, today). Run `python tools/lean_pictures/make.py`
again whenever a model's pictures change. `node --test tests/lean-pictures.test.mjs` fails if a big picture has no copy
and isn't left for a reason, if a copy has no picture, or if any picture of Lisandra's would be found a copy.

On an emulated iPhone (desktop Chrome, this build, `?lean=0` against the copies, three loads each, taken in turn):

| | Before | Now |
| --- | --- | --- |
| Pictures of 2048 or more decoded whole in a load | 94 | 6 (Lisandra's) |
| Pixels decoded in a load | 580 million (2.3 GB) | 234 million (0.9 GB) |
| The browser's time decoding pictures in a load | 6.6 and 9.1 s | 4.4 and 5.0 s |
| Start to playable | 16.4 and 16.9 s (53.8 with the PC busy) | 16.4 to 24.4 s |
| Page process at its height in a load | 1317 to 1521 MB | 1402 to 1484 MB |
| Downloaded in a load | 323 to 326 MB | 344 to 345 MB (91 copies, 20.1 MB; 2 fetched ahead and not used) |
| Decoded pictures alive at once as a new big monster is made (necromancer lord, possessed knight, Velscour knight; each counted as width × height × 4) | 64.3 MB | 4.3 MB |
| One 4096 colour picture made the phone's 256, or 1024 | 188 or 227 ms | 50 or 110 ms (and 3 to 5 for the halves) |
| Building the models, waiting on copies, with 150 ms added to every fetch (summed over the load) | | 16 to 22 s fetched as wanted; 1.4 to 8.3 s fetched ahead (72 of 89 ahead: the first-person arms', the portals', the doors' and one zombie's are fetched another way) |
| Every texture's size | | the same: 8 models' pictures at 3 or 4 phone sizes, and the dyed skins |

(Two of the six loads were caught before they'd finished, so their decode times are left out. The PC wasn't steady
through these; on the first build, before the halves and fetching ahead, three loads each with it idle took 7.2 to 7.7 s
decoding against 3.3 to 3.5, 14.0 to 17.5 s to playable against 13.4 to 16.3, and 1236 to 1258 MB at the height against
1246 to 1299.)

The load comes no sooner: the decoding it saves ran beside other work, and the network was this PC. The page's height in
a load is the same within the runs' spread. In runs on a busy PC with the first build it was some 140 MB higher with the
copies until the page was collected; with a collection forced every second, the same either way (1229 and 1135 MB
against 1157 and 1278), and so 30 s after the load (661 and 604 MB against 644 and 641). That doesn't make it safe on an
iPhone: what's not yet collected still counts against what the phone allows a page, and Safari collects on its own time.

The pictures look better. Chrome's own shrink of a picture by more than a half drops pixels unfiltered, which shows as
grain, as speckle in a normal map's lighting, and as a checkered shimmer on fine patterns such as the silver knight's
mail. From the copy, shrunk properly once (Lanczos) and then in halves, they come out near a proper shrink of the
original (PSNR against a Lanczos made straight from the original, as a phone makes each):

| | Before | Now |
| --- | --- | --- |
| Necromancer lord's colour, 256 | 30.9 dB | 38.8 dB |
| Silver knight's colour, 256 / 1024 (a dyed skin) | 30.3 / 37.7 dB | 38.2 / 46.5 dB |
| A zombie's colour, 256, and its normal map, 128 | 32.9, 33.6 dB | 39.2, 42.4 dB |
| A paladin's metal and roughness, 128 (its copy the weakest of all) | 25.4 dB | 32.0 dB |
| Your wizard's colour, 512 | 30.9 dB | 34.5 dB |

Safari may shrink with a filter of its own, so on an iPhone the old pictures may not have been as grainy, and there the
change would be smaller.

What a player may notice: close up, the models' pictures cleaner (in play, at a phone's size, the two are hard to tell
apart), less work for the phone through a load and as each big monster first turns up, and 20 MB more to download, kept
on the device if the game is (Settings, "Keep Bellmourn on this device"), otherwise fetched again once the browser lets
them go. **Not run on an iPhone**: on one, Safari decodes the pictures, not Chrome.

#### Turned upright, five minutes in

The owner's iPhone again (the home-screen app, with the pictures above): closed five minutes into play, in Bellmourn at
(8, -36), the note's last things a touch, then the phone turned upright. The turn and the new size are one event, noted
at once; the note is kept again every 8 s, and "Just before" means it wasn't kept 10 s after, so the page went at the
turn or within some 16 s of it. In Chrome made an iPhone (956 x 440 at three pixels to the point, the Mobile tier) a turn
costs nothing that can be measured: nothing the page holds grows. On an iPhone it's thought to be the moment the page is
held twice, every layer at the old size and the new while it's laid out again, so that a page near the end of what it's
allowed would go then. That hasn't been seen on an iPhone; the phone's own report of the kill (below) would say. What an iPhone allows a page is reported (Apple's developer forum, from the phones' own reports) as about 2 GB
whatever the phone has, `ActiveHard 2048 MB` (older guidance said 1.5), counting what's asked of the GPU with the page's
own memory: in the town here (in Chrome made an iPhone), the page's process 1.0 GB just collected and up to 1.6 between, and some 560 MB asked of
the GPU.

The game had grown since the twenty-one minutes above (25377a5d), measured the same way in the town: the page's process
120 to 180 MB more, the load's height 156 MB more, what's asked of the GPU the same. Most of it was in the simulation's
thread, a heap snapshot each side (`snap` in `tools/memory/raw.mjs`) said: Phobos's floors and boxes.

- **The floors as numbers** (`packFloors`, `src/core/sites.js`). Every floor's rects were objects, 162 thousand then and
  269 thousand now. They're seven numbers each in one Float64Array (15 MB), read in place by `platformAt` and `indoors`
  (`src/sim/world.js`); `floorRects(p)` makes objects again for the tools and the tests.
- **The land's boxes taken, not copied** (`World`'s constructor). Ninety-seven thousand, kept by `buildSites` and copied
  by every World with its turn added: 18 MB in a snapshot. The first World in a thread now adds the turn to the boxes
  themselves; one made after it in the same thread (the tools, the tests) copies them, with its Phobos doors shut as
  built, so the two open their doors apart.
- **Nothing to draw into while upright** (`Renderer.rest`, from `turned` in `src/main.js`). Upright nothing's drawn, so on
  a phone the screen's targets are let go and the canvas is made a pixel. They go once the GPU's done with what it was
  sent, so not at the very moment of the turn. Turned back, the next frame makes them at the screen's size, as at the
  start; under the title too, which draws its few frames again.
- **The damage numbers and the foes' life bars put away upright** (`index.html`), with the rest of what's over the
  world. Upright the frame stops, so whatever numbers were up stood frozen under the cover.

(And `src/sim/nav.worker.js` had a timer at its top, the east's map let go after three minutes, which kept every test
that reads the file alive for ever: five of them hung the whole suite. It no longer holds Node open.)

In Chrome made an iPhone, in the town with auto-play on, the same steps on `main` and on this (`tools/memory/raw.mjs`).
Just after a collection:

| | `main` | Now |
| --- | --- | --- |
| The simulation's thread | 253 and 254 MB (its heap 113) | 217 to 227 MB (its heap 68 to 70) |
| The page's process, sideways | 1,059 and 1,073 MB | 962 to 1,004 MB |
| The canvas upright | 1276 x 587, kept | 1 x 1 |
| Textures asked of the GPU upright | as sideways | 6 or 7 MB less (the screen's targets) |
| Layers upright, after numbers and bars were up | 40 painted, 44 MB | 7 painted, 42 MB |

And with nothing collected by hand, the page's process at its highest (read every 0.7 s), two runs each, a turn upright
for 10 s and back:

| | `main` | Now |
| --- | --- | --- |
| Loading and the first minute | 1,597 and 1,591 MB | 1,606 and 1,717 MB |
| 30 s sideways, before the turn | 1,417 and 1,362 MB | 1,421 and 1,400 MB |
| The 10 s upright | 1,304 and 1,272 MB | 1,309 and 1,281 MB |
| The 30 s after turning back | 1,302 and 1,277 MB | 1,309 and 1,318 MB |
| 30 to 60 s after | 1,412 and 1,315 MB | 1,308 and 1,432 MB |
| Turned back | | the picture back at once, no GPU errors |

(The 1,717 is one run of two; whether it's more than the runs' spread isn't known, and loading isn't when the game
went.) So what this saves is real once collected, and lost in the swing between collections: in Chrome the page makes some 55 MB
a second of things it throws away, and the simulation's thread some 44 (`sample` in `tools/memory/raw.mjs`), and the
process rises 130 MB in the 20 s after a collection. Some of that may not be made on an iPhone at all: Chrome keeps many
a number as a small object of its own, and makes an array of every `Math.hypot`'s arguments, which Safari's engine
doesn't. How much is made there isn't known. The layers are counted at
their size on screen: a canvas made a pixel still shows as the screen's size there, though what it holds is a pixel.

The World built both ways was asked the same things at 463,650 points, at the floors' rects and round them and over the
whole land (`platformAt` with a height and without, `indoors`, `height`, `heightFor`, `topUnder`, `resolve`, and `resolve`
with every Phobos door open, as auto-play's thread has them): 4,018,300 answers, none different. Two Worlds in one thread
keep their 9,607 doors apart.

**Tried and taken back:** letting go of auto-play's walking thread (`Nav` in `src/ui/autobrain.js`) when the phone's
stood upright, and after 90 s with auto-play off. It's a second whole World, 130 to 160 MB, made the first time auto-play
is on and kept for good. Let go, auto-play read every "not ready yet" as "no way there" while it was made again, and gave
up errands for minutes at a time (in Phobos, "No way there from here."), and each start was the thread at some 250 MB
till it was collected. It's kept, as before. Making it smaller is the land built once and read by both threads, not
built twice: work of its own. And the damage numbers' and the bars' boxes, the size of the screen, were looked at: in a
fight with both up they were no layers of their own, old or new, so they're left as they were.

**Not known:** whether any of this is enough, and it's likely not on its own. At the moment of the turn this lets go of
little, and what it does let go (the screen's targets, the canvas) goes a moment later, when the GPU's done with it.
Nothing here has run on an iPhone. What would say: the phone's own report of the kill, a `JetsamEvent` file (Settings,
Privacy & Security, Analytics & Improvements, Analytics Data), which names which part of the browser went, its footprint,
and its limit. **Looked at, left:** auto-play's walking thread (above); the undead built at the start (62 MB of the GPU's,
every kind, for those that come up from the graves); the skinned bodies' corners (48 and 36 bytes a corner where 24 might
do); the world map's three canvases (21 MB, which the corner map draws from); `#mapRing` a layer the screen's size, and
the life number's 650 x 302; and the delves' floor and distance grids kept in the page (some 20 MB).

**Coming out of a seal by Phobos (December 2026).** An iPhone 17 Pro Max, the game on its home screen: out of a seal by
Phobos, a tap on a gilded critter, the screen white for half a second and the game back at its start. Coming out there, four
things came in at once and none waited on another: the city's cells built from near (fourteen kept), its street crowd and
every one of Castle Velscour's people (all of them 1,600 m short of the wall, together), and the lairs' monsters, every model,
bake and packing at once. And the catch itself woke a pulse through a filter, which wants a picture of its own made there
and then, over HUD pools that each held a layer of the GPU's whether they were showing anything or not. Now:

- **Fewer cells, the builder let go** (`src/gfx/phobos-near.js`). A phone builds at 75 m and lets go at 115, and keeps six
  (`phobosKeep`); a cell let go goes before the next is put up, and as soon as the GPU's done with it, not half a second
  later. The builder's thread, with its copy of the city, is ended once it's had nothing to do for 3 s.
- **The townsfolk by where you are** (`src/gfx/folk.js`). The crowd waits till you're within 350 m of the wall, and only
  the first `folkCrowd` of them (six; the town's thread has the same number about the streets); the castle's people till
  you're at its end of the city. Whoever's waiting waits apart, and the rest load round them. On a phone nothing loads while
  the city's cells are coming, and a body's three pictures are made one after another.
- **Monsters one at a time** (`src/gfx/tripo-slots.js`). On a phone a monster's model, skin and weapons are made before the
  next is begun, and fewer are kept (`tripoModels`, `tripoSkins`, `tripoProps`; the simulation's rigs, `tripoRigs`,
  `src/sim/tripo.js`). The bake's thread is ended after 5 s with nothing to bake.
- **One-off views left alone** (`bypassFresh` in `src/gfx/freshviews.js`). The mip maker's and the packer's views and bind
  groups, a mip's each and used once, are no longer copied and kept track of on WebKit.
- **No layer for what isn't showing** (`src/ui/critterwords.js`, `dmgnums.js`, `foebars.js`, `heroes.js`). A pooled word,
  mote, number or bar that isn't showing is out of the page (`display: none`); on a phone none keeps `will-change`, a hero's
  tag, bubble or mark is taken out once its fade's done, the motes are eight (four a catch) and glow by their gradient alone,
  and the pulse they end in is a swell (`scale`), with no filter and no reflow forced to start it.
- **Lighter again after a crash.** `lighten` in `src/gfx/gpu.js` steps every one of these down at levels 1 and 2. And the
  note's trail says `phobos cells`, `folk phobos`, `folk castle`, `tripo load` and `pick critter` as they happen.
- **Auto-play's walking thread** keeps its heap at what its searches want (it began at a million, 8 MB), lets the east's
  map file go once it's read, and the east's searches use two flat arrays where they made a pair for every push, with a
  phone's map keeping 16,000 of its landings, not 60,000 (the same ways, all forty of a random sample). The thread itself is
  still kept when auto-play's off: see "Tried and taken back", above.

Measured as the README's third pass was (`tools/memory/raw.mjs`, `PHONE=iphone`, headless on the software GPU), standing at
the road before the Drawbridge Gate (9240, 0) after a teleport from the town, three runs each:

| | Before | After |
| --- | --- | --- |
| The page's process 60 s outside Phobos | 1,211 to 1,286 MB | 1,009 to 1,135 MB |
| The same once garbage is collected | 1,157 to 1,224 MB | 1,000 to 1,075 MB |
| Its highest in the minute after the teleport | 1,261 to 1,286 MB | 1,235 to 1,270 MB |
| Its highest as a critter's caught (one run each; in neither did the catch add to it: it's where it started) | 1,251 MB | 1,037 MB |
| Buffers asked of the GPU | 289 to 297 MB | 279 to 283 MB |
| Phobos's cells up, and its builder's thread | 3, kept | 1, ended |
| The townsfolk's bodies loaded in that minute | 4 or 5 | 1 |
| Layers the page is painted in (the town; there) | 46 of 129; 42 of 125 | 18 of 26; 14 of 23 |

The layers weigh the same, about 50 MB at an iPhone's three pixels to the point: four of them are the screen's size and
are most of it. What went are the forty-odd little ones. And at that spot only three cells were near enough to be built
before, so the teleport's own peak moved least; nearer the wall, or inside it, there are more. **Not known:** whether
this is the crash: nothing here has run on an iPhone, and the GPU process's own figures swing 150 MB from run to run of
the same code here, so they aren't in the table. `JetsamEvent` (above) would say.

### iOS memory checks while moving between lairs

The frame rate governor changes sharpness based on timing. The iOS loader separately checks space before starting
optional work. `bm.renderer.gpu.memory.snapshot()` reports estimates in MiB for requested WebGPU buffers and textures,
their peak, retained monster colour images and the current job's reservation. It cannot see Safari's remaining allowance,
other processes, internal driver storage, the simulation heap or all temporary copies.

The initial soft budget is 360 MiB, falling to 328 and 296 at the two lighter settings. This leaves 24 MiB of
the old thresholds available for poses when many characters come into view at once. These are tuning choices.
The loader leaves another 24 MiB free when admitting a distant monster. A close encounter, boss or pursuer has priority
even over budget. One body loads at a time on a phone, with its skin and equipment in sequence. Unused iOS models
and their maps and equipment retire after GPU work completes. The last run records the estimate and any model being
loaded. If WebGPU reports an allocation failure on iOS, the game stops rendering and attempts a save.

Run `node --test tests/phone-memory.test.mjs tests/lastrun.test.mjs`. The route through Sill Gibbets and Redoubt
Gate uses real game files, a fixed roster and stand-ins for browser image and GPU operations. At (9133, 212) all ten
enemies are active, eight have render models and the two farther knights wait. At (9065, 243) all ten have models.
At (8540, 100) the encounter must hold zero graphics resources. This test does not measure the browser process or
reproduce an iOS termination. On a device, repeat the route beyond seven minutes and check the saved estimate,
the render models on approach and whether memory falls after leaving.

### iOS memory on the way into Phobos and back

On iOS the scenery worker hands over its mesh and exits before the town and simulation start building their own
world data. This can take longer to start. During play the renderer allocates private pose buffers for standing
characters when they first need drawing or casting a shadow, then releases them after five seconds out of use.
The party size stays the same. The townsfolk load within 90 m and leave beyond 110 m. A borrowed face can be
cut from its file without uploading the donor's whole body. The last wearer releases the shared mesh.

The city now measures distance to the edge of each 100 m square on iOS. Detail loads within 36 m (32 or 28 m
on lighter settings) and stays another 10 m. At most four squares qualify even at a corner. The more distant
houses keep their existing simplified shapes. City builds and nearby monster loads wait up to two seconds
for each other. Distant prefetches wait for the city. Safari holds at most one outstanding frame even if GPU
completion takes longer than five seconds.
The resolution governor still steps down under GPU load. It waits at least 30 seconds after a slowdown and
needs ten consecutive good samples to move up a step.

Run `node --test tests/ios-streaming.test.mjs tests/phone-memory.test.mjs`. The gate test builds the game's
actual detailed blocks, packs their buffers, opens and closes the doors and goes back to town. With a counting
device, the route gave these requested sizes for the detailed blocks alone, excluding the base landscape.

| Position | Previous blocks | Current blocks | Previous MiB | Current MiB |
| --- | ---: | ---: | ---: | ---: |
| (9457, 35) | 7 | 2 | 42.0 | 13.9 |
| (9500, 50) | 4 | 4 | 31.9 | 31.9 |
| (9600, 0) | 6 | 2 | 61.5 | 18.1 |
| (244, 0) | 0 | 0 | 0 | 0 |

For device verification, play past 14 minutes on an iPhone in Safari. Repeat the route through (9133, 212),
the gate and town, including a turn to portrait and back. Check that doorways, nearby enemies and returning
characters draw correctly. The graphics estimate leaves out WebKit's own memory. An unexpected exit alone
does not identify its cause.

### What has and hasn't been tested

The owner's first session on a phone found the frame rate too low, which led to the phone tier below. **That rework hasn't
been run on a phone yet.** Everything measured here was on one machine: desktop Chrome on Windows, an AMD RDNA 4 GPU, 16 logical
cores. Whether it holds 60 fps on a given phone is unproven until someone reads the Frame rate readout on one.

| Measured there | Result |
| --- | --- |
| GPU time per frame in a fight, Ultra tier | About 3.2 ms at 1280x720, 5 ms at 2560x1440, 8.3 ms at 3840x2160 |
| Six full fights by a scripted player that dodges on the blade flash and waits for the red X | 5 wins, 1 loss, 68 to 109 s each. It has perfect aim and steady reactions, so expect a person to find it harder |
| After a win | Slow motion on the killing blow, the win message, crabs stand down, restart works |
| Static host with no special headers | One reload, then shared memory and threads |
| Message-passing fallback (`?nosab=1`) | Runs, without the planner |
| Touch controls | Synthetic touch events through the real handlers at phone size, including three thumbs at once. No real finger or screen |
| The opening on a phone | An emulated Pixel 7 in headless Chromium, through the real touch handlers: skipped to the name, answered it, and walked out of the cave by thumb to the walk down. The thumbs are put away only while the story holds you still (`storyHolds` in `src/core/opening.js`); before that fix they stayed hidden for the walk out too, and a phone could never leave the cave. No real phone |
| Quality steps | Each one, called by hand during a fight, with no GPU errors. The phone governor has been seen choosing them under real load, on a software GPU |
| Phone tier against the build before it, same scenes at a Pixel 7's screen size | About 3.5x less GPU time on this desktop GPU (1.47 to about 0.4 ms). About 4 to 5.5x less on SwiftShader, a software GPU (3750 to 665 ms in the village, 2880 to 700 ms in a fight with crabs and blood). Neither is a phone: the ratio is the point, not the times, and neither charges for what a phone's tiled GPU pays most for (extra passes, reloading a target), so it says nothing certain about the gain there |
| Bot fights at phone settings since the rework | 12 full fights: 7 wins, 5 losses (the bot won 5 of 6 at PC settings, but these are too few fights to read much into). Cuts, bleeding, win, restart and the touch test all pass, with no GPU errors. One other run, on a slightly earlier version of this work, had its page crash partway and left no crash report. It hasn't happened again, including with the same script, and its cause is unknown |
| Phone governor | `node tools/test_governor.mjs` against simulated phones; and for real on SwiftShader through `tools/phone_bench.mjs real`, where it dropped multisampling under the title, started at the lowest step, and stopped frames queueing up: 6 fps steady, with the simulation holding its 90 Hz, where the old build stalled for seconds |

**Not run by anyone:** a tablet, an integrated GPU, Safari, Firefox. **Never heard:** the audio, as far as anyone has reported.

To check it yourself:

1. Play for ten minutes with the sound on. Does the fight feel fair, and does anything sound wrong?
2. Watch the knights' feet while they circle you, and the fine scratches beside a fresh cut as the knight moves. Only stills
   have been reviewed, so foot sliding and shimmer haven't been judged.
3. On a phone: `python tools/serve.py 8443 --lan --cert cert.pem --key key.pem`. WebGPU needs HTTPS, so use a certificate your
   phone trusts, such as one from mkcert. Turn on Frame rate readout in Settings, then see whether it holds 60 fps for ten
   minutes, and try the thumbs.
4. On a laptop with integrated graphics, press F3 and watch whether the scale and effects step down sensibly.
5. Turn the difficulty if it needs it, with the numbers above.

### How it runs

- **WebGPU only, no engine.** A frame is compute (dual-quaternion skinning, grass, particles), then shadows, a forward HDR
  pass with 4x MSAA, AO and sun shafts at half resolution, full-resolution particles, bloom and a composite. The whole village
  is one vertex buffer and one draw call against a texture array.
- **Threads.** The game asks first, then uses all but one logical core on PC and caps itself on phones. The simulation runs on
  its own thread at 120 Hz (90 on phones) and publishes snapshots through shared memory, so the render thread never waits on
  it. The pool decodes textures and builds the land at load (alongside the models, not after them), then spends a few milliseconds of every 40 playing out the duel,
  and those rollouts weight the knight's tactics (on a phone only two threads, 2 ms of every 80, since heat is what limits it).
  Browsers have no real permission prompt for threads, so that question is the game's own. Without cross-origin isolation it
  falls back to messages between threads.
- **GPU.** It takes the high-performance adapter with all of its limits, and picks a tier from what it finds. Resolution then
  follows GPU timings to hold the display's refresh rate, and effects drop out if 60 fps is out of reach. The render loop never
  queues more than a couple of frames ahead of the GPU, since those would only be input lag. Chrome on Windows currently ignores
  the high-performance hint and says so in the console.
- **Phones** (also the Low setting on a PC). A set number of pixels whatever the screen (about 0.75 million, which the browser
  stretches for nothing), a leaner build of every shader (`if (LEAN)`), and few passes, since a tiled GPU pays for each one: no
  second colour target, particles in the world's own pass, no AO or sun shafts, and the blood map and far shadows drawn only
  when needed. Bodies off screen aren't skinned, and shadows and distant bodies use a coarse mesh. `src/gfx/governor.js` holds
  60 fps by how often frames come round and how long the GPU takes over one, which any browser can tell it. The GPU is timed
  under the title, before anyone's looking, so the first fight starts at a resolution it can hold. A strong phone climbs to as
  much as 1.7 million pixels; a slow one drops multisampling, then grass and bloom, to as few as 0.23 million, which is the
  one step that gives up a good deal of the look: the field goes to a flat lawn.
  A phone also holds less sound: only what a fight and a walk on dirt need is decoded ahead, the rest the first time it's
  asked for (it plays a moment late, that once), and the title's song and bells are let go once the game begins and decoded
  again for the menu. About 70 MB less decoded sound, measured in Chromium as a phone; not measured on one.
  A phone is asked to stay sideways (the manifest, and a lock when the game begins), but an iPhone grants a page neither
  and can still be turned. Upright, the world holds still, nothing is drawn and the picture keeps its sideways shape, so a
  turn makes no render target again; any other change of size is taken once it has held for 0.3 s (`turned` in
  `src/main.js`, `resize` in `src/gfx/renderer.js`). Run as an emulated phone turned twelve times over: no target remade.
- **Far bodies** (PCs). Past the distance where a 4.5 cm cell is under a pixel, a body is drawn with a welded mesh of
  a fifth of the triangles, and the far shadow cascade always uses it. Past 40 m a body's pose is made at most 65 times a
  second, past 90 m 33 (phones too), and it holds its pose between. Swords, shields, doors and stalls are left out of the view and
  of any shadow cascade they can't reach. See "Far bodies" in `docs/RENDERING.md`.
- **Edges and contact** (PCs). A leaf's or a needle's cut-out takes a share of each pixel's samples, so foliage is
  smoothed like any other edge. The ground is dark under whoever stands on it where the sun gives no shadow, and the
  grass bends for the five bodies nearest you. See "The look" in `docs/RENDERING.md`.
- **Plates stay plates.** Each armour segment is bound to one joint, or to one constant mix of two joints across its whole
  surface, and blended as dual quaternions, so it moves rigidly. Shells that span a joint are cut along their weights. Only
  fingers and cloth keep soft weights. Because plates are rigid, the blade tests against a bind-space BVH of each plate, and
  wounds are evaluated in bind space, so they ride the plate exactly.

### Files

| Path | What |
| --- | --- |
| `assets/armor/` | Both knights on the UAL master skeleton with all 85 clips, for any other use |
| `assets/game/` | What the game loads: the knights without clips, the 54 clips it uses as a small binary, items, village, textures, audio |
| `assets/game/knights/` | The town knights, one per armour suit, rigged from their own skin weights |
| `tools/armor/rig_armor.py` | Rigs a segmented Tripo armour on the master skeleton: `python tools/armor/rig_armor.py velscour|silver|knight|t_purple|t_white|t_silver|t_pale SOURCE MASTER OUT_FULL OUT_GAME`. The first two are mapped by hand, the rest from their weights |
| `tools/armor/pack_clips.py` | Packs the clips the game uses: `python tools/armor/pack_clips.py MASTER assets/game "F:/!    BM V2/! LISANDRA/LISANDRA - PRETTY.glb"` adds Lisandra's |
| `tools/armor/lisandra_clips.py` | Which of Lisandra's clips the knights use, and which part of each |
| `tools/armor/retarget_mixamo.py` | Retargets a Mixamo-rigged clip onto the master skeleton, joint by joint, with root travel taken out for the game to carry |
| `tools/armor/measure_blows.py` | Measures where in each attack clip the blow falls, which sets the knight's hit windows |
| `tools/armor/fit_shield.py` | Moves a kite shield's handle to where a knight's fist is |
| `tools/village/build_textures.py` | Turns the paintings into colour and detail arrays, reading timber, plaster, glass and mortar from the paint |
| `tools/village/build_village.py` | Builds the village in Blender, including the colliders and lights in `village.json` |
| `tools/village/build_pines.py` | Paints the pines' bough and far tree, and adds them to the texture manifest |
| `tools/review.js`, `tools/sheet.py` | Stage scenes and screenshots, and run a scripted fight, for reviews |
| `tools/test_governor.mjs` | The phone governor against simulated phones |
| `tools/phone_bench.mjs` | The game at a phone's screen size on a software GPU: frame costs, and the governor under real load |
| `tools/phone_memory.mjs` | How much memory the game holds at a phone's settings, thread by thread and on the GPU, and which code holds it |
| `tools/load_time.mjs` | How long a start takes and where the time goes: two starts, nothing cached and then the cache full |
| `src/core/files.js` | The start's files: fetched through here so the loading screen can name them, and how many are in hand at once |
| `src/sim/` | The simulation thread: knights, AI, crabs, player, collisions |
| `src/gfx/` | The renderer and its shaders |
| `src/title.js`, `src/title.css`, `assets/title/` | The title screen, the menus and settings |
| `src/ui/hud.css`, `src/ui/thumbs.js`, `src/ui/icons.js` | The interface's sheet, where everything sits on a phone, and the drawn icons |
| `src/ui/arrange.js` | Move Buttons: the player's own layout of the interface, kept and put back each time |
| `src/ui/chatlog.js`, `src/ui/speech.js` | The chat log (the heroes' words and Lisandra's), and her speech bubble in the opening |
| `src/ui/skin.js`, `assets/ui/kit/` | Painted pieces of the interface, and what puts them over the drawn ones |
| `tools/ui/`, `art/ui/bellmourn_ui_kit.zip` | The art kit for the interface: its sheets, the builder, the importer, and the kit itself |
| `src/saves.js` | What a save holds, part by part, and where saves are kept |
| `src/sim/skills.js`, `src/sim/treespells.js`, `src/items/skillbook.js`, `src/ui/skilltree.js` | The six skill trees: their rules, the spells they added, what you've learned, and their screen in the spellbook |
| `tools/skills/`, `docs/SKILLS.md` | The trees as a sheet, every spell cast and measured without a page, and how the design was reviewed |
| `src/sim/playerbody.js`, `src/core/third.js`, `src/ui/view.js` | The third-person view: your body's poses, where the camera stands, and the switch |
| `tools/player/` | Makes the player's body from the owner's FBX (`build.mjs`), and shows it (`view.html`) |
| `src/gfx/bodyskin.js`, `tools/player/skins/` | The gear you wear, on that body: mixing the sets in the game; the kit that makes sets, and the importer |
| `src/items/`, `src/ui/inventory.js` | Item rolls and gems, the pack, what's lying on the ground, and the pack's screen |
| `assets/game/items/`, `art/swords/` | The swords, their icons and `swords.json`, and the sheets they came from |
| `tools/swords/` | Separates the sheets into swords (in Blender), and renders their icons |
| `tools/items/check.mjs` | Tests the item rules and rarity odds |
| `tools/gear/` | Tears the suits into pieces and renders their icons (in Blender), and fits gauntlets over the first-person arms |
| `tools/heroes/lutes.py` | Cuts the six lutes from the owner's sheet, finds which way each soundboard faces, thins them and gives each its own colour map |
| `tools/heroes/moves.mjs`, `tools/heroes/sheet.py` | Plays every move of the other Tessariels in the real game on a headless browser and saves the frames; lays them side by side for looking at |
| `tests/hero-skills.test.mjs`, `tests/hero-stage.mjs` | Every move of every class played with no page, on the real bodies and clips |
| `assets/fp/gauntlets_*.glb` | A suit's gauntlets and upper arms, fitted to every first-person rig |

## First-person arms with a sword and shield

`assets/fp/arms_1h.glb` (2.8 MB) is one self-contained model: bare arms on their own skeleton, Bellmourn's Arming Sword in
the right fist and its Iron-Bound Roundshield on the left, and the one-handed moves as nineteen clips, cut as first-person Skyrim plays them.

To watch the first-person arms, run `swings-player.bat`. That opens `swings.html` on
`http://localhost:8401/swings.html`, which is Bellmourn's move-picker scene: the training dummy, the X in the middle of
the screen, and a spark where a blow lands. The view shows the path of the blade's tip. Pick the model under **Hands**.

| Clip | What it is | Tip through the X at |
| --- | --- | --- |
| `blade_sky1` | Across from the right | 0.333 s of 0.87 s |
| `blade_sky2` | Back across from the left | 0.333 s of 0.87 s |
| `blade_sky3` | Rising, from the lower right | 0.333 s of 0.87 s |
| `blade_sky4` | Down from the upper left | 0.333 s of 0.87 s |
| `blade_sky5` | The overhead finisher, with the longest draw | 0.483 s of 1.15 s |
| `blade_d1`, `blade_d2` | Slashes from the upper right and upper left | 0.400 s of 1.00 s |
| `blade_over` | Overhead cut, straight down | 0.400 s of 1.00 s |
| `blade_rise1`, `blade_rise2` | Rising cuts from the lower right and lower left | 0.400 s of 1.00 s |
| `blade_flat1`, `blade_flat2` | Flat cuts, right to left and left to right | 0.400 s of 1.00 s |
| `blade_stab` | Thrust from the low right | 0.317 s of 0.72 s |
| `blade_stab_block` | Thrust past the rim, the raised shield swinging aside for it | 0.317 s of 0.75 s |
| `shield_up`, `shield_hold`, `shield_bash`, `shield_down` | Raising the shield, holding it (a loop), a bash from the block and back, lowering it. Cut from first-person Skyrim (YouTube `_ZMx-ejIIBc`, 1.9-2.8 s and 7.4-8.5 s). The wrist is locked straight: the fist is on the grip, the board rests on the top of the hand and along the forearm (`shield` in `rig.py`), and the shield is aimed only by the elbow and the forearm's roll, about 100 degrees in the block (`straight_arm`, `shield_roll`, `ELBOW_UP`). The game doesn't play these yet: the player has no block control, so they only show in the viewer. | |
| `guard_walk` | The carry on the move, sword and shield swaying in step (a 0.92 s loop) | |
| `guard_idle` | The carry standing still: the same loop, 40% as big | |

In the game, left click runs the five `sky` swings in turn. In the air it's `blade_sky5`, stepping back `blade_rise1`, sprinting `blade_stab`, and
right click alternates the flat cuts. `blade_d1`, `blade_d2`, `blade_over` and `blade_rise2` are in the file but the game doesn't use them.

The shield steps aside inside each blow, out and down with its face turned out, and comes back in the recovery, so
those clips drive both arms. In the viewer, left click cycles the combo (1 is the Skyrim five, 2 to 7 the game's old six), holding the
right button raises the shield, clicking with it up thrusts past the rim, and the **Walking** box plays the carry at walking
speed. The clip times, combos and field of view are in `gltf.scene.userData`, and blows that start from the guard also end
on it, so they chain with no join. Play the carries and `shield_hold` at `0.25 + min(1.3, speed / 6.2)` for a ground speed in
m/s, as the two-hander's.

The skeleton is 54 joints, as the two-hander's below, but `weapon` hangs from `hand_R`, so the sword can't drift in the
fist, and there's a `shield` joint on `hand_L`, with its origin on the grip, +y along it and -z toward the enemy.

### Where the motion comes from

The basis is first-person Skyrim, stepped through frame by frame with no sound: `_ZMx-ejIIBc` and `nr62-GnrrOs` for the vanilla game, `9QnSXSsUlY4`
and `jVG7n8yCInI` for first-person animation mods. The mods were used because vanilla footage of a clean sword swing is scarce, so not all of it is vanilla.
The lines through the crosshair are still Bellmourn's (`tools/templates/mocap1h.py`), and the rules are the two-hander's: the tip goes through the X on a frame,
along its line, the edge leads, every blow starts and ends on one guard. The owner's video of the swings is the check on the elbow.

- **The carry.** The hand's off the bottom of the screen and the top half of the blade stands up at the right. The shield sits low in the lower left corner, its point down.
- **The draw-back.** The fist comes back by the shoulder, 0.04 to 0.18 m ahead of the eye, the elbow folds to 53 to 75 degrees and the sword leaves the screen.
  The old build kept the fist 0.46 to 0.56 m out, so its elbow opened on the wind-up and closed into the hit, which is backwards.
- **The elbow swings it.** It opens through the strike and goes on opening past the hit, to 101 to 165 degrees, till shoulder, arm and blade are one line.
  Skyrim shows the blade for only about a fifth to a third of a second, and these show it about as long: the sword's off the screen for most of a blow.
- **Blade across the view.** A metre of blade with its tip on the X sits asin(`a`) off the view ray, for a fist `a` metres off that ray. So the fist is well out to the side at the hit,
  which puts it off the screen. `blade_d1`'s is 0.80 out, about 53 degrees. Fully square to the crosshair can't be reached by an arm this long.
- **Longer, broader blades.** `tools/swords/lengthen.py` draws the eight one-handers' blades out to 1.00 m from the fist and 1.3 times wider
  toward the point, leaving the guards, grips and pommels alone. It's safe to run again. A one-hander's tip now sits as far from the fist as a greatsword's.
- **Weight at the hit, in the game** (`src/sim/player.js`): hit-stop of 0.07 s (0.10 on a heavy), time at 0.08, then 0.07 s of drag at 0.65 speed. The
  view kicks along the cut as it lands, there at once and gone in 0.26 s (`KICK`), on top of the body's lean through the blow. The drag applies to the two-hander too.
- **Drawn at full size.** The game shrinks its one-handers toward the bottom of the screen. These use the two-hander's view,
  so the X is simply straight ahead.
- **A longer sword arm.** The source's right forearm is much shorter than its left (0.21 m to 0.28 m), so it's drawn out 25%, and its upper arm 60% (0.19 m to 0.30 m).
  Without that the arm can't reach through its cuts.

To adjust the feel, change the tables at the top of `tools/fp_arms/swings1h.py`: `DRAW` (the fist and blade drawn back, the fist at the hit, the tip's run), `TIMES`,
`LEAD_HIT` and `LEAD_END` (how far the forearm follows the hand), `ARM_OUT`, `COCK` (how far the wrist may cock), `FLAT` and `FLAT_PAST` (how far the flat turns to the eye), `FINISH`, `OVERLAP`,
`SHOULDER_ROOM` (how far the torso carries the shoulder), `STAB`, `GUARD`, `BACK`, `WALK` and `SHIELD`. `tools/fp_arms/check.py 1h` holds the rules; every limit is at the top of it.

### The hand repair

As below, but this model's sword was fused only into the right fist. The left hand is a closed empty fist, whose grey,
creased palm was also repainted and smoothed, since it faces you when the shield is up.

### Known limits

- `tools/fp_arms/check.py 1h` exits non-zero. The owner approved these blows by eye on 2026-11-04 with these failures standing: wrists bent back past the 20-degree limit (up to 40 on the `sky` blows, 48 on `blade_flat2`), a forearm and handle up to 45 degrees apart (limit 30), the tip up to 0.06 off its line away from the hit (limit 0.01), and several blows' elbows opening under 50 degrees.
- `blade_sky3`'s forearm and upper arm jump 41 and 32 degrees in a frame at 0.23 s (limit 25), and `blade_flat1`'s 31 and 27 at 0.28 s. The sword's off the screen then.
- With a hand off the screen, `check.py`'s on-screen blade length often has only the hit's frame to measure, so it says little about these blows. Many of its on-screen rules (hand height, fold, steel and forearm showing) no longer apply to a one-hander, since Skyrim's hands leave the screen.
- The shield was only moved to where Skyrim holds it. Nobody has judged the raise and the bash against the footage. Blocking was checked in the sim, not with a real mouse.
- The fingers are fused here too, so the finger bones can tighten or loosen a grip, not open the hand.
- The shield is the game's low-poly model, as is the sword, so they differ in style from the detailed arms up close.
- The sculpt's forearm runs almost along the handle, and the pommel sits just past the wrist, so it's close all the time.
  `blender_check.py` tests every second frame of the skinned mesh and lists any where it shows through.
- The sculpt holds its fist a little off the forearm's axis, and its hand is painted dark, so at some angles the fist reads
  nearly black against the forearm.
- A blow chained straight from the last one blends in over 0.1 s, so the blade's length can change faster across that seam than the clip's own numbers show.

## First-person arms with a two-handed sword

`assets/fp/arms_2h.glb` (2.8 MB) is one self-contained model: muscular bare arms on their own skeleton, Bellmourn's
Greatsword in both fists, and the two-handed swings as twelve clips, cut as first-person Skyrim plays them.

| Clip | What it is | Tip through the X at |
| --- | --- | --- |
| `great_sky1` | Left click, first: across from the right | 0.467 s of 1.07 s |
| `great_sky2` | Left click, second: back across from the left | 0.483 s of 1.08 s |
| `great_sky3` | Left click, third: down from the upper right | 0.467 s of 1.07 s |
| `great_sky4` | Left click, fourth: down from the upper left | 0.483 s of 1.08 s |
| `great_sky5` | Left click, fifth: overhead, straight down the middle | 0.617 s of 1.30 s |
| `great_slam` | In the air: the same blow as `great_sky5` | 0.617 s of 1.30 s |
| `great_chop` | Sprinting: overhead chop | 0.567 s of 1.23 s |
| `great_rise` | Stepping back: rising, from the lower right | 0.467 s of 1.07 s |
| `great_wide_r` | Right click: wide, right to left | 0.483 s of 1.10 s |
| `great_wide_l` | Right click: wide, left to right | 0.483 s of 1.10 s |
| `great_walk` | The carry on the move, a smooth figure of eight (a 0.92 s loop) | |
| `great_idle` | The carry standing still: the same loop, 40% as big | |

These timings are in the model too, in `gltf.scene.userData` (`clips[name]`: `hit`, `wind`, `through`, `duration`),
along with `combo`, the cut lines, and `view` (the view model's field of view).

Every swing starts and ends on the same guard, so any clip can follow any other with no join. Play them at normal
speed: unlike the game's rig, these already have their final timing, so the game's `PACE` slowdown doesn't apply. Play the
two carries at `0.25 + min(1.3, speed / 6.2)` for a ground speed in m/s, as `viewmodel.js` does, which is a quarter speed
when standing and about 0.9 at a walk. Both start on the guard, and they stay in step, so one can fade to the other. Draw
the arms with their own camera over the world, as `viewmodel.js` does: origin at the eye, looking down -z, with the
field of view from `view.fov` (76 degrees vertically). That is wider than the world camera's 64 degrees, and it turns
about the middle of the screen, so the X stays where it is.

### The skeleton

53 joints, each with +y running down its bone:

- `root`
- `upperarm_R`, `forearm_R`, `forearm_twist1_R`, `forearm_twist2_R`, `hand_R`
- `thumb`, `index`, `middle`, `ring` and `pinky`, each with `_01_R`, `_02_R`, `_03_R` and `_end_R`
- the same again for `_L`
- `weapon` and `weapon_tip`: the sword hangs from `weapon`, with its origin on the right fist, +y toward the tip and z
  along the guard. Any of the game's two-handed models fits this frame, though the X rule is measured for a 1.00 m reach
  to the tip, so a sword of a different length needs that length (`TIP`) changed and a rebuild.

### What was kept from Bellmourn, and what changed

The basis is first-person Skyrim, stepped through frame by frame with no sound. It's `peh8gI19q90`, a vanilla playthrough with a two-handed axe, at about 905 to 919 s:

- **The carry.** The weapon stands nearly upright at the right of the screen, about 0.8 of the way across, its top near the top of the view and both hands off the bottom.
- **Across** (907.2 to 907.6 s). The weapon's off the screen on the draw. The hands then come in low from the lower right, in sight, with the shaft lying almost flat across the view and trailing
  out to the right. They lead it across to the lower left and it's off that corner, about 0.25 s on the screen in all. In `great_sky1` the tip's on the X with the fists to the left of it.
- **Overhead** (914.6 to 914.9 s). The hands come over from above, with the forearms in a V, and the weapon drops straight down the middle and off the bottom, about 0.3 s on the screen.
- **Home.** It's off the screen for a long while, then rises from the lower right with its top leaning in.

The footage shows only right-to-left and overhead swings. `great_sky2`, `great_sky4` and `great_wide_l` are those mirrored, and `great_rise` is the same method: Skyrim didn't show them.
`great_sky3` follows a diagonal at 918.0 to 918.5 s, with the forearm large in the view.

Kept from Bellmourn's rules: the tip goes through the X on a frame, every blow starts and ends on one guard, the edge leads, the sword doesn't turn in the right fist, and the fist's speed is one hump, baked at 60 Hz.
The drawn line itself is looser than it was, see the known limits below. The elbow no longer has a fixed way to hang: it carries on from the last frame (`Arm.steady_pole`), since an arm pointing along that way would snap round.

To adjust the feel, change the tables at the top of `tools/fp_arms/swings2h.py`: `DRAW` (the fist's way, the blade drawn back, the tip's run), `LINES`, `TIMES`, and `CARRY` (the guard), `WALK` (the sway), `SHO` and `ZOOM`
in `swings.py`. Then rebuild. In the viewer, the **Walking** box plays the carry at walking speed. The model's near plane is 5 cm, the game's for the arms (`src/gfx/renderer.js`).

### The hand repair

The source model's sword was fused to both fists, and the arms were joined only through it and where one hand touched
the other. `tools/fp_arms/repair.py` takes the sword off, parts the arms, and closes every hole left behind with a
smooth patch. Steel colour left on the skin is painted out, the patches get skin blended from their edges in space the
sword left free in the atlas, and normals are rebuilt across the whole surface.

### Known limits

- `tools/fp_arms/check.py 2h` exits non-zero. Away from the hit the tip comes in onto its line, up to 0.72 off it (limit 0.01); it's on the X on the hit's frame in every blow. Some joints jump past 25 degrees in a frame, up to 76 on the draw of `great_sky4` and about 50 on `great_sky2` and `great_wide_l`, behind the eye where they're never seen. `forearm_L` jumps 42 to 46 degrees at about 0.42 s on `great_sky2` and `great_wide_l`, with the fists at the bottom edge of the view. The fist peaks at up to 9.3 m/s (limit 8), and most blows have two or three peaks of blade speed. The near plane still cuts an arm on 3 frames of `great_sky5`, `great_slam` and `great_chop`, a few pixels at the bottom edge at about 0.33 to 0.36 s.
- The sculpted fingers are fused side by side. The finger bones can tighten or loosen a grip, but a fully open hand comes
  out as a webbed mitten. Open hands would need the fingers separated first.
- Each upper arm is cut off flat at its base, with a dark underside. That comes from the source model. `check.py` fails if
  the middle of that end reaches the screen.
- The wrist is sculpted a fixed distance from the handle, and at the carry it sits just under the frame. So you see the
  fist and the heel of the hand, but not the forearm running to the corner as in Bellmourn.
- The arms are detailed PBR and the Greatsword is the game's low-poly retro model, so they differ in style up close.

## First-person arm with a staff

Four staffs (Greenwood Staff, Crystal Staff, Skullhorn Staff, Gnarled Crook) can be equipped, dropped and picked up. Each fires a spell's bolt from its head on a left click, and it costs that spell's mana: Greenwood fires plague, Crystal frost, Skullhorn firebolt, the Crook lightning.

The arm is right-handed only, cut from the Tripo arms holding a wooden stick, with the stick removed and 28 bones added (`assets/fp/arms_staff.glb`, `hands: 3` in `WEAPONS`). The pack's staff hangs on its `weapon` bone, and `weapon_tip` is the muzzle. The cast follows Bellmourn's `R1S_CAST`: dips, lifts straight up and inward, tips forward 18 degrees as it fires at 0.40 s, and settles by 1.00 s. The hand is off the bottom of the screen at the carry and comes into view on the lift.

To adjust the feel, change `CARRY_FIST`, `CARRY_AXIS`, `GRIP` (how far down the shaft the fist holds), `TIP` and the `CAST` table at the top of `tools/fp_staff/build.py`. To rebuild, run these inside Blender, each with `exec(open(path).read(), dict(__file__=path, __name__="__main__"))`: `tools/staffs/separate.py` (splits `art/staffs/staffs_3_common.glb`), `tools/staffs/atlas.py`, `tools/staffs/render_icons.py`, and `tools/fp_staff/build.py`. The viewer shows it at `swings.html?model=staff`.

Known limits:

- A bolt's damage is its spell's. The damage rolled on a staff doesn't change it yet.
- The hole the stick left in the palm is still there. It faces away from the eye, so the player can't see it.
- The Crook's lightning is very bright close to the eye as it leaves.

## Rebuilding the first-person arms

Needs Python with numpy, scipy and Pillow. Run these from the top of the repo, for the sword and shield:

```bash
python tools/fp_arms/repair.py 1h
```

```bash
python tools/fp_arms/build1h.py
```

For the two-hander:

```bash
python tools/fp_arms/repair.py 2h
```

```bash
python tools/fp_arms/build.py
```

Then check both:

```bash
python tools/fp_arms/check.py
```

`repair.py` is only needed once, or when the repair itself changes. `check.py` reads the finished GLBs, using none of the
solver, and fails if a rule is broken, including a fist over 8 m/s, an arm's cut end on screen, a joint jumping in a frame, the
sculpt's unpainted back filling the view, or on the sword and shield a wrist doing the arm's work.
For a second opinion from Blender's own importer, which on the sword and shield also tests the skinned mesh for the pommel
showing through, with `1h` or `2h` as the last word:

```bash
blender -b --factory-startup --python tools/fp_arms/blender_check.py -- 1h
```

Source art is in `art/fp_arms/`: the Tripo models as delivered, the Greatsword, Arming Sword and Iron-Bound Roundshield
from Bellmourn2, and the two-hander's original swing keys from Bellmourn (kept for reference: the build no longer reads them).

## Spells

Sixty spells in six schools, on hands of their own. **F** or the **middle mouse button** casts; hold it to gather a Firebolt or keep up a held spell. The **number keys** or **Shift** and the **wheel** pick from the bar, **B** opens the spellbook. With a one-handed sword the free hand casts and the sword stays up, otherwise whatever's held goes down for the cast. Spells that want two hands always take both.

The bar has six numbered slots. The spellbook (**B**) is where you learn spells and put them on the bar. With a shield up your right hand does the casting: the sword goes away, the hand comes out and casts, and the sword comes back.

### The six schools

You start with the first spell of each school, on the bar. Bellmourn's twenty are sorted into the schools; the forty in *italics* are new.

| School | From the start | Level 2 | Level 6 | Level 11 | Level 17 |
| --- | --- | --- | --- | --- | --- |
| **Fire** | Firebolt | Fire Beam, *Cinderburst* | Wall of Fire, *Ring of Fire*, *Flame Wyrm* | *Phoenix*, *Cinder Brand* | *Inferno*, Meteor |
| **Ice** | Frost Shards | *Cone of Cold*, *Rime Lance* | Frost Nova, *Ray of Frost*, *Prismatic Shard* | Blizzard, *Shatter*, *Frozen Orb* | *Deadwinter* |
| **Earth** | *Stone Shard* | Bone Lance, *Thorn Volley* | Earthsplitter, *Rolling Boulder*, Plague Flask | *Stoneskin*, *Grasping Vines* | *Earthquake*, *Monolith* |
| **Arcane** | Magic Missiles | Arcane Blast, Blink | Spirit Blades, *Rune of Force*, *Moonblade* | Gravity Well, *Stasis* | *Disintegrate*, *Starfall* |
| **Lightning** | *Spark* | Chain Lightning, *Forked Lightning*, *Storm Seed* | Ball Lightning, *Thunderclap*, *Stormstep* | *Thunderbolt*, *Static Field* | *Thunderstorm* |
| **Utility** | Wisp Light | Mend, *Fleetfoot*, *Turn the Dead* | *Renew*, Life Drain, *Aegis* | *Sanctuary*, *Empower* | *Stillness* |

What each school is for:

- **Fire:** burst and burning. It hits hardest in the moment and leaves the ground and the foe alight.
- **Ice:** control. It slows and freezes, and what's frozen takes half again from every blow; Shatter breaks what's frozen.
- **Earth:** stone, bone, root and rot. It knocks things down, runs them through and holds them, and Stoneskin makes you hard to kill.
- **Arcane:** force, space and time. Missiles that find their own targets, a Blink, a rune that waits, a sphere where time stops.
- **Lightning:** speed and spread. It lands the instant it's cast, leaps from one to the next, and stuns.
- **Utility:** light, mending and the edge. Little of it kills anything; it keeps you standing, moving and stronger.

### Points, ranks and branches

- **Points.** One for every level past the first, and one more at every fifth level: 11 by level 10, 23 by level 20, 59 at the cap of 50. A whole school costs about 60, so nobody takes everything.
- **A spell has five ranks.** The first learns it. Each rank past it is 15% more of what the spell does, plus what's its own: Magic Missiles gathers one more missile and gathers them faster with every rank, and looses two at a time from rank 3 and three from rank 5; Frost Shards throws a fourth and a fifth shard; Chain Lightning leaps further.
- **Every spell has two branches, and you take one or the other.** A branch changes how the spell works or looks: Fire Beam either whitens and climbs on one foe or opens into a fan; Meteor either brings smaller stones down beside it or leaves a molten crater; Magic Missiles either arc on to a second foe or wait in the air and fly all at once. A branch's rank can be no more than its spell's rank less one, so a spell is raised before it's shaped.
- **Each school has a mastery:** five ranks, each 4% more from that school's spells and 3% less mana, once 8 points are in the school.
- **What a spell needs before it can be learned:** your level (the columns above), a spell it grows from (the lines in the book), and points already spent in its school: 3 for the third tier, 6 for the fourth, 10 for the fifth.
- **Scrolls** teach a second or third tier spell's first rank for no point, at the tier's level. That rank doesn't count as a point spent.
- **Unlearning** gives every point back for gold (20 and 12 a level). What a scroll taught stays known.
- **Cooldowns.** Most spells are limited only by mana. The spells that stay on you (Stoneskin, Aegis, Fleetfoot and the rest), the great ones and a few others can't be cast again for some seconds; a spell that lasts counts from when it ends. The slot shows the seconds, and what's on you shows over the bar.

In the book, a tab is a school. Its spells stand left to right by tier with their branches under them. A gold edge marks what a point can go into now. Click a node to read it, with its numbers now and at the next rank; the button, or a double click, spends the point. A spell you know goes on the bar by clicking a slot, dragging it there, or pressing the slot's key over it. The bar has twelve: 1 to 9 take any spell, and the last three, on 0, - and +, take the Utility school's alone (Wisp Light, Mend, Fleetfoot, Turn the Dead, Renew, Life Drain, Aegis, Sanctuary, Empower, Stillness; `UTILITY` in `src/sim/skills.js`). A spell learned goes into the first empty slot it may: a Utility spell into 0, - or + first. A bar saved with six slots loads into 1 to 6.

### How spells meet each other

- **One rule for every freeze and stun** (`holdFor` in `src/sim/casting.js`), so a fight can be slowed and not held still. A passing stop (a shard, a hailstone, most stuns) doesn't land on something already held for longer, and within three seconds of the last one only what it has over that one's length lands. A real hold (Frost Nova, Deadwinter, a Ray of Frost held on, Grasping Vines, Thunderclap, Stasis, a Binding Rune) is 35% as long within six seconds of the last hold's end. Either is 40% as long on anything with 400 life or more.
- **Between schools:** what's frozen takes half again from everything; what's rotting burns twice as fast; what a Spark has left charged takes a tenth more from every spell; lightning that strikes the bearer of a Storm Seed leaps on to everyone near it.
- **Reactions** (`reactionOf` and `Casting.react` in `src/sim/casting.js`), each body at most once in 1.5 s, and nothing a reaction does sets off another: **Thermal Shock**, fire on the frozen or chilled, a third again, the cold gone in steam and the struck reeling 0.35 s (without the reel, the first staff's chill thawed by every Firebolt left that rotation worse off than with no reactions at all); **Superconduct**, lightning through the cold or the rot, a quarter again, arcing on for 40% to the two nearest within six paces, and the struck held 0.35 s; **Detonate**, fire in the rot, what was left of the rot goes up at once in a 3.2 m blast (eight a point of it). The hit says which (`EV.SPELL_HIT`'s last float), for its number and its sound.
- **What turns harm from you** (Stoneskin, Rime Guard, a Sanctuary's Refuge) multiplies together and never turns more than three quarters; an Aegis then takes what's left until it breaks.
- **Empower** strengthens your next three spells, not everything for a time, and a held spell spends one of them every second and a half.
- **A staff's own shot** is still the left click. Several new spells are grander kin of a staff's shot (Phoenix, Flame Wyrm, Cinderburst, Rime Lance, Prismatic Shard, Stasis, Starfall, Moonblade, Thorn Volley, Rolling Boulder); a staff's is worth about half as much, and never gains ranks or branches. Grasping Vines and Storm Seed work differently from the staffs' (the spell's vines hold, the staff's drag; the spell's seed conducts, the staff's lashes).

### Files and checks

`src/sim/spells.js` is the table of spells and `src/sim/skills.js` the trees, their rules and what each rank and branch changes (`effective()` makes a spell's numbers from both, for the sim and the book alike). `src/sim/casting.js` runs the spells on the sim thread and drives the hands; `src/sim/treespells.js` holds the forty new ones and the spells that stay on you. `src/gfx/spellfx.js` draws them: the new spells are made of the shapes it already drew, with no new models or shaders. `src/items/skillbook.js` is what you've learned, kept in the save; `src/ui/skilltree.js` draws the trees in the book; `src/spellsound.js`, `src/ui/spellbar.js` and `src/ui/spellglyphs.js` are the sounds, the bar and the pictures.

- `node tools/skills/bench.mjs --check` casts every spell at every rank, and every branch at its full rank, through the sim's own `Casting` with no page and no GPU: 600 casts, at packs that stand and packs that die. It fails on an error, a shape with a bad number in it, or a spell that does nothing.
- `node tools/skills/bench.mjs` prints what each spell takes off one foe and off a pack of eight, its mana and its time, at ranks 1 and 5. `--spell meteor meteor=5 meteor:crater=1` measures one spell with the ranks and branches named.
- `node tools/skills/sheet.mjs` prints the six trees as a sheet to read.
- `node --test tests/skills.test.mjs` checks the rules: points, tiers, either/or, scrolls, unlearning, the save.
- `bm.skills()` in the console is what's learned; `bm.skills('spend', id)`, `('give', n)`, `('all')`, `('unlearn')` and `('level', n)` are for tests.

`docs/SKILLS.md` has how the design was reviewed and what the reviewers want watched.

### The hands

`assets/fp/spell_attack.glb` and `assets/fp/spell_raise.glb` are built by `tools/fp_spells/hands.py`. Attack's open hands are the owner's `art/fp_spells/attack_closer.glb`, and that mesh is not to be changed: the file in the game is its points under one scale and one rigid move, its triangles and UVs the same. All that moves it is its skeleton, shoulder, elbow, wrist and three knuckles to a finger. Seen from one eye through the game's lens, it is the owner's picture with nothing moved. In the game a finished cast stands lower than that, the tops of the hands halfway up the screen, by moving the arms back and down: that's `down` in `PLACE`. A reference picture sets a pose and nothing else: an earlier version squeezed the hands' depth to fit one, and flattened the fingers.

Every cast starts on the owner's closed fist, the empty hand of `art/fp_spells/empty_hand.glb` and its mirror. A fist's fingers are fused and can't open, so the fist and the open hand swap in one frame, under the flash at the hit. Attack hands close and go back to the fist at the end, in plain sight, with the arm already moving down.

Finger roundness, thin way over wide way, as shipped: Attack's median is 0.71, its lowest 0.40 at a thumb root. `measure` in `hands.py` prints it. Below about 0.3 a finger reads as flat.

To see them on their own, run `spells-player.bat`: Attack or Raise, one hand or both, any speed, scrubbed, or walked around with **O**.

### Rebuilding the hands

`hands.py` runs inside Blender, through Blender MCP, and its first lines say how. To change the feel, change `CLIPS` at the top of it, and `PLACE` for where the arms stand. To bring new textures in:

```bash
python tools/fp_spells/skin_tone.py
```

That recolours the textures and only the textures, to the fist's skin, so the swap doesn't show. Raise's sculpt is still repaired from its own picture, by `fingers.py`, `match.py`, `fit_fingers.py`, `arm.py` and `fix.py`, in that order.

### Known limits

- **Nobody has seen the forty new spells drawn.** The machine this was built on has no graphics card, so the game's 3D view couldn't be rendered there. What was run: every spell through the sim with no page (above), all sixty cast through the real game's sim thread in a headless browser with no error, and the spellbook's screen, which is ordinary page and was looked at. The new spells are composed from shapes the renderer already drew, but their look, their brightness and how much of a first-person view they fill haven't been judged by an eye. The first thing to do is cast each one in the Test Dungeon.
- **On a phone** the book has a layout of its own (a screen under 520 px high): the slots in one thin row, the tree and what's picked out side by side, each scrolling on its own, and the button that spends a point at the top of its panel. A double tap doesn't spend a point there, only the button. It was run in headless Chromium as a Pixel 7 and as a first iPhone SE on their sides, through the real touch handlers: the page's own way in (the hardware question, keeping the game's files, loading) to the game ready in touch mode with the six first spells on the bar; then the book opened from the bar's **B**, a school chosen, a spell learned and put in a slot, the book shut, and a slot tapped, all by taps and with no error. No real phone, and no world drawn (no GPU, as above).
- **The numbers come from dummies that stand still** and don't hit back. That measures the spells against each other and flatters anything that lies on the ground (a Meteor's crater, a Wall of Fire, Inferno, Plague Flask). No fight has been played with the trees by a person.
- **Auto-play with the trees** was run headless, as it was before them (see "Auto-play"), in three short runs: a new game to level 5, and from levels 10 and 12 set by hand. See `docs/SKILLS.md` for what it did and didn't show.
- Renew, Aegis and the other spells that stay on you are yours only: they can't be put on one of your party. Mend's Shared Light is the one that reaches them.
- Stillness slows the whole world but you and what you cast: your party slows with it.
- There are no summoned creatures and no passive skills beyond the six masteries.
- Bellmourn's twenty were checked in stepped frames against the knight, for their look, their damage and their mana, not by hand at full speed. Real touch and a real phone haven't been tried. The two hand files are 5.1 and 3.8 MB. Spells hurt the Bone Hydra's body at half, as a sword does, and can't aim at a neck to take a head off.

## Crab monster

`assets/monsters/crab_monster/crab_monster.glb` (5.3 MB) is the Tripo crab monster on its own 70-bone skeleton, with eight
clips. It faces +z, stands on y = 0 and is about 1 m wide. To watch it, run `crab-player.bat`, which opens `crab.html` on
`http://localhost:8402/crab.html`.

| Clip | What it is | Frames | Floor speed |
| --- | --- | --- | --- |
| `walk_stalk` | Slow, low prowl, one leg at a time | 64 | 0.10 m/s |
| `walk_skitter` | Fast, rippling leg wave | 20 | 0.32 m/s |
| `run_scuttle` | Low alternating sprint | 18 | 1.07 m/s |
| `run_gallop` | Bounding, with the body flexing | 16 | 1.99 m/s |
| `attack_bite` | Coil, lunge, snap, then shake | 66 | |
| `attack_claw` | Rear up, then left and right rakes | 72 | |
| `attack_slam` | Leap and belly slam | 72 | |
| `jump` | Crouch, launch, land | 58 | |

All clips run at 30 fps and stay in place: `root` never moves. Move the creature at the floor speed during the walks and
runs, or its planted feet will slide. `clips.json`, next to the model, has the same frames and speeds. The attacks and the
jump start and end on the same stance.

### The skeleton

`root`, `cog`, `body_front`, `body_rear`, four mouth lips (`mouth_top`, `mouth_bot`, `mouth_L`, `mouth_R`), and for each side
four legs (`L_leg1_1` to `L_leg4_4`, front to rear), a pincer on the front leg (`L_pincer_1` to `_3`) and a tusk (`L_fang_1`
to `_3`), plus nine belly tendril clumps (`tendril0_1` to `tendril8_2`). The model is one continuous skin once its UV-seam
duplicates are welded, so its weights diffuse across that surface and coincident vertices always match. Moving a piece of it
on its own opens cracks. Only `cog` has a translation track.

### Known limits

- The body sinks up to 57 mm through the floor for about 4 frames at the slam's impact (`attack_slam` f36-39).
- Tusks, lip, tendrils and claw tips dip up to about 39 mm below the floor for moments in other clips.
- `run_gallop`'s legs turn about 45 degrees in a single frame at f7 and f16, and a planted foot can drift up to 11 mm per frame
  at full leg stretch.
- The clips were reviewed from stills and measurements and in a browser, and haven't been tried in a game engine.

### Rebuilding

Needs Blender (on `PATH`, or in `BLENDER`), and Python to run the build. From the top of the repo:

```bash
python tools/crab_monster/build.py
```

The skeleton and weights are in `tools/crab_monster/rig.py`, and the clips, as eased keys, are in `tools/crab_monster/anim.py`.
Source art and the Blender file are in `art/crab_monster/`.

## The Gravehart

`assets/monsters/gravehart/gravehart.glb` (6.8 MB) is a Tripo model of an antlered death-beast on its own 56-bone skeleton,
with 13 clips. It faces +z, stands on y = 0 and is scaled 3x in the game. To watch it, run `gravehart-player.bat`, which opens
`gravehart.html` on `http://localhost:8402/gravehart.html`.

| Clip | What it is | Frames | Floor speed or travel, model units |
| --- | --- | --- | --- |
| `idle` | Tests the air, sniffs the ground, snaps round to listen | 180 | |
| `walk_prowl` | Belly low, each forepaw hung and placed | 72 | 0.16/s |
| `walk_roam` | Easy, swinging road gait | 40 | 0.34/s |
| `run_lope` | Three-beat canter with a rocking back | 20 | 1.17/s |
| `run_gallop` | Rotary gallop, with the spine folding and stretching | 18 | 2.11/s |
| `attack_bite` | Gathers, drives forward, snaps and wrenches | 56 | 0.2 |
| `attack_swipe` | Rears up, rakes twice, slams down | 68 | 0.06 |
| `attack_pounce` | Hip shiver, leap, pin and bite | 76 | 0.95 |
| `attack_antler_charge` | Scrapes the ground, gallops head-down, hooks | 112 | 3.03 |
| `jump` | Crouch, launch, land forefeet first | 60 | 0.55 |
| `taunt_bellow` | Antlers back, three heaving roars, a stamp | 104 | |
| `taunt_thrash` | Rips side to side, then a toss and a stare | 114 | |
| `death` | Forelegs go, topples, propped on its antlers | 62 | |

All clips run at 30 fps and stay in place. `clips.json`, next to the model, has the frames, the floor speeds, and in `root` the
frames over which each attack carries the animal forward.

### How it behaves

`src/sim/gravehart.js`. It has a territory north of the village, and feeds and wanders in it until it notices you by eye, by ear
or by scent on the wind. It warns you off first, and lets you go if you leave. If you stay it hunts: it stalks from behind and
freezes when you look round, pounces on a turned back, charges from range, and breaks off after each strike to circle. Badly
hurt, it runs for its lair and fights like a cornered thing if you follow it there.

### Known limits

- Two critics passed it in their fifth round, from stills and measurements. Nobody has judged it in playback except in short
  checks in the game.
- `run_gallop` slips up to about 8 mm per frame, and `attack_antler_charge`'s hind legs bounce a little at full fold.
- The corpse's rear hangs up to 66 mm clear of the floor at the end of `death`.
- The ears and the antler bones aren't weighted to anything that shows, so there are no ear flicks.
- The neck's texture looks streaky at the far end of a stretch (`idle` f72).

### Rebuilding

Needs Blender (on `PATH`, or in `BLENDER`), and Python to run the build. From the top of the repo:

```bash
python tools/gravehart/build.py
```

This reproduces the checked-in model and `clips.json` byte for byte. The skeleton and weights are in `tools/gravehart/rig.py`,
and the clips are in `tools/gravehart/anim.py`. Source art and the Blender file are in `art/gravehart/`.

## The Bone Hydra

`assets/monsters/bone_hydra/bone_hydra.glb` (6 MB) is a Tripo model of a bone hydra on its own 53-bone skeleton, with 18 clips.
The source had a fourth head with no neck; `tools/bone_hydra/surgery.py` takes it off and patches the shoulder where it was. It
faces +z, stands on y = 0 and is scaled 3.6x in the game. To watch it, run `bone_hydra-player.bat`, which opens `bone_hydra.html`
with a stand-in flame.

| Clip | What it is | Frames | Floor speed or travel, model units |
| --- | --- | --- | --- |
| `idle` | One head on watch, one nosing the ground, one snapping at its neighbour | 180 | |
| `walk_stalk` | Belly low, necks snaking, heads gliding level | 72 | 0.1/s |
| `walk_lumber` | The everyday heavy walk | 44 | 0.24/s |
| `run_lumber` | A heavy trot | 20 | 0.72/s |
| `run_charge` | The flat-out gallop | 15 | 1.35/s |
| `attack_bite` | Middle head coils and strikes, then wrenches | 56 | 0.16 |
| `attack_triple_bite` | Right, left, middle, walking forward through them | 84 | 0.28 |
| `attack_claw` | Rears over one shoulder and rakes, then the other side | 84 | |
| `attack_tail_sweep` | Throws its hips round and cracks the tail across its left and rear | 72 | |
| `attack_stomp` | Hauls its front end up and comes down on both forefeet | 80 | 0.16 |
| `attack_fire_cone` | Middle head breathes a long stream | 110 | |
| `attack_fire_triple` | All three heads, one after another | 122 | |
| `attack_fire_sweep` | The two outer heads rake the ground, closing in | 118 | |
| `jump` | Crouch, launch, land on the forefeet | 66 | 0.42 |
| `taunt_roar` | Warning display from all three heads | 120 | |
| `taunt_bicker` | The heads fall out with each other | 112 | |
| `hurt` | Recoil when a neck is cut | 36 | |
| `death` | The legs go, the belly hits, the necks come down one by one | 92 | |

All clips run at 30 fps and stay in place. `clips.json`, next to the model, has the frames, the floor speeds, in `root` the frames
over which an attack carries the animal forward, in `hits` which part lands when, and in `fire` which head burns when.

### How it behaves

`src/sim/hydra.js`. It lies up on the floor of the rift, the chasm under the catacombs, east of the bridge, basking and roaming. It can't climb out. If you come near it looks a long time,
roars twice, and comes for you if you stay. It's too heavy to circle, so it comes straight on: bites and claws close up, the tail
if you get behind it, and fire from 5 to 13 m. It won't follow you far off its ground, unless you're close enough to still be
cutting at it.

### Cutting it up

Each neck, the tail and the two drapes have their own hit points, and the mesh is already in pieces along the body's own segments.
Cut a neck and the head falls to the ground with whatever neck was above the cut, and the stump bleeds. A neck that has lost its
head can be cut again, lower down. Each head that goes takes that head's attacks with it. Down to its last head it runs for its
lair once, and fights harder if you follow it there. Killing the last head kills it. Restarting clears the pieces.

### Known limits

- The two critics did not pass it. Both turned down round 2, from stills and measurements. The fixes for their must-fix lists are
  in, but nobody has reviewed them. Nobody has judged it in playback except in short checks in the game.
- `attack_claw`'s planted paw slips up to 21 mm per frame as the rake pulls back, and `walk_lumber` slips about 4 mm per frame.
- The belly dips below the floor plane: 53 mm in `death` and `attack_claw`, more visibly on a slope.
- The jump's heads bottom out together with the body.
- Where a head meets its neck, the patch can show in low close-ups, and part 16's crest plate leaves a few open edges on the middle
  neck, hidden by the double-sided material.
- The tail sweep only reaches round the left and rear, so the animal first swings its hips to bring you under it.
- `bone_hydra.html` shows a stand-in flame, not the game's.

### Rebuilding

Needs Blender (on `PATH`, or in `BLENDER`), and Python to run the build. From the top of the repo:

```bash
python tools/bone_hydra/build.py
```

The cut is in `tools/bone_hydra/surgery.py`, the skeleton and weights in `tools/bone_hydra/rig.py`, and the clips in
`tools/bone_hydra/anim.py`. Source art and the Blender file are in `art/bone_hydra/`.

## Wizards and necromancers

Two wizards, a necromancer and a plague-bearer (the zombie necromancer) think for themselves: `Caster` in `src/sim/undead.js`, with what they cast in `src/sim/foespells.js`. Each scores its book against what it can see, so spells follow from the fight: how far you are, whether you're running, whether it's hurt, and who's lying about. Every spell has its own wait.

| Who | Spells | Habits |
|---|---|---|
| Wizard | Bolt, prism volley, crown of storms, falling sky, storm cage, searing ray (jump it), thunderclap, slow star, hound, ward, reveal | Blinks out of the way of what you throw, comes out behind you if you close in, cages you then drops stones in. Walks its rounds, folds its arms and works at something in its hand |
| Necromancer | Bolt, grave rite, bone cage, bone furrow, soul leech, wraiths, corpse bomb, reap | Raises those lying near as they fell, swaps places with a servant when you reach it, drains one to heal when hurt. Kneels at graves and raises a servant or two to follow it |
| Plague-bearer | Bolt, grave rite, thrown flask, blooms, locusts, rot wave (jump it), wraiths, corpse bomb, reap | As the necromancer, closer in |

Solid blows can break a working, then it's steady for a few seconds. Burns can't. A necromancer's body raises what's near it as it falls, and a wizard's goes off a moment later.

All their motion is UAL's own clips, listed in `tools/zombie/caster.py`: nothing text-prompted, nothing played sped up or backwards, and they always walk the way they face. To rebuild one: `blender -b --factory-startup --python-exit-code 1 --python tools/zombie/build_all.py -- necromancer` (or `zombie_necromancer`, `evil_wizard`). `bm.cmd(20, knight, n)` forces the nth spell in `FOE`. The knights are 32 and 33 for the necromancers, and 34 and 35 for the wizards.

## Kite shields and the shield surf

Twenty kite shields, cut from the five sheets by `tools/shields/separate.py` and `render_icons.py` (both in Blender, through Blender MCP) and `tools/shields/atlas.py`. They are `SHIELDS` in `src/items/items.js`: V and T shields are the knights' own and are never rolled.

Jump and keep Space held a moment to get on the shield (`src/sim/surf.js`). It stays under you when you let go. Space on the ground hops, Space in the air steps off. It only carries the speed you bring to it and what slopes give: W adds nothing. A wall stops it, and so does running out of speed.
