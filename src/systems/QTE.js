import * as THREE from 'three';
import { events } from '../core/EventBus.js';
import { bark, barkAny } from './bark.js';

/**
 * N2 QUICK-TIME EVENTS (key icon + timer ring + mash bar: src/ui/HudExtras.js).
 *  mash(opts)   hammer a key before the ring runs out (grabs, the jammed facility door). Live modal:
 *               the player cannot move or shoot, the world keeps going.
 *  timed(opts)  press a key inside a window (tunnel rockfall, the boss's slam). Not a modal.
 *  grab(enemy)  an Echo / Brute grabs Elias: mash E. Win: shove + long stun. Lose: a heavy hit.
 *  tryGrab(e)   the Echo's attack asks this at its strike: sometimes (25 %, not twice in 25 s) it grabs.
 * Fair by default (grab ~8 presses in 3.5 s, decay is gentle). Tests: in ?smoke every QTE passes on its
 * own after 0.4 s (?smoke&qte=manual to play them; ?qte=fail makes them fail).
 * Events: qte:prompt, qte:success, qte:fail. Lines: n_qte_01/02/03, n_qte_win (if present).
 */
// N2b difficulty pass: a casual 4 presses/s now breaks free (2.4 s); 3/s does not. Rarer (25 %, 25 s apart).
const GRAB = { chance: 0.25, cooldown: 25, time: 3.5, perPress: 0.14, decay: 0.15, damage: { echo: 22, brute: 32 } };

export class QTE {
  constructor(game) {
    this.game = game;
    this.active = null;
    this.timedQ = null;
    this.grabCd = 8; // no grab in the first seconds of a scene
    const q = new URLSearchParams(location.search);
    this.mode = !game.smoke ? 'play' : q.get('qte') === 'manual' ? 'play' : q.get('qte') === 'fail' ? 'fail' : 'auto';
    this.offs = [
      events.on('scene:loaded', () => this.cancel()),
      events.on('player:died', () => this.cancel()),
      events.on('tunnel:rockfall', ({ position } = {}) => this.#rockfall(position)),
    ];
  }

  get busy() {
    return !!this.active || !!this.timedQ;
  }

  /** Mash `key` to fill the bar before time runs out. */
  mash({ key = 'KeyE', label = 'MASH', perPress = 0.11, decay = 0.2, time = 3, noise = 0, onSuccess, onFail, onTick } = {}) {
    if (this.active) return false;
    const g = this.game;
    const q = { kind: 'mash', key, label, perPress, decay, time, left: time, progress: 0, noise, onSuccess, onFail, onTick, t: 0 };
    this.active = q;
    g.player.frozen = true;
    events.emit('qte:prompt', { kind: 'mash' });
    const self = this;
    g.openModal({
      live: true,
      open() {},
      close() {
        if (self.active === q) self.#end(q, false); // Esc: counts as a fail
      },
      update(dt, input) {
        self.#updateMash(q, dt, input);
      },
    });
    q.modal = g.modal;
    this.#hud(q);
    return true;
  }

  /** Press `key` inside `window` seconds. */
  timed({ key = 'Space', label = 'DODGE', window = 0.9, onSuccess, onFail } = {}) {
    if (this.timedQ || this.active) return false;
    this.timedQ = { kind: 'timed', key, label, window, left: window, onSuccess, onFail, t: 0 };
    events.emit('qte:prompt', { kind: 'timed' });
    this.#hud(this.timedQ);
    return true;
  }

  /** Echo attack hook: maybe grab instead of a strike. */
  tryGrab(enemy) {
    const g = this.game;
    if (!['echo', 'brute'].includes(enemy.kind) || this.busy || g.modal || g.hiding?.hidden) return false;
    if (this.grabCd > 0 || Math.random() > GRAB.chance) return false;
    return this.grab(enemy);
  }

  /** The grab: the Echo holds on, mash E. force: no chance / cooldown check (pulled out of a hiding spot). */
  grab(enemy, { force = false } = {}) {
    const g = this.game;
    if (this.busy || (g.modal && !force)) return false;
    if (g.modal) g.closeModal();
    this.grabCd = GRAB.cooldown;
    enemy.setState('grab');
    enemy.playClip?.('grab');
    // face it
    const p = g.player.position;
    g.player.yaw = Math.atan2(-(enemy.feet.x - p.x), -(enemy.feet.z - p.z));
    g.player.pitch = 0.05;
    g.shake(0.45);
    barkAny(g, ['n_qte_01', 'n_qte_02'], { force: true, cooldown: 6 });
    const started = this.mash({
      key: 'KeyE', label: 'BREAK FREE', time: GRAB.time, perPress: GRAB.perPress, decay: GRAB.decay, noise: 10,
      onTick: (q) => {
        if (q.t > 1.1 && !q.mara) q.mara = bark(g, 'n_qte_03', { cooldown: 30 });
        if (Math.random() < 0.05) g.shake(0.12);
        if (enemy.dead || enemy.state === 'dissolve') this.#end(q, true);
      },
      onSuccess: () => {
        if (enemy.dead || enemy.state === 'dissolve') return;
        const away = new THREE.Vector3().subVectors(enemy.feet, g.player.position).setY(0).normalize();
        enemy.shove?.(away, 1.6);
        enemy.setState('stunned');
        enemy.stateTime = -1.2; // stunned 1.2 s longer than a hit
        enemy.hitFlash = 1;
        g.effects.burst(enemy.feet.clone().setY(enemy.feet.y + 1.3), { count: 26, speed: 3.5, life: 0.6, size: 0.06 });
        g.shake(0.35);
        bark(g, 'n_qte_win', { cooldown: 25 });
      },
      onFail: () => {
        if (enemy.dead || enemy.state === 'dissolve') return;
        g.health.damage(GRAB.damage[enemy.kind] ?? 22, enemy);
        enemy.setState('chase');
        enemy.lockT = 2;
      },
    });
    if (!started) enemy.setState('chase');
    return started;
  }

  cancel() {
    if (this.active) {
      const q = this.active;
      this.active = null;
      this.game.player.frozen = false;
      if (this.game.modal === q.modal) this.game.closeModal();
    }
    this.timedQ = null;
    this.game.hudx?.qte(null);
  }

  #updateMash(q, dt, input) {
    const g = this.game;
    q.t += dt;
    q.left -= dt;
    const press = this.mode === 'auto' ? q.t > 0.4 : this.mode === 'fail' ? false : input.wasPressed(q.key);
    if (press) {
      q.progress += this.mode === 'auto' ? 1 : q.perPress;
      if (q.noise) g.noise?.emit(g.player.position, q.noise, 'qte', true);
    }
    q.progress = Math.max(0, q.progress - q.decay * dt);
    q.onTick?.(q);
    if (this.active !== q) return;
    if (q.progress >= 1) return this.#end(q, true);
    if (q.left <= 0) return this.#end(q, false);
    this.#hud(q);
  }

