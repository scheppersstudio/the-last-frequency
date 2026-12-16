import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pathX, heightAt } from './layout.js';
import { mergeStatic } from '../../scenes/forest/props.js';

const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _a = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

/** Lets a material see further through the fog (k < 1 thins it), e.g. the tower and the far window glow. */
export function thinFog(material, k = 0.5) {
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (sh, r) => {
    prev?.call(material, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', `
      #ifdef USE_FOG
        #ifdef FOG_EXP2
          float fogD = fogDensity * ${k.toFixed(3)};
          float fogFactor = 1.0 - exp(- fogD * fogD * vFogDepth * vFogDepth);
        #else
          float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
        #endif
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
      #endif`);
  };
  const key = material.customProgramCacheKey?.() ?? '';
  material.customProgramCacheKey = () => `${key}|thinfog${k}`;
  return material;
}

function beam(parts, a, b, t) {
  const len = a.distanceTo(b);
  const g = new THREE.BoxGeometry(t, len, t).translate(0, len / 2, 0);
  _q.setFromUnitVectors(_up, _a.subVectors(b, a).normalize());
  _m.compose(a, _q, new THREE.Vector3(1, 1, 1));
  parts.push(g.applyMatrix4(_m));
}

/**
 * Comm tower, ~35 m: tapered 4-leg lattice with X bracing, top platform + railing, mast,
 * two dishes and panel antennas. Members are thick enough to stay visible at 60 m.
 * Returns { geometry, lights: Vector3[4] (local) }.
 */
export function commTower(height = 35) {
  const parts = [];
  const sections = 14;
  const half = (y) => THREE.MathUtils.lerp(2.5, 0.7, Math.pow(y / height, 0.85));
  const corners = (y) => {
    const s = half(y);
    return [new THREE.Vector3(-s, y, -s), new THREE.Vector3(s, y, -s), new THREE.Vector3(s, y, s), new THREE.Vector3(-s, y, s)];
  };
  for (let s = 0; s < sections; s++) {
    const y0 = (s / sections) * height, y1 = ((s + 1) / sections) * height;
    const lo = corners(y0), hi = corners(y1);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      beam(parts, lo[i], hi[i], 0.24 - (s / sections) * 0.08); // leg
      beam(parts, hi[i], hi[j], 0.1); // ring
      beam(parts, lo[i], hi[j], 0.07); // X bracing
      beam(parts, lo[j], hi[i], 0.07);
    }
  }
  const top = half(height);
  // platform + railing
  parts.push(new THREE.BoxGeometry(top * 2 + 0.9, 0.1, top * 2 + 0.9).translate(0, height, 0));
  const r = top + 0.45;
  const rail = [[-r, -r], [r, -r], [r, r], [-r, r]].map(([x, z]) => new THREE.Vector3(x, height + 1.0, z));
  for (let i = 0; i < 4; i++) {
    beam(parts, rail[i], rail[(i + 1) % 4], 0.05);
    beam(parts, rail[i].clone().setY(height), rail[i], 0.05);
  }
  // mast + antennas
  parts.push(new THREE.CylinderGeometry(0.08, 0.13, 6, 6).translate(0, height + 3, 0));
  parts.push(new THREE.CylinderGeometry(0.03, 0.03, 2.4, 4).translate(0.35, height + 5.2, 0));
  parts.push(new THREE.CylinderGeometry(0.03, 0.03, 1.8, 4).translate(-0.3, height + 4.6, 0.2));
  // dishes
  for (const [y, a] of [[height - 3, 0.4], [height - 6.5, 2.4]]) {
    const dish = new THREE.CylinderGeometry(0.95, 0.25, 0.4, 12, 1, true).rotateZ(Math.PI / 2).translate(half(y) + 0.5, y, 0);
    parts.push(dish.rotateY(a));
  }
  // panel antennas on the upper legs
  for (let i = 0; i < 3; i++) {
    const p = new THREE.BoxGeometry(0.3, 1.5, 0.12).translate(0, height - 1.4, top + 0.18).rotateY((i * Math.PI * 2) / 3);
    parts.push(p);
  }
  const geometry = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
  parts.forEach((g) => g.dispose());
  const midY = height * 0.62;
  const mid = half(midY) + 0.12;
  return {
    geometry,
    lights: [
      new THREE.Vector3(r, height + 1.15, -r), new THREE.Vector3(-r, height + 1.15, r),
      new THREE.Vector3(-mid, midY, -mid), new THREE.Vector3(mid, midY, mid),
    ],
    beacon: new THREE.Vector3(0, height + 6.1, 0),
  };
}

