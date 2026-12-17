// node scripts/holes.mjs — fine-grid floor check (0.1 m) where the fullrun bot fell through: the facility
// stairwell and the reactor ring walkway. Prints points with no floor within 2.5 m below the walk level,
// and tries a capsule drop at the reported fall spot (reactor 7, 5.3).
import { preview } from 'vite';
import { chromium } from 'playwright';
import { resolve } from 'node:path';
const root = resolve(import.meta.dirname, '..');
const server = await preview({ root, preview: { port: 4197, strictPort: false, open: false }, logLevel: 'warn' });
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
await page.goto(server.resolvedUrls.local[0] + '?smoke');
await page.waitForFunction(() => window.__game?.state === 'playing', null, { timeout: 60000 });
let bad = 0;
for (const [key, region] of [['facility', 'stair'], ['reactor', 'ring']]) {
  await page.evaluate((k) => window.__game.scenes.load(k), key);
  await page.waitForFunction((k) => window.__game.scenes.currentKey === k && !window.__game.transitioning, key, { timeout: 60000 });
  await page.waitForTimeout(300);
  const r = await page.evaluate((region) => {
    const g = window.__game;
    const p = g.player;
    const fixed = (c) => c.parent()?.isFixed() ?? true;
    const holes = [];
    const test = (x, z, top, maxDrop) => {
      const hit = g.physics.castRay({ x, y: top, z }, { x: 0, y: -1, z: 0 }, maxDrop, p.collider, fixed);
      return hit ? top - hit.distance : null;
    };
    if (region === 'stair') {
      // stairwell: x ±1.4, z 0.6..7.8 (top landing 3.2 at z>5, ramp down to 0 at z 0.5)
      for (let z = 0.6; z <= 7.8; z += 0.1) for (let x = -1.35; x <= 1.35; x += 0.1) {
        const f = test(x, z, 5.5, 8);
        if (f === null || f < -0.3) holes.push([+x.toFixed(2), +z.toFixed(2), f]);
      }
    } else {
      for (let rr = 6.9; rr <= 14.6; rr += 0.1) for (let a = 0; a < 360; a += 0.8) {
        const x = Math.sin((a * Math.PI) / 180) * rr, z = Math.cos((a * Math.PI) / 180) * rr;
        const f = test(x, z, 2.5, 4);
        if (f === null || f < -0.3) holes.push([+x.toFixed(2), +z.toFixed(2), f]);
      }
    }
    return holes;
  }, region);
  console.log(`[holes] ${key} ${region}: ${r.length} points without floor`, JSON.stringify(r.slice(0, 40)));
  bad += r.length;
  // drop the real capsule at the reported spots and watch it for 2 s
  const spots = key === 'reactor' ? [[7, 5.3], [-7, 5.3], [0, 9], [8.8, 0]] : [[0, 6], [0, 3], [0, 1.2], [0.9, 4.5]];
  for (const [x, z] of spots) {
    const y = await page.evaluate(async ([x, z, top]) => {
      const g = window.__game, p = g.player;
      p.teleport({ x, y: top, z });
      await new Promise((r) => setTimeout(r, 2000));
      return p.position.y;
    }, [x, z, key === 'reactor' ? 0.3 : 3.5]);
    console.log(`[holes] ${key} capsule at (${x}, ${z}) after 2 s: y = ${y.toFixed(2)}`);
    if (y < -1) bad++;
  }
}
await browser.close();
await server.close();
process.exit(bad ? 1 : 0);
