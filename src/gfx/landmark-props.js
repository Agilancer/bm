// Small static props use the renderer's existing weapon meshes, lighting, instancing
// and shadow culling. Reserve a few trailing slots, never one GPU model per placement.
import { deferDestroy } from './gpu.js';
import { parseGLB } from '../core/glb.js';
import { landmarkProps } from '../core/landmark-props.js';

const empty = { empty: true };
function release(device, model) {
  deferDestroy(device, model.VB, model.IB, model.ubo, model.tex);
}

export class LandmarkProps {
  constructor(renderer, placements = landmarkProps()) {
    this.r = renderer;
    this.places = placements;
    this.limit = renderer.tier.lean ? 6 : 10;
    this.start = renderer.props.length;
    this.loaded = new Map();
    this.failed = new Set();
    this.next = null;
    this.last = null;
    for (let i = 0; i < this.limit; i++) renderer.props.push(empty);
  }

  update(cam) {
    const prev = this.last;
    if (prev && (prev.x - cam.x) ** 2 + (prev.z - cam.z) ** 2 + (prev.y - cam.y) ** 2 < 16) return;
    this.last = { x: cam.x, y: cam.y, z: cam.z };
    const radius = this.r.tier.lean ? 75 : 120;
    const near = [];
    for (const at of this.places) {
      const d = (cam.x - at.x) ** 2 + (cam.z - at.z) ** 2 + (cam.y - at.y) ** 2;
      if (d < (at.range ?? radius) ** 2 && !this.failed.has(at.id)) near.push({ at, d });
    }
    near.sort((a, b) => a.d - b.d);
    this.wanted = new Set(near.slice(0, this.limit).map(e => e.at));
    for (const [at, slot] of this.loaded) if (!this.wanted.has(at)) {
      release(this.r.device, this.r.props[slot]);
      this.r.props[slot] = empty;
      this.loaded.delete(at);
    }
    if (this.next && !this.wanted.has(this.next)) this.abort.abort();
    this.load();
  }

  async load() {
    if (this.next) return;
    for (;;) {
      const at = [...this.wanted].find(p => !this.loaded.has(p) && !this.failed.has(p.id));
      if (!at) return;
      this.next = at;
      const { r } = this;
      this.abort = new AbortController();
      const { signal } = this.abort;
      try {
        const res = await fetch(r.base + 'assets/game/landmarks/' + at.id + '.glb', { signal });
        if (!res.ok) throw Error('HTTP ' + res.status);
        const bytes = await res.arrayBuffer();
        if (signal.aborted) continue;
        const model = await r.buildProp(parseGLB(bytes));
        if (signal.aborted || !this.wanted.has(at)) { release(r.device, model); continue; }
        const slot = r.props.indexOf(empty, this.start);
        if (slot < 0) { release(r.device, model); return; }
        const k = at.size, c = Math.cos(at.yaw) * k, s = Math.sin(at.yaw) * k;
        r.propData.set([c, 0, -s, 0, 0, k, 0, 0, s, 0, c, 0, at.x, at.y, at.z, 1], slot * 16);
        r.props[slot] = model;
        this.loaded.set(at, slot);
      } catch (err) {
        if (!signal.aborted) {
          this.failed.add(at.id);
          console.warn('Landmark prop unavailable', at.id, err.message);
        }
      } finally {
        this.next = null;
      }
    }
  }
}
