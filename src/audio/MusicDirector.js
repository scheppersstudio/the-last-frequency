import { Howler } from 'howler';
import { events } from '../core/EventBus.js';
import { assets } from '../core/assets.js';

/**
 * N4 dynamic horror music (survival-horror style: the score follows the threat, not the map).
 * Owned by AudioManager (created in its constructor); plays sample-exact Web Audio loops from
 * public/assets/audio/music/loop/*.ogg (scripts/audio/loopify.mjs) on its own music bus.
 *
 *   calm     area bed only (forest / facility / tunnel / reactor)
 *   tension  + tension layer: an Echo investigating or wandering within 14 m, 'echo:search',
 *            'heartbeat:near' (level > 0.3)
 *   hunt     + hunt layer (tension pulled back): an Echo in detect / chase / attack, 'echo:alert',
 *            a QTE grab. A stinger plays on the way up ('echo:alert', first detect) and on 'qte:prompt'.
 *   down     'echo:lost' drops hunt → tension at once; 10 s without any trigger steps a level down.
 *            Fades down are slow (≈4 s), fades up fast (≈0.5 s).
 *   hidden   'hide:enter' → everything goes through a low-pass (AudioManager.setMuffle) and a slow
 *            breath repeats; 'hide:exit' clears it.
 *   boss     'boss:start' → boss track; 'boss:phase' {phase ≥ 2} → crossfade to the phase-2 track;
 *            'boss:end' → back to the area bed.
 * Events that never fire (N2 not merged yet) just leave it calm; every handler is wrapped, and if
 * the loop files are missing the director stays inactive and AudioManager's old crossfades run.
 * Emits 'music:state' {state} on every change (calm | tension | hunt | boss | boss2).
 */
const LOOP = 'assets/audio/music/loop/';
const BEDS = { forest: 'music_explore_forest', facility: 'music_explore_facility', tunnel: 'music_bed_tunnel', reactor: 'music_explore_reactor' };
/** Linear gain per layer at full level (files are levelled: beds/tension -24, hunt -21, boss -19, boss2 -18 LUFS). */
const GAIN = { bed: 0.38, tension: 0.45, hunt: 0.5, boss: 0.8, boss2: 0.84 };
const HOLD = 10; // s without a trigger before stepping down a level
const STING_GAP = 8; // s between alert stingers
const HUNT = new Set(['detect', 'chase', 'attack']);
const TENSE = new Set(['search', 'listen', 'investigate', 'stunned', 'alert']);

export class MusicDirector {
  constructor(audio) {
    this.audio = audio;
    this.game = audio.game;
    this.buffers = new Map(); // id -> AudioBuffer | Promise | null
    this.layers = new Map(); // name -> { id, src, gain }
    this.level = 0; // 0 calm, 1 tension, 2 hunt
    this.boss = 0; // 0 off, 1 boss, 2 phase two
    this.huntAt = -1e9;
    this.tenseAt = -1e9;
    this.stingAt = -1e9;
    this.hidden = false;
    this.breathT = 0;
    this.area = null;
    this.state = 'calm';
    this.now = 0;
    this.available = assets.find('assets/audio/music/loop', /\.ogg$/).length > 0;
    this.#wire();
  }

  /** True while the director owns gameplay music (AudioManager then plays no music of its own). */
  get active() {
    if (!this.available) return false;
    const g = this.game;
    if (this.audio.endingTrack || !['playing', 'paused', 'dead', 'cinematic'].includes(g.state)) return false;
    const key = g.scenes?.currentKey;
    if (!BEDS[key]) return false;
    const sc = g.scenes?.current;
    if (key === 'reactor' && sc?.engaged && sc.stage === 'nodes') return false; // the node waves keep music_finale
    return !g.endings?.active;
  }

