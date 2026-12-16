import * as THREE from 'three';
import { events } from '../core/EventBus.js';

const _toSrc = new THREE.Vector3();
const _fwd = new THREE.Vector3();

/**
 * Handheld radio scanner (R toggles).
 *  - Blue-white post overlay + waveform panel, ambient audio ducks (AudioSystem listens
 *    to 'scanner:toggle').
 *  - Scenes register hidden things with reveal(material): their opacity follows `level`.
 *  - Signal strength: from a guide target (setGuide(fn -> Vector3)) or registered sources;
 *    0..1 from distance and how directly the camera faces it. The radio beeps faster
 *    the higher it is. Emits 'scanner:signal' {strength}.
 */
export class ScannerSystem {
  constructor({ camera, input, ui, renderer, audio }) {
    this.camera = camera;
    this.input = input;
    this.ui = ui;
    this.renderer = renderer;
    this.audio = audio;
    this.sources = [];
    this.reveals = [];
    this.guide = null;
    this.strength = 0;
    this.nearest = null;
    this.unlocked = true;
    this.active = false;
    this.level = 0; // smoothed 0..1 visibility of the overlay / revealed objects
    this.beepTimer = 0;
    this.time = 0;
    this.interference = 0; // 0..1, set by EnemySystem (nearby Echoes)
  }

  addSource(position, { id, range = 25, frequency = 0 } = {}) {
    const src = { id, position: position.clone(), range, frequency };
    this.sources.push(src);
    return src;
  }

  /** Material whose opacity is driven by the scanner (base = opacity when fully on). */
  reveal(material, base = 1) {
    material.transparent = true;
    material.opacity = 0;
    this.reveals.push({ material, base });
  }

  setGuide(fn) {
    this.guide = fn;
  }

  toggle(force) {
    const next = force ?? !this.active;
    if (next === this.active || (next && !this.unlocked)) return;
    this.active = next;
    this.ui.setScanner(this.active);
    events.emit('scanner:toggle', { active: this.active });
  }

  clear() {
    this.toggle(false);
    this.sources = [];
    this.reveals = [];
    this.guide = null;
    this.strength = 0;
    this.nearest = null;
  }

  update(dt, playing = true) {
    this.time += dt;
    if (playing && this.input.wasPressed('KeyR')) this.toggle();

    const target = this.active ? 1 : 0;
    this.level += (target - this.level) * Math.min(1, dt * (this.active ? 6 : 9));
    if (Math.abs(this.level - target) < 0.002) this.level = target;
    this.renderer.setScannerLevel(this.level, this.interference);
    for (const r of this.reveals) r.material.opacity = r.base * this.level;

    this.#measure();
    if (!this.active) return;

    this.ui.drawWave(this.strength, this.time, this.interference);
    if (!playing) return;
    // Beep: 1.1 s apart when facing away, ~0.12 s when looking straight down the signal.
    this.beepTimer -= dt;
    if (this.beepTimer <= 0) {
      const s = this.strength;
      this.beepTimer = THREE.MathUtils.lerp(1.1, 0.12, s * s);
      this.audio.beep(900 + s * 700, 0.045, 0.05 + s * 0.08);
    }
  }

  #measure() {
    this.camera.getWorldDirection(_fwd);
    let best = 0;
    let bestSrc = null;
    const g = this.guide?.();
    if (g) {
      _toSrc.subVectors(g, this.camera.position).setY(0).normalize();
      _fwd.y = 0;
      _fwd.normalize();
      best = THREE.MathUtils.clamp((_toSrc.dot(_fwd) - 0.2) / 0.8, 0, 1);
    } else {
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
    }
    best *= 1 - this.interference * 0.7; // Echoes drown the signal
    this.strength += (best - this.strength) * 0.15;
    this.nearest = bestSrc;
    events.emit('scanner:signal', { strength: this.strength, source: bestSrc });
  }
}
