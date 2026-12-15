# The set pieces: where they stand, how they were judged, and what nobody has seen

README, "The set pieces", says what they are. This is the state of the work: how each was tested without a screen, what
the critics said and what was done about it, and what to look at the first time someone plays one.

## Why they exist

The owner asked what would make the game better. One answer was that the land had hundreds of placed fights and few
made ones, and that ten made by hand would be remembered where the next hundred placed wouldn't. The owner asked for
five, then for fifteen more, "and try your hardest to determine if they are fun, and critique and iterate accordingly."

Measured first: a plain lair of the land, fought by a scripted wizard of its level in decent gear
(`node tools/setpieces/play.mjs lair:dark_wolf_w,dark_goats_e,hill_kobolds,frost_wolf,moor_knight,deep_worm`), is over
in 9 to 29 seconds, and the same wizard standing still and shooting won five of the six.

## How a fight is tested with no screen

`tools/setpieces/play.mjs` boots the sim as `tools/dungeon/fight.mjs` does and walks a wizard into each lair, four ways:

| Player | What it does | What it's for |
| --- | --- | --- |
| knows | follows the fight's `order` (what the rule asks), keeps out of marks and shots, rolls from a blow it sees coming | is the rule fair, and does it pay |
| naive | shoots whatever's nearest; keeps out of marks and shots the same | what is knowing the rule worth |
| slow | as knows, but sees every mark, shot and order half a second late | can a person do it |
| still | stands and shoots | does the fight have teeth |

`tools/setpieces/judge.mjs` holds the numbers to nine things (its head says why each): fair, humane, teeth, worth, no
lock, length, tension, rhythm, payoff.

**What this can't tell.** Whether a gold ring under a goat is seen at a glance. Whether text on a ticker is read in a
fight. Whether turning the camera to catch a doll is a pleasure or a chore on a phone. Whether any of it is funny. The
scripted player has perfect aim, never panics, and reads the fight's mind; `slow` is the only allowance for a hand.

## The rounds

1. **First draft.** Twenty rules, one file. Run: fights of 7 to 30 seconds, most won standing still; the rule came
   round once or not at all. A firebolt's burst kills a pack of three in one cast: a set piece's bodies need several
   times their kind's life or there's no fight to have a rule in (`life` on each fight).
2. **Two critics, reading the designs cold** (an encounter designer, and a playtester speaking for a new player, a phone
   and the fifth time through). Between them:
   - *Three to rebuild.* The Sitters, now the Three Who Sway (the rule was "watch which one creeps", and the three stood all round you, so the
     camera defeated the rule): now they sit in a row before you and sway, and the real one sways the other way. The
     Drowned Bride (the rule was "stand back and wait", with hurt ones running home to mend): now she reaches, and being
     out of her reach hauls her ashore. The Lancers' Line (they turned faster than you can walk round them, so the
     stated rule couldn't be done): now 0.7 radians a second, and the gold ring shows while you're behind one.
   - *The tells were riddles.* "It has to land somewhere." "A word broken in the mouth raises nothing." Every tell is
     now an instruction with a verb in it, and the rule itself is said again the first time not knowing it costs you.
   - *Too alike in the hands:* five were "sidestep the line, strike in the window". Cindermaw's answer became where you
     stand (its breath is shorter than its temper), Old Gulper's where you aim, the Lancers' which side you're on;
     Greymuzzle stays as the plain form, early.
   - *Bugs found by reading:* a roll through a pounce counted as being hit (marks now say whom they hurt); a singer
     killed mid-song silenced the choir for good; a body kept at one life by `lastStand` re-entered it every tick if it
     bled; the Toll-Taker could return six blows in one hand; the Keeper's chant needed a sixth of his life in three
     seconds, a gear check (now three blows, counted aloud); the powder's blast outran a walk.
3. **Splash.** The scripted player who knew the Toll-Taker's rule was still paid back: its bolts burst on his company
   beside him and caught him in the edge. The same set off the Sitters' shades and the Coven's wards. A blow now counts
   against you only if it landed on the body itself (`onSpell` is told where).
4. **Eleven rounds against the judge** (below): what it found is at the end of the next part.

## Where each stands

Two runs of each fight for each of the four players, at the lair's level, in decent gear (the last round: eleven were
run in all). Time is the median; "took" is the share of a life lost.

