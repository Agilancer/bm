// The town as the main thread has it: its worker (src/folk/folk.worker.js) started and fed (the hour, where the player
// and the eye are, what's hunting near town), and what it says back handed on (speech to the balloons, doors to the doors).
import { C, C_SIZE, CHARS_START, H } from '../core/layout.js';
import { inTown } from '../core/town.js';
import { FCTRL, FIN, FOLK_BYTES, mapFolk } from './layout.js';

export class TownClient {
  constructor(base, isolated, lean = false, crowd = 0) {
    this.shared = isolated;
    this.buffer = isolated ? new SharedArrayBuffer(FOLK_BYTES) : null;
    this.map = mapFolk(this.buffer || new ArrayBuffer(FOLK_BYTES));
    this.map.inbox[FIN.HOUR] = -1;
    this.map.inbox[FIN.PAUSED] = 1;
    this.day = 0; this.lastHour = -1;
    this.cast = 0;
    this.ready = false;
    this.listeners = [];
    this.routes = new Map();
    this.worker = new Worker(new URL('./folk.worker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e) => this.message(e.data);
    this.worker.onerror = (e) => console.error('town worker', e.message);
    this.worker.postMessage({ type: 'boot', buffer: this.buffer, base, lean, crowd, recycle: !isolated });
  }

  on(fn) { this.listeners.push(fn); }

  message(m) {
    if (m.type === 'ready') {
      this.ready = true; this.count = m.count; this.beds = m.beds; this.houses = m.houses;
      // (What the town was told before it was listening.)
      if (this.flags) this.setFlags(this.flags);
      if (this.name) this.setName(this.name);
      if (this.onReady) this.onReady(m);
      return;
    }
    if (m.type === 'error') { console.error('town:', m.message); return; }
    // (A bed in Phobos someone's lain down in: onto the list the blankets have, src/gfx/blankets.js.)
    if (m.type === 'bed') { if (this.beds) this.beds[m.i] = m.bed; return; }
    if (m.type === 'route') { this.routes.get(m.id)?.(m.pts); this.routes.delete(m.id); return; }
    if (m.type === 'events') { for (const e of m.list) for (const fn of this.listeners) fn(e); return; }
    if (m.type === 'slot') {
      // (No shared memory: the worker posts each slot whole, and it's kept as slot 0.)
      this.map.slots[0].set(m.slot);
      this.map.bodies.set(m.bodies);
      if (m.recycle) this.worker.postMessage({ type: 'recycleSlot', slot: m.slot, bodies: m.bodies }, [m.slot.buffer, m.bodies.buffer]);
      Atomics.store(this.map.ctrl, FCTRL.LATEST, 0);
      Atomics.add(this.map.ctrl, FCTRL.TICK, 1);
    }
  }

  // Every frame: the hour (and a new day when it turns midnight), where the player and the eye are, danger.
  frame(snap, cam, hour, paused) {
    if (this.lastHour >= 0 && hour < this.lastHour - 12) this.day++;
    this.lastHour = hour;
    const inb = this.map.inbox;
    inb[FIN.HOUR] = hour; inb[FIN.DAY] = this.day;
    inb[FIN.PX] = snap[H.PX]; inb[FIN.PY] = snap[H.PY]; inb[FIN.PZ] = snap[H.PZ];
    inb[FIN.CAMX] = cam.x; inb[FIN.CAMY] = cam.y; inb[FIN.CAMZ] = cam.z;
    // (Which way the player's heading, when they are: where Phobos's street crowd turns up ahead of them, src/folk/brain.js setDown.)
    if (Math.hypot(snap[H.VX], snap[H.VZ]) > 0.5) inb[FIN.YAW] = Math.atan2(snap[H.VX], snap[H.VZ]);
    inb[FIN.PAUSED] = paused ? 1 : 0;
    inb[FIN.CAST] = this.cast;
    // Anything hostile and alive in reach of town, which the town runs indoors from.
    let n = 0;
    const count = snap[H.NCHARS] | 0;
    for (let i = 0; i < count && n < 8; i++) {
      const o = CHARS_START + i * C_SIZE;
      if (snap[o + C.ACTIVE] < 0.5 || snap[o + C.HOSTILE] < 0.5 || snap[o + C.HP] <= 0) continue;
      const x = snap[o + C.X], z = snap[o + C.Z];
      if (!inTown(x, z, 18)) continue;
      inb[FIN.DANGER + n * 2] = x; inb[FIN.DANGER + n * 2 + 1] = z; n++;
    }
    inb[FIN.DANGER_N] = n;
    if (!this.shared) this.worker.postMessage({ type: 'inbox', inbox: inb.slice() });
  }

  // Asks the town's thread for this frame's time (its loop in folk.worker.js), once the frame has drawn the town's people: they're
  // then ready for the next. After a gap longer than a quarter of a second it has kept its own time, so nothing's asked for it.
  pace(now) {
    if (!this.shared) return;
    const c = this.map.ctrl, ms = now - (this.paceAt ?? -1e9);
    if (ms > 0 && ms < 250) {
      Atomics.store(c, FCTRL.PACE_US, (Atomics.load(c, FCTRL.PACE_US) + Math.round(Math.min(ms, 100) * 1000)) | 0);
      Atomics.add(c, FCTRL.PACE_SEQ, 1);
      Atomics.notify(c, FCTRL.PACE_SEQ);
    }
    this.paceAt = now;
  }

  // What the town's frames have cost since last asked: { ms a frame, frames }.
  takeCost() {
    if (!this.shared) return null;
    const c = this.map.ctrl, n = Atomics.exchange(c, FCTRL.FRAMES, 0), us = Atomics.exchange(c, FCTRL.COST_US, 0);
    return { ms: n ? us / n / 1000 : 0, n };
  }

  talkTo(i) { this.worker.postMessage({ type: 'talk', i }); }
  // The folk on the roads: src/ui/roadfolk.js, src/folk/brain.js Life.roadJob.
  road(m) { this.worker.postMessage({ type: 'road', ...m }); }
  // The town run on by that many seconds at once, unheard (bm.townRun, for looking at what someone's doing an hour into their work).
  runOn(seconds) { this.worker.postMessage({ type: 'runOn', seconds }); }
  // A way on foot across the town from (ax, az) to (bx, bz), round the houses: a list of [x, z], or null.
  route(ax, az, bx, bz) {
    if (!this.ready) return Promise.resolve(null);
    const id = this.routeN = (this.routeN || 0) + 1;
    return new Promise((resolve) => { this.routes.set(id, resolve); this.worker.postMessage({ type: 'route', id, ax, az, bx, bz }); });
  }
  setFlags(flags) { this.flags = new Set(flags); this.worker.postMessage({ type: 'flags', flags: [...flags] }); }
  setName(name) { this.name = name; this.worker.postMessage({ type: 'name', name }); }

  save() { return { day: this.day }; }
  load(d) { this.day = d?.day | 0; this.lastHour = -1; }
}
