# Bellmourn : Velscour's Throne — the opening

The December edit follows Lisandra from the summons to the town. Her words come from
`src/core/opening-cave.js`, `src/core/opening-script.js` and `src/folk/lines/lisandra.js`.
Run `node tools/opening/play.mjs` to see the timing with a player who casts as soon as prompted.
Use `--idle` for the automatic spark or `--walk` for a slower trip.

## The first mage

Lisandra has spent two hundred years keeping the portal open. She hoped to bring back Tessariel,
a friend from the war. The forty-three strangers who came through before the player all landed
elsewhere. She sent them to fight anyway. She regrets it.

She has two reasons to be surprised. First, the player lands in her cave. Later, the player lights
a candle. Nobody else she brought through the portal has ever been able to cast a spell. She
suspects she has found her friend, but asks the player what to call them.

The magic that makes Lisandra look younger fails as she reaches for the player. In daylight
the player sees her younger face again. The townspeople still see Old Lis.

## Staging

* Lisandra looks up from her book. The player opens their eyes and she checks for injuries.
* On her cue, the camera turns to the portal from 8.6 to 10.85 seconds. It holds the seal in the
  centre until 14.85 seconds and follows the same arc back by 17.1 seconds. Her walk across
  the chamber continues during the turn. A drag cannot move the camera off the portal.
* At 19.4 seconds her appearance changes. She touches her face, steps away, and lights the room.
  One wick remains dark. She asks the player to light it.
* The default test player casts at about 43 seconds. The clock advances to the spark on a fresh
  cast or attack. If the player waits, the spark fires automatically. She steps back in surprise.
* She stays beside the circle to explain where the others went and why Bellmourn is in danger.
  The name prompt appears at about 94 seconds on the default route. A skip still stops for a name.
* After naming, she shows the way out, pauses at the ledger and stays behind to hold the portal.
  When the cave collapses, she checks the player for injuries before offering to guide them to town.

## Dialogue and playback

The opening is subtitled. Its reading clock drives the choreography, lighting, effects, mouth
movements and sound cues. The current playable text is in the source files above. Use the
simulation to print an up-to-date transcript, including the optional lines and the fight.
The ledge and road timings vary with movement and combat. The conversation in Bellmourn
uses the existing town recordings.

## The town's edge — her quest

*At the edge of Bellmourn she stops, and everyone looks at her. Talk to her.*

**LISANDRA**: Stop there a moment. I've a word for you before you go in.

**LISANDRA**: There it is. Forty roofs, one well, and the Dark Lord's cathedral looking down on all of it. You're not ready for that hill. You're not ready for his knight. You're ready for Bellmourn.

**LISANDRA**: Nobody follows a prophecy, {name}. They follow whoever mended their roof. So be useful. Everyone in that town with a trouble worth the name: find them, and take it off their hands. That's how you'll learn what your own can do.

**LISANDRA**: Start with Bram Kettle at the inn. He counts strangers, so let him count you. Then the rest. You'll know them. They're the ones looking at you as if you might be the answer to something.

*You: "I'll find them."*

**LISANDRA**: Good. I'll be here, being stared at. Come back when every one of them has given you something to do.

*The quest: Known in Bellmourn. Find everyone in town with work to give, and take some of it from each.*

## November production notes

The following review describes the previous cut. Its timings and line counts are historical.

### The cut, and the two critics

The owner asked for the opening to be cut and its words and timing put right, judged by two critics briefed apart: a
veteran of thirty years (3D art and game design), and a young designer with hit games behind them. Each read this
script, the code and the play-throughs from `node tools/opening/play.mjs`, and approved or sent it back.

| | Waking to the name | First cast | First step of your own | Waking to her quest |
|---|---|---|---|---|
| Before | 4:51 | 3:07 | 5:11 | 10:20 |
| Round 1 | 2:40 | 1:00 | 2:57 | 6:36 |
| Round 2 | 2:28 | 1:00 | 2:44 | 6:05 |
| After approval | 2:31 | 1:00 | 2:47 | 6:11 |

- **Round 1** (both sent it back, 6/10). Lines replaced before they could be read: the door's plea in the tunnel, the
  pines' warning and the fight's calls. Her marriage never told (it was dropped at the town's edge). "There it is.
  Bellmourn." breaking into her story. "Keep walking", then "Stop there a moment". The stranger never named, so "this
  time it's true" didn't land. "He will feel every spark" left hanging. The cast going by itself after five seconds.
  "Two hundred years" nine times; "door" meaning the portal, death and the cathedral's. Fixed in round 2: all of those,
  the steps' pace raised to 5 m/s, the ledge's "lost my home" turned into a held moment, her Old Lis line moved onto the
  walk, the double take on "staring" made a push in, and a test that no line on the road is replaced before it's read.
- **Round 2** (both approved, 7.5/10). Left over, and taken after: "Forty years ago, the Dark Lord rose" now says what
  she did since ("I’ve called through that door every night since"); "what we called you" for "what the songs call you"
  (it was "we" ninety seconds before); "every spark" names the Dark Lord, and is said before the fight, after the pines'
  warning; the healer story is shorter, and "It’s a small town" is cut. Still open: a player who runs the road stands
  about 25 s at the town's edge for the end of her story (one who walks, a couple of seconds); the ledge holds you 49 s
  (the veteran would hand the walk back sooner, at the sun); more casts in the cave bursting more candles (both: worth
  doing, not a blocker); and her quest's first words, "Stop there a moment", after you've stood there.
