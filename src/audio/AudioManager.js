import { Howl, Howler } from 'howler';
import * as THREE from 'three';
import { AudioSystem } from '../systems/AudioSystem.js';
import { VoiceClip } from './VoiceClip.js';
import { SOUNDS } from './sounds.js';
import { assets } from '../core/assets.js';
import { events } from '../core/EventBus.js';
import { AudioLog } from './AudioLog.js';
import { Footsteps } from './Footsteps.js';
import { AmbientLife } from './AmbientLife.js';
import { AUDIO_EVENTS } from './events.js';
import { MusicDirector } from './MusicDirector.js';

const _p = new THREE.Vector3();
const _f = new THREE.Vector3();
const pick = (v) => (Array.isArray(v) ? v[(Math.random() * v.length) | 0] : v);
const jitter = (r = 0.06) => 1 + (Math.random() * 2 - 1) * r;

/** Music: which track, base volume. The explore layer sits quietly under the ambience. */
const EXPLORE = { forest: 'music_explore_forest', facility: 'music_explore_facility', reactor: 'music_explore_reactor' };
/** Per-track trims (the generated tracks range from -14.5 to -28 dB mean; forest explore is the reference). */
const TRIM = { music_explore_facility: 0.5, music_tension: 0.6, music_finale: 0.45, music_boss: 0.5 };
const BASE = { music_menu: 1.0, music_tension: 0.6, music_finale: 0.65, music_boss: 0.7, music_ending_a: 0.7, music_ending_b: 0.7, explore: 0.38 };

/** Enemy sound sets per kind (Enemy.kind). Brute / Crawler / boss are planned: the files already exist. */
const KINDS = {
  echo: { alert: ['echo_alert_1', 'echo_alert_2'], strike: 'echo_attack_swipe', dissolve: 'echo_dissolve', loop: 'echo_murmur_loop', loopVol: 0.4, step: 'echo_step_1', stride: 1.2, stepVol: 0.45, hit: 'echo_hit_static' },
  listener: { alert: 'listener_roar', strike: 'listener_slam', dissolve: 'listener_dissolve', loop: 'listener_breath_loop', loopVol: 0.8, step: ['listener_step_1', 'listener_step_2'], stride: 1.9, stepVol: 0.9, hit: 'listener_hit_groan', ref: 4 },
  brute: { alert: 'brute_roar', strike: 'brute_smash', dissolve: 'echo_dissolve', dissolveRate: 0.7, step: 'brute_step', stride: 1.8, stepVol: 0.8, ref: 4 },
  crawler: { alert: 'crawler_screech', strike: 'crawler_leap', dissolve: 'echo_dissolve', dissolveRate: 1.3, loop: 'crawler_skitter_loop', loopVol: 0.5, ref: 2 },
  boss: { alert: 'boss_roar', strike: 'boss_slam', dissolve: 'boss_death', step: 'boss_step_heavy', stride: 2.4, stepVol: 1, hit: 'boss_stagger', ref: 8 },
};

/** game.mark(name) milestones that make a sound: name | RegExp -> [sound, {at: seconds delay, volume}...] */
const MARKS = [
  ['hatch', [['hatch_open', { volume: 0.9 }]]],
  ['radio_pickup', [['radio_pickup', { volume: 0.7 }]]],
  ['emitter_pickup', [['emitter_case_open', { volume: 0.7 }]]],
  [/^cell_\d+$/, [['pickup_cell', { volume: 0.7 }]]],
  ['power', [['power_on', { volume: 0.8 }], ['lab_door_open', { volume: 0.7, at: 0.5 }]]],
  ['card', [['keycard_ok', { volume: 0.7 }]]],
  ['door_open', [['security_door_open', { volume: 0.85 }]]],
  ['lost', [['hologram_appear', { volume: 0.7 }]]],
  ['mara_holo', [['hologram_appear', { volume: 0.7 }]]],
  ['elevator', [['elevator_ride', { volume: 0.8 }]]],
  [/^node_[A-Z0-9]+$/, [['node_locked', { volume: 0.8 }]]],
  ['converge', [['core_converge', { volume: 0.95 }], ['barrier_drop', { volume: 0.6, at: 1.4 }]]],
  ['radio_silent', [['radio_power_down', { volume: 0.7 }]]],
  ['scanner_unlocked', [['scanner_ping_found', { volume: 0.45 }]]],
  ['echo_defeated', [['radio_squelch', { volume: 0.35, at: 0.6 }]]],
];

