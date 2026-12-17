import * as THREE from 'three';
import { assets } from '../core/assets.js';
import { SIZES, scaleFor } from '../core/normalize.js';
import { events } from '../core/EventBus.js';
import { mergeGLB } from '../world/forest/props.js';
import { makeArm, setArmPose, vmDepth } from './arms.js';

const ARM_FILE = 'assets/models/arm_glove.glb';
/**
 * Where each hand grips (anchor / left-group space): fist centre, forearm direction (elbow -> fist), roll.
 * right: the item in the right hand; support: the left hand under the cannon's barrel.
 */
const GRIPS = {
  emitter: { at: [0.005, -0.035, 0.035], dir: [-0.25, 0.3, -0.92], roll: 0.1 },
  cannon: { at: [-0.01, -0.06, 0.03], dir: [-0.25, 0.3, -0.92], roll: 0 },
  support: { at: [-0.05, -0.05, -0.15], dir: [0.55, 0.3, -0.78], roll: 0 },
  radio: { at: [0.0, -0.07, 0.012], dir: [0.3, 0.45, -0.84], roll: 0 },
};
const PICKUP_TIME = 1.5;
const v3 = (a) => new THREE.Vector3(...a);

/**
 * Held items. Right hand (bottom-right anchor): the signal emitter once it is taken; it stays out
 * from then on (a radio request only lowers an empty hand). Left hand (bottom-left): the radio,
 * raised with a short animation ONLY while something asks for it (the scanner, a call) and lowered
 * after, so nothing hangs in view without a reason. The flashlight has no model (Flashlight.js).
 * Starts with simple placeholder meshes; GLBs replace them when they exist (first match).
 * Free Sketchfab models (CC BY 4.0, CREDITS.md): radio_prc152 (r4m), gun_emitter (valterjherson1).
 * `fix`: rotation that brings the model to "front = -Z, up = +Y", glow = emissive tint × intensity
 * (the emissive map limits it to the screen / coils).
 */
const ITEMS = {
  radio: {
    files: ['assets/models/radio_prc152.glb', 'assets/models/radio.glb', 'assets/models/handheld_radio.glb'], spec: SIZES.radio,
    // halos: [fx, fy, fz, size, alpha, colour?] as bbox fractions (fz 1 = the screen side); fill: own fill strength
    fix: { radio_prc152: { spec: { maxDim: 0.25 }, rot: [0, 0, 0], glow: [0xff8a3c, 1.3], screen: true, hand: [-0.012, 0.075, 0], fill: 0.95,
      halos: [[0.5, 0.34, 1.0, 0.034, 0.22], [0.36, 0.58, 0.92, 0.014, 0.9, 0xff2a18]], led: 1 } },
  },
  emitter: {
    files: ['assets/models/gun_emitter.glb', 'assets/models/emitter.glb', 'assets/models/emitter_device.glb'], spec: SIZES.emitter,
    // its emissive map only has a few dots: the near-black inset panels/coils glow too (panels)
    fix: { gun_emitter: { spec: { maxDim: 0.3 }, rot: [0, Math.PI, 0], glow: [0x4fb6ff, 1.8], panels: 26, pose: [-0.07, 0.1, 0], hand: [-0.015, 0.02, -0.03],
      // soft halos (bbox fractions x, y, z; z 0 = muzzle): barrel tip and the coil cylinder
      halos: [[0.5, 0.8, 0.02, 0.045, 0.5], [0.5, 0.66, 0.56, 0.075, 0.32]], fill: 0.7 } },
  },
};
/** Dim cool fill from the upper left + a soft rim, view-model only (shader patch, no scene light). */
const FILL = { color: [0.42, 0.48, 0.62], strength: 0.55, rim: 0.22 };

