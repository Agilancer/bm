// The land's set pieces (src/core/setpieces.js, src/sim/setpieces.js): that each is whole, stands where it says, says what
// it means, and breaks nothing that was there. The fights themselves are played out by tools/setpieces/play.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SETPIECES, SET_LAIRS, SET_VARIANTS, setCalls } from '../src/core/setpieces.js';
import { LAIRS, LAIR_LEVEL, VARIANTS, lairFor, lairLevel, withVariants } from '../src/core/tripo-monsters.js';
import { WILD } from '../src/core/wilds.js';
import { countryAt } from '../src/core/lands.js';
import { townDist } from '../src/core/town.js';

const root = new URL('../', import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, root), 'utf8').replace(/\r\n/g, '\n');
const roster = withVariants(JSON.parse(read('assets/monsters/tripo/roster.json')));
const sim = read('src/sim/setpieces.js');
const fightSrc = (key) => { const i = sim.indexOf(`\n  ${key}: {`); assert.ok(i > 0, `${key} has no fight in src/sim/setpieces.js`); const j = sim.indexOf('\n  },\n', i); return sim.slice(i, j); };

test('twenty of them, each at a lair of its own that was there already', () => {
  assert.equal(SETPIECES.length, 20);
  assert.equal(new Set(SETPIECES.map((s) => s.key)).size, 20);
  assert.equal(new Set(SETPIECES.map((s) => s.lair)).size, 20);
  for (const S of SETPIECES) {
    const l = LAIRS.find((q) => q.key === S.lair);
    assert.ok(l, `${S.key}: no lair ${S.lair}`);
    assert.ok(l.set, `${S.key}: its lair isn't marked as a set piece`);
    assert.ok(LAIR_LEVEL[S.lair] > 0 || l.lvl > 0, `${S.key}: its lair has no level of its own`);
    assert.ok(SET_LAIRS[S.lair], `${S.key}: nothing in SET_LAIRS`);
    assert.ok(townDist(l.x, l.z) > 60, `${S.key}: in the town`);
  }
  assert.deepEqual(Object.keys(SET_LAIRS).sort(), SETPIECES.map((s) => s.lair).sort());
  assert.equal(LAIRS.filter((l) => l.set).length, 20);
});

test('no two ask the same thing of your hands', () => {
  const verbs = SETPIECES.map((s) => s.verb);
  assert.equal(new Set(verbs).size, verbs.length, `verbs repeat: ${verbs.join(', ')}`);
});

test('each has its fight, and every call the fight makes has its words', () => {
  for (const S of SETPIECES) {
    const src = fightSrc(S.key);
    for (const part of ['begin(T, F', 'step(T, F']) assert.ok(src.includes(part), `${S.key}: no ${part})`);
    const made = new Set([...src.matchAll(/T\.call\(F, ([^)]*?)(?:, [\d.a-z ?:]+)?\)/g)].flatMap((m) => [...m[1].matchAll(/'([a-z]+)'/g)].map((q) => q[1])));
    const have = new Set(setCalls(S));
    for (const c of made) assert.ok(have.has(c), `${S.key}: the fight calls '${c}', which has no words`);
    for (const c of have) assert.ok(made.has(c), `${S.key}: '${c}' has words and is never called`);
    // (A fight that isn't just its marks says what knowing the rule looks like, for the party and auto-play.)
    assert.ok(/\/\/ Not knowing:/.test(sim.slice(sim.lastIndexOf('\n\n', sim.indexOf(`\n  ${S.key}: {`)), sim.indexOf(`\n  ${S.key}: {`))), `${S.key}: its comment doesn't say what not knowing the rule costs`);
  }
});

