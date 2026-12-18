// Showcase recorder helpers (scripts/showcase/record.mjs). Headed Chrome, page area exactly 1920x1080,
// Medium quality, the built game from vite preview, ?capture&cuts (debug-only checkpoint jumps; real
// cutscenes, not the instant test ones). Each take records the whole TAB (canvas + HTML UI + subtitles)
// with its audio: getDisplayMedia({preferCurrentTab}) auto-accepted by a Chrome flag, MediaRecorder →
// node. Markers (seconds since the recorder started) are saved next to the clip for the edit.
// The camera is a critically damped spring on yaw/pitch with a faint handheld sway: no snapping.
import { preview } from 'vite';
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

export const root = resolve(import.meta.dirname, '../..');
export const OUT = resolve(root, 'builds/showcase');
export const RAW = resolve(OUT, 'raw');
mkdirSync(RAW, { recursive: true });
export const pathX = (z) => Math.sin(z * 0.045) * 2.6;

export async function launch() {
  const server = await preview({ root, preview: { port: 4210, strictPort: false, open: false }, logLevel: 'warn' });
  const browser = await chromium.launch({
    channel: 'chrome', headless: false,
    args: ['--force-device-scale-factor=1', '--window-position=-8,-38', '--window-size=1936,1175',
      '--auto-accept-this-tab-capture', '--autoplay-policy=no-user-gesture-required',
      '--disable-features=CalculateNativeWinOcclusion', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows'],
  });
  const page = await browser.newPage({ viewport: null });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const chunks = [];
  await page.exposeFunction('__recChunk', (b64) => { chunks.push(Buffer.from(b64, 'base64')); });
  await page.addInitScript(() => {
    localStorage.setItem('tlf.quality', 'medium');
    addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = '*{cursor:none!important}'; document.head.appendChild(st); });
  });
  return { server, browser, page, errors, chunks, url: server.resolvedUrls.local[0] };
}

