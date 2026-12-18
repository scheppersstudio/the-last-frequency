// npm run test:fullrun   (builds first)
// One session from the MAIN MENU to an ENDING and back to the menu, with debug helpers where a bot
// would be slow or flaky: interactables are used directly (the player is teleported next to them,
// the distance is added to the path length), open frequency puzzles are set to their target,
// enemies are defeated through Enemy.hit (the boss through its crystals), story triggers are walked
// through by teleport waypoints. Scripted waits (dialogue, transitions, elevator, waves, ending) run
// in real game time.
// Logs per section: play seconds, path length, voice-line seconds heard, documents, puzzles, enemies,
// then a first-time player estimate (see MODEL) and whether the whole game lands in 12–15 min.
// Writes reports/14S-fullrun.json + reports/14S-fullrun.md. Fails on console errors or if no ending.
import { preview } from 'vite';
import { chromium } from 'playwright';
import { existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { startRadioBot } from './lib/radioBot.mjs';

const root = resolve(import.meta.dirname, '..');
if (!existsSync(resolve(root, 'dist/index.html'))) {
  console.error('[fullrun] dist/ missing, run npm run build first');
  process.exit(1);
}
/**
 * First-time player model (seconds). Walking: path × 1.3 (bot paths are straight) ÷ 3.2 m/s walk
 * speed × 1.5 (looking around, backtracking, reading the HUD). Half of the voice time overlaps with
 * walking, the other half the player stops and listens. Documents 18 s each, a first frequency
 * puzzle 45 s (later ones 30 s), an ordinary enemy 7 s (aim, dodge, recharge), a Brute 20 s, the boss
 * 110 s. Plus 10 % for one death/retry or getting lost per section.
 */
const MODEL = { pathFactor: 1.3, walk: 3.2, explore: 1.5, voiceStop: 0.5, doc: 18, puzzle1: 45, puzzle: 30, enemy: 7, brute: 20, boss: 110, retry: 1.1 };
/** Brisk first-timer: skims documents, little backtracking, no deaths. */
const BRISK = { ...MODEL, explore: 1.15, voiceStop: 0.3, doc: 9, puzzle1: 30, puzzle: 20, enemy: 5, brute: 14, boss: 75, retry: 1.0 };
const TARGET = [12 * 60, 15 * 60];

const server = await preview({ root, preview: { port: 4193, strictPort: false, open: false }, logLevel: 'warn' });
// HEADED=1: a visible browser window (real GPU path, as a player sees it)
const browser = await chromium.launch({ headless: !process.env.HEADED, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-features=CalculateNativeWinOcclusion'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
startRadioBot(page); // F1: V when Mara has a line
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(e.message));
const wait = (ms) => page.waitForTimeout(ms);
const log = (s) => console.log(`[fullrun] ${s}`);
const until = (fn, what, timeout = 30_000, arg) => page.waitForFunction(fn, arg, { timeout, polling: 150 }).then(() => true, () => {
  log(`timeout: ${what}`);
  return false;
});
const G = (fn, arg) => page.evaluate(fn, arg);

// --- section bookkeeping ------------------------------------------------------------------------
const sections = [];
let cur = null;
async function begin(name) {
  if (cur) await end();
  const t = await G(() => window.__game.playTime);
  cur = { name, t0: t, wall0: Date.now(), path: 0, docs: 0, puzzles: 0, enemies: {}, voice: 0, lines: 0 };
  await G(() => { window.__fr = { voice: 0, lines: 0, seen: new Set() }; });
  log(`— ${name} —`);
}
async function end() {
  const s = await G(() => ({ t: window.__game.playTime, voice: window.__fr.voice, lines: window.__fr.lines }));
  Object.assign(cur, { play: +(s.t - cur.t0).toFixed(1), wall: +((Date.now() - cur.wall0) / 1000).toFixed(1), voice: +s.voice.toFixed(1), lines: s.lines, path: Math.round(cur.path) });
  sections.push(cur);
  log(`${cur.name}: play ${cur.play} s, path ${cur.path} m, voice ${cur.voice} s (${cur.lines} lines), docs ${cur.docs}, puzzles ${cur.puzzles}, enemies ${JSON.stringify(cur.enemies)}`);
  cur = null;
}

// --- helpers --------------------------------------------------------------------------------------
/**
 * Teleport to (x, z) near feet height `y` (default: where we are) and add the distance to the section path.
 * Waits for the scene, then stands the capsule on the static floor found by a downward ray (currPos is the
 * capsule CENTRE, not the feet). `around`: other spots to try if (x, z) has no floor. Never teleports
 * over nothing: such spots are logged, as they may be real holes.
 */
async function goTo(x, z, y = null, around = [], scene = null) {
  scene ??= await G(() => window.__game.scenes.currentKey); // the spot belongs to this scene
  await until(() => !window.__game.transitioning && !window.__game.scenes.busy, 'scene ready to teleport');
  await wait(100); // a physics step, so new colliders answer rays
  const r = await G(([spots, y, scene]) => {
    const g = window.__game, p = g.player;
    if (g.scenes.currentKey !== scene) return { d: 0 }; // left that scene while waiting
    const ref = y ?? p.currPos.y - p.centreToFeet;
    const fixed = (col) => col.parent()?.isFixed() ?? true;
    const floorAt = (x, z) => {
      for (const up of [1.6, 0.8, 4, 10]) {
        const from = ref + up;
        const hit = g.physics.castRay({ x, y: from, z }, { x: 0, y: -1, z: 0 }, 40, p.collider, fixed);
        if (hit && hit.distance > 0.01) return from - hit.distance; // 0 = the ray started inside a wall
      }
      return null;
    };
    for (const [i, [x, z]] of spots.entries()) {
      const floor = floorAt(x, z);
      if (floor === null) continue;
      const d = Math.hypot(x - p.currPos.x, z - p.currPos.z);
      p.currPos.set(x, floor + p.centreToFeet + 0.08, z);
      p.prevPos.copy(p.currPos);
      p.velocity.set(0, 0, 0);
      p.body.setTranslation(p.currPos, true);
      p.collider.setTranslation(p.currPos);
      return { d, fallback: i ? [scene, +spots[0][0].toFixed(2), +ref.toFixed(2), +spots[0][1].toFixed(2)] : null };
    }
    return { d: 0, noFloor: [g.scenes.currentKey, +spots[0][0].toFixed(2), +ref.toFixed(2), +spots[0][1].toFixed(2)] };
  }, [[[x, z], ...around], y, scene]);
  if (r.fallback) log(`no floor at first spot, used another [scene, x, y, z] ${JSON.stringify(r.fallback)}`);
  if (r.noFloor) log(`no floor under teleport spot [scene, x, y, z] ${JSON.stringify(r.noFloor)}`);
  if (cur && r.d < 80) cur.path += r.d;
  await wait(350);
}
/** Interactable by prompt (exact or prefix): walk next to it, use it. */
async function use(prompt) {
  const at = await G((p) => {
    const g = window.__game;
    const e = g.interaction.targets.find((t) => (t.prompt === p || t.prompt.startsWith(p)) && t.enabled !== false);
    if (!e) return null;
    const v = e.object.getWorldPosition(g.player.position.clone());
    const pp = g.player.position;
    const dx = pp.x - v.x, dz = pp.z - v.z, l = Math.hypot(dx, dz) || 1;
    const a = Math.atan2(dz / l, dx / l);
    const ring = [0, 1, -1, 2, -2, 3, -3, 4].map((k) => [v.x + Math.cos(a + (k * Math.PI) / 4) * 1.3, v.z + Math.sin(a + (k * Math.PI) / 4) * 1.3]);
    return { ring, y: v.y, scene: g.scenes.currentKey };
  }, prompt);
  if (!at) return false;
  await goTo(...at.ring[0], Math.max(at.y - 1.1, -50), at.ring.slice(1), at.scene);
  return G((p) => {
    const g = window.__game;
    const e = g.interaction.targets.find((t) => (t.prompt === p || t.prompt.startsWith(p)) && t.enabled !== false);
    if (!e) return false;
    e.onInteract?.(e);
    if (e.once) g.interaction.unregister(e);
    return true;
  }, prompt);
}
/** Close an open document; solve an open frequency puzzle (counted once each). */
async function handleModal() {
  const m = await G(() => {
    const g = window.__game, m = g.modal;
    if (!m) return null;
    if (m.o && m.o.target !== undefined) {
      if (!m.__fr) { m.__fr = 1; m.freq = m.o.target; m.gain = m.o.targetGain ?? m.gain; return 'puzzle'; }
      m.freq = m.o.target;
      return 'tuning';
    }
    g.closeModal();
    return 'doc';
  });
  if (m === 'puzzle' && cur) cur.puzzles++;
  if (m === 'doc' && cur) cur.docs++;
  return m;
}
/** One pass over live enemies: a heavy hit each (boss: its weakest crystal with the cannon). */
async function fight() {
  const killed = await G(() => {
    const g = window.__game, out = [];
    for (const e of g.enemies?.list ?? []) {
      if (e.dead || e.state === 'dissolve' || e.state === 'rise' || e.state === 'emerge') continue;
      if (e.kind === 'sleeper') continue; // the sleepers in the tubes are snuck past, not fought
      if (e.kind === 'boss') {
        const i = e.crystals.findIndex((c) => c.hp > 0);
        if (i >= 0) e.hit(1, e.feet.clone(), { weapon: 'cannon', part: i });
      } else e.hit(6, e.feet.clone());
      if (e.dead || e.state === 'dissolve') out.push(e.kind);
      e.__frCounted = e.__frCounted || e.dead || e.state === 'dissolve';
    }
    return out;
  });
  for (const k of killed) if (cur) cur.enemies[k] = (cur.enemies[k] ?? 0) + 1;
  return killed.length;
}
const alive = () => G(() => (window.__game.enemies?.list ?? []).filter((e) => !e.dead && e.state !== 'dissolve' && e.kind !== 'sleeper').length);
/** Let the scene run (dialogue, waves) while fighting and handling puzzles, until `done` or timeout. */
async function progress(done, what, timeout = 60_000, step = null) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (await G(done)) return true;
    await handleModal();
    await fight();
    if (step) await step();
    await wait(400);
  }
  log(`timeout: ${what}`);
  return false;
}
const dialogueDone = () => until(() => !window.__game.dialogue.busy, 'dialogue', 40_000);
const mark = (name) => G((n) => window.__game.metrics[n] !== undefined, name);
const sceneIs = (k) => G((k) => window.__game.scenes.currentKey === k && !window.__game.transitioning && !window.__game.scenes.busy, k);

