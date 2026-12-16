import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { noise2 } from '../../world/forest/layout.js';

/**
 * Procedural forest rocks (replace the Tripo rocks, which read soft and clay-like at night):
 * an icosphere pushed out by layered noise, cut flat underneath, with a few hard planar facets
 * (split stone), box-projected UVs for the Poly Haven rock texture and baked moss on the tops.
 * Two shapes (boulder, low slab) = two instanced draws for every rock along the road.
 */
export function rockGeometry(seed, { flat = 1, facets = 4 } = {}) {
  let geo = new THREE.IcosahedronGeometry(1, 3);
  geo.deleteAttribute('normal');
  geo.deleteAttribute('uv');
  geo = mergeVertices(geo);
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  // random cutting planes: chipped, split faces instead of a blob
  const planes = [];
  for (let i = 0; i < facets; i++) {
    const a = seed * 17.3 + i * 2.39996;
    const n = new THREE.Vector3(Math.cos(a), 0.35 + 0.5 * Math.sin(a * 1.7 + seed), Math.sin(a)).normalize();
    planes.push({ n, d: 0.62 + 0.18 * Math.abs(Math.sin(a * 3.1 + seed * 5)) });
  }
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const u = v.clone().normalize();
    let r = 1
      + (noise2(u.x * 1.6 + seed * 7, u.z * 1.6 + u.y * 1.3) - 0.5) * 0.55
      + (noise2(u.x * 4.1 + u.y * 3.3, u.z * 4.1 - seed * 3) - 0.5) * 0.22
      + (noise2(u.x * 11 + seed, u.y * 11 + u.z * 7) - 0.5) * 0.07;
    v.copy(u).multiplyScalar(r);
    for (const pl of planes) {
      const k = v.dot(pl.n);
      if (k > pl.d) v.addScaledVector(pl.n, -(k - pl.d) * 0.9);
    }
    v.y *= flat;
    if (v.y < -0.15 * flat) v.y = -0.15 * flat - (v.y + 0.15 * flat) * 0.1; // sits flat, sunk in
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  geo = geo.toNonIndexed();
  // box-projected UVs per face (stone texture hides the seams) + moss/damp vertex colours
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  const col = new Float32Array(pos.count * 3);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), fn = new THREE.Vector3();
  const rock = new THREE.Color(0.58, 0.58, 0.56), moss = new THREE.Color(0.22, 0.3, 0.14), damp = new THREE.Color(0.3, 0.29, 0.27);
  const tmp = new THREE.Color();
  for (let f = 0; f < pos.count; f += 3) {
    a.fromBufferAttribute(pos, f); b.fromBufferAttribute(pos, f + 1); c.fromBufferAttribute(pos, f + 2);
    fn.subVectors(c, b).cross(a.clone().sub(b)).normalize();
    const ax = Math.abs(fn.x), ay = Math.abs(fn.y), az = Math.abs(fn.z);
    for (let k = 0; k < 3; k++) {
      const q = [a, b, c][k];
      const [s, t] = ay >= ax && ay >= az ? [q.x, q.z] : ax >= az ? [q.z, q.y] : [q.x, q.y];
      uv[(f + k) * 2] = s * 0.55 + seed;
      uv[(f + k) * 2 + 1] = t * 0.55;
      const ny = nor.getY(f + k);
      const m = THREE.MathUtils.smoothstep(ny, 0.45, 0.9) * (0.45 + 0.55 * noise2(q.x * 3 + seed, q.z * 3));
      const low = THREE.MathUtils.smoothstep(-q.y, -0.05 * flat, 0.25 * flat); // damp, dark base
      tmp.copy(rock).lerp(damp, low * 0.8).lerp(moss, m);
      col.set([tmp.r, tmp.g, tmp.b], (f + k) * 3);
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

/**
 * @param {THREE.MeshStandardMaterial} material rock PBR (vertexColors gets switched on)
 * @param {{position: THREE.Vector3, rotY: number, radius: number}[]} list
 */
export function buildRocks(material, list, rng) {
  material.vertexColors = true;
  const group = new THREE.Group();
  group.name = 'rocks';
  const shapes = [rockGeometry(1.7, { flat: 0.78, facets: 4 }), rockGeometry(4.2, { flat: 0.42, facets: 5 })];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3();
  shapes.forEach((geo, k) => {
    const part = list.filter((_, i) => i % 2 === k);
    const im = new THREE.InstancedMesh(geo, material, part.length);
    part.forEach((t, i) => {
      q.setFromEuler(e.set((rng() - 0.5) * 0.25, t.rotY, (rng() - 0.5) * 0.25));
      const r = t.radius;
      s.set(r * (0.85 + rng() * 0.4), r * (0.8 + rng() * 0.35), r * (0.85 + rng() * 0.4));
      m.compose(t.position, q, s);
      im.setMatrixAt(i, m);
    });
    im.castShadow = false;
    im.receiveShadow = true;
    im.computeBoundingSphere();
    im.matrixAutoUpdate = false;
    group.add(im);
  });
  return group;
}
