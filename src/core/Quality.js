import { events } from './EventBus.js';

/** Render presets. Shadow map stays within 1024–2048. */
export const QUALITY_LEVELS = ['low', 'medium', 'high'];
export const QUALITY_PRESETS = {
  low: { label: 'Low', renderScale: 0.66, shadowMapSize: 1024, smaa: 'LOW' },
  medium: { label: 'Med', renderScale: 0.7, shadowMapSize: 1024, smaa: 'MEDIUM' },
  high: { label: 'High', renderScale: 1.0, shadowMapSize: 2048, smaa: 'HIGH' },
};

const STORAGE_KEY = 'tlf.quality';
const LOW_FPS = 28;
const LOW_FPS_SECONDS = 3;

/**
 * Holds the current preset and watches the frame rate: if FPS stays below 28 for
 * 3 consecutive one-second windows, it drops one level (Auto-drops are not saved;
 * manual choices are).
 */
export class Quality {
  constructor() {
    const saved = safeGet(STORAGE_KEY);
    this.level = QUALITY_LEVELS.includes(saved) ? saved : 'medium';
    this.windowTime = 0;
    this.windowFrames = 0;
    this.lowSeconds = 0;
    this.cooldown = 4; // ignore the first seconds (shader compile, asset upload)
    this.fps = 60;
  }

  get preset() {
    return QUALITY_PRESETS[this.level];
  }

  set(level, { auto = false } = {}) {
    if (!QUALITY_LEVELS.includes(level) || level === this.level) return;
    this.level = level;
    if (!auto) safeSet(STORAGE_KEY, level);
    this.lowSeconds = 0;
    this.cooldown = 3;
    events.emit('quality:changed', { level, auto });
  }

  /** Call every rendered frame with the real frame delta (unclamped). */
  sample(dt, measuring = true) {
    this.windowTime += dt;
    this.windowFrames++;
    if (this.windowTime < 1) return;
    this.fps = this.windowFrames / this.windowTime;
    this.windowTime = 0;
    this.windowFrames = 0;

    if (!measuring || document.hidden) {
      this.lowSeconds = 0;
      return;
    }
    if (this.cooldown > 0) {
      this.cooldown--;
      return;
    }
    this.lowSeconds = this.fps < LOW_FPS ? this.lowSeconds + 1 : 0;
    if (this.lowSeconds >= LOW_FPS_SECONDS) {
      const i = QUALITY_LEVELS.indexOf(this.level);
      if (i > 0) {
        console.info(`[quality] ${this.fps.toFixed(1)} FPS for ${LOW_FPS_SECONDS}s -> ${QUALITY_LEVELS[i - 1]}`);
        this.set(QUALITY_LEVELS[i - 1], { auto: true });
      }
      this.lowSeconds = 0;
    }
  }

  /** Resets the measuring window (after loads / unpausing). */
  resetWindow(cooldownSeconds = 2) {
    this.windowTime = 0;
    this.windowFrames = 0;
    this.lowSeconds = 0;
    this.cooldown = Math.max(this.cooldown, cooldownSeconds);
  }
}

function safeGet(k) {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
function safeSet(k, v) {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* storage blocked (e.g. some itch.io iframes) */
  }
}
