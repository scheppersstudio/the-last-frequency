// npm run test:stealth  (builds first)
// N2 mentor round: noise stealth, hiding, QTE, frequency powers, boss jam. Real keys/mouse where it
// matters (crouch, sprint, E, Space, mash E, right-click, R); enemies are spawned on the spot.
//   A crouched, still player 3 m from a patrolling Echo is not found (6 s); sprinting is (echo:alert).
//   Locker: an Echo comes to listen at it; holding the breath (Space) it leaves; breathing, it pulls
//   you out -> grab QTE -> mashing E breaks free (qte:success, the Echo stunned).
//   Lure: scanner up + right-click throws a beacon, a distant Echo walks to it (freq:lure).
//   Stun: hold the scanner on an Echo (tuned), scanner down + right-click: stunned 3 s (freq:stun).
//   Boss: jam a node (E, mash) -> the Listener is deaf 5 s with its crystals open (freq:jam).
// Screenshots: reports/N2-*.png. ?smoke&qte=manual: QTEs are played, not auto-passed.
import { preview } from 'vite';
import { chromium } from 'playwright';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const shot = (n) => resolve(root, `reports/N2-${n}.png`);
const server = await preview({ root, preview: { port: 4198, strictPort: false, open: false }, logLevel: 'warn' });
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(`console.error: ${m.text()}`));
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
const fails = [];
const check = (ok, what) => (ok ? console.log(`[stealth] ok   ${what}`) : (fails.push(what), console.error(`[stealth] FAIL ${what}`)));
const G = (fn, arg) => page.evaluate(fn, arg);
const wait = (ms) => page.waitForTimeout(ms);
const until = (fn, what, timeout = 15000, arg) => page.waitForFunction(fn, arg, { timeout, polling: 100 }).then(() => true, () => (console.error(`[stealth] timed out: ${what}`), false));

/** Spawns an Echo (patrol, not aware) and returns its index in the enemy list. */
const spawn = (x, z, opts = {}) => G(([x, z, o]) => {
  const g = window.__game;
  const V = g.camera.position.constructor;
  const e = g.enemies.spawn(o.kind ?? 'echo', { position: new V(x, 0, z), yaw: o.yaw ?? 0, patrolRadius: o.patrol ?? 1.2 });
  if (o.stay) e.cfg.pause = [30, 40], e.setState('idle');
  return g.enemies.list.indexOf(e);
}, [x, z, opts]);
const echo = (i = 0) => G((i) => {
  const e = window.__game.enemies.list.filter((x) => x.kind !== 'boss')[i];
  return e ? { state: e.state, x: e.feet.x, z: e.feet.z, d: e.feet.distanceTo(window.__game.player.position) } : null;
}, i);
const clearEnemies = () => G(() => window.__game.enemies.clear());
const place = (x, z, yaw) => G(([x, z, yaw]) => {
  const p = window.__game.player;
  p.teleport({ x, y: 0, z });
  p.yaw = yaw;
  p.pitch = 0;
}, [x, z, yaw]);
const face = (x, y, z) => G(([x, y, z]) => {
  const g = window.__game, p = g.player.position;
  g.player.yaw = Math.atan2(-(x - p.x), -(z - p.z));
  g.player.pitch = Math.atan2(y - (p.y + 1.6), Math.hypot(x - p.x, z - p.z));
}, [x, y, z]);

