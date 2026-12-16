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
