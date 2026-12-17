import { Howler } from 'howler';
import { assets } from '../core/assets.js';

/**
 * C3 (Ending A): music heard from a small radio somewhere far off. A music file is played through
 * its own Web Audio chain: a narrow band-pass (a little speaker), soft saturation and a faint
 * flickering static bed. Returns { stop(fade) }; stop fades it out (seconds).
 */
export function radioSong(audio, name, { volume = 0.3, fadeIn = 2.5 } = {}) {
  const ctx = audio.context?.();
  const file = assets.find('assets/audio', new RegExp(`^music/${name}\\.(mp3|ogg)$`, 'i'))[0];
  audio.log?.note(`music/${name}`, 'music', !!(ctx && file), volume);
  if (!ctx || !file) return { stop() {} };
  const out = ctx.createGain();
  out.gain.value = 0;
  out.connect(Howler.masterGain ?? ctx.destination);
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 420;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 3200;
  lp.Q.value = 0.9;
  const shape = ctx.createWaveShaper();
  const k = 2.2;
  shape.curve = Float32Array.from({ length: 1024 }, (_, i) => {
    const x = (i / 511.5) - 1;
    return Math.tanh(k * x) / Math.tanh(k);
  });
  hp.connect(lp).connect(shape).connect(out);
  // the static bed under it
  const noise = ctx.createBufferSource();
  const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  noise.buffer = buf;
  noise.loop = true;
  const nf = ctx.createBiquadFilter();
  nf.type = 'bandpass';
  nf.frequency.value = 2400;
  const ng = ctx.createGain();
  ng.gain.value = 0.018;
  noise.connect(nf).connect(ng).connect(out);
  noise.start();
  const flicker = setInterval(() => ng.gain.setTargetAtTime(0.008 + Math.random() * 0.02, ctx.currentTime, 0.05), 140);

  let src = null;
  let stopped = false;
  fetch(assets.url(file))
    .then((r) => r.arrayBuffer())
    .then((b) => ctx.decodeAudioData(b))
    .then((buffer) => {
      if (stopped) return;
      src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(hp);
      src.start();
      out.gain.setValueAtTime(0, ctx.currentTime);
      out.gain.linearRampToValueAtTime(volume, ctx.currentTime + fadeIn);
    })
    .catch(() => {});

  return {
    stop(fade = 2) {
      if (stopped) return;
      stopped = true;
      const t = ctx.currentTime;
      out.gain.cancelScheduledValues(t);
      out.gain.setValueAtTime(out.gain.value, t);
      out.gain.linearRampToValueAtTime(0, t + fade);
      setTimeout(() => {
        clearInterval(flicker);
        try {
          src?.stop();
          noise.stop();
        } catch {
          /* already stopped */
        }
        out.disconnect();
      }, fade * 1000 + 100);
    },
  };
}