test('the words: a rule in a sentence, a telling, calls short enough for the ticker; neither side named beside the other', () => {
  for (const S of SETPIECES) {
    assert.ok(S.name.length <= 30, `${S.key}: name`);
    assert.ok(S.rule.length >= 30 && S.rule.length <= 150, `${S.key}: rule is ${S.rule.length} long`);
    assert.ok(S.tell.length >= 30 && S.tell.length <= 150, `${S.key}: tell is ${S.tell.length} long`);
    assert.notEqual(S.tell, S.rule, `${S.key}: the telling is the rule again`);
    for (const [k, line] of Object.entries(S.calls)) {
      assert.ok(line.length >= 12 && line.length <= 78, `${S.key}.${k}: ${line.length} long`);
      assert.ok(/[.!]$/.test(line), `${S.key}.${k}: no full stop`);
    }
    for (const line of [S.name, S.rule, S.tell, ...Object.values(S.calls)]) {
      assert.ok(!(/velscour/i.test(line) && /tessariel/i.test(line)), `${S.key}: names both sides in one line`);
      assert.ok(!/—/.test(line), `${S.key}: a dash`);
    }
  }
});

test('who stands there: bodies the roster has, and enough of them for every quest that counts kills there', () => {
  for (const [id, v] of Object.entries(SET_VARIANTS)) {
    assert.ok(roster[v.src] || roster[v.alt], `${id}: no body ${v.src}`);
    assert.equal(VARIANTS[id], v, `${id} isn't among the variants`);
    assert.ok(roster[id]?.name === v.name, `${id} isn't in the roster by its name`);
    assert.ok(Object.values(SET_LAIRS).some((l) => (l.boss || []).concat(l.all || []).includes(id)), `${id} stands nowhere`);
  }
  const quests = fs.readdirSync(new URL('src/folk/regions/', root)).map((f) => read(`src/folk/regions/${f}`)).join('\n') + read('src/folk/land-quests.js');
  for (const S of SETPIECES) {
    const l = lairFor(LAIRS.find((q) => q.key === S.lair), roster);
    const n = l.all?.length ? l.all.length : (l.boss ? 1 : 0) + l.n;
    assert.ok(n >= 1, `${S.key}: nobody stands there`);
    for (const m of quests.matchAll(new RegExp(`kill: 'lair:${S.lair}'[^}]*?n: (\\d+)`, 'g'))) assert.ok(n >= +m[1], `${S.key}: a quest wants ${m[1]} killed at ${S.lair}, and ${n} stand there`);
  }
});

test("Velscour's own stand only in his country", () => {
  for (const S of SETPIECES) {
    const l = lairFor(LAIRS.find((q) => q.key === S.lair), roster), ids = (l.all || []).concat(l.boss || [], l.pick || []);
    if (ids.some((id) => /velscour/.test(roster[id]?.src || id))) assert.equal(countryAt(l.x, l.z), 'ashen', `${S.key}: his knights outside the Ashen Waste`);
  }
});

test('they cross to the page by codes of their own, and the page and auto-play know them', () => {
  assert.ok(WILD.SET_NEAR && WILD.SET_CALL && WILD.SET_DOWN);
  assert.equal(new Set(Object.values(WILD)).size, Object.values(WILD).length, 'two events share a code');
  const ui = read('src/ui/wilds.js');
  for (const c of ['SET_NEAR', 'SET_CALL', 'SET_DOWN']) assert.ok(ui.includes(`WILD.${c}`), `the page doesn't hear ${c}`);
  assert.ok(read('src/sim/perils.js').includes('sets?.order('), "a fight's order isn't posted with the perils");
  assert.ok(read('src/ui/autowarrens.js').includes('G0?.order'), "auto-play doesn't read a set piece's order");
  assert.ok(read('src/sim/hero.js').includes('sets?.order(h)'), "the party doesn't ask a set piece what it wants of them");
});

test('levels: spread from the first lair a new player meets to the far countries', () => {
  const lv = SETPIECES.map((S) => lairLevel(LAIRS.find((q) => q.key === S.lair))).sort((a, b) => a - b);
  assert.ok(lv[0] <= 2 && lv[lv.length - 1] >= 15, `levels ${lv.join(', ')}`);
  for (let i = 1; i < lv.length; i++) assert.ok(lv[i] - lv[i - 1] <= 3, `a gap in the levels: ${lv.join(', ')}`);
});
