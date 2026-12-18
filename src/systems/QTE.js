import * as THREE from 'three';
import { events } from '../core/EventBus.js';
import { bark, barkAny } from './bark.js';

/**
 * N2 QUICK-TIME EVENTS (key icon + timer ring + mash bar: src/ui/HudExtras.js).
 *  mash(opts)   hammer a key before the ring runs out (grabs, the jammed facility door). Live modal:
 *               the player cannot move or shoot, the world keeps going.
 *  timed(opts)  press E when the closing ring reaches the mark (tunnel rockfall, the boss's slam). Not a modal.
 * Every QTE uses E only (Space keeps jump + holding the breath).
 *  grab(enemy)  an Echo / Brute grabs Elias: mash E. Win: shove + long stun. Lose: a heavy hit.
 *  tryGrab(e)   the Echo's attack asks this at its strike: sometimes (25 %, not twice in 25 s) it grabs.
 * Fair by default (grab ~8 presses in 3.5 s, decay is gentle). Tests: in ?smoke every QTE passes on its
 * own after 0.4 s (?smoke&qte=manual to play them; ?qte=fail makes them fail).
 * Events: qte:prompt, qte:success, qte:fail. Lines: n_qte_01/02/03, n_qte_win (if present).
 */
// N2b difficulty pass: a casual 4 presses/s now breaks free (2.4 s); 3/s does not. Rarer (25 %, 25 s apart).
const _v = new THREE.Vector3();
const _l = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
/** Timed QTEs: the closing ring is on the mark for the last 60 % of the window. */
const MARK = 0.6;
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
  mash({ key = 'KeyE', label = 'MASH', perPress = 0.11, decay = 0.2, time = 3, noise = 0, style = null, onSuccess, onFail, onTick } = {}) {
    if (this.active) return false;
    const g = this.game;
    const q = { kind: 'mash', key, label, perPress, decay, time, left: time, progress: 0, noise, style, onSuccess, onFail, onTick, t: 0 };
    this.active = q;
    g.player.frozen = true;
    events.emit('qte:prompt', { kind: 'mash' });
    if (style === 'door') this.fx = { kind: 'door', t: 0, jolt: 0 };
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
  timed({ key = 'KeyE', label = 'DODGE', window = 0.9, onSuccess, onFail } = {}) {
    if (this.timedQ || this.active) return false;
    this.game.interaction.paused = true; // E is the dodge now: no console / door / pickup on the same press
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
    g.shake(0.7);
    // polish: the camera snaps onto its face, slow-mo for the first 0.3 s, red edges, shriek + heartbeat
    this.fx = { kind: 'grab', enemy, t: 0, real: performance.now(), jolt: 0, roll: 0.1, fov: g.camera.fov, zoom: 0 };
    g.timeScale = 0.35;
    g.hudx?.edge(0.85);
    g.audio.screech(0.35);
    events.emit('heartbeat:near', { level: 1 });
    events.emit('hide:breath', { level: 1 });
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
        enemy.shove?.(away, 2.2);
        // the final kick: a big jolt, a slow-mo beat, the hands thrown forward
        g.viewModel?.punch?.(1);
        this.#release({ jolt: 0.35, slow: 0.25, flash: 0.25 });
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
        this.#release({ knock: Math.random() < 0.5 ? -0.45 : 0.45, red: true });
        enemy.setState('chase');
        enemy.lockT = 2;
      },
    });
    if (!started) enemy.setState('chase');
    return started;
  }

  cancel() {
    if (this.fx?.kind === 'grab') {
      this.game.camera.fov = this.fx.fov;
      this.game.camera.updateProjectionMatrix();
    }
    this.fx = null;
    this.game.timeScale = 1;
    this.game.hudx?.edge(0);
    if (this.active) {
      const q = this.active;
      this.active = null;
      this.game.player.frozen = false;
      if (this.game.modal === q.modal) this.game.closeModal();
    }
    this.timedQ = null;
    this.game.interaction.paused = false;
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
      this.#shove(q);
    }
    q.progress = Math.max(0, q.progress - q.decay * dt);
    q.onTick?.(q);
    if (this.active !== q) return;
    if (q.progress >= 1) return this.#end(q, true);
    if (q.left <= 0) return this.#end(q, false);
    this.#hud(q);
  }

  /** One press: the hands shove, the camera jolts forward, a grunt + a burst of static on the Echo. */
  #shove(q) {
    const g = this.game;
    g.hudx?.qtePulse?.();
    g.viewModel?.punch?.(q.style === 'door' ? 0.45 : 0.8);
    if (this.fx) this.fx.jolt = Math.min(0.2, this.fx.jolt + 0.11);
    g.shake(q.style === 'door' ? 0.12 : 0.18);
    g.audio.staticBurst(0.12, 0.1, 1400 + Math.random() * 800);
    const e = this.fx?.enemy;
    if (e) {
      _v.copy(e.feet).setY(e.feet.y + (e.cfg?.height ?? 1.9) * 0.72);
      g.effects.burst(_v, { count: 10, speed: 2.4, life: 0.35, size: 0.04 });
    }
  }

  /** End of a grab: release the camera (after a beat), restore time + FOV. */
  #release({ jolt = 0, slow = 0, flash = 0, knock = 0, red = false } = {}) {
    const g = this.game;
    const f = this.fx;
    if (!f) return;
    f.ending = 0.35;
    f.jolt += jolt;
    // face the Echo now (the camera looks at it until the beat ends), so letting go does not snap —
    // and nothing turns the player later, after they (or a test bot) have looked elsewhere
    const p = g.player.position;
    g.player.yaw = Math.atan2(-(f.enemy.feet.x - p.x), -(f.enemy.feet.z - p.z));
    g.player.pitch = 0;
    f.knock = knock;
    if (slow) {
      g.timeScale = 0.3;
      setTimeout(() => (g.timeScale = 1), slow * 1000);
    } else g.timeScale = 1;
    if (flash) g.hudx?.flash(flash, 220);
    if (red) {
      g.hudx?.edge(1);
      g.shake(0.8);
    }
  }

  /** Camera + screen for the struggle (after the player camera: nothing persists between frames). */
  #struggleFx(dt) {
    const f = this.fx;
    if (!f) return;
    const g = this.game;
    const cam = g.camera;
    f.t += dt;
    if (f.kind === 'grab' && g.timeScale < 1 && !f.ending && performance.now() - f.real > 300) g.timeScale = 1;
    if (f.kind === 'door') {
      // hands straining on the door: a small tremble, more as you push
      cam.rotation.z += Math.sin(f.t * 40) * 0.004;
      f.jolt = Math.max(0, f.jolt - dt * 0.8);
      if (!this.active) this.fx = null;
      return;
    }
    if (f.kind === 'dodge') {
      f.t2 = (f.t2 ?? 0) + dt;
      const k = Math.max(0, 1 - f.t2 / 0.45);
      cam.rotation.z += f.side * 0.16 * Math.sin(k * Math.PI);
      if (k <= 0) this.fx = null;
      return;
    }
    const e = f.enemy;
    if (f.ending !== undefined) {
      f.ending -= dt;
      if (f.ending <= 0) {
        cam.fov = f.fov;
        cam.updateProjectionMatrix();
        g.hudx?.edge(0);
        this.fx = null;
        return;
      }
    }
    // the Echo pushes back between presses: the jolt eases back and swings past zero
    f.jolt += (-0.04 - f.jolt) * Math.min(1, dt * 5);
    f.zoom = Math.min(1, f.zoom + dt * 6);
    const head = _l.copy(e.feet).setY(e.feet.y + (e.cfg?.height ?? 1.9) * 0.9);
    const eye = _v.copy(cam.position);
    const dir = head.clone().sub(eye).normalize();
    cam.position.addScaledVector(dir, f.jolt + 0.25 * f.zoom);
    _m.lookAt(cam.position, head, THREE.Object3D.DEFAULT_UP);
    _q.setFromRotationMatrix(_m);
    cam.quaternion.copy(_q);
    cam.rotateZ(f.roll * f.zoom + (f.knock ?? 0) * Math.max(0, f.ending ?? 0) * 2.5 + Math.sin(f.t * 31) * 0.012);
    cam.fov = f.fov - 14 * f.zoom * (f.ending !== undefined ? Math.max(0, f.ending / 0.35) : 1);
    cam.updateProjectionMatrix();
    if (f.ending === undefined) {
      g.hudx?.edge(0.6 + 0.25 * Math.sin(f.t * 9));
      f.beat = (f.beat ?? 0) - dt;
      if (f.beat <= 0) {
        f.beat = 0.45;
        events.emit('heartbeat:near', { level: 1 });
      }
    } else if (f.ending < 0.2) g.hudx?.edge(f.ending * 3);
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
      g.interaction.paused = false;
    }
    g.hudx?.qte(null);
    events.emit(ok ? 'qte:success' : 'qte:fail', { kind: q.kind });
    g.mark(ok ? 'qte_success' : 'qte_fail');
    (ok ? q.onSuccess : q.onFail)?.();
  }

  #hud(q) {
    this.game.hudx?.qte({
      key: q.key.replace(/^Key/, '').replace('Space', 'SPACE'), mode: q.kind === 'mash' ? 'mash' : 'timed',
      progress: q.progress ?? 0, time: q.left / (q.kind === 'mash' ? q.time : q.window), label: q.label, mark: MARK,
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
      key: 'KeyE', label: 'DODGE', window: 1.1,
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
    this.#struggleFx(dt);
    const q = this.timedQ;
    if (!q) return;
    const g = this.game;
    q.t += dt;
    q.left -= dt;
    // E when the closing ring reaches the mark (the last 60 % of the window); too early = a miss
    const zone = q.left / q.window < MARK;
    const press = this.mode === 'auto' ? q.left / q.window < 0.5 : this.mode === 'fail' ? false : playing && g.input.wasPressed(q.key);
    if (press && !zone) return this.#end(q, false);
    if (press) {
      // the dodge: a quick roll of the camera to the side you throw yourself
      this.fx ??= { kind: 'dodge', t: 0, side: Math.random() < 0.5 ? -1 : 1 };
      g.shake(0.25);
      return this.#end(q, true);
    }
    if (q.left <= 0) return this.#end(q, false);
    this.#hud(q);
  }
}
