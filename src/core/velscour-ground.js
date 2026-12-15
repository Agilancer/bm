// Velscour's ground, where nothing of Tessariel's colours goes (CLAUDE.md, the V and T rule): his church and all that's
// under it (CHURCH_BOUNDS), and the east past EAST_FROM (City State Phobos, Castle Velscour and the delves under them),
// short of the Elder Gods' rift far to the south, which is no one's. What lights up for you there (a level's gold ring, a
// staff's cool mote, the edge of the view on a perfect guard, a rare thing's pillar) is a plain pale light instead.
import { CHURCH_BOUNDS as B } from './church.js';
import { EAST_FROM } from './east.js';

const RIFT_Z = 3000;
export const velscourGround = (x, z) => (x > B.x0 && x < B.x1 && z > B.z0 && z < B.z1) || (x > EAST_FROM && z < RIFT_Z);
