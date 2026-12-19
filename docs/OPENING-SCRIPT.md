# Bellmourn : Velscour's Throne — the opening

The December edit follows Lisandra from the summons to the town. Her words come from
`src/core/opening-cave.js`, `src/core/opening-script.js` and `src/folk/lines/lisandra.js`.
Run `node tools/opening/play.mjs` to see the timing with a player who casts as soon as prompted.
Use `--idle` for the automatic spark or `--walk` for a slower trip.

## The logic in eight sentences

1. Two hundred years ago a stranger called Tessariel broke Velscour on his throne, left this world by a door, and swore
   to come back through it if he ever rose. Lisandra carried Tessariel's lantern in that war, and was left to keep the door.
2. He rose, slowly, and for forty years has had his throne back. She has kept the door, calling Tessariel home.
3. A season ago the door began to answer: forty-three times, with the wrong people, dropped in ditches all over the
   country. Twelve of them got as far as Bellmourn.
4. She met each one wearing her glamour, the girl she once was, told them they were Tessariel, put a sword in their
   hand and sent them off to fight him. Every one of them saw only the girl. She had stopped believing the real one
   would come.
5. You are different, by three proofs: the door put you in her own circle; the glamour doesn't hold on you and you see
   her real face (the old songs say nothing false gets past Tessariel's eyes); and you came through with fire in your hand.
6. Nobody has been born with magic since Velscour drank every spark of it to live through his defeat. Every spark you
   throw is one he has lost, and he will feel it. He is already hunting forty-three of you, which buys a little time.
7. He was a healer who lost a child and shut the door of death. When he was broken it swung open; now he's back and
   leaning on it, which is why the dead won't lie still. They were to be married. (Told on the road, after the fight.)
8. The door was only ever waiting for you. Once you're through, it lets go and falls in, and she comes down to Bellmourn
   with you, where she has always been Old Lis.

**Her looks.** To your eyes she is what the light makes her: in the dark (her cave, the town at night) the old woman; in
the sun (the ledge, the road, the town by day) the girl she was when she took up the door. She says so on the ledge.
Everyone else sees only her glamours: the crone they call Old Lis by day, and a beautiful stranger by night
(`prettyShown` in `src/core/opening.js`). The clock is held at morning from the cave to the town.

**The V and T rule in the words.** No line names both sides: where one line needs both, one of them is "he" or "you".

## Performance and timing

Lisandra begins the familiar summons. When the glamour breaks, she checks the player's face and
steps back to light the cave. The candle gives the player a chance to answer her with fire.
She bows, goes to the hearth, and looks at the ledger before she admits what she told the others.
She returns to the circle and holds the player's gaze. On the ledge she checks for injuries before
she notices what the daylight has done.

The times below are local to each stage. A cast advances the cave clock to the spark.
In the default simulation the player casts at 0:48, gives a name at about 1:48,
takes control at 2:00 and reaches Bellmourn at 4:55. The text stays in a fixed position
during directed shots. On the road, cues follow distance, combat and player input.

## The cave

| Time | Lisandra |
| --- | --- |
| 0.3 s | By the oath you swore here, I call you home. |
| 6.9 s | Easy. Breathe. That’s it. |
| 10.2 s | The crossing takes your memory. I can help. |
| 14.4 s | You are Tessariel. I’ve waited two hundred years for you to— |
| 20.9 s | Why did you flinch? |
| 23.4 s | *Oh. You can see the wrinkles.* |
| 28.5 s | Let me see you, then. |
| 36.2 s | Forty-three came through before you. My glamour fooled them all. |
| 41.7 s | There’s fire on your fingers. Try the candle. |
| 51.1 s | Just a spark. |
| 56.0 s | Real fire. Velscour took the last of ours. |
| 61.3 s | Lisandra. I used to carry your lantern. |
| 65.1 s | Two hundred years ago you broke Velscour on his throne. I held the light. |
| 71.0 s | You left through that door. “If he rises, call me.” |
| 75.3 s | He’s had his throne back forty years. I’ve called every night. |
| 80.8 s | See that book? Forty-three names, in my hand. |
| 84.8 s | I gave each a sword. Told each one they were you. |
| 89.3 s | *By the third, I knew I was lying.* |
| 93.1 s | They woke in ditches, miles apart. You woke here, in the circle. |
| 98.9 s | And you saw me. |
| 101.3 s | Tessariel. You kept your word. |
| 104.8 s | Take the Long Road to Bellmourn. The dead are on it again. |
| 110.8 s | Before I write a thing… what’s your name? |

## While the name prompt waits

| Time | Lisandra |
| --- | --- |
| 12.0 s | Whatever they called you back home. |
| 32.0 s | Take your time. The ink’s frozen again. |

## The name and the tunnel

| Time | Lisandra |
| --- | --- |
| 0.2 s | {name}. |
| 2.2 s | I’ll put that down exactly as you said it. |
| 6.0 s | Through the tunnel. I’ll follow. |

## The ledge

| Time | Lisandra |
| --- | --- |
| 4.0 s | The hinges— |
| 12.0 s | Look at me. Are you hurt? |
| 15.2 s | I kept that door open for two hundred years. |
| 19.1 s | *It only had to let you through.* |
| 22.8 s | What is it? My face? |
| 25.4 s | Daylight. It gives me back the years I spent at the door. |
| 32.6 s | Well, {name}. I’ll walk you down to Bellmourn. |

## The tunnel and the road

| Cue | Line |
| --- | --- |
| back | That door won’t take you home. The tunnel’s behind you. |
| back2 | Away from the door. Now. |
| pass | I can go as far as the ledge. The door keeps me alive. |
| tunnel | Hold, old friend. Just a moment longer. |
| run | Run! Get clear of the mouth! |
| oldLis | In town I’m Old Lis. Even in broad daylight, that’s who they see. |
| door | I wonder how many years I’ve got left now. |
| shelf | Ten winters cutting this path. You’d think I’d have made it wider. |
| steps | Mind the steps. I only mended the ones I tripped on. |
| speech | I used to count these steps on the way up. Anything to put off calling again. |
| foot | The Long Road. Past those pines you’ll see Bellmourn. |
| staff | Keep your staff up. Watch the spaces between the trunks. |
| staff2 | If they get close, back away as you cast. |
| hill2 | I left the kettle on. |
| hill3 | Two hundred years in that cave and I’m thinking about the kettle. |
| woods | Stay on the road. The dead move quietly on pine needles. |
| risen | There! Burn them before they get up! |
| wave2 | Oh, those are children. |
| necro | Kill the necromancers first! They’re raising them again! |
| after | Give me a moment. I knew some of them. |
| spark | Velscour drank the world dry to save himself. Every spark costs him now. |
| heal1 | Velscour was a healer. People walked for days to get to him. |
| heal2 | Once, he sat nine nights by a little girl’s bed. She died at dawn. |
| heal3 | He swore death would never take another soul. You saw what became of them. |
| heal6 | He still calls it mercy. |
| wed | I sat the ninth night with him. We were to marry that spring. |
| scream | [a scream] |
| walk | Cathedral Hill. Leave it for now. There’s still time to help the town. |
| keep1 | Over here! |
| keep2 | Follow my voice. The path turns here. |
| keep3 | Still with me, {name}? |
| slow | Easy! I know where the steps end. You don’t. |
| wait | {name}, wait! |
| board | On a shield? Oh, give me a moment. |
| fast | All those years I walked this hill! |
| off | We’re doing that again. |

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
