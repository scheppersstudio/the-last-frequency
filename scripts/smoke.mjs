// npm run test:smoke  (builds first, see package.json)
// Serves dist/ with `vite preview`, opens it in Chromium, holds S for a moment so the
// controller runs, waits 10 s, fails on any console error / page error / failed request,
// and saves reports/smoke.png.
// SMOKE_URL=http://localhost:5173/ node scripts/smoke.mjs  -> test a running dev server instead.
import { preview } from 'vite';
import { chromium } from 'playwright';
import { mkdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const external = process.env.SMOKE_URL;
if (!external && !existsSync(resolve(root, 'dist/index.html'))) {
  console.error('[smoke] dist/ missing, run npm run build first');
  process.exit(1);
}
mkdirSync(resolve(root, 'reports'), { recursive: true });

const server = external ? null : await preview({ root, preview: { port: 4179, strictPort: false, open: false }, logLevel: 'warn' });
const url = (external ?? server.resolvedUrls.local[0]) + '?smoke';

const browser = await chromium.launch({
  // Real GPU via ANGLE/D3D11 (like the opening/death tests). SwiftShader now runs the
  // forest at ~2 FPS, and the 0.1 s dt clamp turns that into a failed walk check.
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });

const errors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  else if (process.env.SMOKE_VERBOSE) console.log(`[page:${msg.type()}] ${msg.text()}`);
});
page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
page.on('requestfailed', (req) => errors.push(`requestfailed: ${req.url()} ${req.failure()?.errorText}`));
page.on('response', (res) => {
  if (res.status() >= 400) errors.push(`HTTP ${res.status()}: ${res.url()}`);
});

let exitCode = 0;
try {
  console.log(`[smoke] opening ${url}`);
  await page.goto(url, { waitUntil: 'load' });
  // the forest can take > 4 s to build on a busy iGPU: wait for the real state, not a fixed time
  await page.waitForFunction(() => window.__game?.state === 'playing' && !window.__game.scenes.busy, null, { timeout: 30_000, polling: 100 }).catch(() => {});
  await page.waitForTimeout(800);
  // Walk (backwards: the spawn faces the crashed car) and toggle the flashlight twice.
  const start = await page.evaluate(() => window.__game?.player.position.toArray());
  await page.keyboard.down('KeyS');
  await page.waitForTimeout(1800);
  await page.keyboard.up('KeyS');
  await page.keyboard.press('KeyF'); // off
  await page.waitForTimeout(1500);
  await page.keyboard.press('KeyF'); // on again
  await page.waitForTimeout(2700);

  const state = await page.evaluate(() => {
    const g = window.__game;
    if (!g) return null;
    return {
      state: g.state,
      scene: g.scenes?.currentKey,
      pos: g.player?.position.toArray(),
      quality: g.renderer?.quality.level,
      fps: g.renderer?.quality.fps,
      draws: g.renderer?.renderer.info.render.calls,
      debugVisible: !!document.querySelector('#debug:not(.hidden)'),
    };
  });
  console.log('[smoke] game state', state);
  if (!state || state.scene !== 'forest' || state.state !== 'playing') errors.push('game did not reach playing state in forest');
  else {
    const moved = Math.hypot(state.pos[0] - start[0], state.pos[2] - start[2]);
    if (!(moved > 0.3)) errors.push(`player did not move (moved ${moved.toFixed(2)} m)`);
  }
  if (state?.debugVisible) errors.push('debug overlay visible without F3');

  await page.screenshot({ path: resolve(root, 'reports/smoke.png') });
  console.log('[smoke] saved reports/smoke.png');
} catch (err) {
  errors.push(`smoke script: ${err.message}`);
} finally {
  await browser.close();
  if (server) await new Promise((r) => server.httpServer.close(r));
}

if (errors.length) {
  console.error(`[smoke] FAILED with ${errors.length} error(s):`);
  for (const e of errors) console.error('  - ' + e);
  exitCode = 1;
} else {
  console.log('[smoke] PASSED (no console errors)');
}
process.exit(exitCode);
