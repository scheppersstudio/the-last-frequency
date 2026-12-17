import * as THREE from 'three';
import { events } from '../core/EventBus.js';

const BEAM_SLOPE = 0.27; // visible beam radius per metre (narrower than the light cone)
const DUST_LEN = 3.2; // motes only near the lamp, where they would catch the light
/** Illuminance kept on whatever the beam centre hits when it is close: nearer surfaces get a dimmer lamp. */
const NEAR_LUX = 4.2;
const MIN_NEAR = 0.08;
const _q = new THREE.Quaternion();
const _qd = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _o = new THREE.Vector3();
const _d = new THREE.Vector3();

/**
 * Carried flashlight with no visible model: a SpotLight on a small rig under the camera, no
 * shadows (the moon is the only shadow caster). Inverse-square falloff (decay 2) plus an auto-dim
 * when the beam centre hits something close (`probe`, a physics ray the scene sets), so signs,
 * trunks and the car stay readable instead of burning out. The rig trails the camera's turning a
 * little (sway). Toggling animates intensity instead of visibility, because changing the light
 * count would recompile every shader.
 */
export class Flashlight {
  constructor(camera) {
    this.on = true;
    this.camera = camera;
    // Warm white, ~35° cone, soft edge, physically based falloff (~30 m reach).
    this.maxIntensity = 130;
    this.light = new THREE.SpotLight(0xffe6c4, this.maxIntensity, 30, THREE.MathUtils.degToRad(35), 0.6, 2);
    this.light.castShadow = false;
    // Low on the left and ahead of the held items (radio at z ≈ -0.45), so the cone never blows them out.
    this.rig = new THREE.Group();
    this.rig.name = 'flashlight-rig';
    this.rig.position.set(-0.12, -0.14, -0.62);
    this.light.position.set(0, 0, 0); // lights default to (0, 1, 0)
    this.light.target.position.set(0.14, -0.24, -5.7);
    this.rig.add(this.light, this.light.target);
    camera.add(this.rig);
    this.#buildBeam(this.rig);
    this.level = 1;
    this.flicker = 0;
    this.near = 1; // auto-dim factor (1 = nothing close)
    this.nearTarget = 1;
    /** (origin, dir, maxDist) => hit distance | null; set by the scene (physics ray without the player). */
    this.probe = null;
    this.probeT = 0;
    this.sway = new THREE.Vector2();
    this.prevQ = null;
    this.t = 0;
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
    this.#updateSway(dt);
    this.#updateNear(dt);
    this.light.intensity = this.maxIntensity * k * this.near;
    SPILL.uSpill.value = k;
    this.beam.material.uniforms.uK.value = k * (0.45 + 0.55 * this.near);
    this.dust.material.opacity = 0.4 * k;
    this.beam.visible = this.dust.visible = k > 0.01;
    // Dust drifts slowly through the cone; respawn when it leaves.
    const a = this.dust.geometry.attributes.position;
    for (let i = 0; i < a.count; i++) {
      const v = this.dustVel[i];
      let x = a.getX(i) + v.x * dt;
      let y = a.getY(i) + v.y * dt;
      let z = a.getZ(i) + v.z * dt;
      if (Math.hypot(x, y) > -z * BEAM_SLOPE || z < -DUST_LEN || z > -0.4) [x, y, z] = this.#dustPoint();
      a.setXYZ(i, x, y, z);
    }
    a.needsUpdate = true;
  }

