import { events } from '../core/EventBus.js';
import { preloadEndings, stageAnchor } from '../cinematics/stage.js';
import { ensureCinemaStyle } from './Cutscene.js';

const ENDINGS = {
  A: { title: 'THE LAST FREQUENCY', text: 'ENDING A — THE SILENCE ENDS' },
  B: { title: 'THE LAST FREQUENCY', text: 'ENDING B — THE WORLD REMEMBERS', tag: 'Something is waking.' },
};
const SKIP_KEYS = ['Space', 'Escape', 'Enter'];

/**
 * Final choice + the two endings (fixed-shot cutscenes in src/data/cutscenes.js, ~30 s, skippable
 * with Space/Esc/Enter):
 *  A: the hum fades, Mara dissolves into light, white → dawn (C3, EpilogueScene): colour returns
 *     to the forest (endA_mara), birds past the tower, the facility quiet, a town waking with a
 *     radio song, and Elias's radio on a rock, tuned to her, silent.
 *  B: the tubes open, endB_mara, something below opens its eye, black.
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
    // the cards sit over the same steady shot of Mara and the nodes
    const shot = stageAnchor(g, 'reactor.choice');
    if (shot) g.cameraOverride = (dt, cam) => (cam.position.copy(shot.position), cam.lookAt(shot.target));
    preloadEndings(g);
    ensureCinemaStyle(); // C3: the choice is restyled in the cinema sheet (no boxes)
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
    this.game.cutscenes.stop();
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
    g.cameraOverride = null;
    import('../scenes/EpilogueScene.js').then((m) => m.preloadEpilogue(g.loader)).catch(() => {}); // C3: load the dawn while END_A plays
    await g.cutscenes.play('END_A');
    if (this.skipped) return;
    await g.ui.fadeOut(0.01, 'white'); // the cutscene ends white: no flash of the room
    this.phase = 'epilogue';
    await g.scenes.load('epilogue', { fade: false });
    g.ui.fadeIn(0.6);
    if (this.skipped) return;
    await g.cutscenes.play('END_A_DAWN');
    await g.ui.fadeOut(0.01); // it ends on black
  }

  async #endingB() {
    const g = this.game;
    g.cameraOverride = null;
    g.audio.rumble(18, 0.4);
    await g.cutscenes.play('END_B');
    await g.ui.fadeOut(0.01);
    g.mark('world_wakes');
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
    ensureCinemaStyle(); // C3: thin title card, hairline
    await g.ui.showCard(e.title, e.text, 4.5, (s) => this.wait(s));
    if (e.tag && !this.skipped) await g.ui.showCard(e.tag, '', 3.5, (s) => this.wait(s));
    this.skipped = false;
    this.phase = 'credits';
    g.ui.setSkip(false);
    await new Promise((resolve) => {
      ensureCinemaStyle(); // C3: the roll's look lives in the cinema sheet
      g.ui.showCredits({ back: resolve }, { roll: true, label: 'MAIN MENU' });
      this.wait(17).then(resolve);
    });
    this.phase = 'menu';
    await g.toMainMenu();
  }
}
