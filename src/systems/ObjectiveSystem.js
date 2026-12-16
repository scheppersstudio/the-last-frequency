import { events } from '../core/EventBus.js';

/**
 * Current-objective tracker. One active objective at a time, shown top-right as
 * "CURRENT OBJECTIVE / <mission title> / <text>".
 */
export class ObjectiveSystem {
  constructor({ ui }) {
    this.ui = ui;
    this.current = null;
    this.completed = new Set();
  }

  /** set(id, text, title?) — title is the mission name (THE CALL, DEAD AIR, ...). */
  set(id, text, title = '') {
    if (this.completed.has(id)) return;
    this.current = { id, text, title };
    this.ui.setObjective(text, title);
    events.emit('objective:set', { id, text, title });
  }

  complete(id) {
    if (this.completed.has(id)) return;
    this.completed.add(id);
    if (this.current?.id === id) {
      this.current = null;
      this.ui.setObjective(null);
    }
    events.emit('objective:complete', { id });
  }

  snapshot() {
    return { current: this.current ? { ...this.current } : null, completed: [...this.completed] };
  }

  /** Restores a snapshot silently (no events). */
  restore(snap) {
    this.completed = new Set(snap?.completed ?? []);
    this.current = snap?.current ?? null;
    this.ui.setObjective(this.current?.text ?? null, this.current?.title ?? '');
  }

  /** New run (after an ending). */
  reset() {
    this.completed.clear();
    this.current = null;
    this.ui.setObjective(null);
  }

  isComplete(id) {
    return this.completed.has(id);
  }
}
