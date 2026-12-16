import { events } from '../core/EventBus.js';

const ENDINGS = {
  A: { title: 'THE LAST FREQUENCY', text: 'ENDING A — THE SILENCE ENDS' },
  B: { title: 'THE LAST FREQUENCY', text: 'ENDING B — THE WORLD REMEMBERS' },
};
const SKIP_KEYS = ['Space', 'Escape', 'Enter'];

/**
 * Final choice + the two endings (short in-engine sequences, ~30 s, skippable with Space/Esc/Enter):
 *  A: the core stabilises, light floods out → the forest at dawn, the radio on the car hood,
 *     endA_mara, the radio goes silent.
 *  B: the core shatters into light, the released rise from the pit, a rumble from below,
 *     endB_mara, the screen fades to white noise.
 * Both: "THE LAST FREQUENCY" title → credits roll → main menu.
 * `phase` (choice / sequence / epilogue / title / credits) is readable by tests.
 */
export class EndingSystem {
  constructor(game) {
    this.game = game;
    this.reached = null;
    this.phase = null;
    this.waits = [];
    this.skipped = false;
  }

  /** The two-card choice screen (mouse or A/B). */
  offerChoice() {
    const g = this.game;
    if (this.phase) return;
    this.phase = 'choice';
    g.enterCinematic();
    g.dialogue.clear();
    g.ui.showChoice({ a: () => this.trigger('A'), b: () => this.trigger('B') });
    events.emit('ending:choice');
  }

  /** Seconds of in-game time; resolves at once while skipping. */
  wait(seconds) {
    if (this.skipped) return Promise.resolve();
    return new Promise((resolve) => this.waits.push({ t: seconds, resolve }));
  }

  update(dt, input) {
    if (!this.reached) return;
    for (const w of [...this.waits]) {
      if ((w.t -= dt) <= 0) {
        this.waits.splice(this.waits.indexOf(w), 1);
        w.resolve();
      }
    }
    if (SKIP_KEYS.some((k) => input.wasPressed(k))) this.skip();
  }

  /** Jumps to the next stop: the sequence → the title card → the credits → the main menu. */
  skip() {
    if (!this.reached) return;
    this.skipped = true;
    this.waits.splice(0).forEach((w) => w.resolve());
  }

  async trigger(id) {
    if (this.reached || !ENDINGS[id]) return;
    const g = this.game;
    this.reached = id;
    this.skipped = false;
    g.ui.hideScreen();
    g.enterCinematic();
    g.mark(`ending_${id}`);
    events.emit('ending:reached', { id });
    g.viewModel.setHidden(true);
    g.flashlight.toggle(false);
    g.ui.setSkip(true);
    this.phase = 'sequence';
    try {
      if (id === 'A') await this.#endingA();
      else await this.#endingB();
      await this.#outro(id);
    } finally {
      g.ui.setSkip(false);
      g.ui.setNoise(0);
      g.cameraOverride = null;
      g.flashlight.on = true; // back on for the next run (no click sound in the menu)
      this.phase = null;
      this.reached = null;
      this.skipped = false;
    }
  }

  async #endingA() {
    const g = this.game;
    const reactor = g.scenes.current;
    reactor.playEnding?.('A');
    g.cameraOverride = reactor.cinematicCamera?.('A') ?? null;
    g.audio.staticBurst(1.2, 0.12, 300);
    await this.wait(7.2);
    if (this.skipped) return;
    await g.ui.fadeOut(1.3, 'white');
    if (this.skipped) return;
    g.cameraOverride = null;
    this.phase = 'epilogue';
    await g.scenes.load('epilogue', { fade: false });
    const epi = g.scenes.current;
    g.cameraOverride = epi.cinematicCamera?.() ?? null;
    g.ui.fadeIn(2.4);
    await this.wait(2.8);
    if (this.skipped) return;
    g.dialogue.play('endA_mara');
    await this.wait(5);
    epi.radioOff?.();
    g.mark('radio_silent');
    await this.wait(5.5);
  }

  async #endingB() {
    const g = this.game;
    const reactor = g.scenes.current;
    reactor.playEnding?.('B');
    g.cameraOverride = reactor.cinematicCamera?.('B') ?? null;
    await this.wait(0.7);
    g.audio.rumble(15, 0.4);
    await this.wait(2.3);
    if (this.skipped) return;
    g.dialogue.play('endB_mara');
    await this.wait(5);
    // the world speaks: white noise rises over everything
    for (let i = 1; i <= 30 && !this.skipped; i++) {
      g.ui.setNoise(i / 30);
      await this.wait(0.22);
    }
    g.mark('white_noise');
    await this.wait(1.6);
  }

  /** Title card → credits roll → main menu. Each stop can be skipped on its own. */
  async #outro(id) {
    const g = this.game;
    const e = ENDINGS[id];
    await g.ui.fadeOut(this.skipped ? 0.4 : 1.6);
    g.ui.setNoise(0);
    g.dialogue.clear();
    g.cameraOverride = null;
    this.skipped = false;
    this.phase = 'title';
    await g.ui.showCard(e.title, e.text, 4.5, (s) => this.wait(s));
    this.skipped = false;
    this.phase = 'credits';
    g.ui.setSkip(false);
    await new Promise((resolve) => {
      g.ui.showCredits({ back: resolve }, { roll: true, label: 'MAIN MENU' });
      this.wait(17).then(resolve);
    });
    this.phase = 'menu';
    await g.toMainMenu();
  }
}
