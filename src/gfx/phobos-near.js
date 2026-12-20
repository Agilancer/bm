// Phobos near you. The city's ten thousand houses are in the land's one buffer as plain blocks (src/core/phobos-build.js
// houseFar), a group to each 100 m cell. A cell within NEAR of the eye is built again as it is from near (houseNear:
// hollow, gone into, with windows, lamps, chimneys and a little furniture), one cell a frame, into a buffer of its own;
// its blocks in the land's buffer are folded to a point while that's up, and put back when the eye's gone FAR from it.
// The same trick as a delve's rock, which is built when you go down it (renderer.js useUnder), a cell at a time.
//
// What stops a body is none of this: every house's walls are colliders from the start, the doorway left open.

// Its doors: each shut one's leaf is drawn with its house; opened, that's folded away (hideDoor) and the leaf's swung as a
// thing of its own (src/items/phobos-doors.js).

import { dropFile } from '../core/files.js';
import { buildPhobosCell, buildSites, unpackCell } from '../core/sites.js';
import { CASTLE_CELLS, CELL, cellOf, phobosHouses, towerCells, wallCells } from '../core/phobos-build.js';
import { cityTowers } from '../core/phobos-towers.js';
import { outCells } from '../core/outskirts-build.js';
import { CITY, CRAG } from '../core/east.js';
import { noteEvent } from '../core/lastrun.js';

const NEAR = 150, FAR = 230, KEEP = 30;   // metres to build a cell at, and to let it go at; how many are kept at most
// (A phone's: nearer, and fewer kept. A cell from near is 150,000 to 380,000 corners, 5 to 14 MB on the GPU, and thirty of
// them were 130 MB more than the land a phone already holds.)
// (Kept: more than are ever wanted at once, which is twelve at its distances, or they'd be built and let go in turn for good.)
// (Nearer again, and six kept, December 2026: an iPhone's browser closed the game as it came out of a seal outside the city,
// fourteen cells and the city's townsfolk and its lairs' monsters all coming in at once. Only those beyond `near` are ever let
// go for the count, so what's in reach is never built and let go in turn. Lighter still once a phone's closed it: the
// tier's phobosKeep, src/gfx/gpu.js lighten.)
const LEAN = { near: 75, far: 115, keep: 6 };
// (The builder's thread, with its copy of the city, ended once it's had nothing to do this long; started again when a cell's
// wanted. On a phone only: a PC has the memory, and the thread's first cell waits on it reading the city in.)
const IDLE_MS = 3000;

/** Every cell of the city with something in it to build from near. */
export function phobosCells() { return [...new Set([...phobosHouses().map((h) => h.cell), ...CASTLE_CELLS, ...towerCells(), ...wallCells(), ...cityTowers().map((t) => t.cell), ...outCells()])]; }

export class PhobosNear {
  constructor(renderer) {
    this.r = renderer;
    this.cells = new Map();       // cell -> { VB, IB, opaque, cut, x, z }
    // (The cells with houses in, and the crag's: src/core/phobos-build.js castleNear; and the towers', gone into.)
    // (Worked out with the land on its thread, where it was built there: src/core/sites.js adoptSites.)
    this.have = new Set(buildSites().phCells || phobosCells());
    this.count = 0;
    this.doors = new Map();       // door id -> { cell, VB, runs, hidden }
    const lean = !!renderer.tier.lean;
    this.radius = renderer.tier.phobosRadius;
    this.near = lean ? LEAN.near : NEAR; this.far = lean ? LEAN.far : FAR; this.keep = lean ? (renderer.tier.phobosKeep || LEAN.keep) : KEEP;
    // Cells are built on a thread of their own (src/core/sites.worker.js), one asked for at a time, and put up when they
    // come back: built here each was a tenth to a fifth of a second's stop on a PC, and you come into the city to twenty
    // of them wanting building. apart: false once that thread's failed, and they're built here as they used to be.
    this.builder = null; this.asked = null; this.ready = []; this.apart = typeof Worker !== 'undefined';
    this.idleAt = 0;
  }

