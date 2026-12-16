import * as THREE from 'three';
import { WIND } from '../../scenes/forest/dressing.js';
import { pathX, heightAt, roadDist, ROAD_HALF } from './layout.js';

// --- canvas alpha masks (white on black; colour comes from material × instance colour) ------

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);
  return [c, g];
}
const tex = (c, srgb = false) => {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
};

function grassMask(rng) {
  const [c, g] = canvas(256, 128);
  g.lineCap = 'round';
  for (let i = 0; i < 70; i++) {
    const x = 16 + rng() * 224, h = 40 + rng() * 86, lean = (rng() - 0.5) * 46;
    const t = (170 + rng() * 85) | 0;
    g.strokeStyle = `rgb(${t},${t},${t})`;
    g.lineWidth = 1 + rng() * 2;
    g.beginPath();
    g.moveTo(x, 128);
    g.quadraticCurveTo(x + lean * 0.25, 128 - h * 0.6, x + lean, 128 - h);
    g.stroke();
    if (rng() > 0.8) { // seed head
      g.lineWidth = 2.5;
      g.beginPath();
      g.moveTo(x + lean, 128 - h);
      g.lineTo(x + lean * 1.1, 128 - h - 9);
      g.stroke();
    }
  }
  return tex(c);
}

/** One fern frond (stem at the bottom, tapering pinnae). */
function fernMask() {
  const [c, g] = canvas(128, 256);
  g.strokeStyle = '#fff';
  g.fillStyle = '#fff';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(64, 256);
  g.quadraticCurveTo(60, 120, 66, 6);
  g.stroke();
  for (let y = 236; y > 14; y -= 9) {
    const t = (256 - y) / 256;
    const len = Math.sin(Math.min(1, t * 1.25) * Math.PI) * 52 + 4;
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(64, y);
      g.quadraticCurveTo(64 + s * len * 0.5, y - 3, 64 + s * len, y - 10 - len * 0.15);
      g.lineTo(64 + s * len * 0.9, y - 4 - len * 0.15);
      g.quadraticCurveTo(64 + s * len * 0.4, y + 3, 64, y + 3);
      g.fill();
    }
  }
  return tex(c);
}

/** Leafless twiggy shrub. */
function bushMask(rng) {
  const [c, g] = canvas(256, 256);
  g.strokeStyle = '#fff';
  g.lineCap = 'round';
  const twig = (x, y, a, len, w, depth) => {
    const x2 = x + Math.sin(a) * len, y2 = y - Math.cos(a) * len;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x2, y2);
    g.stroke();
    if (depth > 0) {
      const n = 2 + (rng() > 0.5 ? 1 : 0);
      for (let i = 0; i < n; i++) twig(x2, y2, a + (rng() - 0.5) * 1.3, len * (0.55 + rng() * 0.2), w * 0.65, depth - 1);
    }
  };
  for (let i = 0; i < 7; i++) twig(128 + (rng() - 0.5) * 30, 256, (rng() - 0.5) * 1.4, 60 + rng() * 40, 4.5, 4);
  return tex(c);
}

/** 2×2 atlas of fallen leaves (colour texture with alpha). */
function leafAtlas(rng) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const cols = ['#3e2c1c', '#4a3822', '#36291d', '#4f4128'];
  for (let i = 0; i < 4; i++) {
    const cx = (i % 2) * 64 + 32, cy = Math.floor(i / 2) * 64 + 32;
    g.save();
    g.translate(cx, cy);
    g.rotate(rng() * Math.PI);
    g.fillStyle = cols[i];
    g.beginPath();
    g.ellipse(0, 0, 8 + i * 2, 25, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(30,20,10,0.8)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(0, -24);
    g.lineTo(0, 27);
    g.stroke();
    g.restore();
  }
  return tex(c, true);
}

// --- materials / geometry -----------------------------------------------------------------

