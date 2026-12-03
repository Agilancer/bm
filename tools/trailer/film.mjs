// Films the game for a trailer, a frame at a time: every frame is exactly 1/FPS of a second of the game on from the last,
// however long the GPU takes to draw it (a software GPU takes seconds). The page's clock and its frames are held here
// (performance.now and requestAnimationFrame, below), and the world and the town are told to step only by the frames'
// time while a shot is filmed (bm.film, src/sim/sim.worker.js). Frames are the 3D canvas alone, no HUD, as PNGs.
//
//   node tools/trailer/film.mjs [shot names...]        (every shot the cut uses, tools/trailer/edl.json, or just those)
//
// Env: SECS (each shot only this long, for a test)  PORT (8402)  OUT (tools/build/trailer)  FPS (30)  W, H (1920, 1080)  GFX (ultra)  ONLY_SETUP=1 (one still per shot)  SCOUT=1  SCALE (0.5)  FRESH=1 (film again shots already done)
// Needs the server (python tools/serve.py 8402 --no-open) and Chrome at /usr/bin/google-chrome (or CHROME).
// Frames go to OUT/<shot>/NNNNN.png, numbered by the shot's own frame (so from its first `in` x FPS).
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
// What the cut wants of each shot (tools/trailer/edl.json): from its first `in` to its last in + len x speed. Only that is
// drawn in full; the frames before it (the run-up: a surf getting going, a spell on its way) are drawn small, which costs
// a software GPU little, and not kept. SCALE is the 3D's share of the frame in full (the game's own sharpened upscale does
// the rest); a shot's own `scale` wins. SCOUT=1: a small still at the start, middle and end of each kept stretch instead.
const EDL = JSON.parse(fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), 'edl.json'), 'utf8'));
const WANT = {};
for (const c of EDL.clips) if (c.shot) { const w = WANT[c.shot] || (WANT[c.shot] = { from: Infinity, to: 0 }); w.from = Math.min(w.from, c.in || 0); w.to = Math.max(w.to, (c.in || 0) + c.len * (c.speed || 1)); }
const SCALE = +(process.env.SCALE || 0.5), CHEAP = 0.1, SCOUT = !!process.env.SCOUT;
const list = asked.length ? asked.map((n) => SHOTS.find((s) => s.name === n) || (() => { throw new Error(`no shot ${n}`); })()) : SHOTS.filter((s) => WANT[s.name]);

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

