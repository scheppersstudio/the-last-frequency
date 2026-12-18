// npm run test:tips  (builds first)
// N2b first-time teaching moments: each tip shows once (key card + Mara line), the right trigger fires it,
// doing the thing / Enter clears it, and the pause menu's "? HELP" page lists the mechanics.
// Screenshots: reports/N2b-tip-*.png, reports/N2b-help.png.
import { preview } from 'vite';
import { chromium } from 'playwright';
import { resolve } from 'node:path';
import { startRadioBot } from './lib/radioBot.mjs';

const root = resolve(import.meta.dirname, '..');
const shot = (n) => resolve(root, `reports/N2b-${n}.png`);
const server = await preview({ root, preview: { port: 4199, strictPort: false, open: false }, logLevel: 'warn' });
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
startRadioBot(page); // F1: V when Mara has a line
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(`console.error: ${m.text()}`));
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
const fails = [];
const check = (ok, what) => (ok ? console.log(`[tips] ok   ${what}`) : (fails.push(what), console.error(`[tips] FAIL ${what}`)));
const G = (fn, arg) => page.evaluate(fn, arg);
const wait = (ms) => page.waitForTimeout(ms);
const until = (fn, what, timeout = 15000) => page.waitForFunction(fn, null, { timeout, polling: 100 }).then(() => true, () => (console.error(`[tips] timed out: ${what}`), false));
const load = async (k) => {
  await G((k) => window.__game.scenes.load(k), k);
  await until(`window.__game.scenes.currentKey === '${k}' && !window.__game.transitioning`, k, 60000);
  await G(() => {
    const g = window.__game;
    g.health.damage = () => {};
    g.dialogue.clear();
    g.tutorial.gapT = 0;
  });
};
const tipShown = (id, timeout = 12000) => until(`window.__shown.includes('${id}') && !!document.querySelector('.n2-tip:not(.hidden)')`, `tip ${id}`, timeout);
const lines = () => G(() => window.__lines.slice());