  // (The builder's thread let go, and its copy of the city with it: started again by the next ask.)
  endBuilder() {
    try { this.builder?.terminate(); } catch { /* gone */ }
    this.builder = null; this.asked = null; this.idleAt = 0;
  }

  /** The cell asked of the builder's thread (started the first time, ended when the city's left: clear). */
  ask(key) {
    if (!this.builder) {
      try {
        this.builder = new Worker(new URL('../core/sites.worker.js', import.meta.url), { type: 'module' });
        const fail = (why) => { console.warn('Phobos, built apart:', why); this.apart = false; this.asked = null; try { this.builder?.terminate(); } catch { /* gone */ } this.builder = null; };
        this.builder.onmessage = (e) => { this.asked = null; if (e.data.error) fail(e.data.error); else this.ready.push([e.data.cell, unpackCell(e.data)]); };
        this.builder.onerror = (e) => fail(e.message || 'its thread failed');
      } catch (err) { this.apart = false; return; }
    }
    this.asked = key; this.askedAt = performance.now(); this.idleAt = 0;
    noteEvent('phobos cells');
    this.builder.postMessage({ cell: key, opening: !!this.r.openingEnabled, lean: !!this.r.tier.lean });
  }

  // A door's leaf as its house has it, folded away (hide) or put back. (Nothing if its cell isn't up: when it is, it's
  // built as phDoorSwung says.)
  hideDoor(id, hide) {
    const d = this.doors.get(id);
    if (!d || d.hidden === hide) return;
    d.hidden = hide;
    for (const r of d.runs) {
      let data = r.shown;
      if (hide) { data = r.shown.slice(); for (let i = 0; i < data.length; i += 9) { data[i] = r.shown[0]; data[i + 1] = r.shown[1]; data[i + 2] = r.shown[2]; } }
      this.r.device.queue.writeBuffer(d.VB, r.at, data);
    }
    this.r.shadowEpoch = (this.r.shadowEpoch || 0) + 1;
  }

  // Smoke up out of the chimneys of the cells that are up, the nearest few at a time: a wisp each, now and then, drifting
  // off on the wind and thinning. (The renderer's own smoke, src/gfx/renderer.js emit 4.) Not on a phone.
  smoke(dt, cam) {
    const r = this.r;
    if (r.tier.lean || !this.cells.size || (this.smokeT = (this.smokeT || 0) - dt) > 0) return;
    this.smokeT = 0.18;
    let n = 0;
    for (const c of this.cells.values()) {
      if (!c.smokes?.length || Math.hypot(c.x - cam.x, c.z - cam.z) > 160) continue;
      for (let k = 0; k < c.smokes.length && n < 14; k += 1 + ((Math.random() * 3) | 0)) {
        const [x, y, z, dark = 0] = c.smokes[k];
        r.emit(4, 1, x, y, z, 0.35, 1, 0.15, 0.25, 0.6, 1.1, dark ? 0.8 : 0.5, dark ? 2.4 : 1.6, 4, 7, dark);
        n++;
      }
    }
  }

  // On iOS measure to the actual square instead of a circumscribed
  // circle. Both radii are below half a cell, so even at a corner at
  // most two columns by two rows qualify (including retained blocks).
  // The old count limit exempted every close cell, sometimes nine.
  inRange(cx, cz, resident = false) {
    const dx = Math.max(0, Math.abs(cx - this.cam.x) - CELL / 2);
    const dz = Math.max(0, Math.abs(cz - this.cam.z) - CELL / 2);
    return Math.hypot(dx, dz) < this.radius + (resident ? 10 : 0);
  }

