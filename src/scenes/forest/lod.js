import * as THREE from 'three';
import { MeshoptSimplifier } from 'meshoptimizer';
import { normalizeMatrix } from '../../core/normalize.js';

const NEAR = 12; // m: original geometry (simplified UVs smear at seams up close)
const FAR = 72; // m: beyond this the fog hides everything (exp2 0.034 → <0.5 %)
const SHADOW_KEEP = 30; // m: far trees behind the camera still cast shadows into view
const CONE = 0.3; // cos of the half-angle (with margin for the tree radius)
const REFRESH = 0.12; // s between instance re-sorts

const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _d = new THREE.Vector3();

/** Simplified copy of an indexed geometry (same vertices, fewer triangles). */
export function simplified(geo, ratio) {
  const pos = geo.attributes.position;
  const src = geo.index ? new Uint32Array(geo.index.array) : new Uint32Array(pos.count).map((_, i) => i);
  const flat = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) flat.set([pos.getX(i), pos.getY(i), pos.getZ(i)], i * 3);
  const target = Math.max(3, Math.floor((src.length * ratio) / 3) * 3);
  // Tripo meshes are split at every UV seam, which stalls the simplifier. Weld by position
  // (indices point at one representative vertex per position); Permissive lets it collapse
  // across the remaining attribute seams. Output keeps the representative vertices' attributes.
  const rep = new Uint32Array(pos.count);
  const seen = new Map();
  for (let i = 0; i < pos.count; i++) {
    const k = `${Math.round(flat[i * 3] * 1e4)},${Math.round(flat[i * 3 + 1] * 1e4)},${Math.round(flat[i * 3 + 2] * 1e4)}`;
    if (!seen.has(k)) seen.set(k, i);
    rep[i] = seen.get(k);
  }
  const welded = src.map((i) => rep[i]);
  const [idx] = MeshoptSimplifier.simplify(welded, flat, 3, target, 0.05, ['Permissive']);
  const out = geo.clone();
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

/**
 * Distance LOD for instanced GLB trees. Each sub-mesh gets a near InstancedMesh (full detail)
 * and a far one (meshopt-simplified). Instances past the fog or outside the view cone are skipped,
 * so neither the main pass nor the shadow pass draws trees nobody can see.
 */
export class InstancedLOD {
  static ready = MeshoptSimplifier.ready;

  constructor(gltf, transforms, spec, value, nearRatio = 1, farRatio = 0.12) {
    this.group = new THREE.Group();
    this.points = transforms.map((t) => t.position);
    const norm = normalizeMatrix(gltf.scene, spec, value);
    this.matrices = transforms.map((t) => {
      _q.setFromAxisAngle(_up, t.rotY ?? 0);
      return new THREE.Matrix4().compose(t.position, _q, _s.setScalar(t.scale ?? 1));
    });
    this.pairs = [];
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      const geo = o.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(norm, o.matrixWorld));
      const mat = [o.material].flat().map((m) => m.clone());
      const make = (g) => {
        const im = new THREE.InstancedMesh(g, mat.length === 1 ? mat[0] : mat, transforms.length);
        im.castShadow = true;
        im.receiveShadow = true;
        im.frustumCulled = false; // culled per instance here
        im.count = 0;
        im.matrixAutoUpdate = false;
        this.group.add(im);
        return im;
      };
      const far = make(simplified(geo, farRatio));
      far.receiveShadow = false; // permissive LOD has overlapping faces → self-shadow acne sparkles
      this.pairs.push({ near: make(nearRatio < 1 ? simplified(geo, nearRatio) : geo), far });
    });
    this.timer = 0;
  }

  get meshes() {
    return this.pairs.flatMap((p) => [p.near, p.far]);
  }

  update(dt, camera) {
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = REFRESH;
    const cam = camera.position;
    const fwd = camera.getWorldDirection(_d).setY(0).normalize();
    let n = 0;
    let f = 0;
    for (let i = 0; i < this.points.length; i++) {
      const p = this.points[i];
      const dx = p.x - cam.x;
      const dz = p.z - cam.z;
      const dist = Math.hypot(dx, dz);
      if (dist > FAR) continue;
      const inCone = dist < 4 || (dx * fwd.x + dz * fwd.z) / dist > CONE;
      if (!inCone && dist > SHADOW_KEEP) continue;
      for (const pr of this.pairs) {
        if (dist < NEAR) pr.near.setMatrixAt(n, this.matrices[i]);
        else pr.far.setMatrixAt(f, this.matrices[i]);
      }
      if (dist < NEAR) n++;
      else f++;
    }
    for (const pr of this.pairs) {
      pr.near.count = n;
      pr.far.count = f;
      pr.near.instanceMatrix.needsUpdate = pr.far.instanceMatrix.needsUpdate = true;
      pr.near.visible = n > 0;
      pr.far.visible = f > 0;
    }
  }
}
