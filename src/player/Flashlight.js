import * as THREE from 'three';
import { events } from '../core/EventBus.js';

const BEAM_SLOPE = 0.27; // visible beam radius per metre (narrower than the light cone)
const DUST_LEN = 3.2; // motes only near the lamp, where they would catch the light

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
    // From the left-hand flashlight (ViewModel), just ahead of its lens so the cone never blows out the held items.
    this.light.position.set(-0.16, -0.1, -0.64);
    this.light.target.position.set(0.0, -0.4, -6);
    camera.add(this.light, this.light.target);
    this.#buildBeam(camera);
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
    this.beam.material.uniforms.uK.value = k;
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

  /** Faint visible beam (additive open cone) + floating dust motes inside it. */
  #buildBeam(camera) {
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
          float a = pow(1.0 - vT, 2.2) * smoothstep(0.0, 0.08, vT) * pow(vFacing, 1.6) * 0.05 * uK;
          gl_FragColor = vec4(uColor * a, 1.0);
        }`,
    });
    this.beam = new THREE.Mesh(geo, mat);
    this.beam.frustumCulled = false;
    this.beam.renderOrder = 5;
    const origin = this.light.position;
    const dir = this.light.target.position.clone().sub(origin).normalize();
    this.beam.position.copy(origin);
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
    camera.add(this.beam);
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