  // Each frame: the nearest cell that wants building is built (one a frame: a few milliseconds), and any gone far is let go.
  update(cam) {
    const r = this.r;
    const NEAR = this.near, FAR = this.far, KEEP = this.keep;
    this.cam = cam;
    if (!r.landScenery || cam.x < CITY.x - CITY.a - FAR || cam.x > CRAG.x + CRAG.a + FAR || Math.abs(cam.z - CITY.z) > CITY.b + FAR) {
      this.waiting = this.deferModels = false;
      if (this.cells.size || this.builder || this.ready.length) this.clear();
      return;
    }
    let want = null, best = NEAR;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
      const x = cam.x + i * CELL, z = cam.z + j * CELL, key = cellOf(x, z);
      if (!this.have.has(key) || this.cells.has(key)) continue;
      const [ci, cj] = key.split('_').map(Number), cx = 9300 + (ci + 0.5) * CELL, cz = -850 + (cj + 0.5) * CELL;
      if (this.radius && !this.inRange(cx, cz)) continue;
      const d = Math.max(0, Math.hypot(cx - cam.x, cz - cam.z) - CELL * 0.7);
      if (d < best) { best = d; want = [key, cx, cz]; }
    }
    // (A cell near still to come: renderer.landReady waits on it.)
    const now = performance.now();
    if (!this.waiting) this.waitingAt = now;
    this.waiting = !!want || !!this.asked;
    let changed = false, built = null;
    // Stagger large jobs, but never strand a doorway or a nearby foe
    // behind a slow download, a stalled GPU fence or a worker timeout.
    this.deferModels = this.waiting && now - this.waitingAt < 2000;
    const blocked = this.radius && this.deferModels && r.gpu.memory?.reserved;
    if (this.apart) {
      // (What's come back is put up, if it's still wanted: you may have gone on past it. Then the nearest wanting is asked for.)
      // (A thread that's said nothing of a cell for ten seconds isn't going to: ended, and the next one asked starts another.)
      // (Half a minute: its first cell waits on the thread reading the city in, which is seconds on a phone. And the second
      // time it happens the cells are built here from then on, as they used to be: slow, but there.)
      if (this.asked && performance.now() - this.askedAt > 30000) {
        this.endBuilder();
        if ((this.quiet = (this.quiet || 0) + 1) >= 2) this.apart = false;
      }
      const got = this.ready.shift();
      // On iOS drain a reply before requesting another.
      if (!blocked && want && !this.asked && (this.radius ? !got : got?.[0] !== want[0])) this.ask(want[0]);
      want = null;
      if (got && !this.cells.has(got[0])) {
        const [ci, cj] = got[0].split('_').map(Number), cx = 9300 + (ci + 0.5) * CELL, cz = -850 + (cj + 0.5) * CELL;
        if (this.radius ? this.inRange(cx, cz) : Math.hypot(cx - cam.x, cz - cam.z) - CELL * 0.7 < FAR) { want = [got[0], cx, cz]; built = got[1]; }
      }
    }
    if (blocked) want = null;
    if (want && this.apart === false) built = buildPhobosCell(want[0], !!r.tier.lean);
    // (Let go: whatever's gone far; and, over the number kept, the furthest first, and never one near enough to be wanted
    // again at once. Before a new cell's put up, not after, so the two are never on the GPU together.)
    const dist = (c) => Math.hypot(c.x - cam.x, c.z - cam.z) - CELL * 0.7;
    for (const [key, c] of this.cells) {
      const far = this.radius ? !this.inRange(c.x, c.z, true) : dist(c) >= FAR;
      if (far && key !== want?.[0]) { this.drop(key, c); changed = true; }
    }
    const room = want && built && !this.cells.has(want[0]) ? 1 : 0;
    while (this.cells.size + room > KEEP) {
      let far = null, fd = NEAR;
      for (const [key, c] of this.cells) { const d = dist(c); if (d > fd && !(want && key === want[0])) { fd = d; far = [key, c]; } }
      if (!far) break;
      this.drop(far[0], far[1]); changed = true;
    }
    if (want && built) {
      const set = r.packParts(built.parts, built.groups);
      // Transferred from the worker solely for this upload. Door runs
      // own separate slices and survive detaching the original arrays.
      if (this.radius) for (const p of built.parts.values()) {
        for (const a of [p.pos, p.nrm, p.uv, p.idx]) dropFile(a.buffer);
      }
      for (const [k, runs] of set.slices) {
        const id = Number(k.slice(5));
        this.doors.set(id, { cell: want[0], VB: set.VB, runs, hidden: false });
        if (r.phDoorSwung?.(id)) this.hideDoor(id, true);
      }
      // (Its hearths, door lamps and street lanterns light what's round them, as the land's own lamps do, while it's up.)
      for (const l of built.lamps) { l.phobos = want[0]; r.lights.push(l); }
      if (built.lamps.length) r.litOrder = null;   // (the renderer's own list of them by nearness is made again)
      this.cells.set(want[0], { ...set, x: want[1], z: want[2], lamps: built.lamps.length, smokes: built.smokes });
      r.foldLand('ph:' + want[0], true);
      changed = true;
    }
    // (A phone's builder, with nothing asked, nothing come back and nothing wanted, IDLE_MS on: ended.)
    if (r.tier.lean && this.builder && !this.asked && !this.waiting && !this.ready.length) {
      if (!this.idleAt) this.idleAt = now;
      else if (now - this.idleAt > IDLE_MS) this.endBuilder();
    } else this.idleAt = 0;
    if (changed) r.shadowEpoch = (r.shadowEpoch || 0) + 1;
    this.count = this.cells.size;
  }

  drop(key, c) {
    this.cells.delete(key);
    for (const [id, d] of this.doors) if (d.cell === key) this.doors.delete(id);
    this.r.foldLand('ph:' + key, false);
    if (c.lamps) { const L = this.r.lights; let n = 0; for (let i = 0; i < L.length; i++) if (L[i].phobos !== key) L[n++] = L[i]; L.length = n; this.r.litOrder = null; }
    // (Gone as soon as the GPU's done with the frames that drew it: they're all sent by now, as update runs before this
    // frame's work is begun (renderer.js writeFrame). It waited half a second, and on a phone the cells going and those
    // coming were on the GPU together.)
    const gone = () => { c.VB.destroy(); c.IB.destroy(); };
    const q = this.r.device?.queue;
    if (q?.onSubmittedWorkDone) q.onSubmittedWorkDone().then(gone, gone); else setTimeout(gone, 500);
  }

  clear() {
    for (const [key, c] of [...this.cells]) this.drop(key, c);
    this.r.shadowEpoch = (this.r.shadowEpoch || 0) + 1;
    // (And the builder's thread with the city: its copy of Phobos is tens of megabytes.)
    this.endBuilder();
    this.ready.length = 0; this.count = 0;
  }

  // Into a pass with the static pipeline (or a shadow's) already set: every cell that's up. cut: the cutout pipeline's
  // turn (nothing of a cell's is a cutout yet).
  // view: the eye's own pass, where a cell wholly behind you is left out (by its place on the ground only: a cell's towers
  // stand hundreds of metres, so nothing's said of its height, and nothing's left out while you look steeply up or down).
  draw(pass, view) {
    const cam = view && this.cam, fl = cam ? Math.hypot(cam.fx, cam.fz) : 0, cull = fl > 0.72;
    for (const c of this.cells.values()) {
      if (!c.opaque) continue;
      if (cull && ((c.x - cam.x) * cam.fx + (c.z - cam.z) * cam.fz) / fl < -CELL * 0.75) continue;
      pass.setVertexBuffer(0, c.VB);
      pass.setIndexBuffer(c.IB, 'uint32');
      pass.drawIndexed(c.opaque);
    }
  }
}