| Level | Fight | Knows the rule | Doesn't | Slow wins | Still wins | The judge |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | The Lantern-Child | 21 s, took 0%, won 2/2 | 26 s, took 0%, won 2/2 | 2/2 | 0/2 | short of: worth, tension, rhythm |
| 2 | The Powder Cache | 28 s, took 0%, won 2/2 | 24 s, took 0%, won 2/2 | 2/2 | 2/2 | short of: worth |
| 4 | The Little Choir | 31 s, took 0%, won 2/2 | 33 s, took 44%, won 2/2 | 2/2 | 2/2 | good |
| 5 | The Miller's Company | 42 s, took 0%, won 2/2 | 48 s, took 43%, won 1/2 | 2/2 | 0/2 | short of: tension |
| 6 | Greymuzzle | 61 s, took 0%, won 2/2 | 55 s, took 0%, won 2/2 | 1/2 | 0/2 | short of: humane, worth, tension |
| 6 | The Keeper of the Cairns | 54 s, took 37%, won 2/2 | 65 s, took 31%, won 2/2 | 2/2 | 1/2 | good |
| 6 | The Ring of Horns | 61 s, took 0%, won 2/2 | 50 s, took 0%, won 2/2 | 2/2 | 0/2 | short of: worth, tension |
| 8 | Cindermaw | 45 s, took 0%, won 2/2 | 52 s, took 0%, won 2/2 | 2/2 | 0/2 | short of: worth, tension |
| 9 | The Drowned Bride | 56 s, took 0%, won 2/2 | 77 s, took 9%, won 2/2 | 2/2 | 2/2 | good |
| 9 | The Stragglers' Fever | 38 s, took 4%, won 2/2 | 69 s, took 100%, won 2/2 | 2/2 | 0/2 | short of: tension |
| 9 | The Wayhouse Dead | 48 s, took 39%, won 2/2 | 52 s, took 39%, won 2/2 | 2/2 | 2/2 | short of: worth, rhythm |
| 10 | The Two Who Share a Grave | 50 s, took 46%, won 2/2 | 63 s, took 100%, won 0/2 | 2/2 | 1/2 | short of: rhythm |
| 11 | The Blind Bat | 52 s, took 29%, won 2/2 | 58 s, took 12%, won 2/2 | 2/2 | 1/2 | short of: worth |
| 11 | The Toll-Taker | 48 s, took 0%, won 2/2 | 50 s, took 0%, won 2/2 | 2/2 | 0/2 | short of: worth |
| 12 | The Moor-Walker | 61 s, took 0%, won 2/2 | 75 s, took 0%, won 2/2 | 2/2 | 0/2 | short of: tension |
| 13 | The Fungal Mother | 96 s, took 3%, won 2/2 | 79 s, took 14%, won 2/2 | 2/2 | 0/2 | short of: worth, tension |
| 13 | The Three Who Sway | 50 s, took 0%, won 2/2 | 58 s, took 0%, won 2/2 | 2/2 | 2/2 | short of: worth, tension |
| 14 | The Maiden Coven | 32 s, took 50%, won 2/2 | 50 s, took 100%, won 0/2 | 2/2 | 0/2 | good |
| 15 | The Lancers' Line | 86 s, took 17%, won 2/2 | 129 s, took 17%, won 2/2 | 2/2 | 0/2 | good |
| 16 | Old Gulper | 72 s, took 3%, won 2/2 | 72 s, took 5%, won 2/2 | 2/2 | 0/2 | short of: worth |

**5 good, 15 short of something, none broken** (unfair, toothless or able to lock). Read with these in mind:

- **Two runs each is a small sample.** A fight that went 2 for 2 may be 7 in 10.
- **`worth` fails for eleven, and for most of them that's the test player, not the fight.** Naive and knows both step out
  of every mark perfectly and roll with perfect timing, so a rule that's read off the ground (Greymuzzle's pounce, the
  Moor-Walker's ring, Cindermaw's cone, the Bat's dive) costs the naive one nothing. `slow` is the nearer thing to a
  person, and it pays where they don't: 100% of a life or more at Greymuzzle, 69% at the Ring of Horns, 14 to 40% at
  Cindermaw. Where `worth` passes, the rule isn't on the ground at all: the Fever (4% against 100%), the Coven and the
  shared grave (naive lost both, both times), the Lancers (86 s against 129 s), the Bride, the Keeper, the Choir.
