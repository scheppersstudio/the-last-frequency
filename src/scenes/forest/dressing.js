import * as THREE from 'three';

/** Shared wind clock for the sway shaders (set once per frame by the scene). */
export const WIND = { uWind: { value: 0 } };

/** Dry grass / weed blades on a transparent canvas (one 256×128 card texture). */
function grassTexture(rng) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, 256, 128);
  g.lineCap = 'round';
  for (let i = 0; i < 46; i++) {
    const x = 20 + rng() * 216;
    const h = 40 + rng() * 84;
    const lean = (rng() - 0.5) * 40;
    const t = (150 + rng() * 105) | 0; // alpha mask (white on black): colour comes from the material
    g.strokeStyle = `rgb(${t},${t},${t})`;
    g.lineWidth = 1.2 + rng() * 2.2;
    g.beginPath();
    g.moveTo(x, 128);
    g.quadraticCurveTo(x + lean * 0.3, 128 - h * 0.6, x + lean, 128 - h);
    g.stroke();
    if (rng() > 0.75) {
      // seed head / weed fork
      g.beginPath();
      g.moveTo(x + lean * 0.6, 128 - h * 0.75);
      g.lineTo(x + lean * 0.6 + (rng() - 0.5) * 22, 128 - h * 0.95);
      g.stroke();
    }
  }
  return new THREE.CanvasTexture(c);
}

/** Lambert + vertex sway: the higher the vertex (uv.y), the more it moves. */
function swayMaterial(params, strength) {
  const mat = new THREE.MeshLambertMaterial(params);
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = WIND.uWind;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 ip = instanceMatrix[3].xyz;
        #else
          vec3 ip = vec3(0.0);
        #endif
        float k = uv.y * uv.y * ${strength.toFixed(3)};
        float ph = uWind * 1.3 + ip.x * 0.37 + ip.z * 0.23;
        transformed.x += sin(ph) * k + sin(ph * 2.7) * k * 0.3;
        transformed.z += cos(ph * 0.8) * k * 0.6;`);
    // Cards light like the ground: world-up normal on both faces (DoubleSide would flip it).
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\n  normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);');
  };
  return mat;
}

/** Crossed-quad card (2 planes), grounded at y=0. */
function crossCard(w, h) {
  const a = new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0);
  const b = a.clone().rotateY(Math.PI / 2);
  const geo = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const arr = new Float32Array([...a.attributes[name].array, ...b.attributes[name].array]);
    geo.setAttribute(name, new THREE.BufferAttribute(arr, a.attributes[name].itemSize));
  }
  const ia = a.index.array;
  geo.setIndex([...ia, ...Array.from(ia, (i) => i + 4)]);
  // Point normals up so the cards light like the ground they stand on.
  geo.attributes.normal.array.fill(0).forEach((_, i, arr) => i % 3 === 1 && (arr[i] = 1));
  return geo;
}

/** Instanced dry grass / weed clumps along the path edges and scattered off-path. */
export function buildGrass(rng, pathX, zFrom, zTo, count = 700) {
  const mat = swayMaterial({ alphaMap: grassTexture(rng), alphaTest: 0.4, side: THREE.DoubleSide, color: 0x766f62 }, 0.09);
  const im = new THREE.InstancedMesh(crossCard(0.9, 0.55), mat, count);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < count; i++) {
    const z = zFrom + (zTo - zFrom) * rng();
    // most clumps hug the path edge (1.2–3.5 m), the rest spread into the trees
    const off = rng() < 0.7 ? 1.2 + rng() * 2.3 : 3.5 + rng() * 11;
    p.set(pathX(z) + off * (rng() > 0.5 ? 1 : -1), 0, z);
    q.setFromAxisAngle(up, rng() * Math.PI);
    const k = 0.6 + rng() * 0.9;
    m.compose(p, q, s.set(k, k * (0.7 + rng() * 0.6), k));
    im.setMatrixAt(i, m);
  }
  im.computeBoundingSphere();
  im.matrixAutoUpdate = false;
  im.name = 'grass';
  return im;
}

/** Fallen branches: one bent low-poly limb, instanced (no shadows, no colliders). */
export function buildBranches(rng, pathX, zFrom, zTo, material, count = 70) {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.8, 0.04, 0), new THREE.Vector3(-0.2, 0.07, 0.08),
    new THREE.Vector3(0.35, 0.05, -0.05), new THREE.Vector3(0.85, 0.03, 0.1),
  ]);
  const geo = new THREE.TubeGeometry(curve, 6, 0.035, 5, false);
  const twig = new THREE.CylinderGeometry(0.006, 0.018, 0.5, 4).rotateZ(Math.PI / 2.6).translate(0.05, 0.12, 0.05);
  const merged = new THREE.BufferGeometry();
  const parts = [geo.toNonIndexed(), twig.toNonIndexed()];
  for (const name of ['position', 'normal', 'uv']) {
    merged.setAttribute(name, new THREE.BufferAttribute(new Float32Array(parts.flatMap((g) => [...g.attributes[name].array])), name === 'uv' ? 2 : 3));
  }
  const im = new THREE.InstancedMesh(merged, material, count);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const z = zFrom + (zTo - zFrom) * rng();
    const off = rng() < 0.6 ? 0.9 + rng() * 2.5 : 3 + rng() * 9;
    p.set(pathX(z) + off * (rng() > 0.5 ? 1 : -1), 0, z);
    q.setFromEuler(e.set(0, rng() * Math.PI * 2, (rng() - 0.5) * 0.1));
    const k = 0.6 + rng() * 1.1;
    m.compose(p, q, s.set(k, 0.8 + rng() * 0.5, 0.8 + rng() * 0.5));
    im.setMatrixAt(i, m);
  }
  im.receiveShadow = true;
  im.computeBoundingSphere();
  im.matrixAutoUpdate = false;
  im.name = 'branches';
  return im;
}

/** Soft round puff texture for fog cards. */
export function puffTexture(size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.45, 'rgba(255,255,255,0.45)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

/**
 * Light ground fog around the tower base + a wide red scatter glow that pulses with the
 * aviation lights, so the lights "bleed" through the fog. Points = one draw for all puffs.
 */
export function buildTowerFog(rng, center, height) {
  const tex = puffTexture();
  const n = 14;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2;
    const r = 2 + rng() * 9;
    pos.set([center.x + Math.cos(a) * r, 0.8 + rng() * 3.5, center.z + Math.sin(a) * r + 3], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const fog = new THREE.Points(geo, new THREE.PointsMaterial({
    map: tex, size: 9, sizeAttenuation: true, color: 0x3a465c, transparent: true, opacity: 0.16, depthWrite: false,
  }));
  fog.name = 'tower-fog';

  const glowMat = new THREE.SpriteMaterial({
    map: tex, color: 0xff2a14, transparent: true, opacity: 0.0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  const glow = new THREE.Sprite(glowMat);
  glow.position.set(center.x, height * 0.82, center.z);
  glow.scale.setScalar(9);
  return { fog, glow };
}

/** Warm cabin window: emissive pane only (bloom makes the halo, no extra sprite draw). */
export function buildWindowGlow(width = 0.7, height = 0.55) {
  const pane = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 0.9, 0.34), fog: true }),
  );
  pane.userData.pane = pane;
  return pane;
}
