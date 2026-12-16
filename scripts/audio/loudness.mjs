// node scripts/audio/loudness.mjs [folder,...]  -> integrated loudness (LUFS) + true peak (dBTP) per file
// Survey only (EBU R128 via ffmpeg ebur128). Writes reports/14S-loudness.json. Needs ffmpeg on PATH.
import { spawnSync } from 'node:child_process';
import { readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '../..');
const AUDIO = resolve(ROOT, 'public/assets/audio');
const folders = (process.argv[2] ?? 'vo,music,amb,sfx').split(',');
const out = {};
for (const folder of folders) {
  out[folder] = {};
  for (const f of readdirSync(resolve(AUDIO, folder)).filter((n) => /\.(mp3|ogg|wav)$/.test(n))) {
    const r = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-i', resolve(AUDIO, folder, f), '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' });
    const s = r.stderr ?? '';
    const sum = s.slice(s.lastIndexOf('Summary:'));
    const I = +sum.match(/I:\s+(-?[\d.]+) LUFS/)?.[1];
    const TP = +sum.match(/Peak:\s+(-?[\d.]+) dBFS/)?.[1];
    out[folder][f.replace(/\.\w+$/, '')] = { I, TP };
  }
  const v = Object.values(out[folder]).map((x) => x.I).filter(Number.isFinite).sort((a, b) => a - b);
  const med = v[v.length >> 1];
  console.log(`[loudness] ${folder}: ${v.length} files, LUFS min ${v[0]} median ${med} max ${v[v.length - 1]}`);
}
writeFileSync(resolve(ROOT, 'reports/14S-loudness.json'), JSON.stringify(out, null, 1));