export class ViewModel {
  constructor(camera, loader) {
    this.loader = loader;
    this.camera = camera;
    this.anchor = new THREE.Group();
    this.anchor.name = 'viewmodel-anchor';
    this.restPos = new THREE.Vector3(0.24, -0.23, -0.46);
    this.anchor.position.copy(this.restPos);
    camera.add(this.anchor);
    // Left hand: the radio, raised only on request (scanner / call).
    this.left = new THREE.Group();
    this.left.name = 'viewmodel-left';
    this.leftRest = new THREE.Vector3(-0.24, -0.21, -0.42); // left of the centred subtitles
    this.left.position.copy(this.leftRest);
    this.left.visible = false;
    camera.add(this.left);

    this.items = { radio: makeRadioPlaceholder(), emitter: makeEmitterPlaceholder() };
    this.items.emitter.visible = false;
    this.anchor.add(this.items.emitter);
    this.left.add(this.items.radio);
    this.radioWants = new Set();
    this.radioRaise = 0;
    this.hidden = false;
    events.on('scanner:toggle', ({ active }) => this.holdRadio('scan', active));
    this.current = null;
    this.raise = 1; // 0 = lowered, 1 = in hand
    this.pending = null;
    this.sway = new THREE.Vector2();
    this.kick = 0;
    this.lag = new THREE.Vector3(); // velocity lag (camera space), so strafing/walking has weight
    this.retract = 0; // 0..1: pulled back + lowered when a wall is right in front (no clipping)
    this.probeT = 0;
    this.t = 0;
    this.lastCam = null;
    this.grips = GRIPS; // (tuning from the console)
    this.charge = 0; // Resonance Cannon charge 0..1 (charge pose)
    this.chargeSeen = 0;
    this.pickupT = 0; // first-gun pickup animation (s left)
    this.depthT = 0;
    events.on('cannon:charge', ({ state, level }) => {
      this.charge = state === 'stop' ? 0 : level ?? 0;
      this.chargeSeen = 0;
    });
    events.on('gun:pickup', () => this.playPickup());
    this.equip('radio', true);
  }