/** Everything a take needs, bound to one page. */
export function kit(ctx, name) {
  const { page } = ctx;
  const G = (fn, arg) => page.evaluate(fn, arg);
  const wait = (ms) => page.waitForTimeout(ms);
  const until = (fn, timeout = 30_000, arg) => page.waitForFunction(fn, arg, { timeout, polling: 50 }).then(() => true, () => false);
  const marks = {};
  let t0 = 0;
  const now = () => (t0 ? (Date.now() - t0) / 1000 : 0);
  const log = (s) => console.log(`[${name}] ${now().toFixed(1).padStart(5)}  ${s}`);
  const mark = (k) => { marks[k] = +now().toFixed(2); log(`mark ${k}`); };

  /** Load the game with ?capture&cuts&qte=manual (+ extra), wait until playing, install the camera rig. */
  async function boot(extra = '') {
    await page.goto(`${ctx.url}?capture&cuts&qte=manual${extra}`);
    await until(() => window.__game?.state === 'playing' && window.__capture && !window.__game.transitioning, 120_000);
    await page.mouse.move(1919, 1079);
    await installRig();
  }

  async function installRig() {
    await G(() => {
      const g = window.__game, p = g.player;
      if (window.__rig) { window.__rig.on = false; return; }
      const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
      // player-like aim: a stiff, slightly underdamped spring (fast flick, small overshoot, settle);
      // look(k) values are scaled up (kMul) with a floor so even slow looks feel like a hand on a mouse
      const R = window.__rig = { on: false, ty: 0, tp: 0, vy: 0, vp: 0, k: 4, kMul: 2.2, kMin: 4.5, zeta: 0.72, max: 6.5, track: null, sway: 1, t: 0, sy: 0, sp: 0 };
      R.lookAt = (x, y, z) => {
        const c = p.currPos ?? p.position;
        const ex = p.position.x, ez = p.position.z, ey = p.position.y + 1.6;
        R.ty = Math.atan2(-(x - ex), -(z - ez));
        R.tp = Math.atan2(y - ey, Math.hypot(x - ex, z - ez));
        void c;
      };
      R.hold = () => { R.ty = p.yaw; R.tp = p.pitch; R.vy = 0; R.vp = 0; };
      let last = performance.now();
      const frame = (now) => {
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        if (R.on && g.state === 'playing' && !g.modal && !g.hiding?.hidden) {
          const t = R.track?.();
          if (t) R.lookAt(t[0], t[1], t[2]);
          R.t += dt;
          // faint handheld sway (two slow sines per axis), removed before the spring sees the error
          const sy = (Math.sin(R.t * 0.71) * 0.6 + Math.sin(R.t * 1.37 + 1.3) * 0.4) * 0.006 * R.sway;
          const sp = (Math.sin(R.t * 0.53 + 0.4) * 0.6 + Math.sin(R.t * 1.11 + 2.1) * 0.4) * 0.004 * R.sway;
          const dy = wrap(R.ty + sy - p.yaw), dp = Math.max(-1.3, Math.min(1.3, R.tp + sp)) - p.pitch;
          const k = Math.max(R.k * R.kMul, R.kMin), z = R.zeta;
          R.vy += (k * k * dy - 2 * z * k * R.vy) * dt;
          R.vp += (k * k * dp - 2 * z * k * R.vp) * dt;
          R.vy = Math.max(-R.max, Math.min(R.max, R.vy));
          R.vp = Math.max(-R.max, Math.min(R.max, R.vp));
          p.yaw += R.vy * dt;
          p.pitch += R.vp * dt;
        }
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
  }
  const rigOn = () => G(() => { window.__rig.hold(); window.__rig.on = true; });
  const rigOff = () => G(() => { window.__rig.on = false; window.__rig.track = null; });
  /** Ease the view onto a point (k: stiffness; 2 = slow pan, 4 = normal, 7 = snappy combat). */
  const look = (P, k = 3.5) => G(([P, k]) => { const r = window.__rig; r.track = null; r.k = k; r.lookAt(P[0], P[1], P[2]); }, [P, k]);
  /** Track a moving point: fn source evaluated in the page each frame. */
  const track = (src, k = 4) => G(([src, k]) => { const r = window.__rig; r.k = k; r.track = new Function('g', `return (${src})`).bind(null, window.__game); }, [src, k]);
  const pos = () => G(() => { const p = window.__game.player.position; return [p.x, p.y, p.z]; });

  /** Walk through [x, z] waypoints with real W (+Shift/Ctrl), the view leading along the path. */
  async function walk(points, { sprint, crouch = false, eye = 1.35, lead = 3, k = 5, stop = 0.6, maxMs = 30_000 } = {}) {
    await G(([pts, eye, lead, k]) => {
      const r = window.__rig, g = window.__game;
      r.k = k;
      r.path = pts; r.pi = 0;
      r.track = () => {
        const p = g.player.position;
        let i = r.pi;
        const [x, z] = r.path[Math.min(i, r.path.length - 1)];
        const d = Math.hypot(x - p.x, z - p.z);
        // aim a little past the current waypoint towards the next for smooth curves
        if (d < lead && i + 1 < r.path.length) {
          const [x2, z2] = r.path[i + 1], f = 1 - d / lead;
          return [x + (x2 - x) * f * 0.6, eye, z + (z2 - z) * f * 0.6];
        }
        return [x, eye, z];
      };
    }, [points, eye, lead, k]);
    if (sprint === undefined) sprint = !crouch;
    // face the first waypoint before stepping off (sprinting while still turning drifts wide)
    for (let i = 0; i < 40; i++) {
      const err = await G(() => { const r = window.__rig, p = window.__game.player; return Math.abs(Math.atan2(Math.sin(r.ty - p.yaw), Math.cos(r.ty - p.yaw))); });
      if (err < 0.7) break;
      await wait(50);
    }
    if (crouch) await page.keyboard.down('ControlLeft');
    await page.keyboard.down('KeyW');
    if (sprint) await page.keyboard.down('ShiftLeft');
    const t = Date.now();
    let best = 1e9, bestT = Date.now(), stuck = false;
    for (let i = 0; i < points.length; i++) {
      await G((i) => { window.__rig.pi = i; }, i);
      const last = i === points.length - 1;
      for (;;) {
        const p = await pos();
        const d = Math.hypot(points[i][0] - p[0], points[i][1] - p[2]);
        if (d < (last ? stop : 1.5)) break;
        if (!last) { // passed it: beyond the line through the waypoint, square to the next leg
          const [nx, nz] = points[i + 1], dx = nx - points[i][0], dz = nz - points[i][1];
          if ((p[0] - points[i][0]) * dx + (p[2] - points[i][1]) * dz > 0) break;
        }
        if (d < best - 0.05) { best = d; bestT = Date.now(); }
        if (Date.now() - bestT > 1800 || Date.now() - t > maxMs) { stuck = true; break; }
        if (process.env.WALKLOG && Math.random() < 0.08) log(`walk wp${i} p ${p[0].toFixed(1)},${p[2].toFixed(1)} d ${d.toFixed(1)}`);
        await wait(40);
      }
      if (stuck) break;
      best = 1e9; bestT = Date.now();
    }
    if (sprint) await page.keyboard.up('ShiftLeft');
    await page.keyboard.up('KeyW');
    if (crouch) await page.keyboard.up('ControlLeft');
    await G(() => { const r = window.__rig; r.track = null; r.hold(); });
    if (stuck) log(`WALK STUCK near ${(await pos()).map((v) => v.toFixed(1))}`);
    return !stuck;
  }

  const targetPos = (prompt) => G((pr) => {
    const g = window.__game;
    const e = g.interaction.targets.find((t) => (t.prompt === pr || t.prompt.startsWith(pr)) && t.enabled !== false);
    if (!e) return null;
    const v = e.object.getWorldPosition(g.player.position.clone());
    return [v.x, v.y, v.z];
  }, prompt);
  const focused = () => G(() => window.__game.interaction.focused?.prompt ?? null);
  /** Press E for real once the prompt is in focus (nudges forward a little if needed). */
  async function interact(prompt, P) {
    for (let i = 0; i < 25; i++) {
      const f = await focused();
      if (f && (f === prompt || f.startsWith(prompt))) { await wait(250); await page.keyboard.press('KeyE'); return true; }
      if (P) await look(P, 5);
      if (i > 6) { await page.keyboard.down('KeyW'); await wait(90); await page.keyboard.up('KeyW'); }
      await wait(120);
    }
    log(`NO FOCUS: ${prompt}`);
    return false;
  }
  const place = (xz, L = null) => G(([xz, L]) => { window.__capture.place(xz, L); window.__rig?.hold(); }, [xz, L]);
  const clearTalk = () => G(() => { window.__game.dialogue.clear(); if (window.__game.modal) window.__game.closeModal(); });
  const noTips = () => G(() => { const g = window.__game; if (g.tutorial) g.tutorial.off = true; g.hudx?.tip?.(null); });
  /** Player can't die (but still flinches): hp never drops under 40. */
  const safe = () => G(() => {
    const h = window.__game.health;
    if (h.__safe) return;
    const d0 = h.damage.bind(h);
    h.damage = (n, src) => d0(Math.max(0, Math.min(n, h.hp - 40)), src);
    h.__safe = true;
  });
  /** Tune the open FrequencyPuzzle like a player: D/A taps with a human rhythm (one overshoot), gain with W/S. */
  async function tune({ overshoot = true } = {}) {
    const st = () => G(() => { const m = window.__game.modal; return m && m.o && m.freq !== undefined ? { f: m.freq, t: m.o.target, g: m.gain, tg: m.o.targetGain, ig: !!m.o.ignoreGain, solved: m.solved } : null; });
    await wait(700);
    let s = await st();
    log(`tune start ${JSON.stringify(s)}`);
    if (!s) return false;
    let over = overshoot;
    if (Math.abs(s.t - s.f) > 7) { // far off: hold the key to sweep, let go a few MHz short
      const kk = s.t > s.f ? 'KeyD' : 'KeyA';
      await page.keyboard.down(kk);
      for (let i = 0; i < 80; i++) { await wait(40); s = await st(); if (!s || Math.abs(s.t - s.f) < 4) break; }
      await page.keyboard.up(kk);
      await wait(350);
      s = await st();
    }
    for (let i = 0; i < 40 && s && !s.solved; i++) {
      const off = s.t - s.f;
      if (Math.abs(off) < 0.9 && !over) break;
      if (Math.abs(off) < 0.9 && over) { over = false; await key(off > 0 ? 'KeyD' : 'KeyA', 50); await wait(520); s = await st(); continue; }
      await key(off > 0 ? 'KeyD' : 'KeyA', 50);
      await wait(Math.abs(off) > 3 ? 170 + Math.random() * 60 : 300 + Math.random() * 120);
      s = await st();
    }
    if (s && !s.ig && !s.solved) {
      const dg = s.tg - s.g;
      if (Math.abs(dg) > 0.04) await key(dg > 0 ? 'KeyW' : 'KeyS', Math.abs(dg) / 0.5 * 1000);
    }
    const ok = await until(() => !window.__game.modal, 9000);
    if (!ok) log('TUNE: modal still open');
    return ok;
  }
  /** No random Echo grabs (their QTE slows time to 0.3x): the one scripted grab is shown once. */
  const noGrabs = () => G(() => { window.__game.qte.tryGrab = () => false; });
  /** Emitter + scanner in hand (what the presenter chapters do for scenes after the forest). */
  const arm = () => G(() => { const g = window.__game; g.weapon.unlocked = true; g.scanner.unlocked = true; g.viewModel.equip('emitter', true); });
  /** Press E on a timed QTE (rockfall, slam) once the closing ring is on the mark, like a player. */
  const dodgeWatch = () => G(() => {
    if (window.__dodge) return;
    window.__dodge = true;
    const g = window.__game;
    const tick = () => {
      const q = g.qte.timedQ;
      if (q && !q.__pressed && q.left / q.window < 0.5) {
        q.__pressed = true;
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', key: 'e', bubbles: true }));
        setTimeout(() => window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyE', key: 'e', bubbles: true })), 60);
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  /** Mash E while a mash QTE is up (~6 presses/s, slightly irregular). */
  async function mash(maxMs = 6000) {
    await until(() => !!window.__game.qte.active, 6000);
    await wait(250);
    const t = Date.now();
    while (Date.now() - t < maxMs && (await G(() => !!window.__game.qte.active))) {
      await key('KeyE', 45);
      await wait(110 + Math.random() * 60);
    }
  }
  /** Combat footwork like a player: strafe A/D in bursts, backpedal, the odd jump. Runs until stop(). */
  const strafe = (() => {
    let on = false, done = null;
    const keys = new Set();
    const hold = async (ks, ms) => { for (const k of ks) { keys.add(k); await page.keyboard.down(k); } await wait(ms); for (const k of ks) { keys.delete(k); await page.keyboard.up(k); } };
    return {
      start({ jump = 0.12, back = 0.25, circle = 0, long = false } = {}) {
        if (on) return;
        on = true;
        let side = Math.random() < 0.5 ? 'KeyA' : 'KeyD';
        done = (async () => {
          while (on) {
            const r = Math.random();
            if (r < circle) await hold([side], 900 + Math.random() * 1400);
            else if (r < circle + back) await hold(['KeyS', side], 350 + Math.random() * 450);
            else { side = side === 'KeyA' ? 'KeyD' : 'KeyA'; await hold([side], (long ? 700 : 300) + Math.random() * 500); }
            if (on && Math.random() < jump) await page.keyboard.press('Space');
            if (on) await wait(40 + Math.random() * 120);
          }
        })();
      },
      async stop() { on = false; await done; for (const k of keys) await page.keyboard.up(k); keys.clear(); },
    };
  })();
  const click = async (ms = 40) => { await page.mouse.down(); await wait(ms); await page.mouse.up(); };
  const key = async (k, ms = 60) => { await page.keyboard.down(k); await wait(ms); await page.keyboard.up(k); };

  // --- recorder ------------------------------------------------------------------------------------
  async function recStart() {
    ctx.chunks.length = 0;
    await G(() => {
      window.__rec = null; window.__recErr = null; window.__recDone = false;
      const b = document.createElement('button');
      b.id = '__recbtn';
      Object.assign(b.style, { position: 'fixed', left: '0', top: '0', width: '6px', height: '6px', opacity: '0.01', zIndex: 2147483647, border: '0', padding: '0' });
      b.onclick = async () => {
        try {
          const stream = await navigator.mediaDevices.getDisplayMedia({
            preferCurrentTab: true, selfBrowserSurface: 'include', surfaceSwitching: 'exclude',
            video: { frameRate: 60, width: 1920, height: 1080 },
            audio: { suppressLocalAudioPlayback: false, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
          });
          const types = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/webm;codecs=h264,opus', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus'];
          const mimeType = types.find((t) => MediaRecorder.isTypeSupported(t));
          const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 18_000_000, audioBitsPerSecond: 192_000 });
          rec.ondataavailable = async (e) => {
            if (!e.data.size) return;
            const buf = new Uint8Array(await e.data.arrayBuffer());
            let s = '';
            for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
            await window.__recChunk(btoa(s));
          };
          rec.onstop = () => { stream.getTracks().forEach((t) => t.stop()); setTimeout(() => (window.__recDone = true), 600); };
          window.__recInfo = { mimeType, audio: stream.getAudioTracks().length };
          window.__rec = rec;
          rec.start(1000);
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
    if (typeof info === 'string') throw new Error(`getDisplayMedia failed: ${info}`);
    t0 = Date.now();
    await page.mouse.move(1919, 1079);
    log(`recording ${JSON.stringify(info)}`);
  }
  async function recStop() {
    await G(() => window.__rec.stop());
    await until(() => window.__recDone, 20_000);
    await wait(800);
    const raw = resolve(RAW, `${name}.rec`);
    writeFileSync(raw, Buffer.concat(ctx.chunks));
    marks.end = +now().toFixed(2);
    writeFileSync(resolve(RAW, `${name}.json`), JSON.stringify(marks, null, 1));
    // constant 60 fps intermediate (MediaRecorder output is variable rate)
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', raw, '-vf', 'scale=1920:1080:flags=lanczos,fps=60',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000',
      resolve(RAW, `${name}.mp4`)], { stdio: 'inherit' });
    log(`saved raw/${name}.mp4  marks ${JSON.stringify(marks)}`);
    t0 = 0;
  }

  return { page, G, wait, until, log, mark, marks, boot, rigOn, rigOff, look, track, walk, pos, targetPos, focused, interact, place,
    clearTalk, noTips, safe, click, key, tune, arm, noGrabs, strafe, dodgeWatch, mash, recStart, recStop };
}
