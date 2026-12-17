import { Howler } from 'howler';
import { events } from '../core/EventBus.js';

/**
 * Debug-only audio coverage log (dev server or ?smoke): window.__audioLog.
 * Records every sound request { t, name, kind, played, why, event } — why: 'missing file',
 * 'locked' (AudioContext not running yet), 'volume 0' — and taps events.emit so every game
 * event (marks as 'mark:<name>') is counted together with the sounds it started synchronously.
 * scripts/audio-coverage.mjs reads summary() to list played / never-played / silent events.
 */
export class AudioLog {
  constructor() {
    this.list = [];
    this.events = {};
    this.cur = null;
    window.__events = events; // debug-only (AudioLog exists in dev / ?smoke): test:audio fires the N1 events
    const emit = events.emit.bind(events);
    events.emit = (type, p) => {
      const key = type === 'mark' ? `mark:${p?.name}` : type;
      const rec = (this.events[key] ??= { count: 0, sounds: 0, names: {}, times: [] });
      rec.count++;
      if (rec.times.length < 40) rec.times.push(performance.now() / 1000);
      const prev = this.cur;
      this.cur = rec;
      try {
        emit(type, p);
      } finally {
        this.cur = prev;
      }
    };
  }

  /** Why a request did not (audibly) play, '' when it did. */
  static why(exists, volume = 1) {
    if (!exists) return 'missing file';
    if (Howler.ctx && Howler.ctx.state !== 'running') return 'locked';
    if (volume * Howler.volume() <= 0) return 'volume 0';
    return '';
  }

  note(name, kind, exists, volume = 1) {
    const why = AudioLog.why(exists, volume);
    this.list.push({ t: +(performance.now() / 1000).toFixed(2), name, kind, played: !why, why });
    if (this.list.length > 6000) this.list.splice(0, 2000);
    if (this.cur) {
      this.cur.sounds++;
      this.cur.names[name] = 1;
    }
  }

  summary() {
    const played = {};
    const failed = {};
    for (const e of this.list) {
      if (e.played) played[e.name] = (played[e.name] ?? 0) + 1;
      else (failed[e.name] ??= {})[e.why] = ((failed[e.name] ?? {})[e.why] ?? 0) + 1;
    }
    // an event "has sound" if a cue (no steps, loops, beds or ambient one-shots) started with it or within -0.25..+0.8 s
    // (DocumentReader plays 'paper' just before document:read, objective cues come 0.25 s late)
    const cues = this.list.filter((e) => !/^(step|music|amb)$/.test(e.kind) && !/_step_|_loop$|^amb_/.test(e.name)).map((e) => e.t);
    for (const rec of Object.values(this.events)) {
      rec.near = rec.times.filter((t) => cues.some((c) => c >= t - 0.25 && c <= t + 0.8)).length;
    }
    return { played, failed, events: this.events };
  }
}