  /** Swap placeholders for GLBs that exist in the manifest. */
  async loadModels() {
    const armFile = assets.has(ARM_FILE) ? ARM_FILE : null;
    const armGltf = armFile ? this.loader.tryGLB(armFile) : Promise.resolve(null);
    armGltf.then((gl) => gl && this.#buildArms(gl));
    await armGltf;
    await Promise.all(Object.entries(ITEMS).map(async ([name, def]) => {
      const file = assets.first(def.files);
      if (!file) return;
      const gltf = await this.loader.tryGLB(file);
      if (!gltf) return;
      const fix = def.fix?.[file.split('/').pop().replace('.glb', '')];
      const model = fix ? prepareItem(gltf, fix, def.spec) : gltf.scene.clone(true);
      if (!fix) fitToSize(model, def.spec);
      model.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = false;
          o.receiveShadow = false;
        }
      });
      const old = this.items[name];
      model.visible = old.visible;
      const parent = old.parent;
      parent.remove(old);
      disposeTree(old);
      this.items[name] = model;
      if (this.current === name && name === 'emitter') this.hand = model.userData.hand ?? _zero;
      parent.add(model);
      console.info(`[viewmodel] using ${file}`);
    }));
  }

  #buildArms(gltf) {
    this.arms = { right: makeArm(gltf), left: makeArm(gltf, { mirror: true }), support: makeArm(gltf, { mirror: true }) };
    for (const a of Object.values(this.arms)) a.traverse((o) => o.isMesh && addFill(o.material, 0.85));
    this.anchor.add(this.arms.right, this.arms.support);
    this.left.add(this.arms.left);
    console.info(`[viewmodel] arms from ${ARM_FILE}`);
  }

  /** First pickup of the emitter: it comes up from the crate, turned in the hand, then settles. */
  playPickup() {
    this.pickupT = PICKUP_TIME;
  }

  /** Every held mesh renders in the view-model depth layer (never clips into walls). */
  #layer() {
    for (const root of [this.anchor, this.left]) root.traverse((o) => o.material && [o.material].flat().forEach(vmDepth));
  }

  /** Hide the hands entirely (before the radio is picked up, endings). Showing raises them into view. */
  setHidden(hidden) {
    if (!hidden && this.hidden) this.raise = 0;
    this.hidden = hidden;
    this.anchor.visible = !hidden;
  }

  /** Ask for the radio in the left hand (`reason`: 'scan', 'call', ...); it lowers when nobody wants it. */
  holdRadio(reason, on) {
    if (on) this.radioWants.add(reason);
    else this.radioWants.delete(reason);
  }

  get radioUp() {
    return this.radioRaise > 0.5;
  }

  /**
   * 'emitter' = gun in the right hand; 'radio' = right hand empty (the radio itself comes up in the
   * left hand while scanning). Once the gun is out it stays out: a non-instant 'radio' is ignored.
   */
  equip(name, instant = false) {
    if (!this.items[name] || name === this.current) return;
    if (name === 'radio' && this.current === 'emitter' && !instant) return;
    if (name === 'emitter' && this.current === 'radio' && !instant && !this.pickedOnce) {
      this.pickedOnce = true;
      this.playPickup();
    }
    if (instant || !this.current) {
      this.pending = null;
      this.#show(name);
      return;
    }
    this.pending = name; // lower, swap, raise
    events.emit('viewmodel:equip', { name });
  }

  #show(name) {
    this.items.emitter.visible = name === 'emitter';
    this.current = name;
    this.hand = name === 'emitter' ? this.items.emitter.userData.hand ?? _zero : _zero;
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
    this.t += dt;
    this.#updateLag(dt);
    this.#updateRetract(dt, player);

    const b = player.bobOffset;
    const hand = this.hand ?? _zero;
    const L = this.lag, r = this.retract;
    const breathe = Math.sin(this.t * 1.35) * 0.0035;
    const sway2 = Math.sin(this.t * 0.6) * 0.004; // slow idle drift (figure-eight with breathe)
    // cannon charge: pulled in to the body, tilted, trembling when full
    this.chargeSeen += dt;
    if (this.chargeSeen > 0.25) this.charge = 0;
    this.chargeK = (this.chargeK ?? 0) + ((this.current === 'cannon' ? this.charge : 0) - (this.chargeK ?? 0)) * Math.min(1, dt * 10);
    const c = this.chargeK;
    const shiver = c > 0.9 ? (Math.random() - 0.5) * 0.004 : 0;
    // switching: the old item drops away rolling out, the new one rolls in
    const sw = 1 - this.raise;
    // first pickup: lifted from below, turned to look at it, settles into the grip
    let pu = 0, puTurn = 0;
    if (this.pickupT > 0) {
      this.pickupT = Math.max(0, this.pickupT - dt);
      const k = 1 - this.pickupT / PICKUP_TIME;
      pu = (1 - THREE.MathUtils.smoothstep(k, 0, 0.35)) * 0.3;
      puTurn = Math.sin(Math.min(1, k / 0.85) * Math.PI) * 0.75;
    }
    this.anchor.position.set(
      this.restPos.x + hand.x + this.sway.x - b.x * 0.35 - L.x * 0.6 - r * 0.02 - c * 0.035 + sway2 - puTurn * 0.06 + shiver,
      this.restPos.y + hand.y + this.sway.y + b.y * 0.45 - sw * 0.35 + player.landDip * 0.05 - L.y * 0.5 + breathe - r * 0.035 - c * 0.012 - pu + puTurn * 0.03 + shiver,
      this.restPos.z + hand.z + this.kick * 0.06 + L.z * 0.5 + r * 0.08 + c * 0.03 + puTurn * 0.04,
    );
    this.anchor.rotation.set(
      this.kick * 0.25 + this.sway.y * 2 + breathe * 1.5 + r * 0.22 - sw * 0.6 + c * 0.05 - pu * 1.6 + puTurn * 0.15,
      this.sway.x * 2 + L.x * 1.2 + r * 0.22 + c * 0.09 + puTurn * 0.9,
      -b.x * 1.2 - L.x * 1.5 + b.y * 0.6 + sw * 0.7 + puTurn * 0.55 + sway2 * 2,
    );
    this.#poseArms();
    if ((this.depthT -= dt) <= 0) {
      this.depthT = 0.5;
      this.#layer();
    }
    this.#updateGlow(this.items.emitter, this.kick);
    this.#updateGlow(this.items.radio, 0);

    // radio: rises from the bottom-left (ease-out, a little tilt) while wanted, then drops away
    const want = !this.hidden && this.radioWants.size > 0 ? 1 : 0;
    this.radioRaise += (want - this.radioRaise) * Math.min(1, dt * (want ? 8 : 10));
    const down = 1 - this.radioRaise;
    this.left.visible = this.radioRaise > 0.02;
    const rh = this.items.radio.userData.hand ?? _zero;
    this.left.position.set(
      this.leftRest.x - rh.x - down * 0.05 + this.sway.x * 0.8 + b.x * 0.3 - L.x * 0.5 + r * 0.02,
      this.leftRest.y + rh.y - down * down * 0.34 + this.sway.y * 0.8 + b.y * 0.4 + player.landDip * 0.05 - L.y * 0.4 - breathe * 0.8 - r * 0.05,
      this.leftRest.z + L.z * 0.4 + r * 0.12,
    );
    // screen turned a little more to the eye than before, so the amber display reads
    this.left.rotation.set(down * 0.55 + this.sway.y * 1.6 + 0.08, 0.3 + this.sway.x * 1.6 - L.x, down * 0.35 + b.x * 1.0 - L.x * 1.2);
  }

  #poseArms() {
    const A = this.arms;
    if (!A) return;
    const item = this.current === 'cannon' ? 'cannon' : this.current === 'emitter' ? 'emitter' : null;
    A.right.visible = !!item;
    A.support.visible = item === 'cannon' && !this.radioUp;
    const P = (arm, G, extra = 0) => setArmPose(arm, _g.set(...G.at), _d.set(...G.dir), G.roll + extra);
    P(A.left, GRIPS.radio);
    if (!item) return;
    P(A.right, GRIPS[item], (this.chargeK ?? 0) * 0.08 + this.kick * 0.05);
    if (A.support.visible) P(A.support, GRIPS.support);
  }

  /** Inertia: the hands trail the body's motion a little (camera-space velocity, smoothed). */
  #updateLag(dt) {
    const cam = this.camera;
    cam.getWorldPosition(_p);
    if (!this.lastCam || dt <= 0) {
      this.lastCam = _p.clone();
      return;
    }
    _v.subVectors(_p, this.lastCam).divideScalar(dt);
    this.lastCam.copy(_p);
    if (_v.lengthSq() > 400) _v.set(0, 0, 0); // teleports, scene loads
    cam.getWorldQuaternion(_q).invert();
    _v.applyQuaternion(_q).multiplyScalar(0.0045).clampLength(0, 0.03);
    this.lag.lerp(_v, Math.min(1, dt * 6));
  }

  /** Pull the held items back and up when a wall is closer than their tips (two short physics rays). */
  #updateRetract(dt, player) {
    this.probeT -= dt;
    if (this.probeT <= 0 && player.physics?.world && player.collider) {
      this.probeT = 0.05;
      this.camera.getWorldPosition(_p);
      let d = 1;
      for (const [x, y] of [[0, 0], [0.35, -0.3]]) {
        _v.set(x, y, -1).normalize().transformDirection(this.camera.matrixWorld);
        let hit = null;
        try {
          hit = player.physics.castRay(_p, _v, 1, player.collider, ignoreBounds);
        } catch {
          hit = null; // world swapped mid-frame (scene load)
        }
        if (hit) d = Math.min(d, hit.distance ?? hit.timeOfImpact ?? 1);
      }
      this.retractTarget = THREE.MathUtils.clamp((0.85 - d) / 0.5, 0, 1);
    }
    const tgt = this.retractTarget ?? 0;
    this.retract += (tgt - this.retract) * Math.min(1, dt * (tgt > this.retract ? 14 : 6));
  }

  /** Coils / screen breathe a little; a shot flares them; the radio's red TX LED blinks. */
  #updateGlow(item, kick) {
    const u = item?.userData;
    if (!u?.glowMats) return;
    const k = 0.88 + 0.12 * Math.sin(this.t * 2.3) + kick * 1.4;
    for (const m of u.glowMats) m.emissiveIntensity = u.glowBase * k;
    u.halos.forEach((h, i) => {
      if (i === u.led) h.material.opacity = this.t % 1.3 < 0.09 ? h.userData.base : h.userData.base * 0.12;
      else h.material.opacity = h.userData.base * Math.min(1.6, k);
    });
  }
}