/**
 * Flattens a small multi-material prop (e.g. the procedural radio) into one vertex-coloured mesh,
 * keeping any mesh whose material passes `keep` separate. Maps are dropped (colours only).
 */
export function bakeColors(group, keep = () => false) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const parts = [];
  let rough = 0, metal = 0;
  group.traverse((o) => {
    if (!o.isMesh || Array.isArray(o.material) || keep(o.material) || !o.material.color) return;
    const g = o.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    const geo = g.index ? g.toNonIndexed() : g;
    const c = o.material.color;
    geo.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: geo.attributes.position.count }, () => [c.r, c.g, c.b]).flat(), 3));
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'color'].includes(k)) geo.deleteAttribute(k);
    parts.push({ o, geo });
    rough += o.material.roughness ?? 0.7;
    metal += o.material.metalness ?? 0;
  });
  if (parts.length < 2) return group;
  const merged = new THREE.Mesh(mergeGeometries(parts.map((p) => p.geo)), new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: rough / parts.length, metalness: metal / parts.length,
  }));
  merged.castShadow = parts.some((p) => p.o.castShadow);
  for (const p of parts) p.o.removeFromParent();
  group.add(merged);
  return group;
}

// --- canvas textures ----------------------------------------------------------------------

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Faded reflective red/white chevrons with grime. */
function barrierTexture(rng) {
  return canvasTex(256, 64, (g, w, h) => {
    g.fillStyle = '#d8d2c4';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#9a1d14';
    for (let x = -h; x < w + h; x += 44) {
      g.beginPath();
      g.moveTo(x, h);
      g.lineTo(x + 22, h);
      g.lineTo(x + 22 + h, 0);
      g.lineTo(x + h, 0);
      g.fill();
    }
    for (let i = 0; i < 260; i++) {
      g.fillStyle = `rgba(40,32,22,${rng() * 0.25})`;
      g.fillRect(rng() * w, rng() * h, 2 + rng() * 10, 1 + rng() * 4);
    }
  });
}

export function signTexture(lines, { bg = '#3c3226', fg = '#d9cfb4', w = 512, h = 256, size = 54, rng = Math.random } = {}) {
  return canvasTex(w, h, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = fg;
    g.lineWidth = 8;
    g.strokeRect(14, 14, w - 28, h - 28);
    g.fillStyle = fg;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    lines.forEach((l, i) => {
      g.font = `700 ${i === 0 ? size : Math.round(size * 0.62)}px Rajdhani, sans-serif`;
      g.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * size * 0.95);
    });
    for (let i = 0; i < 500; i++) { // rust and weathering
      const a = rng() * 0.35;
      g.fillStyle = rng() > 0.5 ? `rgba(70,38,18,${a})` : `rgba(10,8,6,${a})`;
      g.beginPath();
      g.arc(rng() * w, rng() * h, 1 + rng() * 7, 0, Math.PI * 2);
      g.fill();
    }
  });
}

// --- props --------------------------------------------------------------------------------

const std = (color, roughness = 0.85, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, ...extra });

/** Places `group` on the road at (pathX(z)+off, z), yaw `rot`, grounded. */
function onGround(group, x, z, rot = 0) {
  group.position.set(x, heightAt(x, z), z);
  group.rotation.y = rot;
  return group;
}

/**
 * Police roadblock: two sawhorse barricades (one shoved aside: something drove through),
 * ROAD CLOSED board, dead amber beacon, cones (one knocked over) and a burnt-out flare.
 * Centre of the road stays open. Returns { group, colliders: [{position, size, quaternion}] }.
 */