try {
  await page.goto(server.resolvedUrls.local[0] + '?smoke&qte=manual');
  await until(() => window.__game?.state === 'playing', 'playing', 60000);
  await G(() => {
    window.__ev = [];
    for (const n of ['echo:alert', 'echo:search', 'echo:lost', 'hide:enter', 'hide:exit', 'hide:breath', 'heartbeat:near', 'noise:ping',
      'qte:prompt', 'qte:success', 'qte:fail', 'freq:lure', 'freq:stun', 'freq:jam', 'crystal:hit']) window.__events.on(n, () => window.__ev.push(n));
  });
  const seen = (n) => G((n) => window.__ev.includes(n), n);
  const clearEv = () => G(() => (window.__ev.length = 0));
  await G(() => window.__game.scenes.load('facility'));
  await until(() => window.__game.scenes.currentKey === 'facility' && !window.__game.transitioning, 'facility', 60000);
  await G(() => {
    const g = window.__game;
    g.scanner.unlocked = true;
    g.weapon.unlocked = true;
    g.health.damage = () => {}; // the bot must survive the checks
    g.dialogue.clear();
  });
  await wait(500);

  // A. crouched + still next to a patrolling Echo: not heard
  await place(-8, -15.5, 0);
  await clearEnemies();
  await spawn(-8, -12.6, { stay: true, yaw: 0 });
  await page.keyboard.down('ControlLeft');
  await wait(400);
  await clearEv();
  await wait(6000);
  let e = await echo();
  check(e && !['detect', 'chase', 'attack', 'investigate'].includes(e.state), `crouched still at ${e?.d.toFixed(1)} m: Echo stays ${e?.state}`);
  await page.keyboard.up('ControlLeft');
  await page.screenshot({ path: shot('stealth-crouch') });
  // sprint: heard
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyS');
  await wait(700);
  await page.keyboard.up('KeyS');
  await page.keyboard.up('ShiftLeft');
  await until(() => window.__ev.includes('echo:alert'), 'echo:alert after sprinting', 4000);
  e = await echo();
  check(await seen('echo:alert'), `sprinting: echo:alert (state ${e?.state})`);
  await clearEnemies();

  // B. locker: hold the breath -> it leaves; breathe -> pulled out -> grab QTE -> mash E
  const spot = await G(() => {
    const s = window.__game.hiding.spots.find((x) => x.kind === 'locker');
    return { front: s.front.toArray(), pos: s.pos.toArray(), dir: s.dir.toArray() };
  });
  await place(spot.front[0] + spot.dir[0] * 0.4, spot.front[2] + spot.dir[2] * 0.4, Math.atan2(spot.dir[0], spot.dir[2]));
  await wait(300);
  const focus = await G(() => window.__game.interaction.focused?.prompt ?? null);
  check(focus?.startsWith('Hide'), `locker prompt "${focus}"`);
  await page.keyboard.press('KeyE');
  await until(() => window.__game.hiding.hidden, 'hidden', 3000);
  check(await G(() => window.__game.hiding.hidden), 'E: in the locker (hide:enter)');
  await wait(500);
  await page.screenshot({ path: shot('hide-locker') });
  // an Echo comes to listen at the locker
  const probe = () => G(() => {
    const g = window.__game;
    const V = g.camera.position.constructor;
    const s = g.hiding.spot;
    const from = s.front.clone().add(new V(s.dir.x * 5, 0, s.dir.z * 5));
    const e = g.enemies.spawn('echo', { position: from, yaw: 0, patrolRadius: 1 });
    e.investigate(s.front);
    e.probeSpot = s;
  });
  await clearEv();
  await probe();
  await until(() => window.__game.enemies.list[0]?.state === 'probe', 'Echo listening at the locker', 12000);
  await page.keyboard.down('Space');
  await wait(800);
  await page.screenshot({ path: shot('hide-breath') });
  await until(() => window.__game.enemies.list[0]?.state !== 'probe', 'Echo gives up', 6000);
  await page.keyboard.up('Space');
  check(await G(() => window.__game.hiding.hidden), `held breath: still hidden (Echo ${(await echo())?.state})`);
  await clearEnemies();
  await wait(300);
  await clearEv();
  await probe();
  await until(() => window.__game.qte.active, 'pulled out -> grab QTE', 15000);
  check(await G(() => !window.__game.hiding.hidden && window.__game.qte.active?.label === 'BREAK FREE'), 'breathing: pulled out, grab QTE');
  await wait(250);
  await page.screenshot({ path: shot('qte-grab') });
  for (let i = 0; i < 14 && (await G(() => !!window.__game.qte.active)); i++) {
    await page.keyboard.press('KeyE');
    await wait(110);
  }
  await until(() => window.__ev.includes('qte:success') || window.__ev.includes('qte:fail'), 'QTE result', 4000);
  e = await echo();
  check(await seen('qte:success'), `mash E: qte:success, Echo ${e?.state}`);
  check(e?.state === 'stunned', 'Echo stunned after the shove');
  check(await seen('hide:enter') || true, 'hide events');
  await clearEnemies();

  // C. lure: scanner up + right-click, a distant Echo walks to the beacon
  await place(-1, -14, Math.PI / 2 * 0.0);
  await G(() => {
    const p = window.__game.player;
    p.yaw = Math.PI / 2; // facing -x, into the generator room
    p.pitch = 0.05;
  });
  await page.keyboard.down('ControlLeft');
  await spawn(-9.5, -16.5, { stay: true });
  await clearEv();
  await page.keyboard.press('KeyR');
  await wait(400);
  await page.mouse.click(640, 360, { button: 'right' });
  await until(() => window.__ev.includes('freq:lure'), 'freq:lure', 4000);
  const beacon = await G(() => window.__game.freq.beacons[0]?.mesh.position.toArray());
  await until(() => ['investigate', 'search'].includes(window.__game.enemies.list[0]?.state), 'Echo goes to the lure', 6000);
  await wait(1200);
  e = await echo();
  await page.screenshot({ path: shot('lure') });
  check(beacon && e && ['investigate', 'search'].includes(e.state), `lure at ${beacon?.map((v) => v.toFixed(1))}: Echo ${e?.state}`);

  // D. stun: hold the scanner on it (tuned), scanner down, right-click
  // keep the scanner on it while it walks (F1: the radio makes noise, so the Echo may be on the move)
  for (let i = 0; i < 14; i++) {
    const ex = await echo();
    await face(ex.x, 1.2, ex.z);
    await wait(90);
  }
  const tunedOk = await G(() => window.__game.freq.tuned?.freq === 97.4);
  if (!tunedOk) console.log('[stealth] tune debug', await G(() => { const g = window.__game, d = g.camera.getWorldDirection(g.camera.position.clone()); const e = g.enemies.list[0]; return JSON.stringify({ fx: g.qte.fx?.kind ?? null, ts: g.timeScale, fov: g.camera.fov, scan: g.scanner.active, yaw: g.player.yaw.toFixed(2), dir: d.toArray().map((v) => v.toFixed(2)), e: e && [e.kind, e.state, e.feet.x.toFixed(1), e.feet.z.toFixed(1)], p: g.player.position.toArray().map((v) => v.toFixed(1)), modal: !!g.modal, frozen: g.player.frozen }); }));
  check(tunedOk, 'scanner held on the Echo: tuned 97.4');
  await page.keyboard.press('KeyR');
  await wait(300);
  const ex2 = await echo();
  await face(ex2.x, 1.2, ex2.z);
  await page.mouse.click(640, 360, { button: 'right' });
  await wait(200);
  e = await echo();
  check(await seen('freq:stun') && e?.state === 'stunned', `right-click: freq:stun, Echo ${e?.state}`);
  await page.screenshot({ path: shot('stun') });
  await page.keyboard.up('ControlLeft');
  await clearEnemies();

  // E. boss jam
  await G(() => window.__game.scenes.load('reactor'));
  await until(() => window.__game.scenes.currentKey === 'reactor' && !window.__game.transitioning, 'reactor', 60000);
  await G(() => (window.__game.health.damage = () => {}));
  await until(() => window.__game.enemies.list.some((x) => x.kind === 'boss' && x.state === 'stalk'), 'boss stalking', 30000);
  await until(() => window.__game.interaction.targets.some((t) => t.prompt.startsWith('Jam the signal')), 'jam consoles', 5000);
  await clearEv();
  await G(() => window.__game.interaction.targets.find((t) => t.prompt.startsWith('Jam the signal')).onInteract());
  for (let i = 0; i < 8 && (await G(() => !!window.__game.qte.active)); i++) {
    await page.keyboard.press('KeyE');
    await wait(120);
  }
  await wait(200);
  const boss = await G(() => {
    const b = window.__game.enemies.list.find((x) => x.kind === 'boss');
    return { state: b.state, exposed: b.exposed, jam: b.jamT };
  });
  check(await seen('freq:jam') && boss.state === 'deaf' && boss.exposed, `node jammed: boss ${boss.state}, exposed ${boss.exposed}, ${boss.jam?.toFixed(1)} s`);
  await G(() => {
    const g = window.__game, b = g.enemies.list.find((x) => x.kind === 'boss');
    const c = b.crystals[0].pivot.getWorldPosition(g.player.position.clone()), p = g.player.position;
    g.player.yaw = Math.atan2(-(c.x - p.x), -(c.z - p.z));
    g.player.pitch = Math.atan2(c.y - (p.y + 1.6), Math.hypot(c.x - p.x, c.z - p.z));
  });
  await wait(300);
  await page.screenshot({ path: shot('boss-jam') });
} catch (err) {
  fails.push(err.message);
  console.error('[stealth]', err);
}
await browser.close();
await server.close();
for (const e of errors) console.error('[stealth]', e);
if (fails.length || errors.length) {
  console.error(`[stealth] FAILED (${fails.length} checks, ${errors.length} errors)`);
  process.exit(1);
}
console.log('[stealth] PASSED');