try {
  await page.goto(server.resolvedUrls.local[0] + '?smoke');
  await until('window.__game?.state === "playing"', 'playing', 60000);
  await G(() => {
    window.__shown = [];
    window.__events.on('tip:show', ({ id }) => window.__shown.push(id));
    window.__lines = [];
    window.__gated = [];
    window.__events.on('dialogue:gated', ({ id }) => window.__gated.push(id));
    const say = window.__game.ui.setSubtitle.bind(window.__game.ui);
    window.__game.ui.setSubtitle = (text, speaker, o) => { if (text) window.__lines.push(`${speaker}: ${text}`); return say(text, speaker, o); };
  });

  // facility: crouch (after a fight), then hide, then stun
  await load('facility');
  await G(() => {
    const g = window.__game;
    const V = g.camera.position.constructor;
    g.scanner.unlocked = g.weapon.unlocked = true;
    g.tutorial.fought = true;
    g.player.teleport({ x: -8, y: 0, z: -15.5 });
    const e = g.enemies.spawn('echo', { position: new V(-5.5, 0, -11.5), yaw: 0, patrolRadius: 1 });
    e.cfg.pause = [60, 60];
    e.setState('idle');
  });
  check(await tipShown('crouch'), 'crouch tip near the first Echo after a fight');
  await page.screenshot({ path: shot('tip-crouch') });
  // the DialogueDirector (laptop) gates HELP lines: Mara only says a tip when the player is stuck, the card
  // is the teaching moment. The line counts if it played or reached the gate.
  check(await until('window.__lines.some((l) => l.startsWith("MARA:") && /blind/.test(l)) || window.__gated.includes("n_tip_crouch")', 'crouch line', 3000), 'Mara\'s crouch line played or gated (HELP)');
  await page.keyboard.down('ControlLeft');
  await until('!document.querySelector(".n2-tip:not(.hidden)")', 'crouching clears the tip', 3000);
  check(await G(() => !window.__game.tutorial.current), 'crouching clears the card');
  await page.keyboard.up('ControlLeft');
  // hide: next to the generator-room locker, the Echo still near
  await G(() => {
    const g = window.__game;
    const s = g.hiding.spots.find((x) => x.kind === 'locker');
    g.player.teleport(s.front);
    g.tutorial.gapT = 0;
  });
  const hideOk = await tipShown('hide');
  if (!hideOk) console.log('[tips] state', await G(() => { const t = window.__game.tutorial; return JSON.stringify({ cur: t.current, pend: t.pending, gap: t.gapT, seen: [...t.seen], modal: !!window.__game.modal, busy: window.__game.dialogue.busy, cut: !!window.__game.cutscenes?.active, qte: window.__game.qte.busy, near: !!window.__game.hiding.nearest(window.__game.player.position, 5), en: window.__game.enemies.list.map((e) => [e.kind, e.state, +e.feet.distanceTo(window.__game.player.position).toFixed(1)]), st: window.__game.state, tr: window.__game.transitioning }); }));
  check(hideOk, 'hide tip at a locker with an Echo near');
  await wait(500);
  await page.screenshot({ path: shot('tip-hide') });
  await page.keyboard.press('Enter');
  await wait(200);
  check(await G(() => !window.__game.tutorial.current), 'Enter skips a tip');
  await G(() => (window.__game.tutorial.gapT = 0));
  check(await tipShown('stun'), 'stun tip in the facility');
  await page.screenshot({ path: shot('tip-stun') });
  const once = await G(() => window.__shown.filter((x) => x === 'crouch').length);
  check(once === 1, `each tip once (crouch shown ${once}x)`);

  // tunnel: the first refill (ammo) crate -> lure
  await load('tunnel');
  await G(() => {
    const g = window.__game;
    const a = g.pickups.list.find((x) => x.type === 'ammo' && x.obj.visible);
    g.scanner.unlocked = true;
    g.player.teleport({ x: a.obj.position.x + 1.5, y: 0, z: a.obj.position.z });
  });
  check(await tipShown('lure'), 'lure tip at the first ammo crate');
  await page.screenshot({ path: shot('tip-lure') });

  // reactor: glow + jam
  await load('reactor');
  await until('window.__game.enemies.list.some((e) => e.kind === "boss" && e.state !== "rise")', 'boss up', 30000);
  await G(() => (window.__game.tutorial.gapT = 0));
  await until('window.__shown.includes("glow") || window.__shown.includes("jam")', 'boss tips', 60000);
  await G(() => {
    const g = window.__game;
    g.tutorial.gapT = 0;
    const n = g.scenes.current.nav.nodes[0];
    g.player.teleport({ x: n.stand[0], y: 0, z: n.stand[1] });
  });
  check(await until('window.__shown.includes("jam")', 'jam tip', 20000), 'jam tip at a node console');
  await G(() => (window.__game.tutorial.gapT = 0));
  check(await until('window.__shown.includes("glow")', 'glow tip', 40000), 'glow tip when it guards its crystals');
  await page.screenshot({ path: shot('tip-boss') });

  // pause -> ? HELP
  await page.keyboard.press('Escape');
  await until('!!document.querySelector(\'.mm button[data-a="help"]\')', 'pause menu', 5000);
  await page.keyboard.press('Shift+Slash');
  const help = await until('!!document.querySelector(\'.mm-panel[data-kind="help"]\') && /HOW TO SURVIVE/.test(document.querySelector(".mm-panel").textContent)', 'help page', 4000);
  check(help, '? opens the HELP page (controls + mechanics)');
  await wait(1200);
  await page.screenshot({ path: shot('help') });
  const all = await lines();
  check(all.every((l) => /^[A-Z]+: /.test(l)), 'every line names its speaker');
} catch (err) {
  fails.push(err.message);
  console.error('[tips]', err);
}
await browser.close();
await server.close();
for (const e of errors) console.error('[tips]', e);
if (fails.length || errors.length) {
  console.error(`[tips] FAILED (${fails.length} checks, ${errors.length} errors)`);
  process.exit(1);
}
console.log('[tips] PASSED');
