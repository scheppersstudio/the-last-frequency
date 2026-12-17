import * as THREE from 'three';
import { Echo } from './Echo.js';
import { rayLayers } from '../core/DrawBudget.js';
import { Listener } from './Listener.js';
import { Brute, Crawler, Sleeper } from './variants.js';

/** Spawnable kinds (WaveDirector / encounters.js use these names). */
export const ENEMY_KINDS = { echo: Echo, brute: Brute, crawler: Crawler, sleeper: Sleeper, listener: Listener };

const _rc = rayLayers(new THREE.Raycaster());

/**
 * Owns the live enemies of the current scene: updates them, answers emitter raycasts,
 * and turns "how close is the nearest Echo" into radio interference (audio + scanner).
 */
export class EnemySystem {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.interference = 0;
  }

  spawnEcho(opts) {
    return this.#add(new Echo(this.game, opts));
  }

  spawnListener(opts) {
    return this.#add(new Listener(this.game, opts));
  }

  /** spawn('brute', {position, yaw, emerge: {mode: 'ground'}}) */
  spawn(kind, opts) {
    const Cls = ENEMY_KINDS[kind] ?? Echo;
    Cls.preload?.(this.game.loader); // no-op when cached; the body appears once its GLB is in
    return this.#add(new Cls(this.game, opts));
  }

  /** Adds an enemy built elsewhere (the boss). */
  add(enemy) {
    return this.#add(enemy);
  }

  #add(enemy) {
    this.game.scene.add(enemy.object);
    this.list.push(enemy);
    return enemy;
  }

  get alive() {
    return this.list.filter((e) => !e.dead);
  }

  fixedUpdate(dt) {
    this.tokenT = Math.max(0, (this.tokenT ?? 0) - dt);
    for (const e of this.list) {
      e.beginStep?.();
      e.fixedUpdate(dt);
    }
  }

  update(dt, playing) {
    if (playing) for (const e of this.list) e.update(dt);
    this.list = this.list.filter((e) => !e.dead);

    // Interference: strongest enemy signal (each type has its own range and gain).
    let level = 0;
    const p = this.game.player.position;
    for (const e of this.list) {
      if (e.state === 'dissolve') continue;
      const { interference: range = 22, interferenceGain: gain = 1 } = e.cfg ?? {};
      level = Math.max(level, THREE.MathUtils.clamp(1 - (e.feet.distanceTo(p) - 3) / range, 0, 1) * gain);
    }
    const target = playing ? Math.min(1, level) : 0;
    this.interference += (target - this.interference) * Math.min(1, dt * 4);
    this.game.audio.setInterference(this.interference);
    this.game.scanner.interference = this.interference;
  }

  /**
   * Nearest enemy hit along a ray: {enemy, distance, point, part} or null. Enemies may expose several
   * hit volumes (`hitboxes`, e.g. the boss's weak-point crystals: userData.part).
   */
  raycast(origin, dir, far) {
    const boxes = this.list.filter((e) => !e.dead && e.state !== 'dissolve').flatMap((e) => e.hitboxes ?? [e.hitbox]);
    if (!boxes.length) return null;
    _rc.set(origin, dir);
    _rc.far = far;
    const hit = _rc.intersectObjects(boxes, false)[0];
    return hit ? { enemy: hit.object.userData.enemy, distance: hit.distance, point: hit.point, part: hit.object.userData.part ?? null } : null;
  }

  /** Living (not dissolving) enemies within r metres of a point. */
  /** Is another Echo already swinging at the player? (one attacker at a time keeps groups fair) */
  attacking(self) {
    if (this.tokenT > 0 && this.tokenHolder !== self) return true; // a breath between two attackers
    return this.list.some((e) => e !== self && !e.dead && e.state === 'attack' && e.kind !== 'boss');
  }

  /** An Echo starts a swing: nobody else may start one for `hold` seconds. */
  takeToken(self, hold = 1.0) {
    this.tokenHolder = self;
    this.tokenT = hold;
  }

  near(point, r) {
    return this.list.filter((e) => !e.dead && e.state !== 'dissolve' && e.feet.distanceTo(point) < r);
  }

  ownsCollider(c) {
    return this.list.some((e) => e.collider && e.collider.handle === c.handle);
  }

  clear() {
    for (const e of this.list) e.dispose();
    this.list = [];
    this.interference = 0;
    this.game.audio.setInterference(0);
  }
}
