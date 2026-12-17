// node scripts/audio/level.mjs [--dry]   (14S) Consistent loudness, needs ffmpeg on PATH.
//   vo/*  -> integrated -21 LUFS (files already within -22..-20 are left alone), true peak ≤ -1.5 dBTP
//   FIX   -> per-file targets for the hot SFX that clipped (true peak > 0 dBTP)
// Idempotent: a second run changes nothing. Keeps sample rate, channels and bitrate.
import { spawnSync } from 'node:child_process';
import { readdirSync, renameSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { SOUNDS } from '../../src/audio/sounds.js';

const AUDIO = resolve(import.meta.dirname, '../../public/assets/audio');
const dry = process.argv.includes('--dry');
const VO = { target: -21, lo: -22, hi: -20, tp: -1.5 };
const FIX = { 'sfx/crawler_screech': { target: -14, tp: -1 }, 'sfx/hatch_open': { target: null, tp: -1 } };
// N1 sounds (prio 'N1' in src/audio/sounds.js): one-shots -18 LUFS, soft/close ones (breath, cloth, clicks,
// ambience one-shots) -26, loops -24; true peak <= -1.5 dBTP. The game sets the final balance per event.
const SOFT = /^(hide_|echo_click|echo_lost|amb_|noise_ping)/;
for (const s of SOUNDS.filter((x) => x.prio === 'N1' && x.folder === 'sfx')) {
  FIX[`sfx/${s.id}`] = { target: s.id === 'radio_static_violent' ? -19 : s.loop ? -24 : SOFT.test(s.id) ? -26 : -18, tp: -1.5 };
}
// N4 sounds: stingers -18 (the music bus sets their level), relay -20, chime and lamps -22,
// the faint scanner detect and the ghost radio loop -28 (they sit under the memory voice).
const N4 = { memory_chime: -22, memory_detect: -28, memory_ghost_loop: -28, relay_power_on: -20, lamp_flicker_on_1: -22, lamp_flicker_on_2: -22 };
for (const s of SOUNDS.filter((x) => x.prio === 'N4' && x.folder === 'sfx')) FIX[`sfx/${s.id}`] = { target: N4[s.id] ?? -18, tp: -1.5 };

function measure(file) {
  const s = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' }).stderr ?? '';
  const sum = s.slice(s.lastIndexOf('Summary:'));
  return { I: +sum.match(/I:\s+(-?[\d.]+) LUFS/)?.[1], TP: +sum.match(/Peak:\s+(-?[\d.]+) dBFS/)?.[1] };
}
function probe(file) {
  const o = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=bit_rate,sample_rate,channels', '-of', 'csv=p=0', file], { encoding: 'utf8' }).stdout.trim().split(',');
  return { sr: o[0], ch: o[1], br: Math.round(+o[2] / 1000) || 96 };
}
function apply(file, gain, tp) {
  const { sr, ch, br } = probe(file);
  const lim = 10 ** ((tp - 1) / 20); // 1 dB margin: MP3 re-encoding overshoots the limiter a little
  const tmp = file.replace(/\.mp3$/, '.lvl.mp3');
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-y', '-i', file, '-af', `volume=${gain.toFixed(2)}dB,alimiter=limit=${lim.toFixed(3)}:attack=2:release=40:level=false`,
    '-ar', sr, '-ac', ch, '-c:a', 'libmp3lame', '-b:a', `${br}k`, tmp], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stderr);
  unlinkSync(file);
  renameSync(tmp, file);
}

let n = 0;
const jobs = [];
for (const f of readdirSync(resolve(AUDIO, 'vo')).filter((x) => x.endsWith('.mp3'))) jobs.push([`vo/${f.replace('.mp3', '')}`, VO]);
for (const [id, t] of Object.entries(FIX)) jobs.push([id, t]);
for (const [id, t] of jobs) {
  const file = resolve(AUDIO, `${id}.mp3`);
  const { I, TP } = measure(file);
  let gain = 0;
  if (t === VO) {
    if (I >= VO.lo && I <= VO.hi && TP <= VO.tp + 0.3) continue;
    gain = VO.target - I;
  } else if (t.target !== null) {
    if (Math.abs(I - t.target) < 0.7 && TP <= t.tp + 0.3) continue;
    gain = t.target - I;
  } else if (TP <= t.tp + 0.3) continue;
  console.log(`[level] ${id}: ${I} LUFS ${TP} dBTP -> gain ${gain.toFixed(1)} dB, peak ≤ ${t.tp}`);
  if (!dry) apply(file, gain, t.tp);
  n++;
}
console.log(`[level] ${dry ? 'would change' : 'changed'} ${n} files`);
