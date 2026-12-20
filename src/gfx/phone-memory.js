// Admission control for iOS. WebGPU gives us requested sizes, not physical
// residency or the process limit. Count all game buffers and textures (even
// outside the monster loader), plus space reserved for work in progress.
// Leave the browser's own surfaces, the simulation and audio out of this
// estimate. This is a game budget, never a claim about free system RAM.
export const MiB = 1024 * 1024;

export function textureBytes({ size, format, mipLevelCount = 1, sampleCount = 1, dimension }) {
  let w = size.width ?? size[0], h = size.height ?? size[1] ?? 1, layers = size.depthOrArrayLayers ?? size[2] ?? 1;
  const astc = format.startsWith('astc-4x4');
  const bpp = /^rgba32/.test(format) ? 16 : /^(rgba16|rg32|depth32float-stencil8)/.test(format) ? 8
    : /^(r16|rg8|depth16)/.test(format) ? 2 : /^r8/.test(format) ? 1 : 4;
  let total = 0;
  for (let i = 0; i < mipLevelCount; i++) {
    const plane = astc ? Math.ceil(w / 4) * Math.ceil(h / 4) * 16 : w * h * bpp;
    total += plane * layers * sampleCount;
    w = Math.max(1, w >> 1); h = Math.max(1, h >> 1);
    if (dimension === '3d') layers = Math.max(1, layers >> 1);
  }
  return total;
}

export class PhoneMemory {
  constructor(device, light = 0) {
    // Stop speculative work first. Protect a separate margin for an
    // encounter within sight range, even on the lightest setting.
    // Keep 24 MiB of the former budget free for on-demand poses. A
    // fight can bring many into view before the next admission check.
    this.limit = (light >= 2 ? 296 : light >= 1 ? 328 : 360) * MiB;
    this.buffers = this.textures = this.peak = this.reserved = this.sources = 0;
    this.oom = false;
    this.watch(device, 'createBuffer', 'buffers', d => d.size);
    this.watch(device, 'createTexture', 'textures', textureBytes);
  }

  // No polling, stack traces or list of GPU objects. Count an allocation
  // until destroy (including deferred retirement), exactly once. Chain
  // existing wrappers, including FreshViews, without changing prototypes.
  watch(device, method, kind, bytesOf) {
    const make = device[method];
    if (!make) return;
    const meter = this;
    device[method] = function (d) {
      const item = make.call(this, d);
      const destroy = item.destroy;
      let bytes = bytesOf(d);
      meter[kind] += bytes;
      meter.peak = Math.max(meter.peak, meter.live);
      item.destroy = function () {
        destroy.call(this);
        meter[kind] -= bytes;
        bytes = 0;
      };
      return item;
    };
  }

  get live() { return this.buffers + this.textures; }
  fits(bytes) { return !this.oom && this.live + this.sources + this.reserved + bytes <= this.limit; }

  // A prefetch must leave room for the next nearby model as well.
  canPrefetch(bytes = 0) { return this.fits(bytes + 24 * MiB); }
  get tight() { return !this.canPrefetch(); }

  snapshot() {
    const round = bytes => Math.ceil(bytes / MiB);
    return { gpuMiB: round(this.live), peakMiB: round(this.peak), sourceMiB: round(this.sources), reservedMiB: round(this.reserved), limitMiB: round(this.limit) };
  }
}
