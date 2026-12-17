// node scripts/wreck-shots.mjs [TAG]  (after npm run build)
// Stills of the crashed car from fixed views round it (reports/<TAG>-wreck-*.png) + the FPS there.
import { preview } from 'vite';
import { chromium } from 'playwright';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const TAG = process.argv[2] ?? 'C2';
const VIEWS = {
  spawn: null, // the player's first view (first, before the player is moved)
  front: [[-2.6, 1.35, -5.6], [0, 0.7, -2]], // the crumpled nose, smashed headlight, tree
  driver: [[-3.6, 1.5, -0.4], [0, 0.9, -0.6]], // driver's side: dents, airbag through the window, glass
  skid: [[-1.6, 1.7, 7.5], [-0.6, 0, 2.5]], // the skid marks into the ditch
};
const server = await preview({ root, preview: { port: 4198, strictPort: false, open: false }, logLevel: 'error' });
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(server.resolvedUrls.local[0] + '?smoke');
await page.waitForFunction(() => window.__game?.state === 'playing' && window.__game.scenes.currentKey === 'forest', null, { timeout: 90_000 });
await page.waitForTimeout(2500);
const fps = {};
for (const [name, v] of Object.entries(VIEWS)) {
  await page.evaluate((v) => {
    const g = window.__game;
    const s = g.scenes.current;
    g.ui.setHudVisible(false);
    g.dialogue.clear();
    if (v) {
      // stand the player under the camera so the flashlight lights what it sees
      const pl = g.player;
      const at = s.carLocal(...v[0]);
      pl.currPos.set(at.x, pl.currPos.y, at.z);
      pl.prevPos.copy(pl.currPos);
      pl.body.setTranslation(pl.currPos, true);
    }
    g.cameraOverride = v ? (dt, cam) => {
      cam.position.copy(s.carLocal(...v[0]));
      cam.lookAt(s.carLocal(...v[1]));
    } : null;
  }, v);
  await page.waitForTimeout(2500);
  fps[name] = await page.evaluate(() => Math.round(window.__game.renderer.quality.fps));
  await page.screenshot({ path: resolve(root, `reports/${TAG}-wreck-${name}.png`) });
}
console.log('[wreck] fps', JSON.stringify(fps), errors.length ? `errors: ${errors.join(' | ')}` : 'no errors');
await browser.close();
server.httpServer.close();
