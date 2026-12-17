// npm run fps  (builds first) — REAL frame rate on this machine: headed Chromium (not headless),
// 1920x1080 at device scale 1, quality Medium. Per area: 3 s settle, then 20 s of frames while the
// camera sweeps ±50° (a player looking around). Average FPS and 1% low (mean of the slowest 1 %
// of frames). The auto quality drop is blocked during the run (logged if it tried), so the numbers
// are Medium's. ONLY=forest-start,reactor-boss limits the areas; SECONDS=20 the length.
// Writes reports/15Q-fps.json.
import { preview } from 'vite';
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const SECONDS = Number(process.env.SECONDS || 20);
const pathX = (z) => Math.sin(z * 0.045) * 2.6;
const BOSS = { stage: 'boss' };
// [area, scene, [x, z] | null (spawn), look-at [x, y, z] | null, scene state, setup]
const AREAS = [
  ['menu', 'menu'],
  ['forest-start', 'forest', null, null],
  ['forest-tower', 'forest', [pathX(-40), -40], [pathX(-58) - 7.5, 6, -58]],
  ['forest-deep', 'forest', [pathX(-36) + 6.4, -36], [pathX(-40) + 26, 1.8, -40]],
  ['facility-start', 'facility', [0, 7], [0, 2.6, -8], null],
  ['generator', 'facility', [-3.2, -9.6], [-7.5, 0.9, -15.5], null],
  ['corridor', 'facility', [0, -1.0], [0, 1.4, -20], null],
  ['tunnel', 'tunnel', [0, -31.5], [0, 1.2, -42], null, 'ambush'],
  ['reactor-boss', 'reactor', [3.2, 11.4], [-3, 2.2, -8], BOSS, 'boss'],
];
const ONLY = process.env.ONLY?.split(',');
const areas = ONLY ? AREAS.filter((a) => ONLY.includes(a[0])) : AREAS;

