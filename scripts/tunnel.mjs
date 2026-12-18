// npm run test:tunnel  (builds first)
// Scripted play-through of THE DEEP (mine tunnel between the facility lift and the reactor):
//   lift → armory → take the Resonance Cannon → read doc_06 (maintenance log) → ambush out of the
//   walls (incl. a Brute; fought with emitter + charged cannon beams) → reactor door → reactor.
// Checks: milestones, the Brute shows up, at least one charged beam fired, every subtitle has a
// speaker, no console errors. Screenshots: reports/09-armory.png, 09-ambush.png, 09-door.png.
import { preview } from 'vite';
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { makeDriver } from './lib/drive.mjs';
import { startRadioBot } from './lib/radioBot.mjs';

const root = resolve(import.meta.dirname, '..');
if (!existsSync(resolve(root, 'dist/index.html'))) {
  console.error('[tunnel] dist/ missing, run npm run build first');
  process.exit(1);
}
const shot = (name) => resolve(root, `reports/${name}.png`);
const REQUIRED = ['tunnel_start', 'cannon_pickup', 'read_doc_06', 'tunnel_ambush', 'tunnel_clear', 'reactor_door'];

const server = await preview({ root, preview: { port: 4183, strictPort: false, open: false }, logLevel: 'warn' });
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
startRadioBot(page); // F1: V when Mara has a line
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(`console.error: ${m.text()}`));
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('requestfailed', (r) => errors.push(`requestfailed: ${r.url()} ${r.failure()?.errorText}`));
page.on('response', (r) => r.status() >= 400 && errors.push(`HTTP ${r.status()}: ${r.url()}`));

const drv = makeDriver(page);
const { state, until, aimAt, walkTo, path, use, fight, readDoc } = drv;

try {
  await page.goto(server.resolvedUrls.local[0] + '?smoke');
  await until(() => window.__game?.state === 'playing', 'playing');
  await page.evaluate(() => {
    const g = window.__game;
    window.__log = { lines: [], kinds: new Set() };
    const spawn = g.enemies.spawn.bind(g.enemies);
    g.enemies.spawn = (kind, o) => { window.__log.kinds.add(kind); return spawn(kind, o); };
    const say = g.ui.setSubtitle.bind(g.ui);
    g.ui.setSubtitle = (text, speaker, o) => { if (text) window.__log.lines.push([speaker, text]); return say(text, speaker, o); };
  });
  await page.evaluate(() => window.__game.scenes.load('tunnel'));
  await until(() => window.__game.scenes.currentKey === 'tunnel' && !window.__game.transitioning, 'tunnel loaded');
  await page.keyboard.press('Digit1');
  const nav = await page.evaluate(() => window.__game.scenes.current.nav);

  // 1. armory: the cannon + the maintenance log
  await path(nav.toArmory);
  await use('Take the Resonance Cannon', nav.cannon);
  await until(() => window.__game.weapon.cannon.owned, 'cannon owned', 5000);
  await page.waitForTimeout(500);
  await page.screenshot({ path: shot('09-armory') });
  await walkTo(...nav.docStand, 0.3);
  const doc = await readDoc('Read the maintenance log', nav.doc, errors);
  if (!/MAINTENANCE LOG/.test(doc)) errors.push(`doc_06 author line: ${doc}`);

  // 2. out of the armory, down the shaft: the ambush comes out of the walls
  await path(nav.out);
  await path(nav.ambush, 0.6);
  await until(() => window.__game.metrics.tunnel_ambush !== undefined, 'ambush start', 8000);
  let shotTaken = false;
  const t0 = (await state()).t;
  for (;;) {
    const s = await state();
    if (s.m.tunnel_clear !== undefined) break;
    if (s.hp <= 0) throw new Error('died in the ambush');
    if (s.t - t0 > 150) throw new Error('ambush took over 150 s');
    if (!shotTaken && s.enemies.some((e) => e.state === 'chase')) {
      await page.screenshot({ path: shot('09-ambush') });
      shotTaken = true;
    }
    await fight(30);
    await page.waitForTimeout(150);
  }
  const s1 = await state();
  console.log(`[tunnel] ambush cleared in ${(s1.m.tunnel_clear - s1.m.tunnel_ambush).toFixed(0)} s · shots ${drv.stats.shots} · beams ${drv.stats.beams} · hp ${Math.round(s1.hp)} · cells ${s1.w.ammo}`);

  // 3. the reactor door
  await path(nav.toDoor, 0.6);
  await aimAt(...nav.panel);
  await page.screenshot({ path: shot('09-door') });
  await use('Open the reactor door', nav.panel);
  await page.waitForTimeout(1700);
  await page.screenshot({ path: shot('13C-after-door-open') }); // slab mid-lift: dust, seam, reactor light
  await until(() => window.__game.scenes.currentKey === 'reactor' && !window.__game.transitioning, 'reactor scene', 20_000);

  const s = await state();
  const log = await page.evaluate(() => ({ lines: window.__log.lines, kinds: [...window.__log.kinds] }));
  console.log('[tunnel] enemy kinds', log.kinds.join(','), '| lines', log.lines.map(([sp]) => sp).join(', '));
  console.log('[tunnel] milestones', s.m);
  for (const k of REQUIRED) if (s.m[k] === undefined) errors.push(`milestone ${k} missing`);
  if (!log.kinds.includes('brute')) errors.push('no Brute in the ambush');
  if (drv.stats.beams < 1) errors.push('the Resonance Cannon was never fired');
  for (const [sp, t] of log.lines) if (!sp) errors.push(`subtitle without speaker: ${t}`);
} catch (err) {
  errors.push(`tunnel script: ${err.message}`);
  await page.screenshot({ path: shot('09-fail') }).catch(() => {});
  console.error('[tunnel] last state', JSON.stringify(await state().catch(() => null)));
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
if (errors.length) {
  console.error(`[tunnel] FAILED with ${errors.length} error(s):`);
  for (const e of errors) console.error('  - ' + e);
  process.exit(1);
}
console.log('[tunnel] PASSED');
process.exit(0);