// --- start: menu → New Game ------------------------------------------------------------------------
await page.goto(server.resolvedUrls.local[0] + '?smoke');
await until(() => window.__game?.state === 'playing', 'game boot', 90_000);
// voice-line meter (lines that actually start, with their clip length when known)
await G(() => {
  const g = window.__game;
  window.__fr = { voice: 0, lines: 0, seen: new Set() };
  let lastLine = null, last = performance.now();
  setInterval(() => { // seconds a subtitle/voice line is on (clip length + tail, or reading time)
    const now = performance.now(), dt = (now - last) / 1000;
    last = now;
    const l = g.dialogue.current;
    if (!l) return;
    window.__fr.voice += dt;
    if (l !== lastLine) { lastLine = l; window.__fr.lines++; }
  }, 100);
  // every line that starts (MARA-lines report: who talks how often), plus lines the dialogue gate held back
  window.__said = [];
  window.__events.on('dialogue:line', (l) => window.__said.push({ id: l.id ?? null, speaker: l.speaker, t: +g.playTime.toFixed(1), scene: g.scenes.currentKey }));
  window.__events.on('dialogue:gated', (l) => window.__said.push({ id: l.id, speaker: l.speaker, t: +g.playTime.toFixed(1), scene: g.scenes.currentKey, gated: l.reason }));
});
// QA watchers (15Q): objective timeline (stuck objectives) and falls out of the map.
await G(() => {
  const g = window.__game;
  window.__qa = { objectives: [], falls: [] };
  let lastId = null;
  setInterval(() => {
    if (g.state !== 'playing' || g.transitioning || g.scenes.busy) return;
    const id = g.objectives.current?.id ?? null, sc = g.scenes.currentKey;
    if (id !== lastId) { window.__qa.objectives.push([id, sc, performance.now()]); lastId = id; }
    const y = g.player.position.y; // every playable floor is above y = -8 (the reactor pit has a floor)
    if (y < -8 && window.__qa.falls.length < 10) window.__qa.falls.push([sc, +g.player.position.x.toFixed(1), +y.toFixed(1), +g.player.position.z.toFixed(1)]);
  }, 500);
});
// ?smoke skips the title, so reach the main menu the way a player can: SIGNAL LOST → Main Menu.
let fromMenu = false;
await G(() => window.__game.health.damage(999, 'fullrun'));
await wait(2500);
await G(() => document.querySelector('.screen button[data-a="menu"]')?.click() ?? [...document.querySelectorAll('button')].find((b) => /main menu/i.test(b.textContent))?.click());
if (await until(() => window.__game.state === 'title' && !window.__game.transitioning, 'main menu', 30_000)) {
  await wait(1500);
  fromMenu = await G(() => {
    const b = document.querySelector('button[data-a="new"]') ?? [...document.querySelectorAll('button')].find((x) => /new game/i.test(x.textContent));
    b?.click();
    return !!b;
  });
}
log(`started from the main menu: ${fromMenu}`);
await until(() => window.__game.state === 'playing' && window.__game.scenes.currentKey === 'forest' && !window.__game.transitioning, 'new game', 60_000);
await G(() => { window.__game.health.damage = () => {}; }); // the bot does not dodge