export function buildRoadblock(rng, z) {
  const group = new THREE.Group();
  group.name = 'roadblock';
  const wood = std(0x4a4036, 0.9);
  const board = std(0xffffff, 0.6, { map: barrierTexture(rng) });
  const colliders = [];
  const sawhorse = (x, zz, rot, tilt = 0) => {
    const g = new THREE.Group();
    const w = 1.9;
    const plank = new THREE.Mesh(new THREE.BoxGeometry(w, 0.24, 0.04), board);
    plank.position.y = 0.95;
    const plank2 = plank.clone();
    plank2.position.y = 0.45;
    g.add(plank, plank2);
    for (const sx of [-0.75, 0.75]) {
      for (const sz of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.12, 0.06), wood);
        leg.position.set(sx, 0.52, sz * 0.16);
        leg.rotation.x = sz * 0.3;
        g.add(leg);
      }
    }
    onGround(g, x, zz, rot);
    g.rotation.z = tilt;
    group.add(g);
    g.updateMatrixWorld();
    colliders.push({ position: g.localToWorld(new THREE.Vector3(0, 0.6, 0)), size: new THREE.Vector3(w, 1.2, 0.5), quaternion: g.quaternion.clone() });
    return g;
  };
  const cx = pathX(z);
  const left = sawhorse(cx - 1.75, z, 0.12);
  sawhorse(cx + 2.05, z + 1.3, 0.75, 0.04); // shoved aside

  // ROAD CLOSED board on the left barricade + dead beacon
  const sign = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.5, 0.03), std(0xffffff, 0.7, {
    map: signTexture(['ROAD CLOSED', 'BY ORDER OF COUNTY SHERIFF'], { bg: '#c9c2b0', fg: '#1c1a17', size: 62, rng }),
  }));
  sign.position.set(0, 1.42, 0.02);
  sign.rotation.z = 0.04;
  left.add(sign);
  const coneMat = std(0x8a3a14, 0.7);
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.14, 10), coneMat);
  beacon.position.set(0.7, 1.15, 0);
  left.add(beacon);

  // cones
  const cone = new THREE.CylinderGeometry(0.03, 0.17, 0.62, 10).translate(0, 0.31, 0);
  const base = new THREE.BoxGeometry(0.38, 0.04, 0.38).translate(0, 0.02, 0);
  const coneGeo = mergeGeometries([cone.toNonIndexed(), base.toNonIndexed()]);
  for (const [dx, dz, fallen] of [[-0.6, -0.8, 0], [0.9, -1.1, 1], [-2.6, 0.6, 0]]) {
    const c = new THREE.Mesh(coneGeo, coneMat);
    const x = cx + dx, zz = z + dz;
    c.position.set(x, heightAt(x, zz) + (fallen ? 0.17 : 0), zz);
    if (fallen) c.rotation.set(0, 0.6, Math.PI / 2);
    group.add(c);
  }
  // burnt-out road flare: charred tip, red casing, a smear of residue on the asphalt
  const flare = new THREE.Group();
  const flareMat = std(0x4a120e, 0.7);
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.3, 6).rotateZ(Math.PI / 2), flareMat);
  const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.012, 0.06, 6).rotateZ(Math.PI / 2).translate(0.18, 0, 0), flareMat);
  const residue = new THREE.Mesh(new THREE.CircleGeometry(0.22, 12).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({
    color: 0x1a0d0a, roughness: 1, transparent: true, opacity: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
  }));
  residue.position.set(0.25, -0.012, 0);
  flare.add(stick, tip, residue);
  flare.position.set(cx + 0.55, heightAt(cx + 0.55, z - 0.4) + 0.038, z - 0.4);
  flare.rotation.y = 0.8;
  group.add(flare);
  bakeColors(group, (m) => m.map || m.transparent); // wood, cones, beacon, flare → one draw
  mergeStatic(group); // both barricades' boards → one draw
  return { group, colliders };
}

