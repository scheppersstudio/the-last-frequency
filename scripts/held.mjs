// npm run held -- <prefix>   (builds first)
// Held items (view-models) on Medium, 1080p: forest idle (emitter), scanning (radio raised in the
// left hand), mid-walk (bob), flashlight off (fill/rim only), and the facility corridor (red light).
// Saves reports/<prefix>-<view>.png and fails on console errors.
import { preview } from 'vite';
import { chromium } from 'playwright';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const prefix = process.argv[2] || 'held';
const server = await preview({ root, preview: { port: 4188, strictPort: false, open: false }, logLevel: 'warn' });
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(() => localStorage.setItem('tlf.quality', 'medium'));
await page.goto(server.resolvedUrls.local[0] + '?smoke');
await page.waitForFunction(() => window.__game?.state === 'playing');
await page.waitForTimeout(1500);
const shot = (name) => page.screenshot({ path: resolve(root, `reports/${prefix}-${name}.png`) });
const place = (x, z, yaw, pitch = -0.05) => page.evaluate(([x, z, yaw, pitch]) => {
  const g = window.__game, p = g.player;
  p.currPos.set(x, p.currPos.y + 0.5, z); p.prevPos.copy(p.currPos); p.body.setTranslation(p.currPos, true);
  p.yaw = yaw; p.pitch = pitch; g.dialogue.clear();
}, [x, z, yaw, pitch]);

await page.evaluate(() => {
  const g = window.__game;
  g.health.damage = () => {};
  g.scenes.load('forest', { fade: false, state: { radio: true, emitter: true, echo: 'defeated', cells: [true, true] } });
});
await page.waitForFunction(() => !window.__game.transitioning && !window.__game.scenes.busy);
await page.waitForTimeout(2500);
const pathX = (z) => Math.sin(z * 0.045) * 2.6;
await place(pathX(-20), -20, 0.05);
await page.waitForTimeout(1200);
await shot('idle');
await page.keyboard.press('KeyR'); // scanner: radio comes up in the left hand
await page.waitForTimeout(900);
await shot('scan');
await page.keyboard.press('KeyR');
await page.waitForTimeout(600);
await page.keyboard.down('KeyW');
await page.waitForTimeout(700);
await shot('walk');
await page.keyboard.up('KeyW');
await page.waitForTimeout(500);
await page.keyboard.press('KeyF'); // torch off: only the view-model fill/rim
await page.waitForTimeout(500);
await shot('dark');
await page.keyboard.press('KeyF');

await page.evaluate(() => window.__game.scenes.load('facility', { fade: false, state: null }));
await page.waitForFunction(() => !window.__game.transitioning && !window.__game.scenes.busy);
await page.waitForTimeout(3000);
// (stay at the facility spawn: a teleport can drop through the stairwell floor)
await page.waitForTimeout(1200);
await shot('facility');
// walk into the corridor wall: the emitter must pull back instead of clipping
await page.evaluate(() => { const p = window.__game.player; p.yaw += Math.PI / 2; p.pitch = 0; });
await page.keyboard.down('KeyW');
await page.waitForTimeout(1600);
await page.keyboard.up('KeyW');
await page.waitForTimeout(400);
await shot('wall');
const retract = await page.evaluate(() => window.__game.viewModel.retract);
console.log('[held] wall retract', retract.toFixed(2));
const info = await page.evaluate(() => {
  const g = window.__game, vm = g.viewModel;
  return { current: vm.current, emitterVisible: vm.items.emitter.visible, draws: g.renderer.renderer.info.render.calls };
});
console.log('[held]', JSON.stringify(info));
await browser.close();
await new Promise((r) => server.httpServer.close(r));
if (errors.length) { console.error('[held] console errors:', errors); process.exit(1); }
console.log('[held] done');
process.exit(0);
