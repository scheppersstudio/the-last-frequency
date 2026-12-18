// node scripts/showcase/edit.mjs — cuts the recorded takes (builds/showcase/raw/<take>.mp4 + markers) into
// builds/showcase/the-last-frequency-showcase.mp4: 1920x1080, 30 fps, H.264 + AAC, faststart.
// Stage 1: each piece (a clip from a take, or a title card) → pieces/NN.mp4 (same format, captions baked in).
// Stage 2: 0.4 s crossfades (video xfade + audio acrossfade), loudness normalised to about -14 LUFS.
// EDL times are relative to the take's markers (raw/<take>.json, seconds from the recorder start).
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const B = resolve(root, 'builds/showcase');
const RAW = resolve(B, 'raw'), P = resolve(B, 'pieces'), CARDS = resolve(B, 'cards');
const SFX = resolve(root, 'public/assets/audio/sfx');
mkdirSync(P, { recursive: true });
const OUT = resolve(B, 'the-last-frequency-showcase.mp4');
const F = 0.4; // crossfade
const ff = (args) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
const marks = {};
const M = (take, k) => {
  marks[take] ??= JSON.parse(readFileSync(resolve(RAW, `${take}.json`), 'utf8'));
  if (marks[take][k] === undefined) throw new Error(`no marker ${take}.${k}`);
  return marks[take][k];
};

// [take, marker, offset s, duration s, { cap, capAt, capDur, vol }]  |  ['card', name, dur, { sfx }]
const EDL = [
  // 1 cold open: static, Mara's weak voice, MARA VALE — MISSING 3 YEARS, 2049, the wreck
  ['opening', 'cold', -0.2, 10.4],
  // 2 the archive: Project Lullaby, Mara's last log, CONTACT LOST, the photo + map in the car
  ['opening', 'archive', 0.1, 10.3],
  ['opening', 'archive', 10.6, 6.6],
  ['opening', 'archive', 17.0, 3.4],
  ['opening', 'archive', 20.6, 5.4],
  ['card', 'forest', 1.8, { sfx: 'cutscene_whoosh_1.mp3' }],
  // 3 forest: out of the wreck, the radio on the car, first contact, the emitter, the first Echo
  ['opening', 'radio', -0.6, 6.4],
  ['opening', 'emitter', -0.5, 'kill+2.2'],
  // 4 frequency: scanner, the relay tuned, the lamps, a Signal Memory
  ['relay', 'scanner', 0.4, 4.6, { cap: 'cap_scan', capAt: 0.6, capDur: 3.2 }],
  ['relay', 'puzzle', 0.1, 'lock+0.4'],
  ['relay', 'lock', 0.4, 4.5],
  ['relay', 'memory', -0.6, 5.0],
  ['card', 'facility', 1.8, { sfx: 'cutscene_whoosh_2.mp3' }],
  // 5 facility: generator power-up, Kessler's log, the Lost, the sleepers
  ['facility', 'power', -3.0, 5.0],
  ['facility', 'log', -0.4, 4.4],
  ['facility', 'lost', 0.0, 5.2],
  // 6 stealth: radio switch, crouch past a blind Echo, the locker, lure, stun
  ['stealth', 'incoming', -0.4, 'radio-off+0.3', { cap: 'cap_radio', capAt: 3.2, capDur: 3.6 }],
  ['stealth', 'probe', -1.6, 'left+0.8', { cap: 'cap_blind', capAt: 0.3, capDur: 3.2 }],
  ['stealth', 'lure', -0.3, 'kill+1.2'],
  // 7 QTE + action: the jammed door, the grab, the tunnel ambush + Brute + rockfall, the blast door
  ['action', 'jam', -0.6, 'forced+1.4'],
  ['card', 'deep', 1.8, { sfx: 'cutscene_whoosh_1.mp3' }],
  ['action', 'grab', 0.4, 'free+1.2'],
  ['action', 'ambush', -1.2, 8.0],
  ['card', 'heart', 1.8, { sfx: 'title_sting_2049.mp3' }],
  // 8 boss: the Listener
  ['boss', 'start', 0.2, 8.0],
  ['boss', 'fight', 4.0, 9.0, { cap: 'cap_crystal', capAt: 1.0, capDur: 3.2 }],
  ['boss', 'defeat', -3.5, 7.0],
  // 9 the Heart: Mara's hologram and the choice
  ['heartA', 'heart', 0.3, 6.0],
  ['heartA', 'cards', -0.6, 'pick+0.6'],
  // 10 both endings + the end title
  ['heartA', 'ending', 0.5, 9.0],
  ['heartB', 'ending', 0.5, 8.0],
  ['card', 'final', 5.0, { sfx: 'title_sting_2049.mp3' }],
];

