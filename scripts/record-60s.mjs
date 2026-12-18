// npm run record  (builds first) — the submission video: ONE uncut ~60 s take of real gameplay with
// game audio, starting on the main menu. Headed Chrome (real GPU), 1920x1080, Medium, vite preview.
// The tab (canvas + all HTML UI) and its audio are captured with getDisplayMedia({preferCurrentTab})
// + MediaRecorder, streamed to node, then converted with ffmpeg to builds/the-last-frequency-60s.mp4.
// No teleports or skips: the player walks, turns (eased, critically damped camera spring), presses E/R,
// and shoots with real input. ?smoke only exposes window.__game so the driver can read positions;
// the main menu is reached the way a player can (SIGNAL LOST → MAIN MENU) before recording starts.
// PROBE=1 records 4 s of the menu only (checks capture + audio).
import { preview } from 'vite';
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const OUT_DIR = resolve(root, 'builds');
mkdirSync(OUT_DIR, { recursive: true });
const RAW = resolve(OUT_DIR, 'the-last-frequency-60s.raw');
const MP4 = resolve(OUT_DIR, 'the-last-frequency-60s.mp4');
const TARGET = 62; // seconds of footage
const PROBE = !!process.env.PROBE;

const server = await preview({ root, preview: { port: 4200, strictPort: false, open: false }, logLevel: 'warn' });
const browser = await chromium.launch({
  channel: 'chrome', headless: false,
  args: ['--force-device-scale-factor=1', '--window-position=-8,-38', '--window-size=1936,1175', // page area exactly 1920x1080 (no viewport emulation: tab capture needs the real size)
    '--auto-accept-this-tab-capture', '--autoplay-policy=no-user-gesture-required',
    '--disable-features=CalculateNativeWinOcclusion', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
});
const page = await browser.newPage({ viewport: null });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const chunks = [];
await page.exposeFunction('__recChunk', (b64) => { chunks.push(Buffer.from(b64, 'base64')); });
await page.addInitScript(() => localStorage.setItem('tlf.quality', 'medium'));

const G = (fn, arg) => page.evaluate(fn, arg);
const wait = (ms) => page.waitForTimeout(ms);
const until = (fn, timeout = 30_000, arg) => page.waitForFunction(fn, arg, { timeout, polling: 50 });
const pathX = (z) => Math.sin(z * 0.045) * 2.6;

// --- boot, then to the main menu like a player (SIGNAL LOST → MAIN MENU) ---------------------------
await page.goto(server.resolvedUrls.local[0] + '?smoke');
await until(() => window.__game?.state === 'playing', 120_000);
await wait(1500);
console.log('[record] page', JSON.stringify(await G(() => ({ w: innerWidth, h: innerHeight }))));
await G(() => window.__game.health.damage(999, 'record'));
await until(() => !!document.querySelector('.screen button[data-a="menu"]'), 20_000);
await wait(800);
await page.click('.screen button[data-a="menu"]');
await until(() => window.__game.state === 'title' && !window.__game.transitioning && !!document.querySelector('button[data-a="new"]'), 30_000);
await page.mouse.move(1500, 980); // park the cursor away from the menu
await wait(2500);

// --- camera rig: eased yaw/pitch (critically damped spring), optional target tracking --------------
await G(() => {
  const g = window.__game, p = g.player;
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const R = window.__rig = { on: false, ty: 0, tp: 0, vy: 0, vp: 0, k: 5, max: 2.4, track: null, aimY: 1.6 };
  R.lookAt = (x, y, z) => {
    const ex = p.position.x, ez = p.position.z, ey = p.position.y + 1.6;
    R.ty = Math.atan2(-(x - ex), -(z - ez));
    R.tp = Math.atan2(y - ey, Math.hypot(x - ex, z - ez));
  };
  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (R.on && g.state === 'playing' && !g.modal) {
      const t = R.track?.();
      if (t) R.lookAt(t[0], t[1], t[2]);
      const dy = wrap(R.ty - p.yaw), dp = R.tp - p.pitch, k = R.k;
      R.vy += (k * k * dy - 2 * k * R.vy) * dt;
      R.vp += (k * k * dp - 2 * k * R.vp) * dt;
      R.vy = Math.max(-R.max, Math.min(R.max, R.vy));
      R.vp = Math.max(-R.max, Math.min(R.max, R.vp));
      p.yaw += R.vy * dt;
      p.pitch += R.vp * dt;
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
});

// --- recorder: tab video + tab audio, started by a real click (getDisplayMedia needs a gesture) ---
await G(() => {
  const b = document.createElement('button');
  b.id = '__recbtn';
  Object.assign(b.style, { position: 'fixed', left: '0', top: '0', width: '6px', height: '6px', opacity: '0.01', zIndex: 2147483647, border: '0', padding: '0' });
  b.onclick = async () => {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        preferCurrentTab: true, selfBrowserSurface: 'include', surfaceSwitching: 'exclude',
        video: { frameRate: 60, width: 1920, height: 1080 }, audio: { suppressLocalAudioPlayback: false, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      const types = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/webm;codecs=h264,opus', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus'];
      const mimeType = types.find((t) => MediaRecorder.isTypeSupported(t));
      const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 16_000_000, audioBitsPerSecond: 192_000 });
      rec.ondataavailable = async (e) => {
        if (!e.data.size) return;
        const buf = new Uint8Array(await e.data.arrayBuffer());
        let s = '';
        for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
        await window.__recChunk(btoa(s));
      };
      rec.onstop = () => { stream.getTracks().forEach((t) => t.stop()); window.__recDone = true; };
      window.__recInfo = { mimeType, audio: stream.getAudioTracks().length, video: stream.getVideoTracks()[0]?.getSettings() };
      window.__rec = rec;
      rec.start(1000);
      window.__recT0 = performance.now();
    } catch (err) {
      window.__recErr = String(err);
    }
    b.remove();
  };
  document.body.appendChild(b);
});
await page.click('#__recbtn', { force: true });
await until(() => window.__rec || window.__recErr, 15_000);
const info = await G(() => window.__recErr ?? window.__recInfo);
console.log('[record] capture:', JSON.stringify(info));
if (typeof info === 'string') throw new Error(`getDisplayMedia failed: ${info}`);
const t0 = Date.now();
const el = () => (Date.now() - t0) / 1000;
const log = (s) => console.log(`[record] ${el().toFixed(1).padStart(5)} s  ${s}`);

