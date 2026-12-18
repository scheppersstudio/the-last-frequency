import * as THREE from 'three';
import { events } from '../core/EventBus.js';
import { rayLayers } from '../core/DrawBudget.js';

const _origin = new THREE.Vector3();
const _dir = new THREE.Vector3();

/**
 * Centre-screen raycast against registered interactables. Shows "[E] prompt" when one
 * is in range and not blocked by a physics collider, and calls onInteract on E.
 */
export class InteractionSystem {
  constructor({ camera, input, ui }) {
    this.camera = camera;
    this.input = input;
    this.ui = ui;
    this.raycaster = rayLayers(new THREE.Raycaster());
    this.targets = [];
    this.focused = null;
  }

  /**
   * @param {THREE.Object3D} object  anything raycastable (children included)
   * @param {{prompt: string, onInteract: Function, distance?: number, enabled?: boolean, once?: boolean, ignore?: object}} opts
   *   ignore: the object's own Rapier collider (a bounding box) so it does not occlude itself
   */
  register(object, opts) {
    const entry = { object, distance: 2.6, enabled: true, once: false, ...opts };
    object.traverse((o) => (o.userData.interactable = entry));
    this.targets.push(entry);
    return entry;
  }

  unregister(entry) {
    this.targets = this.targets.filter((e) => e !== entry);
    if (this.focused === entry) this.#focus(null);
  }

  clear() {
    this.targets = [];
    this.#focus(null);
  }

  update(physics, player, active) {
    if (!active || this.paused || this.targets.length === 0) {
      this.#focus(null);
      return;
    }
    this.camera.getWorldPosition(_origin);
    this.camera.getWorldDirection(_dir);
    this.raycaster.set(_origin, _dir);
    this.raycaster.far = 4;

    const objects = this.targets.filter((e) => e.enabled).map((e) => e.object);
    const hit = this.raycaster.intersectObjects(objects, true)[0];
    let entry = hit?.object.userData.interactable ?? null;
    if (entry && hit.distance > entry.distance) entry = null;

    // Occlusion: a collider closer than the target (excluding the player) blocks it.
    if (entry && physics) {
      const own = entry.ignore;
      const block = physics.castRay(_origin, _dir, hit.distance, player.collider, own ? (c) => c.handle !== own.handle : undefined);
      if (block && block.distance < hit.distance - 0.3) entry = null;
    }
    this.#focus(entry);

    if (entry && this.input.wasPressed('KeyE')) {
      entry.onInteract?.(entry);
      events.emit('interact', { target: entry });
      if (entry.once) this.unregister(entry);
    }
  }

  #focus(entry) {
    if (entry === this.focused) return;
    this.focused = entry;
    this.ui.setPrompt(entry ? entry.prompt : null);
    events.emit('interact:focus', { target: entry });
  }
}
