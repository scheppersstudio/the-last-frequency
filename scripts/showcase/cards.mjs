// node scripts/showcase/cards.mjs — renders the showcase title cards and captions (transparent PNGs,
// 1920x1080) into builds/showcase/cards/ in the game's UI style: Rajdhani, wide letter spacing, a thin
// scan-blue rule. Used by edit.mjs.
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '../..');
const OUT = resolve(root, 'builds/showcase/cards');
mkdirSync(OUT, { recursive: true });
const F = pathToFileURL(resolve(root, 'node_modules/@fontsource/rajdhani/files')).href;
const css = `@font-face{font-family:R;font-weight:400;src:url(${F}/rajdhani-latin-400-normal.woff2)}
@font-face{font-family:R;font-weight:600;src:url(${F}/rajdhani-latin-600-normal.woff2)}
@font-face{font-family:R;font-weight:700;src:url(${F}/rajdhani-latin-700-normal.woff2)}
html,body{margin:0;width:1920px;height:1080px;background:transparent;font-family:R;color:#eef2f7}
.c{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
.k{font-weight:600;font-size:17px;letter-spacing:.5em;text-indent:.5em;color:#7fb8e6;opacity:.85}
.t{margin-top:18px;font-weight:600;font-size:58px;letter-spacing:.42em;text-indent:.42em}
.r{margin-top:26px;width:360px;height:1px;background:linear-gradient(90deg,transparent,#7fb8e6,transparent)}
.cap{position:absolute;left:0;right:0;bottom:150px;display:flex;justify-content:center}
.cap span{font-weight:600;font-size:30px;letter-spacing:.16em;padding:12px 30px;background:rgba(6,10,14,.62);border-left:2px solid #7fb8e6;text-shadow:0 1px 4px #000}`;
const chapter = (k, t) => `<div class="c"><div class="k">${k}</div><div class="t">${t}</div><div class="r"></div></div>`;
const cards = {
  forest: chapter('CHAPTER I', 'THE DEAD FOREST'),
  facility: chapter('CHAPTER II', 'THE FORGOTTEN FACILITY'),
  deep: chapter('CHAPTER III', 'THE DEEP'),
  heart: chapter('CHAPTER IV', 'THE HEART OF THE SIGNAL'),
  endings: chapter('TWO ENDINGS', 'SAVE THE WORLD · OR FREE THEM'),
  cap_scan: '<div class="cap"><span>The scanner shows what they hid</span></div>',
  cap_blind: '<div class="cap"><span>Echoes are blind — they hunt by sound</span></div>',
  cap_radio: '<div class="cap"><span>Radio on, Mara speaks — but Echoes hear the static</span></div>',
  cap_crystal: '<div class="cap"><span>Break the amber crystals</span></div>',
  final: `<div class="c">
    <div style="font-weight:600;font-size:58px;letter-spacing:.5em;text-indent:.5em;color:#cfd6e0">THE LAST</div>
    <div style="font-weight:700;font-size:190px;line-height:.9;letter-spacing:.06em;text-indent:.06em">FREQUENCY</div>
    <div class="r" style="width:520px;margin-top:40px"></div>
    <div style="margin-top:36px;font-weight:600;font-size:34px;letter-spacing:.18em;text-indent:.18em">Play free: scheppers.itch.io/the-last-frequency</div>
    <div style="margin-top:22px;font-weight:400;font-size:26px;letter-spacing:.24em;text-indent:.24em;color:#9aa5b3">A Siam University team · AI Game Making 2026</div></div>`,
};
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
const tmp = resolve(OUT, '.card.html');
for (const [k, html] of Object.entries(cards)) {
  writeFileSync(tmp, `<!doctype html><style>${css}</style>${html}`);
  await p.goto(pathToFileURL(tmp).href);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(150);
  await p.screenshot({ path: resolve(OUT, `${k}.png`), omitBackground: true });
}
await b.close();
console.log(`[cards] ${Object.keys(cards).length} cards → ${OUT}`);
