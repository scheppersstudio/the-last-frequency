// node scripts/bounds.mjs  (after npm run build) — can the player fall out of the map or get stuck?
// From start points in every scene: turn to 8 directions, sprint into whatever is there for 2.5 s
// (real keys), then walk back 1.5 s. Flags a fall (feet below y = -8, or 4 m under the start) and
// a stuck spot (can't move back out at all). Writes reports/15Q-bounds.json.
import { preview } from 'vite';
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const pathX = (z) => Math.sin(z * 0.045) * 2.6;
const FOREST = { radio: true, emitter: true, echo: 'defeated', cells: [true, true] };
const LIT = { stage: 'lab', power: true, docs: ['doc_03'] };
const HALL = { stage: 'hall', power: true, card: true, doorOpen: true, docs: ['doc_01', 'doc_03', 'doc_04'], lostSeen: true };
const NODES = { stage: 'nodes', tuned: [false, false, false], engaged: false };
const ONLY = process.env.SCENES?.split(',');
const SCENES0 = [
  ['forest', FOREST, [[pathX(-5), -5], [pathX(-20) + 3, -20], [pathX(-40) - 4, -40], [pathX(-58) + 2, -58], [pathX(-66), -66]]],
  ['facility', LIT, [[0, 1.2], [0, -10.4], [-6, -13.5], [4.2, -30.2], [0, -20]]],
  ['facility', HALL, [[0.6, -36.2], [1.2, -45.5], [0, -60]]],
  ['tunnel', null, [[0, -8], [-4.5, -23], [0, -31.5], [0, -48], [0, -58]]],
  ['reactor', NODES, [[0, 12.4], [9.8, 0], [-9.8, 0], [0, -9.8], [0, 4]]],
];
const SCENES = ONLY ? SCENES0.filter((s) => ONLY.includes(s[0])) : SCENES0;

const server = await preview({ root, preview: { port: 4192, strictPort: false, open: false }, logLevel: 'warn' });
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(server.resolvedUrls.local[0] + '?smoke');
await page.waitForFunction(() => window.__game?.state === 'playing', null, { timeout: 90_000 });

const pos = () => page.evaluate(() => { const p = window.__game.player.position; return [p.x, p.y, p.z]; });
const issues = [];
let probes = 0;
for (const [sc, state, starts] of SCENES) {
  await page.evaluate(([k, st]) => window.__game.scenes.load(k, { fade: false, state: st }), [sc, state]);
  await page.waitForFunction(() => !window.__game.transitioning && !window.__game.scenes.busy && window.__game.state === 'playing', null, { timeout: 90_000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { const g = window.__game; g.health.damage = () => {}; g.enemies.list.forEach((e) => e.kill?.()); });
  for (const [sx, sz] of starts) {
    for (let d = 0; d < 8; d++) {
      const yaw = (d / 8) * Math.PI * 2;
      await page.evaluate(([x, z, yaw, indoor]) => {
        const g = window.__game, p = g.player;
        p.currPos.set(x, indoor ? 1.0 : p.currPos.y + 0.6, z); // indoor floors are at y = 0 (the facility spawn is up the stairs) p.prevPos.copy(p.currPos); p.body.setTranslation(p.currPos, true);
        p.velocity?.set(0, 0, 0); p.yaw = yaw; p.pitch = 0; g.dialogue.clear(); g.modal && g.closeModal?.();
        g.enemies.list.forEach((e) => (e.dead = true)); // ambush creatures body-block the player (not a level bug)
      }, [sx, sz, yaw, sc !== 'forest']);
      await page.waitForTimeout(400);
      const a = await pos();
      await page.keyboard.down('ShiftLeft'); await page.keyboard.down('KeyW');
      let minY = a[1];
      for (let t = 0; t < 5; t++) { await page.waitForTimeout(500); minY = Math.min(minY, (await pos())[1]); }
      await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft');
      const b = await pos();
      await page.keyboard.down('KeyS'); await page.waitForTimeout(1500); await page.keyboard.up('KeyS');
      const c = await pos();
      probes++;
      const back = Math.hypot(c[0] - b[0], c[2] - b[2]);
      const where = `${sc}${state?.stage ? '/' + state.stage : ''} from (${sx.toFixed(1)}, ${sz.toFixed(1)}) dir ${d * 45}°`;
      // falls, or climbing out of the level (onto a roof)
      const climbed = b[1] > a[1] + 2.5 && !(sc === 'facility' && b[2] > 0); // the facility entrance stairs go up legitimately
      if (minY < -8 || minY < a[1] - 4 || climbed) issues.push({ kind: 'fall', where, start: a.map((v) => +v.toFixed(1)), end: b.map((v) => +v.toFixed(1)), minY: +minY.toFixed(1) });
      else if (back < 0.25 && Math.hypot(b[0] - a[0], b[2] - a[2]) > 0.5) issues.push({ kind: 'stuck', where, at: b.map((v) => +v.toFixed(1)), back: +back.toFixed(2) });
    }
  }
  console.log(`[bounds] ${sc}${state?.stage ? '/' + state.stage : ''}: ${starts.length * 8} pushes, issues so far ${issues.length}`);
}
await browser.close();
await new Promise((r) => server.httpServer.close(r));
writeFileSync(resolve(root, 'reports/15Q-bounds.json'), JSON.stringify({ probes, issues, errors }, null, 1));
for (const i of issues) console.log('[bounds]', i.kind.toUpperCase(), i.where, JSON.stringify(i));
console.log(`[bounds] ${probes} pushes, ${issues.length} issue(s), ${errors.length} console error(s)`);
process.exit(issues.length || errors.length ? 1 : 0);
