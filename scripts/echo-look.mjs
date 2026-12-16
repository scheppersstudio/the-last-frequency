// node scripts/echo-look.mjs  (after npm run build)
// Spawns the Echo 3.5 m in front of the player in the forest and saves one screenshot per
// animation state: reports/echo-<state>.png. Fails on console errors.
import { preview } from 'vite';
import { chromium } from 'playwright';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const server = await preview({ root, preview: { port: 4187, strictPort: false, open: false }, logLevel: 'warn' });
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(server.resolvedUrls.local[0] + '?smoke');
await page.waitForFunction(() => window.__game?.state === 'playing');
await page.waitForTimeout(1500);
await page.evaluate(() => {
  const g = window.__game;
  g.dialogue.clear();
  const p = g.player;
  const x = Math.sin(-20 * 0.045) * 2.6; // on the forest path, looking down it (-z)
  p.currPos.set(x, 1.0, -20); p.prevPos.copy(p.currPos); p.body.setTranslation(p.currPos, true);
  p.updateCamera(1, 0);
  p.yaw = 0;
  p.pitch = -0.08;
  p.updateCamera(1, 0);
  const fwd = g.camera.getWorldDirection(p.position.clone()).setY(0).normalize();
  const pos = p.position.clone().addScaledVector(fwd, 3.6).setY(0);
  window.__echo = g.enemies.spawnEcho({ position: pos, yaw: Math.atan2(-fwd.x, -fwd.z), patrolRadius: 0.01 });
  window.__echo.cfg.sight = 0; // stays put for the photos
  window.__echo.cfg.hearSprint = 0;
});
const shots = [
  ['idle', (e) => e.setState('idle')],
  ['patrol', (e) => e.setState('patrol')],
  ['chase', (e) => { e.cfg.chaseSpeed = 0; e.setState('chase'); }],
  ['attack', (e) => { e.cfg.attackRange = 99; e.cfg.attackDamage = 0; e.setState('attack'); }],
  ['stunned', (e) => e.setState('stunned')],
  ['dissolve', (e) => e.hit(3)],
];
for (const [name, fn] of shots) {
  await page.evaluate(`(${fn.toString()})(window.__echo); window.__echo.pauseFor = 99;`);
  await page.waitForTimeout(name === 'dissolve' ? 600 : 900);
  await page.screenshot({ path: resolve(root, `reports/echo-${name}.png`) });
  if (name === 'attack') for (const ms of [250, 500]) {
    await page.waitForTimeout(ms === 250 ? 250 : 250);
    await page.screenshot({ path: resolve(root, `reports/echo-attack-${ms}.png`) });
  }
  console.log('[echo-look]', name, await page.evaluate(() => ({ state: window.__echo.state, clip: window.__echo.currentKey, tris: window.__game.renderer.renderer.info.render.triangles })));
}
await browser.close();
await new Promise((r) => server.httpServer.close(r));
if (errors.length) { console.error('[echo-look] errors', errors); process.exit(1); }