  #end(q, ok) {
    const g = this.game;
    if (q.kind === 'mash') {
      if (this.active !== q) return;
      this.active = null;
      g.player.frozen = false;
      if (g.modal === q.modal) g.closeModal();
    } else {
      if (this.timedQ !== q) return;
      this.timedQ = null;
    }
    g.hudx?.qte(null);
    events.emit(ok ? 'qte:success' : 'qte:fail', { kind: q.kind });
    g.mark(ok ? 'qte_success' : 'qte_fail');
    (ok ? q.onSuccess : q.onFail)?.();
  }

  #hud(q) {
    this.game.hudx?.qte({
      key: q.key.replace(/^Key/, '').replace('Space', 'SPACE'), mode: q.kind === 'mash' ? 'mash' : 'timed',
      progress: q.progress ?? 0, time: q.left / (q.kind === 'mash' ? q.time : q.window), label: q.label,
    });
  }

  /** Tunnel ambush: the roof comes down near you. Dodge back (Space) or take a hit. */
  #rockfall(position) {
    const g = this.game;
    if (!position) return;
    const at = new THREE.Vector3(position.x, 0, position.z);
    if (g.player.position.distanceTo(at) > 9) return;
    g.flashlight.flicker = Math.max(g.flashlight.flicker ?? 0, 0.8);
    const fall = () => {
      g.combatFx?.dirt(at.clone().setY(0.2), { count: 60, speed: 5, spread: 2.2, size: 0.09 });
      g.effects.burst(at.clone().setY(2.5), { count: 40, speed: 3, life: 1.2, size: 0.1, rise: -1 });
      g.shake(0.6);
    };
    this.timed({
      key: 'Space', label: 'DODGE', window: 1.1,
      onSuccess: () => {
        const back = new THREE.Vector3().subVectors(g.player.position, at).setY(0);
        if (back.lengthSq() < 0.01) back.set(0, 0, 1);
        g.player.nudge?.(back.normalize().multiplyScalar(1.8));
        fall();
      },
      onFail: () => {
        fall();
        if (g.player.position.distanceTo(at) < 5) g.health.damage(18, 'rockfall');
      },
    });
  }

  update(dt, playing) {
    this.grabCd -= dt;
    const q = this.timedQ;
    if (!q) return;
    const g = this.game;
    q.t += dt;
    q.left -= dt;
    const press = this.mode === 'auto' ? q.t > 0.4 : this.mode === 'fail' ? false : playing && g.input.wasPressed(q.key);
    if (press) return this.#end(q, true);
    if (q.left <= 0) return this.#end(q, false);
    this.#hud(q);
  }
}
