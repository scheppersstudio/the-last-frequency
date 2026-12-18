// node scripts/ai-check.mjs [boss|echo|brute|crawler|sleeper|group ...]  — headed AI check with video.
// The "player" walks a loop (around obstacles) and makes noise; the enemy must keep up. Per run:
//   stuck: total time it wanted to move (chase/stalk/investigate) but covered < 25 % of its speed
//   states: time per state · damage: what hit the player and how hard · strikes landed
// Videos: reports/AI-<name>.webm; a frame every 2 s: reports/AI-<name>-<n>.png (look at them).
import { preview } from 'vite';
import { chromium } from 'playwright';
import { resolve } from 'node:path';
import { renameSync, existsSync, mkdirSync } from 'node:fs';

const root = resolve(import.meta.dirname, '..');
const want = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const RUNS = {
  // [scene, enemy kind(s), spawn [x,z][], player loop [x,z][], seconds]
  boss: ['reactor', ['boss'], [], [[0, 11], [8, 7.5], [11, 0], [8, -7.5], [0, -11], [-8, -7.5], [-11, 0], [-8, 7.5]], 40],
  echo: ['facility', ['echo'], [[0, -64]], [[-5, -40], [5, -40], [5, -60], [-5, -60]], 25],
  brute: ['facility', ['brute'], [[0, -64]], [[-5, -40], [5, -40], [5, -60], [-5, -60]], 25],
  crawler: ['facility', ['crawler'], [[0, -64]], [[-5, -40], [5, -40], [5, -60], [-5, -60]], 25],
  sleeper: ['facility', ['echo'], [[-9, -16]], [[-1, -14], [0, -24], [0, -6], [-1, -14]], 25], // generator room door + corridor
  group: ['facility', ['echo', 'echo', 'brute'], [[-4, -64], [4, -64], [0, -66]], [[-5, -40], [5, -40], [5, -60], [-5, -60]], 25],
};
const list = want.length ? want : Object.keys(RUNS);
const server = await preview({ root, preview: { port: 4205, strictPort: false, open: false }, logLevel: 'warn' });
const browser = await chromium.launch({ headless: process.argv.includes('--headless'), args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const vdir = resolve(root, 'reports/.video');
mkdirSync(vdir, { recursive: true });
let bad = 0;
for (const name of list) {
  const [scene, kinds, spawns, loop, secs] = RUNS[name];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: vdir, size: { width: 960, height: 540 } } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(server.resolvedUrls.local[0] + '?smoke&notips&qte=manual');
  await page.waitForFunction(() => window.__game?.state === 'playing', null, { timeout: 90000 });
  await page.evaluate((k) => window.__game.scenes.load(k), scene);
  await page.waitForFunction((k) => window.__game.scenes.currentKey === k && !window.__game.transitioning, scene, { timeout: 90000 });
  await page.evaluate(([kinds, spawns, loop]) => {
    const g = window.__game;
    const V = g.camera.position.constructor;
    window.__ai = { dmg: [], strikes: 0, unstick: 0 };
    const hurt = g.health.damage.bind(g.health);
    g.health.damage = (n, src) => { window.__ai.dmg.push([+g.playTime.toFixed(1), n, src?.state ?? src?.kind ?? String(src)]); g.health.hp = Math.max(30, g.health.hp - n); };
    void hurt;
    window.__events.on('enemy:strike', () => window.__ai.strikes++);
    window.__events.on('boss:unstick', () => window.__ai.unstick++);
    if (kinds[0] !== 'boss') {
      g.enemies.clear();
      kinds.forEach((k, i) => g.enemies.spawn(k, { position: new V(spawns[i][0], 0, spawns[i][1]), yaw: 0, aware: true }));
    }
    g.player.teleport({ x: loop[0][0], y: 0, z: loop[0][1] });
  }, [kinds, spawns, loop]);
  if (kinds[0] === 'boss') await page.waitForFunction(() => window.__game.enemies.list.some((e) => e.kind === 'boss' && e.state !== 'rise'), null, { timeout: 40000 });
  // sample + drive: the player walks the loop (keyboard), shooting a pulse now and then (noise)
  const t0 = Date.now();
  const sample = page.evaluate(([secs]) => new Promise((done) => {
    const g = window.__game;
    const st = {};
    let stuck = 0;
    let last = performance.now();
    const prev = new Map();
    const f = () => {
      const now = performance.now();
      const dt = (now - last) / 1000;
      last = now;
      for (const e of g.enemies.list) {
        if (e.dead) continue;
        st[`${e.kind}:${e.state}`] = (st[`${e.kind}:${e.state}`] ?? 0) + dt;
        const p = prev.get(e);
        const wants = ['chase', 'stalk', 'investigate', 'patrol'].includes(e.state) && e.speed > 0.8;
        if (p && wants && dt > 0) {
          const v = Math.hypot(e.feet.x - p[0], e.feet.z - p[1]) / dt;
          if (v < e.speed * 0.25) stuck += dt;
        }
        prev.set(e, [e.feet.x, e.feet.z]);
      }
      if (g.playTime < secs + 3 && now - window.__aiT0 < secs * 1000) requestAnimationFrame(f);
      else done({ st, stuck });
    };
    window.__aiT0 = performance.now();
    requestAnimationFrame(f);
  }), [secs]);
  let wp = 1;
  let shot = 0;
  await page.keyboard.down('KeyW');
  while (Date.now() - t0 < secs * 1000) {
    const s = await page.evaluate(([tx, tz]) => {
      const g = window.__game, p = g.player.position;
      g.player.yaw = Math.atan2(-(tx - p.x), -(tz - p.z));
      g.player.pitch = 0;
      return Math.hypot(tx - p.x, tz - p.z);
    }, loop[wp]);
    if (s < 1.2) wp = (wp + 1) % loop.length;
    if (Date.now() - t0 > (shot + 1) * 2000) {
      shot++;
      await page.evaluate(() => {
        const g = window.__game, p = g.player.position;
        const e = g.enemies.list.filter((x) => !x.dead).sort((a, b) => a.feet.distanceTo(p) - b.feet.distanceTo(p))[0];
        if (!e) return;
        const h = e.kind === 'boss' ? 2.6 : (e.cfg?.height ?? 1.8) * 0.7;
        g.player.yaw = Math.atan2(-(e.feet.x - p.x), -(e.feet.z - p.z));
        g.player.pitch = Math.atan2(e.feet.y + h - (p.y + 1.6), Math.hypot(e.feet.x - p.x, e.feet.z - p.z));
      });
      await page.waitForTimeout(120);
      await page.screenshot({ path: resolve(root, `reports/AI-${name}-${shot}.png`) });
      if (shot % 3 === 0) await page.evaluate(() => window.__game.noise?.emit(window.__game.player.position, 20, 'shot', true));
    }
    await page.waitForTimeout(80);
  }
  await page.keyboard.up('KeyW');
  const r = await sample;
  const ai = await page.evaluate(() => window.__ai);
  const states = Object.entries(r.st).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', ');
  const byAtk = {};
  for (const [, n, src] of ai.dmg) byAtk[src] = (byAtk[src] ?? 0) + n;
  console.log(`[ai] ${name.padEnd(7)} stuck ${r.stuck.toFixed(1)} s · hits ${ai.dmg.length} (${Object.entries(byAtk).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'}) · unstick ${ai.unstick}`);
  console.log(`[ai]         states: ${states}`);
  if (errs.length) console.log('[ai] errors', errs.slice(0, 3));
  if (r.stuck > secs * 0.15 || errs.length) bad++;
  const vid = await page.video()?.path();
  await ctx.close();
  if (vid && existsSync(vid)) renameSync(vid, resolve(root, `reports/AI-${name}.webm`));
}
await browser.close();
await server.close();
process.exit(bad ? 1 : 0);
