// Ceiling ornaments mark each threshold, with smaller repeats on the journey.
// Built into the existing room mesh. Nothing to tick, collide with or stream separately.
import { caveFloorY, caveRoofY, caveRoom } from './dungeon.js';
import { bar } from './delve-build.js';

const sides = [-1, 1], tau = Math.PI * 2;
const bone = 'pale:stone', brass = 'gold', iron = 'iron', blue = 'frost:flame', red = 'blood:flame';
const designs = {
  warrens({ beam, tooth, gem }) {
    // The pack's trophies on a bent yoke.
    for (const s of sides) {
      beam('wood', 0, .25, s * 1.32, .54, .14);
      for (let i = 0; i < 3; i++) tooth(bone, s * (.3 + i * .39), .32 + i * .08, .21, 1.07 - .17 * i);
    }
    gem(red, 0, .26, .2);
  },
  blackvigil({ beam, lens, gem }) {
    lens(brass, 0, 0, 1.1, .56);
    for (const s of sides) beam(iron, s * .82, .33, s * 1.38, .84, .14, .02);
    gem(red, 0, 0, .48);
  },
  deeps({ beam, tooth }) {
    for (let i = -3; i <= 3; i++) {
      const x = i * .39, y = .66 - Math.abs(i) * .12;
      beam('ice', 0, .72, x, y, .085);
      tooth(i % 2 ? 'ice' : blue, x, y, .2, 1.55 - Math.abs(i) * .31);
    }
  },
  vaults({ beam, ring }) {
    ring(brass, 0, .66, .23);
    beam(iron, 0, .49, 0, -.74, .11);
    beam('mire:flame', -.65, .32, .65, .32, .05);
    for (const s of sides) {
      beam(brass, 0, -.78, s * .8, -.38, .095);
      beam(brass, s * .8, -.38, s * 1.06, .06, .15, .01);
    }
  },
  sporehold({ beam, cup }) {
    for (const i of [-1, 0, 1]) {
      const y = i ? .13 : -.46, r = i ? .49 : .65, x = i * .89;
      beam('cloth_oat', i * .24, .8, x, y, .05, .12);
      cup('fruit', x, y, r, r * .43, .11);
      cup('pale:cloth_oat', x, y - .12, r * .3, .1, r);
      cup('spore:flame', x, y - .055, r, .06, r);
      for (const s of sides) beam('spore:flame', x + s * .23, y, x + s * .18, y - .41, .03, .008);
    }
  },
  playhouse({ beam, gem, lens }) {
    for (const s of sides) {
      const x = s * .57;
      lens(brass, x, .07, .52, .76);
      for (const i of sides) {
        gem('pale:flame', x + i * .18, .27, .09);
        beam('cloth_red', x, -.2 - s * .1, x + i * .23, -.2 + s * .06, .06);
      }
    }
  },
  kingsbarrow({ beam, gem }) {
    for (const s of sides) {
      beam(brass, 0, .76, s * .49, .04, .115);
      beam(brass, s * .49, .04, s * 1.19, .54, .115);
      beam(brass, s * 1.19, .54, s * .82, -.56, .115);
      gem(red, s * .66, -.49, .14);
    }
    beam(brass, -.91, -.55, .91, -.55, .145);
    gem('pale:flame', 0, -.39, .22);
  },
  elder({ beam, ring, gem }) {
    // The suspended eye is circled by a broken halo and a chain of
    // satellites. Leave a gap where the wings cross it.
    for (let k = 0; k < 20; k++) {
      const a = k * tau / 20, b = a + tau / 20;
      if (Math.abs(Math.sin((a + b) / 2)) < .58) continue;
      beam(brass, 1.32 * Math.cos(a), 1.32 * Math.sin(a), 1.32 * Math.cos(b), 1.32 * Math.sin(b), .044);
      if (k % 2 === 0) gem('spore:flame', 1.32 * Math.cos(a), 1.32 * Math.sin(a), .085);
    }
    ring(brass, 0, 0, .63);
    gem('spore:flame', 0, 0, .33);
    for (const s of sides) {
      beam(brass, .49 * s, .26, 1.16 * s, .91, .12, .035);
      for (let i = 0; i < 4; i++) beam(i === 0 ? 'spore:flame' : 'ice', .58 * s, .32 - .22 * i, (1.66 - .19 * i) * s, .69 - i * .46, .12, .008);
    }
  },
  westdrains({ wheel, beam }) {
    wheel(0, 0, .76, 6, false);
    for (const s of sides) beam(iron, .73 * s, 0, 1.35 * s, 0, .15);
  },
  sloughmains({ cup, beam, gem }) {
    for (let i = -2; i <= 2; i++) {
      const x = i * .49, y = -.21 - .19 * Math.abs(i);
      cup('umber:stone', x, y, .19, .94 - y, .17);
      cup(brass, x, y, .23, .14, .23);
      gem('mire:flame', x, y - .19, .1);
    }
    beam(iron, -1.25, .5, 1.25, .5, .06);
  },
  charnelruns({ bell }) {
    bell(0, .75, 1.2);
    for (const s of sides) bell(s * .97, .75, .71);
  },
  highconduits({ lantern }) {
    lantern(0, 0, 1);
    for (const s of sides) lantern(.96 * s, .26, .6);
  },
  lowerward({ blade, ring }) {
    ring(brass, 0, 0, .68);
    for (const s of sides) blade(s * .89, -.8, -s * .89, .8);
  },
  middleward({ beam, cup }) {
    beam(brass, -1.28, .48, 1.28, .48, .07);
    beam(brass, 0, .84, 0, -.51, .09, .01);
    for (const s of sides) {
      for (const i of sides) beam(iron, s * .87, .47, s * .87 + i * .43, -.39, .024);
      cup(brass, s * .87, -.64, .13, .26, .48);
    }
  },
  ironbarracks({ beam, blade }) {
    for (let i = -2; i <= 2; i++) blade(i * .49, .83, i * .49, -.94 + .19 * Math.abs(i));
    beam(brass, -1.31, .26, 1.31, .26, .08);
  },
  highward({ beam, gem, ring }) {
    ring(brass, 0, 0, .54);
    gem('dark:flame', 0, 0, .36);
    for (let i = 0; i < 12; i++) {
      const a = tau * i / 12, x = Math.cos(a), y = Math.sin(a), r = i % 2 ? .79 : 1.05;
      beam(brass, x * .53, y * .53, x * r, y * r, .095, .01);
    }
  },
  deepstacks({ beam }) {
    for (const s of sides) {
      for (let i = 0; i < 6; i++) beam(i ? 'cloth_oat' : 'wood', 0, .18 * i - .67, s * 1.13, .18 * i - .36, .115);
      for (let i = 0; i < 3; i++) beam(brass, s * .2, .21 - i * .2, s * .92, .39 - i * .2, .021, .021, .15);
    }
    beam(red, 0, .58, 0, -.91, .06);
  },
  drownedarchive({ beam, ring }) {
    ring(brass, -.68, .37, .48);
    beam(brass, -.37, .09, 1.18, -.65, .086);
    for (const x of [.68, .98]) beam(blue, x, -.16 - x * .47, x + .17, .24 - x * .47, .095);
  },
  thousandportraits({ frame, gem, cup }) {
    frame(.78, .83, brass);
    gem(bone, 0, .23, .29);
    cup('cloth_red', 0, -.62, .57, .52, .19);
  },
  undercroft({ cup, gem }) {
    for (let i = -1; i <= 1; i++) {
      const x = i * .83, y = i ? -.36 : -.76;
      cup(brass, x, y + .47, .1, .37 - y, .11);
      cup(['mire:flame', 'spore:flame', red][i + 1], x, y, .33, .25, .4);
      cup('ice', x, y + .25, .4, .33, .11);
      gem(brass, x, y, .1);
    }
  },
  clockworks({ wheel }) {
    wheel(-.42, .02, .69, 10, true);
    wheel(.81, .34, .37, 7, true);
    wheel(.55, -.58, .31, 6, true);
  },
  menagerie({ frame, beam, gem }) {
    frame(.95, .76, iron);
    for (const i of [-2, -1, 0, 1, 2]) beam(iron, i * .32, .74, i * .32, -.74, .047);
    for (const s of sides) gem(red, .46 * s, .1, .14);
  },
  ossuary({ beam, gem, cup }) {
    for (const s of sides) {
      beam(bone, s * 1.12, .62, -s * 1.12, -.62, .095);
      for (const i of sides) gem(bone, s * 1.12, i * .62, .15);
      gem(red, s * .23, .15, .125, .5);
    }
    cup(bone, 0, -.61, .31, .72, .59);
    cup(bone, 0, .11, .59, .51, .35);
  },
  mirrors({ lens, beam }) {
    for (const i of [-1, 0, 1]) {
      const x = .81 * i, h = i ? .57 : .9;
      lens(brass, x, 0, .38, h);
      beam(blue, x, h * .8, x, -h * .8, .14, .04);
    }
  },
  redoubt({ beam, gem }) {
    for (const i of [-1, 0, 1]) {
      const x = i * .68;
      beam('wood', x, .72, x, -.87 + Math.abs(i) * .39, .32);
      beam('cloth_red', x, .52, x, -.63 + Math.abs(i) * .37, .22, .13, .24);
      gem(brass, x, .19, .1, .44);
    }
    beam(brass, -1.09, .69, 1.09, .69, .09);
  },
};

