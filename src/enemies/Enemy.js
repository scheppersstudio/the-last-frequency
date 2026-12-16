import * as THREE from 'three';

/**
 * STUB: base class for enemies (the "listeners"). Simple state machine:
 * idle -> stalk (player heard/seen) -> retreat (hit by an emitter pulse).
 * Nothing spawns yet; scenes will create subclasses once the GLBs/animations exist.
 * Design rule: no blood or gore; enemies retreat or dissolve into static.
 */
export class Enemy {
  constructor({ position = new THREE.Vector3() } = {}) {
    this.object = new THREE.Group();
    this.object.position.copy(position);
    this.state = 'idle';
    this.stateTime = 0;
    this.speed = 1.6;
  }

  setState(state) {
    if (state === this.state) return;
    this.state = state;
    this.stateTime = 0;
  }

  /** @param {number} dt @param {{position: THREE.Vector3}} player */
  update(dt, player) {
    this.stateTime += dt;
    switch (this.state) {
      case 'stalk': {
        const dir = player.position.clone().sub(this.object.position).setY(0);
        if (dir.lengthSq() > 4) this.object.position.addScaledVector(dir.normalize(), this.speed * dt);
        this.object.lookAt(player.position.x, this.object.position.y, player.position.z);
        break;
      }
      case 'retreat':
        if (this.stateTime > 4) this.setState('idle');
        break;
      default:
        break;
    }
  }

  onPulse() {
    this.setState('retreat');
  }

  dispose() {
    this.object.removeFromParent();
  }
}
