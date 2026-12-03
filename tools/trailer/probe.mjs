// Probe: does the game run headless here, and how long does a 1080p frame take.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
const port = process.env.PORT || '8402';
const q = process.env.Q || '';
const ctx = await chromium.launchPersistentContext('/tmp/bm-film-probe', {
  executablePath: '/usr/bin/google-chrome', headless: true, viewport: { width: 1920, height: 1080 },
  args: ['--headless=new', '--no-sandbox', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--use-vulkan=swiftshader', '--enable-features=Vulkan', '--use-angle=vulkan', '--autoplay-policy=no-user-gesture-required'],
});
const page = ctx.pages()[0] || await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGE ERROR', String(e).slice(0, 300)));
page.on('console', (m) => { const t = m.text(); if (m.type() === 'error' || m.type() === 'warning' || /^graphics/.test(t)) console.log(m.type(), t.slice(0, 300)); });
await page.addInitScript((gfx) => { try { localStorage.setItem('velscour.settings', JSON.stringify({ gfx, keep: 'no' })); } catch {} }, process.env.GFX || 'ultra');
const t0 = Date.now();
await page.goto(`http://localhost:${port}/?auto&noopening${q}`, { waitUntil: 'load' });
await page.waitForFunction(() => window.bm && bm.snap && bm.snap(), null, { timeout: 600000, polling: 1000 });
console.log('ready in', (Date.now() - t0) / 1000, 's');
const info = await page.evaluate(() => ({ W: bm.renderer.W, H: bm.renderer.H, scale: bm.renderer.scale, msaa: bm.renderer.msaa, tier: bm.view.gpu.tier.name }));
console.log(info);
await page.waitForTimeout(+(process.env.WARM||60000));
const f0 = await page.evaluate(() => bm.view.frames || 0);
const fr = await page.evaluate(async () => { let n = 0; const t = performance.now(); await new Promise((r) => { const f = () => { n++; if (performance.now() - t > 30000) r(); else requestAnimationFrame(f); }; requestAnimationFrame(f); }); return n / ((performance.now() - t) / 1000); });
console.log('rAF/s', fr.toFixed(3));
await page.screenshot({ timeout: 600000, path: '/tmp/claude-0/-home-user-bm/546acc8c-b22d-5c8f-8303-c4a7a028a5a9/scratchpad/probe.png' });
await ctx.close();
