// Positions for individual props, in metres. Ground scenery lives at the
// edges of paths, like the small non-blocking props in the streamed city.
import { ROAD_PIECES, ROOM_PIECES, STREET_PIECES } from './scenery.js';
import { streetLift } from './street-dress.js';
import { ACCENTS } from './scenery-accents.js';
import { caveFloorY, roomOf } from './dungeon.js';
import { terrainHeight } from './terrain.js';

const half = Math.PI / 2;
export function landmarkProps() {
  const places = [];
  const outside = (id, x, z, size, yaw = 0, y = terrainHeight(x, z) - .04) => places.push({ id, x, y, z, size, yaw });
  const inside = (room, id, dx, dz, lift, size, yaw = 0) => {
    const r = roomOf(room), d = r.delve;
    places.push({ id, room, x: d.x + r.x + dx, y: d.y + r.y + lift, z: d.z + r.z + dz, size, yaw, range: 55 });
  };

  // The western quay, upstream of the sluice. The wreck sits in the water.
  outside('wreck', 9922, 337, 7.8, -.42, 54.1);
  outside('crane', 9913, 334, 5.6, half);
  outside('anchor', 9913, 341, 2.3, -.35, 58.18);
  outside('fish', 9909, 329, 2.7, .12);
  outside('trap', 9912.6, 330, 1.9, .84, 58.25);
  outside('buoy', 9919.6, 342, 3.1, .1, 54.42);

  // Inner ring of Chainmarket. The old stalls start at radius 13.
  for (const [i, id, size] of [[0, 'stall', 4.1], [1, 'scale', 1.9], [2, 'cart', 3.2],
    [3, 'butcher', 3.5], [4, 'urns', 2.3], [5, 'fruit', 2.7]]) {
    const a = (i + .5) * Math.PI / 3;
    outside(id, 9834 + 10.1 * Math.sin(a), -114 + 10.1 * Math.cos(a), size, id === 'fruit' ? a - half : a);
  }

  // Ruined sanctuary in the Cinder Quarter.
  outside('shrine', 9631, -464, 5.4, 0);
  outside('font', 9641, -456, 2.1, -.4);
  outside('candle', 9634, -468, 2.5);
  outside('relic', 9635, -460, 1.65, half);
  outside('idol', 9641, -473, 4.5, .9 + Math.PI);
  outside('altar', 9635, -464, 3.4, half);

  // Lower Ward, beside the armour racks and clear of the road.
  outside('ballista', 10825, 22, 6.2, -1.9);
  outside('ram', 10835, 21, 6.6, -1.4);
  outside('arrows', 10823, 26, 2.4, -1.3);
  outside('trophy', 10844, 26, 3.9, -1.9);
  outside('oil', 10839, 25, 2.6, .4);
  outside('mantlet', 10830, 19, 3, 1.85);

  // The high table stands on a half-metre dais. Leave the centre aisle
  // and the lanes of the table sweep open.
  inside('cm_hall', 'boar', -14, 2, 1.35, 2.2, half);
  inside('cm_hall', 'cake', 10, -7, .85, 1.1, -.3);
  inside('cm_hall', 'chalice', -14, .1, 1.35, .77);
  inside('cm_hall', 'stag', 5.5, 13.3, 5.2, 3.1, half);
  inside('cm_hall', 'throne', -18, 2, .5, 4, 0);
  inside('cm_hall', 'wine', 20, 11.7, 0, 3, half);

  inside('au_still', 'still', 11, -12, 0, 4.3, -1);
  inside('au_jars', 'tank', -9, 10, 0, 4.4, 2.1);
  inside('au_cold', 'table', 8, 7.8, 0, 3.2, .5);
  inside('au_cupboard', 'press', 2, 3.6, 0, 2, Math.PI);
  inside('au_still', 'orrery', -10.8, 12.7, 0, 3.7, 1.7);
  inside('au_jars', 'vials', 1, 8, .85, 1.14, Math.PI);
  // Most of the sculptures face +X. Broad displays and carts read best
  // from the long side. The heading in the layout points into the room.
  const turn = { oretruck: 0, bonecart: 0, portwinch: 0, roaster: 0, dogcage: 0, starscope: 0, lectern: 0, voltaic: 0, arclamp: 0,
    beasttrap: 0, reliquary: 0, diffgear: .85, apiary: 0, loom: 0, cooper: 0, flowers: 0,
    tannery: -2.65, coach: 0, haywain: 0, reedboat: 0, gargoyle: -1.1, siegebeast: -.83, pledge: -1.24 };
  const facing = (id, heading) => heading + (turn[id] ?? -half);
  for (const [room, id, u, v, size, face] of ROOM_PIECES) {
    const d = roomOf(room).delve, x = d.x + u, z = d.z + v;
    places.push({ room, id, x, z, size, face, y: caveFloorY(x,z) + .2, yaw: facing(id,face),
      light: ACCENTS[d.key][1], range: 65 });
  }
  for (const [id, x, z, size, face] of STREET_PIECES) {
    places.push({ id, x, z, size, face, y: terrainHeight(x,z) + streetLift(id), yaw: facing(id,face),
      light: id === 'cresset' ? [1,.41,.14] : [1,.76,.52], range: 88 });
  }
  for (const [country, id, size, verges] of ROAD_PIECES) {
    for (const [x,z,face,sink] of verges) {
      places.push({ id, x, z, country, size, yaw: facing(id,face), y: terrainHeight(x,z) - sink });
    }
  }
  return places;
}
