import { assets } from '../../core/assets.js';

/**
 * The radio on the car hood before it is picked up, as a 3D sound source (Web Audio PannerNode on
 * the shared context, so Howler's listener position applies): a low crackle bed that flickers,
 * static bursts, and a broken "...Dad?..." — the first ~0.8 s of Mara's f_mara_01 clip, band-passed,
 * clipped and gated so only fragments come through. Her full line plays after the pickup.
 */
export class HoodRadio {
  constructor(audio, position) {
    this.audio = audio;
    this.pos = position.clone();
    this.ctx = null;
    this.buffer = null;
    this.bed = null;
    this.alive = true;
    const file = assets.find('assets/audio', /^vo\/f_mara_01\.(mp3|ogg|wav|m4a)$/i)[0];
    this.bytes = file ? fetch(assets.url(file)).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null) : Promise.resolve(null);
  }

  #out() {
    if (!this.alive) return null;
    const ctx = this.audio.context();
    if (!ctx || !this.audio.out) return null;
    if (!this.panner) {
      this.ctx = ctx;
      const p = ctx.createPanner();
      Object.assign(p, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: 1.6, maxDistance: 40, rolloffFactor: 1.2 });
      if (p.positionX) {
        p.positionX.value = this.pos.x;
        p.positionY.value = this.pos.y;
        p.positionZ.value = this.pos.z;
      } else p.setPosition(this.pos.x, this.pos.y, this.pos.z);
      this.muffle = ctx.createBiquadFilter();
      this.muffle.type = 'lowpass';
      this.muffle.frequency.value = 2600;
      this.muffle.connect(p).connect(this.audio.out);
      this.panner = p;
    }
    return this.muffle;
  }

  /** Continuous faint crackle from the hood (flickers in update). */
  startBed() {
    const out = this.#out();
    if (!out || this.bed) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.audio.noiseBuf;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1900;
    bp.Q.value = 0.9;
    const g = ctx.createGain();
    g.gain.value = 0;
    src.connect(bp).connect(g).connect(out);
    src.start();
    this.bed = { src, g };
  }

  /** Short static burst at the radio. */
  crackle(duration = 0.6, volume = 0.35) {
    const out = this.#out();
    if (!out) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.audio.noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1500 + Math.random() * 1200;
    bp.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    for (let i = 0; i < 7; i++) g.gain.setValueAtTime(volume * (0.25 + Math.random() * 0.75), t + (i / 7) * duration);
    g.gain.linearRampToValueAtTime(0.0001, t + duration);
    src.connect(bp).connect(g).connect(out);
    src.start(t, Math.random());
    src.stop(t + duration + 0.05);
  }

  /** "...Dad?..." — the opening word of f_mara_01, filtered, clipped and gated, under static. */
  async fragment(volume = 0.9) {
    const out = this.#out();
    if (!out) return;
    const ctx = this.ctx;
    if (!this.buffer) {
      const bytes = await this.bytes;
      if (!bytes || !this.alive) return this.crackle(1.2, 0.4);
      try {
        this.buffer = await ctx.decodeAudioData(bytes.slice(0));
      } catch {
        return this.crackle(1.2, 0.4);
      }
    }
    const t = ctx.currentTime + 0.25;
    const len = Math.min(0.85, this.buffer.duration);
    const src = ctx.createBufferSource();
    src.buffer = this.buffer;
    src.playbackRate.value = 0.97;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1150;
    bp.Q.value = 2.4;
    const clip = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) curve[i] = Math.tanh(((i / 255) * 2 - 1) * 5);
    clip.curve = curve;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    // dropouts: the signal comes and goes in short chunks
    for (let k = 0; k < 9; k++) g.gain.setValueAtTime(Math.random() < 0.28 ? 0.04 : volume * (0.55 + Math.random() * 0.45), t + (k / 9) * len);
    g.gain.linearRampToValueAtTime(0.0001, t + len + 0.05);
    src.connect(bp).connect(clip).connect(g).connect(out);
    src.start(t, 0, len + 0.1);
    this.crackle(len + 0.7, 0.28);
  }

  update(dt, live) {
    if (!this.bed) return;
    // F1: loud enough to place by ear from the spawn (HRTF panner): the static is the radio's call
    const target = live ? (Math.random() < 0.12 ? 0.2 : 0.07 + Math.random() * 0.05) : 0;
    this.bed.g.gain.setTargetAtTime(target, this.ctx.currentTime, 0.03);
  }

  stop() {
    this.alive = false;
    if (this.bed) {
      try {
        this.bed.src.stop();
      } catch {
        /* already stopped */
      }
      this.bed = null;
    }
    this.panner?.disconnect();
  }
}
