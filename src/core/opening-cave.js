// One reading clock for the scene, the actors, light and sound. speechSecs is for
// the offline recording tools. In play, lay uses readSecs even for recorded lines.
import { VOICE_SECONDS } from './voiced.js';
import { voiceKey } from './voicekey.js';

// Before the flash, set by hand: your eyes come open (if hazy) at GLAMOUR_AT, and the flash breaks the glamour at SWAP_AT.
export const GLAMOUR_AT = 7.6;
export const SWAP_AT = 19.4;
const YOUNG = 'Lisandra';
const GAP = 0.38;           // s between one line and the next, unless a line says otherwise
const MAX_SUB = 90;         // characters a subtitle holds; a longer line is shown in parts

// How long a line takes her to say: its recording, or her pace (the old voice about 11.8 characters a second on long
// lines, slower on short ones, as measured on her takes; the young a little quicker), with a breath either side.
const SECS = new Map();
for (const [v, s] of Object.entries(VOICE_SECONDS || {})) {
  for (const e of s.split(' ')) { const [k, n] = e.split(':'); if (n) SECS.set(`${v}/${k}`, Number(n)); }
}
export function speechSecs(voice, text) {
  const rec = SECS.get(`${voice}/${voiceKey(text)}`);
  if (rec) return rec;
  const n = text.length, q = voice === YOUNG ? 1.08 : 1;
  return n / ((n >= 40 ? 11.8 : n >= 20 ? 9.9 : 7.9) * q) + 0.3;
}

// How long a line takes to read in a bubble: READ_CPS characters a second, and a moment to find it.
export const READ_CPS = 15;
export const readSecs = (text) => text.length / READ_CPS + 0.6;

// She has given the same speech forty-three times. This is where it goes wrong.
const STORY = [
  { w: 1.45, m: 'oh', text: 'Why did you flinch?' },
  { w: 0.25, m: 'drop', text: 'Oh. You can see the wrinkles.', mutter: true },
  { m: 'backOff', hold: 2.25 },
  { m: 'aim', text: 'Let me see you, then.' },
  { m: 'snap', hold: 0.85 },
  { m: 'candles', hold: 1.45 },
  { m: 'comeBack', hold: 3.05 },
  { m: 'lean', text: 'Forty-three came through before you. My glamour fooled them all.', eye: true },
  { w: 0.2, m: 'steps', text: 'There’s fire on your fingers. Try the candle.', eye: true },
  { m: 'hands', hold: 0.9 },
  { m: 'cast', hold: 4.5 },
  { m: 'goOn', text: 'Just a spark.' },
  { w: 1.7, m: 'spark', hold: 1.4 },
  { m: 'magic', text: 'Real fire. Velscour took the last of ours.' },
  { w: 0.25, m: 'bow', hold: 1.25 },
  { m: 'named', text: 'Lisandra. I used to carry your lantern.' },
  // Give her time to cross to the hearth and get her hands to the fire.
  { w: 0.25, m: 'toHearth', text: 'Two hundred years ago you broke Velscour on his throne. I held the light.' },
  { m: 'turn', text: 'You left through that door. “If he rises, call me.”' },
  { text: 'He’s had his throne back forty years. I’ve called every night.' },
  { w: 0.35, m: 'ledger', text: 'See that book? Forty-three names, in my hand.' },
  { text: 'I gave each a sword. Told each one they were you.' },
  { w: 0.25, m: 'shame', text: 'By the third, I knew I was lying.', mutter: true },
  { w: 0.6, m: 'toYou', text: 'They woke in ditches, miles apart. You woke here, in the circle.', eye: true, hold: 0.55 },
  { m: 'round', text: 'And you saw me.', eye: true },
  { w: 0.4, m: 'reveal', text: 'Tessariel. You kept your word.', eye: true },
  { w: 0.6, m: 'after' },
  { m: 'pointOut', text: 'Take the Long Road to Bellmourn. The dead are on it again.' },
  { m: 'toOffer', hold: 1.1 },
  { m: 'offer', text: 'Before I write a thing… what’s your name?', eye: true },
  { w: 0.25, m: 'prompt' },
];

const HERD_STORY = [
  { w: 0.2, m: 'name', text: '{name}.', say: '', secs: 1.6 },
  { m: 'book', text: 'I’ll put that down exactly as you said it.' },
  { m: 'point', text: 'Through the tunnel. I’ll follow.' },
  { m: 'go' },
  { w: 0.1, m: 'control' },
  { w: 0.5, m: 'end' },
];

// Outside, after she has checked you for injuries.
export const FALL_FROM = 15.2;
const FALL_STORY = [
  { m: 'rubble', text: 'I kept that door open for two hundred years.' },
  { text: 'It only had to let you through.', mutter: true },
  { w: 0.6, m: 'catch', text: 'What is it? My face?' },
  { w: 0.3, m: 'sun', text: 'Daylight. It gives me back the years I spent at the door.' },
  { w: 0.4, m: 'home', hold: 2.1 },
  { m: 'coming', text: 'Well, {name}. I’ll walk you down to Bellmourn.', say: 'Well. I’ll walk you down to Bellmourn.' },
  { w: 0.4, m: 'end' },
];

// A line too long for one subtitle is shown in parts, split at a sentence break (or a comma), each up when her voice gets
// to it: [text, seconds into the line].
function parts(text, secs) {
  if (text.length <= MAX_SUB) return null;
  const cut = (re) => {
    let best = -1;
    for (const m of text.matchAll(re)) { const i = m.index + m[0].length - 1; if (Math.abs(i - text.length / 2) < Math.abs(best - text.length / 2)) best = i; }
    return best;
  };
  let i = cut(/[.?!…](?= )/g);
  if (i < 0) i = cut(/,(?= )/g);
  if (i < 0) return null;
  const a = text.slice(0, i + 1), b = text.slice(i + 2);
  return [[a, 0], [b, secs * (a.length + 1) / text.length]];
}

// Laid out: a scene's lines (as opening-script.js has them), and when each of its moments comes.
function lay(story, from) {
  const marks = {}, lines = [];
  let t = from, named = false;
  for (const e of story) {
    t += e.w || 0;
    if (e.m) marks[e.m] = t;
    if (e.m === 'named') named = true;
    if (e.text) {
      // (As long as it takes to read: her words are read, not heard. Her recordings aren't played.)
      const secs = e.secs ?? readSecs(e.text);
      const { w, m, hold, gap, eye, ...rest } = e;
      lines.push({ ...rest, at: Math.round(t * 100) / 100, dur: Math.max(1.5, secs + 0.35, e.text.length / 15), secs, eye: !!eye, named, parts: parts(e.text, secs) });
      t += secs + (gap ?? GAP);
    }
    t += e.hold || 0;
  }
  return { marks, lines };
}
const cave = lay(STORY, SWAP_AT), herd = lay(HERD_STORY, 0), fall = lay(FALL_STORY, FALL_FROM);
export const CAVE = cave.marks, CAVE_LINES = cave.lines;
export const HERD = herd.marks, HERD_LINES = herd.lines;
export const FALL = fall.marks, FALL_LINES = fall.lines;
export const SNAP_AT = CAVE.snap;          // her snap: the drone cuts dead
export const CANDLES_AT = CAVE.candles;    // the candles pop alight
export const REVEAL_AT = CAVE.reveal;      // The door breathes once more.
export const CAST_AT = CAVE.cast;          // the spark waits on you from here,
export const SPARK_AT = CAVE.spark;        // and goes on its own here
export const NAME_AT = CAVE.prompt;        // the name prompt
