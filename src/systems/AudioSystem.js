import { Howl, Howler } from 'howler';
import { assets } from '../core/assets.js';
import { events } from '../core/EventBus.js';

const AUDIO_EXT = /\.(ogg|mp3|wav|webm|m4a)$/i;

/**
 * Howler-based audio. Sounds are referenced by base name ('flashlight_click') and only
 * created if a file exists in assets/audio (any of ogg/mp3/wav/webm/m4a), so the game
 * runs silently until audio is added.
 *
 * Footsteps: files named footstep_<surface>_<n>.ext, e.g. footstep_dirt_1.ogg.
 */
export class AudioSystem {
  constructor() {
    this.sounds = new Map();
    this.footsteps = new Map(); // surface -> [Howl]
    this.ambience = null;
    this.ambienceName = null;
    this.mixSfx = 1; // SFX slider (set by AudioManager)

    for (const path of assets.find('assets/audio', /^(?:sfx\/)?footstep[_-]/i)) {
      const m = path.match(/footstep[_-]([a-z]+)/i);
      const surface = m ? m[1].toLowerCase() : 'dirt';
      if (!this.footsteps.has(surface)) this.footsteps.set(surface, []);
      this.footsteps.get(surface).push(new Howl({ src: [assets.url(path)], volume: 0.45 }));
    }

    events.on('player:footstep', ({ surface, sprint, crouch }) => this.footstep(surface, sprint, 0, crouch));
    events.on('player:land', ({ speed }) => this.footstep(null, true, Math.min(1, speed / 8)));
    events.on('flashlight:toggle', () => this.play('flashlight_click', { volume: 0.5 }));
    this.ambienceVolume = 0.5;
    this.duck = 1;
    events.on('scanner:toggle', ({ active }) => {
      this.duck = active ? 0.25 : 1;
      if (this.ambience) this.ambience.fade(this.ambience.volume(), this.ambienceVolume * this.duck, 350);
      if (active) this.startHum();
      else this.stopHum();
    });
    events.on('game:pause', () => {
      this.ambience?.pause();
      this.stopHum();
      this.setInterference(0);
    });
    events.on('game:resume', () => this.ambience && !this.ambience.playing() && this.ambience.play());
  }

  /** Howl for 'name' (assets/audio/{sfx,amb,music}/name.ext, or a sub-path such as 'vo/id'); null if there is no file. */
  get(name, opts = {}) {
    if (this.sounds.has(name)) return this.sounds.get(name);
    const file = assets.find('assets/audio', new RegExp(`^(?:(?:sfx|amb|music)/)?${name}${AUDIO_EXT.source}`, 'i'))[0];
    const howl = file ? new Howl({ src: [assets.url(file)], ...opts }) : null;
    this.sounds.set(name, howl);
    return howl;
  }

  /** Voice-over clip (e.g. 'vo/f_mara_01') or null if the file does not exist. */
  voice(name) {
    return this.get(name);
  }

  play(name, { volume = 1, rate = 1 } = {}) {
    const h = this.get(name);
    if (!h) return null;
    const id = h.play();
    h.volume(volume * this.mixSfx, id);
    h.rate(rate, id);
    return id;
  }

  footstep(surface, sprint = false, extra = 0, crouch = false) {
    const set = this.footsteps.get(surface) ?? this.footsteps.get('dirt') ?? [...this.footsteps.values()][0];
    if (!set?.length) return;
    const h = set[(Math.random() * set.length) | 0];
    const id = h.play();
    h.volume((crouch ? 0.12 : (sprint ? 0.55 : 0.4) + extra * 0.3) * this.mixSfx, id);
    h.rate(0.92 + Math.random() * 0.16, id);
  }

  /** Looping per-scene ambience with crossfade. */
  setAmbience(name, volume = 0.5) {
    if (name === this.ambienceName) return;
    const old = this.ambience;
    if (old) {
      old.fade(old.volume(), 0, 1200);
      setTimeout(() => old.stop(), 1300);
    }
    this.ambienceName = name;
    this.ambience = name ? this.get(name, { loop: true, volume: 0 }) : null;
    if (this.ambience) {
      this.ambience.play();
      this.ambienceVolume = volume;
      this.ambience.fade(0, volume * this.duck, 1500);
    }
  }

  // --- Procedural radio sounds (Web Audio, no files needed) -------------------------
  // The AudioContext is created lazily on first use, which always follows a key press.

  /** The shared Web Audio context (created on demand after a user gesture). */
  context() {
    return this.#ctx();
  }

  #ctx() {
    if (!this.ctx) {
      // Share Howler's context so one low-pass (damage muffle) covers files + synth.
      Howler.volume();
      const AC = window.AudioContext || window.webkitAudioContext;
      const shared = Howler.usingWebAudio && Howler.ctx;
      if (!shared && !AC) return null;
      this.ctx = shared ? Howler.ctx : new AC();
      this.lowpass = this.ctx.createBiquadFilter();
      this.lowpass.type = 'lowpass';
      this.lowpass.frequency.value = 20000;
      this.lowpass.connect(this.ctx.destination);
      if (shared && Howler.masterGain) {
        Howler.masterGain.disconnect();
        Howler.masterGain.connect(this.lowpass);
      }
      this.out = this.ctx.createGain();
      this.out.connect(this.lowpass);
      const len = this.ctx.sampleRate * 2;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    this.out.gain.value = Howler.volume() * this.mixSfx;
    return this.ctx;
  }

