// node scripts/audio/normalize.mjs [--dry] [id,id]
// Loudness pass for the ElevenLabs files (A2): many came back very quiet (footsteps peaked at
// -20..-32 dBFS and then played at 0.4 gain, so the playtest heard none). Needs ffmpeg on PATH.
//   sfx/*  (one-shots + loops): peak below -12 dBFS -> gain to a -2 dBFS peak (max +24 dB)
//   amb/*  (beds): mean towards -30 dB, peak capped at -2 dBFS; skipped within 2 dB of target
//   vo/*   voice lines quieter than -26 dB mean (Mara's radio lines were -33..-39) -> mean -23, peak cap -1.5
// music/ is left alone (levels trimmed per track in AudioManager). Idempotent: re-running changes nothing.
// The game sets the relative mix in code (AudioManager / Footsteps / AmbientLife volumes).
import { spawnSync } from 'node:child_process';
import { readdirSync, renameSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '../..');
const AUDIO = resolve(ROOT, 'public/assets/audio');
const dry = process.argv.includes('--dry');
const only = process.argv.slice(2).find((a) => !a.startsWith('--'))?.split(',');

function detect(file) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-i', file, '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' });
  const out = r.stderr ?? '';
  return { mean: +out.match(/mean_volume: (-?[\d.]+)/)?.[1], peak: +out.match(/max_volume: (-?[\d.]+)/)?.[1] };
}

let changed = 0;
for (const folder of ['sfx', 'amb', 'vo']) {
  for (const f of readdirSync(resolve(AUDIO, folder)).filter((n) => n.endsWith('.mp3'))) {
    const id = f.replace(/\.mp3$/, '');
    if (only && !only.includes(id)) continue;
    const file = resolve(AUDIO, folder, f);
    const { mean, peak } = detect(file);
    if (!Number.isFinite(peak)) continue;
    let gain = 0;
    if (folder === 'sfx' && peak < -12) gain = -2 - peak;
    if (folder === 'amb' && Math.abs(-30 - mean) > 2 && mean < -30) gain = Math.min(-30 - mean, -2 - peak);
    if (folder === 'vo' && mean < -26) gain = Math.min(-23 - mean, -1.5 - peak);
    gain = Math.min(gain, 24); // more lifts the noise floor
    if (gain < 1) continue; // (re-encoding moves peaks by a few tenths)
    console.log(`[norm] ${folder}/${id}: mean ${mean} peak ${peak} -> +${gain.toFixed(1)} dB`);
    changed++;
    if (dry) continue;
    const tmp = file.replace(/\.mp3$/, '.norm.mp3');
    spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-y', '-i', file, '-af', `volume=${gain.toFixed(2)}dB`, '-c:a', 'libmp3lame', '-b:a', '96k', tmp], { stdio: 'ignore' });
    try {
      renameSync(tmp, file);
    } catch (e) {
      unlinkSync(tmp);
      throw e;
    }
  }
}
console.log(`[norm] ${changed} file(s) ${dry ? 'would change' : 'normalised'}`);