function ornament(K, d, { x, y, z, yaw, scale: k }) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const at = (u, v, w = 0) => [x + (u * c - w * s) * k, y + v * k, z + (u * s + w * c) * k];
  const beam = (mat, a, b, u, v, r, end = r, depth = 0) => bar(K, mat, at(a, b, depth), at(u, v, depth), r * k, end * k);
  const cup = (mat, u, v, r, h, r2, w = 0) => K.drum(mat, ...at(u, v, w), r * k, h * k, 8, { r2: k * r2, collide: false, lid: mat });
  function gem(mat, u, v, r, w = .14) {
    cup(mat, u, v - r, .01, r, r, w);
    cup(mat, u, v, r, r, .01, w);
  }
  function lens(mat, u, v, a, b) {
    for (let i = 0; i < 12; i++) {
      const t = tau * i / 12, e = t + tau / 12;
      beam(mat, u + a * Math.cos(t), v + b * Math.sin(t), u + a * Math.cos(e), v + b * Math.sin(e), .063);
    }
  }
  function wheel(u, v, r, n, teeth) {
    lens(teeth ? 'slate:flame' : brass, u, v, r, r);
    for (let i = 0; i < n; i++) {
      const a = i * tau / n, dx = Math.cos(a), dy = Math.sin(a);
      if (teeth) beam('slate:flame', u + r * dx, v + r * dy, u + (r + .18) * dx, v + (r + .18) * dy, .089);
      if (!teeth || !(i % 2)) beam(iron, u, v, u + r * dx, v + r * dy, .049);
    }
    gem(d.look.flame, u, v, .09);
  }
  function frame(a, b, mat) {
    for (const i of sides) {
      beam(mat, i * a, b, i * a, -b, .082);
      beam(mat, -a, i * b, a, i * b, .082);
    }
  }
  function bell(u, v, h) {
    cup(brass, u, v - .76 * h, .41 * h, .76 * h, .18 * h);
    cup(brass, u, v - .89 * h, .52 * h, .15 * h, .41 * h);
    cup('slate:flame', u, v - .84 * h, .511 * h, .034 * h, .49 * h);
    gem('spore:flame', u, v - h, .125 * h, 0);
  }
  function lantern(u, v, h) {
    gem('flame', u, v, .29 * h, 0);
    for (const i of sides) {
      cup(brass, u, v + i * .48 * h, .47 * h, .11 * h, .44 * h);
      beam(iron, u + i * .37 * h, v - .45 * h, u + i * .37 * h, v + .52 * h, .045);
    }
    cup(brass, u, v + .58 * h, .47 * h, .32 * h, .08 * h);
  }
  function blade(a, b, u, v) {
    const x = .73 * a + .27 * u, y = .73 * b + .27 * v, dx = .112 * (v - b), dy = .112 * (a - u);
    beam('wood', a, b, x, y, .058);
    beam(brass, x - dx, y - dy, x + dx, y + dy, .069);
    beam(bone, x, y, u, v, .13, .01);
  }
  const tooth = (mat, u, v, r, h) => cup(mat, u, v - h, .012, h, r);
  designs[d.key]({ beam, gem, lens, wheel, cup, tooth, frame, lantern, bell, blade, ring: (m, u, v, r) => lens(m, u, v, r, r) });
  if (d.style !== 'void') {
    for (const i of sides) {
      const [ax, ay, az] = at(i * .72, .78);
      bar(K, iron, [ax, ay, az], [ax, caveRoofY(ax, az) + .3, az], .035 * k);
      beam(brass, i * .72, .8, 0, .58, .047);
    }
    beam(iron, 0, .66, 0, .05, .064, .064, -.1);
  }
  K.fires.push({ delve: d.key, hue: d.look.flame, kind: 'glow', x, y, z, w: 3 * k, h: 3 * k, ember: 0, seed: 0 });
}