// --- 1. forest ---------------------------------------------------------------------------------------
await begin('forest');
await until(() => window.__game.metrics.radio_line !== undefined, 'radio line', 20_000);
await use('Pick up the radio');
await dialogueDone();
await page.keyboard.press('KeyR');
await wait(2500);
await page.keyboard.press('KeyR');
const pathX = (z) => Math.sin(z * 0.045) * 2.6;
for (const z of [-6, -12, -18]) await goTo(pathX(z), z);
for (const p of ['Read sign', 'Search backpack']) if (await use(p)) { await wait(2500); await handleModal(); }
await use('Take the signal emitter');
await dialogueDone();
for (const z of [-34, -40, -44]) await goTo(pathX(z), z);
await progress(() => window.__game.metrics.echo_defeated !== undefined, 'first Echo', 40_000);
await dialogueDone();
await goTo(pathX(-58) + 2, -58);
await use('Open the cellar hatch');
await progress(() => window.__game.scenes.currentKey === 'facility', 'hatch lock + waves → facility', 150_000, async () => {
  const s = await G(() => ({ cleared: window.__game.metrics.hatch_waves_clear !== undefined, modal: !!window.__game.modal }));
  if (s.cleared && !s.modal && !(await alive())) await use('Open the cellar hatch');
});

