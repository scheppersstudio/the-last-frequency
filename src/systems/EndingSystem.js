import { events } from '../core/EventBus.js';

/**
 * STUB: endings. trigger(id) fades to a title card and then returns to the start.
 * The real branching (which ending, based on choices/objectives) comes later.
 */
const ENDINGS = {
  silence: { title: 'SILENCE', text: 'The transmitter goes quiet. For now, so does the forest.' },
  broadcast: { title: 'BROADCAST', text: 'The frequency carries on without you.' },
};

export class EndingSystem {
  constructor(game) {
    this.game = game;
    this.reached = null;
  }

  async trigger(id) {
    if (this.reached) return;
    const ending = ENDINGS[id] ?? { title: 'END', text: '' };
    this.reached = id;
    events.emit('ending:reached', { id });
    const { ui, scenes, objectives } = this.game;
    await ui.fadeOut(1.5);
    await ui.showCard(ending.title, ending.text, 5);
    objectives.reset();
    this.reached = null;
    await scenes.load('forest');
  }
}
