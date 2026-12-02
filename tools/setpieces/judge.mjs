// What the numbers from tools/setpieces/play.mjs say about each set piece: is it any good, as far as a machine can tell?
//
//   JSON=runs.json node tools/setpieces/play.mjs all 3
//   node tools/setpieces/judge.mjs runs.json [more.json ...]
//
// Nobody can measure fun. What can be measured is whether a fight has the things fights that are fun have, and every one
// of these is a way a fight has been found dull or unfair before:
//
//   fair      a player who knows the rule wins: 8 times in 10 or better
//   humane    so does one who sees everything half a second late: 6 in 10 or better
//   teeth     one who stands still and shoots dies, or ends under two fifths of a life
//   worth     knowing the rule is worth something: the player who doesn't takes a third longer, or half again the
//             hurt, or loses more often
//   no lock   and still finishes, one way or the other: never timed out
//   length    35 to 120 seconds for the one who knows (25 to 80 at levels 1 to 3): long enough for the rule to come
//             round three times, short enough to try again
//   tension   their life goes under 85% and not under 15%: touched, never a coin's toss
//   rhythm    something of the rule happens (a call) four to fourteen times a minute, and they're never more than
//             twelve seconds without hurting anything
//   payoff    the fight stands open (the gold ring) for a tenth to a half of it: the rule pays, and isn't the whole fight
//             (not asked of the five whose payoff is a death and not a window)
//
// It prints each set piece with what it passes and what it doesn't, and fails if any fails `fair`, `no lock` or `teeth`
// (the three that are broken, not merely dull). The rest are for whoever's tuning it.
import fs from 'node:fs';
import { SETPIECES } from '../../src/core/setpieces.js';
import { LAIRS, lairLevel } from '../../src/core/tripo-monsters.js';

const files = process.argv.slice(2);
if (!files.length) { console.log('node tools/setpieces/judge.mjs runs.json [...]'); process.exit(1); }
const runs = files.flatMap((f) => JSON.parse(fs.readFileSync(f, 'utf8')));
const med = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : NaN; };
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const pct = (v) => `${Math.round(v * 100)}%`;
// (A rule that never comes up isn't in passive calls like these: they're said once, of the place.)
const QUIET = new Set(['RULE', 'creak', 'flees', 'under', 'twice', 'two', 'last', 'walks', 'alone', 'comes']);

let broken = 0, dull = 0;
const rows = [];
for (const S of SETPIECES) {
  const mine = runs.filter((r) => r.key === S.key);
  if (!mine.length) continue;
  const of = (k) => mine.filter((r) => r.kind === k), K = of('knows'), N = of('naive'), L = of('slow'), St = of('still');
  const wins = (a) => (a.length ? a.filter((r) => r.end === 'won').length / a.length : NaN);
  const lvl = lairLevel(LAIRS.find((l) => l.key === S.lair));
  const kw = K.filter((r) => r.end === 'won'), secs = med((kw.length ? kw : K).map((r) => r.secs)), low = med(K.map((r) => r.low));
  const nSecs = med(N.map((r) => r.secs)), kDmg = mean(K.map((r) => r.dmg)), nDmg = mean(N.map((r) => r.dmg));
  const moments = mean(K.map((r) => Object.entries(r.calls).filter(([k]) => !QUIET.has(k)).reduce((n, [, v]) => n + v, 0) / Math.max(1, r.secs) * 60));
  const idle = med(K.map((r) => r.idle)), open = mean(K.map((r) => r.open / Math.max(1, r.secs)));
  const [lo, hi] = lvl <= 3 ? [25, 80] : [35, 120];
  const checks = {
    fair: [!K.length || wins(K) >= 0.8, `knows wins ${pct(wins(K))}`],
    humane: [!L.length || wins(L) >= 0.6, `slow wins ${pct(wins(L))}`],
    teeth: [!St.length || St.every((r) => r.end !== 'won' || r.low < 0.4), `still: ${St.map((r) => (r.end === 'won' ? `won at ${pct(r.low)}` : r.end)).join(', ')}`],
    worth: [!N.length || !K.length || nSecs >= secs * 1.33 || nDmg >= Math.max(kDmg * 1.5, kDmg + 0.15) || wins(N) <= wins(K) - 0.3, `naive ${nSecs.toFixed(0)} s, took ${pct(nDmg)}, wins ${pct(wins(N))}; knows ${secs.toFixed(0)} s, took ${pct(kDmg)}`],
    'no lock': [N.concat(K, L).every((r) => r.end !== 'timed out' && r.end !== 'nothing came' && r.end !== 'let go'), mine.filter((r) => /timed|nothing|let go/.test(r.end)).map((r) => `${r.kind}: ${r.end}`).join(', ') || 'all ended'],
    length: [!K.length || (secs >= lo && secs <= hi), `${secs.toFixed(0)} s (want ${lo} to ${hi})`],
    tension: [!K.length || (low <= 0.85 && low >= 0.15), `low ${pct(low)}`],
    rhythm: [!K.length || (moments >= 4 && moments <= 14 && idle <= 12), `${moments.toFixed(1)} calls a minute, ${idle.toFixed(0)} s idle at worst`],
    // (Five pay in a death, not a window: the light put out, the camp blown up, two lords in one breath, a body finished
    // where it lies, the ward run down. No gold ring's wanted of those.)
    payoff: [!K.length || ['first', 'lure', 'together', 'finish', 'switch'].includes(S.verb) || (open >= 0.1 && open <= 0.55), `open ${pct(open)} of it`],
  };
  const bad = Object.entries(checks).filter(([, v]) => !v[0]).map(([k]) => k);
  const isBroken = bad.some((k) => ['fair', 'no lock', 'teeth'].includes(k));
  if (isBroken) broken++; else if (bad.length) dull++;
  rows.push({ S, lvl, checks, bad, isBroken });
}
for (const { S, lvl, checks, bad, isBroken } of rows) {
  console.log(`\n${isBroken ? 'BROKEN' : bad.length ? 'weak  ' : 'good  '} ${S.name} (${S.key}, level ${lvl}, ${S.verb})${bad.length ? `: fails ${bad.join(', ')}` : ''}`);
  for (const [k, [ok, why]] of Object.entries(checks)) console.log(`   ${ok ? 'ok ' : 'NO '} ${k.padEnd(8)} ${why}`);
}
console.log(`\n${rows.length} judged: ${rows.length - broken - dull} good, ${dull} weak, ${broken} broken.`);
process.exit(broken ? 1 : 0);