  /** The rig lags the camera's turn rate a little (and breathes), so the light feels carried. */
  #updateSway(dt) {
    this.t += dt;
    this.camera.getWorldQuaternion(_q);
    if (!this.prevQ) this.prevQ = _q.clone();
    _qd.copy(this.prevQ).invert().multiply(_q);
    this.prevQ.copy(_q);
    _e.setFromQuaternion(_qd);
    const inv = dt > 1e-4 ? 1 / dt : 0;
    const tx = THREE.MathUtils.clamp(-_e.x * inv * 0.025, -0.07, 0.07);
    const ty = THREE.MathUtils.clamp(-_e.y * inv * 0.025, -0.09, 0.09);
    const f = Math.min(1, dt * 6);
    this.sway.x += (tx - this.sway.x) * f;
    this.sway.y += (ty - this.sway.y) * f;
    this.rig.rotation.set(this.sway.x + Math.sin(this.t * 1.1) * 0.006, this.sway.y + Math.sin(this.t * 0.7 + 1.3) * 0.008, 0);
  }

  /** Auto-dim: about NEAR_LUX on a surface under the beam centre (a ray five times a second). */
  #updateNear(dt) {
    this.probeT -= dt;
    if (this.probeT <= 0) {
      this.probeT = 0.2;
      this.nearTarget = 1;
      if (this.probe) try {
        this.light.getWorldPosition(_o);
        this.light.target.getWorldPosition(_d).sub(_o).normalize();
        // centre ray + one through the lower half of the cone (the ground / a car hood under the beam)
        const d0 = this.probe(_o, _d, 7);
        const d1 = this.probe(_o, _d.addScaledVector(this.camera.up, -0.18).normalize(), 7);
        const d = Math.min(d0 ?? 99, (d1 ?? 99) * 1.3);
        if (d < 99) this.nearTarget = THREE.MathUtils.clamp((NEAR_LUX * d * d) / this.maxIntensity, MIN_NEAR, 1);
      } catch {
        /* physics world being swapped between scenes */
      }
    }
    // dim fast (no flash-burn when stepping up to a sign), brighten slowly
    this.near += (this.nearTarget - this.near) * Math.min(1, dt * (this.nearTarget < this.near ? 8 : 2.5));
  }

  /** Faint visible beam (additive open cone) + floating dust motes inside it. */
  #buildBeam(parent) {
    const L = 9;
    const geo = new THREE.ConeGeometry(L * BEAM_SLOPE, L, 24, 1, true).translate(0, -L / 2, 0).rotateX(Math.PI / 2);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      uniforms: { uK: { value: 1 }, uColor: { value: new THREE.Color(0xffe2bc) } },
      vertexShader: /* glsl */ `
        varying float vT; varying float vFacing;
        void main() {
          vT = 1.0 - uv.y; // 0 at the lamp, 1 at the far end
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vFacing = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz)));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uK; uniform vec3 uColor;
        varying float vT; varying float vFacing;
        void main() {
          // clamp: interpolation can push vT a hair past 1 at the far end, and pow(negative) is NaN (one NaN
          // pixel turns into a black square in the bloom blur)
          float a = pow(clamp(1.0 - vT, 0.0, 1.0), 2.2) * smoothstep(0.0, 0.1, vT) * pow(clamp(vFacing, 0.0, 1.0), 1.6) * 0.04 * uK;
          gl_FragColor = vec4(uColor * a, 1.0);
        }`,
    });
    this.beam = new THREE.Mesh(geo, mat);
    this.beam.frustumCulled = false;
    this.beam.renderOrder = 5;
    const dir = this.light.target.position.clone().sub(this.light.position).normalize();
    this.beam.position.copy(this.light.position);
    this.beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir);

    const n = 90;
    const pts = new Float32Array(n * 3);
    this.dustVel = [];
    for (let i = 0; i < n; i++) {
      pts.set(this.#dustPoint(), i * 3);
      this.dustVel.push(new THREE.Vector3((Math.random() - 0.5) * 0.05, (Math.random() - 0.6) * 0.04, (Math.random() - 0.5) * 0.05));
    }
    const dgeo = new THREE.BufferGeometry();
    dgeo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    this.dust = new THREE.Points(dgeo, new THREE.PointsMaterial({
      color: 0xffe6c8, size: 0.007, map: dot(), sizeAttenuation: true, transparent: true, opacity: 0.55,
      depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }));
    this.dust.frustumCulled = false;
    this.beam.add(this.dust); // dust lives in beam space (−Z = along the beam)
    parent.add(this.beam);
  }

  #dustPoint() {
    const z = -(0.6 + Math.random() * (DUST_LEN - 0.6));
    const r = Math.sqrt(Math.random()) * -z * BEAM_SLOPE * 0.9;
    const a = Math.random() * Math.PI * 2;
    return [Math.cos(a) * r, Math.sin(a) * r, z];
  }
}

/** Small round soft dot so dust motes aren't square. */
function dot() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

/** Flashlight spill: the faint light a torch throws on things right beside you, outside its beam. */
export const SPILL = { uSpill: { value: 0 }, uSpillColor: { value: new THREE.Color(0xffe2bc).multiplyScalar(2.0) } };

/**
 * Adds the spill to a Lambert material (foliage, trunks): diffuse light from the eye that fades out
 * between 0.6 and 4.5 m. Without it a trunk or bush beside the road, outside the narrow beam and the
 * moonlight, renders as a flat pure-black low-poly shape (the "dark frame" at the edge of the view).
 * Not a real light, so the held items and everything further away are unchanged.
 */
export function addSpill(mat) {
  if (!mat?.isMeshLambertMaterial || mat.userData.spill) return;
  mat.userData.spill = true;
  const prev = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey;
  mat.onBeforeCompile = function (sh, r) {
    prev.call(this, sh, r);
    Object.assign(sh.uniforms, SPILL);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uSpill;\nuniform vec3 uSpillColor;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        {
          float sd = length(vViewPosition);
          float sf = uSpill * (1.0 - smoothstep(0.6, 4.5, sd));
          float face = 0.35 + 0.65 * abs(dot(normal, normalize(vViewPosition)));
          reflectedLight.indirectDiffuse += BRDF_Lambert(diffuseColor.rgb) * uSpillColor * (sf * face);
        }`);
  };
  mat.customProgramCacheKey = function () {
    return `${key.call(this)}+spill`;
  };
  mat.needsUpdate = true;
}

