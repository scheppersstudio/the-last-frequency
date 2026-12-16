import { DIALOGUE } from '../data/dialogue.js';

/** Seconds of silence before a clip's voice starts (so a one-shot SFX can lead in). */
const PRE_DELAY = { f_mara_01: 1.0 };
/** Lines that come out of a hologram / the core: a soft echo on top of the clean voice. */
const ETHEREAL = new Set(['r_mara_08', 'endB_mara', 'lost_01']);

let shaperCurve = null;
function curve() {
  if (!shaperCurve) {
    shaperCurve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) {
      const x = (i / 1023) * 2 - 1;
      shaperCurve[i] = Math.tanh(x * 3) / Math.tanh(3); // light distortion
    }
  }
  return shaperCurve;
}

/**
 * Howl-compatible voice-over clip played through our own Web Audio graph (DialogueSystem needs
 * play() / stop(id) / duration() / state() / once('load')). Lines with radio:true get the radio
 * effect IN CODE: band-pass 380-3200 Hz, light distortion, a flickering static bed and a squelch
 * click before/after ("clear" lines are cleaner). UNKNOWN is layered with two detuned copies.
 */
export class VoiceClip {
  constructor(manager, name, url) {
    this.mgr = manager;
    this.id = name.replace(/^vo\//, '');
    this.meta = DIALOGUE[this.id] ?? {};
    this.radio = !!this.meta.radio;
    this.pre = PRE_DELAY[this.id] ?? 0;
    this.buffer = null;
    this.failed = false;
    this.loadCbs = [];
    this.live = new Map();
    this.nextId = 1;
    this.bytes = fetch(url).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
  }

  state() {
    return this.buffer ? 'loaded' : 'loading';
  }

  once(event, fn) {
    if (event === 'load') this.loadCbs.push(fn);
  }

  duration() {
    return this.buffer ? this.buffer.duration + this.pre + (this.radio ? 0.12 : 0) : 0;
  }

  play() {
    this.mgr?.log?.note(`vo/${this.id}`, 'vo', true, this.mgr.mixVoice);
    const id = this.nextId++;
    this.live.set(id, { stopped: false, nodes: [], timer: 0 });
    this.#start(id);
    return id;
  }

  stop(id) {
    const l = this.live.get(id);
    if (!l) return;
    l.stopped = true;
    clearTimeout(l.timer);
    for (const n of l.nodes) {
      try {
        n.stop?.();
      } catch {
        /* already stopped */
      }
    }
    this.live.delete(id);
  }

  async #decode(ctx) {
    if (this.buffer || this.failed) return;
    const bytes = await this.bytes;
    if (!bytes) {
      this.failed = true;
      return;
    }
    try {
      this.buffer = await ctx.decodeAudioData(bytes.slice(0));
    } catch {
      this.failed = true;
      return;
    }
    for (const f of this.loadCbs.splice(0)) f();
  }

  async #start(id) {
    const mgr = this.mgr;
    const ctx = mgr.context();
    if (!ctx) return;
    await this.#decode(ctx);
    const l = this.live.get(id);
    if (!l || l.stopped || !this.buffer) return;
    const out = mgr.voiceOut();
    const t0 = ctx.currentTime + 0.03 + this.pre;
    const dur = this.buffer.duration;
    const clear = !!this.meta.clear;
    const layered = this.meta.speaker === 'UNKNOWN';

    const make = (detune, gain, delay) => {
      const src = ctx.createBufferSource();
      src.buffer = this.buffer;
      src.detune.value = detune;
      const g = ctx.createGain();
      g.gain.value = gain;
      const d = ctx.createDelay(0.5);
      d.delayTime.value = delay;
      src.connect(d).connect(g);
      src.start(t0);
      l.nodes.push(src);
      return g;
    };

    // dry voice (+ layered copies for UNKNOWN)
    const bus = ctx.createGain();
    make(0, 1, 0).connect(bus);
    if (layered) {
      make(-500, 0.55, 0.035).connect(bus);
      make(380, 0.35, 0.07).connect(bus);
    }
    if (ETHEREAL.has(this.id)) {
      const echo = ctx.createDelay(0.6);
      echo.delayTime.value = 0.16;
      const fb = ctx.createGain();
      fb.gain.value = 0.35;
      const wet = ctx.createGain();
      wet.gain.value = 0.3;
      bus.connect(echo);
      echo.connect(fb).connect(echo);
      echo.connect(wet).connect(bus);
    }

    if (this.radio) {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = clear ? 260 : 380;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = clear ? 4600 : 3200;
      const mid = ctx.createBiquadFilter();
      mid.type = 'peaking';
      mid.frequency.value = 1700;
      mid.gain.value = 4;
      const shaper = ctx.createWaveShaper();
      shaper.curve = curve();
      const mixIn = ctx.createGain();
      mixIn.gain.value = clear ? 1.05 : 1.25;
      bus.connect(hp).connect(mid).connect(shaper).connect(lp).connect(mixIn).connect(out);
      // static bed under the voice (flickering level)
      if (mgr.noiseBuf) {
        const n = ctx.createBufferSource();
        n.buffer = mgr.noiseBuf;
        n.loop = true;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1800;
        bp.Q.value = 0.8;
        const ng = ctx.createGain();
        const level = clear ? 0.012 : 0.035;
        ng.gain.setValueAtTime(0, t0 - 0.02);
        for (let t = 0; t < dur; t += 0.09) ng.gain.setValueAtTime(level * (0.4 + Math.random() * 0.9), t0 + t);
        ng.gain.setValueAtTime(0, t0 + dur + 0.1);
        n.connect(bp).connect(ng).connect(out);
        n.start(t0 - 0.02, Math.random());
        n.stop(t0 + dur + 0.15);
        l.nodes.push(n);
      }
      if (this.id !== 'f_mara_01') mgr.play('radio_squelch', { volume: 0.55 });
      l.timer = setTimeout(() => mgr.play('radio_squelch', { volume: 0.4, rate: 1.35 }), (this.pre + dur) * 1000 + 60);
    } else {
      bus.connect(out);
    }
    if (this.id === 'f_mara_01') mgr.play('radio_switch_on', { volume: 0.85 });
    const first = l.nodes[0];
    first.onended = () => this.live.delete(id);
  }
}
