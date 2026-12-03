// Films the game for a trailer, a frame at a time: every frame is exactly 1/FPS of a second of the game on from the last,
// however long the GPU takes to draw it (a software GPU takes seconds). The page's clock and its frames are held here
// (performance.now and requestAnimationFrame, below), and the world and the town are told to step only by the frames'
// time while a shot is filmed (bm.film, src/sim/sim.worker.js). Frames are the 3D canvas alone, no HUD, as PNGs.
//
//   node tools/trailer/film.mjs [shot names...]        (all of tools/trailer/shots.mjs, or just those)
//
// Env: SECS (each shot only this long, for a test)  PORT (8402)  OUT (tools/build/trailer)  FPS (30)  W, H (1920, 1080)  GFX (ultra)  ONLY_SETUP=1 (one still per shot)
// Needs the server (python tools/serve.py 8402 --no-open) and Chrome at /usr/bin/google-chrome (or CHROME).
// Frames go to OUT/<shot>/00000.png and on.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { SHOTS, PREP } from './shots.mjs';

const { chromium } = createRequire(import.meta.url)(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
const PORT = process.env.PORT || '8402';
const OUT = process.env.OUT || path.join(ROOT, 'tools', 'build', 'trailer');
const FPS = +(process.env.FPS || 30);
const W = +(process.env.W || 1920), H = +(process.env.H || 1080);
const asked = process.argv.slice(2);
const list = asked.length ? asked.map((n) => SHOTS.find((s) => s.name === n) || (() => { throw new Error(`no shot ${n}`); })()) : SHOTS;

// The page's clock, held: performance.now stands still between frames, and each frame asked for is given when this says.
const CLOCK = () => {
  const realNow = performance.now.bind(performance), realRAF = window.requestAnimationFrame.bind(window);
  let virt = 0, on = false, queue = [];
  performance.now = () => (on ? virt : realNow());
  window.requestAnimationFrame = (cb) => { if (!on) return realRAF(cb); queue.push(cb); return queue.length; };
  window.__film = {
    get on() { return on; },
    begin() { virt = realNow(); on = true; window.bm?.film(true); },
    end() { on = false; window.bm?.film(false); const q = queue; queue = []; for (const cb of q) realRAF(cb); },
    // One frame: the clock on by ms, every frame asked for drawn at that time. Resolves with the frame's PNG (as data:) once the
    // GPU has done it.
    step(ms, grab = true) {
      virt += ms;
      const q = queue; queue = [];
      let shot = null;
      const v = window.bm?.view;
      if (grab && v) {
        shot = new Promise((res) => {
          v.onFrame = () => { v.onFrame = null; v.renderer.canvas.toBlob((b) => res(b), 'image/png'); };
        });
      }
      for (const cb of q) cb(virt);
      // (A frame the game didn't draw, held back for the GPU or with no snapshot yet: none to keep.)
      if (shot && v.onFrame) { v.onFrame = null; return null; }
      return shot;
    },
    queued: () => queue.length,
  };
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const flags = ['--headless=new', '--no-sandbox', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--use-vulkan=swiftshader',
  '--enable-features=Vulkan', '--use-angle=vulkan', '--autoplay-policy=no-user-gesture-required', '--mute-audio'];
const profile = fs.mkdtempSync('/tmp/bm-film-');
const ctx = await chromium.launchPersistentContext(profile, { executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, viewport: { width: W, height: H }, args: flags });
const page = ctx.pages()[0] || await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGE ERROR', String(e).slice(0, 400)));
page.on('console', (m) => { const t = m.text(); if ((m.type() === 'error' && !/404/.test(t)) || /^\[film\]/.test(t)) console.log(m.type(), t.slice(0, 400)); });
await page.addInitScript((gfx) => { try { localStorage.setItem('velscour.settings', JSON.stringify({ gfx, keep: 'no', tags: 'off', bubbles: 'off', chatlog: 'off', ticker: 0, tracker: 'off', autohide: 'on' })); } catch { /* */ } }, process.env.GFX || 'ultra');
await page.addInitScript(CLOCK);
const t0 = Date.now();
await page.goto(`http://localhost:${PORT}/?auto&noopening${process.env.Q || ''}`, { waitUntil: 'load' });
await page.waitForFunction(() => window.bm && bm.snap && bm.snap(), null, { timeout: 900000, polling: 1000 });
console.log(`up in ${((Date.now() - t0) / 1000).toFixed(0)} s`);

// What a shot's code is handed: the page, and helpers.
const h = {
  page, sleep,
  ev: (code, arg) => page.evaluate(code, arg),
  // Real seconds for the world to run on its own clock (things load, people walk into place).
  settle: async (s) => { await sleep(s * 1000); },
  // Waits till the GPU's drawn what it was sent.
  idle: () => page.waitForFunction(() => bm.renderer.inFlight === 0, null, { polling: 50, timeout: 600000 }),
};
await PREP(h);


const VARIANTS = JSON.parse(process.env.VARIANTS || '[]');
const shot = list[0];
await shot.setup?.(h);
await page.evaluate(() => window.__film.begin());
const frameOnce = async (grab) => { await h.idle(); const t = Date.now(); const js = await page.evaluate(`(() => { const t = performance.now(); window.__film.step(${1000 / FPS}, false); return 0; })()`); const t1 = Date.now(); await h.idle(); const t2 = Date.now(); jsT += (t1 - t) / 1000; gpuT += (t2 - t1) / 1000; return (t2 - t) / 1000; };
let jsT = 0, gpuT = 0;
for (const v of VARIANTS) {
  if (v.code) await page.evaluate(v.code);
  await frameOnce(false);
  let sum = 0; const n = v.n || 2; jsT = 0; gpuT = 0;
  for (let i = 0; i < n; i++) sum += await frameOnce(false);
  console.log(`${v.name}: ${(sum / n).toFixed(1)} s a frame (draw call ${(jsT / n).toFixed(1)}, GPU ${(gpuT / n).toFixed(1)})`, JSON.stringify(await page.evaluate(() => ({ gpuMs: bm.renderer.stats?.gpuMs, busy: bm.renderer.stats?.busyMs }))));
}
await ctx.close();
