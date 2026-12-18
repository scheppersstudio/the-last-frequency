// node scripts/qte-clip.mjs — headed clip of the grab struggle (mash E at 5/s) and a timed dodge:
// reports/QTE-grab.webm + frames reports/QTE-grab-<n>.png.
import { preview } from 'vite';
import { chromium } from 'playwright';
import { resolve } from 'node:path';
import { renameSync, existsSync, mkdirSync } from 'node:fs';
const root = resolve(import.meta.dirname, '..');
const server = await preview({ root, preview: { port: 4207, strictPort: false, open: false }, logLevel: 'warn' });
const browser = await chromium.launch({ headless: false, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const vdir = resolve(root, 'reports/.video');
mkdirSync(vdir, { recursive: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: vdir, size: { width: 1280, height: 720 } } });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
await page.goto(server.resolvedUrls.local[0] + '?smoke&notips&qte=manual');
await page.waitForFunction(() => window.__game?.state === 'playing', null, { timeout: 90000 });
await page.evaluate(() => window.__game.scenes.load('facility'));
await page.waitForFunction(() => window.__game.scenes.currentKey === 'facility' && !window.__game.transitioning, null, { timeout: 90000 });
await page.evaluate(() => {
  const g = window.__game, V = g.camera.position.constructor;
  g.health.damage = () => {};
  g.weapon.unlocked = true;
  g.player.teleport({ x: 0, y: 0, z: -40 });
  g.player.yaw = 0;
  const e = g.enemies.spawn('echo', { position: new V(0, 0, -42), yaw: 0, aware: true });
  window.__e = e;
});
await page.waitForFunction(() => { const g = window.__game, e = window.__e; if (e.state === 'attack' && !g.qte.busy) g.qte.grab(e); return !!g.qte.active; }, null, { timeout: 15000, polling: 50 });
let n = 0;
const t0 = Date.now();
while (await page.evaluate(() => !!window.__game.qte.active) && Date.now() - t0 < 6000) {
  await page.keyboard.press('KeyE');
  if (n++ % 3 === 1) await page.screenshot({ path: resolve(root, `reports/QTE-grab-${n}.png`) });
  await page.waitForTimeout(185);
}
await page.waitForTimeout(200);
await page.screenshot({ path: resolve(root, 'reports/QTE-grab-release.png') });
await page.waitForTimeout(1200);
// a timed dodge prompt (as the boss slam / rockfall use it)
await page.evaluate(() => window.__game.qte.timed({ label: 'DODGE', window: 1.1 }));
await page.waitForTimeout(650);
await page.screenshot({ path: resolve(root, 'reports/QTE-dodge.png') });
await page.keyboard.press('KeyE');
await page.waitForTimeout(800);
const ok = await page.evaluate(() => window.__game.metrics.qte_success !== undefined);
console.log('[qte-clip] after', await page.evaluate(() => { const g = window.__game; return JSON.stringify({ fx: g.qte.fx?.kind ?? null, ending: g.qte.fx?.ending, ts: g.timeScale, fov: g.camera.fov, paused: g.interaction.paused, override: !!g.cameraOverride }); }));
console.log(`[qte-clip] presses ${n} in ${((Date.now() - t0) / 1000).toFixed(1)} s · success ${ok} · errors ${errs.length}`, errs.slice(0, 2));
const vid = await page.video()?.path();
await ctx.close();
await browser.close();
await server.close();
if (vid && existsSync(vid)) renameSync(vid, resolve(root, 'reports/QTE-grab.webm'));
