// node scripts/hide-scan.mjs <scene> [x0 x1 z0 z1] — top-down walkable map from the physics world (dev aid for
// placing hide spots). '.' floor, '#' blocked/no floor, 'W' floor cell hugging a wall (candidate), 'S' spawn.
import { preview } from 'vite';
import { chromium } from 'playwright';
import { resolve } from 'node:path';
const root = resolve(import.meta.dirname, '..');
const [key = 'facility', ...b] = process.argv.slice(2);
const server = await preview({ root, preview: { port: 4196, strictPort: false, open: false }, logLevel: 'warn' });
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
await page.goto(server.resolvedUrls.local[0] + '?smoke');
await page.waitForFunction(() => window.__game?.state === 'playing', null, { timeout: 60000 });
if (key !== 'forest') {
  await page.evaluate((k) => window.__game.scenes.load(k), key);
  await page.waitForFunction((k) => window.__game.scenes.currentKey === k && !window.__game.transitioning, key, { timeout: 60000 });
}
const out = await page.evaluate(([bounds]) => {
  const g = window.__game;
  const V = g.camera.position.constructor;
  const sp = g.player.position.clone(); if (bounds[4] !== undefined) sp.y = Number(bounds[4]);
  const [x0, x1, z0, z1] = bounds.length >= 4 ? bounds.slice(0, 4).map(Number) : [sp.x - 30, sp.x + 30, sp.z - 80, sp.z + 10];
  const step = 1;
  const rows = [];
  const pc = g.player.collider;
  const ray = (o, d, l) => g.physics.castRay(o, d, l, pc);
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (let z = z0; z <= z1; z += step) {
    let row = '';
    for (let x = x0; x <= x1; x += step) {
      const top = new V(x, sp.y + 2.2, z);
      const h = ray(top, new V(0, -1, 0), 8);
      if (!h || h.distance < 0.5) { row += '#'; continue; }
      const fy = top.y - h.distance;
      if (Math.abs(fy - sp.y) > 1.5) { row += '~'; continue; }
      const o = new V(x, fy + 1, z);
      const ds = dirs.map(([dx, dz]) => ray(o, new V(dx, 0, dz), 4)?.distance ?? 4);
      const wall = ds.some((d) => d < 0.8) && ds.some((d) => d > 1.8);
      if (Math.abs(x - sp.x) < 0.5 && Math.abs(z - sp.z) < 0.5) row += 'S';
      else row += wall ? 'W' : '.';
    }
    rows.push(`${String(z).padStart(5)} ${row}`);
  }
  return { sp: [sp.x, sp.y, sp.z], x0, rows, nav: g.scenes.current.nav ?? null };
}, [b]);
console.log(`scene ${key} spawn ${out.sp.map((v) => v.toFixed(1))} x0=${out.x0}`);
console.log(out.rows.join('\n'));
if (out.nav) console.log(JSON.stringify(out.nav).slice(0, 1500));
await browser.close();
await server.close();
