import * as THREE from 'three';
import { events } from '../core/EventBus.js';

const _toSrc = new THREE.Vector3();
const _fwd = new THREE.Vector3();

/**
 * STUB: handheld radio scanner. Scenes register signal sources; each frame the scanner
 * computes a 0..1 strength from distance and how directly the player faces the source,
 * and emits 'scanner:signal'. UI/audio feedback (static, beeps, radio display) comes later.
 */
export class ScannerSystem {
  constructor({ camera }) {
    this.camera = camera;
    this.sources = [];
    this.strength = 0;
    this.nearest = null;
    this.enabled = true;
  }

  addSource(position, { id, range = 25, frequency = 0 } = {}) {
    const src = { id, position: position.clone(), range, frequency };
    this.sources.push(src);
    return src;
  }

  clear() {
    this.sources = [];
    this.strength = 0;
    this.nearest = null;
  }

  update() {
    if (!this.enabled || this.sources.length === 0) return;
    this.camera.getWorldDirection(_fwd);
    let best = 0;
    let bestSrc = null;
    for (const s of this.sources) {
      _toSrc.subVectors(s.position, this.camera.position);
      const d = _toSrc.length();
      if (d > s.range) continue;
      const facing = THREE.MathUtils.clamp(_toSrc.divideScalar(d || 1).dot(_fwd), 0, 1);
      const str = (1 - d / s.range) * (0.35 + 0.65 * facing);
      if (str > best) {
        best = str;
        bestSrc = s;
      }
    }
    this.strength += (best - this.strength) * 0.15;
    this.nearest = bestSrc;
    events.emit('scanner:signal', { strength: this.strength, source: bestSrc });
  }
}