// --- 2. facility ---------------------------------------------------------------------------------------
await until(() => window.__game.scenes.currentKey === 'facility' && !window.__game.transitioning, 'facility loaded', 40_000);
await begin('facility');
await dialogueDone();
await use('Use the frequency console');
await progress(() => window.__game.metrics.power !== undefined, 'power', 40_000);
await G(() => window.__game.modal && window.__game.closeModal());
await progress(async () => !(await Promise.resolve(false)), 'grates', 6000); // the corridor grate Echoes after power
for (const p of ['Read document', 'Read terminal log', 'Lab door', 'Read document']) if (await use(p)) { await wait(1500); await handleModal(); }
await use('Take the access card');
await progress(() => !(window.__game.enemies?.list ?? []).some((e) => !e.dead && e.state !== 'dissolve' && e.kind !== 'sleeper'), 'lab ambush', 30_000);
for (const [x, z] of [[4.2, -30.2], [0, -27]]) await goTo(x, z); // the Lost
await dialogueDone();
if (await use('Read the handwritten note')) { await wait(2000); await handleModal(); }
await use('Use the access card');
await wait(2500);
await page.keyboard.down('KeyC'); // crouch past the sleepers
for (const z of [-34, -37, -40, -43, -46, -49, -52, -55, -58]) await goTo(0.6, z);
await page.keyboard.up('KeyC');
await dialogueDone();
await progress(() => window.__game.scenes.currentKey === 'tunnel', 'elevator → tunnel', 60_000, async () => { await use('Take the elevator down'); });

