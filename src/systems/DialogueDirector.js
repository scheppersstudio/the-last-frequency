import { events } from '../core/EventBus.js';
import { PRIORITY, CUT, SHORT, HELP, BOSS_MARA } from '../data/linePriority.js';
import { RadioSwitch } from './RadioSwitch.js';

const MARA_GAP = 45; // s between two non-STORY Mara lines (and after any Mara line)
const ELIAS_GAP = 30; // s between two Elias FLAVOUR lines
const HUNTING = new Set(['detect', 'chase', 'attack', 'grab', 'alert']);
const HELP_LIFE = 180; // s an unspoken hint stays armed
const FAIL_GAP = 3; // s: one fail per burst (two Echoes spotting you at once count once)

/**
 * The gate every MARA / ELIAS line goes through (DialogueSystem.say calls admit()), so the cast can't
 * creep back into talking all the way through the game. Rules + priorities: src/data/linePriority.js.
 *   admit(line) -> the line to play (maybe shortened), or null (dropped or held as a hint for later)
 * Dropped lines still run their onStart / onEnd callbacks (scenes chain objectives on them) and emit
 * 'dialogue:gated' {id, speaker, reason}. Cutscene lines, the cold open and signal memories pass untouched.
 */
export class DialogueDirector {
  constructor(game, dialogue) {
    this.game = game;
    this.dialogue = dialogue;
    this.radio = new RadioSwitch(game, dialogue); // F1: Mara only speaks with the radio on (V)
    this.reset();
    const on = (e, fn) => events.on(e, fn);
    on('game:new', () => this.reset());
    on('game:title', () => this.reset());
    on('scene:loading', () => this.armed.clear());
    on('boss:start', () => (this.boss = true));
    on('boss:intro', () => (this.boss = true));
    on('boss:end', () => (this.boss = false));
    on('boss:death', () => (this.boss = false));
    on('player:damaged', () => this.#fail());
    on('qte:prompt', () => this.#fail());
    on('echo:alert', () => this.#fail());
    // the gap counts from when a line really starts (queued lines can start much later than asked)
    on('dialogue:line', (l) => {
      if (l?.speaker === 'MARA') this.lastMara = Math.max(this.lastMara, this.now);
    });
  }

  reset() {
    this.lastMara = -1e9;
    this.lastElias = -1e9;
    this.armed = new Map(); // HELP id -> { line, t, fails, lastFail }
    this.helped = new Set(); // HELP lines already said this run
    this.boss = false;
    this.bossMara = 0;
    this.bossSaid = new Set();
    this.counts = { MARA: 0, ELIAS: 0, gated: 0 };
  }

  get now() {
    return this.game.playTime ?? 0;
  }

  /** Something is hunting the player, or they are hiding / in a grab: Mara keeps quiet. */
  danger() {
    const g = this.game;
    if (g.hiding?.hidden) return 'hiding';
    if (g.qte?.busy) return 'grab';
    return g.enemies?.list?.some((e) => !e.dead && e.kind !== 'boss' && HUNTING.has(e.state)) ? 'hunted' : null;
  }

  #free() {
    const g = this.game;
    return !!g.cutscenes?.active || g.state === 'cinematic';
  }

  admit(l) {
    const sp = l?.speaker;
    if (sp !== 'MARA' && sp !== 'ELIAS') return l;
    const id = l.id ?? null;
    if (this.#free() || id?.startsWith('m_')) return this.#pass(l); // cutscenes, cold open, memories
    if (id && CUT.has(id)) return this.#drop(l, 'cut');
    const pr = (id && PRIORITY[id]) || 'FLAVOUR';
    const now = this.now;
    if (sp === 'ELIAS') {
      if (pr !== 'FLAVOUR') return this.#pass(l);
      if (this.game.hiding?.hidden) return this.#drop(l, 'hiding');
      if (now - this.lastElias < ELIAS_GAP) return this.#drop(l, 'cooldown');
      this.lastElias = now;
      return this.#pass(l);
    }
    // MARA — F1: radio off: STORY waits for V (and so does what it chains), the rest is dropped
    if (this.radio.blocks()) {
      if (pr !== 'STORY') return this.#drop(l, 'radio-off');
      this.radio.hold(SHORT[id] ? { ...l, ...SHORT[id] } : l);
      this.counts.held = (this.counts.held ?? 0) + 1;
      events.emit('dialogue:gated', { id, speaker: sp, text: l.text, reason: 'radio-held' });
      return null;
    }
    if (this.boss && pr !== 'STORY') {
      if (!BOSS_MARA.has(id) || this.bossSaid.has(id) || this.bossMara >= 3) return this.#drop(l, 'boss');
      this.bossSaid.add(id);
      return this.#pass(l);
    }
    if (pr === 'STORY') return this.#pass(SHORT[id] ? { ...l, ...SHORT[id] } : l);
    if (pr === 'HELP') {
      if (this.helped.has(id)) return this.#drop(l, 'said');
      if (id.startsWith('hint_')) {
        // the puzzle already waited 20 s: now, or as soon as 45 s have passed since her last line
        if (now - this.lastMara >= MARA_GAP) return this.#help(l);
        this.armed.set(id, { line: strip(l), t: now, fails: 0, lastFail: -1e9, spec: { stuck: 0.01, modal: true } });
        return this.#drop(l, 'help-waiting');
      }
      const a = this.armed.get(id);
      if (a) {
        this.#failOne(a);
        return this.#drop(l, 'help-waiting');
      }
      const spec = HELP[id] ?? {};
      if (spec.done?.(this.game)) return this.#drop(l, 'help-done');
      this.armed.set(id, { line: strip(l), t: now, fails: 0, lastFail: -1e9, spec });
      return this.#drop(l, 'help-armed');
    }
    // FLAVOUR
    if (now - this.lastMara < MARA_GAP) return this.#drop(l, 'cooldown');
    const d = this.danger();
    if (d) return this.#drop(l, d);
    return this.#pass(l);
  }

  /** A held STORY line goes out now (RadioSwitch, V pressed). */
  passHeld(l) {
    return this.#pass(l);
  }

  /** Called every frame by DialogueSystem: says an armed hint once the player is stuck and it is quiet. */
  update(dt = 0) {
    this.radio.update(dt);
    if (!this.armed.size) return;
    const g = this.game;
    if (g.state !== 'playing' || this.#free()) return;
    const now = this.now;
    for (const [id, a] of this.armed) {
      if (g.modal && !a.spec.modal) continue;
      if (now - a.t > HELP_LIFE || a.spec.done?.(g)) {
        this.armed.delete(id);
        continue;
      }
      const stuck = a.fails >= 2 || (a.spec.stuck && now - a.t >= a.spec.stuck);
      if (!stuck || this.dialogue.busy || this.danger() || now - this.lastMara < MARA_GAP) continue;
      if (this.radio.blocks() && a.line.speaker === 'MARA') {
        this.armed.delete(id); // F1: a hint with the radio off is simply lost
        continue;
      }
      this.armed.delete(id);
      this.dialogue.say([this.#help(a.line)], { gated: true });
      return;
    }
  }

  #help(l) {
    this.helped.add(l.id);
    return this.#pass(l);
  }

  #fail() {
    for (const a of this.armed.values()) this.#failOne(a);
  }

  #failOne(a) {
    const now = this.now;
    if (now - a.lastFail < FAIL_GAP) return;
    a.lastFail = now;
    a.fails++;
  }

  #pass(l) {
    if (l.speaker === 'MARA') {
      this.lastMara = this.now;
      if (this.boss) this.bossMara++;
    }
    this.counts[l.speaker]++;
    return l;
  }

  #drop(l, reason) {
    this.counts.gated++;
    events.emit('dialogue:gated', { id: l.id ?? null, speaker: l.speaker, text: l.text, reason });
    // scenes chain on these (objectives, the radio coming down, the choice prompt): keep the chain going
    if (l.onStart || l.onEnd) setTimeout(() => {
      try {
        l.onStart?.(l);
        l.onEnd?.(l);
      } catch (err) {
        console.warn('[dialogue] gated line callback', l.id, err);
      }
    }, 0);
    return null;
  }
}

function strip(l) {
  const { onStart, onEnd, ...rest } = l;
  return rest;
}
