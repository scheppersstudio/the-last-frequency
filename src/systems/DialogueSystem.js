import { events } from '../core/EventBus.js';

/**
 * Subtitle queue. say() takes lines {speaker?, text, duration?, voice?}; voice is an
 * audio name for later ElevenLabs VO. Duration defaults to reading time.
 */
export class DialogueSystem {
  constructor({ ui, audio }) {
    this.ui = ui;
    this.audio = audio;
    this.queue = [];
    this.current = null;
    this.timer = 0;
  }

  say(lines) {
    this.queue.push(...[lines].flat());
    if (!this.current) this.#next();
  }

  clear() {
    this.queue = [];
    this.current = null;
    this.ui.setSubtitle(null);
  }

  get busy() {
    return !!this.current;
  }

  update(dt) {
    if (!this.current) return;
    this.timer -= dt;
    if (this.timer <= 0) this.#next();
  }

  #next() {
    this.current = this.queue.shift() ?? null;
    if (!this.current) {
      this.ui.setSubtitle(null);
      return;
    }
    const { speaker, text, duration, voice } = this.current;
    this.timer = duration ?? Math.max(2.2, text.length * 0.065);
    this.ui.setSubtitle(text, speaker);
    if (voice) this.audio?.play(voice);
    events.emit('dialogue:line', this.current);
  }
}
