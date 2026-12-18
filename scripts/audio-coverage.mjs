// npm run test:audio [-- before|after|report]   (builds first)
// Audio coverage run: plays the opening, forest, facility and a bit of the reactor through
// window.__audioLog (debug-only log in src/audio/AudioLog.js), then lists sounds that played,
// manifest sounds that never played, and game events that made no sound.
// Writes reports/A2-coverage-<label>.json; with both before/after present also
// reports/A2-audio-coverage.md. Interactions are triggered directly (scene logic, not input).
import { preview } from 'vite';
import { chromium } from 'playwright';
import { existsSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { SOUNDS } from '../src/audio/sounds.js';
import { AUDIO_EVENTS, AUDIO_EVENT_SOUNDS } from '../src/audio/events.js';
import { startRadioBot } from './lib/radioBot.mjs';

const root = resolve(import.meta.dirname, '..');
const label = process.argv[2] ?? 'after'; // before | after | report (rebuild the .md from the saved JSON only)
const run = label !== 'report';
if (!existsSync(resolve(root, 'dist/index.html'))) {
  console.error('[audio] dist/ missing, run npm run build first');
  process.exit(1);
}
const server = await preview({ root, preview: { port: 4191, strictPort: false, open: false }, logLevel: 'warn' });
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
startRadioBot(page); // F1: V when Mara has a line
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(e.message));
const wait = (ms) => page.waitForTimeout(ms);
const until = (fn, what, timeout = 20_000) => page.waitForFunction(fn, null, { timeout, polling: 100 }).catch(() => console.warn(`[audio] timeout: ${what}`));
const use = (prompt) => page.evaluate((p) => {
  const g = window.__game;
  const e = g.interaction.targets.find((t) => t.prompt === p || t.prompt.startsWith(p));
  if (!e) return false;
  e.onInteract?.(e);
  if (e.once) g.interaction.unregister(e);
  return true;
}, prompt);
const tp = (x, z, dy = 0.3) => page.evaluate(([x, z, dy]) => {
  const p = window.__game.player;
  p.currPos.set(x, p.currPos.y + dy, z);
  p.prevPos.copy(p.currPos);
  p.body.setTranslation(p.currPos, true);
}, [x, z, dy]);
const walk = async (ms, keys = ['KeyW']) => {
  for (const k of keys) await page.keyboard.down(k);
  await wait(ms);
  for (const k of keys) await page.keyboard.up(k);
};
const step = (s) => console.log(`[audio] ${s}`);
// ambient-life sweep: fires the random one-shot timer n times (dialogue cleared so it is a quiet moment)
const sweep = async (n) => {
  for (let i = 0; i < n; i++) {
    await page.evaluate(() => { const g = window.__game; g.dialogue.clear(); g.audio.combat = 0; g.audio.life.timer = 0; });
    await wait(400);
  }
};

// --- CLICK TO START gate: a real browser blocks audio until a gesture --------------------------
const gate = {};
let n4;
let n1 = {};
if (run) {
  const b2 = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=user-gesture-required'] });
  const p2 = await b2.newPage({ viewport: { width: 1280, height: 720 } });
  await p2.addInitScript(() => {
    const AC = window.AudioContext;
    window.__ctxs = [];
    window.AudioContext = class extends AC { constructor(...a) { super(...a); window.__ctxs.push(this); } };
  });
  await p2.goto(server.resolvedUrls.local[0]);
  await p2.waitForSelector('.screen.start', { timeout: 60_000 }).catch(() => {});
  gate.startScreen = await p2.evaluate(() => !!document.querySelector('.screen.start'));
  gate.before = await p2.evaluate(() => window.__ctxs.map((c) => c.state).join(',') || 'none');
  await p2.mouse.click(640, 360);
  await p2.waitForTimeout(1500);
  gate.after = await p2.evaluate(() => window.__ctxs.map((c) => c.state).join(','));
  gate.menu = await p2.evaluate(() => !!document.querySelector('.screen .menu button[data-a="new"]'));
  await b2.close();
  console.log('[audio] start gate', JSON.stringify(gate));
}

