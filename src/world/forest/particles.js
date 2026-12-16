import * as THREE from 'three';

/**
 * Drifting dust/ash motes and a few falling leaves around the camera. Both are one Points
 * draw each; positions wrap inside a box that follows the camera, all motion is in the shader.
 */
const VERT = /* glsl */ `
  uniform float uTime, uSize; uniform vec3 uCam, uBox, uDrift;
  attribute vec4 seed;
  varying float vA; varying float vRot; varying float vFlip;
  #include <fog_pars_vertex>
  void main() {
    vec3 p = position + uDrift * uTime;
    p.x += sin(uTime * 0.7 + seed.x * 6.28) * 0.35 * seed.w;
    p.z += cos(uTime * 0.5 + seed.y * 6.28) * 0.35 * seed.w;
    p = mod(p - uCam + uBox * 0.5, uBox) - uBox * 0.5 + uCam;
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    float d = -mvPosition.z;
    gl_PointSize = uSize * (0.6 + seed.z) * 300.0 / max(d, 0.5);
    vA = smoothstep(0.4, 1.5, d) * (1.0 - smoothstep(uBox.x * 0.3, uBox.x * 0.5, d));
    vRot = uTime * (0.6 + seed.x * 2.0) + seed.y * 6.28;
    vFlip = cos(uTime * (1.2 + seed.z * 2.0) + seed.x * 6.28);
    #include <fog_vertex>
  }`;

const DUST_FRAG = /* glsl */ `
  uniform vec3 uColor; varying float vA; varying float vRot; varying float vFlip;
  #include <fog_pars_fragment>
  void main() {
    float r = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, r) * vA;
    gl_FragColor = vec4(uColor, a * 0.55);
    #include <fog_fragment>
  }`;

const LEAF_FRAG = /* glsl */ `
  uniform vec3 uColor; uniform sampler2D uMap; varying float vA; varying float vRot; varying float vFlip;
  #include <fog_pars_fragment>
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float c = cos(vRot), s = sin(vRot);
    p = mat2(c, -s, s, c) * p;
    p.x /= max(abs(vFlip), 0.15); // tumbling
    if (abs(p.x) > 0.5) discard;
    vec4 t = texture2D(uMap, (p + 0.5) * 0.5);
    if (t.a < 0.5) discard;
    gl_FragColor = vec4(t.rgb * uColor, vA);
    #include <fog_fragment>
  }`;

function points(count, box, rng, { size, color, drift, frag, map = null, blending = THREE.NormalBlending }) {
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    pos.set([(rng() - 0.5) * box.x, rng() * box.y, (rng() - 0.5) * box.z], i * 3);
    seed.set([rng(), rng(), rng(), 0.4 + rng()], i * 4);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
  const mat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 }, uSize: { value: size }, uCam: { value: new THREE.Vector3() }, uBox: { value: box.clone() },
      uDrift: { value: drift.clone() }, uColor: { value: new THREE.Color(color) }, uMap: { value: map },
    }]),
    vertexShader: VERT, fragmentShader: frag, transparent: true, depthWrite: false, fog: true, blending,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 3;
  return pts;
}

export class ForestParticles {
  constructor(rng, leafTexture) {
    this.group = new THREE.Group();
    this.group.name = 'particles';
    this.dust = points(700, new THREE.Vector3(26, 7, 26), rng, {
      size: 0.018, color: 0xa8b4c8, drift: new THREE.Vector3(0.12, -0.05, 0.05), frag: DUST_FRAG, blending: THREE.AdditiveBlending,
    });
    this.leaves = points(45, new THREE.Vector3(22, 9, 22), rng, {
      size: 0.12, color: 0x8a8a8a, drift: new THREE.Vector3(0.25, -0.55, 0.1), frag: LEAF_FRAG, map: leafTexture,
    });
    this.group.add(this.dust, this.leaves);
  }

  update(camera, time) {
    for (const p of [this.dust, this.leaves]) {
      const u = p.material.uniforms;
      u.uTime.value = time;
      u.uCam.value.copy(camera.position);
      u.uCam.value.y = camera.position.y + u.uBox.value.y * 0.35; // box spans roughly ground → treetop-ish
    }
  }
}
