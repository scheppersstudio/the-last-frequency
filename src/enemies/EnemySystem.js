import * as THREE from 'three';
import { Echo } from './Echo.js';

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
    const echo = new Echo(this.game, opts);
    this.game.scene.add(echo.object);
    this.list.push(echo);
    return echo;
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

    let nearest = Infinity;
    const p = this.game.player.position;
    for (const e of this.list) if (e.state !== 'dissolve') nearest = Math.min(nearest, e.feet.distanceTo(p));
    const target = playing ? THREE.MathUtils.clamp(1 - (nearest - 3) / 22, 0, 1) : 0;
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
