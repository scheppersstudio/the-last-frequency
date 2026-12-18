// node scripts/capture.mjs  (after npm run build) — records the pitch-deck gameplay clips into pitch/clips/.
// Headed Chromium, 1920x1080, Medium, ?capture (debug-only helper, src/core/Capture.js).
// Canvas clips: canvas.captureStream(60) + MediaRecorder VP9. Clips whose story lives in the HTML overlay
// (title screen, frequency puzzle, final choice) are recorded with the CDP screencast instead.
// Scripted camera: the view eases toward a look target every frame (no jitter), walking uses real input.
// ONLY=2,4 records a subset. Every clip → MP4 H.264 1280x720 (≤4 MB) + poster JPG.
import { preview } from 'vite';
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync, rmSync, statSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';

const root = resolve(import.meta.dirname, '..');
const OUT = resolve(root, 'pitch/clips');
const TMP = resolve(tmpdir(), 'tlf-capture');
mkdirSync(OUT, { recursive: true });
rmSync(TMP, { recursive: true, force: true });
mkdirSync(TMP, { recursive: true });
const ONLY = process.env.ONLY?.split(',').map(Number);
const want = (n) => !ONLY || ONLY.includes(n);
const ff = (args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' });

const server = await preview({ root, preview: { port: 4195, strictPort: false, open: false }, logLevel: 'warn' });
const URL0 = server.resolvedUrls.local[0];
const browser = await chromium.launch({
  headless: false,
  args: ['--force-device-scale-factor=1', '--window-position=0,0', '--window-size=1920,1080', '--autoplay-policy=no-user-gesture-required',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--disable-features=CalculateNativeWinOcclusion', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(() => localStorage.setItem('tlf.quality', 'medium'));
const wait = (ms) => page.waitForTimeout(ms);
const G = (fn, arg) => page.evaluate(fn, arg);
const log = (s) => console.log(`[capture] ${s}`);
const until = (fn, timeout = 30_000, arg) => page.waitForFunction(fn, arg, { timeout, polling: 100 }).then(() => true, () => false);

// --- page setup -------------------------------------------------------------------------------------
async function boot(menu = false) {
  await page.goto(URL0 + (menu ? '?capture=menu' : '?capture'));
  if (menu) return;
  await until(() => window.__game?.state === 'playing' && window.__capture, 120_000);
  await G(() => {
    const g = window.__game;
    g.health.damage = () => {};
    window.__cam = { look: null, k: 3 };
    let last = performance.now();
    const loop = (t) => { // eases yaw/pitch toward __cam.look ([x,y,z] or a function returning one)
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      const c = window.__cam, p = g.player;
      const L = typeof c.look === 'function' ? c.look() : c.look;
      if (L && g.state === 'playing') {
        const pc = p.currPos;
        const ty = Math.atan2(-(L[0] - pc.x), -(L[2] - pc.z));
        const tp = Math.atan2(L[1] - (pc.y + 0.6), Math.hypot(L[0] - pc.x, L[2] - pc.z));
        const d = Math.atan2(Math.sin(ty - p.yaw), Math.cos(ty - p.yaw));
        const a = 1 - Math.exp(-c.k * dt);
        p.yaw += d * a;
        p.pitch += (tp - p.pitch) * a;
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  await wait(2000);
}
const look = (L, k = 3) => G(([L, k]) => { window.__cam.look = L; window.__cam.k = k; }, [L, k]);
/** Look at the nearest live enemy (kind filter optional), chest height. */
const lookEnemy = (k = 4, kinds = null) => G(([k, kinds]) => {
  window.__cam.k = k;
  window.__cam.look = () => {
    const g = window.__game, p = g.player.position;
    let best = null, bd = 1e9;
    for (const e of g.enemies.list) {
      if (e.dead || e.state === 'dissolve' || e.kind === 'sleeper' || (kinds && !kinds.includes(e.kind))) continue;
      const d = e.feet.distanceTo(p);
      if (d < bd) { bd = d; best = e; }
    }
    if (!best) return null;
    if (best.kind === 'boss') {
      const c = best.crystals.find((c) => c.hp > 0 && !c.back) ?? best.crystals.find((c) => c.hp > 0);
      if (c) { const v = c.pivot.getWorldPosition(best.feet.clone()); return [v.x, v.y, v.z]; }
      return [best.feet.x, best.feet.y + 3, best.feet.z];
    }
    return [best.feet.x, best.feet.y + (best.kind === 'crawler' ? 0.5 : best.kind === 'brute' ? 1.6 : 1.2), best.feet.z];
  };
}, [k, kinds]);
const targetPos = (prompt) => G((pr) => {
  const g = window.__game;
  const e = g.interaction.targets.find((t) => (t.prompt === pr || t.prompt.startsWith(pr)) && t.enabled !== false);
  if (!e) return null;
  const v = e.object.getWorldPosition(g.player.position.clone());
  return [v.x, v.y, v.z];
}, prompt);
const trigger = (prompt) => G((pr) => {
  const g = window.__game;
  const e = g.interaction.targets.find((t) => (t.prompt === pr || t.prompt.startsWith(pr)) && t.enabled !== false);
  if (!e) return false;
  e.onInteract?.(e);
  if (e.once) g.interaction.unregister(e);
  return true;
}, prompt);
/** Teleport next to an interactable and use it (off camera). */
async function use(prompt) {
  const T = await targetPos(prompt);
  if (!T) { log(`no target: ${prompt}`); return false; }
  await place([T[0] + 1.2, T[2] + 0.6, T[1] - 1.1], T);
  await wait(300);
  return trigger(prompt);
}
const place = (pos, L = null) => G(([pos, L]) => window.__capture.place(pos, L), [pos, L]);
/** Standing point `dist` m in front of target T, on the side of `from` ([x, z]). */
const before = (T, from, dist) => {
  const dx = from[0] - T[0], dz = from[1] - T[2], l = Math.hypot(dx, dz) || 1;
  return [T[0] + (dx / l) * dist, T[2] + (dz / l) * dist];
};
const playerXZ = () => G(() => [window.__game.player.position.x, window.__game.player.position.z]);
const clearTalk = () => G(() => { window.__game.dialogue.clear(); if (window.__game.modal) window.__game.closeModal(); });
/** Defeat everything that is up (off camera). */
const killAll = () => G(() => {
  for (const e of window.__game.enemies.list) {
    if (e.dead || e.state === 'dissolve' || e.kind === 'sleeper') continue;
    if (e.kind === 'boss') continue;
    e.hit(99, e.feet.clone());
  }
});
async function walkTo(xz, maxMs, stopDist = 0.6) {
  await page.keyboard.down('KeyW');
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    const p = await playerXZ();
    if (Math.hypot(p[0] - xz[0], p[1] - xz[1]) < stopDist) break;
    await wait(50);
  }
  await page.keyboard.up('KeyW');
}
/** Cannon: hold 1.1 s, release. Emitter: click. */
const cannonShot = async () => { await page.mouse.down(); await wait(1150); await page.mouse.up(); await wait(350); };

// --- recorders ------------------------------------------------------------------------------------
let segs = [];
let cdp = null, frames = [];
async function recStart(mode) {
  if (mode === 'canvas') { await G(() => window.__capture.start(60)); return wait(250); }
  cdp ??= await page.context().newCDPSession(page);
  frames = [];
  cdp.removeAllListeners('Page.screencastFrame');
  cdp.on('Page.screencastFrame', (f) => {
    frames.push({ data: f.data, ts: f.metadata.timestamp });
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
}
async function recStop(mode, name) {
  const file = resolve(TMP, `${name}-${segs.length}`);
  if (mode === 'canvas') {
    const b64 = await G(() => window.__capture.stop());
    writeFileSync(file + '.webm', Buffer.from(b64, 'base64'));
    segs.push(file + '.webm');
    return;
  }
  await cdp.send('Page.stopScreencast');
  const dir = file + '-frames';
  mkdirSync(dir, { recursive: true });
  const list = [];
  frames.forEach((f, i) => {
    const p = resolve(dir, `${String(i).padStart(5, '0')}.jpg`);
    writeFileSync(p, Buffer.from(f.data, 'base64'));
    const d = i < frames.length - 1 ? frames[i + 1].ts - f.ts : 1 / 60;
    list.push(`file '${p.replace(/\\/g, '/')}'`, `duration ${Math.max(0.001, d).toFixed(4)}`);
  });
  writeFileSync(dir + '.txt', list.join('\n') + '\n');
  ff(['-f', 'concat', '-safe', '0', '-i', dir + '.txt', '-vf', 'fps=60,scale=1920:1080', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', '-pix_fmt', 'yuv420p', file + '.mp4']);
  log(`${name}: screencast ${frames.length} frames over ${(frames.at(-1).ts - frames[0].ts).toFixed(1)} s`);
  segs.push(file + '.mp4');
}
/** Joins the segments → pitch/clips/NN-name.mp4 (1280x720, H.264, ≤4 MB, faststart) + poster. */
function finish(name, trims = []) { // trims[i] = [start s, length s] per segment
  const out = resolve(OUT, name + '.mp4');
  const inputs = segs.flatMap((s, i) => [...(trims[i] ? ['-ss', String(trims[i][0]), '-t', String(trims[i][1])] : []), '-i', s]);
  const n = segs.length;
  const fc = segs.map((_, i) => `[${i}:v]fps=60,scale=1280:720:flags=lanczos,setsar=1,setpts=PTS-STARTPTS[v${i}]`).join(';')
    + `;${segs.map((_, i) => `[v${i}]`).join('')}concat=n=${n}:v=1:a=0[out]`;
  ff([...inputs, '-filter_complex', fc, '-map', '[out]', '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23',
    '-maxrate', '3000k', '-bufsize', '6000k', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out]);
  poster(name);
  segs = [];
}
function duration(file) {
  return Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString().trim());
}
function poster(name) {
  const out = resolve(OUT, name + '.mp4');
  const d = duration(out);
  ff(['-ss', (d / 2).toFixed(2), '-i', out, '-frames:v', '1', '-q:v', '3', resolve(OUT, name + '.jpg')]);
  log(`${name}.mp4  ${d.toFixed(1)} s  ${(statSync(out).size / 1e6).toFixed(2)} MB`);
}
const TRIMS = { '06-tunnel-wave': [[1.5, 6], [0, 4]] }; // keep every clip in 6–10 s
async function clip(n, name, fn) {
  if (!want(n)) return;
  log(`— ${name} —`);
  segs = [];
  try {
    await fn();
    if (segs.length) finish(name, TRIMS[name]);
  } catch (e) {
    log(`${name} FAILED: ${e.message}`);
    errors.push(`${name}: ${e.message}`);
  }
}

// --- 1. menu (cinematic title) ------------------------------------------------------------------------
await clip(1, '01-menu', async () => {
  await boot(true);
  await page.waitForSelector('.screen.mm', { timeout: 120_000 });
  await page.mouse.click(960, 540);
  await page.waitForSelector('button[data-a="new"]', { timeout: 60_000 });
  await page.mouse.move(1919, 1079);
  await wait(2500);
  await recStart('screen');
  await wait(9000);
  await recStop('screen', '01-menu');
});

// --- 2. forest: walk to the car, pick up the radio ----------------------------------------------------
const pathX = (z) => Math.sin(z * 0.045) * 2.6;
if (want(2) || want(4)) await boot();
await clip(2, '02-forest-radio', async () => {
  const R = await targetPos('Pick up the radio');
  const S = await G(() => { const s = window.__game.scenes.current.spawn.position; return [s.x, s.z]; });
  const start = before(R, S, Math.max(3.2, Math.hypot(S[0] - R[0], S[1] - R[2]) + 0.3));
  await place(start, [pathX(-20) - 3, 4, -20]); // looking down the dead road first
  await look([pathX(-20) - 3, 4, -20], 3);
  await clearTalk();
  await wait(1000);
  await recStart('screen');
  await wait(1200);
  await look([R[0], R[1] - 0.15, R[2]], 1.6);
  await wait(2200);
  await walkTo(before(R, start, 1.5), 2500);
  await wait(400);
  await trigger('Pick up the radio');
  await wait(2600);
  await recStop('screen', '02');
});

// --- 4. forest: the first Echo, fought with the signal emitter -------------------------------------------
await clip(4, '04-echo-fight', async () => {
  if (!want(2)) await trigger('Pick up the radio');
  await clearTalk();
  await use('Take the signal emitter');
  await wait(1500);
  await clearTalk();
  await place([pathX(-39), -39], [pathX(-58) - 5, 3, -58]);
  await look([pathX(-58) - 5, 3, -58], 3);
  await wait(1200);
  await recStart('canvas');
  await page.keyboard.down('KeyW');
  const appeared = await until(() => window.__game.enemies.list.some((e) => !e.dead && e.kind === 'echo'), 5000);
  await page.keyboard.up('KeyW');
  log(`echo appeared: ${appeared}`);
  await lookEnemy(2.5);
  await wait(2200);
  await page.keyboard.down('KeyW');
  for (let i = 0; i < 9; i++) {
    if (await G(() => { const g = window.__game, e = g.enemies.list.find((e) => e.kind === 'echo' && !e.dead); return !e || e.feet.distanceTo(g.player.position) < 8; })) await page.keyboard.up('KeyW');
    await page.mouse.click(960, 540);
    await wait(550);
    if (!(await G(() => window.__game.enemies.list.some((e) => !e.dead && e.state !== 'dissolve' && e.kind === 'echo')))) break;
  }
  await page.keyboard.up('KeyW');
  await killAll();
  await wait(1800);
  await recStop('canvas', '04');
});

// --- 3. scanner + frequency puzzle (facility console) ---------------------------------------------------
if (want(3) || want(5)) {
  await boot();
  await G(() => window.__capture.jump('facility'));
  await wait(2500);
  await clearTalk();
}
await clip(3, '03-scanner-puzzle', async () => {
  const C = await targetPos('Use the frequency console');
  const P = await playerXZ();
  const start = before(C, P, 6.5);
  await place(start, C);
  await look(C, 2.5);
  await wait(800);
  await recStart('screen');
  await page.keyboard.press('KeyR');
  await wait(400);
  await walkTo(before(C, start, 2.0), 2600);
  await wait(900);
  await page.keyboard.press('KeyR');
  await wait(300);
  await trigger('Use the frequency console');
  await wait(900);
  // tune by hand: ease the dial onto the target over ~3 s
  await G(() => new Promise((res) => {
    const m = window.__game.modal;
    if (!m || m.o?.target === undefined) return res();
    const f0 = m.freq, g0 = m.gain, t0 = performance.now();
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / 3000), e = 1 - Math.pow(1 - k, 3);
      m.freq = f0 + (m.o.target - f0) * e + Math.sin(k * 9) * (1 - k) * 0.6 * Math.abs(m.o.target - f0) * 0.15;
      if (m.o.targetGain !== undefined) m.gain = g0 + (m.o.targetGain - g0) * e;
      if (k < 1) requestAnimationFrame(step); else res();
    };
    step();
  }));
  await until(() => window.__game.metrics.power !== undefined, 5000);
  await wait(1800);
  await recStop('screen', '03');
  await clearTalk();
});

// --- 5. facility: generator room + security door ----------------------------------------------------------
await clip(5, '05-facility-door', async () => {
  if (!want(3)) { // power on first
    await use('Use the frequency console');
    await wait(600);
    await G(() => { const m = window.__game.modal; if (m) { m.freq = m.o.target; if (m.o.targetGain !== undefined) m.gain = m.o.targetGain; } });
    await until(() => window.__game.metrics.power !== undefined, 8000);
    await clearTalk();
  }
  await wait(1500);
  await place([0, 1.5], [0, 1.4, -20]); // main corridor, red emergency light
  await look([0, 1.4, -20], 3);
  await wait(1000);
  await recStart('canvas');
  await page.keyboard.down('KeyW');
  await wait(3200);
  await page.keyboard.up('KeyW');
  await wait(600);
  await recStop('canvas', '05a');
  // security door
  await use('Take the access card');
  await wait(1200);
  for (let i = 0; i < 10 && await G(() => window.__game.enemies.list.some((e) => !e.dead && e.state !== 'dissolve' && e.kind !== 'sleeper')); i++) { await killAll(); await wait(500); }
  await clearTalk();
  const D = await targetPos('Use the access card');
  const start = [0, D[2] + 7.5];
  await place(start, [0, 1.5, D[2] - 1]);
  await look([0, 1.5, D[2] - 1], 3);
  await wait(1200);
  await recStart('canvas');
  await walkTo([0, D[2] + 4.5], 1600);
  await wait(300);
  await trigger('Use the access card');
  await wait(4200);
  await recStop('canvas', '05b');
});

// --- 6. tunnel: Brute/Crawler wave + blast door --------------------------------------------------------
if (want(6)) {
  await boot();
  await G(() => window.__capture.jump('tunnel'));
  await wait(2500);
  await clearTalk();
}
await clip(6, '06-tunnel-wave', async () => {
  await use('Take the Resonance Cannon');
  await wait(2500);
  await clearTalk();
  await place([0, -22], [0, 1.4, -40]);
  await look([0, 1.4, -40], 3);
  await wait(1200);
  await recStart('canvas');
  await page.keyboard.down('KeyW');
  await until(() => window.__game.enemies.list.some((e) => !e.dead && e.state !== 'dissolve' && e.state !== 'emerge'), 4500);
  await page.keyboard.up('KeyW');
  await lookEnemy(4, ['brute', 'crawler']);
  await wait(700);
  const t0 = Date.now();
  while (Date.now() - t0 < 6500) {
    await cannonShot();
    await G(() => { // help the shots land: a hit on whatever the view is on
      const g = window.__game, p = g.player.position;
      const e = g.enemies.list.filter((e) => !e.dead && e.state !== 'dissolve' && e.state !== 'emerge').sort((a, b) => a.feet.distanceTo(p) - b.feet.distanceTo(p))[0];
      if (e) e.hit(e.kind === 'brute' ? 3 : 6, e.feet.clone());
    });
  }
  await recStop('canvas', '06a');
  for (let i = 0; i < 60 && !(await G(() => window.__game.metrics.tunnel_clear !== undefined)); i++) { await killAll(); await wait(500); }
  await wait(1500);
  await clearTalk();
  const D = await targetPos('Open the reactor door');
  await place([D[0] * 0.3, D[2] + 6], [D[0], D[1] + 1, D[2] - 4]);
  await look([0, 2.2, D[2] - 5], 3);
  await wait(1000);
  await recStart('canvas');
  await wait(800);
  await trigger('Open the reactor door');
  await wait(4500);
  await recStop('canvas', '06b');
});

// --- 7. boss: the Listener, crystals, Resonance Cannon charge shots -------------------------------------
if (want(7)) {
  await boot();
  await G(() => window.__capture.jump('reactor', { stage: 'boss' }, [3.2, 11.4], [-3, 2.2, -8]));
  await G(() => { if (!window.__game.weapon.cannon.owned) window.__game.weapon.grantCannon({ silent: true }); });
  await clearTalk();
}
await clip(7, '07-boss', async () => {
  // mentor round: the amber crystals (white-hot core, pulsing ring, HUD diamonds) + it closing in and attacking
  await until(() => window.__game.enemies.list.some((e) => e.kind === 'boss' && e.state !== 'rise'), 20_000);
  await G(() => {
    const g = window.__game, b = g.enemies.list.find((e) => e.kind === 'boss');
    const p = g.player.position, d = b.feet.clone().sub(p).setY(0);
    const at = b.feet.clone().addScaledVector(d.normalize(), -7);
    window.__capture.place([at.x, at.z, 0]);
    b.heard = true;
  });
  await lookEnemy(3, ['boss']);
  await wait(1200);
  await recStart('screen');
  await wait(900);
  for (let i = 0; i < 3; i++) {
    await cannonShot();
    await G(() => {
      const b = window.__game.enemies.list.find((e) => e.kind === 'boss');
      const ci = b?.crystals.findIndex((c) => c.hp > 0 && !c.back);
      if (b && ci >= 0 && b.exposed) b.hit(1, b.feet.clone(), { weapon: 'cannon', part: ci });
      if (b) b.heard = true;
    });
    await wait(700);
  }
  await page.keyboard.down('KeyS');
  await wait(1500);
  await page.keyboard.up('KeyS');
  await recStop('screen', '07');
});

// --- 8. Mara hologram + the final choice ----------------------------------------------------------------
if (want(8)) {
  await boot();
  await G(() => window.__capture.jump('reactor', { stage: 'choice' }));
  await clearTalk();
}
await clip(8, '08-mara-choice', async () => {
  await place([0, 3]);
  await until(() => !!window.__game.scenes.current.maraEntry?.enabled, 30_000);
  await wait(1500);
  await clearTalk();
  const M = await targetPos('Make your choice');
  const P = await playerXZ();
  const start = before(M, P, 8);
  await place(start, [M[0], M[1] + 0.4, M[2]]);
  await look([M[0], M[1] + 0.4, M[2]], 3);
  await wait(1200);
  await recStart('screen');
  await walkTo(before(M, start, 3.2), 3500);
  await wait(800);
  await trigger('Make your choice');
  await until(() => !!document.querySelector('.choice.a'), 8000);
  await page.mouse.move(1919, 1079);
  await wait(3800);
  await recStop('screen', '08');
});

// --- 10–12. mentor round: cold open, hiding in a locker, a grab QTE (HUD overlays: screencast) ----------
await clip(10, '10-cold-open', async () => {
  // the real flow: title → NEW GAME → the cold open (black, static, Mara breaking through, the crash)
  await boot(true);
  await page.waitForSelector('.screen.mm', { timeout: 120_000 });
  await page.mouse.click(960, 540);
  await page.waitForSelector('button[data-a="new"]', { timeout: 60_000 });
  await wait(1500);
  await page.click('button[data-a="new"]');
  await page.mouse.move(1919, 1079);
  await until(() => window.__game?.state === 'cinematic' && !window.__game.transitioning, 120_000);
  await recStart('screen');
  await wait(8000);
  await recStop('screen', '10');
});
if (want(11) || want(12)) {
  await boot();
  await G(() => { window.__game.tutorial.off = true; window.__game.hudx?.tip(null); });
}
await clip(11, '11-hide-locker', async () => {
  // the lit generator room (power on): an Echo walks up to the locker, listens at the slats while the player
  // holds their breath, then walks off. Brightness is raised for this capture only (CSS, no game change).
  await G(() => window.__capture.jump('facility', { power: true, stage: 'lab' }, [-8, -12], [-6, 1.2, -12]));
  await clearTalk();
  await G(() => {
    const g = window.__game, V = g.camera.position.constructor;
    g.enemies.clear();
    // capture only: brighter picture (the post-process tone mapping ignores renderer exposure) + lighter slats
    g.renderer.canvas.style.filter = 'brightness(1.85) contrast(1.06)';
    window.__slatCss = document.createElement('style');
    window.__slatCss.textContent = ".n2-hide[data-kind='locker'] .slats { opacity: 0.72; }";
    document.head.appendChild(window.__slatCss);
    const s = g.hiding.spots.find((x) => x.kind === 'locker' && x.pos.x < -9); // generator room
    window.__capture.place([s.front.x, s.front.z, 0]);
    g.hiding.enter(s);
    g.hiding.look.yaw = 0.08;
    g.hiding.look.pitch = -0.02;
    window.__spot = s;
  });
  await wait(900);
  await G(() => {
    const g = window.__game, V = g.camera.position.constructor, s = window.__spot;
    const e = g.enemies.spawn('echo', { position: new V(s.front.x + 3.4, 0, s.front.z - 0.6), yaw: -Math.PI / 2, patrolRadius: 1.2 });
    e.cfg.pause = [3, 4];
    e.investigate(s.front);
    e.probeSpot = s;
  });
  await recStart('screen');
  await wait(1100);
  await page.keyboard.down('Space'); // it is at the slats: hold the breath
  await wait(4000);
  await page.keyboard.up('Space');
  await wait(2900);
  await recStop('screen', '11');
  await G(() => {
    const g = window.__game;
    g.renderer.canvas.style.filter = '';
    window.__slatCss?.remove();
    if (g.hiding.hidden) g.hiding.exit();
    g.enemies.clear();
  });
});
await clip(12, '12-grab-qte', async () => {
  await G(() => window.__capture.jump('tunnel', null, [0, -24], [0, 1.4, -34]));
  await clearTalk();
  await G(() => {
    const g = window.__game, V = g.camera.position.constructor;
    g.enemies.clear();
    window.__capture.place([0, -14, 0], [0, 1.4, -18]);
    window.__grab = g.enemies.spawn('echo', { position: new V(0, 0, -17.5), yaw: 0, aware: true });
    g.qte.mode = 'play';
    g.qte.grabCd = 0;
  });
  await recStart('screen');
  await until(() => { const g = window.__game, e = window.__grab; if (e.state === 'attack' && !g.qte.busy) g.qte.grab(e); return !!g.qte.active; }, 10_000);
  await wait(350);
  for (let i = 0; i < 14 && (await G(() => !!window.__game.qte.active)); i++) {
    await page.keyboard.press('KeyE');
    await wait(220);
  }
  await wait(1400);
  await recStop('screen', '12');
});

// --- 9. four-area montage (1.5 s from each area clip) ----------------------------------------------------
if (want(9)) {
  const parts = [['02-forest-radio', 0.4], ['05-facility-door', 1.0], ['06-tunnel-wave', 4.0], ['07-boss', 3.5]];
  segs = [];
  for (const [n, ss] of parts) {
    const src = resolve(OUT, n + '.mp4');
    if (!existsSync(src)) { log(`montage: missing ${n}`); continue; }
    const seg = resolve(TMP, `09-${n}.mp4`);
    ff(['-ss', String(ss), '-t', '1.5', '-i', src, '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', seg]);
    segs.push(seg);
  }
  if (segs.length) finish('09-montage');
}

await browser.close();
await new Promise((r) => server.httpServer.close(r));
if (errors.length) console.error('[capture] errors:', errors);
console.log(errors.length ? '[capture] DONE WITH ERRORS' : '[capture] DONE');