/**
 * GLB item -> group whose pose (rotation) is free for the hand / world placement; inside it the
 * model is turned to front = -Z, scaled to `spec` and centred. Materials get the fill + glow.
 */
function prepareItem(gltf, fix, spec) {
  const inner = mergeGLB(gltf).scene; // one draw per material
  inner.rotation.set(...(fix.rot ?? [0, 0, 0]));
  fitToSize(inner, fix.spec ?? spec);
  const outer = new THREE.Group();
  outer.add(inner);
  const mats = new Map();
  inner.traverse((o) => {
    if (!o.isMesh) return;
    if (!mats.has(o.material)) {
      const m = o.material.clone();
      for (const t of [m.map, m.normalMap, m.emissiveMap]) if (t) t.anisotropy = 8;
      if (fix.glow && m.emissive) {
        // grey emissive map: the tint alone decides the colour (the radio's LCD map is green)
        if (m.emissiveMap) m.emissiveMap = fix.panels && m.map ? panelMap(m.map, m.emissiveMap, fix.panels) : greyMap(m.emissiveMap);
        m.emissive.set(fix.glow[0]);
        m.emissiveIntensity = fix.glow[1];
      }
      if (fix.screen) m.userData.screen = true; // ForestScene flickers this one on the car hood
      addFill(m, fix.fill ?? FILL.strength);
      mats.set(o.material, m);
    }
    o.material = mats.get(o.material);
  });
  if (fix.halos) {
    const box = new THREE.Box3().setFromObject(inner);
    const c = new THREE.Color(fix.glow[0]);
    for (const [fx, fy, fz, size, a, col] of fix.halos) {
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: flareTexture(), color: col !== undefined ? new THREE.Color(col).multiplyScalar(1.6) : c, opacity: a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      }));
      halo.userData.base = a;
      halo.position.set(
        THREE.MathUtils.lerp(box.min.x, box.max.x, fx), THREE.MathUtils.lerp(box.min.y, box.max.y, fy), THREE.MathUtils.lerp(box.min.z, box.max.z, fz),
      );
      halo.scale.setScalar(size);
      halo.name = 'vm-halo';
      outer.add(halo);
    }
  }
  outer.rotation.set(...(fix.pose ?? [0.04, -0.12, 0.02]));
  outer.userData.hand = new THREE.Vector3(...(fix.hand ?? [0, 0, 0]));
  outer.userData.glowMats = [...mats.values()].filter((m) => m.emissive && m.emissiveIntensity > 0);
  outer.userData.glowBase = fix.glow?.[1] ?? 1;
  outer.userData.halos = outer.children.filter((o) => o.name === 'vm-halo');
  outer.userData.led = fix.led; // index of the blinking LED halo
  return outer;
}

