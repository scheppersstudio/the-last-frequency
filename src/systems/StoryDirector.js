import { events } from '../core/EventBus.js';

/**
 * Story beats that live between scenes (docs/STORY.md). Scenes only emit events; this plays the
 * extra story lines on top of the lines the scenes already play. The events session 09 fires today
 * are bridged to the named story:* hooks, so a later scene can fire either name:
 *   mark hatch_waves_clear -> story:hatch_clear   (Mara: "They're not hunting you, Dad...")
 *   mark power             -> story:facility_power
 *   mark lost              -> story:lost
 *   tunnel:enter           -> story:tunnel_enter
 *   cannon:equip           -> story:armory
 *   document:read doc_06   -> story:tunnel_log
 *   boss:intro             -> story:boss_intro    (Mara: "It's the Listener...")
 *   boss:phase {phase: 2}  -> story:boss_phase2
 *   boss:death             -> story:boss_dead
 * Cut for "Mara talks less" (src/data/linePriority.js): story:armory (t_mara_02 = t_elias_cannon) and
 * story:boss_dead (b_mara_03: silence after the fight). The events still fire.
 * Objectives stay with the scenes (wording: src/data/objectives.js). Each beat plays once per run.
 */
const BEATS = {
  'story:hatch_clear': { lines: ['f_mara_key', 'f_elias_key'], delay: 1.2 },
  'story:facility_power': { lines: ['fa_mara_power'], delay: 4.5 },
  'story:lost': { lines: ['fa_elias_lost'], delay: 9 },
  'story:tunnel_enter': { lines: ['t_mara_01'], delay: 9 },
  'story:tunnel_log': { lines: ['t_elias_01'], delay: 1 },
  'story:boss_intro': { lines: ['b_mara_01'], delay: 0.3 },
  'story:boss_phase2': { lines: ['b_mara_02', 'b_elias_01'], delay: 0.8 },
};

export class StoryDirector {
  constructor(game) {
    this.game = game;
    this.done = new Set();
    this.timers = [];
    for (const [ev, beat] of Object.entries(BEATS)) events.on(ev, () => this.#beat(ev, beat));
    const MARKS = { hatch_waves_clear: 'story:hatch_clear', power: 'story:facility_power', lost: 'story:lost' };
    events.on('mark', ({ name }) => MARKS[name] && events.emit(MARKS[name]));
    events.on('tunnel:enter', () => events.emit('story:tunnel_enter'));
    events.on('cannon:equip', () => events.emit('story:armory'));
    events.on('document:read', ({ id }) => id === 'doc_06' && events.emit('story:tunnel_log'));
    events.on('boss:intro', () => events.emit('story:boss_intro'));
    events.on('boss:phase', ({ phase } = {}) => phase === 2 && events.emit('story:boss_phase2'));
    events.on('boss:death', () => events.emit('story:boss_dead'));
    events.on('game:new', () => this.reset());
    events.on('game:title', () => this.reset());
    events.on('scene:loading', () => this.#clearTimers());
  }

  reset() {
    this.done.clear();
    this.#clearTimers();
  }

  #clearTimers() {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
  }

  #beat(ev, b) {
    if (this.done.has(ev)) return;
    this.done.add(ev);
    this.timers.push(setTimeout(() => {
      const g = this.game;
      if (g.state === 'title') return;
      for (const id of b.lines) g.dialogue.play(id);
    }, (b.delay ?? 0) * 1000));
  }
}
