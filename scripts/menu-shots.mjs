// node scripts/menu-shots.mjs [prefix]   (build first)
// Opens the real title flow (no ?smoke): CLICK TO START -> main menu. Saves screenshots of the
// start gate, the menu, the side panels, the pause menu and the loading screen as
// reports/<prefix>-*.png, and measures the menu frame rate. prefix defaults to 12M-menu-after.
import { preview } from 'vite';
import { chromium } from 'playwright';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const prefix = process.argv[2] ?? '12M-menu-after';
const full = !prefix.includes('before');
const server = await preview({ root, preview: { port: 4183, strictPort: false, open: false }, logLevel: 'warn' });
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(e.message));
const shot = (n) => page.screenshot({ path: resolve(root, `reports/${prefix}-${n}.png`) });
const wait = (ms) => page.waitForTimeout(ms);
const until = (fn, ms = 30_000) => page.waitForFunction(fn, null, { timeout: ms, polling: 100 });

let fps = null;
try {
  await page.goto(server.resolvedUrls.local[0]);
  await until(() => !!document.querySelector('.screen.start'), 60_000);
  await wait(2500);
  await shot('start');
  await page.mouse.click(640, 360);
  await until(() => !!document.querySelector('.screen .menu button[data-a="new"]'));
  await wait(full ? 7000 : 2500);
  await shot('menu');
  if (full) {
    // frame rate over 6 s of the cinematic background
    fps = await page.evaluate(() => new Promise((r) => {
      let n = 0; const t0 = performance.now();
      const f = () => (++n, performance.now() - t0 < 6000 ? requestAnimationFrame(f) : r(n / ((performance.now() - t0) / 1000)));
      requestAnimationFrame(f);
    }));
    await page.keyboard.press('ArrowDown');
    await wait(400);
    await shot('focus');
    for (const a of ['settings', 'controls', 'credits']) {
      await page.click(`.screen button[data-a="${a}"]`);
      await wait(700);
      await shot(a);
    }
    await page.keyboard.press('Escape');
    await wait(400);
    await page.click('.screen button[data-a="new"]');
    await until(() => !!document.querySelector('#loading'), 10_000);
    await wait(250);
    await shot('loading');
    await until(() => !document.querySelector('#loading') || !!document.querySelector('#loading.ready'), 60_000);
    await wait(1800);
    await shot('loaded');
    // pause: Esc releases pointer lock -> pause menu (if the lock was granted)
    await page.evaluate(() => document.exitPointerLock());
    if (await until(() => !!document.querySelector('.screen.mm.pause'), 5000).then(() => true, () => false)) {
      await wait(900);
      await shot('pause');
      await page.click('.screen button[data-a="settings"]');
      await wait(700);
      await shot('pause-settings');
    }
  }
} catch (e) {
  errors.push(`script: ${e.message}`);
  await shot('fail').catch(() => {});
}
console.log(`[menu-shots] ${prefix}: menu fps ${fps ? fps.toFixed(1) : 'n/a'}`);
if (errors.length) console.log('[menu-shots] errors:\n  ' + errors.join('\n  '));
await browser.close();
await server.close();
process.exit(errors.length ? 1 : 0);
