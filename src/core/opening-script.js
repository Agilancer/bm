import { OPENING, SPARK_AT, SWAP_AT, prettyShown } from './opening.js';
import { CAVE_LINES, FALL_LINES, HERD_LINES, readSecs } from './opening-cave.js';

// What Lisandra says in the opening, and when. You never speak. Times are seconds into each stage; dur is how long the line
// stays up (never under 1.5 s, never more than about 15 characters a second). vo: heard before she's seen. off: from out of
// sight. mutter: under her breath. big: shouted. words: revealed a word at a time from `from`, the last word landing at `land`.
// emote: the feeling over her head as she says it (src/ui/emotes.js), held for `feel` seconds (else the line's length).
// say: what she says aloud where it isn't the line itself. For the recording tools (docs/VOICES.md), and nobody
// can record the name you'll type, so a line with {name} in it says the rest, and '' says nothing. parts: a line too long
// for one subtitle, shown in parts as her voice gets to each ([text, seconds in]). named: said once she's told you her
// name (the subtitles call her by it from then on).
export const SCRIPT = {
  [OPENING.WAKE]: [
    { at: 0.35, dur: 2.7, text: 'Oh! Where did you come from?', vo: true },
    { at: 3.3, dur: 2.9, text: 'Can you hear me? Are you hurt?' },
    { at: 6.5, dur: 3.35, text: 'Look behind you. See that portal?' },
    { at: 10.9, dur: 4.45, text: 'The others landed miles away. You’re the first to land here.', off: true },
    { at: 16.85, dur: 2.5, text: 'Easy. Let me help you up.' },
    ...CAVE_LINES,
  ],
  [OPENING.NAME]: [
    { at: 12, dur: 3.8, text: 'What’s your name?' },
    { at: 32, dur: 4.6, text: 'It’s all right. Take your time.' },
  ],
  [OPENING.HERD]: HERD_LINES,
  [OPENING.COLLAPSE]: [
    { at: 4, dur: 2, text: 'The portal’s closing!' },
    { at: 12, dur: 2.6, text: 'Look at me. Are you hurt?' },
    ...FALL_LINES,
  ],
};

// Keep the cue IDs in sync with the sim. The road can be walked, ridden or interrupted by a fight.
export const CUES = {
  back: { text: 'You can’t go back through the portal. Take the tunnel.', witch: true },
  back2: { text: 'Get away from the portal!', witch: true, big: true },
  pass: { text: 'Go ahead. I have to hold the portal open until you’re out.', witch: true },
  tunnel: { text: 'I can’t hold it much longer.', off: true, witch: true },
  run: { text: 'Run! The cave’s coming down!', off: true, witch: true, call: true, big: true },
  oldLis: { text: 'Everyone in town calls me Old Lis. They still see the wrinkles.' },
  door: { text: 'I wasn’t sure I’d survive that.' },
  shelf: { text: 'Ten winters cutting this path. You’d think I’d have made it wider.' },
  steps: { text: 'Mind the steps. I only mended the ones I tripped on.' },
  speech: { text: 'I walked up here every morning to try that spell again.' },
  foot: { text: 'The Long Road. Past those pines you’ll see Bellmourn.' },
  staff: { text: 'Keep your staff up. Watch the spaces between the trunks.' },
  staff2: { text: 'If they get close, back away as you cast.' },
  hill2: { text: 'I left the kettle on.', mutter: true },
  hill3: { text: 'Two hundred years in that cave and I’m thinking about the kettle.' },
  woods: { text: 'Stay on the road. The dead move quietly on pine needles.' },
  risen: { text: 'There! Burn them before they get up!', call: true },
  wave2: { text: 'I know those children.', mutter: true, call: true },
  necro: { text: 'Kill the necromancers first! They’re raising them again!', call: true },
  after: { text: 'Give me a moment. I knew their mothers.', mutter: true },
  spark: { text: 'Velscour stole our magic to stay alive. When you cast a spell, he loses some.' },
  heal1: { text: 'Velscour was a healer. People walked for days to get to him.' },
  heal2: { text: 'Once, he sat nine nights by a little girl’s bed. She died at dawn.' },
  heal3: { text: 'After that he tried to stop anyone from dying. That’s why the dead get up again.' },
  heal6: { text: 'He still calls it mercy.', mutter: true },
  wed: { text: 'I sat the ninth night with him. We were to marry that spring.', mutter: true },
  scream: { dur: 1.8, text: '[a scream]', caption: true },
  walk: { text: 'Cathedral Hill. Leave it for now. There’s still time to help the town.' },
  keep1: { text: 'Over here!', call: true },
  keep2: { text: 'Follow my voice. The path turns here.', call: true },
  keep3: { text: 'Still with me, {name}?', say: 'Still with me?', call: true },
  slow: { text: 'Easy! I know where the steps end. You don’t.', call: true },
  wait: { text: '{name}, wait!', say: 'Wait!', call: true },
  board: { text: 'On a shield? Oh, give me a moment.', call: true },
  fast: { text: 'All those years I walked this hill!', call: true },
  off: { text: 'We’re doing that again.', mutter: true },
};
export const CUE_IDS = Object.keys(CUES);