export function relicSites(d) {
  const sites = [];
  function add(x, z, yaw, size) {
    const floor = caveFloorY(x, z), height = caveRoofY(x, z) - floor;
    const k = Math.min(size, (height - 3.1) / 2.4);
    if (k < .52 || caveRoom(x, z) < 1.65 * k || sites.some(q => Math.hypot(x - q.x, z - q.z) < 18)) return;
    sites.push({ x, y: floor + 2.99 + 1.12 * k, z, yaw, scale: k });
  }
  // Hang on the near side of low door frames so the crossbeam can't hide the crest.
  const frame = d.props.find(p => p.kind === 'lintel' && Math.abs(p.x - d.entry.x) < 1 && Math.abs(p.z - d.entry.z + 4) < 1);
  const reach = frame ? d.entry.z - frame.z - .8 : d.key === 'playhouse' ? 4 : 5.35;
  add(d.x + d.entry.x + Math.sin(d.entry.yaw) * reach, d.z + d.entry.z + Math.cos(d.entry.yaw) * reach, -d.entry.yaw + Math.PI, d.style === 'void' ? 1.7 : frame ? .83 : 1.21);
  // Skip dead ends and short runs. Cross the path at right angles.
  for (const t of d.tunnels) {
    if (t.niche || t.dead || sites.length >= 4) continue;
    for (let i = 1; i < t.pts.length; i++) {
      const [a, b] = t.pts[i - 1], [u, v] = t.pts[i];
      if (Math.hypot(u - a, v - b) < 10) continue;
      const x = (u + a) / 2, z = (v + b) / 2;
      if (d.props.some(p => Math.hypot(x - p.x, z - p.z) < 2.5)) continue;
      add(d.x + x, d.z + z, Math.atan2(a - u, v - b), .76);
      break;
    }
  }
  return sites;
}

export function hangRelics(K, d) {
  if (designs[d.key]) for (const site of relicSites(d)) ornament(K, d, site);
}
