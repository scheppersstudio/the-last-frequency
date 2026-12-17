// npm run test:cutscenes  (builds first)
// Plays every cutscene in a HEADED browser, records reports/C1-<name>.mp4 + 3 stills each (ffmpeg), and
// checks the camera rules on the per-frame log (window.__camLog): a shot may only move along one
// straight line, never further than its declared push-in nor faster than 0.3 m/s, and never turns.
// Pass names to run a subset: node scripts/cutscenes.mjs heart endingB
// CUTS_TAG=C2 writes reports/C2-<name>.* instead of C1 (and 6 stills instead of 3).
import { preview } from 'vite';
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { validateCutscenes } from '../src/data/cutscenes.js';
import { DIALOGUE } from '../src/data/dialogue.js';

const root = resolve(import.meta.dirname, '..');
const tmp = resolve(root, 'reports/.video');
const only = process.argv.slice(2);
const TAG = process.env.CUTS_TAG ?? 'C1';
const STILLS = TAG === 'C1' ? [0.2, 0.5, 0.8] : [0.08, 0.25, 0.42, 0.58, 0.75, 0.92];
validateCutscenes(Object.keys(DIALOGUE));

const G = (page, fn, arg) => page.evaluate(fn, arg);
const toReactor = async (page) => {
  await G(page, () => window.__game.scenes.load('reactor', { fade: false, state: { stage: 'choice', tuned: [true, true, true], docs: [], flags: { maraSpoke: true } } }));
  await page.waitForTimeout(3000);
  await G(page, () => window.__game.dialogue.clear());
};
const idle = (page) => page.waitForFunction(() => !window.__game.cutscenes.active, null, { timeout: 90_000, polling: 50 });
const credits = (page) => page.waitForFunction(() => window.__game.endings.phase === 'credits', null, { timeout: 90_000 });

const CASES = {
  coldopen: { query: '&coldopen', run: async (page) => page.waitForFunction(() => window.__game.scenes.current.cold?.done, null, { timeout: 60_000, polling: 30 }) },
  opening: { run: async (page) => (await G(page, () => void window.__game.cutscenes.play('OPENING')), await idle(page), await page.waitForTimeout(500)) },
  heart: { prep: toReactor, run: async (page) => (await G(page, () => void window.__game.cutscenes.play('HEART')), await idle(page), await page.waitForTimeout(500)) },
  choice: {
    prep: toReactor,
    run: async (page) => {
      await G(page, () => void window.__game.cutscenes.play('CHOICE').then(() => window.__game.endings.offerChoice()));
      await idle(page);
      await page.waitForTimeout(3000);
    },
  },
  endingA: { prep: toReactor, run: async (page) => (await G(page, () => void window.__game.endings.trigger('A')), await credits(page)) },
  endingB: { prep: toReactor, run: async (page) => (await G(page, () => void window.__game.endings.trigger('B')), await credits(page)) },
};

/** Camera rules on one case's log. */
function checkShots(log) {
  const fails = [];
  const shots = new Map();
  for (const f of log) (shots.get(`${f.cs}/${f.shot}`) ?? shots.set(`${f.cs}/${f.shot}`, []).get(`${f.cs}/${f.shot}`)).push(f);
  const sub = (a, b) => a.map((x, i) => x - b[i]);
  const len = (a) => Math.hypot(...a);
  for (const [id, frames] of shots) {
    const first = frames.find((f) => !f.shake) ?? frames[0];
    const still = frames.filter((f) => !f.shake);
    const axis = sub(still.at(-1).p, first.p);
    const n = len(axis) > 1e-4 ? axis.map((x) => x / len(axis)) : [0, 0, 0];
    let max = 0;
    for (const f of frames) {
      const d = sub(f.p, first.p);
      const along = d.reduce((s, x, i) => s + x * n[i], 0);
      const off = len(sub(d, n.map((x) => x * along)));
      const slack = f.shake ? 0.02 : 0.002;
      max = Math.max(max, len(d));
      if (len(d) > f.push + slack) fails.push(`${id}: moved ${len(d).toFixed(3)} m (push ${f.push})`);
      else if (off > slack) fails.push(`${id}: drifted ${off.toFixed(3)} m off its line`);
      else if (len(d) > 0.3 * (f.t - first.t) + slack) fails.push(`${id}: faster than 0.3 m/s`);
      else if (f.q.some((x, i) => Math.abs(x - first.q[i]) > 1e-6)) fails.push(`${id}: the camera turned`);
      else continue;
      break;
    }
    console.log(`[cuts]   ${id}: ${frames.length} frames, moved ${max.toFixed(2)} m of ${frames[0].push} m`);
  }
  return fails;
}

// the check must catch a drifting camera
const drift = [0, 1, 2].map((i) => ({ cs: 'SELF', shot: 'drift', t: i, push: 0, p: [i * 0.1, 0, 0], q: [0, 0, 0, 1] }));
if (!checkShots(drift).length) throw new Error('[cuts] self-test: a drifting shot passed the camera check');

rmSync(tmp, { recursive: true, force: true });
mkdirSync(tmp, { recursive: true });
const server = await preview({ root, preview: { port: 4197, strictPort: false, open: false }, logLevel: 'error' });
const browser = await chromium.launch({ headless: false, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const failures = [];
const logs = {};
try {
  for (const [name, c] of Object.entries(CASES)) {
    if (only.length && !only.includes(name)) continue;
    console.log(`[cuts] ${name}`);
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: tmp, size: { width: 1280, height: 720 } } });
    const born = Date.now();
    const page = await context.newPage();
    page.on('pageerror', (e) => failures.push(`${name}: ${e.message}`));
    page.on('console', (m) => m.type() === 'error' && !/favicon/.test(m.location().url) && failures.push(`${name}: ${m.text()} ${m.location().url}`));
    let start = 0;
    try {
      await page.goto(`${server.resolvedUrls.local[0]}?smoke&cuts${c.query ?? ''}`);
      await page.waitForFunction(() => window.__game?.scenes?.current && !window.__game.transitioning, null, { timeout: 90_000, polling: 30 });
      await c.prep?.(page);
      start = c.query ? Math.max(0, (Date.now() - born) / 1000 - 0.3) : (Date.now() - born) / 1000;
      await c.run(page);
      logs[name] = await G(page, () => window.__camLog ?? []);
      failures.push(...checkShots(logs[name]));
    } catch (e) {
      failures.push(`${name}: ${e.message}`);
    }
    const length = (Date.now() - born) / 1000 - start;
    const video = page.video();
    await context.close();
    const mp4 = resolve(root, `reports/${TAG}-${name}.mp4`);
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-ss', start.toFixed(2), '-i', await video.path(), '-t', length.toFixed(2), '-c:v', 'libx264', '-crf', '27', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', mp4]);
    STILLS.forEach((k, i) => execFileSync('ffmpeg', ['-y', '-v', 'error', '-ss', (length * k).toFixed(2), '-i', mp4, '-frames:v', '1', resolve(root, `reports/${TAG}-${name}-${i + 1}.png`)]));
  }
} finally {
  await browser.close();
  server.httpServer.close();
  rmSync(tmp, { recursive: true, force: true });
}
writeFileSync(resolve(root, `reports/.${TAG}-camera-log.json`), JSON.stringify(logs));
if (failures.length) console.error('[cuts] ' + [...new Set(failures)].slice(0, 20).join('\n[cuts] '));
console.log(failures.length ? `[cuts] FAILED (${failures.length})` : '[cuts] PASSED');
process.exitCode = failures.length ? 1 : 0;
