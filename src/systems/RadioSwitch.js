import { events } from '../core/EventBus.js';

const MARA_NEEDS_RADIO = false; // true: story lines wait for V (the F1 design)
const NOISE_R = 6; // m: Echoes hear the static while the radio is on
const NOISE_EVERY = 0.8; // s
const NAG_FIRST = 2.5; // s after a held line: Elias says "turn it on"
const NAG_GAP = 45;
const NAGS = ['f1_elias_radio_1', 'f1_elias_radio_2'];

/**
 * F1 RADIO SWITCH (mentor feedback: stealth + less talking). After the radio pickup and first contact,
 * V turns the radio on / off (off by default). Mara only speaks through it:
 *   STORY lines wait in `pending` while it is off: "INCOMING SIGNAL" blinks with a soft beep pattern,
 *   the objective box reads "Turn on the radio (V)" (display only: the real objective stays, so the
 *   step that follows the line waits too); V plays them. HELP / FLAVOUR lines are dropped.
 * While on, it hisses and makes noise (NoiseSystem, 6 m): Echoes hear it, so you turn it off to hide.
 * Cutscenes, the cold open and signal memories ignore it (DialogueDirector decides what is "free").
 * Owned by DialogueDirector; game.radio points here. Its own small HUD chip (no UI.js changes).
 */
export class RadioSwitch {
  constructor(game, dialogue) {
    this.game = game;
    this.dialogue = dialogue;
    game.radio = this;
    this.reset();
    events.on('game:new', () => this.reset());
    events.on('game:title', () => this.reset());
    events.on('scene:loading', () => {
      this.pending = [];
      this.contact = false;
    });
  }

  reset() {
    this.on = false;
    this.contact = false;
    this.pending = [];
    this.noiseT = 0;
    this.crackleT = 1;
    this.beepT = 0;
    this.heldAt = 0;
    this.lastNag = -1e9;
    this.nagI = 0;
    this.toggles = 0;
  }

  /** The switch exists (radio in hand, first contact over). */
  get ready() {
    const g = this.game;
    return g.scanner?.unlocked !== false && !this.contact && g.state !== 'menu';
  }

  /** Mara's lines are blocked right now. (Playtest: players who never turn it on missed the story,
   *  so Mara speaks normally; the switch is now only a stealth choice: on = static = Echoes hear you.) */
  blocks() {
    if (!MARA_NEEDS_RADIO) return false;
    // in the Heart (reactor, endings) Mara is there as a hologram: her lines are like cutscene lines
    return this.ready && !this.on && !['reactor', 'epilogue'].includes(this.game?.scenes?.currentKey);
  }

  /** Forest: the radio was picked up; first contact plays with it on, then it clicks off. */
  beginContact() {
    this.contact = true;
    this.contactAt = this.game.playTime ?? 0;
    this.on = true;
  }

  endContact() {
    if (!this.contact) return;
    this.contact = false;
    this.on = false;
    this.#click(false);
    this.game.ui?.toast?.('RADIO OFF · [V] ON / OFF · ECHOES HEAR THE STATIC', 5);
  }

  /** A STORY line waits for the switch. */
  hold(line) {
    if (!this.pending.length) {
      this.heldAt = this.game.playTime ?? 0;
      this.beepT = 0.4;
      events.emit('radio:incoming', { id: line.id ?? null });
      this.game.mark?.('radio_incoming');
    }
    this.pending.push(line);
    this.#objective(true);
  }

  toggle() {
    this.on = !this.on;
    this.toggles++;
    this.#click(this.on);
    events.emit('radio:toggle', { on: this.on });
    if (this.on) {
      this.game.mark?.('radio_on');
      if (this.pending.length) this.#release();
    }
  }

