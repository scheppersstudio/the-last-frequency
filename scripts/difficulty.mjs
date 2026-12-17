// node scripts/difficulty.mjs  (headed, ?smoke&qte=manual) — N2b difficulty check: plays like a first-time player.
//  1. walk (no crouch) down the containment hall past 2 patrolling Echoes, ×3: caught? at what distance?
//  2. the same, crouch-walking, ×3: should stay unheard
//  3. grabs: an aware Echo attacks; mash E at a casual 4 / 5 / 6 presses per second -> break free?
//  4. locker: an Echo comes to listen; hold Space when the prompt shows, let go when it leaves -> found?
// Prints a table; exits 1 when the casual (5/s) mash fails or the careful player is caught.
import { preview } from 'vite';
import { chromium } from 'playwright';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const headless = process.argv.includes('--headless');
const server = await preview({ root, preview: { port: 4200, strictPort: false, open: false }, logLevel: 'warn' });
const browser = await chromium.launch({ headless, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const G = (fn, arg) => page.evaluate(fn, arg);
const wait = (ms) => page.waitForTimeout(ms);
const out = [];
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
let bad = 0;

await page.goto(server.resolvedUrls.local[0] + '?smoke&qte=manual&notips');
await page.waitForFunction(() => window.__game?.state === 'playing', null, { timeout: 60000 });
await G(() => window.__game.scenes.load('facility'));
await page.waitForFunction(() => window.__game.scenes.currentKey === 'facility' && !window.__game.transitioning, null, { timeout: 60000 });
await G(() => {
  const g = window.__game;
  g.scanner.unlocked = g.weapon.unlocked = true;
  window.__dmg = 0;
  g.health.damage = (n) => (window.__dmg += n);
  window.__ev = [];
  for (const n of ['echo:alert', 'qte:success', 'qte:fail', 'hide:breath']) window.__events.on(n, () => window.__ev.push([n, g.playTime]));
});

const setup = (patrol) => G((patrol) => {
  const g = window.__game;
  const V = g.camera.position.constructor;
  g.enemies.clear();
  window.__ev.length = 0;
  window.__dmg = 0;
  if (patrol) {
    // two Echoes pacing across the hall, a third of the way and two thirds down
    for (const [z, x0] of [[-44, -5], [-55, 5]]) {
      const e = g.enemies.spawn('echo', { position: new V(x0, 0, z), yaw: 0, route: [new V(-5, 0, z), new V(5, 0, z)] });
      e.cfg.pause = [1, 2];
    }
  }
  g.player.teleport({ x: 0, y: 0, z: -36 });
  g.player.yaw = 0;
  g.player.pitch = 0;
}, patrol);

async function walkHall(crouch) {
  await setup(true);
  await wait(800);
  if (crouch) await page.keyboard.down('ControlLeft');
  await page.keyboard.down('KeyW');
  const t0 = Date.now();
  let caught = null;
  let waiting = false;
  while (Date.now() - t0 < (crouch ? 40000 : 12000)) {
    const s = await G(() => {
      const g = window.__game;
      const a = window.__ev.find((e) => e[0] === 'echo:alert');
      const p = g.player.position;
      const d = Math.min(...g.enemies.list.map((e) => e.feet.distanceTo(p)));
      // something within 3.5 m in front (it crosses the path): a careful player stops and lets it pass
      const block = g.enemies.list.some((e) => e.feet.distanceTo(p) < 3.5 && e.feet.z < p.z + 0.5);
      return { z: p.z, alert: !!a, d, block };
    });
    if (s.alert && !caught) caught = s.d;
    if (crouch && s.block !== waiting) {
      waiting = s.block;
      if (waiting) await page.keyboard.up('KeyW');
      else await page.keyboard.down('KeyW');
    }
    if (s.z < -63) break;
    await wait(100);
  }
  await page.keyboard.up('KeyW');
  if (crouch) await page.keyboard.up('ControlLeft');
  return caught;
}

for (let i = 0; i < (only && only !== 'walk' ? 0 : 3); i++) {
  const c = await walkHall(false);
  out.push(`walk  run ${i + 1}: ${c === null ? 'not heard' : `heard at ${c.toFixed(1)} m`}`);
}
let careful = 0;
for (let i = 0; i < (only && only !== 'crouch' ? 0 : 3); i++) {
  const c = await walkHall(true);
  if (c !== null) careful++;
  out.push(`crouch run ${i + 1}: ${c === null ? 'not heard' : `heard at ${c.toFixed(1)} m`}`);
}
if (careful > 1) bad++;

// grabs at a few mash rates
for (const rate of only && only !== 'grab' ? [] : [4, 5, 6]) {
  await setup(false);
  await G(() => {
    const g = window.__game;
    const V = g.camera.position.constructor;
    const e = g.enemies.spawn('echo', { position: new V(0, 0, -38.5), yaw: Math.PI, aware: true });
    window.__grabEcho = e;
    window.__st = [];
    window.__events.on('enemy:state', ({ enemy, state }) => enemy === e && window.__st.push(`${state}@${g.playTime.toFixed(1)}`));
    g.qte.grabCd = 0;
  });
  if (process.argv.includes('--trace')) console.log('[difficulty] chase trace', await G(async () => {
    const g = window.__game, e = window.__grabEcho, o = [];
    for (let i = 0; i < 12; i++) { await new Promise((r) => setTimeout(r, 300)); o.push(`${e.state} d${e.feet.distanceTo(g.player.position).toFixed(2)} v${e.speed.toFixed(2)} lit${+e.lit} q${+g.enemies.attacking(e)} tok${(g.enemies.tokenT ?? 0).toFixed(1)} n${g.enemies.list.length} p${g.player.position.z.toFixed(2)}`); }
    return o.join(' | ');
  }));
  // wait until it grabs (force it once it is in reach, the 35 % roll is not what we test)
  await page.waitForFunction(() => {
    const g = window.__game, e = window.__grabEcho;
    if (e.state === 'attack' && !g.qte.busy) g.qte.grab(e);
    return g.qte.active;
  }, null, { timeout: 15000, polling: 100 }).catch(async (e) => {
    console.log('[difficulty] no grab:', await G(() => { const e = window.__grabEcho, g = window.__game; return JSON.stringify({ hist: window.__st, st: e.state, d: e.feet.distanceTo(g.player.position), lock: e.lockT, seen: e.lastSeen, busy: g.qte.busy, modal: !!g.modal, hidden: g.hiding.hidden }); }));
    throw e;
  });
  const t0 = Date.now();
  while (await G(() => !!window.__game.qte.active)) {
    await page.keyboard.press('KeyE');
    await wait(1000 / rate - 15);
    if (Date.now() - t0 > 6000) break;
  }
  const ok = await G(() => window.__ev.some((e) => e[0] === 'qte:success'));
  out.push(`grab  mash ${rate}/s: ${ok ? 'broke free' : 'FAILED'} in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  if (rate === 5 && !ok) bad++;
}

// locker
await setup(false);
const res = await G(async () => {
  const g = window.__game;
  const V = g.camera.position.constructor;
  const s = g.hiding.spots.find((x) => x.kind === 'locker' && x.pos.z < -50);
  g.player.teleport(s.front);
  g.hiding.enter(s);
  await new Promise((r) => setTimeout(r, 400));
  const e = g.enemies.spawn('echo', { position: s.front.clone().add(new V(s.dir.x * 6, 0, s.dir.z * 6)), yaw: 0, patrolRadius: 1 });
  e.investigate(s.front);
  e.probeSpot = s;
  window.__probe = e;
  return true;
});
void res;
let holding = false;
let found = false;
let maxHold = 0;
let holdStart = 0;
const t1 = Date.now();
while (Date.now() - t1 < 14000) {
  const s = await G(() => ({ prompt: !document.querySelector('.n2-hide .breath.hidden'), hidden: window.__game.hiding.hidden, state: window.__probe.state, breath: window.__game.hiding.breath, d: window.__probe.feet.distanceTo(window.__game.hiding.spot?.pos ?? window.__game.player.position) }));
  if (process.argv.includes('--trace')) console.log('[difficulty] trace', JSON.stringify(s));
  if (!s.hidden) {
    found = true;
    break;
  }
  if (s.prompt && !holding) {
    await page.keyboard.down('Space');
    holding = true;
    holdStart = Date.now();
  } else if (!s.prompt && holding) {
    await page.keyboard.up('Space');
    holding = false;
    maxHold = Math.max(maxHold, Date.now() - holdStart);
  }
  if (s.state === 'patrol') break;
  await wait(80);
}
if (holding) {
  maxHold = Math.max(maxHold, Date.now() - holdStart);
  await page.keyboard.up('Space');
}
const left = await G(() => window.__game.hiding.breath);
out.push(`locker: ${found ? 'FOUND' : 'safe'} · longest hold ${(maxHold / 1000).toFixed(1)} s · breath left ${left.toFixed(1)} / 8 s`);
if (found) bad++;
await G(() => window.__game.qte.cancel());

console.log(out.map((l) => `[difficulty] ${l}`).join('\n'));
await browser.close();
await server.close();
process.exit(bad ? 1 : 0);
