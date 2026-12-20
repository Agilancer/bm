// Local stonework and navigation lamps share the static shell. No new
// blocking volumes, moving parts, particles or independent draw calls.
import { BOSSES, caveFloorY, caveRoofY, caveRoom, roomOf } from './dungeon.js';
import { bar } from './delve-build.js';
import { ROOM_PIECES } from './scenery.js';
import { ACCENTS } from './scenery-accents.js';

const tau = Math.PI * 2, stone = 'dark:stone', brass = 'gold';
const sides = [-1, 1];
const drum = (K, mat, [x, y, z], radius, h, r2 = radius, n = 8) =>
  K.drum(mat, x, y, z, radius, h, n, { collide: false, r2, lid: mat });

function setting(K, d, x, z, size, face) {
  const y = caveFloorY(x, z);
  const [type, , gem] = ACCENTS[d.key];
  const s = Math.sin(face), c = Math.cos(face);
  const h = Math.min(size * 1.23, caveRoofY(x, z) - y - .25);
  const at = (u, v, back = .32) => [x + (u*c - back*s)*size, y + v*h, z - (u*s + back*c)*size];
  const line = (material, u, v, a, b, thickness, end = thickness) =>
    bar(K, material, at(u,v), at(a,b), size * thickness, size * end);
  // In the wet caverns the broad foot also covers undulations in the rock.
  const mat = type === 'mine' || type === 'stage' ? 'wood' : stone;
  drum(K, mat, [x,y-.16,z], size*.49, .3, size*.46, 10);
  drum(K, type === 'shard' ? 'ice' : 'pale:stone', [x,y+.14,z], size*.47, .065, size*.47, 10);
  if (type === 'dial' || type === 'tide' || type === 'web') {
    const n = type === 'web' ? 8 : 16;
    const spoke = (a,r) => [Math.sin(a)*r, .52+Math.cos(a)*r*.88];
    for (let k=0; k<n; k++) {
      const a = tau*k/n;
      line(type === 'web' ? 'iron' : brass, ...spoke(a,.49), ...spoke(a+tau/n,.49), .016);
      if (type === 'web') line('iron', ...spoke(a,.49), ...spoke(a+.18,.13), .012);
      else if (type === 'dial') line(k%4 ? 'iron' : gem, ...spoke(a,.44), ...spoke(a,.52), .013);
      else if (!(k%2)) line('iron', ...spoke(a,.49), ...spoke(a,.35), .026);
    }
  } else if (type === 'fan' || type === 'shard' || type === 'bloom') {
    for (let i=-3; i<=3; i++) {
      const u = i*.157, high = .95 - .085*Math.abs(i) + .08*(i%2 === 0);
      if (type === 'bloom') {
        line('wood', u*.57, 0, u, high-.12, .028, .019);
        drum(K, gem, at(u,high-.14), size*.085, size*.065, size*.024, 6);
      } else if (type === 'shard') {
        line(i%2 ? 'ice' : gem, u*.6, .05, u, high, .08, .002);
      } else {
        line('pale:stone', u*.45, .05, u, high, .041, .003);
        line(brass, u*.8, high*.7, u, high-.04, .018, .012);
      }
    }
  } else {
    for (const side of sides) {
      const u = side*.43, top = type === 'lancet' ? .65 : .91;
      line(mat, u, .02, u, top, .046, .035);
      line(mat, u, top, 0, .985, .039);
      line(brass, u*.89, top, 0, .94, .012);
      if (type === 'mine') line('wood', u, .64, u*.42, .94, .034);
      if (type === 'stage' || type === 'standard') {
        line('cloth_red', u, .88, u*.89, .49, .078, .046);
        line('cloth_red', u*.89, .49, u, .09, .046, .089);
      }
      for (const v of [.08, top-.04]) drum(K, brass, at(u,v), size*.071, .12);
    }
  }
}

// Four boss halls open straight onto broad rectangular galleries instead
// of tunnel paths. The coordinates straddle each threshold.
const thresholds = {
  charnelruns: [[107,-209.35], [107,-202.65]],
  highconduits: [[125,-239.35], [125,-232.65]],
  lowerward: [[-4.3,-27], [4.3,-27]],
  middleward: [[-49,-60.35], [-49,-55.65]],
};

// Short lamps stand beside passages. The double brass band and taller
// crystal mark a boss approach even when only one jamb has enough space.
export function guideLights(d) {
  const out = [], bosses = BOSSES.filter(b => b.delve === d.key).map(b => b.room);
  const add = (x,z,boss) => {
    const y = caveFloorY(x,z);
    if (caveRoom(x,z)<.14 || caveRoofY(x,z)-y<3.05 || out.some(g=>Math.hypot(g.x-x,g.z-z)<2)) return;
    if (d.props.some(p=>Math.hypot(d.x+p.x-x,d.z+p.z-z)<(p.r||.7)+.4)) return;
    out.push({ x, y, z, boss });
  };
  for (const [u,v] of thresholds[d.key] || []) add(d.x+u,d.z+v,true);
  const endRoom = ([x,z]) => d.rooms.find(r => r.hx
    ? Math.abs(x-r.x) < r.hx+.4 && Math.abs(z-r.z) < r.hz+.4
    : Math.hypot(x-r.x,z-r.z) < r.r+.4);
  for (const t of d.tunnels) {
    if (t.niche || t.dead || t.dark || t.secret || t.drain) continue;
    const a = endRoom(t.pts[0]), b = endRoom(t.pts.at(-1));
    if (!a || !b || a === b || a.dark || b.dark) continue;
    for (const reverse of [false,true]) {
      const path = reverse ? t.pts.slice().reverse() : t.pts;
      const boss = bosses.includes((reverse ? a : b).id);
      const from = reverse ? b : a;
      // Follow bends until the tunnel has left the room. Its first
      // segment often ends several metres inside the chamber.
      for (let i=1; i<path.length; i++) {
        const [px,pz] = path[i-1], [qx,qz] = path[i];
        const len = Math.hypot(qx-px,qz-pz);
        if (len < .1) continue;
        const inside = (x,z) => from.hx
          ? Math.abs(x-from.x)<from.hx && Math.abs(z-from.z)<from.hz
          : Math.hypot(x-from.x,z-from.z)<from.r;
        if (inside(qx,qz)) continue;
        const dx=(qx-px)/len, dz=(qz-pz)/len;
        let k=0;
        while (k<len && inside(px+dx*k,pz+dz*k)) k+=.5;
        const u=px+dx*k, v=pz+dz*k;
        for (const sign of boss ? sides : [1]) {
          const x=d.x+u+dz*(t.w-.45)*sign, z=d.z+v-dx*(t.w-.45)*sign;
          add(x,z,boss);
        }
        break;
      }
    }
  }
  return out;
}

export function dressVistas(K, d) {
  const accent = ACCENTS[d.key];
  if (!accent) return;
  for (const [room, , u,v,size,face] of ROOM_PIECES) {
    if (roomOf(room).delve === d) setting(K, d, d.x+u, d.z+v, size, face);
  }
  for (const {x,y,z,boss} of guideLights(d)) {
    const high = d.style === 'void' ? 1.4 : 2.15;
    drum(K, stone, [x,y-.16,z], .22, high+.16, .12, 5);
    drum(K, brass, [x,y+high,z], .17, .14, .27, 5);
    if (boss) drum(K, brass, [x,y+high-.24,z], .18, .10, .18, 5);
    drum(K, accent[2], [x,y+high+.14,z], .19, boss ? .65 : .36, .035, 5);
  }
}
