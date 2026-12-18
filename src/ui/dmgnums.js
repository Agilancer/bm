// What a spell took, as a number that leaps off whatever it struck: in the spell's own colour, bigger the harder it bit,
// gone in under a second. A held spell's bites on the same body within a moment are one number that counts up, not a
// fountain of small ones. Yours only (EV.SPELL_HIT, src/sim/casting.js hurt): the other Tessariels' blows show none.
//
// A blow that stands out (it shattered a brittle freeze, or took a third of its life or the last of it: flag 8) is a pale
// gold-white and pops larger, .crit; one that set off a reaction (REACT in src/sim/casting.js: the low bits of the flag) is
// that and says which, .react. Numbers fan out: each new one drifts the other way from the last, and those that start on the
// same spot in the same frame stand one over another, so a volley's don't land on top of each other. (On Velscour's ground
// the stand-out ones glow steel-white, not gold: src/core/velscour-ground.js.)
import { ELEM_LIGHT } from '../sim/spells.js';
import { velscourGround } from '../core/velscour-ground.js';

const MOST = 28, LIFE = 0.95, JOIN = 0.45, JOIN_R = 1.1;
// What each reaction's called over its number (by REACT: 1 Thermal Shock, 2 Superconduct, 3 Detonate).
export const REACT_NAMES = ['', 'Thermal Shock', 'Superconduct', 'Detonate'];
const STACK = 16;   // pixels between numbers started on one spot in one frame
const CSS = `
#dmgNums { position: fixed; inset: 0; pointer-events: none; z-index: 3; overflow: hidden; }
#dmgNums b { position: absolute; left: 0; top: 0; margin: -0.6em 0 0 -2em; width: 4em; text-align: center; font: 800 25px/1.2 Cinzel, 'Trajan Pro', Georgia, serif;
  letter-spacing: .02em; -webkit-text-stroke: 2px #0a0705; paint-order: stroke fill; text-shadow: 0 2px 3px #000, 0 0 9px rgba(0, 0, 0, .9); will-change: transform, opacity; opacity: 0; }
#dmgNums b.big { font-size: 36px; }
#dmgNums b.crit, #dmgNums b.react { color: #fff4d6 !important; text-shadow: 0 2px 3px #000, 0 0 10px rgba(255, 214, 140, .85), 0 0 22px rgba(255, 190, 90, .45); }
#dmgNums b.plain.crit, #dmgNums b.plain.react { color: #f1f3f5 !important; text-shadow: 0 2px 3px #000, 0 0 10px rgba(214, 222, 230, .8), 0 0 22px rgba(190, 200, 212, .4); }
#dmgNums b small { display: block; font: 700 12px/1 Cinzel, 'Trajan Pro', Georgia, serif; letter-spacing: .08em; text-transform: uppercase; -webkit-text-stroke: 1px #0a0705; }
#dmgNums b small:empty { display: none; }
body.cinematic #dmgNums, body.paused #dmgNums { display: none; }
#dmgNums b:not(.on) { display: none; }
body.touch #dmgNums b { will-change: auto; }
`;
// (A number that isn't showing isn't in the page, and on a phone none holds a layer of the GPU's for good: src/ui/critterwords.js.)
const rgb = (e) => { const c = ELEM_LIGHT[e] || [1, 1, 1], f = (v) => Math.round(255 * Math.min(1, 0.5 + v * 0.6)); return `rgb(${f(c[0])},${f(c[1])},${f(c[2])})`; };

/** Which way, and how far in pixels, the n-th number drifts across as it rises: each the other way from the last. */
export const driftOf = (n) => (n % 2 ? 1 : -1) * (30 + ((n * 37) % 41));