/**
 * Planned-feature events (the next prompt only has to emit these):
 *   events.emit('boss:intro' | 'boss:roar' | 'boss:slam' | 'boss:shockwave' | 'boss:weakpoint' | 'boss:stagger' | 'boss:death', { position? })
 *   events.emit('boss:start') / ('boss:end') -> boss music on / victory sting
 *   events.emit('cannon:equip' | 'cannon:fire' | 'cannon:vent'), ('cannon:charge', { state: 'start' | 'update' | 'stop', level: 0..1 })
 *   events.emit('enemy:emerge', { position }) (Echo clawing out of the ground)
 *   events.emit('tube:crack' | 'tube:shatter' | 'sleeper:wake', { position })
 *   events.emit('tunnel:rockfall' | 'tunnel:creak', { position? })
 *   enemy kinds 'brute' | 'crawler' | 'boss' (Enemy.kind) get their sound sets automatically.
 */
/** N1: listening clicks per enemy state: [min, max] seconds between clicks. */
const LISTEN = { search: [1.4, 2.6], listen: [1.4, 2.6], idle: [4, 8], patrol: [4, 8] };
/** Voice-over ducking: ambience bed and music gain while a line plays (−6 dB / −8.4 dB). */
const VOICE_DUCK = { amb: 0.5, music: 0.38 };
/** Scene ambience the scene file does not name itself: the tunnel reuses facility_hum, it has its own bed. */
const AMB_FOR_SCENE = { tunnel: 'tunnel_ambience' };

/** Names the game asks for that are served by another file. */
const ALIAS = { signal_lock: 'puzzle_solved' };

const PLANNED = {
  'boss:roar': ['boss_roar', { volume: 1, shake: 0.4 }],
  'boss:intro': ['boss_roar', { volume: 1 }],
  'boss:slam': ['boss_slam', { volume: 1 }],
  'boss:shockwave': ['boss_shockwave', { volume: 0.9 }],
  'boss:weakpoint': ['boss_weakpoint_crack', { volume: 0.9 }],
  'boss:stagger': ['boss_stagger', { volume: 0.9 }],
  'boss:death': ['boss_death', { volume: 1 }],
  'cannon:equip': ['cannon_equip', { volume: 0.8 }],
  'cannon:fire': ['cannon_fire_heavy', { volume: 1 }],
  'cannon:vent': ['cannon_vent', { volume: 0.7 }],
  'tube:crack': ['tube_crack', { volume: 0.8 }],
  'tube:shatter': ['tube_shatter', { volume: 1 }],
  'sleeper:wake': ['sleeper_wake_gasp', { volume: 0.8 }],
  'tunnel:rockfall': ['tunnel_rockfall', { volume: 0.9 }],
  'tunnel:creak': ['tunnel_creak', { volume: 0.7 }],
  'endB:growl': ['endB_growl', { volume: 0.95 }], // C4: the thing under the grate
  'endB:sting': ['endB_sting', { volume: 1 }], // C4: world-ending hit as the great eye opens
};

/**
 * Audio director. Extends AudioSystem (procedural radio/static sounds + Howler helpers) with:
 * file-based SFX/ambience/music/voice (assets/audio/{sfx,amb,music,vo}), music crossfades per
 * scene/state (menu, explore ↔ combat, finale, boss, endings), 3D positional enemy sounds,
 * the radio voice effect for radio:true lines (VoiceClip), low-health heartbeat and the
 * master / music / SFX / voice sliders. Everything is driven by the events bus.
 */
export class AudioManager extends AudioSystem {
  constructor(game) {
    super();
    this.game = game;
    this.log = import.meta.env.DEV || game.smoke ? (window.__audioLog = new AudioLog()) : null;
    const s = game.settings;
    this.mixMusic = s.musicVolume ?? 0.6;
    this.mixVoice = s.voiceVolume ?? 1;
    this.mixSfx = s.sfxVolume ?? 1;
    this.clips = new Map();
    this.sounds3d = new Map();
    this.tracks = new Map(); // enemy -> { loop, stepT }
    this.music = null; // { name, howl, base }
    this.musicDuck = 1;
    this.combat = 0;
    this.boss = false;
    this.endingTrack = null;
    this.timers = new Set();
    this.heart = null;
    this.musicTick = 0;
    this.hurtFlip = 0;
    this.unlocked = false;
    this.charge = null;
    this.lastTune = null;
    this.tuneAt = 0;
    Howler.autoSuspend = false; // procedural loops (hood radio, scanner hum) run outside Howler
    this.steps = new Footsteps(this);
    this.life = new AmbientLife(this);
    this.director = new MusicDirector(this); // N4: layered gameplay music (calm / tension / hunt / boss)
    this.#wire();
    this.#wireFocus();
    this.#wireUi();
    setTimeout(() => this.#preload(), 1200);
  }

  // --- mix: ducking + limiter (14S) -------------------------------------------------------------
  // AudioSystem sets `this.duck` for the scanner (0.25); voice lines add their own duck on top, so
  // every place that writes ambienceVolume * duck keeps voices above the bed.
  get duck() {
    return (this.scanDuck ?? 1) * (this.voiceDuck ?? 1);
  }

  set duck(v) {
    this.scanDuck = v;
  }

  /** Voice line playing: ambience -6 dB, music -8.4 dB (see update). Fades fast down, slow back up. */
  #updateVoiceDuck(talking) {
    const want = talking ? VOICE_DUCK.amb : 1;
    if (want === (this.voiceDuck ?? 1)) return;
    const down = want < (this.voiceDuck ?? 1);
    this.voiceDuck = want;
    if (this.ambience) this.ambience.fade(this.ambience.volume(), this.ambienceVolume * this.duck, down ? 300 : 1200);
  }

