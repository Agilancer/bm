import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BOSSES } from '../src/core/dungeon.js';
import { withVariants } from '../src/core/tripo-monsters.js';
import { prepareRig } from '../src/sim/tripo.js';
import { FIGHTS } from '../src/sim/delve-fights.js';

const file = name => readFileSync(new URL('../assets/monsters/tripo/' + name, import.meta.url));
const roster = withVariants(JSON.parse(file('roster.json')));
const palettes = JSON.parse(file('palettes.json'));

for (const [key, src] of [['drownedabbot', 'drowned_abbot'], ['lamplighter', 'lamplighter']]) {
  test(key + ' loads its own mesh with the moves used by the encounter', () => {
    const boss = BOSSES.find(b => b.key === key), id = boss.models[0], meta = roster[id];
    assert.equal(meta.src, src);
    for (const name of boss.pal) assert.ok(palettes[name], name);
    const b = file(src + '.glb');
    assert.equal(b.byteLength, meta.bytes);
    const rig = prepareRig(id, meta, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    const attacks = Object.values(FIGHTS[key].moves).map(m => m.clip);
    for (const clip of ['idle', 'run', 'walk', 'death', ...attacks]) assert.ok(rig.clips[clip]?.dur > 0, clip);
  });
}
