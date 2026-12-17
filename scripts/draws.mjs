// node scripts/draws.mjs [--headed] — draw-call budget per spot: renders a frame at each spot and attributes every
// draw (main pass vs shadow pass) to the object path that issued it. Forest spots: start (spawn), wreck, tower,
// cabin; plus one spot per other area. Budget: forest ≤ 100, others ≤ 90 (total renderer.info calls per frame).
import { preview } from 'vite';
import { chromium } from 'playwright';
import { resolve } from 'node:path';
const root = resolve(import.meta.dirname, '..');
const headed = process.argv.includes('--headed');
const detail = process.argv.includes('--detail');
const server = await preview({ root, preview: { port: 4202, strictPort: false, open: false }, logLevel: 'warn' });
const browser = await chromium.launch({ headless: !headed, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
await page.goto(server.resolvedUrls.local[0] + '?smoke&notips');
await page.waitForFunction(() => window.__game?.state === 'playing', null, { timeout: 90000 });
await page.evaluate(() => {
  const g = window.__game;
  const r = g.renderer.renderer;
  const orig = r.renderBufferDirect.bind(r);
  window.__draws = null;
  r.renderBufferDirect = (camera, scene, geometry, material, object, group) => {
    if (window.__draws) {
      const shadow = !!(material.isMeshDepthMaterial || material.isMeshDistanceMaterial);
      const path = [];
      for (let o = object; o && o !== g.scene && path.length < 6; o = o.parent) path.unshift(o.name || o.type);
      const wp = object.getWorldPosition(new (g.camera.position.constructor)());
      window.__draws.push({ shadow, path: path.join('/'), mat: material.name || material.type, geo: geometry.type, inst: object.isInstancedMesh ? object.count : 0, at: `${wp.x.toFixed(0)},${wp.y.toFixed(0)},${wp.z.toFixed(0)} d${(object.geometry.boundingSphere ? object.geometry.boundingSphere.center.clone().applyMatrix4(object.matrixWorld) : wp).distanceTo(g.camera.position).toFixed(0)} r${((object.geometry.boundingSphere?.radius ?? 0) * object.getWorldScale(wp.clone()).x).toFixed(1)}` });
    }
    return orig(camera, scene, geometry, material, object, group);
  };
});
const pathX = (z) => Math.sin(z * 0.045) * 2.6;
// [name, scene, feet [x, z] | null, look-at [x, y, z] | null]
const ONLY = process.env.ONLY?.split(',');
const SPOTS0 = [
  ['forest-start', 'forest', null, null],
  ['forest-wreck', 'forest', 'car', 'car'],
  ['forest-tower', 'forest', [pathX(-48), -48], [pathX(-58) - 7.5, 8, -58]],
  ['forest-cabin', 'forest', [pathX(-60), -60], [pathX(-66) - 0.9, 1.5, -68.2]],
  ['facility', 'facility', [0, -1], [0, 1.4, -20]],
  ['tunnel', 'tunnel', [0, -31.5], [0, 1.2, -42]],
  ['reactor', 'reactor', [3.2, 11.4], [-3, 2.2, -8]],
];
const SPOTS = ONLY ? SPOTS0.filter((x) => ONLY.includes(x[0])) : SPOTS0;
let over = 0;
for (const [name, key, at, look] of SPOTS) {
  const cur = await page.evaluate(() => window.__game.scenes.currentKey);
  if (cur !== key) {
    await page.evaluate((k) => window.__game.scenes.load(k), key);
    await page.waitForFunction((k) => window.__game.scenes.currentKey === k && !window.__game.transitioning, key, { timeout: 90000 });
  }
  const r = await page.evaluate(async ([at, look, detailAll]) => {
    const g = window.__game;
    const s = g.scenes.current;
    const V = g.camera.position.constructor;
    if (at === 'car') {
      const c = s.carPos;
      at = [c.x + 3.2, c.z - 4.5];
      look = [c.x, 0.8, c.z];
    }
    if (at) g.player.teleport({ x: at[0], y: s.heightAt ? s.heightAt(at[0], at[1]) : 0, z: at[1] });
    await new Promise((res) => setTimeout(res, 600));
    if (look) {
      const p = g.player.position;
      g.player.yaw = Math.atan2(-(look[0] - p.x), -(look[2] - p.z));
      g.player.pitch = Math.atan2(look[1] - (p.y + 1.6), Math.hypot(look[0] - p.x, look[2] - p.z));
    }
    await new Promise((res) => setTimeout(res, 1500));
    let best = null;
    for (let i = 0; i < 4; i++) {
      window.__draws = [];
      await new Promise((res) => requestAnimationFrame(res));
      window.__draws = [];
      await new Promise((res) => requestAnimationFrame(res));
      const calls = g.renderer.renderer.info.render.calls;
      const d = window.__draws;
      window.__draws = null;
      if (!best || d.length > best.d.length) best = { d, calls };
    }
    const groups = {};
    for (const x of best.d) {
      const k = detailAll ? `${x.shadow ? 'S ' : '  '}${x.path} | ${x.geo} | ${x.mat} | ${x.at}` : `${x.shadow ? 'S ' : '  '}${x.path.split('/').slice(0, 3).join('/')}`;
      groups[k] = (groups[k] ?? 0) + 1;
    }
    return { calls: best.calls, total: best.d.length, shadow: best.d.filter((x) => x.shadow).length, groups };
  }, [at, look, process.argv.includes('--all')]);
  const limit = key === 'forest' ? 100 : 90;
  if (r.calls > limit) over++;
  console.log(`[draws] ${name.padEnd(13)} calls ${String(r.calls).padStart(3)} (meshes ${r.total}, shadow ${r.shadow}) ${r.calls > limit ? `OVER ${limit}` : 'ok'}`);
  if (detail) for (const [k, n] of Object.entries(r.groups).sort((a, b) => b[1] - a[1]).slice(0, process.argv.includes('--all') ? 400 : 40)) console.log(`         ${String(n).padStart(3)}  ${k}`);
}
await browser.close();
await server.close();
process.exit(over ? 1 : 0);
