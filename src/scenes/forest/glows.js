import * as THREE from 'three';
import { glowTexture } from './textures.js';

const MAX = 64; // N4 trail lamps add 2 per lamp

/**
 * Every soft light glow of the forest (headlight, radio screen + LEDs, cabin window, relay lamp,
 * tower aviation lights + their fog halos, crate, recharge cells) as ONE instanced draw of
 * camera-facing quads. Replaces ~12 separate sprites/points.
 *  - each glow is pulled a little towards the camera so it is never half-buried in the surface
 *    it sits on (the old sprites cut the hood in half),
 *  - per-glow fog: lights pierce fog, so they fade with only a fraction of the scene density.
 */
export class GlowBatch {
  /** opts (draw budget pass): {map, blending, alphaPow, name} — e.g. a batch of normal-blended smoke puffs. */
  constructor(max = MAX, { map = null, blending = THREE.AdditiveBlending, alphaPow = 2, name = 'glows' } = {}) {
    this.max = max;
    this.n = 0;
    const quad = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute('position', quad.attributes.position);
    geo.setAttribute('uv', quad.attributes.uv);
    this.pos = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.col = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); // rgb, alpha
    this.par = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2); // size, fog share
    for (const a of [this.pos, this.col, this.par]) a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iPos', this.pos);
    geo.setAttribute('iCol', this.col);
    geo.setAttribute('iPar', this.par);
    geo.instanceCount = 0;
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending,
      uniforms: { uMap: { value: map ?? glowTexture(64) }, uFog: { value: 0.03 }, uPow: { value: alphaPow } },
      vertexShader: /* glsl */ `
        attribute vec3 iPos; attribute vec4 iCol; attribute vec2 iPar;
        uniform float uFog;
        varying vec2 vUv; varying vec4 vCol;
        void main() {
          vUv = uv;
          vec4 mv = viewMatrix * vec4(iPos, 1.0);
          float d = -mv.z;
          mv.xyz += normalize(-mv.xyz) * min(iPar.x * 0.4, d * 0.5);
          mv.xy += position.xy * iPar.x;
          float f = exp(-uFog * uFog * d * d * iPar.y);
          vCol = vec4(iCol.rgb, iCol.a * f);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap; uniform float uPow; varying vec2 vUv; varying vec4 vCol;
        void main() {
          float a = pow(texture2D(uMap, vUv).a, uPow);
          gl_FragColor = vec4(vCol.rgb, a * vCol.a);
        }`,
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.name = name;
  }

  /**
   * @param {THREE.Vector3} position world position
   * @param {THREE.Color|number} color (may be > 1 for bloom)
   * @param {number} size quad size in metres
   * @param {{opacity?: number, fog?: number}} [o] fog: share of the scene fog density (0..1)
   * @returns {Glow}
   */
  add(position, color, size, { opacity = 1, fog = 0.35 } = {}) {
    if (this.n >= this.max) throw new Error('GlowBatch full');
    const g = new Glow(this, this.n++, position, new THREE.Color(color), size, opacity, fog);
    g.write();
    this.mesh.geometry.instanceCount = this.n;
    return g;
  }

  /** Call once a frame with the scene fog density. */
  update(fogDensity) {
    this.material.uniforms.uFog.value = fogDensity;
    this.pos.needsUpdate = this.col.needsUpdate = this.par.needsUpdate = true;
  }
}

class Glow {
  constructor(batch, i, position, color, size, opacity, fog) {
    Object.assign(this, { batch, i, position: position.clone(), color, size, opacity, fog, visible: true });
  }

  /** Copy the fields into the instance buffers (set fields, then call this). */
  write() {
    const { batch: b, i } = this;
    b.pos.setXYZ(i, this.position.x, this.position.y, this.position.z);
    const a = this.visible ? this.opacity : 0;
    b.col.setXYZW(i, this.color.r, this.color.g, this.color.b, a);
    b.par.setXY(i, this.size, this.fog);
  }

  set(opacity, size = this.size) {
    this.opacity = opacity;
    this.size = size;
    this.write();
  }
}
