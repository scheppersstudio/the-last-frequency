// npm run test:opening  (builds first, see package.json)
// Plays the whole forest with scripted keyboard/mouse input:
//   radio → scanner → supply case (emitter) → first Echo (scripted shots) → cellar hatch lock
//   (tune 88.6 while two waves climb out of the ground: 3 Echoes, then 2 + a Brute) → facility.
// Checks the 60-second rule (radio line ≤10 s, scanner used ≤30 s, Echo trigger ≤60 s) and
// fails on any console error. Times are in-game play seconds (game.playTime).
// Screenshots: reports/opening-start.png, opening-scanner.png, 03-echo.png, 03-combat.png, opening-hatch.png
// OPENING_SWIFTSHADER=1 forces software WebGL (very slow).
import { preview } from 'vite';
import { chromium } from 'playwright';
import { mkdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { makeDriver } from './lib/drive.mjs';
import { startRadioBot } from './lib/radioBot.mjs';

const root = resolve(import.meta.dirname, '..');
if (!existsSync(resolve(root, 'dist/index.html'))) {
  console.error('[opening] dist/ missing, run npm run build first');
  process.exit(1);
}
mkdirSync(resolve(root, 'reports'), { recursive: true });
const LIMITS = { radio_line: 10, scanner_used: 30, echo_trigger: 60 };
const REQUIRED = ['emitter_pickup', 'echo_defeated', 'hatch_locked', 'hatch_lock_tuned', 'hatch_waves_clear', 'hatch'];
const shot = (name) => resolve(root, `reports/${name}.png`);

const server = await preview({ root, preview: { port: 4180, strictPort: false, open: false }, logLevel: 'warn' });
const url = server.resolvedUrls.local[0] + '?smoke';
const soft = !!process.env.OPENING_SWIFTSHADER;
const browser = await chromium.launch({
  args: soft
    ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
    : ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
startRadioBot(page); // F1: V when Mara has a line

const errors = [];
page.on('console', (msg) => msg.type() === 'error' && errors.push(`console.error: ${msg.text()}`));
page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
page.on('requestfailed', (req) => errors.push(`requestfailed: ${req.url()} ${req.failure()?.errorText}`));
page.on('response', (res) => res.status() >= 400 && errors.push(`HTTP ${res.status()}: ${res.url()}`));

const WALL = soft ? 900_000 : 120_000;
const state = () => page.evaluate(() => {
  const g = window.__game;
  const p = g.player;
  const target = (prompt) => {
    const t = g.interaction.targets.find((e) => e.prompt === prompt);
    if (!t) return null;
    const v = t.object.getWorldPosition(new p.position.constructor());
    return [v.x, v.y, v.z];
  };
  const echo = g.enemies.list.find((e) => !e.dead && e.state !== 'dissolve');
  return {
    t: g.playTime, m: g.metrics, x: p.position.x, z: p.position.z, yaw: p.yaw, pitch: p.pitch, hp: g.health.hp,
    focus: g.interaction.focused?.prompt ?? null, scene: g.scenes.currentKey, objective: g.objectives.current?.id,
    charges: g.weapon.charges, fps: g.renderer.quality.fps, shots: g.weapon.shots ?? 0, lastShot: g.weapon.lastShot,
    caseAt: target('Take the signal emitter'), hatchAt: target('Open the cellar hatch'),
    echo: echo ? { x: echo.feet.x, y: echo.feet.y, z: echo.feet.z, state: echo.state, hits: echo.hits } : null,
  };
});
const until = (fn, what, timeout = WALL) => page.waitForFunction(fn, null, { timeout, polling: 100 }).catch(() => {
  throw new Error(`timed out waiting for ${what}`);
});
const pathX = (z) => Math.sin(z * 0.045) * 2.6;
const release = async (keys) => { for (const k of keys) await page.keyboard.up(k); };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const yawTo = (s, x, z) => Math.atan2(-(x - s.x), -(z - s.z));
const pitchTo = (s, x, y, z) => Math.atan2(y - 1.6, Math.hypot(x - s.x, z - s.z));

/** One precise turning step: holds arrow keys just long enough to cover the error. */
async function turnStep(dYaw, dPitch) {
  const keys = [];
  if (Math.abs(dYaw) > 0.012) keys.push([dYaw > 0 ? 'ArrowLeft' : 'ArrowRight', Math.abs(dYaw) / 1.9]);
  if (Math.abs(dPitch) > 0.02) keys.push([dPitch > 0 ? 'ArrowUp' : 'ArrowDown', Math.abs(dPitch) / 1.4]);
  if (!keys.length) return true;
  for (const [k] of keys) await page.keyboard.down(k);
  const ms = Math.min(150, Math.max(...keys.map(([, sec]) => sec)) * 1000);
  await page.waitForTimeout(Math.max(8, ms));
  await release(keys.map(([k]) => k));
  return false;
}

async function aim(yawFn, pitchFn, tries = 60) {
  for (let i = 0; i < tries; i++) {
    const q = await state();
    if (await turnStep(wrap(yawFn(q) - q.yaw), pitchFn(q) - q.pitch)) return q;
  }
  return state();
}

/** Hold W and steer (yaw) towards (x, z) until within `stop` metres. */
async function walkTo(x, z, stop = 0.8, maxT = 40) {
  await page.keyboard.down('KeyW');
  const t0 = (await state()).t;
  for (;;) {
    const q = await state();
    if (Math.hypot(x - q.x, z - q.z) < stop || q.t - t0 > maxT) break;
    const d = wrap(yawTo(q, x, z) - q.yaw);
    await page.keyboard[d > 0.05 ? 'down' : 'up']('ArrowLeft');
    await page.keyboard[d < -0.05 ? 'down' : 'up']('ArrowRight');
    await page.waitForTimeout(30);
  }
  await release(['KeyW', 'ArrowLeft', 'ArrowRight']);
}

/** Walk along the path until z < zEnd (steering towards a point 4 m ahead). */
async function walkPath(zEnd, stopWhen = () => false) {
  await page.keyboard.down('KeyW');
  for (;;) {
    const q = await state();
    if (q.z < zEnd || stopWhen(q) || q.t > 150) break;
    const tz = q.z - 4;
    const d = wrap(yawTo(q, pathX(tz), tz) - q.yaw);
    await page.keyboard[d > 0.05 ? 'down' : 'up']('ArrowLeft');
    await page.keyboard[d < -0.05 ? 'down' : 'up']('ArrowRight');
    await page.waitForTimeout(30);
  }
  await release(['KeyW', 'ArrowLeft', 'ArrowRight']);
}

let s;
try {
  console.log(`[opening] ${url} (${soft ? 'SwiftShader' : 'GPU'})`);
  await page.goto(url, { waitUntil: 'load' });
  await until(() => window.__game?.state === 'playing', 'playing state');

  // 1. Radio speaks, pick it up (the spawn looks at it)
  await until(() => window.__game.metrics.radio_line !== undefined, 'radio line');
  await page.waitForTimeout(600);
  await page.screenshot({ path: shot('opening-start') });
  await until(() => window.__game.interaction.focused?.prompt === 'Pick up the radio', 'radio pickup prompt');
  await page.keyboard.press('KeyE');
  await until(() => window.__game.metrics.scanner_unlocked !== undefined, 'scanner unlock');

  // 2. Turn down the path, open the scanner
  await aim((q) => yawTo(q, pathX(q.z - 10), q.z - 10), () => -0.05);
  await page.keyboard.press('KeyR');
  await until(() => window.__game.scanner.level > 0.95, 'scanner overlay');
  await page.waitForTimeout(500);
  await page.screenshot({ path: shot('opening-scanner') });

  // 3. Follow the trail to the supply case, take the emitter
  s = await state();
  const [cx, cy, cz] = s.caseAt;
  await walkPath(cz + 2.2);
  await walkTo(cx + 1.1, cz + 0.5, 0.35);
  await page.keyboard.press('KeyR'); // close the scanner (radio back on the belt)
  await aim((q) => yawTo(q, cx, cz), (q) => pitchTo(q, cx, cy, cz)); // N1: the case sits on a stand at eye height
  await until(() => window.__game.interaction.focused?.prompt === 'Take the signal emitter', 'emitter prompt', 10_000);
  await page.keyboard.press('KeyE');
  await until(() => window.__game.weapon.unlocked && window.__game.viewModel.current === 'emitter', 'emitter held', 10_000);

  // 4. F1: the first Echo comes to us 2–3 s after the pickup, where we look and in range
  const picked = (await state()).t;
  await aim((q) => yawTo(q, pathX(q.z - 12), q.z - 12), () => 0);
  await until(() => window.__game.metrics.echo_trigger !== undefined, 'early Echo (2–3 s after the pickup)', 8_000);
  await until(() => window.__game.enemies.list.length > 0, 'Echo spawn', 10_000);
  const echoDelay = (await state()).t - picked;
  console.log(`[opening] first Echo ${echoDelay.toFixed(1)} s after the emitter pickup`);
  if (echoDelay > 3.6) throw new Error(`first Echo came ${echoDelay.toFixed(1)} s after the pickup (want 2–3 s)`);
  {
    const q = await state();
    const d = Math.hypot(q.echo.x - q.x, q.echo.z - q.z);
    const off = Math.abs(wrap(yawTo(q, q.echo.x, q.echo.z) - q.yaw));
    console.log(`[opening] first Echo ${d.toFixed(1)} m away, ${(off * 57.3).toFixed(0)}° off the view`);
    if (d > 9.5 || off > 0.8) throw new Error(`first Echo not in view / range (${d.toFixed(1)} m, ${(off * 57.3).toFixed(0)}°)`);
  }

  // 5. Fight: aim at the Echo's chest and fire when lined up
  let shots = 0;
  let echoShot = false;
  const fightStart = (await state()).t;
  for (;;) {
    s = await state();
    if (s.m.echo_defeated !== undefined || s.hp <= 0 || s.t - fightStart > 60) break;
    if (!s.echo) {
      await page.waitForTimeout(100);
      continue;
    }
    const e = s.echo;
    const dYaw = wrap(yawTo(s, e.x, e.z) - s.yaw);
    const dPitch = pitchTo(s, e.x, e.y + 1.25, e.z) - s.pitch;
    const dist = Math.hypot(e.x - s.x, e.z - s.z);
    const aligned = Math.abs(dYaw) < Math.max(0.025, 0.3 / dist) && Math.abs(dPitch) < 0.08;
    if (!echoShot && aligned && dist < 10) {
      await page.screenshot({ path: shot('03-echo') });
      echoShot = true;
    }
    if (aligned && dist < 10 && e.state !== 'stunned') { // let it come close, like a player would
      await page.mouse.down();
      await page.mouse.up();
      shots++;
      if (shots === 1) {
        await page.waitForTimeout(70);
        await page.screenshot({ path: shot('03-combat') });
      }
      await page.waitForTimeout(470);
      const q = await state();
      if (process.env.OPENING_VERBOSE) console.log('[opening] shot', shots, 'fired', q.shots, q.lastShot, 'dist', dist.toFixed(1), e.state, 'yawErr', dYaw.toFixed(3), 'pitchErr', dPitch.toFixed(3));
    } else if (await turnStep(dYaw, dPitch)) {
      await page.waitForTimeout(30); // lined up but the Echo is stunned: wait
    }
  }
  await until(() => window.__game.metrics.echo_defeated !== undefined, 'Echo dissolved', 20_000);
  s = await state();
  console.log(`[opening] Echo defeated with ${shots} shot(s), hp ${Math.round(s.hp)}`);

  // 6. BELOW ZERO → cellar hatch → facility
  await until(() => window.__game.objectives.current?.id === 'below-zero', 'BELOW ZERO objective', 30_000);
  s = await state();
  const [hx, , hz] = s.hatchAt;
  await walkTo(pathX(-58), -58, 1.2);
  await walkTo(hx - 0.3, hz + 2.0, 0.5);
  await aim((q) => yawTo(q, hx, hz), (q) => pitchTo(q, hx, 0.1, hz));
  await until(() => window.__game.interaction.focused?.prompt === 'Open the cellar hatch', 'hatch prompt', 10_000);
  await page.screenshot({ path: shot('opening-hatch') });
  await page.keyboard.press('KeyE');
  await until(() => !!document.querySelector('#terminal.freq'), 'hatch lock terminal', 5000);
  // the lock: tune 88.6 in the terminal; when the Echoes come close it drops us out → fight → back in
  const drv = makeDriver(page);
  const hatchAt = [hx, s.hatchAt[1] + 0.1, hz];
  const lockStart = (await state()).t;
  let tuned = false, rounds = 0, waveShot = false;
  for (;;) {
    s = await state();
    if (s.hp <= 0) throw new Error('died at the hatch');
    if (s.t - lockStart > 300) throw new Error('hatch encounter took over 300 s');
    if (s.m.hatch_lock_tuned !== undefined) tuned = true;
    if (tuned && s.m.hatch_waves_clear !== undefined) break;
    const open = await page.evaluate(() => !!document.querySelector('#terminal.freq'));
    if (process.env.OPENING_VERBOSE) console.log('[hatch]', s.t.toFixed(1), 'hp', Math.round(s.hp), 'open', open, 'ch', s.charges,
      JSON.stringify(await page.evaluate(() => window.__game.enemies.list.filter((e) => !e.dead).map((e) => `${e.kind}:${e.state}:${e.feet.distanceTo(window.__game.player.position).toFixed(1)}`))));
    if (open) {
      const r = await drv.tune(88.6);
      if (r === 'lock') await until(() => !window.__game.modal, 'lock terminal closed', 10_000);
      else await until(() => !window.__game.modal, 'terminal dropped out', 5000).catch(() => page.keyboard.press('Escape'));
      continue;
    }
    const near = await page.evaluate(() => window.__game.enemies.list.some((e) => !e.dead && e.state !== 'dissolve'));
    if (near) {
      if (!waveShot) {
        await page.waitForTimeout(400);
        await page.screenshot({ path: shot('opening-waves') });
        waveShot = true;
      }
      await drv.fight(30);
      rounds++;
      if (!(await page.evaluate(() => window.__game.enemies.list.some((e) => !e.dead && e.state !== 'dissolve')))) continue;
      await page.waitForTimeout(150);
      continue;
    }
    if (!tuned) {
      // an Echo can climb out while we turn back to the hatch: then just loop (fight first)
      await drv.walkTo(hx - 0.3, hz + 2.0, 0.6).catch(() => {});
      const ok = await drv.use('Tune the hatch lock', hatchAt, 4000).then(() => true, () => false);
      if (ok) await until(() => !!document.querySelector('#terminal.freq') || window.__game.enemies.list.some((e) => !e.dead), 'terminal reopened', 5000).catch(() => {});
    }
    else await page.waitForTimeout(300); // tuned: the next wave is on its way
  }
  s = await state();
  console.log(`[opening] hatch: tuned + 2 waves cleared in ${(s.t - lockStart).toFixed(0)} s, ${rounds} fight round(s), ${drv.stats.shots} shots, hp ${Math.round(s.hp)}`);
  await drv.walkTo(hx - 0.3, hz + 2.0, 0.6);
  await drv.use('Open the cellar hatch', hatchAt, 10_000);
  await until(() => window.__game.scenes.currentKey === 'facility' && !window.__game.transitioning, 'facility scene', 20_000);

  s = await state();
  console.log('[opening] milestones (play seconds):', s.m, `fps≈${s.fps.toFixed(0)}`);
  for (const [k, lim] of Object.entries(LIMITS)) if (!(s.m[k] <= lim)) errors.push(`${k} at ${s.m[k]} s (limit ${lim} s)`);
  for (const k of REQUIRED) if (s.m[k] === undefined) errors.push(`milestone ${k} missing`);
} catch (err) {
  errors.push(`opening script: ${err.message}`);
  await page.screenshot({ path: shot('opening-fail') }).catch(() => {});
  console.error('[opening] last state', await state().catch(() => null));
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}

if (errors.length) {
  console.error(`[opening] FAILED with ${errors.length} error(s):`);
  for (const e of errors) console.error('  - ' + e);
  process.exit(1);
}
console.log('[opening] PASSED');
process.exit(0);
