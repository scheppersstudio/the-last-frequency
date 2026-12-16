// npm run shots  (after npm run build)
// Fixed camera views of the forest for art review: assets (car, tree group, cabin + hatch)
// and lighting checkpoints (start, mid-path, tower). Saves reports/<name>.png.
// Uses the debug teleport through window.__game (?smoke mode), not gameplay.
import { preview } from 'vite';
import { chromium } from 'playwright';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const pathX = (z) => Math.sin(z * 0.045) * 2.6;
const VIEWS = [
  // name, feet position [x, z], look-at [x, y, z]
  ['light-start', null, null],
  ['light-mid', [pathX(-20), -20], [pathX(-34), 1.6, -34]],
  ['light-tower', [pathX(-40), -40], [pathX(-58) - 7.5, 6, -58]],
  ['asset-car', [pathX(-3) - 0.5, -3.5], [pathX(1) + 3.1, 0.8, 1]],
  ['asset-trees', [pathX(-12), -12], [pathX(-12) - 9, 4, -16]],
  ['asset-cabin', [pathX(-58) + 2, -58], [pathX(-66) + 1, 1.2, -68]],
  ['asset-emitter', [pathX(-20), -20], [pathX(-24), 1.0, -24], { equip: 'emitter' }],
  ['asset-echo', [pathX(-20), -20], [pathX(-24), 1.5, -24], { echo: [pathX(-23.5), -23.5] }],
];

const server = await preview({ root, preview: { port: 4185, strictPort: false, open: false }, logLevel: 'warn' });
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(server.resolvedUrls.local[0] + '?smoke');
await page.waitForFunction(() => window.__game?.state === 'playing');
await page.waitForTimeout(2500);
const only = process.argv.slice(2);
for (const [name, pos, look, extra] of VIEWS) {
  if (only.length && !only.includes(name)) continue;
  if (pos) {
    await page.evaluate(([[x, z], [lx, ly, lz]]) => {
      const g = window.__game;
      const p = g.player;
      p.currPos.set(x, 1.0, z);
      p.prevPos.copy(p.currPos);
      p.body.setTranslation(p.currPos, true);
      const eyeY = 1.6;
      p.yaw = Math.atan2(-(lx - x), -(lz - z));
      p.pitch = Math.atan2(ly - eyeY, Math.hypot(lx - x, lz - z));
      g.dialogue.clear();
    }, [pos, look]);
  }
  if (extra?.equip) {
    await page.evaluate((item) => {
      const g = window.__game;
      g.viewModel.setHidden(false);
      g.viewModel.equip(item, true);
    }, extra.equip);
  }
  if (extra?.echo) {
    await page.evaluate(([x, z]) => {
      const g = window.__game;
      g.enemies.spawnEcho({ position: new g.player.position.constructor(x, 0, z), yaw: 0 });
    }, extra.echo);
  }
  await page.waitForTimeout(900);
  await page.screenshot({ path: resolve(root, `reports/${name}.png`) });
  console.log(`[shots] reports/${name}.png`);
}
await browser.close();
await new Promise((r) => server.httpServer.close(r));
if (errors.length) {
  console.error('[shots] console errors:', errors);
  process.exit(1);
}
process.exit(0);