/** Lambert + wind sway (higher vertex → more motion); cards light like the ground they stand on. */
function swayMaterial(params, strength, key) {
  const mat = new THREE.MeshLambertMaterial({ alphaTest: 0.45, side: THREE.DoubleSide, ...params });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = WIND.uWind;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 ip = instanceMatrix[3].xyz;
        float k = uv.y * uv.y * ${strength.toFixed(3)};
        float ph = uWind * 1.2 + ip.x * 0.37 + ip.z * 0.23;
        transformed.x += sin(ph) * k + sin(ph * 2.7) * k * 0.3;
        transformed.z += cos(ph * 0.8) * k * 0.6;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\n  normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);');
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

function merge(parts) {
  const geo = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    geo.setAttribute(name, new THREE.Float32BufferAttribute(parts.flatMap((g) => Array.from(g.attributes[name].array)), name === 'uv' ? 2 : 3));
  }
  let off = 0;
  const idx = [];
  for (const g of parts) {
    idx.push(...Array.from(g.index.array, (i) => i + off));
    off += g.attributes.position.count;
  }
  geo.setIndex(idx);
  return geo;
}

const crossCards = (w, h, n = 2) => merge(Array.from({ length: n }, (_, i) => new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0).rotateY((i * Math.PI) / n)));

/** Fern rosette: 6 arching fronds, each bent in two segments. */
function fernGeometry() {
  const fronds = [];
  for (let k = 0; k < 6; k++) {
    const g = new THREE.PlaneGeometry(0.34, 0.85, 1, 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = (p.getY(i) + 0.425) / 0.85; // 0 base → 1 tip
      const r = t * 0.78;
      p.setXYZ(i, p.getX(i), Math.sin(t * 2.2) * 0.42 - t * t * 0.08, -r); // arch up, droop at the tip
    }
    g.rotateY((k / 6) * Math.PI * 2 + (k % 2) * 0.3);
    fronds.push(g);
  }
  return merge(fronds);
}

function logGeometry() {
  const g = new THREE.CylinderGeometry(0.18, 0.2, 1, 9, 3, false);
  g.rotateZ(Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + Math.sin(p.getX(i) * 3.1) * 0.025);
  g.computeVertexNormals();
  return g;
}

export function stumpGeometry() {
  const g = new THREE.CylinderGeometry(0.22, 0.34, 0.55, 10, 2, false).translate(0, 0.275, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const flare = y < 0.05 ? 1 + Math.max(0, Math.sin(a * 5)) * 0.45 : 1;
    const top = y > 0.5 ? (Math.sin(a * 3) * 0.04) : 0; // broken, uneven top
    p.setXYZ(i, p.getX(i) * flare, y + top, p.getZ(i) * flare);
  }
  g.computeVertexNormals();
  return g;
}

// --- scatter ---------------------------------------------------------------------------------

/**
 * Builds all ground cover. `free(x, z, r)` says whether a spot is clear of props/landmarks.
 * Returns { group, colliders: [{type, ...}] } (logs/stumps inside the walkable corridor).
 */
