// npm run test:facility  (builds first)
// Scripted play-through of Scene 2 with keyboard/mouse input only:
//   stairs → generator room → frequency puzzle (tuned by reading the MHz readout and the match
//   meter, like a player) → power → lab (documents, the Lost, access card; Echoes fought with the
//   emitter) → Mara's note + security door → crouch past the Listener → elevator → reactor.
// Checks: objective order + titles, every subtitle has a speaker, the Listener never hears the
// player, no console errors. Screenshots: reports/06-puzzle.png, 06-doc.png, 06-lost.png, 06-listener.png.
import { preview } from 'vite';
import { chromium } from 'playwright';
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
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(`console.error: ${m.text()}`));
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('requestfailed', (r) => errors.push(`requestfailed: ${r.url()} ${r.failure()?.errorText}`));
page.on('response', (r) => r.status() >= 400 && errors.push(`HTTP ${r.status()}: ${r.url()}`));

const EXPECTED = [
  ['restore-power', 'BELOW ZERO'], ['search-lab', 'PROJECT LULLABY'], ['the-lost', 'THE LOST'],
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
const until = (fn, what, timeout = 30_000) => page.waitForFunction(fn, null, { timeout, polling: 100 }).catch(() => {
  throw new Error(`timed out waiting for ${what}`);
});
const release = async (keys) => { for (const k of keys) await page.keyboard.up(k); };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const yawTo = (s, x, z) => Math.atan2(-(x - s.x), -(z - s.z));
const eye = (s) => s.y + 1.6 - 0.6 * s.ck;
const pitchTo = (s, x, y, z) => Math.atan2(y - eye(s), Math.hypot(x - s.x, z - s.z));

async function turnStep(dYaw, dPitch) {
  const keys = [];
  if (Math.abs(dYaw) > 0.012) keys.push([dYaw > 0 ? 'ArrowLeft' : 'ArrowRight', Math.abs(dYaw) / 1.9]);
  if (Math.abs(dPitch) > 0.02) keys.push([dPitch > 0 ? 'ArrowUp' : 'ArrowDown', Math.abs(dPitch) / 1.4]);
  if (!keys.length) return true;
  for (const [k] of keys) await page.keyboard.down(k);
  await page.waitForTimeout(Math.max(8, Math.min(150, Math.max(...keys.map(([, s]) => s)) * 1000)));
  await release(keys.map(([k]) => k));
  return false;
}
async function aim(yawFn, pitchFn, tries = 80) {
  for (let i = 0; i < tries; i++) {
    const q = await state();
    if (await turnStep(wrap(yawFn(q) - q.yaw), pitchFn(q) - q.pitch)) return q;
  }
  return state();
}
const aimAt = (x, y, z) => aim((q) => yawTo(q, x, z), (q) => pitchTo(q, x, y, z));

let crouch = false;
let shots = 0;
/** Fights any Echo (not the Listener) that comes for the player. */
async function fight() {
  for (let n = 0; n < 400; n++) {
    const s = await state();
    const e = s.enemies.filter((x) => x.kind === 'echo')
      .map((x) => ({ ...x, d: Math.hypot(x.x - s.x, x.z - s.z) }))
      .filter((x) => x.d < 11 && (x.state !== 'patrol' && x.state !== 'idle' || x.d < 7)).sort((a, b) => a.d - b.d)[0];
    if (!e) return;
    if (s.hp <= 0) throw new Error('player died fighting an Echo');
    const dYaw = wrap(yawTo(s, e.x, e.z) - s.yaw);
    const dPitch = pitchTo(s, e.x, e.y + 1.15, e.z) - s.pitch;
    const aligned = Math.abs(dYaw) < Math.max(0.03, 0.3 / e.d) && Math.abs(dPitch) < 0.09;
    if (aligned && e.state !== 'stunned') {
      await page.mouse.down();
      await page.mouse.up();
      shots++;
      await page.waitForTimeout(480);
    } else if (await turnStep(dYaw, dPitch)) await page.waitForTimeout(40);
  }
}

/** Turn towards (x, z), then hold W (and C when sneaking) with small steering corrections. */
async function walkTo(x, z, stop = 0.45, maxT = 60) {
  await aim((q) => yawTo(q, x, z), () => 0);
  const keys = ['KeyW', ...(crouch ? ['KeyC'] : [])];
  for (const k of keys) await page.keyboard.down(k);
  const t0 = (await state()).t;
  for (;;) {
    const q = await state();
    if (Math.hypot(x - q.x, z - q.z) < stop) break;
    if (q.t - t0 > maxT) throw new Error(`stuck walking to ${x},${z} (at ${q.x.toFixed(1)},${q.z.toFixed(1)})`);
    if (!crouch && q.enemies.some((e) => e.kind === 'echo' && Math.hypot(e.x - q.x, e.z - q.z) < (e.state === 'patrol' || e.state === 'idle' ? 7 : 11))) {
      await release(['KeyW', 'ArrowLeft', 'ArrowRight']);
      await fight();
      await aim((qq) => yawTo(qq, x, z), () => 0);
      await page.keyboard.down('KeyW');
      continue;
    }
    const d = wrap(yawTo(q, x, z) - q.yaw);
    await page.keyboard[d > 0.04 ? 'down' : 'up']('ArrowLeft');
    await page.keyboard[d < -0.04 ? 'down' : 'up']('ArrowRight');
    await page.waitForTimeout(25);
  }
  await release([...keys, 'ArrowLeft', 'ArrowRight']);
}
const path = async (pts, stop) => { for (const [x, z] of pts) await walkTo(x, z, stop); };

/** Look at a thing and press E once its prompt is focused. */
async function use(prompt, [x, y, z]) {
  await aimAt(x, y, z);
  await until(`window.__game.interaction.focused?.prompt === ${JSON.stringify(prompt)}`, `prompt "${prompt}"`, 8000);
  await page.keyboard.press('KeyE');
}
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
    window.__log = { objectives: [], lines: [], alerts: 0, listenerStates: new Set() };
    const set = g.objectives.set.bind(g.objectives);
    g.objectives.set = (id, text, title) => { window.__log.objectives.push([id, title]); return set(id, text, title); };
    const say = g.ui.setSubtitle.bind(g.ui);
    g.ui.setSubtitle = (text, speaker, o) => { if (text) window.__log.lines.push([speaker, text]); return say(text, speaker, o); };
  });
  await page.evaluate(() => window.__game.scenes.load('facility'));
  await until(() => window.__game.scenes.currentKey === 'facility' && !window.__game.transitioning, 'facility loaded');
  await page.keyboard.press('Digit2'); // emitter in hand
  await until(() => window.__game.dialogue.current?.id === 'fa_mara_04' || window.__log.lines.some((l) => l[0] === 'MARA'), 'MARA line', 10_000);

  // 1. stairs → generator room → console
  await path([[0, 1.0], [0, -6], [-2.8, -6], [-4.8, -8.2]]);
  await use('Use the frequency console', [-4.8, 1.0, -9.9]);
  await until(() => !!document.querySelector('#terminal.freq'), 'puzzle overlay', 5000);
  await page.waitForTimeout(400);
  const tuned = await tune(147.3);
  console.log('[facility] tuned', tuned);
  await until(() => document.querySelector('#terminal .status')?.textContent === 'SIGNAL LOCK', 'SIGNAL LOCK', 8000);
  await page.screenshot({ path: shot('06-puzzle') });
  await until(() => window.__game.metrics.power !== undefined && !window.__game.modal, 'power restored', 8000);
  console.log('[facility] power restored at', (await state()).t.toFixed(1), 's');

  // 2. security memo on the desk by the door
  await path([[-3.0, -4.0], [-2.6, -3.1]]);
  await readDoc('Read document', [-2.5, 0.79, -2.1]);

  // 3. corridor → lab (Echoes are fought on the way)
  await path([[-2.4, -6], [0, -6.5], [0, -17], [3.2, -17], [5.9, -13.7]]);
  await page.waitForTimeout(300);
  const posOf = (expr) => page.evaluate(`(() => { const o = ${expr}; const v = o.getWorldPosition(o.position.clone()); return [v.x, v.y, v.z]; })()`);
  await readDoc('Read document', await posOf('window.__game.scenes.current.docObjs.doc_01'), '06-doc');
  await use('Take the access card', await posOf('window.__game.scenes.current.cardObj'));
  await until(() => window.__game.metrics.card !== undefined, 'card taken', 5000);
  await path([[8.4, -14.2], [8.3, -19.6]]);
  await until(() => window.__game.metrics.lost !== undefined, 'the Lost', 6000);
  await aimAt(6.6, 1.3, -22);
  await page.waitForTimeout(700);
  await page.screenshot({ path: shot('06-lost') });
  await walkTo(9.5, -18.0);
  await readDoc('Read terminal log', [10.6, 1.1, -18.0]);
  await until(() => window.__game.objectives.current?.id === 'the-lost', 'THE LOST objective', 5000);

  // 4. Mara's note + security door
  await path([[8.2, -17], [3.0, -17], [0, -17.5], [0, -31.8], [-0.3, -32.6]]);
  const note = await readDoc('Read the handwritten note', [-1.48, 1.45, -33.3]);
  await until(() => window.__game.objectives.current?.id === 'her-voice', 'HER VOICE objective', 5000);
  await walkTo(0.5, -32.8, 0.3);
  await use('Use the access card', [1.47, 1.3, -33.4]);
  await until(() => window.__game.metrics.door_open !== undefined, 'security door', 5000);
  await page.waitForTimeout(2200);

  // 5. crouch-walk past the Listener along the east wall
  await page.evaluate(() => {
    const l = window.__game.scenes.current.listener;
    window.__log.listener = l;
    const orig = l.onStateChange.bind(l);
    l.onStateChange = (st, prev) => { window.__log.listenerStates.add(st); if (st === 'detect' || st === 'chase') window.__log.alerts++; return orig(st, prev); };
  });
  crouch = true;
  await path([[0, -35.5], [6.3, -37.5], [6.4, -47]], 0.6);
  await aimAt(0, 1.4, -48);
  await page.waitForTimeout(400);
  await page.screenshot({ path: shot('06-listener') });
  await path([[6.4, -61.5], [0.6, -64.5], [0.3, -67.4]], 0.5);
  crouch = false;
  await use('Take the elevator down', [1.25, 1.25, -68.94]);
  await until(() => window.__game.scenes.currentKey === 'reactor' && !window.__game.transitioning, 'reactor scene', 20_000);

  const log = await page.evaluate(() => ({ ...window.__log, listenerStates: [...window.__log.listenerStates], listener: null }));
  const s = await state();
  console.log('[facility] objectives', log.objectives.map((o) => o.join(':')).join(' → '));
  console.log('[facility] lines', log.lines.map(([sp]) => sp).join(', '));
  console.log('[facility] note author:', note, '| shots', shots, '| hp', Math.round(s.hp), '| listener states', log.listenerStates.join(','));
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
  for (const sp of ['MARA', 'ELIAS', 'THE LOST', 'UNKNOWN']) if (!log.lines.some((l) => l[0] === sp)) errors.push(`no ${sp} line heard`);
  if (log.lines.filter((l) => l[0] === 'MARA').length < 2) errors.push('expected both MARA facility lines');
  if (log.alerts > 0) errors.push(`the Listener heard the player (${log.alerts}x) while sneaking`);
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
