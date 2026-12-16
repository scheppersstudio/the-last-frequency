// npm run look -- <prefix> [forest|facility|reactor]   (after npm run build)
// Fixed views on Medium: saves reports/<prefix>-<view>.png and prints draw calls / triangles /
// FPS per view (+ SPLIT / BREAKDOWN / TRIS env for the heaviest draw sources).
//   forest:   start, car, sign, crate, mid-path, tower, cabin
//   reactor:  entrance, node A with two beams, across the ring, the core platform with Mara
//   facility: corridor (emergency light), generator room, junction, lab (the Lost), lab seen from the door, hall
import { preview } from 'vite';
import { chromium } from 'playwright';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const prefix = process.argv[2] || 'look';
const pathX = (z) => Math.sin(z * 0.045) * 2.6;
const sceneName = process.argv[3] || (prefix.includes('facility') ? 'facility' : prefix.includes('reactor') ? 'reactor' : 'forest');
const LIT = { stage: 'lab', power: true };
const HALL = { stage: 'hall', power: true, card: true, doorOpen: true, docs: ['doc_01', 'doc_03', 'doc_04'], lostSeen: true };
// [name, [x, z] | null, look-at [x, y, z], facility state (null = new game), feet y]
const TWO = { stage: 'nodes', tuned: [true, true, false], engaged: false };
const CHOICE = { stage: 'choice', tuned: [true, true, true], flags: { maraSpoke: true } };
const REACTOR = [
  ['entrance', [0, 12.4], [0, 5.2, 0], null],
  ['nodes', [-9.8, 8.4], [3, 4.6, -4], TWO],
  ['ring', [11.6, -3.2], [-3, 3.5, 3], TWO],
  ['heart', [0, 8.6], [0, 2.4, 0], CHOICE],
];
const ONLY = process.env.ONLY; const VIEWS0 = sceneName === 'reactor' ? REACTOR : sceneName === 'facility' ? [
  ['corridor', [0, -1.0], [0, 1.4, -20], null],
  ['generator', [-3.2, -9.6], [-7.5, 0.9, -15.5], null],
  ['junction', [0, -10.4], [-3, 1.2, -13.5], LIT],
  ['lab', [4.2, -30.2], [8.3, 1.5, -22.5], LIT],
  ['labdoor', [-0.6, -26.8], [6, 1.2, -28.3], LIT],
  ['hall', [0.6, -36.2], [0, 1.4, -52], HALL],
] : [
  ['start', null, null],
  ['car', [pathX(-5) - 0.6, -5], [pathX(2.2) + 2.8, 0.6, 2.2]],
  ['sign', [pathX(-3) - 1.7, -3], [pathX(-6) - 3.1, 2.0, -6]],
  ['crate', [pathX(-27.6) - 0.6, -27.6], [pathX(-30) - 1.85, 0.25, -30]],
  ['mid', [pathX(-20), -20], [pathX(-34), 1.6, -34]],
  ['tower', [pathX(-40), -40], [pathX(-58) - 7.5, 6, -58]],
  ['cabin', [pathX(-58) + 2, -58], [pathX(-66) + 1, 1.2, -68]],
];
const VIEWS = ONLY ? VIEWS0.filter((v) => ONLY.split(',').includes(v[0])) : VIEWS0;
const server = await preview({ root, preview: { port: 4186, strictPort: false, open: false }, logLevel: 'warn' });
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(() => localStorage.setItem('tlf.quality', 'medium'));
await page.goto(server.resolvedUrls.local[0] + '?smoke');
await page.waitForFunction(() => window.__game?.state === 'playing');
await page.waitForTimeout(3000);
let loadedState;
for (const [name, pos, look, state] of VIEWS) {
  if (sceneName !== 'forest' && loadedState !== JSON.stringify(state)) {
    loadedState = JSON.stringify(state);
    await page.evaluate(([key, st]) => window.__game.scenes.load(key, { fade: false, state: st }), [sceneName, state]);
    await page.waitForFunction(() => !window.__game.transitioning && !window.__game.scenes.busy);
    await page.waitForTimeout(4000); // let texture uploads / shader compiles settle before measuring
  }
  if (pos) {
    await page.evaluate(([[x, z], [lx, ly, lz]]) => {
      const g = window.__game, p = g.player;
      p.currPos.set(x, 1.0, z); p.prevPos.copy(p.currPos); p.body.setTranslation(p.currPos, true);
      p.yaw = Math.atan2(-(lx - x), -(lz - z));
      p.pitch = Math.atan2(ly - 1.6, Math.hypot(lx - x, lz - z));
      g.dialogue.clear();
    }, [pos, look]);
  }
  await page.waitForTimeout(1200);
  const s = await page.evaluate(() => new Promise((res) => {
    const g = window.__game; let n = 0; const t0 = performance.now();
    const tick = () => { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(tick); else {
      const i = g.renderer.renderer.info.render;
      res({ fps: n / ((performance.now() - t0) / 1000), draws: i.calls, tris: i.triangles });
    } };
    requestAnimationFrame(tick);
  }));
  console.log(`[look] ${name.padEnd(6)} draws ${s.draws}  tris ${(s.tris / 1000).toFixed(1)}k  fps ${s.fps.toFixed(1)}`);
if (process.env.SPLIT) {
    console.log(await page.evaluate(() => new Promise((res) => {
      const g = window.__game; const r = g.renderer.renderer; const out = {};
      const orig = r.render.bind(r);
      r.render = (sc, cam) => { const c0 = r.info.render.calls; orig(sc, cam); const k = (sc.type || 'x') + ':' + (cam.type); out[k] = (out[k] || 0) + r.info.render.calls - c0; };
      const sm = r.shadowMap; const origS = sm.render.bind(sm);
      sm.render = (...a) => { const c0 = r.info.render.calls; origS(...a); out.shadow = (out.shadow || 0) + r.info.render.calls - c0; };
      requestAnimationFrame(() => requestAnimationFrame(() => { r.render = orig; sm.render = origS; res(JSON.stringify(out)); }));
    })));
  }
  if (process.env.FRUSTUM === name) console.log(await page.evaluate(() => {
    const g = window.__game, T = g.player.position.constructor; const cam = g.camera; const out = {};
    const fr = new (window.__THREE_Frustum || Object)();
    g.scene.traverseVisible((o) => { if (!(o.isMesh || o.isPoints || o.isSprite)) return;
      const p = new T(); o.getWorldPosition(p); const d = p.distanceTo(cam.position).toFixed(0);
      const k = o.geometry?.type + '/' + o.material?.type + '/' + (o.parent?.name || o.parent?.type) + '/' + (o.parent?.parent?.name||o.parent?.parent?.type) + (o.isInstancedMesh ? '/inst' : '') + ' d' + (d > 40 ? '40+' : Math.round(d/10)*10);
      out[k] = (out[k] || 0) + 1; });
    return Object.entries(out).sort((a, b) => b[1] - a[1]).map(([k, v]) => v + ' ' + k).join('\n');
  }));
  await page.screenshot({ path: resolve(root, `reports/${prefix}-${name}.png`) });
}
if (process.env.TRIS) {
  console.log(await page.evaluate(() => { const r = []; window.__game.scene.traverse((o) => { if (!o.isMesh || !o.geometry) return; const g = o.geometry; const t = (g.index ? g.index.count : g.attributes.position.count) / 3; const n = o.isInstancedMesh ? o.count : 1; if (!o.visible || !o.parent?.visible) return; r.push([Math.round(t * n), Math.round(t), n, o.name.slice(0, 30), o.material?.name, o.parent?.name]); }); return r.sort((a, b) => b[0] - a[0]).slice(0, 15).map((x) => x.join("\t")).join("\n"); }));
}
if (process.env.BREAKDOWN) {
  const list = await page.evaluate(() => {
    const out = {};
    window.__game.scene.traverseVisible((o) => {
      if (!o.isMesh && !o.isPoints && !o.isSprite && !o.isLine) return;
      const k = `${o.type}:${o.geometry?.type}:${o.material?.type}:${o.parent?.name || o.parent?.type}${o.castShadow ? ' [shadow]' : ''}`;
      out[k] = (out[k] || 0) + 1;
    });
    return Object.entries(out).sort((a, b) => b[1] - a[1]).slice(0, 40);
  });
  console.log(list.map(([k, v]) => `${v}\t${k}`).join('\n'));
}
await browser.close();
await new Promise((r) => server.httpServer.close(r));
if (errors.length) { console.error('[look] console errors:', errors); process.exit(1); }
process.exit(0);
