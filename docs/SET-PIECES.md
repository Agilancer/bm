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
   - *Three to rebuild.* The Sitters (the rule was "watch which one creeps", and the three stood all round you, so the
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
4. **Tuned by the judge** (below).

## Where each stands

(Filled in from the last run of `tools/setpieces/judge.mjs`: see the end of this file.)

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
