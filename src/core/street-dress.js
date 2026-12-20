// Small fittings shared by the full and lean village. Keep the same
// footprint as the decorative stalls, separate from collision and doors.
import { STREET_PIECES } from './scenery.js';
import { terrainHeight } from './terrain.js';

const stonework = new Set(['sundial','targets','pledge','gargoyle','cresset','bellpost','dovecote']);
const shade = new Set(['apiary','flowers','loom','cooper','tannery']);
const decor = { collide: false };

export const streetLift = id => stonework.has(id) ? .43 : shade.has(id) ? .085 : -.05;

export function dressStreets(K) {
  // A simulation-only build still needs the six votive flames in order.
  // The kit skips their geometry when no mesh was requested.
  for (const [id, x, z, size, face] of STREET_PIECES) {
    const y = terrainHeight(x,z);
    const cs = Math.cos(face), sn = Math.sin(face);
    const at = (u, h, v) => [x + u*cs + v*sn, y + h, z - u*sn + v*cs];
    const box = (mat, u, h, v, w, height, depth) =>
      K.box(mat, ...at(u,h,v), w, height, depth, face, decor);
    if (stonework.has(id)) {
      const r = size * (id === 'dovecote' || id === 'bellpost' ? .25 : .48);
      const stone = x > 10700 ? 'dark:stone' : 'stone';
      K.drum(stone, x,y-.22,z, r,.39,8, decor);
      K.drum('gold', x,y+.17,z, r*.93,.045,8, decor);
      K.drum(stone, x,y+.215,z, r*.90,.22,8, { ...decor, lid: 'pale:stone' });
      if (id === 'cresset' || id === 'gargoyle' || id === 'pledge') {
        // Twin votives still have their stone supports while the sculpture loads.
        for (const side of [-1,1]) {
          const u = side*r*.74, v = r*.37;
          const [a,b,c] = at(u,.43,v);
          K.drum(stone, a,b,c, .19,1.45,6, { ...decor, r2: .13 });
          K.drum('gold', a,b+1.45,c, .17,.28,6, { ...decor, r2:.36 });
          K.cone('blood:flame', a,b+1.73,c, .25,.48,6);
          (K.fires ||= []).push({ delve:'phobos', kind:'flame', hue:'dark:flame',
            x:a, y:b+1.73, z:c, w:.52, h:1.07, ember:0, seed:side*.25+.5 });
        }
      }
    } else if (shade.has(id)) {
      // A striped, slightly pitched canvas. The valance follows the front
      // edge so the goods stay visible from the street.
      const cloth = id === 'loom' ? 'cloth_oat' : 'cloth_red';
      const width = Math.max(1.38, size*.58), top = size + .69;
      box('wood',0,-.12,0,width,.21,width*.83);
      for (const side of [-1,1]) {
        const u = side*(width-.07);
        box('wood',u,.08,-.69,.073,top,.073);
        box('wood',u,top-.23,0,.068,.13,1.28);
        box('gold',u,top-.46,-.69,.097,.09,.097);
      }
      box('wood',0,top-.12,-.75,width+.17,.12,.083);
      for (let i=-4;i<=4;i++) {
        const step = (width+.22)/4.5, a = step*(i-.5), b = a+step;
        const mat = i%2 ? cloth : id === 'loom' ? 'cloth_red' : 'cloth_oat';
        K.quad(mat,at(a,top+.31,-1.22),at(a,top-.1,1.28),
          at(b,top-.1,1.28),at(b,top+.31,-1.22));
        box(mat,step*i,top-.33-.05*(i%2),1.28,step*.495,.235+.05*(i%2),.018);
      }
    }
  }
}