  #wire() {
    const safe = (ev, fn) => events.on(ev, (p) => {
      try {
        fn(p ?? {});
      } catch (e) {
        console.warn(`[music] ${ev} ignored:`, e?.message);
      }
    });
    safe('echo:alert', () => this.#hunt(true));
    safe('echo:search', () => (this.tenseAt = this.now));
    safe('echo:lost', () => {
      this.huntAt = -1e9; // straight down to tension, which then fades on its own
      this.tenseAt = this.now;
    });
    safe('heartbeat:near', ({ level = 0 }) => (+level > 0.3 ? (this.tenseAt = this.now) : null));
    safe('qte:prompt', () => {
      this.#hunt(false);
      this.#sting('music_sting_qte', 0.9);
    });
    safe('qte:success', () => (this.huntAt = this.now));
    safe('hide:enter', () => this.#hide(true));
    safe('hide:exit', () => this.#hide(false));
    safe('boss:start', () => (this.boss = Math.max(this.boss, 1)));
    safe('boss:phase', ({ phase = 1 }) => (this.boss = this.boss && +phase >= 2 ? 2 : this.boss));
    safe('boss:end', () => (this.boss = 0));
    safe('scene:loading', () => {
      this.#hide(false);
      this.boss = 0;
      this.huntAt = this.tenseAt = -1e9;
    });
    safe('game:title', () => this.#stopAll(1.5));
    safe('player:died', () => this.#hide(false));
  }

  #hunt(sting) {
    const rising = this.level < 2;
    this.huntAt = this.now;
    if (sting && rising) this.#sting(Math.random() < 0.5 ? 'music_sting_alert_1' : 'music_sting_alert_2', 0.85);
  }

  update(dt) {
    this.now += dt;
    const on = this.active;
    if (!on) {
      if (this.layers.size) this.#stopAll(2);
      this.area = null;
      return;
    }
    const ctx = this.audio.context?.();
    if (!ctx || !this.audio.lowpass) return;
    if (!this.bus) {
      this.bus = ctx.createGain();
      this.bus.gain.value = 0;
      this.bus.connect(this.audio.lowpass);
    }
    const g = this.game;
    const key = g.scenes.currentKey;
    if (key !== this.area) {
      this.area = key;
      this.#ensure('bed', BEDS[key], true);
      this.#ensure('tension', 'music_layer_tension');
      this.#ensure('hunt', 'music_layer_hunt');
    }
    this.#sense();

    // level: hunt holds 10 s after its last trigger, then tension holds 10 s more
    const hunt = this.now - this.huntAt < HOLD;
    const tense = this.now - this.tenseAt < HOLD;
    this.level = hunt ? 2 : tense ? 1 : 0;
    const cut = !!g.cutscenes?.active;
    if (this.boss) {
      this.#ensure('boss', 'music_boss');
      if (this.boss === 2) this.#ensure('boss2', 'music_boss_phase2');
    }
    const want = {
      bed: cut ? 0.5 : this.boss ? 0 : this.level === 2 ? 0.7 : 1,
      tension: cut || this.boss ? 0 : this.level === 1 ? 1 : this.level === 2 ? 0.45 : 0,
      hunt: cut || this.boss ? 0 : this.level === 2 ? 1 : 0,
      boss: this.boss === 1 ? 1 : this.boss === 2 ? 0 : 0,
      boss2: this.boss === 2 ? 1 : 0,
    };
    const t = ctx.currentTime;
    for (const [name, l] of this.layers) {
      if (!l.gain) continue; // still decoding
      const v = (want[name] ?? 0) * GAIN[name];
      if (Math.abs(v - l.target) < 1e-4) continue;
      const up = v > l.target;
      l.target = v;
      l.gain.gain.cancelScheduledValues(t);
      l.gain.gain.setValueAtTime(l.gain.gain.value, t);
      l.gain.gain.setTargetAtTime(v, t, up ? (name === 'hunt' ? 0.15 : 0.5) : name === 'bed' ? 1.2 : 1.4);
    }
    // bus: master × music slider × AudioManager's duck (voice lines, pause, death)
    const a = this.audio;
    const bus = Howler.volume() * (a.mixMusic ?? 0.6) * (a.musicDuck ?? 1);
    if (Math.abs(bus - (this.busV ?? -1)) > 1e-3) {
      this.busV = bus;
      this.bus.gain.setTargetAtTime(bus, t, 0.25);
    }
    // hidden: a slow breath every few seconds
    if (this.hidden && g.state === 'playing' && (this.breathT -= dt) <= 0) {
      this.breathT = 3.2 + Math.random();
      a.play(['hide_breath_1', 'hide_breath_2'], { volume: 0.4 });
    }
    const state = this.boss ? (this.boss === 2 ? 'boss2' : 'boss') : ['calm', 'tension', 'hunt'][this.level];
    if (state !== this.state) {
      this.state = state;
      events.emit('music:state', { state });
    }
  }

  /** Threat from the enemies themselves (works before any N2 event exists). */
  #sense() {
    const g = this.game;
    if (g.state !== 'playing') return;
    const cam = g.camera.position;
    for (const e of g.enemies?.list ?? []) {
      if (e.dead || !e.feet || e.state === 'dissolve' || e.state === 'sleep' || e.kind === 'sleeper') continue;
      if (HUNT.has(e.state)) {
        if (this.now - this.huntAt > 0.5 && this.level < 2 && e.state === 'detect') this.#hunt(true);
        else this.huntAt = this.now;
      } else if (TENSE.has(e.state) || e.feet.distanceTo(cam) < 14) this.tenseAt = this.now;
    }
  }

  #hide(on) {
    if (this.hidden === on) return;
    this.hidden = on;
    this.breathT = 0.8;
    this.audio.setMuffle?.(on ? 700 : null);
  }

  /** Starts a looping layer at gain 0 (all layers share one start time, so equal-length loops stay aligned). */
  #ensure(name, id, replace = false) {
    const have = this.layers.get(name);
    if (have && have.id === id) return;
    if (have && !replace) return;
    if (have) this.#stop(name, 2.5);
    const l = { id, src: null, gain: null, target: 0 };
    this.layers.set(name, l);
    this.#buffer(id).then((buf) => {
      if (!buf || this.layers.get(name) !== l) return;
      const ctx = this.audio.context();
      l.gain = ctx.createGain();
      l.gain.gain.value = 0;
      l.gain.connect(this.bus);
      l.src = ctx.createBufferSource();
      l.src.buffer = buf;
      l.src.loop = true;
      l.src.connect(l.gain);
      this.origin ??= ctx.currentTime;
      // keep layers in phase: start at the shared timeline's position
      l.src.start(ctx.currentTime, (ctx.currentTime - this.origin) % buf.duration);
      l.target = -1; // let update() schedule the first fade
      this.audio.log?.note(id, 'music', true, GAIN[name]);
    });
  }

  #stop(name, fade = 2) {
    const l = this.layers.get(name);
    this.layers.delete(name);
    if (!l?.src) return;
    const ctx = this.audio.context();
    const t = ctx.currentTime;
    l.gain.gain.cancelScheduledValues(t);
    l.gain.gain.setValueAtTime(l.gain.gain.value, t);
    l.gain.gain.setTargetAtTime(0, t, fade / 4);
    l.src.stop(t + fade + 0.2);
  }

  #stopAll(fade) {
    for (const name of [...this.layers.keys()]) this.#stop(name, fade);
    this.origin = null;
    this.area = null;
  }

  #sting(id, volume) {
    const qte = id === 'music_sting_qte';
    const last = qte ? this.qteStingAt ?? -1e9 : this.stingAt;
    if (this.now - last < (qte ? 1.5 : STING_GAP) || !this.bus) return;
    if (qte) this.qteStingAt = this.now;
    else this.stingAt = this.now;
    const h = this.audio.get?.(id);
    if (!h) return;
    // stingers ride the music slider, not the SFX one
    const sid = h.play();
    h.volume(volume * (this.audio.mixMusic ?? 0.6) * 1.6, sid);
    this.audio.log?.note(id, 'music', true, volume);
    events.emit('music:sting', { id });
  }

  /** Decoded loop buffer (cached); the .ogg from loopify, else the source mp3, else null. */
  #buffer(id) {
    if (this.buffers.has(id)) return Promise.resolve(this.buffers.get(id));
    const path = assets.first(`${LOOP}${id}.ogg`, `assets/audio/music/${id}.mp3`);
    if (!path) return Promise.resolve(null);
    const p = fetch(assets.url(path))
      .then((r) => r.arrayBuffer())
      .then((b) => this.audio.context().decodeAudioData(b))
      .catch((e) => (console.warn('[music]', id, e?.message), null))
      .then((buf) => (this.buffers.set(id, buf), buf));
    this.buffers.set(id, p);
    return p;
  }
}
