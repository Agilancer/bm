// One reading clock for the scene, the actors, light and sound. speechSecs is for
// the offline recording tools. In play, lay uses readSecs even for recorded lines.
import { VOICE_SECONDS } from './voiced.js';
import { voiceKey } from './voicekey.js';

// Before the flash, set by hand: your eyes come open (if hazy) at GLAMOUR_AT, and the flash breaks the glamour at SWAP_AT.
export const GLAMOUR_AT = 2.2;
// The player is still seated. Turn through one side of the room while she crosses it.
export const PORTAL_SHOT = { start: 8.6, hold: 10.85, back: 14.85, end: 17.1 };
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

// She knows where the others landed, but only the candle tells her what this stranger can do.
const STORY = [
  { w: 0.65, m: 'oh', text: 'You saw my face change?' },
  { m: 'drop', text: 'I use a spell to look younger. You just broke it.' },
  { m: 'backOff', hold: 2.25 },
  { m: 'aim', text: 'Hang on. Let me get the lights.' },
  { m: 'snap', hold: 0.65 },
  { m: 'candles', hold: 0.75 },
  { m: 'comeBack', text: 'Wait. I want to try something.' },
  { m: 'lean', text: 'See that last candle?', eye: true },
  { m: 'steps', text: 'Can you light it for me?', eye: true },
  { m: 'hands', hold: 0.65 },
  { m: 'cast', hold: 2.7 },
  { m: 'goOn', text: 'Aim for the wick.' },
  { w: 0.45, m: 'spark', hold: 1.15 },
  { m: 'magic', text: 'You can do magic!' },
  { m: 'bow', hold: 0.35 },
  { m: 'named', text: 'Sorry, I’m staring. I’m Lisandra.' },
  { m: 'others', text: 'Forty-three people came through my portal before you.' },
  { m: 'turn', text: 'You’re the first one who can use magic.' },
  { m: 'ledger', text: 'I wrote down all their names. I owe them an apology.' },
  { m: 'shame', text: 'I told them they were heroes and sent them off to fight.' },
  { m: 'toYou', text: 'I’d meant to bring back just one person. My friend Tessariel.' },
  { m: 'round', text: 'We fought Velscour together. He’s back, and he’s raising the dead.' },
  { m: 'reveal', text: 'When you lit that candle, I thought you might be Tessariel.', eye: true },
  { w: 0.25, m: 'after', text: 'Sorry. I’m getting ahead of myself.' },
  { m: 'pointOut', text: 'Will you come with me? We need to warn Bellmourn.' },
  { m: 'toOffer', hold: 0.45 },
  { m: 'offer', text: 'What should I call you?', eye: true },
  { w: 0.2, m: 'prompt' },
];

const HERD_STORY = [
  { w: 0.2, m: 'name', text: '{name}.', say: '', secs: 1.6 },
  { m: 'book', text: 'It’s good to meet you.' },
  { m: 'point', text: 'Follow me to the tunnel.' },
  { m: 'go' },
  { w: 0.1, m: 'control' },
  { w: 0.5, m: 'end' },
];

export const FALL_FROM = 15.2;
const FALL_STORY = [
  { m: 'rubble', text: 'I kept that portal open for two hundred years.' },
  { text: 'I didn’t think the whole cave would come down with it.' },
  { m: 'catch', text: 'Oh, my face?' },
  { m: 'sun', text: 'It’s the sunlight. I look like this until it gets dark.' },
  { w: 0.3, m: 'home', hold: 1.6 },
  { m: 'coming', text: 'Come on, {name}. I’ll show you the way to Bellmourn.', say: 'Come on. I’ll show you the way to Bellmourn.' },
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
