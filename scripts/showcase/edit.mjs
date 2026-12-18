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
const TARGET = 180; // s, exactly
const ff = (args) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
const marks = {};
const M = (take, k) => {
  marks[take] ??= JSON.parse(readFileSync(resolve(RAW, `${take}.json`), 'utf8'));
  if (marks[take][k] === undefined) throw new Error(`no marker ${take}.${k}`);
  return marks[take][k];
};

const bossM = JSON.parse(readFileSync(resolve(RAW, 'boss.json'), 'utf8'));
const BOSS = [['boss', 'rise', 0.3, 6.0], ['boss', 'fight', 0.5, 5.0, { cap: 'cap_crystal', capAt: 0.8, capDur: 3.0 }]];
for (const k of Object.keys(bossM).filter((k) => k.startsWith('dodge-')).slice(0, 2)) BOSS.push(['glitch', 0.25], ['boss', k, -1.6, 3.6]);
if (bossM.jam !== undefined) BOSS.push(['glitch', 0.25], ['boss', 'jam', 1.0, 'jammed+1.6']);
BOSS.push(['glitch', 0.25], ['boss', 'defeat', -1.8, 5.0]);
// [take, marker, offset s, duration s, { cap, capAt, capDur, vol }]  |  ['card', name, dur, { sfx }]
const EDL = [
  // 1 cold open: static, Mara's weak voice, MARA VALE — MISSING 3 YEARS, 2049, the wreck
  ['opening', 'cold', -0.2, 10.2],
  // 2 the archive: Project Lullaby, Mara's last log, CONTACT LOST, the photo + map in the car
  ['opening', 'archive', 0.1, 10.3],
  ['opening', 'archive', 10.6, 6.6],
  ['opening', 'archive', 17.0, 3.4],
  ['opening', 'archive', 20.6, 3.6],
  ['card', 'forest', 1.8, { sfx: 'cutscene_whoosh_1.mp3' }],
  // 3 forest: the radio on the car, first contact, the emitter, the first Echo and the kill
  ['opening', 'radio', -0.6, 5.6],
  ['glitch'],
  ['opening', 'emitter', 0.3, 'kill+1.6'],
  // 4 frequency: scanner, the relay tuned to lock, the lamps, a Signal Memory
  ['relay', 'scanner', 0.4, 4.0, { cap: 'cap_scan', capAt: 0.5, capDur: 2.9 }],
  ['glitch'],
  ['relay', 'puzzle', 0.1, 'lock+0.4'],
  ['relay', 'lock', 0.4, 3.0],
  ['glitch'],
  ['relay', 'memory', -0.6, 3.6],
  ['card', 'facility', 1.8, { sfx: 'cutscene_whoosh_2.mp3' }],
  // 5 facility: generator power-up, Kessler's log, the Lost in the tube
  ['facility', 'power', -2.2, 3.6],
  ['glitch'],
  ['facility', 'log', -0.4, 3.8],
  ['facility', 'lost', 0.2, 3.0],
  // 6 stealth: INCOMING SIGNAL → V, a blind Echo, the locker + held breath, lure, stun
  ['stealth', 'incoming', -0.3, 'radio-off+0.4', { cap: 'cap_radio', capAt: 2.6, capDur: 3.2 }],
  ['glitch'],
  ['stealth', 'probe', -1.4, 'left+0.5', { cap: 'cap_blind', capAt: 0.3, capDur: 3.0 }],
  ['stealth', 'lure', 1.5, 'kill+0.8'],
  // 7 QTE + action: the jammed door, the grab, the tunnel ambush + Brute + rockfall, the blast door
  ['action', 'jam', -0.4, 'forced+0.3'],
  ['card', 'deep', 1.8, { sfx: 'cutscene_whoosh_1.mp3' }],
  ['action', 'grab', 1.2, 'free+0.4'],
  ['glitch'],
  ['action', 'ambush', -0.8, 5.6],
  ['glitch'],
  ['action', 'blast', 2.0, 3.2],
  ['card', 'heart', 1.8, { sfx: 'title_sting_2049.mp3' }],
  // 8 boss: the Listener (filled from the boss markers)
  ...BOSS,
  // 9 the Heart: Mara's hologram, the choice cards
  ['heartA', 'heart', 0.3, 4.0],
  ['glitch'],
  ['heartA', 'cards', 1.4, 'pick+0.6'],
  // 10 Ending A (dawn, colour, birds, the town lights, the silent radio), Ending B (the tubes open, the
  // creature under the grate, "Something is waking."), the end title
  ['heartA', 'ending', 4.0, 3.2],
  ['heartA', 'ending', 17.0, 3.6],
  ['heartA', 'ending', 36.0, 3.0],
  ['heartA', 'ending', 42.2, 2.6],
  ['glitch', 0.4],
  ['heartB', 'ending', 0.5, 3.6],
  ['heartB', 'ending', 11.6, 6.2],
  ['heartB', 'ending', 25.0, 2.6],
  ['card', 'final', 'fit', { sfx: 'title_sting_2049.mp3' }],
];

