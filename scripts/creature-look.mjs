// node scripts/creature-look.mjs [kind ...]  (after npm run build)
// Spawns each creature 4 m in front of the player on the forest path, frozen, and saves
// reports/13C-after-<kind>.png (in-game light) and reports/13C-lit-<kind>.png (bright studio
// light, to judge the textures). Prints tris/draws. Fails on console errors.
import { preview } from 'vite';
import { chromium } from 'playwright';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const kinds = process.argv.slice(2).length ? process.argv.slice(2) : ['echo', 'brute', 'crawler', 'sleeper', 'listener'];
const server = await preview({ root, preview: { port: 4189, strictPort: false, open: false }, logLevel: 'warn' });
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(server.resolvedUrls.local[0] + '?smoke');
await page.waitForFunction(() => window.__game?.state === 'playing');
await page.waitForTimeout(1500);

for (const kind of kinds) {
  const dist = kind === 'listener' ? 5 : kind === 'crawler' ? 2.6 : kind === 'brute' ? 3.2 : 2.6;
  await page.evaluate(({ kind, dist }) => {
    const g = window.__game;
    g.dialogue.clear();
    for (const e of g.enemies.list) e.dispose();
    g.enemies.list = [];
    const p = g.player;
    const x = Math.sin(-20 * 0.045) * 2.6;
    p.currPos.set(x, 1.0, -20); p.prevPos.copy(p.currPos); p.body.setTranslation(p.currPos, true);
    p.yaw = 0;
    p.pitch = kind === 'listener' ? 0.22 : kind === 'crawler' ? -0.3 : 0.02;
    p.updateCamera(1, 0);
    const fwd = g.camera.getWorldDirection(p.position.clone()).setY(0).normalize();
    const pos = p.position.clone().addScaledVector(fwd, dist).setY(0);
    const e = g.enemies.spawn(kind, { position: pos, yaw: Math.atan2(-fwd.x, -fwd.z) + (kind === 'crawler' ? 1.0 : 0.4), patrolRadius: 0.01, front: pos });
    e.cfg.sight = 0; e.cfg.hearSprint = 0; e.cfg.hearWalk = 0; e.cfg.touch = 0;
    e.setState(kind === 'sleeper' ? 'sleep' : 'idle');
    e.pauseFor = 999;
    window.__c = e;
  }, { kind, dist });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: resolve(root, `reports/13C-after-${kind}.png`) });
  const info = await page.evaluate(() => {
    const g = window.__game; const e = window.__c;
    return { model: !!e.model, clip: e.currentKey, eyes: e.eyes?.length ?? 0, core: !!e.core, clips: Object.keys(e.clips ?? {}), tris: g.renderer.renderer.info.render.triangles, calls: g.renderer.renderer.info.render.calls };
  });
  console.log('[creature-look]', kind, JSON.stringify(info));
  // studio light: judge the material
  await page.evaluate(() => {
    const g = window.__game;
    const lights = [];
    const L = g.scene.children.find((o) => o.isHemisphereLight)?.constructor;
    const D = g.scene.children.find((o) => o.isDirectionalLight)?.constructor;
    if (L) { const h = new L(0xffffff, 0x404040, 3); g.scene.add(h); lights.push(h); }
    if (D) { const d = new D(0xffffff, 3); d.position.copy(g.camera.position).add({ x: 2, y: 3, z: 1 }); d.target = window.__c.object; g.scene.add(d); lights.push(d); }
    window.__lights = lights;
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: resolve(root, `reports/13C-lit-${kind}.png`) });
  await page.evaluate(() => window.__lights.forEach((l) => l.removeFromParent()));
}
await browser.close();
await new Promise((r) => server.httpServer.close(r));
if (errors.length) { console.error('[creature-look] errors', errors); process.exit(1); }
