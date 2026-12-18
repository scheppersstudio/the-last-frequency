// npm run test:facility  (builds first)
// Scripted play-through of Scene 2 with keyboard/mouse input only:
//   stairs → generator room → frequency puzzle (tuned by reading the MHz readout and the match
//   meter, like a player) → power → lab (documents, the Lost, access card; Echoes fought with the
//   emitter; 3 crawl out of the corridor grates after power, 3 ambush in the lab after the card) →
//   Mara's note + security door → crouch past the sleepers in the tubes → elevator → the Deep.
// Checks: objective order + titles, every subtitle has a speaker, no sleeper wakes, both encounters
// cleared, no console errors. Screenshots: reports/06-puzzle.png, 06-doc.png, 06-lost.png, 06-sleepers.png.
import { preview } from 'vite';
import { chromium } from 'playwright';
import { makeDriver } from './lib/drive.mjs';
import { startRadioBot } from './lib/radioBot.mjs';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
if (!existsSync(resolve(root, 'dist/index.html'))) {
  console.error('[facility] dist/ missing, run npm run build first');
  process.exit(1);
}
const shot = (n) => resolve(root, `reports/${n}.png`);
const server = await preview({ root, preview: { port: 4189, strictPort: false, open: false }, logLevel: 'warn' });
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
startRadioBot(page); // F1: V when Mara has a line (INCOMING SIGNAL), off again afterwards
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(`console.error: ${m.text()}`));
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('requestfailed', (r) => errors.push(`requestfailed: ${r.url()} ${r.failure()?.errorText}`));
page.on('response', (r) => r.status() >= 400 && errors.push(`HTTP ${r.status()}: ${r.url()}`));

const EXPECTED = [
  ['restore-power', 'PROJECT LULLABY'], ['search-lab', 'THE LOST'], ['the-lost', 'HER VOICE'],
  ['her-voice', 'HER VOICE'], ['the-heart', 'THE HEART'],
];

const state = () => page.evaluate(() => {
  const g = window.__game;
  const p = g.player;
  const enemies = g.enemies.list.filter((e) => !e.dead && e.state !== 'dissolve')
    .map((e) => ({ x: e.feet.x, y: e.feet.y, z: e.feet.z, state: e.state, kind: e.kind, hits: e.hits }));
  return {
    t: g.playTime, m: g.metrics, x: p.position.x, y: p.position.y, z: p.position.z, yaw: p.yaw, pitch: p.pitch,
    hp: g.health.hp, focus: g.interaction.focused?.prompt ?? null, scene: g.scenes.currentKey,
    objective: g.objectives.current?.id, modal: !!g.modal, enemies, vm: g.viewModel.current, gstate: g.state, ck: p.crouchK,
  };
});
const drv = makeDriver(page);
const { until, aimAt, walkTo, path, use } = drv;
const setCrouch = drv.setCrouch;
async function readDoc(prompt, at, screenshot) {
  await use(prompt, at);
  await until(() => !!document.querySelector('#terminal.doc'), 'document overlay', 5000);
  const author = await page.textContent('#terminal .doc-author');
  if (!author || !author.trim().endsWith(':')) errors.push(`document without author line: ${author}`);
  await page.waitForTimeout(600);
  if (screenshot) await page.screenshot({ path: shot(screenshot) });
  await page.keyboard.press('KeyE');
  await until(() => !document.querySelector('#terminal'), 'document closed', 5000);
  return author.trim();
}

/** Frequency puzzle, played from what is on screen: the MHz readout and the SIGNAL MATCH meter. */
async function tune(target) {
  const read = () => page.evaluate(() => ({
    mhz: Number(document.querySelector('#terminal .mhz').textContent),
    pct: parseInt(document.querySelector('#terminal .pct').textContent, 10),
    status: document.querySelector('#terminal .status').textContent,
  }));
  let r = await read();
  // coarse: hold D/A towards the number, release about 1.5 MHz early
  if (Math.abs(r.mhz - target) > 1.5) {
    const key = r.mhz < target ? 'KeyD' : 'KeyA';
    await page.keyboard.down(key);
    for (;;) {
      r = await read();
      if (key === 'KeyD' ? r.mhz >= target - 1.5 : r.mhz <= target + 1.5) break;
      await page.waitForTimeout(15);
    }
    await page.keyboard.up(key);
    await page.waitForTimeout(150);
  }
  // fine: 0.1 MHz taps until the readout shows the number
  for (let i = 0; i < 60; i++) {
    r = await read();
    const diff = Math.round((target - r.mhz) * 10);
    if (diff === 0) break;
    await page.keyboard.press(diff > 0 ? 'KeyD' : 'KeyA');
    await page.waitForTimeout(45);
  }
  // gain: raise it while the match meter climbs, back off if it falls
  let best = (await read()).pct;
  let key = 'KeyW';
  let burst = 160;
  for (let i = 0; i < 40 && best < 93; i++) {
    await page.keyboard.down(key);
    await page.waitForTimeout(burst);
    await page.keyboard.up(key);
    await page.waitForTimeout(60);
    const now = (await read()).pct;
    if (now < best) {
      key = key === 'KeyW' ? 'KeyS' : 'KeyW';
      burst = Math.max(25, burst / 2);
    }
    best = now;
  }
  return read();
}

