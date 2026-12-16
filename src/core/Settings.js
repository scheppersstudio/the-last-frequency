const KEY = 'tlf.settings';
const DEFAULTS = { volume: 0.8, sensitivity: 1, musicVolume: 0.6, sfxVolume: 1, voiceVolume: 1 };

/** Volume + mouse sensitivity, persisted in localStorage (quality is stored by Quality). */
export class Settings {
  constructor() {
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
    } catch {
      saved = {};
    }
    Object.assign(this, DEFAULTS, saved);
  }

  set(key, value) {
    this[key] = value;
    try {
      localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, this[k]]))));
    } catch {
      /* storage blocked */
    }
  }
}