/** Emissive mask: the original map (grey) plus every near-black pixel of the albedo (lum < thr). */
function panelMap(base, emis, thr) {
  const w = base.image.width, h = base.image.height;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(base.image, 0, 0, w, h);
  const b = g.getImageData(0, 0, w, h);
  g.clearRect(0, 0, w, h);
  g.drawImage(emis.image, 0, 0, w, h);
  const e = g.getImageData(0, 0, w, h);
  const lum = (d, i) => d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
  for (let i = 0; i < b.data.length; i += 4) {
    const lb = lum(b.data, i);
    const v = Math.max(lum(e.data, i) * 1.4, lb < thr ? 255 * Math.sqrt(1 - lb / thr) : 0);
    e.data[i] = e.data[i + 1] = e.data[i + 2] = Math.min(255, v);
    e.data[i + 3] = 255;
  }
  g.putImageData(e, 0, 0);
  const t = new THREE.CanvasTexture(c);
  for (const k of ['flipY', 'colorSpace', 'channel', 'wrapS', 'wrapT']) t[k] = emis[k];
  t.anisotropy = 8;
  return t;
}

function greyMap(tex) {
  const img = tex.image;
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const g = c.getContext('2d');
  g.filter = 'grayscale(1)';
  g.drawImage(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  for (const k of ['flipY', 'colorSpace', 'channel', 'wrapS', 'wrapT']) t[k] = tex[k];
  t.anisotropy = 8;
  return t;
}

function flareTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,240,210,0.5)');
  grd.addColorStop(1, 'rgba(255,220,180,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** View-space fake fill light + rim, so the held items read in the dark without a scene light. */
function addFill(mat, strength = FILL.strength) {
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      {
        vec3 fd = normalize(vec3(-0.45, 0.65, 0.6));
        float f = max(dot(normal, fd), 0.0) * 0.75 + 0.25;
        float rim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
        vec3 fc = vec3(${FILL.color.join(', ')});
        reflectedLight.indirectDiffuse += material.diffuseColor * fc * (${strength.toFixed(2)} * f);
        reflectedLight.indirectSpecular += fc * rim * ${FILL.rim.toFixed(2)} * (1.0 - material.roughness * 0.6);
      }`);
  };
  mat.customProgramCacheKey = () => `tlf-vm-fill-${strength}`;
}

const _zero = new THREE.Vector3();
const _g = new THREE.Vector3();
const _d = new THREE.Vector3();
/** Ray filter: skip the tall invisible boundary boxes (≥9 m), the hands should not retract at them. */
const ignoreBounds = (c) => {
  try {
    const h = c.shape?.halfExtents;
    return !(h && h.y > 4.5);
  } catch {
    return true;
  }
};
const _p = new THREE.Vector3();
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();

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
