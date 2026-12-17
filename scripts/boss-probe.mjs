// npm run probe:boss  (builds first) — headed: records 10 s of the boss fight (reports/N2-boss.webm) and
// samples the boss's feet + crystal world positions every rendered frame. Fails on a jump
// (a crystal moving > 0.6 m in one frame relative to a smooth path, or feet > 0.5 m in one frame
// outside a charge).
import { preview } from 'vite';
import { chromium } from 'playwright';
import { resolve } from 'node:path';
import { renameSync, existsSync, mkdirSync } from 'node:fs';

const root = resolve(import.meta.dirname, '..');
const headless = process.argv.includes('--headless');
const server = await preview({ root, preview: { port: 4195, strictPort: false, open: false }, logLevel: 'warn' });
const browser = await chromium.launch({ headless, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const vdir = resolve(root, 'reports/.video');
mkdirSync(vdir, { recursive: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: vdir, size: { width: 960, height: 540 } } });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(e.message));
let fail = 0;
try {
  await page.goto(server.resolvedUrls.local[0] + '?smoke');
  await page.waitForFunction(() => window.__game?.state === 'playing', null, { timeout: 60000 });
  await page.evaluate(() => window.__game.scenes.load('reactor'));
  await page.waitForFunction(() => window.__game.scenes.currentKey === 'reactor' && !window.__game.transitioning, null, { timeout: 60000 });
  await page.evaluate(() => { const g = window.__game; g.health.damage = () => {}; });
  await page.waitForFunction(() => window.__game.enemies.list.some((e) => e.kind === 'boss' && e.state !== 'rise' && e.crystals.length), null, { timeout: 40000 });
  // look at the boss's chest: highlight + markers (N2-boss-crystals), then a crystal hit (N2-boss-hit)
  const lookAtBoss = () => page.evaluate(() => {
    const g = window.__game;
    const b = g.enemies.list.find((e) => e.kind === 'boss');
    const p = g.player.position;
    const c = b.crystals[0].pivot.getWorldPosition(p.clone());
    g.player.yaw = Math.atan2(-(c.x - p.x), -(c.z - p.z));
    g.player.pitch = Math.atan2(c.y - (p.y + 1.6), Math.hypot(c.x - p.x, c.z - p.z));
  });
  await page.waitForFunction(() => window.__game.enemies.list.find((e) => e.kind === 'boss')?.state === 'stalk', null, { timeout: 20000 });
  for (let i = 0; i < 12; i++) { await lookAtBoss(); await page.waitForTimeout(40); }
  await page.screenshot({ path: resolve(root, 'reports/N2-boss-crystals.png') });
  await page.evaluate(() => {
    const g = window.__game;
    const b = g.enemies.list.find((e) => e.kind === 'boss');
    window.__crystalEvents = [];
    for (const ev of ['crystal:hit', 'crystal:break', 'boss:pain']) window.__events?.on(ev, () => window.__crystalEvents.push(ev));
    b.hit(1, b.crystals[0].pivot.getWorldPosition(g.player.position.clone()), { weapon: 'cannon', part: 0 });
  });
  await page.waitForTimeout(50);
  await page.screenshot({ path: resolve(root, 'reports/N2-boss-hit.png') });
  // sample every frame for 10 s while the player runs circles (keeps the boss stalking / slamming / charging)
  const run = page.evaluate(() => new Promise((done) => {
    const g = window.__game;
    const b = g.enemies.list.find((e) => e.kind === 'boss');
    const out = [];
    const t0 = performance.now();
    const v = new (g.camera.position.constructor)();
    const f = () => {
      const t = (performance.now() - t0) / 1000;
      out.push({ t, st: b.state, f: [b.feet.x, b.feet.y, b.feet.z], c: b.crystals.map((c) => c.hb.getWorldPosition(v).toArray()) });
      if (t < 10) requestAnimationFrame(f); else done(out);
    };
    requestAnimationFrame(f);
  }));
  const keys = ['KeyW', 'ShiftLeft'];
  for (const k of keys) await page.keyboard.down(k);
  for (let i = 0; i < 40; i++) { await page.keyboard.down('ArrowLeft'); await page.waitForTimeout(120); await page.keyboard.up('ArrowLeft'); await page.waitForTimeout(130); if (i % 8 === 4) { await page.keyboard.press('Space'); } }
  for (const k of keys) await page.keyboard.up(k);
  const samples = await run;
  const evs = await page.evaluate(() => window.__crystalEvents);
  if (!evs?.includes('crystal:hit')) fail++, console.error('[boss-probe] FAIL: no crystal:hit event', JSON.stringify(evs));
  let worstC = 0, worstF = 0, worstJ = 0, at = null, atJ = 0;
  for (let i = 2; i < samples.length; i++) {
    const [a, b2, c] = [samples[i - 2], samples[i - 1], samples[i]];
    const dtA = b2.t - a.t, dtB = c.t - b2.t;
    if (dtA < 0.008 || dtB < 0.008 || dtA > 0.05 || dtB > 0.05) continue; // rAF bursts / page hitches: no usable velocity
    // crystal offset from the feet: how far it jumps on the body in one frame
    for (let k = 0; k < c.c.length; k++) {
      const dev = Math.hypot(...c.c[k].map((x, j) => (x - c.f[j]) - (b2.c[k][j] - b2.f[j])));
      if (dev > worstC) { worstC = dev; at = [c.t.toFixed(2), c.st, k]; }
    }
    // feet: deviation from the straight-line prediction (a skip)
    const pf = a.f.map((x, j) => b2.f[j] + ((b2.f[j] - x) * dtB) / dtA);
    const jerk = Math.hypot(pf[0] - c.f[0], pf[2] - c.f[2]);
    if (c.st !== 'charge' && jerk > worstJ) { worstJ = jerk; atJ = c.t; }
    const step = Math.hypot(c.f[0] - b2.f[0], c.f[2] - b2.f[2]);
    if (c.st !== 'charge' && step > worstF) worstF = step;
  }
  const fps = samples.length / 10;
  console.log(`[boss-probe] ${samples.length} frames (${fps.toFixed(0)} fps) · worst crystal jerk ${worstC.toFixed(3)} m at ${JSON.stringify(at)} · worst feet step ${worstF.toFixed(3)} m · worst feet skip ${worstJ.toFixed(3)} m`);
  const states = {}; for (const s of samples) states[s.st] = (states[s.st] ?? 0) + 1;
  console.log('[boss-probe] states', JSON.stringify(states));
  if (worstC > 0.15) fail++, console.error('[boss-probe] FAIL: crystal jumps on the body');
  if (worstJ > 0.08) fail++, console.error('[boss-probe] FAIL: feet skip');
  if (worstF > 0.5) fail++, console.error('[boss-probe] FAIL: feet teleport');
  if (process.argv.includes("--dump")) console.log(JSON.stringify(samples.filter((s) => Math.abs(s.t - atJ) < 0.12).map((s) => [s.t.toFixed(2), s.st, s.f.map((x) => +x.toFixed(2)), s.c[0]?.map((x) => +x.toFixed(2))])));
} catch (e) {
  fail++;
  console.error('[boss-probe]', e.message);
} finally {
  const vid = await page.video()?.path();
  await ctx.close();
  await browser.close();
  await server.close();
  if (vid && existsSync(vid)) renameSync(vid, resolve(root, 'reports/N2-boss.webm'));
}
for (const e of errors) console.error('[boss-probe] console:', e);
process.exit(fail || errors.length ? 1 : 0);
