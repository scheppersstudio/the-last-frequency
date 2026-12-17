import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Small deterministic RNG (mulberry32) so the dressing is the same every load. */
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Merges a list of geometries (all converted to non-indexed when needed). */
export function merge(geos) {
  const anyFlat = geos.some((g) => !g.index);
  const list = geos.map((g) => (anyFlat && g.index ? g.toNonIndexed() : g));
  for (const g of list) {
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  }
  const out = mergeGeometries(list);
  geos.forEach((g) => g.dispose());
  return out;
}

/**
 * The Lost: a static human silhouette made of light. One merged mesh, hologram shader
 * (fresnel rim, rising scan lines, flicker and glitch slices). update(t, near) animates it.
 * girl: true -> Mara: slimmer build, long hair (scale it to ~1.5 m where it is placed).
 * Also usable on any geometry: hologramMaterial().
 */
export function buildHologram({ girl = false } = {}) {
  const parts = [];
  const cap = (r, len, x, y, z, rx = 0, rz = 0) => {
    const g = new THREE.CapsuleGeometry(r, len, 4, 10);
    g.rotateX(rx);
    g.rotateZ(rz);
    g.translate(x, y, z);
    parts.push(g);
  };
  const head = new THREE.SphereGeometry(0.105, 14, 10);
  head.scale(0.9, 1.12, 1);
  head.translate(0, 1.6, 0.01);
  parts.push(head);
  cap(0.045, 0.08, 0, 1.45, 0); // neck
  cap(0.16, 0.36, 0, 1.17, 0); // chest
  cap(0.14, 0.18, 0, 0.88, 0); // hips
  for (const k of [-1, 1]) {
    cap(0.065, 0.36, k * 0.09, 0.56, 0.0, 0, k * 0.03); // thigh
    cap(0.05, 0.36, k * 0.1, 0.2, -0.01); // shin
    cap(0.045, 0.24, k * 0.22, 1.2, 0, 0, k * 0.12); // upper arm
    cap(0.038, 0.24, k * 0.25, 0.9, 0.03, -0.12, k * 0.05); // forearm
  }
  if (girl) {
    const hair = new THREE.CapsuleGeometry(0.1, 0.22, 4, 10);
    hair.scale(1.05, 1, 0.75);
    hair.translate(0, 1.5, -0.045);
    parts.push(hair);
  }
  const geo = merge(parts);
  if (girl) geo.scale(0.86, 1, 0.86);
  const mat = hologramMaterial();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 2;
  return {
    mesh,
    update(t, near) {
      mat.uniforms.uTime.value = t;
      mat.uniforms.uNear.value = near;
      // drops out for a frame now and then, like a bad signal
      mat.uniforms.uFade.value = Math.sin(t * 2.3) * Math.sin(t * 5.1) > 0.85 ? 0.15 : 1;
    },
  };
}

/** The hologram shader (fresnel rim, scan lines, flicker, glitch slices). uFade 0..1, uNear 0..1. */
export function hologramMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uNear: { value: 0 }, uFade: { value: 1 } },
    vertexShader: /* glsl */ `
      uniform float uTime; uniform float uNear;
      varying vec3 vN; varying vec3 vV; varying float vY;
      void main() {
        vec3 p = position;
        float slice = step(0.92, fract(sin(floor(p.y * 14.0) * 37.1 + floor(uTime * 6.0) * 11.7) * 4375.5));
        p.x += slice * (0.03 + uNear * 0.06) * sin(uTime * 40.0);
        vY = p.y;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uNear; uniform float uFade;
      varying vec3 vN; varying vec3 vV; varying float vY;
      void main() {
        float fr = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.6);
        float scan = 0.55 + 0.45 * step(0.5, fract(vY * 60.0 - uTime * 1.5));
        float band = smoothstep(0.0, 0.08, fract(vY * 0.7 - uTime * 0.35)) * 0.6 + 0.4;
        float flick = 0.82 + 0.18 * sin(uTime * 31.0) * sin(uTime * 7.7);
        float a = (0.1 + fr * 0.9) * scan * band * flick * uFade;
        vec3 col = mix(vec3(0.25, 0.6, 1.0), vec3(0.75, 0.92, 1.0), fr);
        gl_FragColor = vec4(col * a * (0.55 + uNear * 0.35), 1.0);
      }`,
  });
}

/**
 * The same hologram look for a textured, skinned character (Mara): the albedo keeps face and
 * clothing readable. Returns { solid, depth }: draw `depth` first so only the front surface glows.
 */