export function buildVegetation(rng, { barkMat, free, zFrom, zTo, corridor, stumps = [], logs = true }) {
  const group = new THREE.Group();
  group.name = 'vegetation';
  const colliders = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
  const col = new THREE.Color();

  /** Random spot: z in range, lateral offset drawn by `lat()` (signed). */
  const spot = (lat, r = 0.3, tries = 12) => {
    for (let i = 0; i < tries; i++) {
      const z = zFrom + (zTo - zFrom) * rng();
      const x = pathX(z) + lat();
      if (free(x, z, r)) return [x, z];
    }
    return null;
  };
  const side = () => (rng() > 0.5 ? 1 : -1);
  const shoulder = () => side() * (ROAD_HALF - 0.25 + rng() * 5.5);
  const deep = () => side() * (4 + rng() * 22);

  const inst = (geo, mat, n, fill, name) => {
    const im = new THREE.InstancedMesh(geo, mat, n);
    let k = 0;
    for (let i = 0; i < n; i++) if (fill(k, im)) k++;
    im.count = k;
    im.computeBoundingSphere();
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.name = name;
    group.add(im);
    return im;
  };

  // Dry grass: thick along the shoulders, scattered under the trees; a few tufts in road cracks.
  const grass = swayMaterial({ alphaMap: grassMask(rng), color: 0x7d7462 }, 0.1, 'tlf-grass');
  const gi = inst(crossCards(1.0, 0.62), grass, 2600, (k, im) => {
    const pt = spot(rng() < 0.62 ? shoulder : rng() < 0.08 ? () => (rng() - 0.5) * 3.6 : deep, 0.2, 4);
    if (!pt) return false;
    const [x, z] = pt;
    const onRoad = roadDist(x, z) < ROAD_HALF - 0.2;
    const sc = onRoad ? 0.4 + rng() * 0.3 : 0.6 + rng() * 0.9;
    q.setFromAxisAngle(_up, rng() * Math.PI);
    m.compose(p.set(x, heightAt(x, z) - 0.02, z), q, s.set(sc, sc * (0.7 + rng() * 0.7), sc));
    im.setMatrixAt(k, m);
    im.setColorAt(k, col.setHSL(0.1 + rng() * 0.04, 0.16 + rng() * 0.14, 0.24 + rng() * 0.18));
    return true;
  }, 'grass');

  // Ferns: under the trees and on the outer shoulder, never on the road.
  const fern = swayMaterial({ alphaMap: fernMask(), color: 0x5d6a4c }, 0.05, 'tlf-fern');
  const fi = inst(fernGeometry(), fern, 520, (k, im) => {
    const pt = spot(() => side() * (ROAD_HALF + 1.4 + rng() * 20), 0.5, 6);
    if (!pt) return false;
    const [x, z] = pt;
    const sc = 0.7 + rng() * 0.8;
    q.setFromAxisAngle(_up, rng() * Math.PI * 2);
    m.compose(p.set(x, heightAt(x, z) - 0.03, z), q, s.set(sc, sc * (0.8 + rng() * 0.4), sc));
    im.setMatrixAt(k, m);
    im.setColorAt(k, col.setHSL(0.17 + rng() * 0.08, 0.2 + rng() * 0.2, 0.22 + rng() * 0.16));
    return true;
  }, 'ferns');

  // Dead shrubs.
  const bush = swayMaterial({ alphaMap: bushMask(rng), color: 0x5a4c40, alphaTest: 0.35 }, 0.05, 'tlf-bush');
  const bi = inst(crossCards(1.4, 1.3, 3), bush, 240, (k, im) => {
    const pt = spot(() => side() * (ROAD_HALF + 1.2 + rng() * 14), 0.6, 6);
    if (!pt) return false;
    const [x, z] = pt;
    const sc = 0.6 + rng() * 0.8;
    q.setFromAxisAngle(_up, rng() * Math.PI);
    m.compose(p.set(x, heightAt(x, z) - 0.05, z), q, s.set(sc, sc * (0.8 + rng() * 0.5), sc));
    im.setMatrixAt(k, m);
    im.setColorAt(k, col.setHSL(0.07, 0.15, 0.2 + rng() * 0.15));
    return true;
  }, 'bushes');

  // Leaf litter on the road and shoulders (flat quads, 2×2 atlas via per-instance UV offset).
  const leafGeo = new THREE.PlaneGeometry(0.085, 0.085).rotateX(-Math.PI / 2);
  leafGeo.attributes.uv.array.forEach((v, i, a) => (a[i] = v * 0.5));
  const leafTex = leafAtlas(rng);
  const leafMat = new THREE.MeshLambertMaterial({ map: leafTex, alphaTest: 0.5, side: THREE.DoubleSide });
  const leafOffset = new Float32Array(1400 * 2);
  const li = inst(leafGeo, leafMat, 1400, (k, im) => {
    const z = zFrom + (zTo - zFrom) * rng();
    const x = pathX(z) + (rng() > 0.5 ? 1 : -1) * (ROAD_HALF + 1.2) * Math.pow(rng(), 0.45); // denser towards the edges
    e.set((rng() - 0.5) * 0.3, rng() * Math.PI * 2, (rng() - 0.5) * 0.3);
    q.setFromEuler(e);
    const sc = 0.8 + rng() * 0.9;
    m.compose(p.set(x, heightAt(x, z) + 0.045, z), q, s.setScalar(sc));
    im.setMatrixAt(k, m);
    im.setColorAt(k, col.setScalar(0.35 + rng() * 0.45));
    leafOffset.set([(k % 2) * 0.5, (Math.floor(k / 2) % 2) * 0.5], k * 2);
    return true;
  }, 'leaf-litter');
  leafGeo.setAttribute('aOff', new THREE.InstancedBufferAttribute(leafOffset, 2));
  leafMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aOff;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n  vMapUv += aOff;');
  };
  leafMat.customProgramCacheKey = () => 'tlf-leaves';
  li.receiveShadow = true;

  // Fallen logs (off when the fallen_spruce models are used) and stumps (bark), colliders when
  // inside the walkable corridor.
  const logMat = barkMat.clone();
  logMat.color.set(0x5a534c);
  const lg = logs && inst(logGeometry(), logMat, 34, (k, im) => {
    const pt = spot(() => side() * (ROAD_HALF + 1.0 + rng() * 16), 2.2, 8);
    if (!pt) return false;
    const [x, z] = pt;
    const len = 2.5 + rng() * 3, rad = 0.8 + rng() * 0.8;
    const yaw = rng() * Math.PI;
    q.setFromEuler(e.set(0, yaw, (rng() - 0.5) * 0.08));
    const y = heightAt(x, z) + 0.12 * rad;
    m.compose(p.set(x, y, z), q, s.set(len, rad, rad));
    im.setMatrixAt(k, m);
    if (roadDist(x, z) < corridor + 1) colliders.push({ type: 'box', position: p.clone(), size: new THREE.Vector3(len, 0.36 * rad, 0.36 * rad), quaternion: q.clone() });
    return true;
  }, 'logs');
  if (lg) lg.castShadow = lg.receiveShadow = true;

  const stumpMat = barkMat.clone();
  stumpMat.color.set(0x6a625a);
  const st = inst(stumpGeometry(), stumpMat, 46 + stumps.length, (k, im) => {
    if (k < stumps.length) { // fixed stumps (e.g. the radio stump)
      const f = stumps[k];
      q.setFromAxisAngle(_up, f.rotY ?? 0);
      im.setMatrixAt(k, m.compose(p.set(f.x, heightAt(f.x, f.z) - 0.04, f.z), q, s.set(f.scale, f.scale * 1.15, f.scale)));
      return true;
    }
    const pt = spot(() => side() * (ROAD_HALF + 0.9 + rng() * 18), 0.8, 8);
    if (!pt) return false;
    const [x, z] = pt;
    const sc = 0.7 + rng() * 0.8;
    q.setFromAxisAngle(_up, rng() * 6.28);
    const y = heightAt(x, z) - 0.04;
    m.compose(p.set(x, y, z), q, s.set(sc, sc * (0.7 + rng() * 0.8), sc));
    im.setMatrixAt(k, m);
    if (roadDist(x, z) < corridor + 1) colliders.push({ type: 'cylinder', position: p.clone().setY(y + 0.3), radius: 0.28 * sc, height: 0.6 });
    return true;
  }, 'stumps');
  st.receiveShadow = true;

  return { group, colliders, leafTexture: leafTex };
}

/** Snaps an existing instanced mesh's instances onto the terrain (keeps rotation/scale). */
export function dropOnTerrain(im, lift = 0) {
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  for (let i = 0; i < im.count; i++) {
    im.getMatrixAt(i, m);
    m.decompose(p, q, s);
    p.y = heightAt(p.x, p.z) + lift;
    im.setMatrixAt(i, m.compose(p, q, s));
  }
  im.instanceMatrix.needsUpdate = true;
  im.computeBoundingSphere();
}

const _up = new THREE.Vector3(0, 1, 0);