const dur = (take, at, off, d) => {
  if (typeof d === 'number') return d;
  const [k, plus] = d.split('+');
  return M(take, k) + Number(plus) - (M(take, at) + off);
};
const pieces = [];
EDL.forEach((e, i) => {
  const out = resolve(P, `${String(i).padStart(2, '0')}.mp4`);
  if (e[0] === 'card') {
    const [, name, d, o = {}] = e;
    const vf = `[1:v]format=rgba,fade=in:st=0.15:d=0.5:alpha=1,fade=out:st=${(d - 0.55).toFixed(2)}:d=0.45:alpha=1[t];[0:v][t]overlay,noise=alls=6:allf=t,vignette=PI/4.5,format=yuv420p[v]`;
    const sfx = o.sfx && existsSync(resolve(SFX, o.sfx));
    ff(['-f', 'lavfi', '-i', `color=c=0x05070a:s=1920x1080:d=${d}:r=30`, '-loop', '1', '-t', String(d), '-i', resolve(CARDS, `${name}.png`),
      ...(sfx ? ['-i', resolve(SFX, o.sfx)] : []), '-f', 'lavfi', '-t', String(d), '-i', 'anullsrc=r=48000:cl=stereo',
      '-filter_complex', vf + (sfx ? `;[2:a]volume=0.55,aresample=48000,aformat=channel_layouts=stereo[s];[s][3:a]amix=inputs=2:duration=longest:normalize=0,atrim=0:${d}[a]` : ';[2:a]anull[a]'),
      '-map', '[v]', '-map', '[a]', '-t', String(d), '-r', '30', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', out]);
    pieces.push({ out, d, label: `card ${name}` });
    return;
  }
  const [take, at, off, dd, o = {}] = e;
  const ss = M(take, at) + off, d = +dur(take, at, off, dd).toFixed(2);
  if (!(d > 0.5)) throw new Error(`bad duration ${take}.${at} ${d}`);
  let fc = `[0:v]fps=30,scale=1920:1080:flags=lanczos,setsar=1,format=yuv420p[b]`;
  const inputs = ['-ss', ss.toFixed(2), '-t', String(d), '-i', resolve(RAW, `${take}.mp4`)];
  if (o.cap) {
    inputs.push('-loop', '1', '-t', String(d), '-i', resolve(CARDS, `${o.cap}.png`));
    fc += `;[1:v]format=rgba,fade=in:st=${o.capAt}:d=0.35:alpha=1,fade=out:st=${o.capAt + o.capDur}:d=0.35:alpha=1[c];[b][c]overlay=format=auto,format=yuv420p[v]`;
  } else fc += ';[b]null[v]';
  fc += `;[0:a]aresample=48000,aformat=channel_layouts=stereo,volume=${o.vol ?? 1}[a]`;
  ff([...inputs, '-filter_complex', fc, '-map', '[v]', '-map', '[a]', '-t', String(d), '-r', '30', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', out]);
  pieces.push({ out, d, label: `${take}.${at}${off >= 0 ? '+' : ''}${off}` });
});

// stage 2: crossfades + loudness
const n = pieces.length;
const vf = [], af = [];
let off = 0, lv = '[0:v]', la = '[0:a]';
for (let i = 1; i < n; i++) {
  off += pieces[i - 1].d - F;
  vf.push(`${lv}[${i}:v]xfade=transition=fade:duration=${F}:offset=${off.toFixed(3)}[v${i}]`);
  af.push(`${la}[${i}:a]acrossfade=d=${F}:c1=tri:c2=tri[a${i}]`);
  lv = `[v${i}]`; la = `[a${i}]`;
}
const total = pieces.reduce((s, p) => s + p.d, 0) - F * (n - 1);
const fc = [...vf, ...af, `${lv}fade=in:st=0:d=0.5,fade=out:st=${(total - 1).toFixed(2)}:d=1,format=yuv420p[vo]`,
  `${la}loudnorm=I=-14:TP=-1.5:LRA=11,alimiter=limit=0.89,afade=out:st=${(total - 1.2).toFixed(2)}:d=1.2,aresample=48000[ao]`].join(';');
let t = 0;
for (const p of pieces) { console.log(`[edit] ${t.toFixed(1).padStart(6)}  ${p.d.toFixed(1).padStart(5)}  ${p.label}`); t += p.d - F; }
console.log(`[edit] total ${total.toFixed(1)} s from ${n} pieces`);
ff([...pieces.flatMap((p) => ['-i', p.out]), '-filter_complex', fc, '-map', '[vo]', '-map', '[ao]', '-r', '30',
  '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', OUT]);
console.log(`[edit] wrote ${OUT}`);