  /**
   * Brick-wall limiter at the end of the chain (low-pass → limiter → speakers): many sounds at once
   * (boss fight, waves) or a hot file can no longer clip. Inserted once the shared context exists.
   */
  #ensureLimiter() {
    if (this.limiter || !this.ctx || !this.lowpass) return;
    const c = this.ctx;
    // N4: a second low-pass for hiding (MusicDirector → setMuffle), after the pause/damage one
    const muffle = c.createBiquadFilter();
    muffle.type = 'lowpass';
    muffle.frequency.value = 20000;
    muffle.Q.value = 0.9;
    const lim = c.createDynamicsCompressor();
    lim.threshold.value = -3;
    lim.knee.value = 0;
    lim.ratio.value = 20;
    lim.attack.value = 0.002;
    lim.release.value = 0.12;
    try {
      this.lowpass.disconnect();
      this.lowpass.connect(muffle);
      muffle.connect(lim);
      lim.connect(c.destination);
      this.limiter = lim;
      this.hideFilter = muffle;
    } catch {
      this.lowpass.connect(c.destination);
    }
  }

  /** N4: muffles everything (hz, e.g. 700 while hidden) or clears it (null). */
  setMuffle(hz) {
    const f = this.hideFilter?.frequency;
    if (!f) return;
    const t = this.ctx.currentTime;
    f.cancelScheduledValues(t);
    f.setValueAtTime(f.value, t);
    f.setTargetAtTime(hz ?? 20000, t, hz ? 0.12 : 0.35);
  }

  // --- volumes ---------------------------------------------------------------------------------
  setMix(key, v) {
    if (key === 'musicVolume') this.mixMusic = v;
    else if (key === 'voiceVolume') {
      this.mixVoice = v;
      if (this.voiceGain) this.voiceGain.gain.value = Howler.volume() * v;
    } else if (key === 'sfxVolume') {
      this.mixSfx = v;
      if (this.out) this.out.gain.value = Howler.volume() * v;
      this.ambienceVolume = (this.ambRaw ?? 0.5) * v;
      if (this.ambience) this.ambience.volume(this.ambienceVolume * this.duck);
    }
    this.#applyMusicVolume();
  }

  setMasterVolume(v) {
    super.setMasterVolume(v);
    if (this.voiceGain) this.voiceGain.gain.value = v * this.mixVoice;
  }

  /** Output bus for voice clips (master × voice slider, through the shared damage low-pass). */
  voiceOut() {
    const ctx = this.context();
    if (!this.voiceGain) {
      this.voiceGain = ctx.createGain();
      this.voiceGain.connect(this.lowpass);
    }
    this.voiceGain.gain.value = Howler.volume() * this.mixVoice;
    return this.voiceGain;
  }

  setAmbience(name, volume = 0.5) {
    if (name && name !== this.ambienceName) this.log?.note(name, 'amb', !!this.get(name, { loop: true, volume: 0 }), volume * this.mixSfx);
    this.ambRaw = volume;
    super.setAmbience(name, volume * this.mixSfx);
  }

  // --- voice ----------------------------------------------------------------------------------
  voice(name) {
    if (this.clips.has(name)) return this.clips.get(name);
    const file = assets.find('assets/audio', new RegExp(`^${name}\\.(mp3|ogg|wav|m4a)$`, 'i'))[0];
    const clip = file ? new VoiceClip(this, name, assets.url(file)) : null;
    this.clips.set(name, clip);
    if (!clip) this.log?.note(name, 'vo', false);
    return clip;
  }

  // --- helpers -------------------------------------------------------------------------------
  has(name) {
    return !!assets.find('assets/audio', new RegExp(`^(?:sfx|amb|music)/${name}\\.`, 'i'))[0];
  }

  /** Random variant + small rate jitter. */
  play(name, opts = {}) {
    let n = pick(name);
    if (ALIAS[n] && !this.has(n)) n = ALIAS[n];
    this.log?.note(n, 'sfx', !!this.get(n), (opts.volume ?? 1) * this.mixSfx);
    return super.play(n, { ...opts, rate: (opts.rate ?? 1) * (opts.jitter === false ? 1 : jitter(0.03)) });
  }

  /** Player steps play in Footsteps (bob-synced, surface detection, alternating feet); the base class hook is muted. */
  footstep() {}

  /** First user gesture (CLICK TO START): resume the shared AudioContext, then the menu music starts. */
  unlock() {
    this.unlocked = true;
    const ctx = this.context();
    if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
    this.musicTick = 0;
  }

  #get3d(name) {
    if (this.sounds3d.has(name)) return this.sounds3d.get(name);
    const file = assets.find('assets/audio', new RegExp(`^(?:sfx/)?${name}\\.(mp3|ogg|wav)$`, 'i'))[0];
    const h = file ? new Howl({ src: [assets.url(file)] }) : null;
    this.sounds3d.set(name, h);
    return h;
  }

  /** Positional one-shot (or loop) at a world position. Returns { h, id } or null. */
  play3d(name, position, { volume = 1, rate = 1, loop = false, ref = 2.5, max = 45 } = {}) {
    const n = pick(name);
    const h = this.#get3d(n);
    this.log?.note(n, '3d', !!h, volume * this.mixSfx);
    if (!h || !position) return null;
    const id = h.play();
    h.volume(volume * this.mixSfx, id);
    h.rate(rate * jitter(0.04), id);
    h.loop(loop, id);
    h.pos(position.x, position.y, position.z, id);
    h.pannerAttr({ panningModel: 'HRTF', distanceModel: 'inverse', refDistance: ref, maxDistance: max, rolloffFactor: 1.5 }, id);
    return { h, id, volume };
  }

  later(seconds, fn) {
    const t = setTimeout(() => {
      this.timers.delete(t);
      fn();
    }, seconds * 1000);
    this.timers.add(t);
  }

  #preload() {
    const names = SOUNDS.filter((s) => !s.planned && s.folder === 'sfx').map((s) => s.id);
    names.push(...assets.find('assets/audio', /^vo\//).map((p) => p.replace(/^assets\/audio\//, '').replace(/\.\w+$/, '')));
    let i = 0;
    const step = () => {
      for (let k = 0; k < 6 && i < names.length; k++, i++) {
        const n = names[i];
        if (n.startsWith('vo/')) this.voice(n);
        else this.get(n);
      }
      if (i < names.length) setTimeout(step, 350);
    };
    step();
  }

  // --- procedural calls that now have real samples ------------------------------------------------
  zap() {
    if (this.has('emitter_fire_1')) {
      this.play(['emitter_fire_1', 'emitter_fire_2'], { volume: 0.75 });
      this.staticBurst(0.1, 0.05, 4500);
    } else super.zap();
  }

  screech(volume = 0.12) {
    if (this.has('echo_alert_1')) return; // positional alert plays from enemy:state instead
    super.screech(volume);
  }

  staticBurst(duration, volume = 0.25, freq) {
    this.log?.note('synth:static', 'synth', true, volume);
    super.staticBurst(duration, volume, freq);
  }

  rumble(duration, volume = 0.35) {
    this.log?.note('synth:rumble', 'synth', true, volume);
    super.rumble(duration, volume);
  }

  beep(freq = 1400, duration = 0.05, volume = 0.12) {
    this.log?.note('synth:beep', 'synth', true, volume);
    // beeps replaced by samples (their marks/events play the file)
    const replaced = (freq === 1500 && this.has('keycard_ok')) || (freq === 660 && this.has('elevator_ride')) || (freq === 1800 && this.has('pickup_cell'))
      || (freq === 240 && this.has('access_denied') && (this.play('access_denied', { volume: 0.6 }), true))
      || (freq === 1200 && duration === 0.08 && this.has('pickup_cell') && (this.play('pickup_cell', { volume: 0.7 }), true))
      || ((freq === 880 || freq === 1320 || freq === 1760) && duration === 0.18 && this.has('puzzle_solved'));
    if (!replaced) super.beep(freq, duration, volume);
  }

  // --- music ---------------------------------------------------------------------------------
  setMusic(name, base = 0.5, fade = 2.2) {
    base *= TRIM[name] ?? 1;
    if (this.music?.name === name) {
      this.music.base = base;
      return;
    }
    const old = this.music;
    if (old) {
      old.howl.fade(old.howl.volume(), 0, fade * 1000);
      setTimeout(() => this.music?.howl !== old.howl && old.howl.stop(), fade * 1000 + 80);
    }
    this.music = null;
    if (!name) return;
    const h = this.get(name, { loop: true, volume: 0 });
    this.log?.note(name, 'music', !!h, base * this.mixMusic);
    if (!h) return;
    if (!h.playing()) h.play();
    this.music = { name, howl: h, base };
    h.fade(h.volume(), base * this.mixMusic * this.musicDuck, fade * 1000);
  }

  #applyMusicVolume(fade = 400) {
    if (!this.music) return;
    const h = this.music.howl;
    h.fade(h.volume(), this.music.base * this.mixMusic * this.musicDuck, fade);
  }

  #wantMusic() {
    const g = this.game;
    if (this.endingTrack) return [this.endingTrack, BASE[this.endingTrack] ?? 0.7, 3];
    if (g.state === 'loading') return [null, 0, 1]; // CLICK TO START: silent until the gesture
    if (g.state === 'title') return ['music_menu', BASE.music_menu, 2.5];
    if (this.director?.active) return [null, 0, 2]; // N4: the MusicDirector's layers play instead
    if (this.boss) return ['music_boss', BASE.music_boss, 1.2];
    const key = g.scenes?.currentKey;
    const sc = g.scenes?.current;
    if (key === 'reactor' && sc?.engaged && sc.stage === 'nodes') return ['music_finale', BASE.music_finale, 2];
    if (this.combat > 0) return ['music_tension', BASE.music_tension, 1.0];
    const ex = EXPLORE[key] ?? (key === 'epilogue' ? null : EXPLORE.facility);
    return [ex, BASE.explore, 3];
  }

  // --- frame update (called by Game) ---------------------------------------------------------------------
  update(dt) {
    const g = this.game;
    const cam = g.camera;
    cam.getWorldPosition(_p);
    cam.getWorldDirection(_f);
    Howler.pos(_p.x, _p.y, _p.z);
    Howler.orientation(_f.x, _f.y, _f.z, 0, 1, 0);

    // combat music: any enemy hunting for ~5 s after the last alert
    const hunting = (g.enemies?.list ?? []).some((e) => !e.dead && (e.state === 'detect' || e.state === 'chase' || e.state === 'attack' || e.state === 'search'));
    this.combat = hunting ? 5 : Math.max(0, this.combat - dt);

    // music ducks under voice lines, pause and death; the ambience bed ducks under voice too
    const talking = !!g.dialogue?.current;
    this.#ensureLimiter();
    this.#updateVoiceDuck(talking);
    const duck = (g.state === 'paused' ? 0.35 : g.state === 'dead' ? 0.2 : 1) * (talking ? VOICE_DUCK.music : 1);
    if (duck !== this.musicDuck) {
      const down = duck < this.musicDuck;
      this.musicDuck = duck;
      this.#applyMusicVolume(down ? 350 : 1400);
    }
    if ((this.musicTick -= dt) <= 0) {
      this.musicTick = 0.3;
      const [name, base, fade] = this.#wantMusic();
      if (name !== (this.music?.name ?? null) || (this.music && this.music.base !== base * (TRIM[name] ?? 1))) this.setMusic(name, base, fade);
    }
    this.#updateEnemies(dt);
    this.#updateHeartbeat();
    this.#updateNearHeart(dt);
    this.life.update(dt);
    this.#updateTuning();
    try {
      this.director.update(dt);
    } catch (e) {
      console.warn('[music] director:', e?.message);
    }
  }

  /** Dial ticks while a frequency puzzle is open (FrequencyPuzzle.freq, 0.1 MHz steps). */
  #updateTuning() {
    const m = this.game.modal;
    const f = m && !m.solved && typeof m.freq === 'number' ? Math.round(m.freq * 10) : null;
    if (f !== null && this.lastTune !== null && f !== this.lastTune && performance.now() - this.tuneAt > 35) {
      this.tuneAt = performance.now();
      this.beep(2300 + (f % 7) * 40, 0.012, 0.035);
    }
    this.lastTune = f;
  }

  #updateEnemies(dt) {
    const list = this.game.enemies?.list ?? [];
    for (const e of list) {
      const k = KINDS[e.kind] ?? KINDS.echo;
      let t = this.tracks.get(e);
      if (!t) this.tracks.set(e, (t = { loop: null, stepT: 0 }));
      const active = !e.dead && e.state !== 'dissolve' && this.game.state === 'playing';
      const pos = e.feet;
      if (k.loop && active) {
        if (!t.loop) {
          const r = this.play3d(k.loop, pos, { volume: k.loopVol, loop: true, ref: k.ref ?? 2.5, max: 30 });
          if (r) t.loop = r;
        } else {
          t.loop.h.pos(pos.x, pos.y + 1, pos.z, t.loop.id);
          if (k === KINDS.crawler) t.loop.h.rate(0.8 + Math.min(1.2, e.speed * 0.3), t.loop.id);
        }
      } else if (t.loop) {
        t.loop.h.fade(t.loop.h.volume(t.loop.id), 0, 300, t.loop.id);
        const { h, id } = t.loop;
        setTimeout(() => h.stop(id), 350);
        t.loop = null;
      }
      // N1: Echoes listen with clicks (searching: often; idle / patrol: now and then), within 25 m
      if (active && LISTEN[e.state] && e.kind !== 'boss') {
        if ((t.clickT = (t.clickT ?? 1 + Math.random() * 2) - dt) <= 0) {
          const [a, b] = LISTEN[e.state];
          t.clickT = a + Math.random() * (b - a);
          const near = pos && pos.distanceTo(_p) < 25;
          if (near && performance.now() - (this.searchAt ?? 0) > 1200) {
            this.play3d(['echo_click_1', 'echo_click_2', 'echo_click_3'], pos, { volume: e.state === 'search' ? 0.75 : 0.5, rate: e.kind === 'listener' ? 0.7 : 1, ref: 2.5, max: 30 });
          }
        }
      }
      if (k.step && active && e.state !== 'stunned' && e.speed > 0.5) {
        t.stepT += dt * e.speed;
        if (t.stepT >= k.stride) {
          t.stepT = 0;
          this.play3d(k.step, pos, { volume: k.stepVol, rate: e.kind === 'boss' ? 0.9 : 1, ref: k.ref ?? 2.5 });
        }
      }
    }
    for (const [e, t] of this.tracks) {
      if (list.includes(e)) continue;
      if (t.loop) t.loop.h.stop(t.loop.id);
      this.tracks.delete(e);
    }
  }

  /** N1: a heartbeat that rises as the nearest active enemy closes in (14 m -> 3 m); 'heartbeat:near' can push it higher. */
  #updateNearHeart(dt) {
    const g = this.game;
    let d = Infinity;
    if (g.state === 'playing') {
      for (const e of g.enemies?.list ?? []) {
        if (e.dead || !e.feet || e.state === 'dissolve' || e.state === 'sleep' || e.state === 'emerge') continue;
        d = Math.min(d, e.feet.distanceTo(_p));
      }
    }
    let level = Math.max(0, Math.min(1, (14 - d) / 11));
    if (this.heartNear) {
      this.heartNear.t -= dt;
      if (this.heartNear.t <= 0 || g.state !== 'playing') this.heartNear = null;
      else level = Math.max(level, this.heartNear.level);
    }
    if (level > 0.02 && !this.nearHeart) {
      const h = this.get('heartbeat_near_loop', { loop: true, volume: 0 });
      if (h) {
        this.log?.note('heartbeat_near_loop', 'sfx', true, this.mixSfx);
        this.nearHeart = { h, id: h.play(), v: 0 };
      }
    }
    const n = this.nearHeart;
    if (!n) return;
    const want = level * 0.85 * (this.heart ? 0.5 : 1); // under the low-health heartbeat when both run
    n.v += (want - n.v) * Math.min(1, dt * 3);
    n.h.volume(n.v * this.mixSfx, n.id);
    n.h.rate(0.85 + level * 0.55, n.id);
    if (level <= 0.02 && n.v < 0.01) {
      n.h.stop(n.id);
      this.nearHeart = null;
    }
  }

  #updateHeartbeat() {
    const hp = this.game.health;
    const ratio = hp ? hp.hp / hp.max : 1;
    const want = this.game.state === 'playing' && !hp?.dead && ratio < 0.35;
    if (want && !this.heart) {
      const h = this.get('heartbeat_low_loop', { loop: true, volume: 0 });
      this.log?.note('heartbeat_low_loop', 'sfx', !!h, this.mixSfx);
      if (h) {
        const id = h.play();
        this.heart = { h, id };
      }
    }
    if (this.heart) {
      const { h, id } = this.heart;
      if (want) {
        const k = 1 - ratio / 0.35;
        h.rate(0.9 + k * 0.55, id);
        h.volume((0.35 + k * 0.5) * this.mixSfx, id);
      } else if (!this.heartStopping) {
        this.heartStopping = true;
        h.fade(h.volume(id), 0, 500, id);
        setTimeout(() => {
          h.stop(id);
          if (this.heart?.id === id) this.heart = null;
          this.heartStopping = false;
        }, 550);
      }
    }
  }

  // --- event wiring ---------------------------------------------------------------------------------
  #wire() {
    const on = (e, fn) => events.on(e, fn);
    on('scene:loading', () => this.#gunPulse(null));
    on('scene:loaded', ({ key }) => {
      const amb = AMB_FOR_SCENE[key];
      if (amb && this.get(amb)) this.setAmbience(amb, this.ambRaw ?? 0.5);
    });
    const g = this.game;
    on('scanner:toggle', ({ active }) => this.play(active ? 'scanner_on' : 'scanner_off', { volume: 0.5 }));
    on('scanner:marking', () => this.play('scanner_ping_found', { volume: 0.55 }));
    on('player:damaged', () => this.play(['player_hurt_1', 'player_hurt_2'][this.hurtFlip++ % 2], { volume: 0.8 }));
    on('player:died', () => {
      this.play('signal_lost_sting', { volume: 0.9 });
      this.setInterference(0);
    });
    on('game:over', () => this.later(1.4, () => this.voice('vo/ui_elias_gameover')?.play()));
    on('game:new', () => this.play('ui_start_game', { volume: 0.6 }));
    on('game:title', () => {
      this.endingTrack = null;
      this.boss = false;
      for (const t of this.timers) clearTimeout(t);
      this.timers.clear();
    });
    on('game:pause', () => this.musicTick = 0);
    on('viewmodel:equip', () => this.play('equip_swap', { volume: 0.45 }));
    // (puzzle:lock: FrequencyPuzzle plays 'signal_lock' itself -> ALIAS puzzle_solved)
    on('objective:set', () => this.later(0.25, () => this.play('ui_objective', { volume: 0.42 })));
    on('echo_first_encounter', ({ position }) => this.play3d('echo_emerge_ground', position, { volume: 0.75, ref: 5, max: 60 }));
    on('game:pause', () => this.#muffleWorld(true));
    on('game:resume', () => this.#muffleWorld(false));
    on('dialogue:line', (l) => l?.radio && !l.id && this.staticBurst(0.12, 0.05, 2600)); // text-only radio line
    on('mark', ({ name }) => {
      for (const [m, sounds] of MARKS) {
        if (typeof m === 'string' ? m !== name : !m.test(name)) continue;
        for (const [s, o] of sounds) {
          const run = () => this.play(s, { volume: o.volume ?? 1 });
          o.at ? this.later(o.at, run) : run();
        }
      }
    });
    on('ending:reached', ({ id }) => {
      if (id === 'A') {
        this.play('ending_a_surge', { volume: 0.8 });
        this.later(6.8, () => (this.endingTrack = 'music_ending_a'));
      } else {
        this.later(0.7, () => this.play('core_shatter', { volume: 1 }));
        this.later(3.5, () => this.play('ending_b_voices', { volume: 0.8 }));
        this.later(3.0, () => (this.endingTrack = 'music_ending_b'));
      }
    });

    // enemies: positional sounds from the enemy:* events
    const where = (e) => e?.feet ?? null;
    on('enemy:state', ({ enemy, state }) => {
      const k = KINDS[enemy.kind] ?? KINDS.echo;
      if (state === 'detect' && k.alert) this.play3d(k.alert, where(enemy), { volume: enemy.kind === 'listener' || enemy.kind === 'boss' ? 1 : 0.7, ref: k.ref ?? 3, max: 60 });
    });
    on('enemy:strike', ({ enemy }) => {
      const k = KINDS[enemy.kind] ?? KINDS.echo;
      this.play3d(k.strike, where(enemy), { volume: 0.9, ref: k.ref ?? 3 });
    });
    on('enemy:hit', ({ enemy, point }) => {
      const k = KINDS[enemy.kind] ?? KINDS.echo;
      if (k.hit && enemy.state !== 'dissolve') this.play3d(k.hit, point ?? where(enemy), { volume: 0.8, ref: k.ref ?? 3 });
    });
    on('enemy:dissolving', ({ enemy }) => {
      const k = KINDS[enemy.kind] ?? KINDS.echo;
      this.play3d(k.dissolve, where(enemy), { volume: 0.9, rate: k.dissolveRate ?? 1, ref: k.ref ?? 3, max: 60 });
    });

    // planned features
    for (const [ev, [sound, o]] of Object.entries(PLANNED)) {
      on(ev, (p) => {
        if (p?.position) this.play3d(sound, p.position, { volume: o.volume, ref: 6, max: 80 });
        else this.play(sound, { volume: o.volume });
        if (o.shake) g.shake(o.shake);
      });
    }
    // N1 audio events (src/audio/events.js, docs/AUDIO-EVENTS.md): never throw back into the emitter
    const safe = (ev, fn) => on(ev, (p) => {
      try {
        fn(p ?? {});
      } catch (e) {
        console.warn(`[audio] ${ev} ignored:`, e?.message);
      }
    });
    for (const [ev, d] of Object.entries(AUDIO_EVENTS)) safe(ev, (p) => this.#event(d, p));
    on('echo:search', () => (this.searchAt = performance.now())); // the automatic clicks step aside
    safe('sfx', ({ name, position, volume = 1 }) => {
      if (typeof name !== 'string' || !this.has(name)) return; // unknown name: ignored
      if (position) this.play3d(name, position, { volume });
      else this.play(name, { volume });
    });
    safe('heartbeat:near', ({ level = 0 }) => (this.heartNear = { level: Math.max(0, Math.min(1, +level || 0)), t: 1.5 }));
    safe('gun:reveal', ({ position, state = 'start' }) => this.#gunPulse(state === 'stop' ? null : position));
    safe('gun:pickup', () => this.#gunPulse(null));
    on('boss:start', () => (this.boss = true));
    on('boss:end', () => {
      this.boss = false;
      this.play('music_boss_victory', { volume: 0.7 });
    });
    on('enemy:emerge', ({ position }) => {
      this.play3d('echo_emerge_ground', position, { volume: 0.9, ref: 3 });
      this.later(1.8, () => this.play3d('echo_emerge_burst', position, { volume: 0.8, ref: 3 }));
    });
    on('cannon:charge', ({ state, level = 0 }) => {
      if (state === 'start') {
        this.charge?.h.stop(this.charge.id);
        const h = this.get('cannon_charge', { loop: false });
        if (h) this.charge = { h, id: h.play() };
        this.charge && this.charge.h.volume(0.8 * this.mixSfx, this.charge.id);
      } else if (this.charge && state === 'update') this.charge.h.rate(0.8 + level * 0.8, this.charge.id);
      else if (this.charge && state === 'stop') {
        const { h, id } = this.charge;
        h.fade(h.volume(id), 0, 120, id);
        setTimeout(() => h.stop(id), 150);
        this.charge = null;
      }
    });
  }

  /** One AUDIO_EVENTS entry: random variant, level/volume scaling, 3D when a position is given. */
  #event(d, p) {
    const level = d.level && typeof p.level === 'number' ? Math.max(0, Math.min(1, p.level)) : 1;
    const volume = d.volume * level * (typeof p.volume === 'number' ? p.volume : 1);
    if (volume <= 0) return;
    const pos = p.position;
    if (d.spatial && pos && typeof pos.x === 'number') this.play3d(d.sound, pos, { volume, ref: d.ref ?? 3, max: d.max ?? 45 });
    else this.play(d.sound, { volume });
  }

  /** The emitter crate's pulsing signal (gun:reveal) until it is picked up / the scene changes. */
  #gunPulse(position) {
    if (this.gunLoop) {
      const { h, id } = this.gunLoop;
      h.fade(h.volume(id), 0, 300, id);
      setTimeout(() => h.stop(id), 320);
      this.gunLoop = null;
    }
    if (position && typeof position.x === 'number') this.gunLoop = this.play3d('gun_reveal_pulse', position, { volume: 0.7, loop: true, ref: 3, max: 40 });
  }

  /** Pause: the world goes muffled under the menu; back to clear on resume. */
  #muffleWorld(on) {
    if (!this.ctx) return;
    const f = this.lowpass.frequency;
    const t = this.ctx.currentTime;
    f.cancelScheduledValues(t);
    f.setValueAtTime(f.value, t);
    f.setTargetAtTime(on ? 900 : 20000, t, on ? 0.08 : 0.15);
    if (on) this.beep(620, 0.06, 0.05);
  }

  /** Tab hidden: suspend the context (nothing plays to an empty room). Visible / focus: resume and restart music. */
  #wireFocus() {
    const wake = () => {
      if (document.hidden || !this.unlocked) return;
      const ctx = Howler.ctx;
      let woke = false;
      if (ctx && ctx.state !== 'running') {
        ctx.resume().catch(() => {});
        woke = true;
      }
      const m = this.music;
      if (m && !m.howl.playing()) {
        m.howl.play();
        woke = true;
      }
      if (woke) this.#applyMusicVolume(800);
      if (this.ambience && this.game.state === 'playing' && !this.ambience.playing()) this.ambience.play();
    };
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.unlocked) Howler.ctx?.suspend?.().catch(() => {});
      else wake();
    });
    window.addEventListener('focus', wake);
    window.addEventListener('pointerdown', wake, { capture: true });
  }

  /** Button hover / click ticks (procedural), choice-card confirm sample. Waits for the first gesture. */
  #wireUi() {
    const unlock = () => (this.unlocked = true);
    window.addEventListener('pointerdown', unlock, { once: true, capture: true });
    window.addEventListener('keydown', unlock, { once: true, capture: true });
    document.addEventListener('pointerover', (e) => {
      const b = e.target.closest?.('button');
      if (this.unlocked && b && !b.contains(e.relatedTarget)) super.beep(1500, 0.018, 0.035);
    });
    document.addEventListener('click', (e) => {
      if (!this.unlocked) return;
      const b = e.target.closest?.('button');
      if (!b) return;
      if (b.classList.contains('choice')) this.play('ui_choice_select', { volume: 0.7 });
      else super.beep(950, 0.04, 0.07);
    });
  }
}
