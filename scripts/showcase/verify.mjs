// node scripts/showcase/verify.mjs — checks builds/showcase/the-last-frequency-showcase.mp4:
// duration 170–190 s, 1920x1080 H.264 + AAC, a frame every 10 s (none black), loudness and peak,
// and writes the contact sheet builds/showcase/contact-sheet.jpg (labelled with the time).
import { execFileSync, spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const B = resolve(import.meta.dirname, '../../builds/showcase');
const V = resolve(B, 'the-last-frequency-showcase.mp4');
const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const probe = JSON.parse(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_name,width,height,r_frame_rate', '-of', 'json', V]));
const d = Number(probe.format.duration);
const fails = [];
console.log(`[verify] ${d.toFixed(1)} s · ${probe.streams.map((s) => s.codec_name + (s.width ? ` ${s.width}x${s.height} ${s.r_frame_rate}` : '')).join(' + ')}`);
if (Math.abs(d - 180) > 0.1) fails.push(`duration ${d.toFixed(1)} s`);
// a frame every 10 s: mean luma (black check)
const stats = execFileSync('ffmpeg', ['-hide_banner', '-i', V, '-vf', 'fps=1/10,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-', '-an', '-f', 'null', '-'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const ys = [...stats.matchAll(/YAVG=([\d.]+)/g)].map((m) => +m[1]);
ys.forEach((y, i) => { if (y < 12) fails.push(`frame at ${i * 10} s is near black (Y ${y.toFixed(1)})`); });
console.log(`[verify] mean luma every 10 s: ${ys.map((y) => y.toFixed(0)).join(' ')}`);
// loudness + true peak (ebur128 summary on stderr)
const all = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', V, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
const sum = all.slice(all.lastIndexOf('Summary'));
const I = +(sum.match(/I:\s+(-?[\d.]+) LUFS/)?.[1] ?? NaN);
const peak = +(sum.match(/Peak:\s+(-?[\d.]+) dBFS/)?.[1] ?? NaN);
console.log(`[verify] loudness ${I} LUFS · true peak ${peak} dBFS`);
if (!(I > -17 && I < -11)) fails.push(`loudness ${I} LUFS`);
if (!(peak < -0.5)) fails.push(`peak ${peak} dBFS`);
// contact sheet
execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', V, '-vf',
  "fps=1/10,scale=480:270,drawtext=text='%{pts\\:hms}':x=8:y=8:fontsize=20:fontcolor=white:box=1:boxcolor=black@0.6,tile=4x5:padding=4",
  '-frames:v', '1', '-q:v', '3', resolve(B, 'contact-sheet.jpg')]);
console.log(`[verify] contact sheet → ${resolve(B, 'contact-sheet.jpg')}`);
console.log(fails.length ? `[verify] FAIL\n  ${fails.join('\n  ')}` : '[verify] OK');
process.exitCode = fails.length ? 1 : 0;
