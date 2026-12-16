import * as THREE from 'three';
import { events } from '../core/EventBus.js';

/**
 * STUB: the frequency emitter. Left click while the emitter is equipped fires a pulse
 * (cooldown + view-model kick + 'weapon:pulse' event). Hit detection against enemies,
 * charge/battery and VFX come with the enemy work. Non-lethal: the pulse repels, no gore.
 */
export class WeaponSystem {
  constructor({ input, viewModel, camera }) {
    this.input = input;
    this.viewModel = viewModel;
    this.camera = camera;
    this.cooldown = 0;
    this.fireInterval = 0.8;
    this.unlocked = true; // gated by story later
  }

  update(dt, active) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (!active) return;
    if (this.input.wasPressed('Digit1')) this.viewModel.equip('radio');
    if (this.input.wasPressed('Digit2') && this.unlocked) this.viewModel.equip('emitter');

    if (this.viewModel.current === 'emitter' && this.input.wasPressed('Mouse0') && this.cooldown === 0) {
      this.cooldown = this.fireInterval;
      this.viewModel.punch(1);
      events.emit('weapon:pulse', {
        origin: this.camera.position.clone(),
        direction: this.camera.getWorldDirection(new THREE.Vector3()),
      });
    }
  }
}