// --- 3. tunnel ---------------------------------------------------------------------------------------
await until(() => window.__game.scenes.currentKey === 'tunnel' && !window.__game.transitioning, 'tunnel loaded', 40_000);
await begin('tunnel');
await dialogueDone();
await goTo(0, -12);
await use('Take the Resonance Cannon');
await dialogueDone();
if (await use('Read the maintenance log')) { await wait(2500); await handleModal(); }
for (const z of [-20, -26, -31.5]) await goTo(0, z);
await progress(() => window.__game.metrics.tunnel_clear !== undefined, 'ambush', 90_000);
await dialogueDone();
for (const z of [-40, -48, -55]) await goTo(0, z);
await progress(() => window.__game.scenes.currentKey === 'reactor', 'reactor door', 60_000, async () => { await use('Open the reactor door'); });

// --- 4. reactor: boss → nodes → choice ----------------------------------------------------------------
await until(() => window.__game.scenes.currentKey === 'reactor' && !window.__game.transitioning, 'reactor loaded', 40_000);
await begin('reactor');
await dialogueDone();
if (await use('Read the maintenance tag')) { await wait(2500); await handleModal(); }
await goTo(0, 8.6);
await progress(() => window.__game.metrics.boss_dead !== undefined, 'boss', 150_000, async () => {
  if (!(await mark('boss_start'))) await goTo(0, 6 + Math.random());
});
await dialogueDone();
await progress(() => window.__game.scenes.current.stage === 'choice', 'three nodes', 150_000, async () => {
  if (await G(() => !!window.__game.modal)) return;
  for (const n of ['C', 'B', 'A']) if (await use(`Tune node ${n}`)) return;
});
await progress(() => !!window.__game.scenes.current.maraEntry?.enabled, 'Mara hologram', 60_000, async () => { await goTo(0, 3); });
await use('Make your choice');
await until(() => !!document.querySelector('.choice.a'), 'choice screen', 10_000);

// --- 5. ending A → menu --------------------------------------------------------------------------
await begin('ending');
await page.click('.choice.a').catch(() => G(() => document.querySelector('.choice.a')?.click()));
const phases = [];
const tEnd = Date.now();
let tTitle = null;
while (Date.now() - tEnd < 180_000) {
  const p = await G(() => ({ ph: window.__game.endings.phase, st: window.__game.state }));
  if (p.ph && phases[phases.length - 1] !== p.ph) phases.push(p.ph);
  if ((p.ph === 'title' || p.ph === 'credits') && tTitle === null) tTitle = Date.now();
  if (p.ph === 'credits') await G(() => document.querySelector('button[data-a="back"]')?.click());
  if (p.ph === 'menu' || (p.st === 'title' && phases.includes('credits'))) break;
  await wait(500);
}
const endingT = await G(() => window.__game.playTime);
const watched = (tTitle ?? Date.now()) - tEnd;
await end();
sections[sections.length - 1].play = +(watched / 1000).toFixed(1); // play time stops in the ending: wall time watched
log(`ending phases: ${phases.join(' → ')}`);

