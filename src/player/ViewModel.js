import * as THREE from 'three';
import { assets } from '../core/assets.js';
import { SIZES, scaleFor } from '../core/normalize.js';

/**
 * Bottom-right handheld item anchor (radio / emitter). Starts with simple placeholder
 * meshes; if assets/models/radio.glb or emitter.glb exist they replace the placeholders
 * automatically (scaled to fit the anchor).
 */
const ITEMS = {
  radio: { files: ['assets/models/radio.glb', 'assets/models/handheld_radio.glb'], spec: SIZES.radio },
  emitter: { files: ['assets/models/emitter.glb', 'assets/models/emitter_device.glb'], spec: SIZES.emitter },
};

export class ViewModel {
  constructor(camera, loader) {
    this.loader = loader;
    this.anchor = new THREE.Group();
    this.anchor.name = 'viewmodel-anchor';
    this.restPos = new THREE.Vector3(0.24, -0.23, -0.46);
    this.anchor.position.copy(this.restPos);
    camera.add(this.anchor);

    this.items = { radio: makeRadioPlaceholder(), emitter: makeEmitterPlaceholder() };
    for (const obj of Object.values(this.items)) {
      obj.visible = false;
      this.anchor.add(obj);
    }
    this.current = null;
    this.raise = 1; // 0 = lowered, 1 = in hand
    this.pending = null;
    this.sway = new THREE.Vector2();
    this.kick = 0;
    this.equip('radio', true);
  }

  /** Swap placeholders for GLBs that exist in the manifest. */
  async loadModels() {
    await Promise.all(Object.entries(ITEMS).map(async ([name, def]) => {
      const file = assets.first(def.files);
      if (!file) return;
      const gltf = await this.loader.tryGLB(file);
      if (!gltf) return;
      const model = gltf.scene.clone(true);
      fitToSize(model, def.spec);
      model.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = false;
          o.receiveShadow = false;
        }
      });
      const old = this.items[name];
      model.visible = old.visible;
      this.anchor.remove(old);
      disposeTree(old);
      this.items[name] = model;
      this.anchor.add(model);
      console.info(`[viewmodel] using ${file}`);
    }));
  }

  /** Hide the handheld entirely (before the radio is picked up). Showing raises it into view. */
  setHidden(hidden) {
    if (!hidden && !this.anchor.visible) this.raise = 0;
    this.anchor.visible = !hidden;
  }

  equip(name, instant = false) {
    if (!this.items[name] || name === this.current) return;
    if (instant || !this.current) {
      this.#show(name);
      return;
    }
    this.pending = name; // lower, swap, raise
  }

  #show(name) {
    for (const [n, obj] of Object.entries(this.items)) obj.visible = n === name;
    this.current = name;
  }

  /** Recoil / pulse feedback for the emitter. */
  punch(amount = 1) {
    this.kick = Math.min(1, this.kick + amount);
  }

  update(dt, player, input) {
    // lower/raise when switching items
    const target = this.pending ? 0 : 1;
    this.raise += (target - this.raise) * Math.min(1, dt * 12);
    if (this.pending && this.raise < 0.05) {
      this.#show(this.pending);
      this.pending = null;
    }

    // mouse sway (lags behind the look direction)
    const sx = THREE.MathUtils.clamp(-input.mouseDX * 0.00025, -0.03, 0.03);
    const sy = THREE.MathUtils.clamp(input.mouseDY * 0.00025, -0.03, 0.03);
    this.sway.x += (sx - this.sway.x) * Math.min(1, dt * 10);
    this.sway.y += (sy - this.sway.y) * Math.min(1, dt * 10);
    this.kick += (0 - this.kick) * Math.min(1, dt * 9);

    const b = player.bobOffset;
    this.anchor.position.set(
      this.restPos.x + this.sway.x - b.x * 0.35,
      this.restPos.y + this.sway.y + b.y * 0.45 - (1 - this.raise) * 0.35 + player.landDip * 0.05,
      this.restPos.z + this.kick * 0.06,
    );
    this.anchor.rotation.set(this.kick * 0.25 + this.sway.y * 2, this.sway.x * 2, -b.x * 1.2);
  }
}

function fitToSize(model, spec) {
  const box = new THREE.Box3().setFromObject(model);
  const dim = box.getSize(new THREE.Vector3());
  const s = scaleFor(dim, spec);
  model.scale.multiplyScalar(s);
  const centre = box.getCenter(new THREE.Vector3()).multiplyScalar(s);
  model.position.sub(centre);
}

function disposeTree(obj) {
  obj.traverse((o) => {
    o.geometry?.dispose();
    if (o.material) [o.material].flat().forEach((m) => m.dispose());
  });
}

function makeRadioPlaceholder() {
  const g = new THREE.Group();
  g.name = 'radio-placeholder';
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.085, 0.17, 0.045),
    new THREE.MeshStandardMaterial({ color: 0x3c3f3a, roughness: 0.65, metalness: 0.2, emissive: 0x0c0d0c }),
  );
  const antenna = new THREE.Mesh(
    new THREE.CylinderGeometry(0.004, 0.006, 0.14, 6),
    new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.5, metalness: 0.6 }),
  );
  antenna.position.set(-0.028, 0.15, 0);
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.06, 0.03),
    new THREE.MeshStandardMaterial({ color: 0x0b1a10, emissive: 0x4dff9a, emissiveIntensity: 0.9 }),
  );
  screen.position.set(0, 0.045, 0.0231);
  const grille = new THREE.Mesh(
    new THREE.PlaneGeometry(0.06, 0.06),
    new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 }),
  );
  grille.position.set(0, -0.03, 0.0231);
  g.add(body, antenna, screen, grille);
  g.rotation.set(0.1, -0.35, 0.05);
  return g;
}

function makeEmitterPlaceholder() {
  const g = new THREE.Group();
  g.name = 'emitter-placeholder';
  const metal = new THREE.MeshStandardMaterial({ color: 0x4a4e55, roughness: 0.45, metalness: 0.6, emissive: 0x0b0c0e });
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.11, 0.05), metal);
  grip.position.set(0, -0.05, 0.03);
  grip.rotation.x = -0.25;
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.22, 12), metal);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.02, -0.06);
  const coil = new THREE.Mesh(
    new THREE.TorusGeometry(0.038, 0.007, 6, 16),
    new THREE.MeshStandardMaterial({ color: 0x102030, emissive: 0x58c8ff, emissiveIntensity: 1.6 }),
  );
  coil.position.set(0, 0.02, -0.16);
  g.add(grip, barrel, coil);
  g.rotation.set(0.05, -0.12, 0);
  return g;
}
