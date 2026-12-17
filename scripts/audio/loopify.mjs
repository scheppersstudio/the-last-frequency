// node scripts/audio/loopify.mjs [--force]   (N4) Seamless, levelled loops for the MusicDirector.
// For every stem below: the last XF seconds are crossfaded into the head (out = track[XF..end] with
// track[0..XF] faded in over its tail), so the end flows straight into the start. Then levelled to its
// integrated-loudness target (true peak ≤ -1.5 dBTP) and written as Ogg Vorbis, which decodes
// sample-exact (no MP3 priming gap at the loop point): public/assets/audio/music/loop/<id>.ogg.
// The source mp3 stays untouched (AudioManager still uses it for the menu / finale / endings).
// Skips stems whose loop file exists (idempotent); --force redoes them. Needs ffmpeg on PATH.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const MUSIC = resolve(import.meta.dirname, '../../public/assets/audio/music');
const OUT = resolve(MUSIC, 'loop');
const force = process.argv.includes('--force');
const XF = 2.5; // s crossfade
/** id -> integrated LUFS. Beds and the tension layer sit low; hunt and boss are the loud end. */
export const LOOPS = {
  music_explore_forest: -24,
  music_explore_facility: -24,
  music_explore_reactor: -24,
  music_bed_tunnel: -24,
  music_layer_tension: -24,
  music_layer_hunt: -21,
  music_boss: -19,
  music_boss_phase2: -18,
};

const ff = (args) => spawnSync('ffmpeg', ['-hide_banner', '-nostdin', ...args], { encoding: 'utf8' });
function loudness(file) {
  const s = ff(['-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-']).stderr ?? '';
  const sum = s.slice(s.lastIndexOf('Summary:'));
  return +sum.match(/I:\s+(-?[\d.]+) LUFS/)?.[1];
}

mkdirSync(OUT, { recursive: true });
let n = 0;
for (const [id, target] of Object.entries(LOOPS)) {
  const src = resolve(MUSIC, `${id}.mp3`);
  const dst = resolve(OUT, `${id}.ogg`);
  if (!existsSync(src)) {
    console.warn(`[loop] ${id}: no source mp3, skipped`);
    continue;
  }
  if (existsSync(dst) && !force) continue;
  const tmp = resolve(OUT, `${id}.tmp.wav`);
  const xf = ff(['-y', '-i', src, '-filter_complex',
    `[0]atrim=start=${XF},asetpts=PTS-STARTPTS[a];[0]atrim=end=${XF},asetpts=PTS-STARTPTS[b];[a][b]acrossfade=d=${XF}:c1=qsin:c2=qsin`, tmp]);
  if (xf.status !== 0) throw new Error(xf.stderr);
  const gain = target - loudness(tmp);
  const lim = 10 ** ((-1.5 - 1) / 20);
  const enc = ff(['-y', '-i', tmp, '-af', `volume=${gain.toFixed(2)}dB,alimiter=limit=${lim.toFixed(3)}:attack=2:release=60:level=false`, '-c:a', 'libvorbis', '-q:a', '4', dst]);
  spawnSync(process.platform === 'win32' ? 'cmd' : 'rm', process.platform === 'win32' ? ['/c', 'del', tmp] : [tmp]);
  if (enc.status !== 0) throw new Error(enc.stderr);
  console.log(`[loop] ${id}: crossfaded ${XF} s, ${gain >= 0 ? '+' : ''}${gain.toFixed(1)} dB -> ${loudness(dst).toFixed(1)} LUFS`);
  n++;
}
console.log(`[loop] ${n} loops written to public/assets/audio/music/loop`);