async function stopRecording() {
  await G(() => window.__rec.stop());
  await until(() => window.__recDone, 20_000);
  await wait(1500); // last chunk
}

if (PROBE) {
  await wait(4000);
  await stopRecording();
} else {
  // ---- 0-6 s: main menu: cinematic + title glitch, hover down the menu, NEW GAME --------------------
  log('menu');
  await wait(2400);
  const items = await page.$$eval('.screen.mm button[data-a]', (bs) => bs.map((b) => { const r = b.getBoundingClientRect(); return { a: b.dataset.a, x: r.x + r.width * 0.35, y: r.y + r.height / 2 }; }));
  for (const it of [...items].reverse()) { // up from the bottom, then NEW GAME
    await page.mouse.move(it.x, it.y, { steps: 14 });
    await wait(330);
  }
  const ng = items.find((i) => i.a === 'new');
  await page.mouse.move(ng.x, ng.y, { steps: 10 });
  await wait(500);
  log('NEW GAME');
  await page.mouse.click(ng.x, ng.y);
  await until(() => window.__game.state === 'playing' && window.__game.scenes.currentKey === 'forest' && !window.__game.transitioning, 60_000);
  log('in the forest');
  await G(() => { const r = window.__rig, p = window.__game.player; r.ty = p.yaw; r.tp = p.pitch; r.on = true; });

  // ---- forest: look down the road at the tower lights in the fog, then the radio on the hood ---------
  await wait(900);
  await G(([x, z]) => { window.__rig.k = 2.6; window.__rig.lookAt(x, 7, z); }, [pathX(-58) - 6, -58]); // slow pan to the tower
  await wait(2600);
  const radio = await G(() => { const sc = window.__game.scenes.current; const v = sc.radioProp.getWorldPosition(sc.spawn.position.clone()); return [v.x, v.y, v.z]; });
  await G(([x, y, z]) => { window.__rig.k = 3.2; window.__rig.lookAt(x, y, z); }, radio);
  await wait(1300);
  // a step or two towards the hood until the prompt shows
  for (let i = 0; i < 30; i++) {
    if (await G(() => window.__game.interaction.focused?.prompt === 'Pick up the radio')) break;
    await page.keyboard.down('KeyW'); await wait(120); await page.keyboard.up('KeyW');
    await G(([x, y, z]) => window.__rig.lookAt(x, y, z), radio);
  }
  await wait(350);
  log('pick up the radio');
  await page.keyboard.press('KeyE');
  await until(() => window.__game.metrics.scanner_unlocked !== undefined, 10_000).catch(() => {});
  await wait(1800); // Mara on the radio

  // ---- scanner: R, sweep until the signal locks (SIG rising), follow it down the road ---------------
  const caseAt = await G(() => { const g = window.__game; const t = g.interaction.targets.find((e) => e.prompt === 'Take the signal emitter'); const v = t.object.getWorldPosition(g.player.position.clone()); return [v.x, v.y, v.z]; });
  await G(([x, z]) => { window.__rig.k = 3; window.__rig.lookAt(x + 9, 1.2, z + 6); }, [pathX(-8), -8]); // off to the side first
  await wait(900);
  log('scanner');
  await page.keyboard.press('KeyR');
  await wait(1000);
  await G(() => { window.__rig.k = 2.2; window.__rig.track = () => { const v = window.__game.scenes.current.objectiveTarget?.('dead-air'); return v ? [v.x, 1.3, v.z] : null; }; }); // slow sweep onto the signal
  await wait(2000);
  // walk the trail with the scanner beeping (steering eased towards a point ahead on the road)
  await G(() => { const g = window.__game; window.__rig.k = 4; window.__rig.track = () => { const z = g.player.position.z - 7; return [Math.sin(z * 0.045) * 2.6, 1.25, z]; }; });
  await page.keyboard.down('KeyW');
  await page.keyboard.down('ShiftLeft');
  await until(([cz]) => window.__game.player.position.z < cz + 7, 25_000, [caseAt[2]]).catch(() => {});
  await page.keyboard.up('ShiftLeft');
  await page.keyboard.press('KeyR'); // scanner off, radio back on the belt
  log('the crate');
  // steer to a spot beside the case (as test:opening does), then look down at it
  const stand = [caseAt[0] + 1.1, caseAt[2] + 0.5];
  await G(([x, z]) => { const r = window.__rig; r.k = 4.5; r.track = () => [x, 1.1, z]; }, stand);
  await until(([x, z]) => Math.hypot(window.__game.player.position.x - x, window.__game.player.position.z - z) < 0.45, 8000, stand).catch(() => {});
  await page.keyboard.up('KeyW');
  await G(([x, z]) => { const r = window.__rig; r.track = null; r.k = 4.5; r.lookAt(x, 0.3, z); }, [caseAt[0], caseAt[2]]);
  const got = await until(() => window.__game.interaction.focused?.prompt === 'Take the signal emitter', 4000).then(() => true, () => false);
  if (!got) { // nudge forward a little until the prompt shows
    for (let i = 0; i < 20 && !(await G(() => window.__game.interaction.focused?.prompt === 'Take the signal emitter')); i++) {
      await page.keyboard.down('KeyW'); await wait(90); await page.keyboard.up('KeyW');
      await G(([x, z]) => window.__rig.lookAt(x, 0.3, z), [caseAt[0], caseAt[2]]);
    }
  }
  await wait(250);
  await page.keyboard.press('KeyE');
  log('emitter');
  await until(() => window.__game.weapon.unlocked && window.__game.viewModel.current === 'emitter', 8000).catch(() => log('EMITTER NOT TAKEN'));
  await wait(500);

  // ---- to the tower until the first Echo comes; fight it ------------------------------------------
  await G(() => { const g = window.__game; window.__rig.k = 4; window.__rig.track = () => { const z = g.player.position.z - 8; return [Math.sin(z * 0.045) * 2.6, 1.4, z]; }; });
  await page.keyboard.down('KeyW');
  await page.keyboard.down('ShiftLeft');
  await until(() => window.__game.enemies.list.some((e) => !e.dead), 25_000).catch(() => {});
  await page.keyboard.up('ShiftLeft');
  await wait(250);
  await page.keyboard.up('KeyW');
  log('Echo');
  await G(() => {
    const g = window.__game, r = window.__rig;
    r.k = 7; r.max = 3.2;
    r.track = () => { const e = g.enemies.list.find((x) => !x.dead && x.state !== 'dissolve'); return e ? [e.feet.x, e.feet.y + 1.2, e.feet.z] : null; };
  });
  let shots = 0;
  while (el() < TARGET + 1.5) {
    const s = await G(() => {
      const g = window.__game, p = g.player.position, e = g.enemies.list.find((x) => !x.dead && x.state !== 'dissolve');
      if (!e) return { none: true, dead: g.metrics.echo_defeated !== undefined };
      const ey = p.y + 1.6, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
      const dy = wrap(Math.atan2(-(e.feet.x - p.x), -(e.feet.z - p.z)) - g.player.yaw);
      const dp = Math.atan2(e.feet.y + 1.2 - ey, Math.hypot(e.feet.x - p.x, e.feet.z - p.z)) - g.player.pitch;
      return { d: Math.hypot(e.feet.x - p.x, e.feet.z - p.z), dy, dp, st: e.state, ch: g.weapon.charges, cd: g.weapon.cooldown, hp: g.health.hp };
    });
    if (s.none) { if (s.dead) break; await wait(120); continue; }
    const aligned = Math.abs(s.dy) < Math.max(0.03, 0.32 / s.d) && Math.abs(s.dp) < 0.09;
    if (aligned && s.d < 11 && s.st !== 'stunned' && s.ch >= 1 && s.cd <= 0) {
      await page.mouse.down(); await wait(40); await page.mouse.up();
      shots++;
      await wait(430);
    } else await wait(60);
  }
  log(`fight over (${shots} shots)`);
  // the objective update + a slow look round in the fog until ~TARGET s
  await G(() => { const r = window.__rig; r.track = null; r.k = 2; const p = window.__game.player; r.ty = p.yaw + 0.5; r.tp = 0.05; });
  while (el() < TARGET) await wait(100);
  await stopRecording();
}
const m = await G(() => window.__game.metrics);
await browser.close();
await new Promise((r) => server.httpServer.close(r));
writeFileSync(RAW, Buffer.concat(chunks));
console.log(`[record] raw ${(Buffer.concat(chunks).length / 1e6).toFixed(1)} MB · milestones ${JSON.stringify(m)} · page errors ${errors.length}`);

// --- MP4: H.264 + AAC, 1920x1080, 60 fps, faststart -----------------------------------------------
execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', RAW, '-vf', 'scale=1920:1080:flags=lanczos,fps=60',
  '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000',
  '-movflags', '+faststart', PROBE ? MP4.replace('.mp4', '-probe.mp4') : MP4], { stdio: 'inherit' });
console.log(`[record] wrote ${PROBE ? MP4.replace('.mp4', '-probe.mp4') : MP4}`);