if (run) try {
  await page.goto(server.resolvedUrls.local[0] + '?smoke');
  await until(() => window.__game?.state === 'playing' && window.__audioLog, 'playing', 60_000);
  await page.mouse.click(640, 360);
  // 14S: silence-gap + voice-duck sampler (every 250 ms while playing): longest stretch per scene
  // with neither music nor ambience audible, and the music/ambience gain ratio under voice lines.
  await page.evaluate(() => {
    const g = window.__game, a = g.audio;
    const out = window.__mix = { gaps: {}, duckMusic: [], duckAmb: [], line: null, lineAt: 0 };
    let since = null;
    setInterval(() => {
      if (g.state !== 'playing' || g.transitioning) { since = null; return; }
      const key = g.scenes.currentKey;
      const m = a.music?.howl, amb = a.ambience;
      // N4: gameplay music plays through the MusicDirector's Web Audio bus instead of a Howl
      const d = a.director;
      const dir = d?.active && d.bus && d.bus.gain.value > 0.005 && [...d.layers.values()].some((l) => l.gain && l.gain.gain.value > 0.01);
      const audible = dir || (m && m.playing() && m.volume() > 0.01) || (amb && amb.playing() && amb.volume() > 0.01);
      const now = performance.now();
      since = audible ? null : since ?? now;
      if (since !== null) out.gaps[key] = Math.max(out.gaps[key] ?? 0, (now - since) / 1000);
      out.gaps[key] ??= 0;
      if (g.dialogue?.current !== out.line) { out.line = g.dialogue?.current; out.lineAt = now; }
      if (g.dialogue?.current && now - out.lineAt > 700) { // after the duck fade
        if (m && a.music.base) out.duckMusic.push(m.volume() / (a.music.base * a.mixMusic));
        else if (dir && d.busV) out.duckMusic.push(d.bus.gain.value / (d.busV / (a.musicDuck || 1)));
        if (amb && a.ambienceVolume) out.duckAmb.push(amb.volume() / (a.ambienceVolume * (a.scanDuck ?? 1)));
      }
    }, 250);
  });

  step('opening: radio crackle, fragment, walk, jump, flashlight');
  await wait(4500);
  await walk(2500);
  await page.keyboard.press('Space');
  await wait(900);
  await walk(1500, ['KeyW', 'ShiftLeft']);
  await walk(1200, ['KeyW', 'KeyC']);
  await page.keyboard.press('KeyF');
  await wait(300);
  await page.keyboard.press('KeyF');
  await use('Pick up the radio');
  await wait(9000);

  step('scanner, emitter case, equip, fire, documents');
  await page.keyboard.press('KeyR');
  await wait(1500);
  await page.keyboard.press('KeyR');
  await use('Take the signal emitter');
  await wait(1500);
  await page.keyboard.press('Digit1');
  await wait(400);
  await page.keyboard.press('Digit2');
  await wait(600);
  await page.mouse.click(640, 360);
  await wait(500);
  await use('Read sign');
  await wait(1200);
  await page.evaluate(() => window.__game.closeModal());
  await use('Search backpack');
  await wait(1500);
  await page.evaluate(() => window.__game.closeModal());

  step('forest walk to the tower, first Echo');
  const tower = await page.evaluate(() => {
    const s = window.__game.scenes.current;
    return s.hatchPos ? { hz: s.hatchPos.z, hx: s.hatchPos.x } : {};
  });
  await page.evaluate(() => window.__game.scenes.current.spawn.position.z);
  await tp(-2.6, -38, 1.5);
  await wait(800);
  await walk(1500);
  await until(() => (window.__game.enemies?.list ?? []).length > 0, 'echo spawned', 8000);
  await wait(4000);
  await page.evaluate(() => window.__game.health.damage(10, 'test'));
  await wait(600);
  for (let i = 0; i < 4; i++) {
    await page.evaluate(() => { const e = window.__game.enemies.list.find((x) => !x.dead); e?.hit(1, e.feet.clone()); });
    await wait(500);
  }
  await wait(6000);
  if (tower.hz !== undefined) await tp(tower.hx + 1.5, tower.hz + 1.5, 1);
  await wait(4000); // generator hum / lamp buzz near the cabin
  await sweep(14);

  step('hatch -> facility');
  // session 09: the hatch is a signal lock guarded by Echo waves. Tune it (same shortcut as the
  // facility console below), stop the waves, then open the hatch.
  await use('Open the cellar hatch');
  await until(() => !!window.__game.modal, 'hatch lock', 5000);
  await page.evaluate(() => { const g = window.__game; g.waves.stop('forest_hatch'); const m = g.modal; m.freq = m.o.target; m.gain = m.o.targetGain; });
  await until(() => window.__game.metrics.hatch_lock_tuned !== undefined, 'hatch lock tuned', 12_000);
  await page.evaluate(() => { const g = window.__game; if (g.modal) g.closeModal(); g.scenes.current.hatchLock.cleared = true; g.scenes.current.hatchLock.onOpen(); });
  await until(() => window.__game.scenes.currentKey === 'facility' && !window.__game.transitioning, 'facility', 30_000);
  await wait(2500);
  await walk(2000);
  await use('Use the frequency console');
  await until(() => !!window.__game.modal, 'puzzle', 5000);
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('KeyD'); // dial ticks
    await wait(80);
  }
  await page.evaluate(() => { const m = window.__game.modal; m.freq = m.o.target; m.gain = m.o.targetGain; });
  await until(() => window.__game.metrics.power !== undefined, 'power', 12_000);
  await page.evaluate(() => window.__game.closeModal());
  await wait(1500);
  for (const p of ['Read document', 'Read terminal log', 'Read the handwritten note']) {
    if (await use(p)) {
      await wait(1200);
      await page.evaluate(() => window.__game.closeModal());
      await wait(400);
    }
  }
  await use('Lab door');
  await wait(800);
  await use('Take the access card');
  await wait(800);
  await use('Use the access card');
  await wait(3000);
  await page.evaluate(() => window.__game.health.damage(25, 'test'));
  await wait(400);
  await page.evaluate(() => window.__game.health.damage(45, 'test'));
  await wait(3000);
  await page.keyboard.press('Escape');
  await wait(800);
  await page.evaluate(() => document.querySelector('.screen button[data-a="resume"]')?.click());
  await wait(800);
  await sweep(10);
  await use('Take the elevator down');
  // session 09: the elevator leads to THE DEEP (mine tunnel) first
  await until(() => window.__game.scenes.currentKey === 'tunnel' && !window.__game.transitioning, 'tunnel', 30_000);
  step('tunnel');
  await wait(4000);
  // N4: MusicDirector (src/audio/MusicDirector.js): calm → tension → hunt (+ stinger) → down, hide muffle, boss → phase 2
  step('N4 music director');
  n4 = await page.evaluate(async () => {
    const ev = window.__events, g = window.__game, d = g.audio.director;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const states = [], stings = [];
    const off1 = ev.on('music:state', (p) => states.push(p.state));
    const off2 = ev.on('music:sting', (p) => stings.push(p.id));
    g.enemies.clear?.();
    d.huntAt = d.tenseAt = -1e9; // whatever the tunnel start left behind
    await sleep(1200);
    const calm = d.state;
    const layers = [...d.layers.keys()];
    states.length = 0;
    ev.emit('echo:search', { position: g.player.position });
    await sleep(500);
    ev.emit('echo:alert', {});
    await sleep(500);
    ev.emit('qte:prompt', {});
    await sleep(400);
    ev.emit('echo:lost', { position: g.player.position });
    await sleep(400);
    d.now += 21; // fast-forward the 10 s holds
    await sleep(400);
    ev.emit('hide:enter', {});
    await sleep(900);
    const muffle = g.audio.hideFilter?.frequency.value ?? null;
    ev.emit('hide:exit', {});
    ev.emit('boss:start');
    await sleep(500);
    ev.emit('boss:phase', { phase: 2 });
    await sleep(500);
    ev.emit('boss:end');
    await sleep(500);
    off1?.(); off2?.();
    return { calm, layers, states, stings, muffle, active: d.active, end: d.state };
  });
  step(`N4 music: ${n4.calm} → ${n4.states.join(' → ')}; stingers ${n4.stings.join(', ') || 'none'}; muffle ${Math.round(n4.muffle)} Hz while hidden; layers ${n4.layers.join(', ')}`);
  const n4want = ['tension', 'hunt', 'tension', 'calm', 'boss', 'boss2', 'calm'];
  if (!n4.active || n4.calm !== 'calm' || n4.states.join() !== n4want.join() || n4.stings.length < 2 || !(n4.muffle < 1500)) errors.push(`[N4] music director: ${JSON.stringify(n4)}`);
  await page.evaluate(() => window.__game.scenes.load('reactor'));
  await until(() => window.__game.scenes.currentKey === 'reactor' && !window.__game.transitioning, 'reactor', 30_000);

  step('reactor');
  await wait(3000);
  await walk(1500);
  if (await use('Tune node')) {
    await wait(1200);
    await page.evaluate(() => window.__game.closeModal());
  }
  await sweep(6);
  await wait(2000);

  // N1: every event in docs/AUDIO-EVENTS.md, plus unknown events / bad payloads (must be ignored silently)
  step('N1 audio events (docs/AUDIO-EVENTS.md)');
  n1 = await page.evaluate(async (names) => {
    const ev = window.__events;
    const g = window.__game;
    const p = g.player.position;
    const at = { x: p.x + 2, y: p.y + 1, z: p.z - 2 };
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    let threw = null;
    try {
      ev.emit('n1:unknown_event', { position: at });
      ev.emit('noise:ping', null);
      ev.emit('crystal:hit', { position: 'nope' });
      ev.emit('sfx', { name: 'no_such_sound' });
      ev.emit('heartbeat:near', { level: 'x' });
    } catch (e) {
      threw = e.message;
    }
    for (const [n, k] of names) {
      for (let i = 0; i < (k > 1 ? 16 : 1); i++) ev.emit(n, { position: at, level: 1 }); // variants are random picks
      await sleep(120);
    }
    ev.emit('heartbeat:near', { level: 0.9 });
    ev.emit('gun:reveal', { position: at, state: 'start' });
    await sleep(600);
    const heart = !!g.audio.nearHeart;
    const pulse = !!g.audio.gunLoop;
    ev.emit('gun:pickup');
    ev.emit('cutscene:static', { level: 1 }); // the level-scaled path
    return { threw, heart, pulse };
  }, Object.entries(AUDIO_EVENTS).map(([n, d]) => [n, [].concat(d.sound).length]));
  await wait(1500);
  await page.evaluate(() => window.__game.health.damage(999, 'test'));
  await wait(3500);

  step('game over -> main menu (menu music) -> new game');
  await page.evaluate(() => document.querySelector('.screen button[data-a="menu"]')?.click());
  await until(() => window.__game.state === 'title' && !window.__game.transitioning, 'title', 30_000);
  await wait(4000);
  await page.evaluate(() => document.querySelector('.screen button[data-a="new"]')?.click());
  await wait(2500);

  const sum = await page.evaluate(() => window.__audioLog.summary());
  sum.errors = errors;
  sum.gate = gate;
  const mix = await page.evaluate(() => { const { line, ...m } = window.__mix; return m; });
  const med = (v) => (v.length ? v.slice().sort((x, y) => x - y)[v.length >> 1] : null);
  mix.limiter = await page.evaluate(() => !!window.__game.audio.limiter);
  sum.mix = { limiter: mix.limiter, gaps: mix.gaps, duckMusic: med(mix.duckMusic), duckAmb: med(mix.duckAmb), voiceSamples: mix.duckMusic.length };
  step(`silence gaps (s, longest per scene): ${JSON.stringify(Object.fromEntries(Object.entries(mix.gaps).map(([k, v]) => [k, +v.toFixed(1)])))}`);
  step(`under voice: music ×${sum.mix.duckMusic?.toFixed(2)}, ambience ×${sum.mix.duckAmb?.toFixed(2)} (${sum.mix.voiceSamples} samples); limiter ${mix.limiter ? 'on' : 'MISSING'}`);
  const n1Missing = AUDIO_EVENT_SOUNDS.filter((id) => !sum.played[id]);
  const n1Failed = AUDIO_EVENT_SOUNDS.filter((id) => sum.failed[id]);
  sum.n1 = { ...n1, missing: n1Missing, failed: n1Failed };
  step(`N1: ${AUDIO_EVENT_SOUNDS.length - n1Missing.length}/${AUDIO_EVENT_SOUNDS.length} event sounds played; near heartbeat ${n1.heart ? 'on' : 'OFF'}; gun pulse ${n1.pulse ? 'on' : 'OFF'}; unknown/bad events ${n1.threw ? 'THREW ' + n1.threw : 'ignored'}`);
  if (n1Missing.length || n1Failed.length || n1.threw || !n1.heart || !n1.pulse) {
    errors.push(`[N1] missing ${n1Missing.join(', ') || '-'}; failed ${n1Failed.join(', ') || '-'}`);
  }
  writeFileSync(resolve(root, `reports/A2-coverage-${label}.json`), JSON.stringify(sum, null, 1));
  step(`played ${Object.keys(sum.played).length} distinct, failed ${Object.keys(sum.failed).length}, events ${Object.keys(sum.events).length}`);
} finally {
  await browser.close();
  server.httpServer.close();
}
if (!run) {
  await browser.close();
  server.httpServer.close();
}

