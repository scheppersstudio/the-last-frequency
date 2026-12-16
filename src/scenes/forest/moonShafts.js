import * as THREE from 'three';

/**
 * Moonlight shafts through gaps in the canopy: long soft additive ribbons along the moon (shadow
 * light) direction, each one turned about its own axis to face the camera so it reads as a volume.
 * All shafts are one merged geometry = one draw. They fade out close to the camera (no flat card
 * edge in your face), into the ground at the bottom and into the canopy at the top, and with fog.
 *
 * @param {() => number} rng
 * @param {THREE.Vector3} moonDir unit vector towards the moon (shadow light)
 * @param {{x:number, z:number, y:number, len:number, width:number}[]} spots ground hit points
 */
export function buildMoonShafts(rng, moonDir, spots) {
  const up = moonDir.clone().normalize();
  const quads = spots.length;
  const pos = new Float32Array(quads * 4 * 3);
  const centre = new Float32Array(quads * 4 * 3);
  const axis = new Float32Array(quads * 4 * 4); // xyz + length
  const extra = new Float32Array(quads * 4 * 2); // width, seed
  const index = [];
  const corners = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
  spots.forEach((s, q) => {
    const c = new THREE.Vector3(s.x, s.y, s.z).addScaledVector(up, s.len * 0.5);
    const seed = rng();
    corners.forEach(([x, y], k) => {
      const v = q * 4 + k;
      pos.set([x, y, 0], v * 3);
      centre.set([c.x, c.y, c.z], v * 3);
      axis.set([up.x, up.y, up.z, s.len], v * 4);
      extra.set([s.width, seed], v * 2);
    });
    const b = q * 4;
    index.push(b, b + 1, b + 2, b, b + 2, b + 3);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aCentre', new THREE.BufferAttribute(centre, 3));
  geo.setAttribute('aAxis', new THREE.BufferAttribute(axis, 4));
  geo.setAttribute('aExtra', new THREE.BufferAttribute(extra, 2));
  geo.setIndex(index);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, -30), 200);

  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 }, uFog: { value: 0.03 }, uStrength: { value: 1 },
      uColor: { value: new THREE.Color(0.5, 0.62, 0.95) },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aCentre; attribute vec4 aAxis; attribute vec2 aExtra;
      uniform float uFog;
      varying vec2 vUv; varying float vFade; varying float vSeed;
      void main() {
        vec3 A = aAxis.xyz;
        vec3 toCam = normalize(cameraPosition - aCentre);
        vec3 side = normalize(cross(A, toCam));
        // widen towards the ground: light spreads after the gap in the canopy
        float w = aExtra.x * (0.75 + (0.5 - position.y) * 0.6);
        vec3 wp = aCentre + A * position.y * aAxis.w + side * position.x * w;
        vUv = position.xy + 0.5;
        vSeed = aExtra.y;
        vec4 mv = viewMatrix * vec4(wp, 1.0);
        float d = -mv.z;
        float near = smoothstep(2.0, 7.0, d);
        // grazing view along the shaft axis shows the card edge-on: fade it
        float facing = 1.0 - abs(dot(A, normalize(cameraPosition - wp)));
        vFade = near * exp(-uFog * uFog * d * d * 0.45) * smoothstep(0.02, 0.35, facing);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uStrength; uniform vec3 uColor;
      varying vec2 vUv; varying float vFade; varying float vSeed;
      void main() {
        float across = 1.0 - abs(vUv.x * 2.0 - 1.0);
        across = across * across * (3.0 - 2.0 * across);
        // fade into the ground (bottom) and the canopy (top)
        float along = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.55, vUv.y);
        // slow drifting dust bands inside the beam
        float bands = 0.75 + 0.25 * sin(vUv.y * 9.0 + vUv.x * 3.0 + uTime * 0.35 + vSeed * 20.0);
        float breathe = 0.8 + 0.2 * sin(uTime * 0.21 + vSeed * 6.28);
        float a = across * along * bands * breathe * vFade * uStrength * 0.085;
        gl_FragColor = vec4(uColor, a);
      }`,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'moon-shafts';
  mesh.renderOrder = 3;
  mesh.frustumCulled = false;
  return mesh;
}

/**
 * Moonlit haze deep in the tree walls: two tall ribbons that follow the road ~24 m out on each
 * side plus one across the far end. Additive, brightest a few metres up and drifting slowly,
 * so the nearer trunks stand out as silhouettes instead of melting into flat black (one draw).
 * @param {(z:number) => number} pathX road centre line
 */
export function buildHazeWall(pathX, { zFrom = 16, zTo = -86, off = 24, height = 14 } = {}) {
  const pos = [];
  const index = [];
  const seg = 26;
  const strip = (pts) => {
    const b = pos.length / 3;
    pts.forEach(([x, z]) => pos.push(x, -1, z, x, height, z));
    for (let i = 0; i < pts.length - 1; i++) {
      const a = b + i * 2;
      index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  };
  for (const side of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= seg; i++) {
      const z = zFrom + (zTo - zFrom) * (i / seg);
      pts.push([pathX(z) + side * off, z]);
    }
    strip(pts);
  }
  strip([[pathX(zTo) - off, zTo], [pathX(zTo) + off, zTo]]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  geo.computeBoundingSphere();
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(0.075, 0.1, 0.16) } },
    vertexShader: /* glsl */ `
      varying vec3 vW;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uColor; varying vec3 vW;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        float y = vW.y;
        float band = smoothstep(-0.5, 2.0, y) * (1.0 - smoothstep(3.0, 13.0, y));
        vec2 q = vec2(vW.z * 0.09 + vW.x * 0.09 + uTime * 0.02, y * 0.22);
        float cloud = 0.45 + 0.55 * (n(q) * 0.65 + n(q * 2.7 + 5.0) * 0.35);
        float a = band * cloud;
        gl_FragColor = vec4(uColor, a);
      }`,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'haze-wall';
  mesh.renderOrder = 1;
  return mesh;
}
