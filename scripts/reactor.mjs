// npm run test:reactor  (builds first)
// Scripted play-through of Scene 3 (THE HEART OF THE SIGNAL) with keyboard/mouse input only:
//   read the maintenance tag (doc_05) → tune nodes C, B, A on the FrequencyPuzzle while the Echo
//   waves come (the puzzle suspends when one is within 3 m; it is fought and the node reopened)
//   → cross the bridge → Mara's hologram → choice A (key) → ending A → title → credits → menu;
//   then RESTART FROM CHECKPOINT → choice B (mouse) → ending B → credits (skipped) → menu.
// Checks: objectives + titles, every subtitle names its speaker, all ending lines heard,
// ending milestones, no console errors. Screenshots: reports/08-*.png.
import { preview } from 'vite';
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { makeDriver } from './lib/drive.mjs';

const root = resolve(import.meta.dirname, '..');
if (!existsSync(resolve(root, 'dist/index.html'))) {
  console.error('[reactor] dist/ missing, run npm run build first');
  process.exit(1);
}
const shot = (n) => resolve(root, `reports/${n}.png`);
const server = await preview({ root, preview: { port: 4191, strictPort: false, open: false }, logLevel: 'warn' });
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(`console.error: ${m.text()}`));
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('requestfailed', (r) => errors.push(`requestfailed: ${r.url()} ${r.failure()?.errorText}`));
page.on('response', (r) => r.status() >= 400 && errors.push(`HTTP ${r.status()}: ${r.url()}`));

const d = makeDriver(page);
const { state, until } = d;
const ORDER = ['C', 'B', 'A'];
const polar = (deg, r) => [Math.sin((deg * Math.PI) / 180) * r, Math.cos((deg * Math.PI) / 180) * r];
const norm = (a) => ((a % 360) + 360) % 360;
/** Waypoints along the ring walkway from one angle to another (shortest way round). */
function arc(from, to, r) {
  let delta = norm(to - from);
  if (delta > 180) delta -= 360;
  const steps = Math.max(1, Math.ceil(Math.abs(delta) / 25));
  return Array.from({ length: steps }, (_, i) => polar(from + (delta * (i + 1)) / steps, r));
}
const angleOf = (s) => norm((Math.atan2(s.x, s.z) * 180) / Math.PI);

async function tuneNode(n, nav) {
  for (let attempt = 0; attempt < 12; attempt++) {
    await d.fight(20);
    await d.walkTo(...n.stand, 0.4);
    await d.fight(20);
    await d.use(`Tune node ${n.id}`, n.at);
    const opened = await until(() => !!document.querySelector('#terminal.freq'), 'node puzzle', 2500).then(() => true, () => false);
    if (!opened) continue; // "ECHO TOO CLOSE" — fight first
    await page.waitForTimeout(350);
    if (n.id === 'B') await page.screenshot({ path: shot('08-node') });
    const r = await d.tune(n.target);
    console.log(`[reactor] node ${n.id} attempt ${attempt + 1}: ${r}`);
    if (r === 'lock') {
      await until(`window.__game.scenes.current.tuned[${nav.nodes.indexOf(n)}] && !window.__game.modal`, `node ${n.id} locked`, 8000);
      return attempt + 1;
    }
    await until(() => !document.querySelector('#terminal'), 'suspended puzzle closed', 5000);
  }
  throw new Error(`node ${n.id} never locked`);
}

async function meetMara(nav) {
  const s = await state();
  await d.path([...arc(angleOf(s), 0, nav.ringR), ...nav.bridge], 0.5);
  await until(() => window.__game.scenes.current.maraEntry?.enabled, 'r_mara_08 finished', 25_000);
  await d.use('Make your choice', nav.mara);
  await until(() => window.__game.endings.phase === 'choice' && !!document.querySelector('.choice.b'), 'choice screen', 5000);
  await page.waitForTimeout(500);
}

