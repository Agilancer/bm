import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DUST_AT, OPENING, SWAP_AT } from '../src/core/opening.js';
import { CUES, SCRIPT, VOICE, spoken, voiceOf } from '../src/core/opening-script.js';
import { VOICED } from '../src/core/voiced.js';
import { voiceKey } from '../src/core/voicekey.js';

// Every line Lisandra says aloud has its recording, in the voice of whichever of her you see (docs/VOICES.md). Change a
// line's words and this fails until it's recorded again.
const lines = [
  ...Object.entries(SCRIPT).flatMap(([stage, ls]) => ls.map((l) => [Number(stage), l])),
  ...Object.values(CUES).map((l) => [OPENING.ESCORT, l]),
].filter(([, l]) => spoken(l));

// Her recordings aren't played at present (docs/VOICES.md), and the opening was cut and re-written after they were made
// (November 2026): the lines written since are listed here as still to record, not failed. When the recordings come back,
// this is a failure again: take the todo off.
test('every line she says aloud is recorded, and its file is there', { todo: 'her opening lines since the cut are not recorded yet, and recordings are not played' }, () => {
  const missing = [];
  for (const [stage, l] of lines) {
    const voice = voiceOf(stage, l), key = voiceKey(spoken(l));
    const listed = (VOICED[voice] || '').split(' ').includes(key);
    if (!listed || !fs.existsSync(new URL(`../assets/voice/${voice}/${key}.mp3`, import.meta.url))) missing.push(`${voice}: ${spoken(l)}`);
  }
  assert.deepEqual(missing, []);
});

test('the glamour breaks in her voice too: young before the flash and from the dust on, old between', () => {
  // Test the actual transition on either side of each change of form, independent of the wording.
  const wake = SCRIPT[OPENING.WAKE], fall = SCRIPT[OPENING.COLLAPSE];
  for (const l of wake) assert.equal(voiceOf(OPENING.WAKE, l), l.at < SWAP_AT ? VOICE.pretty : VOICE.witch, l.text);
  for (const l of fall) assert.equal(voiceOf(OPENING.COLLAPSE, l), l.at < DUST_AT ? VOICE.witch : VOICE.pretty, l.text);
  assert.ok(wake.some(l => l.at < SWAP_AT) && wake.some(l => l.at > SWAP_AT));
  assert.ok(fall.some(l => l.at < DUST_AT) && fall.some(l => l.at > DUST_AT));
  assert.equal(voiceOf(OPENING.LEAVE, CUES.tunnel), VOICE.witch);
  assert.equal(voiceOf(OPENING.ESCORT, CUES.woods), VOICE.pretty);
});

test('no line asks a recording to say the name you type', () => {
  for (const [, l] of lines) assert.ok(!spoken(l).includes('{name}'), spoken(l));
});

// Her lines in Bellmourn (src/folk/lines/lisandra.js), in both voices: which of her you hear is the hour's (src/ui/folk.js speak).
test('every line she says in Bellmourn is recorded, in both her voices', async () => {
  const { folkTakes } = await import('../tools/voice/folk.mjs');
  const missing = [];
  for (const t of folkTakes()) {
    for (const l of t.lines) {
      const listed = (VOICED[t.voice] || '').split(' ').includes(l.key);
      if (!listed || !fs.existsSync(new URL(`../assets/voice/${t.voice}/${l.key}.mp3`, import.meta.url))) missing.push(`${t.voice}: ${l.spoken}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('a line with your name in it is said without it', async () => {
  const { unnamed } = await import('../src/core/voicekey.js');
  assert.equal(unnamed('Still here? I can count, {name}. That’s not all of them.'), 'Still here? I can count. That’s not all of them.');
  assert.equal(unnamed('{name}, wait.'), 'wait.');
  assert.equal(unnamed('Go on, {name}!'), 'Go on!');
});