const blobToB64 = `async (b) => { const a = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode.apply(null, a.subarray(i, i + 32768)); return btoa(s); }`;
for (const shot of list) {
  const dir = path.join(OUT, shot.name);
  // (A long run stopped part way: started again, it goes on from the first shot not finished. FRESH=1 films them all again.)
  if (!process.env.FRESH && !SCOUT && !process.env.ONLY_SETUP && fs.existsSync(path.join(dir, '.done'))) { console.log(`[${shot.name}] filmed already`); continue; }
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const ts = Date.now();
  console.log(`[${shot.name}] setting up`);
  try {
    const st = (await shot.setup?.(h)) || {};
    // (DEBUG=1: where the player and the eye are as it starts.)
    const where = () => page.evaluate(() => { const s = bm.snap(), H = L.H, c = bm.view.overrideCam || bm.view.cam; return JSON.stringify({ me: [s[H.PX], s[H.PY], s[H.PZ]].map((v) => +v.toFixed(1)), tp: s[H.TP], eye: [c.x, c.y, c.z, c.fx, c.fy, c.fz].map((v) => +(+v).toFixed(2)), over: !!bm.view.overrideCam, warrens: !!bm.warrensState()?.inside }); });
    if (process.env.DEBUG) console.log(`[${shot.name}] start`, await where());
    // (Playing as one of the party, as the game has you when you fall with them about: yourself again. src/ui/heroplay.js.)
    if (await page.evaluate(() => { if (!(bm.snap()[L.H.PLAY] > 0)) return false; bm.view.heroPlay?.release(); return true; })) { console.log(`[${shot.name}] was playing as one of the party: himself again`); await sleep(2000); }
    // (Fallen while it was set up, whatever felled him: up again where he lies, bm.cmd 30.)
    if (await page.evaluate(() => { if (bm.snap()[L.H.HP] > 0) return false; bm.cmd(30); bm.cmd(8); return true; })) { console.log(`[${shot.name}] the player was down: up again`); await sleep(1500); }
    const w = WANT[shot.name] || { from: 0, to: shot.seconds };
    const first = Math.floor(w.from * FPS), last = process.env.SECS ? first + Math.round(+process.env.SECS * FPS) : Math.ceil((w.to + 0.1) * FPS);
    const keepAt = SCOUT ? new Set([first, Math.round((first + last) / 2), last - 2]) : null;
    const kept = (i) => !process.env.ONLY_SETUP && (SCOUT ? keepAt.has(i) : i >= first && i < last);
    const full = shot.scale ?? SCALE;
    // (Frames drawn before the first kept, for the shot's first moves to be under way and its pictures loaded.)
    const pre = process.env.ONLY_SETUP ? 0 : (shot.pre ?? 3);
    let scale = -1;
    const setScale = async (s) => { if (s !== scale) { scale = s; await page.evaluate((s) => bm.fixScale(s), s); } };
    await page.evaluate(() => window.__film.begin());
    // (The game's own eye, third person, comes after the player over the frames it's drawn, and few are drawn while a shot is
    // set up: after a teleport it can still be on its way from the last place. Drawn small, frame by frame, till it's with him.)
    if (!shot.ownEye) {
      await setScale(CHEAP);
      // (And still: it swings round behind him after a turn, near him all the while.)
      let was = null;
      for (let k = 0; k < 90; k++) {
        const [far, eye] = await page.evaluate(() => { const s = bm.snap(), H = L.H, c = bm.view.overrideCam || bm.view.cam; return s[H.TP] > 0.5 && !bm.view.overrideCam ? [Math.hypot(c.x - s[H.PX], c.y - s[H.PY], c.z - s[H.PZ]), [c.x, c.y, c.z, c.fx, c.fy, c.fz]] : [0, null]; });
        const moved = eye && was ? Math.hypot(eye[0] - was[0], eye[1] - was[1], eye[2] - was[2]) + 4 * Math.hypot(eye[3] - was[3], eye[4] - was[4], eye[5] - was[5]) : 0;
        const still = !eye || (was && moved < 0.02);
        was = eye;
        if (far < 9 && still) { if (k > 1) console.log(`[${shot.name}] eye with the player after ${k} frames`); break; }
        await h.idle();
        await page.evaluate(() => window.__film.step(1000 / 30, false));
      }
    }
    const end = process.env.ONLY_SETUP ? 1 : last;
    for (let i = -pre; i < end; i++) {
      const t = i / FPS, keep = process.env.ONLY_SETUP ? true : kept(i);
      // (Drawn in full when kept, and the frame before, so whatever's carried from frame to frame is right.)
      await setScale(keep || kept(i + 1) || process.env.ONLY_SETUP ? full : CHEAP);
      if (shot.frame) await shot.frame(h, t, i, st);
      await h.idle();
      const grab = (ms) => page.evaluate(`(async () => { const b = await window.__film.step(${ms}, ${keep}); if (!b) return null; return (${blobToB64})(b); })()`);
      let b64 = await grab(1000 / FPS);
      // (Not drawn: drawn again at the same time, so no time is lost from the shot.)
      for (let k = 0; keep && !b64 && k < 8; k++) { await h.idle(); b64 = await grab(0); }
      if (keep) {
        if (process.env.DEBUG) console.log(`[${shot.name}] ${i}`, await where());
        if (!b64) throw new Error('no frame came');
        fs.writeFileSync(path.join(dir, `${String(Math.max(0, i)).padStart(5, '0')}.png`), Buffer.from(b64, 'base64'));
        if (SCOUT || i % 30 === 0) console.log(`[${shot.name}] ${i - first}/${last - first}  ${((Date.now() - ts) / 1000).toFixed(0)} s in`);
      }
    }
    await setScale(full);
    await page.evaluate(() => window.__film.end());
    await shot.after?.(h, st);
    fs.writeFileSync(path.join(dir, '.done'), `${new Date().toISOString()}\n`);
    console.log(`[${shot.name}] done in ${((Date.now() - ts) / 1000).toFixed(0)} s`);
  } catch (err) {
    console.log(`[${shot.name}] FAILED`, String(err.stack || err).slice(0, 600));
    await page.evaluate(() => window.__film?.end()).catch(() => {});
  }
}
await ctx.close();
fs.rmSync(profile, { recursive: true, force: true });