export class DmgNums {
  // o: { renderer (its frameData: the view and projection) }
  constructor(o) {
    this.o = o;
    const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
    this.layer = document.createElement('div'); this.layer.id = 'dmgNums';
    document.body.append(this.layer);
    this.nums = [];
    for (let i = 0; i < MOST; i++) {
      const el = document.createElement('b'), num = document.createElement('span'), tag = document.createElement('small');
      el.append(num, tag); this.layer.append(el);
      this.nums.push({ el, num, tag, t: LIFE, x: 0, y: 0, z: 0, v: 0, e: -1, cls: '', sx: 0, dy: 0, text: '', react: 0, crit: false, plain: false });
    }
    this.next = 0;
    this.spawned = 0;
  }

  /** v of damage by element e, at (x, y, z). `most`: what counts as a heavy blow here (a fifth of your level's Firebolt).
   * flags: the hit's (EV.SPELL_HIT's last): its low bits a reaction, 8 a blow that stands out. */
  add(x, y, z, v, e, most = 60, flags = 0) {
    if (!(v >= 0.5)) return;
    const react = flags & 7, crit = (flags & 8) !== 0;
    // (A reaction is a number of its own, never joined to the count of what set it off.)
    let n = react ? null : this.nums.find((q) => q.t < JOIN && q.e === e && !q.react && Math.hypot(q.x - x, q.y - y, q.z - z) < JOIN_R);
    if (n) { n.v += v; n.t = Math.min(n.t, 0.08); n.crit ||= crit; }
    else {
      // (Over the life bar above its head, not on it; how many others started on this spot this frame stacks it over them.)
      let stack = 0;
      for (const q of this.nums) if (q.t === 0 && Math.hypot(q.x - x, q.y - (y + 0.95), q.z - z) < JOIN_R) stack++;
      n = this.nums[this.next]; this.next = (this.next + 1) % MOST;
      Object.assign(n, { t: 0, x, y: y + 0.95, z, v, e, react, crit, plain: velscourGround(x, z), sx: driftOf(this.spawned++), dy: -stack * STACK });
      n.el.style.color = rgb(e);
      const name = REACT_NAMES[react] || '';
      if (n.tag.textContent !== name) n.tag.textContent = name;
    }
    const cls = `${n.v >= most ? 'big' : ''}${n.react ? ' react' : n.crit ? ' crit' : ''}${n.plain && (n.react || n.crit) ? ' plain' : ''}`;
    if (cls !== n.cls) { n.cls = cls; n.el.className = cls; n.on = false; }
    const text = String(Math.round(n.v));
    if (text !== n.text) { n.text = text; n.num.textContent = text; }
  }

  update(dt, active) {
    const m = this.o.renderer.frameData, W = innerWidth, Ht = innerHeight;
    for (const n of this.nums) {
      if (n.t >= LIFE) continue;
      n.t += dt;
      let op = 0;
      if (n.t < LIFE && m && active) {
        const cx = m[0] * n.x + m[4] * n.y + m[8] * n.z + m[12], cy = m[1] * n.x + m[5] * n.y + m[9] * n.z + m[13], cw = m[3] * n.x + m[7] * n.y + m[11] * n.z + m[15];
        if (cw > 0.1) {
          // (A blow that stands out pops a seventh again as large.)
          const k = n.t / LIFE, pop = (n.t < 0.09 ? 0.6 + n.t / 0.09 * 0.75 : 1.35 - Math.min(1, (n.t - 0.09) / 0.12) * 0.35) * (n.crit || n.react ? 1.15 : 1);
          const sx = (cx / cw * 0.5 + 0.5) * W + n.sx * k, sy = (0.5 - cy / cw * 0.5) * Ht + n.dy - 58 * (1 - (1 - k) ** 2) + 26 * k * k;
          n.el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) scale(${(pop * Math.max(0.7, Math.min(1.2, 8 / cw))).toFixed(3)})`;
          op = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
        }
      }
      n.el.style.opacity = op.toFixed(2);
      if (n.on !== op > 0) { n.on = op > 0; n.el.classList.toggle('on', n.on); }
    }
  }
}
