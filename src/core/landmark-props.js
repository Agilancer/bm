// Positions for individual props, in metres. Ground scenery lives at the
// edges of paths, like the small non-blocking props in the streamed city.
import { terrainHeight } from './terrain.js';

const half = Math.PI / 2;
export function landmarkProps() {
  const places = [];
  const outside = (id, x, z, size, yaw = 0, y = terrainHeight(x, z) - .04) => places.push({ id, x, y, z, size, yaw });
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

  return places;
}