const server = await preview({ root, preview: { port: 4190, strictPort: false, open: false }, logLevel: 'warn' });
const browser = await chromium.launch({
  headless: false,
  args: ['--force-device-scale-factor=1', '--window-position=0,0', '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--disable-features=CalculateNativeWinOcclusion'], // a covered window must not drop to 1 fps
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(() => localStorage.setItem('tlf.quality', 'medium'));

/** 20 s of rAF frame times while the camera sweeps; quality auto-drop blocked. */
const measure = () => page.evaluate((seconds) => new Promise((res) => {
  const g = window.__game; // undefined on the main menu (the game is created on NEW GAME)
  const q = g?.renderer.quality;
  if (q && !q.pinned) { q.pinned = true; q.drops = 0; q.set = () => { q.drops++; }; } // Medium for the whole run
  const drops0 = q?.drops ?? 0;
  const p = g?.player, yaw0 = p?.yaw ?? 0;
  const dts = [];
  let last = 0, t0 = 0, maxDraws = 0;
  const tick = (now) => {
    if (!t0) t0 = now;
    else dts.push(now - last);
    last = now;
    const t = (now - t0) / 1000;
    if (p && g?.state === 'playing') p.yaw = yaw0 + 0.87 * Math.sin((t / 10) * Math.PI * 2);
    if (g) maxDraws = Math.max(maxDraws, g.renderer.renderer.info.render.calls);
    if (t < seconds) return requestAnimationFrame(tick);
    const sorted = [...dts].sort((a, b) => b - a);
    const worst = sorted.slice(0, Math.max(1, Math.round(dts.length / 100)));
    const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
    const c = g?.renderer.renderer.domElement ?? document.querySelector('canvas') ?? { width: 0, height: 0 };
    res({
      avg: dts.length / (dts.reduce((s, x) => s + x, 0) / 1000), low1: 1000 / mean(worst), worstMs: sorted[0],
      frames: dts.length, maxDraws, tris: g?.renderer.renderer.info.render.triangles ?? 0, level: q?.level ?? 'menu', drops: (q?.drops ?? 0) - drops0,
      canvas: `${c.width}x${c.height}`, enemies: g?.enemies?.list.filter((e) => !e.dead).length ?? 0,
    });
  };
  requestAnimationFrame(tick);
}), SECONDS);

/** Window to the front, measure; a throttled result (< 5 fps: covered or unfocused window) is retried once. */
async function measureArea() {
  for (let i = 0; ; i++) {
    await page.bringToFront();
    await page.waitForTimeout(500);
    const r = await measure();
    if (r.avg >= 5 || i >= 1) return { ...r, throttled: r.avg < 5 };
    console.log('[fps] window throttled (covered?), measuring again');
  }
}

const results = [];
try {
  await page.goto(server.resolvedUrls.local[0] + '?smoke');
  await page.waitForFunction(() => window.__game?.state === 'playing', null, { timeout: 120_000 });
  await page.evaluate(() => { window.__game.health.damage = () => {}; window.__game.dialogue.clear(); });
  await page.waitForTimeout(Number(process.env.SETTLE || 3) * 1000);
  let loaded = 'forest';
  for (const [name, sceneKey, pos, look, state, setup] of areas) {
    if (sceneKey === 'menu') {
      await page.goto(server.resolvedUrls.local[0]);
      await page.waitForSelector('.screen.mm', { timeout: 120_000 });
      await page.mouse.click(960, 540);
      await page.waitForSelector('button[data-a="new"]', { timeout: 60_000 });
      await page.waitForTimeout(Number(process.env.SETTLE || 3) * 1000);
      const r = await measureArea();
      results.push({ area: name, ...r });
      console.log(`[fps] ${name.padEnd(15)} avg ${r.avg.toFixed(1)}  1%low ${r.low1.toFixed(1)}  draws ${r.maxDraws}  ${r.canvas} ${r.level}${r.drops ? ' (auto-drop blocked x' + r.drops + ')' : ''}`);
      await page.goto(server.resolvedUrls.local[0] + '?smoke');
      await page.waitForFunction(() => window.__game?.state === 'playing', null, { timeout: 120_000 });
      await page.evaluate(() => { window.__game.health.damage = () => {}; });
      loaded = 'forest';
      continue;
    }
    if (sceneKey !== loaded || state !== undefined && sceneKey !== 'forest') {
      await page.evaluate(([k, st]) => window.__game.scenes.load(k, { fade: false, state: st }), [sceneKey, state]);
      await page.waitForFunction(() => !window.__game.transitioning && !window.__game.scenes.busy && window.__game.state === 'playing', null, { timeout: 120_000 });
      await page.evaluate(() => { window.__game.health.damage = () => {}; });
      loaded = sceneKey;
      await page.waitForTimeout(3000);
    }
    if (pos) {
      await page.evaluate(([[x, z], [lx, ly, lz]]) => {
        const g = window.__game, p = g.player;
        p.currPos.set(x, 1.0, z); p.prevPos.copy(p.currPos); p.body.setTranslation(p.currPos, true);
        p.yaw = Math.atan2(-(lx - x), -(lz - z));
        p.pitch = Math.atan2(ly - 1.6, Math.hypot(lx - x, lz - z));
      }, [pos, look]);
    }
    if (setup === 'boss') {
      await page.waitForFunction(() => window.__game.enemies.list.some((e) => e.kind === 'boss' && e.state !== 'rise'), null, { timeout: 30_000 }).catch(() => {});
      await page.evaluate(() => { // the Listener plus three Echoes on screen
        const g = window.__game, p = g.player.position, b = g.enemies.list.find((e) => e.kind === 'boss');
        for (let i = 0; i < 3; i++) {
          const a = -0.6 + i * 0.6, d = b ? b.feet.clone().sub(p).setY(0).normalize() : { x: 0, z: -1 };
          const yaw = Math.atan2(d.x, d.z) + a;
          g.enemies.spawnEcho({ position: p.clone().add({ x: Math.sin(yaw) * 6, y: 0, z: Math.cos(yaw) * 6 }).setY(0), yaw: yaw + Math.PI, aware: true });
        }
        if (b) { const v = b.feet.clone().sub(g.player.currPos); g.player.yaw = Math.atan2(-v.x, -v.z); g.player.pitch = 0.12; }
      });
    }
    await page.evaluate((names) => { // HIDE=a,b (debug): hide scene objects by name to find the cost
      window.__game.dialogue.clear();
      if (names.length) window.__game.scene.traverse((o) => { if (names.includes(o.name)) o.visible = false; });
    }, process.env.HIDE ? process.env.HIDE.split(',') : []);
    if (process.env.SHADOWS === '0') await page.evaluate(() => { window.__game.renderer.renderer.shadowMap.enabled = false; window.__game.scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => (m.needsUpdate = true)); }); });
    await page.waitForTimeout(setup ? 2500 : 3000);
    const r = await measureArea();
    results.push({ area: name, ...r });
    console.log(`[fps] ${name.padEnd(15)} avg ${r.avg.toFixed(1)}  1%low ${r.low1.toFixed(1)}  worst ${r.worstMs.toFixed(0)}ms  draws ${r.maxDraws}  tris ${(r.tris / 1000).toFixed(0)}k  enemies ${r.enemies}  ${r.canvas} ${r.level}${r.drops ? ' (auto-drop blocked x' + r.drops + ')' : ''}`);
  }
} catch (e) {
  errors.push(e.message);
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
const gpu = 'Intel Iris Xe (headed Chromium, 1920x1080, DSF 1, Medium)';
writeFileSync(resolve(root, 'reports/15Q-fps.json'), JSON.stringify({ gpu, seconds: SECONDS, results, errors }, null, 1));
if (errors.length) { console.error('[fps] errors:', errors); process.exit(1); }
const under = results.filter((r) => r.avg < 40);
console.log(under.length ? `[fps] UNDER 40: ${under.map((r) => r.area).join(', ')}` : '[fps] all areas ≥ 40 FPS');