/** Abandoned backpack lying on the shoulder, strap torn, a dead torch beside it. */
export function buildBackpack(x, z) {
  const group = new THREE.Group();
  group.name = 'backpack';
  const fabric = std(0x2f3426, 0.95);
  const dark = std(0x1a1c18, 0.9);
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.3, 3, 8).rotateX(Math.PI / 2).scale(1.3, 0.75, 1), fabric);
  body.position.y = 0.12;
  const flap = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.08, 0.2), fabric);
  flap.position.set(0, 0.22, -0.22);
  flap.rotation.x = 0.25;
  const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.18), dark);
  pocket.position.set(0, 0.17, 0.22);
  const strap = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.015, 0.7), dark);
  strap.position.set(0.14, 0.015, 0.45);
  strap.rotation.y = 0.35;
  const torch = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.032, 0.24, 8).rotateZ(Math.PI / 2), dark);
  torch.position.set(-0.42, 0.03, 0.3);
  torch.rotation.y = 1.1;
  group.add(body, flap, pocket, strap, torch);
  bakeColors(group);
  onGround(group, x, z, 0.7);
  group.rotation.z = 0.12;
  group.position.y += 0.01;
  return group;
}

/** Field radio lying on a stump (the stump itself is one of the shared stump instances). */
export function buildStumpRadio(radioModel, x, z) {
  const group = new THREE.Group();
  group.name = 'stump-radio';
  const radio = radioModel.clone(true);
  radio.visible = true;
  let led = null;
  radio.traverse((o) => {
    if (!o.isMesh || !(o.material.userData.screen || o.material.emissive?.g > 0.5)) return;
    o.material = o.material.clone();
    led = o.material;
  });
  radio.position.set(0.02, 0.7, 0);
  radio.rotation.set(-1.25, 0.4, 0.15); // lying on its back
  group.add(radio);
  bakeColors(radio, (m) => m === led);
  onGround(group, x, z, -0.6);
  return { group, led };
}

/** Old weathered road sign on a leaning post. */
export function buildRoadSign(rng, x, z, rot) {
  const group = new THREE.Group();
  group.name = 'road-sign';
  const post = std(0x3a3632, 0.6, { metalness: 0.6 });
  const face = std(0xffffff, 0.75, { map: signTexture(['RELAY STATION 7', 'RESTRICTED AREA  ·  2 KM'], { bg: '#2f3a2e', fg: '#d6d2bc', rng }) });
  const p = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.3, 0.07), post);
  p.position.y = 1.15;
  const plate = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.65, 0.025), post);
  plate.position.set(0, 2.05, 0.05);
  plate.rotation.z = -0.05;
  const front = new THREE.Mesh(new THREE.PlaneGeometry(1.28, 0.63), face);
  front.position.set(0, 2.05, 0.064);
  front.rotation.z = -0.05;
  group.add(p, plate, front);
  mergeStatic(group);
  onGround(group, x, z, rot);
  group.rotation.z = 0.07;
  return group;
}

/**
 * Broken fence line: leaning posts (some missing), sagging wire strands, a few planks.
 * Returns { posts: InstancedMesh, wire: LineSegments, colliders }.
 */
