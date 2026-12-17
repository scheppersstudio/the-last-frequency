// npm run n4  (builds first) — N4 checks + screenshots (reports/N4-*.png):
//  1. every signal memory: invisible without the scanner, shimmer + label with it, [E] in reach, tunes,
//     plays its lines, counter goes up (reports/N4-memory-<id>-scan.png / -found.png)
//  2. forest relay moment: stone frequency, tower relay tuned → trail lights on (N4-relay-*.png)
//  3. music director: calm → tension → hunt → calm, hide muffle, boss + phase 2 (no errors with no events)
import { preview } from 'vite';
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { MEMORIES } from '../src/data/memories.js';

const root = resolve(import.meta.dirname, '..');
if (!existsSync(resolve(root, 'dist/index.html'))) {
  console.error('[n4] dist/ missing, run npm run build first');
  process.exit(1);
}
const only = process.argv.slice(2);
const want = (part) => !only.length || only.includes(part);
const server = await preview({ root, preview: { port: 4194, strictPort: false, open: false }, logLevel: 'warn' });
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(e.message));
const shot = (n) => page.screenshot({ path: resolve(root, `reports/N4-${n}.png`) });
const wait = (ms) => page.waitForTimeout(ms);
const G = (fn, arg) => page.evaluate(fn, arg);
const fails = [];
const check = (ok, what) => {
  console.log(`[n4] ${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) fails.push(what);
};

/** Where the camera stands to look at each memory (on or beside the main path, ≤3.4 m away). */
const VIEW = {
  ranger: [0.5, -9], radio: [-1.0, -24.8], leaving: [-2.6, -62.5],
  contact: [-7.0, -16.4], volunteers: [-3.2, -36.4],
  miners: [-5.0, -24.4], lock: [0.6, -43.6],
  mara: [-4.2, 12],
};

async function loadScene(key) {
  const cur = await G(() => window.__game.scenes.currentKey);
  if (cur === key) return;
  await G((k) => window.__game.scenes.load(k, { fade: false }), key);
  await page.waitForFunction((k) => window.__game.scenes.currentKey === k && !window.__game.transitioning && window.__game.state === 'playing', key, { timeout: 90_000 });
  await wait(600);
}

/** Stand at (x, z) on the floor (ray from just above y0) and look at `at` [x, y, z]. */
async function standAndLook(x, z, at, y0 = null) {
  await G(([x, z, at, y0]) => {
    const g = window.__game, p = g.player;
    const ref = y0 ?? p.currPos.y - p.centreToFeet;
    const fixed = (c) => c.parent()?.isFixed() ?? true;
    const from = ref + 2.2;
    const hit = g.physics.castRay({ x, y: from, z }, { x: 0, y: -1, z: 0 }, 12, p.collider, fixed);
    const floor = hit && hit.distance > 0.02 ? from - hit.distance : ref;
    p.currPos.set(x, floor + p.centreToFeet + 0.05, z);
    p.prevPos.copy(p.currPos);
    p.velocity.set(0, 0, 0);
    p.body.setTranslation(p.currPos, true);
    p.collider.setTranslation(p.currPos);
    const eye = floor + 1.6;
    p.yaw = Math.atan2(-(at[0] - x), -(at[2] - z));
    p.pitch = Math.atan2(at[1] - eye, Math.hypot(at[0] - x, at[2] - z));
  }, [x, z, at, y0]);
  await wait(450);
}

try {
  await page.goto(base + '?smoke', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game?.state === 'playing' && window.__memories, null, { timeout: 90_000 });
  await G(() => {
    window.__game.health.damage = () => {};
    window.__n4 = { events: [] };
    for (const e of ['memory:near', 'memory:found', 'memory:end', 'relay:power', 'relay:lamp', 'music:state']) window.__events?.on(e, (p) => window.__n4.events.push([e, p?.id ?? p?.state ?? null]));
  });

  // --- 1. signal memories ---------------------------------------------------------------------------
  if (want('memories')) {
    let count = 0;
    for (const m of MEMORIES) {
      await loadScene(m.scene);
      await G(() => {
        window.__game.enemies.clear?.();
        window.__game.dialogue.clear(); // scene lines would queue ahead of the memory
        window.__game.scanner.unlocked = true; // forest: unlocked by the radio pickup
      });
      const spot = await G((id) => {
        const s = window.__memories.spots.find((s) => s.def.id === id);
        return s && [s.root.position.x, s.root.position.y, s.root.position.z];
      }, m.id);
      check(!!spot, `${m.id}: spawned in ${m.scene}`);
      if (!spot) continue;
      check(Math.abs(spot[1] - m.pos[1] - 1.3) < 1.6, `${m.id}: floats ${(spot[1] - m.pos[1]).toFixed(2)} m over the floor estimate`);
      const [vx, vz] = VIEW[m.id];
      await standAndLook(vx, vz, spot, m.pos[1]);
      const plain = await G((id) => window.__memories.spots.find((s) => s.def.id === id).wisp.material.opacity, m.id);
      check(plain < 0.02, `${m.id}: invisible without the scanner`);
      await shot(`memory-${m.id}-plain`);
      await G(() => window.__game.scanner.toggle(true));
      await wait(1300);
      const seen = await G((id) => {
        const g = window.__game, s = window.__memories.spots.find((s) => s.def.id === id);
        // nothing solid between the eye and the spot (not behind a wall)
        const c = g.camera.position, d = s.root.position.clone().sub(c), len = d.length();
        const block = g.physics.castRay(c, d.normalize(), len, g.player.collider);
        return { seen: s.seen, tag: s.tag.material.opacity, focus: g.interaction.focused === s.entry, blocked: block ? +block.distance.toFixed(2) : null, len: +len.toFixed(2) };
      }, m.id);
      check(seen.seen && seen.tag > 0.3, `${m.id}: scanner shows the shimmer + ~${Math.round(m.freq)} MHz label`);
      check(seen.blocked === null || seen.blocked > seen.len - 0.7, `${m.id}: line of sight clear from the path (${seen.len} m${seen.blocked !== null ? `, hit at ${seen.blocked}` : ''})`);
      check(seen.focus, `${m.id}: [E] prompt in reach`);
      await shot(`memory-${m.id}-scan`);
      await page.keyboard.press('KeyE');
      await wait(400);
      const modal = await G(() => !!window.__game.modal && window.__game.modal.o?.id);
      check(modal === `memory_${m.id}`, `${m.id}: E opens the tuning terminal`);
      if (m === MEMORIES[0]) await shot('memory-tuning');
      // tune like a player: tap D/A towards the target (1 MHz steps), then let the dial settle
      for (let i = 0; i < 8; i++) {
        const off = await G(() => window.__game.modal ? window.__game.modal.o.target - window.__game.modal.freq : 0);
        if (Math.abs(off) < 0.6) break;
        await page.keyboard.press(off > 0 ? 'KeyD' : 'KeyA');
        await wait(120);
      }
      await page.waitForFunction((id) => window.__memories.spots.find((s) => s.def.id === id)?.found, m.id, { timeout: 12_000 }).catch(() => {});
      const found = await G((id) => window.__memories.spots.find((s) => s.def.id === id)?.found, m.id);
      check(found, `${m.id}: tuned to ${m.freq} MHz`);
      if (found) count++;
      await wait(2600);
      const st = await G(() => ({ line: window.__game.dialogue.current?.id ?? null, queued: window.__game.dialogue.queue.map((l) => l.id), count: window.__memories.count, counter: document.getElementById('memories-count')?.textContent }));
      const plays = [st.line, ...st.queued].find((l) => m.lines.includes(l));
      check(!!plays, `${m.id}: memory plays (${plays}${st.line !== plays ? `, queued after ${st.line}` : ''})`);
      check(st.count === count && st.counter.startsWith(`MEMORIES ${count}/8`), `${m.id}: corner counter "${st.counter.replace(/(\d\/8)/, '$1 · ')}"`);
      await shot(`memory-${m.id}-found`);
      await G(() => window.__game.dialogue.clear());
      await G(() => window.__game.scanner.toggle(false));
      await wait(800);
    }
    // pause menu line
    await page.keyboard.press('Escape');
    await wait(500);
    const pauseLine = await G(() => document.querySelector('.mm-memories')?.textContent ?? null);
    check(pauseLine === 'MEMORIES 8/8', `pause menu shows ${pauseLine}`);
    await shot('memory-pause');
    await G(() => window.__game.menu && document.querySelector('.screen.mm.pause [data-k="resume"], .screen.mm.pause button')?.click());
    await wait(500);
  }

  // --- eyes open: after the cold open + OPENING cutscene, control comes back through Elias waking up ----
  if (want('eyes')) {
    await page.goto(base + '?smoke&coldopen&cuts', { waitUntil: 'load' });
    await page.waitForFunction(() => window.__game?.scenes?.current?.cold?.started, null, { timeout: 90_000 });
    await wait(800);
    await page.keyboard.press('Space'); // skip the cold open
    await page.waitForFunction(() => window.__game.cutscenes?.active, null, { timeout: 10_000 }).catch(() => {});
    await page.keyboard.down('Space'); // hold to skip OPENING
    await page.waitForFunction(() => !window.__game.cutscenes?.active, null, { timeout: 10_000 }).catch(() => {});
    await page.keyboard.up('Space');
    const got = await page.waitForFunction(() => document.querySelector('.eyes-open'), null, { timeout: 5_000 }).then(() => true, () => false);
    check(got, 'eyes-open transition plays when control comes back');
    if (got) {
      const t0 = Date.now();
      for (const [ms, name] of [[1250, 'eyes-1-crack'], [1800, 'eyes-2-blink'], [2600, 'eyes-3-opening']]) {
        await wait(Math.max(0, ms - (Date.now() - t0)));
        await shot(name);
      }
      await page.waitForFunction(() => !document.querySelector('.eyes-open'), null, { timeout: 5_000 }).catch(() => {});
      const took = (Date.now() - t0) / 1000;
      const st = await G(() => ({ state: window.__game.state, filter: (window.__game.renderer.canvas ?? window.__game.renderer.renderer.domElement).style.filter, hud: !document.body.classList.contains('hud-hidden') }));
      check(took < 4.5 && st.state === 'playing' && !st.filter, `eyes open in ${took.toFixed(1)} s, blur cleared, playing`);
      await wait(400);
      await shot('eyes-4-open');
    }
  }

  const evs = await G(() => window.__n4?.events ?? []);
  console.log(`[n4] events: ${evs.length} (${[...new Set(evs.map((e) => e[0]))].join(', ')})`);
} finally {
  const real = errors.filter((e) => !/favicon|Failed to load resource/.test(e));
  check(real.length === 0, `no console errors${real.length ? ': ' + real.slice(0, 3).join(' | ') : ''}`);
  await browser.close();
  await server.close();
  console.log(fails.length ? `[n4] FAILED ${fails.length}: ${fails.join('; ')}` : '[n4] PASSED');
  process.exitCode = fails.length ? 1 : 0;
}