// Her two voices: young while you see her lovely, old while you see the witch (prettyShown), so the glamour breaks in
// your ears as well. The recordings are filed under these names (assets/voice/<voice>/<key>.mp3).
export const VOICE = { pretty: 'Lisandra', witch: 'LisandraWitch' };
export const voiceOf = (stage, l) => (l.witch || !prettyShown(stage, l.at ?? 0) ? VOICE.witch : VOICE.pretty);
// The words she says aloud (none for a caption, like the scream).
export const spoken = (l) => (l.caption ? '' : l.say ?? l.text);
// Each cue stays up as long as it takes to read (src/core/opening-cave.js readSecs): her recordings aren't played.
for (const l of Object.values(CUES)) l.dur ??= Math.max(1.5, Math.round((readSecs(l.text) + 0.4) * 10) / 10);

// Feelings with no words: the witch's start when the glamour breaks, as she scrambles back from you.
// And her flinch when your spark bursts the candle.
export const BEATS = {
  [OPENING.WAKE]: [{ at: SWAP_AT + 0.9, dur: 0.75, emote: 'startle' }, { at: SPARK_AT + 0.35, dur: 0.9, emote: 'startle' }],
};

// The feeling over her head at this moment, if any: { kind, age, dur }. cue and cueT: the cue said last, and how long ago.
export function emoteAt(stage, t, cue, cueT) {
  for (const l of [...(BEATS[stage] || []), ...(SCRIPT[stage] || [])]) {
    const dur = l.feel ?? l.dur;
    if (l.emote && t >= l.at && t < l.at + dur) return { kind: l.emote, age: t - l.at, dur };
  }
  const c = cue && CUES[cue];
  if (c?.emote && cueT < (c.feel ?? c.dur)) return { kind: c.emote, age: cueT, dur: c.feel ?? c.dur };
  return null;
}

// The line up at this moment of a stage, if any.
export function lineAt(stage, t) {
  const lines = SCRIPT[stage];
  if (!lines) return null;
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i];
    if (t >= l.at) return t < l.at + l.dur ? l : null;
  }
  return null;
}

// A quiet performance for the text-only opening. One short opening per vowel
// group, with rests for punctuation, rather than a loop or a decoded voice.
// Cache the beats per line. This runs on the simulation clock, including skips.
const articulation = new WeakMap();
function beats(line) {
  let score = articulation.get(line);
  if (score) return score;
  const text = line.text.replace('{name}', 'name');
  const duration = Math.min(line.dur - 0.25, line.secs ?? readSecs(text));
  const unit = (duration - 0.12) / Math.max(1, text.length);
  score = [];
  for (const match of text.matchAll(/[aeiouy]+/gi)) {
    const at = 0.12 + (match.index + match[0].length * 0.5) * unit;
    const strength = /[ao]/i.test(match[0]) ? 0.62 : 0.4;
    score.push({ at, strength, radius: Math.min(0.17, 0.075 + unit * match[0].length * 0.6) });
  }
  articulation.set(line, score);
  return score;
}

export function mouthAt(stage, time, cue, cueTime) {
  const timed = lineAt(stage, time), line = timed || CUES[cue];
  if (!line || line.vo || line.off || line.caption) return 0;
  const age = timed ? time - line.at : cueTime;
  if (!(age > 0 && age < line.dur)) return 0;
  let amount = 0;
  for (const beat of beats(line)) {
    const u = Math.abs(age - beat.at) / beat.radius;
    if (u < 1) amount = Math.max(amount, beat.strength * (1 - u * u * (3 - 2 * u)));
  }
  return amount * (line.mutter ? 0.55 : line.big ? 1.25 : 1);
}

// Of a line shown in parts, the part up this far into it.
export function partAt(l, age) {
  if (!l.parts) return l.text;
  let text = l.parts[0][0];
  for (const [p, from] of l.parts) if (age >= from) text = p;
  return text;
}
