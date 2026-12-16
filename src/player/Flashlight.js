import * as THREE from 'three';
import { events } from '../core/EventBus.js';

/**
 * Handheld flashlight: SpotLight parented to the camera, no shadows (the moon is the
 * only shadow caster). Toggling animates intensity instead of visibility, because
 * changing the light count would recompile every shader.
 */
export class Flashlight {
  constructor(camera) {
    this.on = true;
    // Warm white, ~35° cone, soft edge, ~25 m reach.
    this.maxIntensity = 115;
    this.light = new THREE.SpotLight(0xffe6c4, this.maxIntensity, 25, THREE.MathUtils.degToRad(35), 0.6, 1.35);
    this.light.castShadow = false;
    // In front of the view-model so the cone never blows out the handheld item.
    this.light.position.set(0.12, -0.08, -0.65);
    this.light.target.position.set(0.02, -0.4, -6);
    camera.add(this.light, this.light.target);
    this.level = 1;
    this.flicker = 0;
  }

  toggle(force) {
    this.on = force ?? !this.on;
    if (this.on) this.flicker = 0.18; // short warm-up stutter
    events.emit('flashlight:toggle', { on: this.on });
  }

  update(dt) {
    const target = this.on ? 1 : 0;
    this.level += (target - this.level) * Math.min(1, dt * 30);
    let k = this.level;
    if (this.flicker > 0) {
      this.flicker -= dt;
      k *= Math.random() > 0.5 ? 1 : 0.25;
    }
    this.light.intensity = this.maxIntensity * k;
  }
}
