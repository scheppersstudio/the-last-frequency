// Merges the tables in public/assets/models/raw/ASSETS-BATCH*.md into CREDITS.md.
// The batch files are kept. The merged rows live between two marker comments in
// CREDITS.md and are regenerated on every run (idempotent). Run alone: node scripts/credits.mjs
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const START = '<!-- asset-batches:start -->';
const END = '<!-- asset-batches:end -->';
const COLS = ['Asset', 'Source / tool', 'Licence', 'Date', 'Changes'];
const MATCH = [
  /asset|name|file|model/i,
  /source|tool|generator|author|origin/i,
  /licen[cs]e/i,
  /date|created/i,
  /change|note|edit|prompt|comment/i,
];

function parseTables(md) {
  const rows = [];
  const lines = md.split(/\r?\n/);
  for (let i = 0; i < lines.length - 1; i++) {
    if (!lines[i].trim().startsWith('|') || !/^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1])) continue;
    const head = split(lines[i]);
    const map = head.map((h) => MATCH.findIndex((re) => re.test(h)));
    for (i += 2; i < lines.length && lines[i].trim().startsWith('|'); i++) {
      const cells = split(lines[i]);
      const out = ['', '', '', '', ''];
      const extra = [];
      cells.forEach((c, j) => {
        if (!c) return;
        const k = map[j];
        if (k >= 0 && !out[k]) out[k] = c;
        else extra.push(`${head[j] ?? ''}: ${c}`);
      });
      if (extra.length) out[4] = [out[4], ...extra].filter(Boolean).join('; ');
      if (out[0]) rows.push(out);
    }
  }
  return rows;
}

const split = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((s) => s.trim());

export function mergeBatchCredits(rawDir, creditsPath) {
  if (!existsSync(rawDir)) return 0;
  const batches = readdirSync(rawDir).filter((f) => /^ASSETS-BATCH.*\.md$/i.test(f)).sort();
  const rows = [];
  const seen = new Set();
  for (const f of batches) {
    for (const r of parseTables(readFileSync(join(rawDir, f), 'utf8'))) {
      const key = r[0].toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      r[4] = [r[4], `from ${f}`].filter(Boolean).join('; ');
      rows.push(r);
    }
  }
  let credits = readFileSync(creditsPath, 'utf8');
  const block = rows.length
    ? [START, '', '## Asset batches (merged from `public/assets/models/raw/ASSETS-BATCH*.md`)', '',
      `| ${COLS.join(' | ')} |`, `| ${COLS.map(() => '---').join(' | ')} |`,
      ...rows.map((r) => `| ${r.map((c) => c.replace(/\|/g, '\\|')).join(' | ')} |`), '', END].join('\n')
    : `${START}\n${END}`;
  if (credits.includes(START)) credits = credits.replace(new RegExp(`${START}[\\s\\S]*?${END}`), block);
  else credits = credits.trimEnd() + '\n\n' + block + '\n';
  writeFileSync(creditsPath, credits);
  console.log(`[credits] ${rows.length} row(s) from ${batches.length} batch file(s) merged into CREDITS.md`);
  return rows.length;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = resolve(import.meta.dirname, '..');
  mergeBatchCredits(process.env.OPT_RAW ?? resolve(root, 'public/assets/models/raw'), resolve(root, 'CREDITS.md'));
}
