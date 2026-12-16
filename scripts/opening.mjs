// npm run test:opening  (builds first, see package.json)
// Plays the forest opening with scripted keyboard input and checks the 60-second rule:
//   radio line starts ≤ 10 s, scanner usable + used ≤ 30 s, Echo trigger ≤ 60 s, no console errors.
// Times are in-game play seconds (game.playTime), so slow machines don't fail the test.
// Saves reports/opening-start.png, opening-scanner.png, opening-tower.png.
// OPENING_SWIFTSHADER=1 forces software WebGL (CI without a GPU; very slow).
import { preview } from 'vite';
import { chromium } from 'playwright';
import { mkdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
if (!existsSync(resolve(root, 'dist/index.html'))) {
  console.error('[opening] dist/ missing, run npm run build first');
  process.exit(1);
}
mkdirSync(resolve(root, 'reports'), { recursive: true });
const LIMITS = { radio_line: 10, scanner_used: 30, echo_trigger: 60 };
const shot = (name) => resolve(root, `reports/${name}.png`);

const server = await preview({ root, preview: { port: 4180, strictPort: false, open: false }, logLevel: 'warn' });
const url = server.resolvedUrls.local[0] + '?smoke';
const soft = !!process.env.OPENING_SWIFTSHADER;
const browser = await chromium.launch({
  args: soft
    ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
    : ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });

const errors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
});
page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
page.on('requestfailed', (req) => errors.push(`requestfailed: ${req.url()} ${req.failure()?.errorText}`));
page.on('response', (res) => res.status() >= 400 && errors.push(`HTTP ${res.status()}: ${res.url()}`));

const WALL = soft ? 900_000 : 180_000;
const state = () => page.evaluate(() => {
  const g = window.__game;
  const p = g.player;
  return {
    t: g.playTime, m: g.metrics, x: p.position.x, z: p.position.z, yaw: p.yaw, pitch: p.pitch,
    focus: g.interaction.focused?.prompt ?? null, scanner: g.scanner.level, objective: g.objectives.current,
    subtitle: document.querySelector('#subtitle:not(.hidden)')?.textContent ?? null, fps: g.renderer.quality.fps,
  };
});
const until = (fn, what) => page.waitForFunction(fn, null, { timeout: WALL, polling: 100 }).catch(() => {
  throw new Error(`timed out waiting for ${what}`);
});
const pathX = (z) => Math.sin(z * 0.045) * 2.6;
const hold = async (key, on) => (on ? page.keyboard.down(key) : page.keyboard.up(key));

/** Turns (arrow keys) until yaw/pitch are within tolerance of the target. */
async function aim(yaw, pitch = 0) {
  for (let i = 0; i < 400; i++) {
    const s = await state();
    const dy = yaw - s.yaw;
    const dp = pitch - s.pitch;
    await hold('ArrowLeft', dy > 0.04);
    await hold('ArrowRight', dy < -0.04);
    await hold('ArrowUp', dp > 0.04);
    await hold('ArrowDown', dp < -0.04);
    if (Math.abs(dy) <= 0.04 && Math.abs(dp) <= 0.04) break;
    await page.waitForTimeout(30);
  }
  for (const k of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) await hold(k, false);
}

const results = {};
try {
  console.log(`[opening] ${url} (${soft ? 'SwiftShader' : 'GPU'})`);
  await page.goto(url, { waitUntil: 'load' });
  await until(() => window.__game?.state === 'playing', 'playing state');

  // 1. Radio speaks
  await until(() => window.__game.metrics.radio_line !== undefined, 'radio line');
  await page.waitForTimeout(600);
  await page.screenshot({ path: shot('opening-start') });

  // 2. Pick up the radio (spawn looks at it)
  await until(() => window.__game.interaction.focused?.prompt === 'Pick up radio', 'radio pickup prompt');
  await page.keyboard.press('KeyE');
  await until(() => window.__game.metrics.scanner_unlocked !== undefined, 'scanner unlock');

  // 3. Turn down the path and open the scanner
  let s = await state();
  await aim(Math.atan2(-(pathX(s.z - 10) - s.x), 10), -0.05);
  await page.keyboard.press('KeyR');
  await until(() => window.__game.scanner.level > 0.95, 'scanner overlay');
  await page.waitForTimeout(500);
  await page.screenshot({ path: shot('opening-scanner') });

  // 4. Walk the trail (W + arrow-key steering towards a point 4 m ahead on the path)
  await hold('KeyW', true);
  for (;;) {
    s = await state();
    if (s.m.echo_trigger !== undefined || s.t > 90) break;
    const tz = s.z - 4;
    const want = Math.atan2(-(pathX(tz) - s.x), -(tz - s.z));
    await hold('ArrowLeft', want - s.yaw > 0.05);
    await hold('ArrowRight', want - s.yaw < -0.05);
    await page.waitForTimeout(40);
  }
  for (const k of ['KeyW', 'ArrowLeft', 'ArrowRight']) await hold(k, false);

  // 5. Look at the tower while the flashlight stutters
  s = await state();
  await aim(Math.atan2(-(pathX(-58) - 7.5 - s.x), -(-58 - s.z)), 0.12);
  await page.screenshot({ path: shot('opening-tower') });
  await page.keyboard.press('KeyR'); // scanner off
  await until(() => window.__game.objectives.current?.id === 'below-zero', 'BELOW ZERO objective');

  s = await state();
  Object.assign(results, s.m);
  console.log('[opening] milestones (play seconds):', s.m, `fps≈${s.fps.toFixed(0)}`);
  for (const [k, lim] of Object.entries(LIMITS)) {
    if (!(s.m[k] <= lim)) errors.push(`${k} at ${s.m[k]} s (limit ${lim} s)`);
  }
} catch (err) {
  errors.push(`opening script: ${err.message}`);
  await page.screenshot({ path: shot('opening-fail') }).catch(() => {});
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}

if (errors.length) {
  console.error(`[opening] FAILED with ${errors.length} error(s):`);
  for (const e of errors) console.error('  - ' + e);
  process.exit(1);
}
console.log('[opening] PASSED');
process.exit(0);
