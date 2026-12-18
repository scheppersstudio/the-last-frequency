import { chromium } from 'playwright';
const F = 'fonts/';
const OUT = 'C:/Users/sudasun/AppData/Local/Temp/claude/s/424479353311/scratchpad/tr/cards/';
const css = `@font-face{font-family:R;src:url(${F}rajdhani-latin-600-normal.woff2)}@font-face{font-family:R;font-weight:700;src:url(${F}rajdhani-latin-700-normal.woff2)}@font-face{font-family:R;font-weight:400;src:url(${F}rajdhani-latin-400-normal.woff2)}
html,body{margin:0;width:1920px;height:1080px;background:transparent;font-family:R;color:#e8ecf2;display:flex;align-items:center;justify-content:center;flex-direction:column;text-align:center}`;
const cards = {
  line1: `<div style="font-weight:600;font-size:54px;letter-spacing:.42em;text-indent:.42em">THE WORLD WENT SILENT.</div>`,
  line2: `<div style="font-weight:600;font-size:54px;letter-spacing:.42em;text-indent:.42em">ONE SIGNAL IS STILL CALLING.</div>`,
  title: `<div style="font-weight:600;font-size:64px;letter-spacing:.5em;text-indent:.5em;color:#cfd6e0">THE LAST</div>
    <div style="font-weight:700;font-size:200px;line-height:.9;letter-spacing:.06em;text-indent:.06em">FREQUENCY</div>
    <div style="margin-top:46px;width:520px;height:2px;background:linear-gradient(90deg,transparent,#d8343b,transparent)"></div>
    <div style="margin-top:34px;font-weight:400;font-size:34px;letter-spacing:.3em;text-indent:.3em;color:#aab3c0">TURN IT ON. SHE'S STILL OUT THERE.</div>`,
  foot: `<div style="position:absolute;bottom:170px;font-weight:600;font-size:28px;letter-spacing:.35em;text-indent:.35em;color:#8c95a3">PLAY NOW IN YOUR BROWSER · KEYBOARD OR CONTROLLER</div>`,
};
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
for (const [k, html] of Object.entries(cards)) {
  const fs = await import('node:fs'); fs.writeFileSync('C:/Projects/the-last-frequency/pitch/.card.tmp.html', `<!doctype html><style>${css}</style>${html}`); await p.goto('file:///C:/Projects/the-last-frequency/pitch/.card.tmp.html'); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(200);
  await p.screenshot({ path: OUT + k + '.png', omitBackground: true });
}
await b.close(); console.log('cards ok');