// --- 6. (15Q) back on the menu: CONTINUE → the choice again → ending B → menu ------------------------
const phasesB = [];
let contOk = false;
if (await until(() => window.__game.state === 'title' && !window.__game.transitioning, 'title after ending A', 30_000)) {
  await wait(1500);
  contOk = await G(() => { const b = document.querySelector('button[data-a="continue"]'); b?.click(); return !!b; });
  log(`CONTINUE on the menu after ending A: ${contOk ? 'shown' : 'NOT shown'}`);
  if (contOk && await until(() => window.__game.state === 'playing' && !window.__game.transitioning && !window.__game.scenes.busy, 'continue → playing', 60_000)) {
    const at = await G(() => ({ scene: window.__game.scenes.currentKey, stage: window.__game.scenes.current?.stage, objective: window.__game.objectives.current?.id }));
    log(`continued into ${JSON.stringify(at)}`);
    await G(() => { window.__game.health.damage = () => {}; });
    if (at.scene === 'reactor') {
      await progress(() => !!window.__game.scenes.current.maraEntry?.enabled, 'Mara hologram (continue)', 60_000, async () => { await goTo(0, 3); });
      await use('Make your choice');
      if (await until(() => !!document.querySelector('.choice.b'), 'choice screen (B)', 10_000)) {
        await page.click('.choice.b').catch(() => G(() => document.querySelector('.choice.b')?.click()));
        const t0 = Date.now();
        while (Date.now() - t0 < 180_000) {
          const p = await G(() => ({ ph: window.__game.endings.phase, st: window.__game.state }));
          if (p.ph && phasesB[phasesB.length - 1] !== p.ph) phasesB.push(p.ph);
          if (p.ph === 'credits') await G(() => document.querySelector('button[data-a="back"]')?.click());
          if (p.ph === 'menu' || (p.st === 'title' && phasesB.includes('credits'))) break;
          await wait(500);
        }
      }
    }
  }
}
log(`ending B phases: ${phasesB.join(' → ') || 'none'}`);
const qa = await G(() => {
  const o = window.__qa.objectives, out = [];
  for (let i = 0; i < o.length; i++) out.push([o[i][0], o[i][1], +(((o[i + 1]?.[2] ?? performance.now()) - o[i][2]) / 1000).toFixed(0)]);
  return { objectives: out, falls: window.__qa.falls, audioFailed: window.__audioLog?.summary().failed ?? null };
});
log(`objective timeline (s, wall): ${qa.objectives.map((x) => `${x[0]}@${x[1]} ${x[2]}`).join(', ')}`);
log(`falls out of the map: ${qa.falls.length ? JSON.stringify(qa.falls) : 'none'}`);
log(`sounds that failed to play: ${qa.audioFailed && Object.keys(qa.audioFailed).length ? JSON.stringify(qa.audioFailed) : 'none'}`);

// --- audio: every sound heard across the full run -------------------------------------------------------
const audio = await G(() => (window.__audioLog ? { played: Object.keys(window.__audioLog.summary().played).length } : null));