const dur = (take, at, off, d) => {
  if (typeof d === 'number') return d;
  const [k, plus] = d.split('+');
  return M(take, k) + Number(plus) - (M(take, at) + off);
};
// the end card takes whatever makes the cut exactly TARGET seconds
const lens = EDL.map((e) => (e[0] === 'glitch' ? e[1] ?? 0.3 : e[0] === 'card' ? e[2] : dur(e[0], e[1], e[2], e[3])));
const isG = EDL.map((e) => e[0] === 'glitch');
const fins = EDL.map((e, i) => (i === 0 ? 0 : isG[i] || isG[i - 1] ? 0.08 : F));
const fitI = EDL.findIndex((e) => e[2] === 'fit');
if (fitI >= 0) {
  const rest = lens.reduce((a, b, i) => a + (i === fitI ? 0 : b), 0) - fins.reduce((a, b) => a + b, 0);
  EDL[fitI][2] = +(TARGET - rest).toFixed(3);
  console.log(`[edit] end card ${EDL[fitI][2]} s`);
  if (EDL[fitI][2] < 3) throw new Error(`the cut is too long: ${rest.toFixed(1)} s before the end card`);
}
const pieces = [];
EDL.forEach((e, i) => {
  const out = resolve(P, `${String(i).padStart(2, '0')}.mp4`);
  if (e[0] === 'glitch') { // a stage skip: a burst of signal static (0.3 s) with the Echo-hit crackle
    const d = e[1] ?? 0.3;
    ff(['-f', 'lavfi', '-i', `color=c=0x0d1218:s=1920x1080:d=${d}:r=30`, '-i', resolve(SFX, 'echo_hit_static.mp3'), '-f', 'lavfi', '-t', String(d), '-i', 'anullsrc=r=48000:cl=stereo',
      '-filter_complex', `[0:v]noise=alls=95:allf=t+u,eq=contrast=1.7:brightness=0.04,hue=s=0.25,drawgrid=w=iw:h=4:t=1:c=black@0.45,format=yuv420p[v];[1:a]atrim=0:${d},volume=0.7,aresample=48000,aformat=channel_layouts=stereo[s];[s][2:a]amix=inputs=2:duration=longest:normalize=0,atrim=0:${d}[a]`,
      '-map', '[v]', '-map', '[a]', '-t', String(d), '-r', '30', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', out]);
    pieces.push({ out, d, label: 'glitch', glitch: true });
    return;
  }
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

// stage 2: crossfades (0.4 s; 0.08 s into/out of a glitch) + loudness; exactly TARGET seconds
const n = pieces.length;
const fin = pieces.map((p, i) => (i === 0 ? 0 : p.glitch || pieces[i - 1].glitch ? 0.08 : F));
const total0 = pieces.reduce((s, p) => s + p.d, 0) - fin.reduce((a, b) => a + b, 0);
console.log(`[edit] cut before the end card fit: ${total0.toFixed(2)} s (end card ${pieces.at(-1).d} s)`);
const vf = [], af = [];
let off = 0, lv = '[0:v]', la = '[0:a]';
for (let i = 1; i < n; i++) {
  off += pieces[i - 1].d - fin[i];
  vf.push(`${lv}[${i}:v]xfade=transition=fade:duration=${fin[i]}:offset=${off.toFixed(3)}[v${i}]`);
  af.push(`${la}[${i}:a]acrossfade=d=${fin[i]}:c1=tri:c2=tri[a${i}]`);
  lv = `[v${i}]`; la = `[a${i}]`;
}
const total = TARGET;
if (Math.abs(total0 - TARGET) > 0.05) throw new Error(`cut is ${total0.toFixed(2)} s, not ${TARGET}: set the end card to ${(pieces.at(-1).d + TARGET - total0).toFixed(2)} s`);
const fc = [...vf, ...af, `${lv}eq=contrast=1.07:saturation=0.9:gamma=1.03,colorbalance=bs=0.04:rs=-0.015,vignette=PI/5,noise=alls=4:allf=t,drawbox=y=0:w=iw:h=96:c=black:t=fill,drawbox=y=ih-96:w=iw:h=96:c=black:t=fill,fade=in:st=0:d=0.5,fade=out:st=${(total - 1).toFixed(2)}:d=1,format=yuv420p[vo]`,
  `${la}loudnorm=I=-14:TP=-2:LRA=11,alimiter=limit=0.8,afade=out:st=${(total - 1.2).toFixed(2)}:d=1.2,aresample=48000[ao]`].join(';');
let t = 0;
pieces.forEach((p, i) => { t -= fin[i]; console.log(`[edit] ${t.toFixed(1).padStart(6)}  ${p.d.toFixed(1).padStart(5)}  ${p.label}`); t += p.d; });
console.log(`[edit] total ${total.toFixed(1)} s from ${n} pieces`);
ff([...pieces.flatMap((p) => ['-i', p.out]), '-filter_complex', fc, '-map', '[vo]', '-map', '[ao]', '-r', '30',
  '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-t', String(TARGET), '-movflags', '+faststart', OUT]);
console.log(`[edit] wrote ${OUT}`);