  #release() {
    const lines = this.pending;
    this.pending = [];
    this.#objective(false);
    this.dialogue.say(lines.map((l) => this.dialogue.director.passHeld(l)), { gated: true });
  }

  /** Display-only objective override: the real objective (and checkpoint snapshot) stays untouched. */
  #objective(show) {
    const g = this.game;
    if (show) {
      this.objRef = g.objectives?.current ?? null;
      g.ui.setObjective('Turn on the radio (V)', 'INCOMING SIGNAL');
      g.audio?.beep?.(980, 0.08, 0.06);
    } else {
      const c = g.objectives?.current;
      if (c?.text) g.ui.setObjective(c.text, c.title);
      else g.ui.setObjective(null);
    }
  }

  #click(on) {
    const a = this.game.audio;
    a?.staticBurst?.(on ? 0.35 : 0.12, on ? 0.12 : 0.06, on ? 2600 : 900);
    a?.beep?.(on ? 1400 : 700, 0.05, 0.08);
  }

  update(dt) {
    const g = this.game;
    if (this.contact && g.playTime - this.contactAt > 1.5 && !this.dialogue.busy) this.endContact(); // even if the queue was cleared
    const live = g.state === 'playing' && !g.modal && !g.cutscenes?.active && !g.transitioning;
    if (live && this.ready && g.input?.wasPressed('KeyV')) this.toggle();
    if (live && this.on && this.ready) {
      if ((this.noiseT -= dt) <= 0) {
        this.noiseT = NOISE_EVERY;
        if (!g.hiding?.hidden || Math.random() < 0.5) g.noise?.emit(g.player.position, NOISE_R, 'radio', true);
      }
      if ((this.crackleT -= dt) <= 0) {
        this.crackleT = 1.4 + Math.random() * 2.2;
        if (!this.dialogue.busy) g.audio?.staticBurst?.(0.25 + Math.random() * 0.35, 0.035, 1500 + Math.random() * 1500);
      }
    }
    if (live && this.pending.length) {
      // a scene set a new objective meanwhile: keep the radio prompt up
      if (g.objectives?.current !== this.objRef) this.#objective(true);
      if ((this.beepT -= dt) <= 0) {
        this.beepT = 3;
        g.audio?.beep?.(1250, 0.06, 0.05);
        setTimeout(() => this.pending.length && g.audio?.beep?.(1250, 0.06, 0.05), 180);
      }
      const now = g.playTime ?? 0;
      if (this.nagI < NAGS.length && now - this.heldAt > NAG_FIRST && now - this.lastNag > NAG_GAP && !this.dialogue.busy && !this.dialogue.director.danger()) {
        this.lastNag = now;
        this.dialogue.play(NAGS[this.nagI++]);
      }
    }
    this.#hud(live);
  }

  #hud(live) {
    if (!this.el) {
      if (typeof document === 'undefined') return;
      const st = document.createElement('style');
      st.textContent = `
#radio-sw { position: fixed; left: 24px; bottom: 84px; z-index: 6; display: flex; align-items: center; gap: 9px; pointer-events: none;
  font: 600 11px Rajdhani, sans-serif; letter-spacing: .28em; color: rgba(200,212,226,.55); transition: opacity .4s; }
#radio-sw.hide { opacity: 0; }
#radio-sw svg { width: 22px; height: 16px; overflow: visible; }
#radio-sw svg path { fill: none; stroke: currentColor; stroke-width: 1.4; stroke-linecap: round; opacity: .25; }
#radio-sw svg circle { fill: currentColor; }
#radio-sw kbd { font: 600 10px Rajdhani, sans-serif; border: 1px solid currentColor; border-radius: 50%; width: 17px; height: 17px; display: inline-grid; place-items: center; letter-spacing: 0; opacity: .8; }
#radio-sw.on { color: #8fe6b0; }
#radio-sw.on svg path { opacity: .9; animation: rsw 1.4s ease-in-out infinite; }
#radio-sw.on svg path:nth-of-type(2) { animation-delay: .2s; }
#radio-sw.in { color: #ffc46b; animation: rsw-blink 1s steps(2, start) infinite; }
#radio-sw.in svg path { opacity: .9; }
@keyframes rsw { 50% { opacity: .2; } }
@keyframes rsw-blink { 50% { opacity: .35; } }`;
      document.head.append(st);
      this.el = document.createElement('div');
      this.el.id = 'radio-sw';
      this.el.className = 'hide';
      document.body.append(this.el);
      this.mode = '';
    }
    const mode = !live || !this.ready ? 'hide' : this.pending.length ? 'in' : this.on ? 'on' : 'off';
    if (mode === this.mode) return;
    this.mode = mode;
    this.el.className = mode;
    const icon = '<svg viewBox="0 0 22 16"><path d="M7 3a7 7 0 0 0 0 10"/><path d="M15 3a7 7 0 0 1 0 10"/><circle cx="11" cy="8" r="2"/></svg>';
    const text = { in: 'INCOMING SIGNAL', on: 'RADIO ON', off: 'RADIO OFF', hide: '' }[mode];
    this.el.innerHTML = `${icon}<span>${text}</span><kbd>V</kbd>`;
  }
}
