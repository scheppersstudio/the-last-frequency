// node scripts/pitch-shots.mjs — opens pitch/index.html from disk (file://, like a double-click) in headed
// Chromium at 1920x1080 and, per slide: screenshot → reports/16P-slide-N.png, videos playing, no text box
// overlapping a video, smallest body text size. Then F (fullscreen) and N (notes). Exit 1 on a problem.
import { chromium } from 'playwright';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '..');
const PREFIX = process.argv.find((a) => a.startsWith('--prefix='))?.slice(9) ?? '16P-slide'; // e.g. --prefix=deck
const browser = await chromium.launch({ headless: false, args: ['--autoplay-policy=no-user-gesture-required', '--force-device-scale-factor=1', '--window-size=1920,1080'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(pathToFileURL(resolve(root, 'pitch/index.html')).href);
await page.waitForTimeout(800);
const n = await page.evaluate(() => document.querySelectorAll('.slide').length);
const problems = [];
for (let i = 0; i < n; i++) {
  await page.waitForTimeout(1800);
  const r = await page.evaluate(() => {
    const s = document.querySelector('.slide.active');
    const vids = [...s.querySelectorAll('video')];
    const boxes = vids.filter((v) => !v.classList.contains('bleed')).map((v) => v.getBoundingClientRect());
    const texts = [...s.querySelectorAll('p, li, h1, h2, h3, q, td, .kicker, figcaption, .node b, .node span, .stats b, .stats span')];
    const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    const overlap = texts.filter((t) => boxes.some((b) => hit(t.getBoundingClientRect(), b))).map((t) => t.textContent.trim().slice(0, 30));
    const scale = document.getElementById('stage').getBoundingClientRect().width / 1920;
    const minFont = Math.min(...texts.map((t) => parseFloat(getComputedStyle(t).fontSize))) ;
    const offstage = texts.filter((t) => { const b = t.getBoundingClientRect(); return b.right > innerWidth + 1 || b.bottom > innerHeight - 50; }).map((t) => t.textContent.trim().slice(0, 30));
    return { vids: vids.map((v) => ({ src: v.getAttribute('src'), playing: !v.paused && v.currentTime > 0.2, w: v.videoWidth })), overlap, minFont, scale, offstage, notes: (s.dataset.notes || '').split(/(?<=\.)\s/).length };
  });
  await page.screenshot({ path: resolve(root, `reports/${PREFIX}-${i + 1}.png`) });
  const bad = r.vids.filter((v) => !v.playing || !v.w);
  console.log(`[pitch] slide ${i + 1}: videos ${r.vids.length - bad.length}/${r.vids.length} playing · min text ${r.minFont}px · overlap ${r.overlap.length} · off-stage ${r.offstage.length} · notes ${r.notes} sentences`);
  if (bad.length) problems.push(`slide ${i + 1}: video not playing ${bad.map((v) => v.src)}`);
  if (r.overlap.length) problems.push(`slide ${i + 1}: text over video: ${r.overlap.join(' | ')}`);
  if (r.offstage.length) problems.push(`slide ${i + 1}: text off the slide: ${r.offstage.join(' | ')}`);
  if (i < n - 1) await page.keyboard.press('ArrowRight');
}
await page.keyboard.press('KeyN');
await page.waitForTimeout(300);
const notesOn = await page.evaluate(() => !document.getElementById('notes').hidden);
await page.screenshot({ path: resolve(root, `reports/${PREFIX}-notes.png`) });
await page.keyboard.press('KeyN');
await page.keyboard.press('KeyF');
await page.waitForTimeout(800);
const fs = await page.evaluate(() => !!document.fullscreenElement);
console.log(`[pitch] notes overlay: ${notesOn} · fullscreen: ${fs}`);
if (!notesOn) problems.push('N did not open the notes');
if (!fs) problems.push('F did not enter fullscreen');
await browser.close();
if (errors.length) problems.push(...errors);
console.log(problems.length ? `[pitch] PROBLEMS:\n${problems.join('\n')}` : '[pitch] all slides OK');
process.exit(problems.length ? 1 : 0);