  /** Short sine beep (scanner tracking). */
  beep(freq = 1400, duration = 0.05, volume = 0.12) {
    const ctx = this.#ctx();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(volume, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(g).connect(this.out);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  /** Band-passed noise burst: radio crackle / static dissolve. */
  staticBurst(duration = 0.6, volume = 0.25, freq = 2200) {
    const ctx = this.#ctx();
    if (!ctx) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = freq;
    bp.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    // crackly envelope: a few random spikes
    for (let i = 0; i < 6; i++) g.gain.setValueAtTime(volume * (0.3 + Math.random() * 0.7), t + (i / 6) * duration);
    g.gain.linearRampToValueAtTime(0.0001, t + duration);
    src.connect(bp).connect(g).connect(this.out);
    src.start(t, Math.random());
    src.stop(t + duration + 0.05);
  }

  /** Deep rumble from below (ending B, core surges): detuned sub oscillators + low noise. */
  rumble(duration = 8, volume = 0.35) {
    const ctx = this.#ctx();
    if (!ctx) return;
    const t = ctx.currentTime;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(volume, t + duration * 0.35);
    g.gain.linearRampToValueAtTime(volume * 0.8, t + duration * 0.8);
    g.gain.linearRampToValueAtTime(0.0001, t + duration);
    g.connect(this.out);
    for (const [f, type] of [[38, 'sine'], [41.5, 'sine'], [57, 'triangle']]) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.linearRampToValueAtTime(f * 0.82, t + duration);
      osc.connect(g);
      osc.start(t);
      osc.stop(t + duration + 0.05);
    }
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 140;
    const ng = ctx.createGain();
    ng.gain.value = 0.9;
    src.connect(lp).connect(ng).connect(g);
    src.start(t);
    src.stop(t + duration + 0.05);
  }

  /** Damage hook: everything goes muffled for a moment, then clears. */
  muffle(seconds = 0.8) {
    const ctx = this.#ctx();
    if (!ctx) return;
    const f = this.lowpass.frequency;
    const t = ctx.currentTime;
    f.cancelScheduledValues(t);
    f.setValueAtTime(650, t);
    f.exponentialRampToValueAtTime(20000, t + seconds);
  }

  /** Emitter shot: falling saw sweep + a crack of static. */
  zap() {
    const ctx = this.#ctx();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1900, t);
    osc.frequency.exponentialRampToValueAtTime(260, t + 0.18);
    g.gain.setValueAtTime(0.11, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    osc.connect(g).connect(this.out);
    osc.start(t);
    osc.stop(t + 0.22);
    this.staticBurst(0.12, 0.12, 4000);
  }

  /** Echo noticing you: a detuned, bending shriek through static. */
  screech(volume = 0.12) {
    const ctx = this.#ctx();
    if (!ctx) return;
    const t = ctx.currentTime;
    for (const [f0, f1] of [[620, 1450], [655, 1380]]) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(f1, t + 0.5);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(volume * 0.35, t + 0.06);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
      osc.connect(g).connect(this.out);
      osc.start(t);
      osc.stop(t + 0.65);
    }
    this.staticBurst(0.6, volume * 1.5, 1600);
  }

  /** Radio interference from nearby Echoes, 0..1 (called every frame). */
  setInterference(level) {
    if (level < 0.01 && !this.interf) return;
    const ctx = this.#ctx();
    if (!ctx) return;
    if (!this.interf) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2400;
      bp.Q.value = 1.4;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(bp).connect(g).connect(this.out);
      src.start();
      this.interf = { src, g, bp };
    }
    const flutter = 0.55 + 0.45 * Math.random();
    this.interf.g.gain.setTargetAtTime(level * level * 0.1 * flutter, ctx.currentTime, 0.04);
    this.interf.bp.frequency.setTargetAtTime(1800 + level * 1600, ctx.currentTime, 0.1);
  }

  /** Low static bed while the scanner is open. */
  startHum() {
    const ctx = this.#ctx();
    if (!ctx || this.hum) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'bandpass';
    lp.frequency.value = 900;
    lp.Q.value = 0.5;
    const g = ctx.createGain();
    g.gain.value = 0;
    g.gain.linearRampToValueAtTime(0.035, ctx.currentTime + 0.3);
    src.connect(lp).connect(g).connect(this.out);
    src.start();
    this.hum = { src, g };
  }

  stopHum() {
    if (!this.hum || !this.ctx) return;
    const { src, g } = this.hum;
    g.gain.cancelScheduledValues(this.ctx.currentTime);
    g.gain.setValueAtTime(g.gain.value, this.ctx.currentTime);
    g.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 0.25);
    src.stop(this.ctx.currentTime + 0.3);
    this.hum = null;
  }

  setMasterVolume(v) {
    Howler.volume(v);
    if (this.out) this.out.gain.value = v * this.mixSfx;
  }
}
