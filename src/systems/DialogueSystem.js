import { events } from '../core/EventBus.js';
import { line as lookup } from '../data/dialogue.js';
import { DialogueDirector } from './DialogueDirector.js';

const READ_TIME = (text) => Math.max(2.4, 1.0 + text.length * 0.06);

/**
 * Subtitle + voice queue.
 *   play('f_mara_01') / play(['f_elias_01', 'f_mara_02'])  -> lines from src/data/dialogue.js
 *   say([{speaker, text}])                                  -> ad-hoc lines (signs, logs)
 * If assets/audio/vo/<id>.mp3 exists it plays and the subtitle lasts as long as the clip;
 * otherwise a reading-time duration is used. Emits 'dialogue:line' and 'dialogue:end'.
 * A line may carry onStart/onEnd callbacks, and `end` (s): stop the clip there (a shortened line).
 * Every MARA / ELIAS line passes the DialogueDirector gate first (priority, cooldown, quiet in danger).
 */
export class DialogueSystem {
  constructor(game) {
    const { ui, audio } = game;
    this.ui = ui;
    this.audio = audio;
    this.director = new DialogueDirector(game, this);
    this.queue = [];
    this.current = null;
    this.timer = 0;
    this.voiceId = null;
    this.gap = 0;
  }

  play(ids, extra = {}) {
    const lines = [ids].flat().map((id, i, all) => ({ ...lookup(id), ...(i === all.length - 1 ? extra : {}) }));
    this.say(lines);
  }

  say(lines, { gated = false } = {}) {
    lines = [lines].flat();
    if (!gated) lines = lines.map((l) => this.director.admit(l)).filter(Boolean);
    if (!lines.length) return;
    this.queue.push(...lines);
    if (!this.current && this.gap <= 0) this.#next();
  }

  clear() {
    this.#stopVoice();
    this.queue = [];
    this.current = null;
    this.gap = 0;
    this.ui.setSubtitle(null);
  }

  get busy() {
    return !!this.current || this.queue.length > 0;
  }

  update(dt) {
    this.director.update(dt);
    if (!this.current) {
      if (this.queue.length && (this.gap -= dt) <= 0) this.#next();
      return;
    }
    this.timer -= dt;
    if (this.timer <= 0) this.#finish();
  }

  #finish() {
    const done = this.current;
    this.#stopVoice();
    this.current = null;
    this.ui.setSubtitle(null);
    this.gap = 0.35; // short breath between lines
    events.emit('dialogue:end', done);
    done.onEnd?.(done);
    if (!this.current && this.queue.length === 0) this.gap = 0;
  }

  #next() {
    this.current = this.queue.shift() ?? null;
    if (!this.current) return;
    const l = this.current;
    this.timer = l.duration ?? (l.end ? l.end + 0.35 : READ_TIME(l.text));
    this.ui.setSubtitle(l.text, l.speaker, { radio: !!l.radio, whisper: !!l.whisper, clear: !!l.clear });
    const voice = l.voice ?? (l.id ? `vo/${l.id}` : null);
    const howl = voice ? this.audio?.voice(voice) : null;
    if (howl) {
      this.voiceId = howl.play();
      this.voiceHowl = howl;
      const fit = () => {
        if (this.current === l) this.timer = Math.max(1.2, Math.min(howl.duration(), l.end ?? Infinity) + 0.35);
      };
      if (howl.state() === 'loaded') fit();
      else howl.once('load', fit);
    }
    events.emit('dialogue:line', l);
    l.onStart?.(l);
  }

  #stopVoice() {
    if (this.voiceHowl && this.voiceId != null) this.voiceHowl.stop(this.voiceId);
    this.voiceHowl = null;
    this.voiceId = null;
  }
}
