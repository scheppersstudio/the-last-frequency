import * as THREE from 'three';

/**
 * Real-world sizes for GLB assets. Applied on load: the model is centred on X/Z,
 * grounded at y=0 and scaled so the named dimension matches.
 *   height: Y extent · length: longest horizontal extent · width: X extent · maxDim: largest extent
 * A [min, max] range means "random per instance" (callers pass rng).
 */
export const SIZES = {
  radio: { maxDim: 0.22 },
  emitter: { maxDim: 0.3 },
  car: { length: 4.5 },
  tree: { height: [8, 12] },
  rock_01: { maxDim: 1.5 },
  rock_02: { maxDim: 0.8 },
  cabin: { width: 5 },
  echo: { height: 1.9 },
  listener: { height: 2.5 },
  case: { length: 0.9 },
};

const _box = new THREE.Box3();
const _size = new THREE.Vector3();
const _c = new THREE.Vector3();

/** Scale factor that brings `size` (Vector3 of the bbox) to the spec. */
export function scaleFor(size, spec, value) {
  const key = Object.keys(spec)[0];
  const target = value ?? (Array.isArray(spec[key]) ? (spec[key][0] + spec[key][1]) / 2 : spec[key]);
  const current = {
    height: size.y,
    length: Math.max(size.x, size.z),
    width: size.x,
    maxDim: Math.max(size.x, size.y, size.z),
  }[key];
  return target / Math.max(current, 1e-5);
}

/** Matrix that centres X/Z, grounds and scales a model (bbox measured in its own space). */
export function normalizeMatrix(object, spec, value) {
  object.updateMatrixWorld(true);
  _box.setFromObject(object, true);
  _box.getSize(_size);
  _box.getCenter(_c);
  const k = scaleFor(_size, spec, value);
  return new THREE.Matrix4().makeScale(k, k, k).multiply(new THREE.Matrix4().makeTranslation(-_c.x, -_box.min.y, -_c.z));
}

/** Wraps `object` in a group so that the group's origin is the grounded centre at real size. */
export function normalizeObject(object, spec, value) {
  const m = normalizeMatrix(object, spec, value);
  const wrap = new THREE.Group();
  object.applyMatrix4(m);
  wrap.add(object);
  return wrap;
}

/** Random value inside a [min, max] spec range (or the fixed value). */
export function pickSize(spec, rng = Math.random) {
  const v = Object.values(spec)[0];
  return Array.isArray(v) ? v[0] + rng() * (v[1] - v[0]) : v;
}
