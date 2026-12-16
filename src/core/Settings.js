const KEY = 'tlf.settings';
const DEFAULTS = { volume: 0.8, sensitivity: 1 };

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
      localStorage.setItem(KEY, JSON.stringify({ volume: this.volume, sensitivity: this.sensitivity }));
    } catch {
      /* storage blocked */
    }
  }
}
