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

    for (const path of assets.find('assets/audio', /^footstep[_-]/i)) {
      const m = path.match(/footstep[_-]([a-z]+)/i);
      const surface = m ? m[1].toLowerCase() : 'dirt';
      if (!this.footsteps.has(surface)) this.footsteps.set(surface, []);
      this.footsteps.get(surface).push(new Howl({ src: [assets.url(path)], volume: 0.45 }));
    }

    events.on('player:footstep', ({ surface, sprint }) => this.footstep(surface, sprint));
    events.on('player:land', ({ speed }) => this.footstep(null, true, Math.min(1, speed / 8)));
    events.on('flashlight:toggle', () => this.play('flashlight_click', { volume: 0.5 }));
    events.on('game:pause', () => this.ambience?.pause());
    events.on('game:resume', () => this.ambience && !this.ambience.playing() && this.ambience.play());
  }

  #get(name, opts = {}) {
    if (this.sounds.has(name)) return this.sounds.get(name);
    const file = assets.find('assets/audio', new RegExp(`^${name}${AUDIO_EXT.source}`, 'i'))[0];
    const howl = file ? new Howl({ src: [assets.url(file)], ...opts }) : null;
    this.sounds.set(name, howl);
    return howl;
  }

  play(name, { volume = 1, rate = 1 } = {}) {
    const h = this.#get(name);
    if (!h) return null;
    const id = h.play();
    h.volume(volume, id);
    h.rate(rate, id);
    return id;
  }

  footstep(surface, sprint = false, extra = 0) {
    const set = this.footsteps.get(surface) ?? this.footsteps.get('dirt') ?? [...this.footsteps.values()][0];
    if (!set?.length) return;
    const h = set[(Math.random() * set.length) | 0];
    const id = h.play();
    h.volume((sprint ? 0.55 : 0.4) + extra * 0.3, id);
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
    this.ambience = name ? this.#get(name, { loop: true, volume: 0 }) : null;
    if (this.ambience) {
      this.ambience.play();
      this.ambience.fade(0, volume, 1500);
    }
  }

  setMasterVolume(v) {
    Howler.volume(v);
  }
}
