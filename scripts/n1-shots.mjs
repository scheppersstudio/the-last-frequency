// npm run n1  (builds first) — N1 forest opening: cold open frames, the emitter stand, the first Echo.
// Checks: cold open ends ≤10 s and hands control back; skip works; the emitter is reachable ≤30 s;
// the first Echo appears 5–8 s after the pickup, in front of the player. Screenshots: reports/N1-*.png
import { preview } from 'vite';
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
if (!existsSync(resolve(root, 'dist/index.html'))) {
  console.error('[n1] dist/ missing, run npm run build first');
  process.exit(1);
}
const server = await preview({ root, preview: { port: 4193, strictPort: false, open: false }, logLevel: 'warn' });
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(e.message));
const shot = (n) => page.screenshot({ path: resolve(root, `reports/N1-${n}.png`) });
const wait = (ms) => page.waitForTimeout(ms);
const g = (fn, arg) => page.evaluate(fn, arg);
const fails = [];
const check = (ok, what) => {
  console.log(`[n1] ${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) fails.push(what);
};

try {
  // 1. cold open, watched to the end
  await page.goto(base + '?smoke&coldopen&cuts', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game?.scenes?.current?.cold?.started, null, { timeout: 60_000 });
  const t0 = Date.now();
  await wait(700);
  await shot('coldopen-static');
  await wait(1000);
  await shot('coldopen-dad');
  await page.waitForFunction(() => window.__game.scenes.current.cold.t > 4.35, null, { timeout: 15_000 });
  await shot('coldopen-echo');
  await page.waitForFunction(() => window.__game.scenes.current.cold.t > 6.9, null, { timeout: 15_000 });
  await shot('coldopen-2049');
  await page.waitForFunction(() => window.__game.scenes.current.cold.done && window.__game.state === 'playing', null, { timeout: 20_000 });
  const took = (Date.now() - t0) / 1000;
  check(took <= 11, `cold open hands back control in ${took.toFixed(1)} s (≤10 s + load slack)`);
  check(await g(() => window.__game.metrics.cold_open_done !== undefined && window.__game.playTime < 1.5), 'playTime clock waited for the cold open (60-second rule intact)');
  // OPENING cutscene (src/systems/Cutscene.js) right after the cold open
  const hasCut = await g(() => !!window.__game.cutscenes);
  if (hasCut) {
    await page.waitForFunction(() => window.__game.cutscenes.active, null, { timeout: 5_000 }).catch(() => {});
    check(await g(() => window.__game.cutscenes.active), 'OPENING cutscene starts after the cold open');
    await wait(6000);
    await shot('opening-kessler');
    await wait(9000);
    await shot('opening-radio');
    check(await g(() => window.__game.scenes.current.clock < 0.5 && window.__game.scenes.current.stage === 'wait'), 'forest clock (radio timer) waits during the cutscene');
    await page.keyboard.down('Space');
    await wait(1800);
    await page.keyboard.up('Space');
    await page.waitForFunction(() => !window.__game.cutscenes.active, null, { timeout: 10_000 }).catch(() => {});
    check(await g(() => !window.__game.cutscenes.active), 'hold Space skips OPENING');
  } else console.log('[n1] no cutscene player yet: OPENING skipped');
  await page.waitForFunction(() => window.__game.scenes.current.stage === 'crackle', null, { timeout: 8_000 }).catch(() => {});
  check(await g(() => window.__game.scenes.current.stage === 'crackle'), 'radio crackles ~3 s after control returns');
  await shot('wake');

  // 2. skip
  await page.goto(base + '?smoke&coldopen', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game?.scenes?.current?.cold?.started, null, { timeout: 60_000 });
  await wait(1200);
  await page.keyboard.press('Space');
  await wait(300);
  check(await g(() => window.__game.scenes.current.cold.done && window.__game.state === 'playing'), 'Space skips the cold open');

  // 3. the emitter: from the spawn, walk up the road to the stand
  await page.goto(base + '?smoke', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game?.state === 'playing', null, { timeout: 60_000 });
  await wait(1500);
  const info = await g(() => {
    const s = window.__game.scenes.current;
    const p = window.__game.player.position;
    return { case: s.casePos.toArray(), p: p.toArray(), d: s.casePos.distanceTo(p), top: s.caseLabelY - s.casePos.y - 1.15 };
  });
  console.log(`[n1] emitter stand ${info.d.toFixed(1)} m from the spawn, case top ${info.top.toFixed(2)} m above the ground`);
  check(info.d < 30 && info.top > 1.1, 'emitter at eye height, close to the car');
  // face the stand from 9 m away down the road
  const aimAt = async (x, y, z) => g(([x, y, z]) => {
    const gm = window.__game;
    const p = gm.player;
    const e = gm.camera.getWorldPosition(p.position.clone());
    p.yaw = Math.atan2(-(x - e.x), -(z - e.z));
    p.pitch = Math.atan2(y - e.y, Math.hypot(x - e.x, z - e.z));
  }, [x, y, z]);
  const tp = (x, z) => g(([x, z]) => {
    const p = window.__game.player;
    p.currPos.set(x, p.currPos.y + 0.3, z);
    p.prevPos.copy(p.currPos);
    p.body.setTranslation(p.currPos, true);
  }, [x, z]);
  const [cx, cy, cz] = info.case;
  await tp(cx + 1.2, cz + 9);
  await wait(500);
  await aimAt(cx, cy + 1.3, cz);
  await wait(900);
  await shot('emitter-approach');
  await tp(cx + 1.4, cz + 0.6);
  await wait(500);
  await aimAt(cx, cy + 1.3, cz);
  await wait(700);
  await shot('emitter-close');
  const prompt = await g(() => window.__game.interaction.focused?.prompt ?? null);
  check(prompt === 'Take the signal emitter', `pickup prompt in reach (${prompt})`);
  await page.keyboard.press('KeyE');
  const tPick = await g(() => window.__game.scenes.current.clock);
  await wait(600);
  await aimAt(info.case[0] + 1.4, info.case[1] + 1.5, info.case[2] - 20); // turn down the road, like the objective says
  await page.waitForFunction(() => window.__game.enemies.list.some((e) => !e.dead), null, { timeout: 15_000 });
  const spawn = await g(() => {
    const gm = window.__game;
    const e = gm.enemies.list.find((x) => !x.dead);
    const f = gm.camera.getWorldDirection(e.feet.clone()).setY(0).normalize();
    const to = e.feet.clone().sub(gm.player.position).setY(0);
    return { at: gm.scenes.current.clock, dist: to.length(), dot: to.normalize().dot(f), hint: document.querySelector('#hint')?.textContent ?? '', e: e.feet.toArray().map((v) => +v.toFixed(1)), home: e.home?.toArray().map((v) => +v.toFixed(1)), p: gm.player.position.toArray().map((v) => +v.toFixed(1)), n: gm.enemies.list.length, state: e.state };
  });
  if (process.env.N1_VERBOSE) console.log('[n1] spawn', JSON.stringify(spawn));
  const delay = spawn.at - tPick;
  check(delay >= 4.9 && delay <= 8.2, `first Echo ${delay.toFixed(1)} s after the pickup (5–8 s)`);
  check(spawn.dot > 0.5 && spawn.dist > 6, `first Echo in front of the player (${spawn.dist.toFixed(1)} m, facing dot ${spawn.dot.toFixed(2)})`);
  await wait(2600);
  const e = await g(() => window.__game.enemies.list.find((x) => !x.dead)?.feet.toArray());
  if (e) await aimAt(e[0], e[1] + 1.2, e[2]);
  await wait(400);
  await shot('first-echo');
} catch (e) {
  fails.push(e.message);
  console.error('[n1]', e.message);
} finally {
  await browser.close();
  server.httpServer.close();
}
if (errors.length) console.error('[n1] console errors:\n' + errors.slice(0, 8).join('\n'));
console.log(fails.length || errors.length ? `[n1] FAILED (${fails.length} checks, ${errors.length} errors)` : '[n1] PASSED');
process.exitCode = fails.length || errors.length ? 1 : 0;