export function characterHologramMaterials(map) {
  map?.updateMatrix();
  const uniforms = {
    uTime: { value: 0 }, uNear: { value: 0 }, uFade: { value: 1 },
    uMap: { value: map }, uUv: { value: map?.matrix ?? new THREE.Matrix3() },
  };
  const vertexShader = /* glsl */ `
    #include <common>
    #include <skinning_pars_vertex>
    uniform float uTime; uniform float uNear; uniform mat3 uUv;
    varying vec3 vN; varying vec3 vV; varying vec2 vMap; varying float vY;
    void main() {
      #include <beginnormal_vertex>
      #include <skinbase_vertex>
      #include <skinnormal_vertex>
      #include <defaultnormal_vertex>
      #include <begin_vertex>
      #include <skinning_vertex>
      vec4 w = modelMatrix * vec4(transformed, 1.0);
      vY = w.y;
      vec4 mv = viewMatrix * w;
      float slice = step(0.92, fract(sin(floor(w.y * 14.0) * 37.1 + floor(uTime * 6.0) * 11.7) * 4375.5));
      mv.x += slice * (0.02 + uNear * 0.03) * sin(uTime * 40.0);
      vN = normalize(transformedNormal);
      vV = -mv.xyz;
      vMap = (uUv * vec3(uv, 1.0)).xy;
      gl_Position = projectionMatrix * mv;
    }`;
  const fragmentShader = /* glsl */ `
    uniform float uTime; uniform float uNear; uniform float uFade; uniform sampler2D uMap;
    varying vec3 vN; varying vec3 vV; varying vec2 vMap; varying float vY;
    void main() {
      float fr = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 3.0);
      float detail = smoothstep(0.05, 0.7, sqrt(dot(texture2D(uMap, vMap).rgb, vec3(0.3, 0.59, 0.11))));
      float scan = 0.7 + 0.3 * step(0.5, fract(vY * 60.0 - uTime * 1.5));
      float band = smoothstep(0.0, 0.08, fract(vY * 0.7 - uTime * 0.35)) * 0.4 + 0.6;
      float flick = 0.85 + 0.15 * sin(uTime * 31.0) * sin(uTime * 7.7);
      float a = (0.1 + detail * 0.8 + fr * 0.65) * scan * band * flick * uFade;
      vec3 col = mix(vec3(0.22, 0.55, 1.0), vec3(0.75, 0.92, 1.0), clamp(fr + detail * 0.45, 0.0, 1.0));
      gl_FragColor = vec4(col * a * (0.6 + uNear * 0.15), 1.0);
    }`;
  const base = { uniforms, vertexShader, fragmentShader, transparent: true };
  return {
    solid: new THREE.ShaderMaterial({ ...base, depthWrite: false, blending: THREE.AdditiveBlending }),
    depth: new THREE.ShaderMaterial({ ...base, colorWrite: false }),
  };
}

/** Irregular flat puddle shapes (one merged geometry). spots: [{x, z, r}]. */
export function puddleGeometry(spots, rand) {
  const geos = spots.map(({ x, z, r }) => {
    const n = 18;
    const shape = new THREE.Shape();
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      const k = r * (0.65 + rand() * 0.45) * (i === n ? 1 : 1);
      const px = Math.cos(a) * k * 1.4;
      const pz = Math.sin(a) * k;
      if (i === 0) shape.moveTo(px, pz);
      else shape.lineTo(px, pz);
    }
    const g = new THREE.ShapeGeometry(shape);
    g.rotateX(-Math.PI / 2);
    g.rotateY(rand() * Math.PI);
    g.translate(x, 0.006, z);
    return g;
  });
  return merge(geos);
}

/** Rubble chunks + fallen ceiling slabs, in the wall material. items: [{x, z, n, spread}]. */
export function debrisGeometry(items, rand) {
  const geos = [];
  for (const { x, z, n = 8, spread = 0.8, slab = false } of items) {
    for (let i = 0; i < n; i++) {
      const s = 0.05 + rand() * 0.16;
      const g = new THREE.DodecahedronGeometry(s, 0);
      const p = g.attributes.position;
      for (let v = 0; v < p.count; v++) p.setXYZ(v, p.getX(v) * (0.7 + rand() * 0.6), p.getY(v) * (0.5 + rand() * 0.4), p.getZ(v) * (0.7 + rand() * 0.6));
      g.computeVertexNormals();
      g.rotateY(rand() * 6);
      g.translate(x + (rand() - 0.5) * spread * 2, s * 0.35, z + (rand() - 0.5) * spread * 2);
      geos.push(g);
    }
    if (slab) {
      const g = new THREE.BoxGeometry(0.9 + rand() * 0.5, 0.06, 0.6 + rand() * 0.3);
      g.rotateZ(0.25 + rand() * 0.2);
      g.rotateY(rand() * 3);
      g.translate(x, 0.18, z);
      geos.push(g);
    }
  }
  return merge(geos);
}

/** Sagging cables between ceiling points (catenary tubes). spans: [[ax, ay, az, bx, by, bz, sag]]. */
export function cableGeometry(spans) {
  const geos = spans.map(([ax, ay, az, bx, by, bz, sag = 0.5]) => {
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      pts.push(new THREE.Vector3(ax + (bx - ax) * t, ay + (by - ay) * t - Math.sin(t * Math.PI) * sag, az + (bz - az) * t));
    }
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.018, 5, false);
  });
  return merge(geos);
}

/** Scattered paper sheets on the floor. */
export function paperGeometry(spots, rand) {
  const geos = [];
  for (const { x, z, n = 4, spread = 0.7 } of spots) {
    for (let i = 0; i < n; i++) {
      const g = new THREE.PlaneGeometry(0.21, 0.297);
      g.rotateX(-Math.PI / 2);
      g.rotateY(rand() * 6.28);
      g.translate(x + (rand() - 0.5) * spread * 2, 0.008 + i * 0.001, z + (rand() - 0.5) * spread * 2);
      geos.push(g);
    }
  }
  return merge(geos);
}

let _paper = null;
/** Typed page texture (canvas, shared). */
export function paperTexture() {
  if (_paper) return _paper;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 180;
  const g = c.getContext('2d');
  g.fillStyle = '#cfc8b6';
  g.fillRect(0, 0, 128, 180);
  g.fillStyle = 'rgba(40, 40, 50, 0.75)';
  g.fillRect(14, 14, 60, 6);
  for (let y = 32; y < 168; y += 7) g.fillRect(14, y, 70 + ((y * 37) % 30), 2);
  for (let i = 0; i < 160; i++) {
    g.fillStyle = `rgba(90, 70, 40, ${Math.random() * 0.12})`;
    g.fillRect(Math.random() * 128, Math.random() * 180, 2 + Math.random() * 8, 2 + Math.random() * 6);
  }
  _paper = new THREE.CanvasTexture(c);
  _paper.colorSpace = THREE.SRGBColorSpace;
  return _paper;
}
