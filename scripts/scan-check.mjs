// node scripts/scan-check.mjs [prefix]  (after npm run build) — repro for "black rectangle while scanning".
// Headed Chromium, 1920x1080, Medium. In forest, facility, tunnel and reactor: toggles the scanner (R)
// 16 times at varied intervals while turning. Every rendered frame is read back (WebGL readPixels,
// 8 px grid) and searched for a solid black rectangle (connected near-zero cells, bbox ≥ 6x6 cells,
// ≥ 85 % filled); hits are saved as reports/<prefix>-scan-<scene>-<n>.png. A page screenshot after
// each toggle catches DOM overlays (the scanner panel is DOM). HEADLESS=1 runs headless instead.
import { preview } from 'vite';
import { chromium } from 'playwright';
import { resolve } from 'node:path';
import { writeFileSync } from 'node:fs';

const root = resolve(import.meta.dirname, '..');
const prefix = process.argv[2] || '15Q-before';
const SCENES = (process.env.SCENES || 'forest,facility,tunnel,reactor').split(',');
const server = await preview({ root, preview: { port: 4191, strictPort: false, open: false }, logLevel: 'warn' });
const browser = await chromium.launch({
  headless: !!process.env.HEADLESS,
  args: ['--force-device-scale-factor=1', '--window-size=1920,1080', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(() => localStorage.setItem('tlf.quality', 'medium'));
await page.goto(server.resolvedUrls.local[0] + '?smoke');
await page.waitForFunction(() => window.__game?.state === 'playing', null, { timeout: 120_000 });

/** Per-frame detector, installed once: window.__scan = { frames, hits: [{t, box, png}] }. */
await page.evaluate(() => {
  const g = window.__game, r = g.renderer.renderer, gl = r.getContext();
  const S = 8;
  window.__scan = { frames: 0, hits: [], on: false };
  let buf = null, prev = null;
  const tick = () => {
    requestAnimationFrame(tick);
    const st = window.__scan;
    if (!st.on) return;
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    if (!buf || buf.length !== w * h * 4) buf = new Uint8Array(w * h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    st.frames++;
    const cw = Math.floor(w / S), ch = Math.floor(h / S);
    const black = new Uint8Array(cw * ch);
    for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) {
      let dark = true;
      for (const [ox, oy] of [[1, 1], [6, 2], [3, 5], [7, 7]]) {
        const i = ((cy * S + oy) * w + cx * S + ox) * 4;
        if (buf[i] > 1 || buf[i + 1] > 1 || buf[i + 2] > 1) { dark = false; break; }
      }
      black[cy * cw + cx] = dark ? 1 : 0;
    }
    const seen = new Uint8Array(cw * ch);
    for (let s = 0; s < black.length; s++) {
      if (!black[s] || seen[s]) continue;
      let n = 0, was = 0, x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
      const stack = [s]; seen[s] = 1;
      while (stack.length) {
        const k = stack.pop(), x = k % cw, y = (k / cw) | 0;
        n++; if (prev?.[k]) was++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy, nk = ny * cw + nx;
          if (nx >= 0 && ny >= 0 && nx < cw && ny < ch && black[nk] && !seen[nk]) { seen[nk] = 1; stack.push(nk); }
        }
      }
      const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
      // transient only: a glitch appears out of nothing; dark scenery was mostly dark the frame before too
      if (bw >= 6 && bh >= 6 && n / (bw * bh) > 0.85 && prev && was / n < 0.5 && st.hits.length < 6) {
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const ctx = c.getContext('2d'), img = ctx.createImageData(w, h);
        for (let y = 0; y < h; y++) img.data.set(buf.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
        ctx.putImageData(img, 0, 0);
        // what is under the box centre? (names up the parent chain, nearest first)
        const rc = g.interaction.raycaster, cxN = ((x0 + bw / 2) * S / w) * 2 - 1, cyN = ((h - (y0 + bh / 2) * S) / h) * 2 - 1;
        rc.setFromCamera({ x: cxN, y: -cyN }, g.camera);
        const far = rc.far; rc.far = 200;
        const under = rc.intersectObjects(g.scene.children, true).slice(0, 4).map((it) => {
          const chain = []; for (let o = it.object; o && chain.length < 5; o = o.parent) chain.push(o.name || o.type);
          return `${chain.join('<')} ${it.object.material?.type ?? ''} d=${it.distance.toFixed(2)}`;
        });
        rc.far = far;
        const vm = g.viewModel;
        st.hits.push({ under, vm: { raise: +vm.radioRaise.toFixed(2), cur: vm.current, left: vm.left.visible }, scanActive: g.scanner.active, t: g.playTime, scanner: g.scanner.level, new: +(1 - was / n).toFixed(2), box: [x0 * S, h - (y1 + 1) * S, bw * S, bh * S], size: [w, h], png: c.toDataURL('image/png') });
      }
    }
    prev = black;
  };
  requestAnimationFrame(tick);
});

const summary = [];
for (const sc of SCENES) {
  { // forest with the radio + emitter in hand (the held radio comes up while scanning)
    const st = sc === 'forest' ? { radio: true, emitter: true, echo: 'defeated', cells: [true, true] } : null;
    await page.evaluate(([k, st]) => window.__game.scenes.load(k, { fade: false, state: st }), [sc, st]);
    await page.waitForFunction(() => !window.__game.transitioning && !window.__game.scenes.busy && window.__game.state === 'playing', null, { timeout: 120_000 });
    await page.waitForTimeout(3000);
  }
  await page.evaluate(() => { const g = window.__game; g.health.damage = () => {}; g.scanner.unlocked = true; g.dialogue.clear(); window.__scan.hits = []; window.__scan.frames = 0; window.__scan.on = true; });
  const shots = [];
  const N = Number(process.env.TOGGLES || 40);
  for (let i = 0; i < N; i++) {
    await page.keyboard.press('KeyR');
    const walk = i % 3 === 0 ? 'KeyW' : i % 3 === 1 ? 'KeyS' : null;
    await page.keyboard.down(i % 2 ? 'ArrowLeft' : 'ArrowRight');
    if (walk) await page.keyboard.down(walk);
    await page.waitForTimeout([60, 140, 300, 700, 30][i % 5]);
    if (walk) await page.keyboard.up(walk);
    await page.keyboard.up(i % 2 ? 'ArrowLeft' : 'ArrowRight');
    if (i % 10 === 1) {
      const f = `reports/${prefix}-scan-${sc}-dom${i}.png`;
      await page.screenshot({ path: resolve(root, f) });
      shots.push(f);
    }
  }
  if (await page.evaluate(() => window.__game.scanner.active)) await page.keyboard.press('KeyR');
  const st = await page.evaluate(() => { window.__scan.on = false; return { frames: window.__scan.frames, hits: window.__scan.hits }; });
  st.hits.forEach((h, n) => writeFileSync(resolve(root, `reports/${prefix}-scan-${sc}-${n}.png`), Buffer.from(h.png.split(',')[1], 'base64')));
  const line = `${sc}: ${st.frames} frames checked, ${st.hits.length} black-rectangle frame(s)` + st.hits.map((h) => `\n   box ${h.box.join(',')} new ${h.new} scan ${h.scanner.toFixed(2)} active ${h.scanActive} vm ${JSON.stringify(h.vm)} under: ${h.under.join(' | ')}`).join('');
  console.log('[scan] ' + line);
  summary.push({ scene: sc, frames: st.frames, hits: st.hits.map(({ png, ...h }) => h), dom: shots });
}
await browser.close();
await new Promise((r) => server.httpServer.close(r));
writeFileSync(resolve(root, `reports/${prefix}-scan.json`), JSON.stringify({ summary, errors }, null, 1));
if (errors.length) console.error('[scan] page errors', errors);
