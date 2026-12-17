// node scripts/n4-map.mjs [scene...]  (needs dist/: npm run build) — dev tool for placing things (N4 memories).
// Prints an ASCII floor map of each scene from physics rays: a digit = floor height in metres (lowest
// surface with headroom), '-' below zero, ' ' no floor / inside a wall, 'S' spawn, letters = interactables (legend below the map),
// '*' = signal memories from src/data/memories.js.
import { preview } from 'vite';
import { chromium } from 'playwright';
import { resolve } from 'node:path';

const MEMS = (await import('../src/data/memories.js').catch(() => null))?.MEMORIES ?? [];

const root = resolve(import.meta.dirname, '..');
const scenes = process.argv.slice(2).length ? process.argv.slice(2) : ['forest', 'facility', 'tunnel', 'reactor'];
const server = await preview({ root, preview: { port: 4196, strictPort: false, open: false }, logLevel: 'warn' });
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
try {
  await page.goto(server.resolvedUrls.local[0] + '?smoke', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game?.state === 'playing', null, { timeout: 90_000 });
  for (const key of scenes) {
    if (key !== 'forest') {
      await page.evaluate((k) => window.__game.scenes.load(k, { fade: false }), key);
      await page.waitForFunction((k) => window.__game.scenes.currentKey === k && !window.__game.transitioning, key, { timeout: 90_000 });
    }
    await page.waitForTimeout(400);
    const out = await page.evaluate(async (mem) => {
      const g = window.__game;
      const p = g.player;
      const sp = g.scenes.current.spawn.position;
      const ref = p.currPos.y - p.centreToFeet;
      const fixed = (c) => c.parent()?.isFixed() ?? true;
      const box = { x0: Math.floor(sp.x - 26), x1: Math.ceil(sp.x + 26), z0: Math.floor(sp.z - 82), z1: Math.ceil(sp.z + 24) };
      const its = g.interaction.targets.map((t) => ({ p: t.prompt, v: t.object.getWorldPosition(sp.clone()) }));
      const rows = [];
      for (let z = box.z1; z >= box.z0; z--) {
        let r = '';
        for (let x = box.x0; x <= box.x1; x++) {
          // every surface under (x, z) from 6 m above the spawn down: the lowest one with 1.7 m of headroom
          // (roof tops of rooms would otherwise read as floor); the char is its height in metres
          let c = ' ';
          let from = ref + 6;
          let above = Infinity;
          for (let k = 0; k < 80 && from > ref - 8; k++) {
            const hit = g.physics.castRay({ x, y: from, z }, { x: 0, y: -1, z: 0 }, 14, p.collider, fixed);
            if (!hit) break;
            if (hit.distance <= 0.02) {
              from -= 0.2; // started inside a slab: step through it
              above = from;
              continue;
            }
            const fy = from - hit.distance;
            if (above - fy >= 1.7) c = fy < -0.5 ? '-' : String(Math.min(9, Math.round(fy)));
            above = fy;
            from = fy - 0.05;
          }
          r += c;
        }
        rows.push(r);
      }
      const put = (x, z, ch) => {
        const i = box.z1 - Math.round(z), j = Math.round(x) - box.x0;
        if (rows[i] && j >= 0 && j < rows[i].length) rows[i] = rows[i].slice(0, j) + ch + rows[i].slice(j + 1);
      };
      const legend = [];
      its.forEach((t, i) => {
        const ch = String.fromCharCode(65 + (i % 26));
        put(t.v.x, t.v.z, ch);
        legend.push(`${ch} ${t.p} (${t.v.x.toFixed(1)}, ${t.v.y.toFixed(1)}, ${t.v.z.toFixed(1)})`);
      });
      for (const m of mem.filter((m) => m.scene === g.scenes.currentKey)) put(m.pos[0], m.pos[2], '*');
      put(sp.x, sp.z, 'S');
      return { box, ref, sp: [sp.x, sp.y, sp.z], rows, legend };
    }, MEMS);
    console.log(`\n=== ${key}  spawn ${out.sp.map((v) => v.toFixed(1)).join(', ')}  feet y ${out.ref.toFixed(2)}  x ${out.box.x0}..${out.box.x1} (left→right), z ${out.box.z1} (top) .. ${out.box.z0}`);
    out.rows.forEach((r, i) => console.log(String(out.box.z1 - i).padStart(4) + ' |' + r + '|'));
    console.log(out.legend.join('\n'));
  }
} finally {
  await browser.close();
  await server.close();
}