- **`tension` fails for eight for the same reason:** the one who knows takes nothing, because it never errs.
- **Three where knowing looked no better and may truly not be:** the Fungal Mother (the one who knows took 96 s, the one
  who didn't 79: leading her brood out of an eleven-metre ring costs more time than her mending does), the Wayhouse Dead
  (finishing the fallen saved four seconds) and the Toll-Taker (a third of a life is the whole price of not knowing).
  These three are the first to look at with a hand on the controls.
- **Still wins at the Bride, the Wayhouse, the Powder Cache and the Three Who Sway**, each time ending under two fifths
  of a life: the judge passes that as teeth, narrowly.

What the last rounds found that no critic could have, by playing:

- **The woods' own dead.** Every fight near Bellmourn was killing the test player in some runs and not others. It wasn't
  the fight: `stepWoods` was raising its packs and their necromancers in the middle of it. The woods now hold their packs
  and graves back within eighty metres of a set piece that stands (`SetPieces.near`).
- **Greymuzzle and the goats stood and bit.** A wolf as quick as you are, on you for a minute, is a slog with a rule
  somewhere in it. Now neither bites at all: they go round you and charge, and the fight is the charge.
- **The Three Who Sway were on a cliff.** They were made for the three that sit on the Crown's north shelf, which has
  a twenty-metre drop off one side; every player who moved in the fight went over it. They're in the Gallowswood now
  (`gallows_demons`), on flat ground, and the Crown's three are a plain lair again.
- **The Keeper's chant couldn't be broken** once blows had to land on him himself: three in four seconds through his
  dead. Five seconds, and a blow that bursts within three metres of him counts.
- **The test player was the bug four times** (walked into a fence at the mill, up a bank at the Cairnfield, off the
  Crown, and counted a fall as a blow). `BIG=all` on `play.mjs` prints every hit and where in the code it came from; it
  was what found the woods' dead.

**After the feel pass (December 2026).** The table above is older than the commits since it: before the pass, on its own
commit, the Wayhouse Dead was already judged broken (the one who knows won 2 of 5, naive 4 of 4, slow 3 of 4), and the
stand-still player was ending at 0 to 42% of a life at the Choir and the Bride, close under the judge's two fifths and
once over it. The pass changed three things the set pieces feel: the reactions (a Firebolt on what the first staff has
chilled is a Thermal Shock), packs taking turns at you (`mayStrike` in `src/sim/tripo.js`), and aim's assist. Two runs of every fight
for each player, after it:

- **The Wayhouse Dead is no worse and no better:** knows and naive together won 5 of 8 (6 of 9 before), slow 3 of 4.
  Still broken. Without the Thermal Shock's stagger it was 2 of 11: a shock that only thawed undid the first staff's
  chill at every Firebolt, so the stagger is what keeps that rotation from being worse off than with no reactions.
- **The Choir's and the Bride's teeth flicker** as they did before: the stand-still player at the Choir ended at 41, 0,
  43 and 0% in one round and 80% in another, and the same code without the assist's change gave 1, 44, 81 and 39%.
- **Old Gulper's losses are the fen's jellies**, not the worm: `BIG=all` puts nearly every hit on `Slime.update`, and
  how many jellies come differs run to run (170 hits in six runs on the commit before the pass, 51 after).

So the judge fails (exit 1) for the Wayhouse Dead as it did before, and in some rounds for the Choir, the Bride or the
Gulper too, by one run either side of a line. Five or more runs of those four would say which way they truly fall.

**Then mended (the same month).** Three changes, and five runs of each player at the Wayhouse Dead, the Choir and the
Gulper (three at the Bride):

- **The jellies hold off from a set piece**, as the woods' dead do (`GRUDGE`, `KEEP_OFF` in `src/sim/slimes.js`): while
  one stands within eighty metres of you none takes you for prey by sight, one you strike keeps on at you six seconds,
  and the calm ones keep twelve metres off and don't bite. At the Gulper: no jelly's hit in sixteen runs; knows, naive
  and slow won all twelve between them, none losing more than a fifth of a life; still died three times in four. (Aim's
  assist also leaves alone what hasn't turned on you yet, `aggro` false: a jelly is always `hostile`.)
- **The Wayhouse Dead bite 1.7 times their kind, not 2.3.** Knows won 5 of 5, slow 4 of 4, naive 4 of 5; the one who
  knows ends with about half a life (a third at the least). Still won all four, but at 11 to 23%, under the two fifths.
- **The Choir sings near half a life a song, every six seconds or so** (it was two fifths, every eight). Knows, naive
  and slow won all fifteen; still died three times in five and ended at 29 and 36% the other two.

None of the four is broken by the judge now; each is short of `worth`, `tension` or `rhythm`, as most are. Two runs of
all twenty after: 1 good, 18 weak, and the Two Who Share a Grave broken by one run, its stand-still player ending at 43%.
Six more there ended at 0 to 33% or timed out, as the commit before did (0 to 36%): no jelly comes near that one either
way. It's the line again, not a change.


## What to look at, the first time someone plays one

- **The gold ring.** It's a light-coloured circle under a body (`T.open`). Does it read as "now"? Under a drake two
  metres tall? Under three dolls at once?
- **The tells.** Seven seconds of banner as the fight starts. Is that when anyone reads?
- **The Miller's Company and the Sitters on a phone.** Both ask you to look at the right thing.
- **The Powder Cache.** Every other shape on the ground means "get out"; this one means "stand here". The tell says so;
  does anyone believe it?
- **The Little Choir.** Running toward the thing that's about to hurt you. The ring is drawn with its hole; is the hole
  seen?
- **Cindermaw's embers.** Three small circles behind it, one for each breath. They may be too small to mean anything.
- **The Blind Bat.** Whether standing still with two drakes biting you feels like a choice or a punishment.
- **Sound.** The dolls' creak is the game's grunt (`EV.GRUNT`); nothing was recorded for any of this.
- **Auto-play.** It's told what each rule asks (`order`), and `node tools/autoplay/check.mjs` passes, but it hasn't been
  watched at one: `tools/autoplay/watch.mjs` needs a GPU this machine hasn't got.