/** Follows an ending to the main menu; returns the phases seen. */
async function followEnding(id, { skipCredits, seen = [] }) {
  const phases = [...seen];
  const t0 = Date.now();
  for (;;) {
    const p = await page.evaluate(() => ({ ph: window.__game.endings.phase, st: window.__game.state, sc: window.__game.scenes.currentKey }));
    if (p.ph && phases.at(-1) !== p.ph) {
      phases.push(p.ph);
      if (p.ph === 'title') await page.waitForTimeout(900).then(() => page.screenshot({ path: shot(`08-title-${id}`) }));
      if (p.ph === 'credits') {
        await page.waitForTimeout(2500);
        await page.screenshot({ path: shot('08-credits') });
        if (skipCredits) await page.click('button[data-a="back"]');
      }
    }
    if (!p.ph && p.st === 'title' && phases.includes('menu')) return phases;
    if (Date.now() - t0 > 120_000) throw new Error(`ending ${id} never reached the menu (phases ${phases.join(',')})`);
    await page.waitForTimeout(150);
  }
}

try {
  await page.goto(server.resolvedUrls.local[0] + '?smoke');
  await until(() => window.__game?.state === 'playing', 'playing');
  await page.evaluate(() => {
    const g = window.__game;
    window.__log = { objectives: [], lines: [] };
    const set = g.objectives.set.bind(g.objectives);
    g.objectives.set = (id, text, title) => { window.__log.objectives.push([id, title, text]); return set(id, text, title); };
    const say = g.ui.setSubtitle.bind(g.ui);
    g.ui.setSubtitle = (text, speaker, o) => { if (text) window.__log.lines.push([speaker, text]); return say(text, speaker, o); };
  });
  await page.evaluate(() => window.__game.scenes.load('reactor'));
  await until(() => window.__game.scenes.currentKey === 'reactor' && !window.__game.transitioning, 'reactor loaded');
  await page.keyboard.press('Digit2');
  await until(() => window.__log.lines.some((l) => l[0] === 'ELIAS'), 'MARA + ELIAS radio lines', 15_000);
  await page.screenshot({ path: shot('08-entrance') });
  const nav = await page.evaluate(() => window.__game.scenes.current.nav);

  // 1. maintenance tag by the entrance
  await d.walkTo(...nav.docStand, 0.35);
  const author = await d.readDoc('Read the maintenance tag', nav.doc, errors, shot('08-doc'));
  if (author !== 'MAINTENANCE TAG:') errors.push(`doc_05 author line "${author}"`);

  // 2. three nodes round the ring, Echo waves on the way
  let angle = 0;
  const attempts = {};
  for (const id of ORDER) {
    const n = nav.nodes.find((x) => x.id === id);
    await d.path(arc(angle, n.angle, nav.ringR), 0.7);
    attempts[id] = await tuneNode(n, nav);
    angle = n.angle;
  }
  await until(() => window.__game.objectives.current?.id === 'last-frequency', 'THE LAST FREQUENCY objective', 8000);
  const waves = await page.evaluate(() => ({ spawned: window.__game.scenes.current.spawned, killed: window.__game.scenes.current.killed }));
  console.log('[reactor] nodes tuned', JSON.stringify(attempts), '| echoes', JSON.stringify(waves), '| shots', d.stats.shots, '| hp', Math.round((await state()).hp));
  if (waves.spawned < 4) errors.push(`only ${waves.spawned} Echoes spawned during the tuning`);
  const cpStage = await page.evaluate(() => (window.__cp = window.__game.checkpoints.data)?.sceneState?.stage);
  if (cpStage !== 'choice') errors.push(`checkpoint at the choice has stage ${cpStage}`);

  // 3. Mara → choice A (keyboard)
  await meetMara(nav);
  await page.screenshot({ path: shot('08-choice') });
  await page.keyboard.press('KeyA');
  await until(() => window.__game.endings.phase === 'sequence', 'ending A sequence', 5000);
  await page.waitForTimeout(3500);
  await page.screenshot({ path: shot('08-endA-core') });
  await until(() => window.__game.scenes.currentKey === 'epilogue' && window.__game.endings.phase === 'epilogue', 'epilogue (forest at dawn)', 20_000);
  await page.waitForTimeout(3500);
  await page.screenshot({ path: shot('08-endA-dawn') });
  const phasesA = await followEnding('A', { skipCredits: false, seen: ['sequence'] });
  const mA = await page.evaluate(() => window.__game.metrics);
  console.log('[reactor] ending A phases', phasesA.join(' → '), '| scene', await page.evaluate(() => window.__game.scenes.currentKey));
  for (const k of ['ending_A', 'radio_silent']) if (mA[k] === undefined) errors.push(`ending A: no ${k} milestone`);

  // 4. restart from checkpoint → choice B (mouse)
  await page.evaluate(() => { window.__game.checkpoints.data = window.__cp; return window.__game.restartFromCheckpoint(); });
  await until(() => window.__game.scenes.currentKey === 'reactor' && window.__game.state === 'playing' && !window.__game.transitioning, 'reactor from checkpoint', 20_000);
  if ((await page.evaluate(() => window.__game.objectives.current?.id)) !== 'last-frequency') errors.push('checkpoint restore lost THE LAST FREQUENCY objective');
  await meetMara(nav);
  await page.click('.choice.b');
  await until(() => window.__game.endings.phase === 'sequence', 'ending B sequence', 5000);
  await page.waitForTimeout(2600);
  await page.screenshot({ path: shot('08-endB-shatter') });
  await until(() => window.__game.metrics.white_noise !== undefined, 'white noise', 30_000);
  await page.screenshot({ path: shot('08-endB-noise') });
  const phasesB = await followEnding('B', { skipCredits: true, seen: ['sequence'] });
  console.log('[reactor] ending B phases', phasesB.join(' → '));

  const log = await page.evaluate(() => window.__log);
  console.log('[reactor] objectives', log.objectives.map((o) => `${o[0]}:${o[1]}`).join(' → '));
  console.log('[reactor] lines', log.lines.map(([sp]) => sp).join(', '));
  for (const want of [['heart-nodes', 'THE HEART'], ['last-frequency', 'THE LAST FREQUENCY']]) {
    const o = log.objectives.find((x) => x[0] === want[0]);
    if (!o) errors.push(`objective ${want[0]} never set`);
    else if (o[1] !== want[1]) errors.push(`objective ${want[0]} title ${o[1]}`);
  }
  for (const [sp, text] of log.lines) if (!sp) errors.push(`subtitle without speaker: ${text}`);
  const heard = (sp, bit) => log.lines.some((l) => l[0] === sp && l[1].includes(bit));
  for (const [sp, bit] of [['MARA', 'You came'], ['ELIAS', 'taking you home'], ['MARA', 'three nodes'], ['UNKNOWN', 'release us'],
    ['MARA', 'I stay inside'], ['MARA', 'hear the world again'], ['MARA', 'gave us back our voices']]) {
    if (!heard(sp, bit)) errors.push(`never heard ${sp}: "...${bit}..."`);
  }
  for (const [ph, list] of [['A', phasesA], ['B', phasesB]]) {
    for (const want of ['sequence', 'title', 'credits', 'menu']) if (!list.includes(want)) errors.push(`ending ${ph}: no ${want} phase`);
  }
  if (!phasesA.includes('epilogue')) errors.push('ending A: no epilogue');
  console.log('[reactor] milestones', JSON.stringify(await page.evaluate(() => window.__game.metrics)));
} catch (err) {
  errors.push(`reactor script: ${err.message}`);
  await page.screenshot({ path: shot('08-fail') }).catch(() => {});
  console.error('[reactor] last state', JSON.stringify(await state().catch(() => null)));
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
if (errors.length) {
  console.error(`[reactor] FAILED with ${errors.length} error(s):`);
  for (const e of errors) console.error('  - ' + e);
  process.exit(1);
}
console.log('[reactor] PASSED');
process.exit(0);
