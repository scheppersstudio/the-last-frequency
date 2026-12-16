import * as THREE from 'three';
import { Echo } from './Echo.js';
import { Listener } from './Listener.js';

const _rc = new THREE.Raycaster();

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

  #add(enemy) {
    this.game.scene.add(enemy.object);
    this.list.push(enemy);
    return enemy;
  }

  get alive() {
    return this.list.filter((e) => !e.dead);
  }

  fixedUpdate(dt) {
    for (const e of this.list) e.fixedUpdate(dt);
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

  /** Nearest enemy hit along a ray: {enemy, distance, point} or null. */
  raycast(origin, dir, far) {
    const boxes = this.list.filter((e) => !e.dead && e.state !== 'dissolve').map((e) => e.hitbox);
    if (!boxes.length) return null;
    _rc.set(origin, dir);
    _rc.far = far;
    const hit = _rc.intersectObjects(boxes, false)[0];
    return hit ? { enemy: hit.object.userData.enemy, distance: hit.distance, point: hit.point } : null;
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