// --- report ---------------------------------------------------------------------------------
const vo = readdirSync(resolve(root, 'public/assets/audio/vo')).map((f) => `vo/${f.replace(/\.\w+$/, '')}`);
const manifest = SOUNDS.filter((s) => s.folder !== 'src').map((s) => ({ id: s.id, planned: !!s.planned, folder: s.folder }));
// Events that are intentionally silent (bookkeeping / visual only, or their sound is driven elsewhere:
// player:footstep is the head-bob hook, steps sound from Footsteps by distance; game:title starts the
// menu music on the next audio tick; marks that only record progress for tests / checkpoints).
const QUIET = /^(scene:loading|scene:loaded|quality:changed|renderer:shadowsize|interact:focus|scanner:signal|objective:complete|dialogue:line|dialogue:end|checkpoint:saved|enemy:dissolved|interact|weapon:pulse|game:resume|game:over|game:title|audio:anchors|player:step|player:footstep|mark:(radio_line|scanner_used|echo_trigger|first_kill|facility_start|reactor_start|waves_start|puzzle_open|death|echo_\d+|node_\w+_open|read_doc_\d+|.*_seen))$/;
// sounds added in A2 (not in the manifest the "before" run was measured against)
const A2 = new Set([...readFileSync(resolve(root, 'src/audio/sounds.js'), 'utf8').split('// --- A2')[1]?.matchAll(/"id": "([^"]+)"/g) ?? []].map((m) => m[1]));
const analyse = (sum, isBefore) => {
  const playedIds = new Set(Object.keys(sum.played).map((n) => (n.startsWith('footstep_') ? n : n)));
  const stepSurfaces = Object.keys(sum.played).filter((n) => n.startsWith('footstep_')).map((n) => n.slice(9));
  const isPlayed = (id) => playedIds.has(id) || (id.startsWith('footstep_') && stepSurfaces.some((s) => id.startsWith(`footstep_${s}`)));
  const never = manifest.filter((m) => !m.planned && !isPlayed(m.id) && !(isBefore && A2.has(m.id))).map((m) => m.id);
  const neverPlanned = manifest.filter((m) => m.planned && !isPlayed(m.id)).map((m) => m.id);
  const voNever = vo.filter((v) => !playedIds.has(v));
  const silent = Object.entries(sum.events).filter(([k, v]) => v.sounds === 0 && !(v.near > 0) && !QUIET.test(k)).map(([k, v]) => `${k} ×${v.count}`);
  const silentSync = Object.entries(sum.events).filter(([k, v]) => v.sounds === 0 && !QUIET.test(k)).map(([k, v]) => `${k} ×${v.count}`);
  return { silentSync, played: Object.entries(sum.played).sort((a, b) => b[1] - a[1]), failed: sum.failed, never, neverPlanned, voNever, silent, mix: sum.mix };
};
const load = (l) => {
  const f = resolve(root, `reports/A2-coverage-${l}.json`);
  return existsSync(f) ? analyse(JSON.parse(readFileSync(f, 'utf8')), l === 'before') : null;
};
const before = load('before');
const after = load('after');
const cur = after ?? before;
const n = (r, k) => (r ? (Array.isArray(r[k]) ? r[k].length : Object.keys(r[k]).length) : '–');
const md = [
  '# A2 audio coverage',
  '',
  'Scripted run (`npm run test:audio`): opening → forest (walk/sprint/crouch, jump, flashlight, radio, scanner, case,',
  'emitter, documents, first Echo, damage) → hatch → facility (puzzle, power, documents, doors, card, pause, damage)',
  '→ elevator → reactor (node, death) → main menu → new game, plus a CLICK TO START check without ?smoke.',
  'Source: window.__audioLog (debug-only, ?smoke / dev). Before = A1 code with the A1 manifest.',
  '',
  '| | before | after |',
  '|---|---|---|',
  `| distinct sounds played | ${n(before, 'played')} | ${n(after, 'played')} |`,
  `| sound requests that failed | ${n(before, 'failed')} | ${n(after, 'failed')} |`,
  `| manifest SFX/amb/music never played (not planned) | ${n(before, 'never')} | ${n(after, 'never')} |`,
  `| game events with no sound (sound started inside the emit) | ${n(before, 'silentSync')} | ${n(after, 'silentSync')} |`,
  `| game events with no sound (also none within -0.25..+0.8 s) | – | ${n(after, 'silent')} |`,
  '',
  `## Played (${label === 'before' ? 'before' : 'after'})`,
  cur.played.map(([k, v]) => `${k} ×${v}`).join(', '),
  '',
  '## Failed requests (name: reason)',
  Object.entries(cur.failed).map(([k, v]) => `${k}: ${Object.entries(v).map(([w, c]) => `${w} ×${c}`).join(', ')}`).join('; ') || 'none',
  '',
  '## Never played (manifest, not planned)',
  cur.never.join(', ') || 'none',
  '',
  'Still unplayed after A2 = wired, but outside this run: Listener detect/strike/hit/dissolve (the run never alerts it),',
  'Echo strike (it dies first), the locked lab door (access_denied), reactor nodes + converge, endings, epilogue, choice',
  'cards; emitter_fire_1 / echo_alert_1 / amb_* are random picks that can miss in one run.',
  '',
  '## Never played (planned features, no game code yet)',
  cur.neverPlanned.join(', ') || 'none',
  '',
  '## Voice lines not reached in this run',
  `${cur.voNever.length} of ${vo.length} (later facility/reactor/ending lines are outside the run)`,
  '',
  '## Game events with no sound',
  cur.silent.join(', ') || 'none',
];
if (before && after) {
  md.push('', '## Before (for comparison)', `never played: ${before.never.join(', ') || 'none'}`, '', `silent events: ${before.silentSync.join(', ') || 'none'}`);
}
if (cur?.mix) {
  const m = cur.mix;
  md.push('', '## Mix (14S)',
    `- Longest stretch with neither music nor ambience audible, per scene (s): ${Object.entries(m.gaps).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', ')}`,
    `- Under voice lines (median gain ratio, ${m.voiceSamples} samples): music ×${m.duckMusic?.toFixed(2)}, ambience ×${m.duckAmb?.toFixed(2)}`,
    `- Master limiter (DynamicsCompressor −3 dB, 20:1) in the chain: ${m.limiter ? 'yes' : 'NO'}`,
    '- Loudness survey: `node scripts/audio/loudness.mjs` → reports/14S-loudness.json; voice lines leveled by `scripts/audio/level.mjs` (−21 LUFS ±1, ≤ −1.5 dBTP).');
}
writeFileSync(resolve(root, 'reports/A2-audio-coverage.md'), md.join('\n') + '\n');
if (errors.length) {
  console.error('[audio] console errors:\n' + errors.slice(0, 10).join('\n'));
  process.exitCode = 1;
}
console.log('[audio] wrote reports/A2-audio-coverage.md');