export function buildFence(rng, zFrom, zTo, off) {
  const posts = [];
  for (let z = zFrom; z > zTo; z -= 2.3 + rng() * 0.4) {
    if (rng() < 0.15) continue; // missing post
    const x = pathX(z) + off + (rng() - 0.5) * 0.3;
    posts.push({ x, z, y: heightAt(x, z), lean: (rng() - 0.5) * 0.35, leanZ: (rng() - 0.5) * 0.2, h: 1.15 + rng() * 0.25 });
  }
  const geo = new THREE.BoxGeometry(0.1, 1, 0.1).translate(0, 0.5, 0);
  const mat = std(0x4b4237, 0.95);
  const im = new THREE.InstancedMesh(geo, mat, posts.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const tops = [];
  posts.forEach((p, i) => {
    q.setFromEuler(e.set(p.leanZ, 0, p.lean));
    m.compose(new THREE.Vector3(p.x, p.y - 0.1, p.z), q, new THREE.Vector3(1, p.h, 1));
    im.setMatrixAt(i, m);
    tops.push(new THREE.Vector3(0, 1, 0).applyQuaternion(q));
  });
  im.castShadow = true;
  im.receiveShadow = true;
  im.computeBoundingSphere();
  im.name = 'fence';
  // two sagging strands between neighbours; skip some spans (broken)
  const pts = [];
  for (let i = 0; i < posts.length - 1; i++) {
    const a = posts[i], b = posts[i + 1];
    for (const hk of [0.55, 0.95]) {
      if (rng() < 0.22) continue;
      const pa = new THREE.Vector3(a.x, a.y - 0.1, a.z).addScaledVector(tops[i], a.h * hk);
      const pb = new THREE.Vector3(b.x, b.y - 0.1, b.z).addScaledVector(tops[i + 1], b.h * hk);
      const seg = 6;
      for (let s = 0; s < seg; s++) {
        const t0 = s / seg, t1 = (s + 1) / seg;
        const sag = (t) => Math.sin(t * Math.PI) * 0.16;
        pts.push(...pa.clone().lerp(pb, t0).add(_a.set(0, -sag(t0), 0)).toArray(), ...pa.clone().lerp(pb, t1).add(_a.set(0, -sag(t1), 0)).toArray());
      }
    }
  }
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const wire = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x2a2826 }));
  wire.name = 'fence-wire';
  return { posts: im, wire, colliders: posts.map((p) => ({ position: new THREE.Vector3(p.x, p.y + 0.6, p.z), radius: 0.08, height: 1.2 })) };
}

/**
 * Float32 copy of a geometry (de-quantises KHR_mesh_quantization / interleaved attributes) so a
 * world matrix can be baked into it without overflowing int8/int16 positions.
 */
export function floatGeometry(geo) {
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(geo.attributes)) {
    const n = a.itemSize, arr = new Float32Array(a.count * n);
    const get = [a.getX, a.getY, a.getZ, a.getW];
    for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) arr[i * n + k] = get[k].call(a, i);
    out.setAttribute(name, new THREE.BufferAttribute(arr, n));
  }
  out.setIndex(geo.index ? Array.from(geo.index.array) : null);
  return out;
}

/**
 * Photoscans that come on a patch of ground (fallen_spruce): drops every triangle lying entirely
 * below `minY` (model space after the node transforms) and compacts the vertices.
 * Returns a gltf-like { scene } with float geometry baked in model space.
 */
export function trimGround(gltf, minY) {
  const scene = new THREE.Group();
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const g = floatGeometry(o.geometry).applyMatrix4(o.matrixWorld);
    const p = g.attributes.position;
    const idx = g.index ? g.index.array : Array.from({ length: p.count }, (_, i) => i);
    const remap = new Map(), keep = [];
    for (let i = 0; i + 2 < idx.length; i += 3) {
      const t = [idx[i], idx[i + 1], idx[i + 2]];
      if (Math.max(...t.map((v) => p.getY(v))) <= minY) continue;
      for (const v of t) {
        if (!remap.has(v)) remap.set(v, remap.size);
        keep.push(remap.get(v));
      }
    }
    if (keep.length < 3) return;
    const ng = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(g.attributes)) {
      const n = a.itemSize, arr = new Float32Array(remap.size * n);
      for (const [src, dst] of remap) for (let k = 0; k < n; k++) arr[dst * n + k] = a.array[src * n + k];
      ng.setAttribute(name, new THREE.BufferAttribute(arr, n));
    }
    ng.setIndex(keep);
    scene.add(new THREE.Mesh(ng, o.material));
  });
  return { scene };
}

/** gltf-like { scene } with all meshes that share a material merged into one (one draw each). */
export function mergeGLB(gltf) {
  const flat = trimGround(gltf, -Infinity);
  const byMat = new Map();
  for (const m of flat.scene.children) {
    if (!byMat.has(m.material)) byMat.set(m.material, []);
    byMat.get(m.material).push(m.geometry);
  }
  const scene = new THREE.Group();
  for (const [mat, geos] of byMat) {
    const geo = geos.length > 1 ? mergeGeometries(geos) : geos[0];
    if (geo) scene.add(new THREE.Mesh(geo, mat));
    else geos.forEach((g) => scene.add(new THREE.Mesh(g, mat)));
  }
  return { scene };
}
