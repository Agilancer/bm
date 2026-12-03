// How long a 1080p frame takes on the software GPU, at a few settings.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
const ctx = await chromium.launchPersistentContext('/tmp/bm-film-probe2', {
  executablePath: '/usr/bin/google-chrome', headless: true, viewport: { width: 1920, height: 1080 },
  args: ['--headless=new', '--no-sandbox', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--use-vulkan=swiftshader', '--enable-features=Vulkan', '--use-angle=vulkan', '--autoplay-policy=no-user-gesture-required'],
});
const page = ctx.pages()[0] || await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGE ERROR', String(e).slice(0, 300)));
await page.addInitScript((gfx) => { try { localStorage.setItem('velscour.settings', JSON.stringify({ gfx, keep: 'no' })); } catch {} }, process.env.GFX || 'ultra');
const t0 = Date.now();
await page.goto(`http://localhost:8402/?auto&noopening&timer`, { waitUntil: 'load' });
await page.waitForFunction(() => window.bm && bm.snap && bm.snap(), null, { timeout: 600000, polling: 1000 });
console.log('ready in', (Date.now() - t0) / 1000, 's');
await page.evaluate(() => { const r = bm.renderer; window.__done = 0; let last = r.lastDone; setInterval(() => { if (r.lastDone !== last) { last = r.lastDone; window.__done++; } }, 20); });
const measure = async (label, secs) => {
  const a = await page.evaluate(() => window.__done); const t = Date.now();
  await page.waitForTimeout(secs * 1000);
  const b = await page.evaluate(() => window.__done);
  console.log(label, ((Date.now() - t) / 1000 / Math.max(1, b - a)).toFixed(2), 's/frame', b - a, 'frames');
};
await measure('warm ultra', 90);
await measure('ultra', 60);
await page.evaluate(() => { bm.renderer.dropMSAA(); });
await measure('noMSAA', 60);
for (let i = 1; i <= 5; i++) { await page.evaluate(() => bm.renderer.demote()); await measure('demote' + i, 45); }
await ctx.close();
