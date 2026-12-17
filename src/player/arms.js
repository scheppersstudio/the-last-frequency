import * as THREE from 'three';

/**
 * First-person forearms (N3). arm_glove.glb: a Tripo-generated right forearm (camo sleeve, fingerless
 * glove, fist closed round a grip), credited in CREDITS.md. makeArm() turns it into a rig-free
 * "forearm on a grip": the group's origin is the centre of the fist, the sleeve points back along +Z
 * (so -Z = where the knuckles face), 0.31 m elbow to knuckles. mirror = the left hand.
 * setArmPose(arm, grip, dir, roll): fist at `grip`, forearm along `dir` (elbow -> fist), rolled.
 */
const LENGTH = 0.31;
const _a = new THREE.Vector3();

export function makeArm(gltf, { mirror = false } = {}) {
  const src = gltf.scene.clone(true);
  src.updateMatrixWorld(true);
  // the fist / elbow ends: centroids of the 15 % at each end of the longest axis
  const pts = [];
  src.traverse((o) => {
    if (!o.isMesh) return;
    const p = o.geometry.attributes.position;
    for (let i = 0; i < p.count; i += 3) pts.push(_a.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).clone());
  });
  const box = new THREE.Box3().setFromPoints(pts);
  const size = box.getSize(new THREE.Vector3());
  const ax = size.x >= size.y && size.x >= size.z ? 'x' : size.y >= size.z ? 'y' : 'z';
  const lo = box.min[ax] + size[ax] * 0.15;
  const hi = box.max[ax] - size[ax] * 0.15;
  const end = (f) => {
    const c = new THREE.Vector3();
    const sel = pts.filter(f);
    sel.forEach((p) => c.add(p));
    return { c: c.divideScalar(sel.length || 1), n: sel.length, spread: sel.reduce((s, p) => s + p.distanceTo(c), 0) / (sel.length || 1) };
  };
  let a = end((p) => p[ax] < lo);
  let b = end((p) => p[ax] > hi);
  // the sleeve opening is wider than the fist
  if (a.spread > b.spread) [a, b] = [b, a];
  const fist = a.c;
  const elbow = b.c;
  const len = fist.distanceTo(elbow);
  const s = LENGTH / len;
  const inner = new THREE.Group();
  inner.add(src);
  src.position.sub(fist);
  inner.scale.setScalar(s);
  inner.quaternion.setFromUnitVectors(_a.subVectors(fist, elbow).normalize(), new THREE.Vector3(0, 0, -1));
  const mid = new THREE.Group(); // roll about the forearm
  mid.add(inner);
  if (mirror) mid.scale.x = -1;
  const arm = new THREE.Group();
  arm.name = mirror ? 'vm-arm-left' : 'vm-arm-right';
  arm.add(mid);
  arm.userData.roll = mid;
  src.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = false;
    o.frustumCulled = false;
    o.material = o.material.clone();
    o.material.roughness = 0.85;
    o.material.metalness = 0;
  });
  return arm;
}

const _q = new THREE.Quaternion();
const _r = new THREE.Quaternion();
const _f = new THREE.Vector3(0, 0, -1);
export function setArmPose(arm, grip, dir, roll = 0) {
  arm.position.copy(grip);
  arm.quaternion.setFromUnitVectors(_f, _a.copy(dir).normalize());
  arm.userData.roll.quaternion.copy(_r.setFromAxisAngle(_f, roll));
  void _q;
}

/**
 * "View-model layer": squeezes the held items into the front 2 % of the depth range in the vertex
 * shader, so walls never cut through the hands and gun (the items keep their own depth order, the
 * scene lights and the post chain). Chains any existing onBeforeCompile.
 */
export function vmDepth(mat) {
  if (!mat || mat.userData.vmDepth) return;
  mat.userData.vmDepth = true;
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey?.bind(mat);
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      gl_Position.z = -gl_Position.w + (gl_Position.z + gl_Position.w) * 0.02;`);
  };
  mat.customProgramCacheKey = () => `${prevKey ? prevKey() : ''}|vmdepth`;
  mat.needsUpdate = true;
}
