// node scripts/archive-stills.mjs  (after npm run build)
// Captures the OPENING's "archive footage" stills from the real lab, containment hall and reactor,
// with fixed cameras, into public/assets/textures/archive/*.jpg.
import { preview } from 'vite';
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const out = resolve(root, 'public/assets/textures/archive');
mkdirSync(out, { recursive: true });
const server = await preview({ root, preview: { port: 4196, open: false }, logLevel: 'error' });
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 608 } });
await page.goto(server.resolvedUrls.local[0] + '?smoke');
await page.waitForFunction(() => window.__game?.state === 'playing', null, { timeout: 90_000 });

async function still(name, scene, state, pose, { exposure = 2.6, fill = 6 } = {}) {
  await page.evaluate(([k, state]) => window.__game.scenes.load(k, { fade: false, state }), [scene, state]);
  await page.waitForTimeout(3500);
  await page.evaluate(([pose, exposure, fill]) => {
    const g = window.__game;
    const s = g.scenes.current;
    const p = new Function('s', `return ${pose}`)(s);
    const pl = g.player;
    pl.currPos.set(p.stand[0], pl.currPos.y + 0.2, p.stand[1]);
    pl.prevPos.copy(pl.currPos);
    pl.body.setTranslation(pl.currPos, true);
    g.ui.setHudVisible(false);
    g.viewModel.setHidden(true);
    g.dialogue.clear();
    g.flashlight.on = false;
    g.renderer.renderer.toneMappingExposure = exposure;
    g.health.damage = () => {};
    // freeze the player where the camera is, so proximity effects (holograms, prompts) read right
    g.cameraOverride = (dt, cam) => {
      cam.position.fromArray(p.from);
      cam.lookAt(...p.to);
      cam.fov = p.fov;
      cam.updateProjectionMatrix();
      g.flashlight.on = fill > 0;
    };
  }, [pose, exposure, fill]);
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.__game.dialogue.clear());
  await page.waitForTimeout(100);
  await page.screenshot({ path: resolve(out, `${name}.jpg`), quality: 72, type: 'jpeg' });
  console.log('[archive]', name);
}

const powered = { stage: 'lost', power: true, docs: [], card: false, flags: {} };
await still('lab', 'facility', powered, '{ from: [s.lostPos.x - 3.4, 2.0, s.lostPos.z + 1.7], stand: [s.lostPos.x - 2.9, s.lostPos.z + 1.5], to: [s.lostPos.x, s.lostPos.y + 1.05, s.lostPos.z], fov: 55 }');
// tubes.jpg is a frame of ending B's sleepers (reports/C1-endingB.mp4, letterbox cropped off)
await still('reactor', 'reactor', { stage: 'choice', tuned: [true, true, true] }, '{ stand: [0, 12.4], from: [7.5, 5.2, 11.5], to: [0, 2.4, 0], fov: 58 }', { exposure: 1.2, fill: 0 });
await browser.close();
server.httpServer.close();
