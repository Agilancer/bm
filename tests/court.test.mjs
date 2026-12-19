import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BOSSES } from '../src/core/dungeon.js';
import { withVariants } from '../src/core/tripo-monsters.js';
import { prepareRig } from '../src/sim/tripo.js';
import { FIGHTS } from '../src/sim/delve-fights.js';

const file = name => readFileSync(new URL('../assets/monsters/tripo/' + name, import.meta.url));
const roster = withVariants(JSON.parse(file('roster.json')));
const cast = BOSSES.flatMap(boss => boss.models.map(id => ({ boss, id })))
  .filter(({ id }) => roster[id]?.src?.startsWith('court_'));

test('every new court role has its own model and a fallback for older installations', () => {
  assert.equal(cast.length, 28);
  assert.equal(new Set(cast.map(({ id }) => roster[id].src)).size, cast.length);
  const older = withVariants(Object.fromEntries(Object.entries(JSON.parse(file('roster.json'))).filter(([k]) => !k.startsWith('court_'))));
  for (const { id } of cast) assert.equal(older[id].src, roster[id].alt, id);
});

for (const { boss, id } of cast) test(id + ' has the clips used by its encounter', () => {
  const meta = roster[id], b = file(meta.src + '.glb');
  assert.equal(b.byteLength, meta.bytes);
  assert.ok(meta.bytes < 3000000);
  const rig = prepareRig(id, meta, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  const attacks = Object.values(FIGHTS[boss.key].moves).map(m => m.clip).filter(Boolean);
  for (const clip of ['idle', 'run', 'walk', 'death', ...attacks])
    assert.ok(rig.clips[clip]?.dur > 0, id + ' lacks ' + clip);
});
