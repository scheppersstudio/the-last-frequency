// npm run test:death  (builds first)
// An Echo is spawned next to the player and attacks until the player dies.
// Checks: health drops, SIGNAL LOST screen appears, Retry restores the checkpoint
// (forest, 100 HP, playing), Esc → "Restart from checkpoint" works, no console errors.
// Saves reports/03-death.png.
import { preview } from 'vite';
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { startRadioBot } from './lib/radioBot.mjs';

const root = resolve(import.meta.dirname, '..');
if (!existsSync(resolve(root, 'dist/index.html'))) {
  console.error('[death] dist/ missing, run npm run build first');
  process.exit(1);
}
const server = await preview({ root, preview: { port: 4184, strictPort: false, open: false }, logLevel: 'warn' });
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
startRadioBot(page); // F1: V when Mara has a line
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(`console.error: ${m.text()}`));
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('response', (r) => r.status() >= 400 && errors.push(`HTTP ${r.status()}: ${r.url()}`));
const until = (fn, what, timeout = 60_000) => page.waitForFunction(fn, null, { timeout, polling: 100 }).catch(() => {
  throw new Error(`timed out waiting for ${what}`);
});
const info = () => page.evaluate(() => {
  const g = window.__game;
  return { state: g.state, scene: g.scenes.currentKey, hp: g.health.hp, dead: g.health.dead, busy: g.scenes.busy,
    pos: g.player.position.toArray(), echoes: g.enemies.list.length, objective: g.objectives.current?.id };
});

try {
  await page.goto(server.resolvedUrls.local[0] + '?smoke');
  await until(() => window.__game?.state === 'playing', 'playing');
  await page.waitForTimeout(1000);
  const start = await info();

  // Spawn an Echo right in front of the player, already aware, and let it attack.
  await page.evaluate(() => {
    const g = window.__game;
    const p = g.player.position;
    const fwd = g.camera.getWorldDirection(p.clone()).setY(0).normalize();
    const pos = p.clone().addScaledVector(fwd, -2.6); // behind (the car is in front)
    g.enemies.spawnEcho({ position: pos.setY(0), yaw: Math.atan2(fwd.x, fwd.z), aware: true });
  });
  await until(() => window.__game.health.hp < 100, 'first damage', 20_000);
  console.log('[death] took damage:', Math.round((await info()).hp), 'HP');
  await until(() => window.__game.state === 'dead', 'death', 30_000);
  await until(() => !!document.querySelector('.screen.gameover [data-a="retry"]'), 'SIGNAL LOST screen', 10_000);
  await page.waitForTimeout(700);
  await page.screenshot({ path: resolve(root, 'reports/03-death.png') });
  console.log('[death] SIGNAL LOST shown');

  await page.click('.screen.gameover [data-a="retry"]');
  await until(() => window.__game.state === 'playing' && !window.__game.scenes.busy && !window.__game.transitioning, 'retry → playing', 30_000);
  const after = await info();
  console.log('[death] after retry', after);
  if (after.scene !== 'forest') errors.push(`retry loaded ${after.scene}`);
  if (after.hp !== 100) errors.push(`hp after retry ${after.hp}`);
  if (after.echoes !== 0) errors.push(`${after.echoes} Echo(es) still alive after retry`);
  const d = Math.hypot(after.pos[0] - start.pos[0], after.pos[2] - start.pos[2]);
  if (d > 1.5) errors.push(`retry position ${d.toFixed(2)} m from checkpoint`);

  // Pause menu: Esc → Restart from checkpoint
  await page.keyboard.press('Escape');
  await until(() => window.__game.state === 'paused' && !!document.querySelector('[data-a="restart"]'), 'pause menu', 5000);
  await page.click('[data-a="restart"]');
  await until(() => window.__game.state === 'playing' && !window.__game.scenes.busy && !window.__game.transitioning, 'restart → playing', 30_000);
  console.log('[death] pause → restart from checkpoint OK');

  // Mid-encounter checkpoint: debug-teleport past the tower trigger, let the Echo win,
  // Retry must bring back THE FIRST ECHO with the Echo respawned at the tower.
  await page.evaluate(() => {
    const p = window.__game.player;
    p.currPos.set(Math.sin(-43 * 0.045) * 2.6, 1.0, -43);
    p.prevPos.copy(p.currPos);
    p.body.setTranslation(p.currPos, true);
    p.yaw = 0;
  });
  await until(() => /^first-echo(-weapon)?$/.test(window.__game.objectives.current?.id) && window.__game.enemies.list.length === 1, 'echo encounter', 10_000);
  // N2: Echoes are blind; a still player is never found, so the bot makes noise (a shout every 1.5 s)
  const shout = setInterval(() => page.evaluate(() => {
    const g = window.__game;
    if (g.state === 'playing') g.noise?.emit(g.player.position, 25, 'shout', true);
  }).catch(() => {}), 1500);
  await until(() => window.__game.state === 'dead', 'death at the tower', 60_000).finally(() => clearInterval(shout));
  await until(() => !!document.querySelector('.screen.gameover [data-a="retry"]'), 'SIGNAL LOST (2)', 10_000);
  await page.click('.screen.gameover [data-a="retry"]');
  await until(() => window.__game.state === 'playing' && !window.__game.scenes.busy && !window.__game.transitioning, 'retry (2)', 30_000);
  const mid = await info();
  console.log('[death] mid-encounter retry', { objective: mid.objective, echoes: mid.echoes, z: mid.pos[2].toFixed(1), hp: mid.hp });
  // No emitter yet in this test, so the forest asks for the crate first (first-echo-weapon).
  if (!/^first-echo(-weapon)?$/.test(mid.objective ?? '')) errors.push(`objective after mid retry: ${mid.objective}`);
  if (mid.echoes !== 1) errors.push(`expected the Echo to respawn, got ${mid.echoes}`);
  if (!(mid.pos[2] < -40)) errors.push(`mid retry position z=${mid.pos[2]}`);
} catch (err) {
  errors.push(`death script: ${err.message}`);
  await page.screenshot({ path: resolve(root, 'reports/death-fail.png') }).catch(() => {});
  console.error('[death] last state', await info().catch(() => null));
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
if (errors.length) {
  console.error(`[death] FAILED with ${errors.length} error(s):`);
  for (const e of errors) console.error('  - ' + e);
  process.exit(1);
}
console.log('[death] PASSED');
process.exit(0);
