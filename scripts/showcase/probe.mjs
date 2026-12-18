// node scripts/showcase/probe.mjs "<query>" "<js expression using g>" — dev aid: loads ?capture<query>,
// prints the expression's JSON (positions, prompts) for placing the showcase shots.
import { chromium } from 'playwright';
import { preview } from 'vite';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const [query = '', expr = 'g.player.position'] = process.argv.slice(2);
const server = await preview({ root, preview: { port: 4211, strictPort: false, open: false }, logLevel: 'warn' });
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(`${server.resolvedUrls.local[0]}?capture${query}`);
await page.waitForFunction(() => window.__game?.state === 'playing' && !window.__game.transitioning, null, { timeout: 120_000 });
await page.waitForTimeout(1500);
console.log(await page.evaluate(async (src) => JSON.stringify(await new Function("g", `return (${src})`)(window.__game), (k, v) => (typeof v === "number" ? +v.toFixed(2) : v)), expr));
await browser.close();
await new Promise((r) => server.httpServer.close(r));
