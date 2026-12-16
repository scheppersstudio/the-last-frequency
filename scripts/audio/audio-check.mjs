// Headless sanity check of AudioManager (run after npm run build): music choice, voice decode, radio chain, settings.
import { preview } from 'vite';
import { chromium } from 'playwright';
import { resolve } from 'node:path';
const root = resolve(import.meta.dirname, '../..');
const server = await preview({ root, preview: { port: 4190, strictPort: false, open: false }, logLevel: 'warn' });
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(server.resolvedUrls.local[0] + '?smoke');
await page.waitForFunction(() => window.__game?.state === 'playing', null, { timeout: 120000 });
await page.waitForTimeout(6000);
const r = await page.evaluate(async () => {
  const g = window.__game, a = g.audio;
  const clip = a.voice('vo/f_mara_01');
  clip.play();
  await new Promise((res) => setTimeout(res, 1500));
  return {
    music: a.music?.name, musicVol: +(a.music?.howl.volume() ?? 0).toFixed(2), ambience: a.ambienceName,
    clipState: clip.state(), clipDur: +clip.duration().toFixed(2), radio: clip.radio,
    footsteps: [...a.footsteps.keys()], hasZap: a.has('emitter_fire_1'),
    ctx: a.ctx?.state, mix: [a.mixMusic, a.mixSfx, a.mixVoice],
  };
});
console.log(JSON.stringify(r));
await browser.close();
await server.close();
if (errors.length) { console.log('ERRORS', errors); process.exit(1); }
