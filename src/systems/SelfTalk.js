import { events } from '../core/EventBus.js';

/**
 * Elias' self-talk: short lines (src/data/dialogue.js, ids st_*) fired from story events.
 * Each plays once per run, waits for a quiet moment (never talks over Mara) and is dropped if
 * it would arrive too late. Planned triggers for the next features: 'tunnel:enter', 'boss:intro'.
 */
export class SelfTalk {
  constructor(game) {
    this.game = game;
    this.pending = [];
    this.said = new Set();
    const on = (e, fn) => events.on(e, fn);
    on('game:new', () => {
      this.said.clear();
      this.pending = [];
      this.say('st_wake', 0.6);
    });
    on('dialogue:end', ({ id }) => {
      if (id === 'f_mara_01') this.say('st_radio_wait', 9, { unless: 'radio_pickup' });
      else if (id === 'f_mara_03') this.say('st_echo', 1);
      else if (id === 'fa_mara_04') this.say('st_facility', 2.5);
      else if (id === 'lost_01') this.say('st_lost', 1.5);
      else if (id === 'fa_mara_05') this.say('st_listener', 7);
      else if (id === 'r_mara_07') this.say('st_reactor', 2.5);
      else if (id === 'r_mara_08') this.say('st_choice', 1.5);
    });
    on('mark', ({ name }) => {
      if (name === 'scanner_used') this.say('st_scanner', 7);
    });
    on('objective:set', ({ id }) => {
      if (id === 'below-zero') this.say('st_hatch', 10, { unless: 'hatch' });
      else if (id === 'the-heart') this.say('st_lift', 3, { unless: 'elevator' });
    });
    on('document:read', ({ id }) => {
      if (id === 'doc_01') this.say('st_kessler_1', 2);
      else if (id === 'doc_02') this.say('st_kessler_2', 2);
    });
    on('tunnel:enter', () => this.say('st_tunnel', 1)); // planned
    on('boss:intro', () => this.say('st_boss', 2)); // planned
  }

  say(id, delay = 0, { unless = null } = {}) {
    if (this.said.has(id) || this.pending.some((p) => p.id === id)) return;
    this.pending.push({ id, t: delay, unless, wait: 0 });
  }

  update(dt) {
    const g = this.game;
    if (!this.pending.length || g.state !== 'playing' || g.transitioning || g.modal) return;
    for (const p of [...this.pending]) {
      if ((p.t -= dt) > 0) continue;
      if (p.unless && g.metrics[p.unless] !== undefined) {
        this.pending.splice(this.pending.indexOf(p), 1);
        continue;
      }
      if (g.dialogue.busy) {
        p.t = 0.4;
        if ((p.wait += 0.4) > 12) this.pending.splice(this.pending.indexOf(p), 1); // too late: drop
        continue;
      }
      this.pending.splice(this.pending.indexOf(p), 1);
      this.said.add(p.id);
      g.dialogue.play(p.id);
    }
  }
}