// --- estimate -------------------------------------------------------------------------------------------
const est = (s, M = MODEL) => {
  if (s.name === 'ending') return { walk: 0, listen: 0, docs: 0, puzzles: 0, fights: 0, scripted: Math.round(s.play), total: Math.round(s.play) };
  const walk = (s.path * M.pathFactor / M.walk) * M.explore;
  const listen = s.voice * M.voiceStop;
  const docs = s.docs * M.doc;
  const puzzles = s.puzzles ? M.puzzle1 + (s.puzzles - 1) * M.puzzle : 0;
  const e = s.enemies;
  const fights = ((e.echo ?? 0) + (e.crawler ?? 0) + (e.listener ?? 0) * 2) * M.enemy + (e.brute ?? 0) * M.brute + (e.boss ? M.boss : 0);
  const scripted = Math.max(0, s.play - (s.path / M.walk)) * 0.35; // transitions, rides, sequences the bot also sat through
  const total = (walk + listen + docs + puzzles + fights + scripted) * M.retry;
  return { walk: Math.round(walk), listen: Math.round(listen), docs, puzzles, fights: Math.round(fights), scripted: Math.round(scripted), total: Math.round(total) };
};
const rows = sections.map((s) => ({ ...s, est: est(s), brisk: est(s, BRISK).total }));
const sumHigh = rows.reduce((a, r) => a + r.est.total, 0);
const sumLow = rows.reduce((a, r) => a + r.brisk, 0);
const sum = Math.round((sumLow + sumHigh) / 2);
const botSum = rows.reduce((a, r) => a + r.play, 0);
const mm = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
log(`bot play time ${mm(botSum)} · first-time estimate ${mm(sumLow)}–${mm(sumHigh)}, mid ${mm(sum)} (target 12:00–15:00)`);
const verdict = sum < TARGET[0] ? 'SHORT' : sum > TARGET[1] ? 'LONG' : 'IN RANGE';
const md = [
  '# 14S full run: length check',
  '',
  `Menu → ending A → menu in one session (\`npm run test:fullrun\`). Started from the main menu: **${fromMenu ? 'yes' : 'no (menu route failed, started in-game)'}**. Ending phases: ${phases.join(' → ') || 'none'}.`,
  '',
  '| Section | Bot play time | Path (m) | Voice heard (s) | Docs | Puzzles | Enemies | First-time estimate: brisk – thorough (thorough breakdown, s) |',
  '|---|---|---|---|---|---|---|---|',
  ...rows.map((r) => `| ${r.name} | ${mm(r.play)} | ${r.path} | ${r.voice} (${r.lines} lines) | ${r.docs} | ${r.puzzles} | ${Object.entries(r.enemies).map(([k, v]) => `${k} ${v}`).join(', ') || '–'} | **${mm(r.brisk)} – ${mm(r.est.total)}** (walk ${r.est.walk}, listen ${r.est.listen}, docs ${r.est.docs}, puzzles ${r.est.puzzles}, fights ${r.est.fights}, scripted ${r.est.scripted}) |`),
  `| **Total** | ${mm(botSum)} | | | | | | **${mm(sumLow)} – ${mm(sumHigh)}, mid ${mm(sum)}: ${verdict}** |`,
  '',
  `Brisk model: explore ×${BRISK.explore}, listen ×${BRISK.voiceStop}, doc ${BRISK.doc}, puzzle ${BRISK.puzzle1}/${BRISK.puzzle}, enemy ${BRISK.enemy}, Brute ${BRISK.brute}, boss ${BRISK.boss}, no retry. Thorough model:`,
  `Model (s): walk = path × ${MODEL.pathFactor} ÷ ${MODEL.walk} m/s × ${MODEL.explore}; listen = ${MODEL.voiceStop} × voice; doc ${MODEL.doc}; puzzle ${MODEL.puzzle1} first / ${MODEL.puzzle} after; enemy ${MODEL.enemy}, Brute ${MODEL.brute}, boss ${MODEL.boss}; scripted = 0.35 × (bot time − bot walking); × ${MODEL.retry} for a death or getting lost.`,
  `The bot teleports between objectives and defeats enemies instantly, so its play time is a floor (dialogue, transitions, waves and the ending sequence still run in real time).`,
  audio ? `Audio log: ${audio.played} distinct sounds played across the full run.` : '',
];
writeFileSync(resolve(root, 'reports/14S-fullrun.md'), md.join('\n') + '\n');
{
  const said = await G(() => window.__said ?? []);
  const who = (sp) => said.filter((l) => l.speaker === sp && !l.gated).length;
  log(`lines spoken: MARA ${who('MARA')}, ELIAS ${who('ELIAS')}, held back by the gate ${said.filter((l) => l.gated).length}`);
  writeFileSync(resolve(root, `reports/MARA-fullrun-${process.env.FR_TAG ?? 'last'}.json`), JSON.stringify(said, null, 0).replace(/},{/g, '},\n{'));
}
writeFileSync(resolve(root, 'reports/14S-fullrun.json'), JSON.stringify({ fromMenu, phases, phasesB, contOk, qa, endingT, rows, total: sum, low: sumLow, high: sumHigh, bot: botSum, verdict, audio }, null, 1));

await browser.close();
await new Promise((r) => server.httpServer.close(r));
const ok = (phases.includes('sequence') || phases.length > 1) && (!process.env.BOTH || (contOk && phasesB.includes('sequence'))) && !qa.falls.length;
if (errors.length) console.error('[fullrun] console errors:', errors.slice(0, 10));
if (!ok) console.error('[fullrun] no ending reached');
console.log(errors.length || !ok ? '[fullrun] FAILED' : '[fullrun] PASSED');
process.exit(errors.length || !ok ? 1 : 0);