try {
  await page.goto(server.resolvedUrls.local[0] + '?smoke');
  await until(() => window.__game?.state === 'playing', 'playing');
  // record objectives and subtitles by wrapping the game's own calls
  await page.evaluate(() => {
    const g = window.__game;
    window.__log = { objectives: [], lines: [], gated: [] };
    // F1: with the radio off Mara's non-STORY lines are dropped by the gate: they still count as reached
    window.__events?.on('dialogue:gated', ({ speaker, reason }) => speaker === 'MARA' && /radio/.test(reason ?? '') && window.__log.gated.push(reason));
    const set = g.objectives.set.bind(g.objectives);
    g.objectives.set = (id, text, title) => { const r = set(id, text, title); window.__log.objectives.push([id, g.objectives.current?.title ?? title]); return r; };
    const say = g.ui.setSubtitle.bind(g.ui);
    g.ui.setSubtitle = (text, speaker, o) => { if (text) window.__log.lines.push([speaker, text]); return say(text, speaker, o); };
  });
  await page.evaluate(() => window.__game.scenes.load('facility'));
  await until(() => window.__game.scenes.currentKey === 'facility' && !window.__game.transitioning, 'facility loaded');
  await page.keyboard.press('Digit1'); // emitter in hand
  await page.waitForTimeout(2500); // settle (Mara's arrival line fa_mara_04 is cut: reports/MARA-lines.md)

  // waypoints come from the scene (the layout lives in FacilityScene, not here)
  const nav = await page.evaluate(() => window.__game.scenes.current.nav);
  // 1. stairs → generator room → console
  await path(nav.toGen);
  await use('Use the frequency console', [nav.console[0], 1.0, nav.console[2]]);
  await until(() => !!document.querySelector('#terminal.freq'), 'puzzle overlay', 5000);
  await page.waitForTimeout(400);
  const tuned = await tune(147.3);
  console.log('[facility] tuned', tuned);
  await until(() => document.querySelector('#terminal .status')?.textContent === 'SIGNAL LOCK', 'SIGNAL LOCK', 8000);
  await page.screenshot({ path: shot('06-puzzle') });
  await until(() => window.__game.metrics.power !== undefined && !window.__game.modal, 'power restored', 8000);
  console.log('[facility] power restored at', (await state()).t.toFixed(1), 's');

  // 2. security memo on the desk by the door
  await path(nav.toMemo);
  await readDoc('Read document', nav.memo);

  // 3. corridor → lab (Echoes are fought on the way)
  await path(nav.toLab);
  await page.waitForTimeout(300);
  const posOf = (expr) => page.evaluate(`(() => { const o = ${expr}; const v = o.getWorldPosition(o.position.clone()); return [v.x, v.y, v.z]; })()`);
  await readDoc('Read document', await posOf('window.__game.scenes.current.docObjs.doc_01'), '06-doc');
  await use('Take the access card', await posOf('window.__game.scenes.current.cardObj'));
  await until(() => window.__game.metrics.card !== undefined, 'card taken', 5000);
  await path(nav.toLost);
  await until(() => window.__game.metrics.lost !== undefined, 'the Lost', 6000);
  await aimAt(...nav.lost);
  await page.waitForTimeout(700);
  await page.screenshot({ path: shot('06-lost') });
  await path(nav.toTerminal);
  // the lab ambush can leave the player off the mark: one retry from the stand point
  await readDoc('Read terminal log', nav.terminal).catch(async () => {
    await walkTo(...nav.toTerminal[0], 0.3);
    await readDoc('Read terminal log', nav.terminal);
  });
  await until(() => window.__game.objectives.current?.id === 'the-lost', 'THE LOST objective', 5000);

  // 4. Mara's note + security door
  await path(nav.toNote);
  const note = await readDoc('Read the handwritten note', nav.note);
  await until(() => window.__game.objectives.current?.id === 'her-voice', 'HER VOICE objective', 5000);
  await walkTo(...nav.toReader[0], 0.3);
  await use('Use the access card', nav.reader);
  await until(() => window.__game.metrics.door_open !== undefined, 'security door', 5000);
  await page.waitForTimeout(2200);

  // 5. crouch-walk past the sleepers in the containment tubes, along the east wall
  await page.evaluate(() => {
    window.__log.sleepers = window.__game.enemies.list.filter((e) => e.kind === 'sleeper').length;
  });
  setCrouch(true);
  await path([[0, -35.5], [6.3, -37.5], [6.4, -47]], 0.6);
  await aimAt(4.5, 1.2, -48.2);
  await page.waitForTimeout(400);
  await page.screenshot({ path: shot('06-sleepers') });
  await path([[6.4, -61.5], [0.6, -64.5], [0.3, -67.4]], 0.5);
  setCrouch(false);
  await use('Take the elevator down', [1.25, 1.25, -68.94]);
  await until(() => window.__game.scenes.currentKey === 'tunnel' && !window.__game.transitioning, 'tunnel scene', 20_000);

  const log = await page.evaluate(() => ({ ...window.__log, wakes: window.__game.metrics.sleeper_wake !== undefined ? 1 : 0 }));
  const s = await state();
  console.log('[facility] objectives', log.objectives.map((o) => o.join(':')).join(' → '));
  console.log('[facility] lines', log.lines.map(([sp]) => sp).join(', '));
  console.log('[facility] note author:', note, '| shots', drv.stats.shots, '| hp', Math.round(s.hp), '| sleepers', log.sleepers, '| corridor', s.m.facility_corridor_clear, 'lab', s.m.facility_lab_clear);
  const ids = log.objectives.map((o) => o[0]);
  let at = -1;
  for (const [id, title] of EXPECTED) {
    const i = ids.indexOf(id);
    if (i < 0) errors.push(`objective ${id} never set`);
    else if (i < at) errors.push(`objective ${id} out of order`);
    else if (log.objectives[i][1] !== title) errors.push(`objective ${id} title ${log.objectives[i][1]} (want ${title})`);
    at = Math.max(at, i);
  }
  for (const [sp, text] of log.lines) if (!sp) errors.push(`subtitle without speaker: ${text}`);
  const mara = log.lines.filter((l) => l[0] === 'MARA').length + log.gated.length; // heard, or held/dropped by the radio switch
  for (const sp of ['ELIAS', 'THE LOST', 'UNKNOWN']) if (!log.lines.some((l) => l[0] === sp)) errors.push(`no ${sp} line heard`);
  if (mara < 2) errors.push(`expected both MARA facility lines (heard or radio-gated), got ${mara}`);
  if (log.wakes > 0) errors.push('a sleeper woke while the player crept past');
  if (log.sleepers < 3) errors.push(`expected sleepers in the containment tubes, got ${log.sleepers}`);
  for (const k of ['facility_corridor_wave1', 'facility_corridor_clear', 'facility_lab_clear']) if (s.m[k] === undefined) errors.push(`milestone ${k} missing`);
  console.log('[facility] milestones', s.m);
} catch (err) {
  errors.push(`facility script: ${err.message}`);
  await page.screenshot({ path: shot('06-fail') }).catch(() => {});
  console.error('[facility] last state', JSON.stringify(await state().catch(() => null)));
  console.error('[facility] ray', await page.evaluate(() => {
    const g = window.__game; const ix = g.interaction;
    const o = g.camera.getWorldPosition(g.camera.position.clone()); const d = g.camera.getWorldDirection(o.clone());
    ix.raycaster.set(o, d); ix.raycaster.far = 4;
    const hits = ix.raycaster.intersectObjects(ix.targets.filter((e) => e.enabled).map((e) => e.object), true).slice(0, 3)
      .map((h) => `${h.object.userData.interactable?.prompt}@${h.distance.toFixed(2)}`);
    const block = g.physics.castRay(o, d, 4, g.player.collider);
    const doc = g.scenes.current.docObjs?.doc_01?.position;
    return { hits, block: block?.distance, doc: doc && [doc.x, doc.y, doc.z], cam: [o.x, o.y, o.z] };
  }).catch((e) => e.message));
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
if (errors.length) {
  console.error(`[facility] FAILED with ${errors.length} error(s):`);
  for (const e of errors) console.error('  - ' + e);
  process.exit(1);
}
console.log('[facility] PASSED');
process.exit(0);
