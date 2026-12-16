import * as THREE from 'three';

/**
 * Shared "signal creature" look (13C). Every enemy GLB gets glitchMaterial (Echo.js) with these
 * per-kind values: skin multiplier (on top of the Tripo texture), wet roughness, cold blue rim,
 * emissive vein colour + idle/hunting pulse rates, eye colour and an optional chest-core accent.
 * Colours above 1 are HDR (bloom picks them up).
 */
export const LOOKS = {
  echo: {
    skin: 0x8a93a3, rough: 0.5, rim: [0.1, 0.2, 0.45], vein: [0.2, 0.55, 1.4], veinBase: 0.55,
    eye: [2.2, 2.6, 3.4], pulse: [1.1, 4.5],
  },
  brute: {
    skin: 0x857a74, rough: 0.55, rim: [0.1, 0.18, 0.38], vein: [1.5, 0.42, 0.1], veinBase: 0.5,
    eye: [3.2, 1.3, 0.35], pulse: [0.7, 3], core: [4.5, 1.4, 0.3], coreSize: 0.075,
  },
  crawler: {
    skin: 0x7f8a80, rough: 0.45, rim: [0.08, 0.22, 0.38], vein: [0.3, 1.4, 0.45], veinBase: 0.6,
    eye: [1.2, 3.2, 1.0], pulse: [1.4, 5.5],
  },
  sleeper: {
    skin: 0xa8a6a0, rough: 0.92, rim: [0.08, 0.1, 0.14], vein: [0.2, 0.55, 1.4], veinBase: 0,
    eye: [2.2, 2.6, 3.4], pulse: [0.4, 4.5], dusty: true,
  },
  listener: {
    skin: 0x8a94ac, rough: 0.45, rim: [0.16, 0.32, 0.7], vein: [0.4, 1.3, 3.2], veinBase: 0.9,
    eye: [0, 0, 0], pulse: [0.9, 3.5], core: [1.6, 3.8, 7], coreSize: 0.09,
  },
};

const eyeMats = new Map();
/** One shared eye material per kind (fog off: the eyes read in the dark at distance). Never disposed. */
export function eyeMaterial(kind) {
  if (!eyeMats.has(kind)) {
    const e = LOOKS[kind]?.eye ?? LOOKS.echo.eye;
    eyeMats.set(kind, new THREE.MeshBasicMaterial({ color: new THREE.Color(...e), fog: false }));
  }
  return eyeMats.get(kind);
}
export const isEyeMaterial = (m) => [...eyeMats.values()].includes(m);

const _a = new THREE.Vector3();
const _m = new THREE.Matrix4();

/**
 * Front-most surface point of a skinned mesh (bind pose, world space) inside a height band.
 * lo/hi: fractions of the mesh height measured from the top (eyes) or bottom (chest).
 * fwd: world-space forward of the model. Returns {point, centre} or null.
 */
export function frontPoint(mesh, fwd, lo, hi, fromTop = true) {
  const pos = mesh.geometry.attributes.position;
  let top = -Infinity;
  let bot = Infinity;
  const pts = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    mesh.getVertexPosition(i, _a).applyMatrix4(mesh.matrixWorld);
    top = Math.max(top, _a.y);
    bot = Math.min(bot, _a.y);
    pts.set([_a.x, _a.y, _a.z], i * 3);
  }
  const H = top - bot;
  const yLo = fromTop ? top - H * hi : bot + H * lo;
  const yHi = fromTop ? top - H * lo : bot + H * hi;
  const c = new THREE.Vector3();
  let n = 0;
  for (let i = 0; i < pts.length; i += 3) {
    if (pts[i + 1] < yLo || pts[i + 1] > yHi) continue;
    c.add(_a.set(pts[i], pts[i + 1], pts[i + 2]));
    n++;
  }
  if (!n) return null;
  c.divideScalar(n);
  // front/back surface on the centre line only (arms and shoulders in the band would pull it sideways)
  const side = new THREE.Vector3().crossVectors(THREE.Object3D.DEFAULT_UP, fwd);
  const sc = c.dot(side);
  let front = -Infinity;
  let back = Infinity;
  for (let i = 0; i < pts.length; i += 3) {
    if (pts[i + 1] < yLo || pts[i + 1] > yHi) continue;
    _a.set(pts[i], pts[i + 1], pts[i + 2]);
    if (Math.abs(_a.dot(side) - sc) > H * 0.06) continue;
    front = Math.max(front, _a.dot(fwd));
    back = Math.min(back, _a.dot(fwd));
  }
  if (front === -Infinity) return null;
  c.y = (yLo + yHi) / 2;
  const point = c.clone().addScaledVector(fwd, front - c.dot(fwd));
  const rear = c.clone().addScaledVector(fwd, back - c.dot(fwd));
  return { point, rear, centre: c, height: H, top, bottom: bot };
}

/** Bone of the skeleton nearest to a world point. */
export function nearestBone(model, point, re = null) {
  let best = null;
  let bd = Infinity;
  model.traverse((o) => {
    if (!o.isBone || (re && !re.test(o.name))) return;
    const d = o.getWorldPosition(_a).distanceTo(point);
    if (d < bd) (bd = d), (best = o);
  });
  return best;
}

/**
 * An Object3D under `bone` whose world transform equals `frame`'s world rotation/scale at `worldPoint`
 * (in bind pose): children can be placed in frame units and still follow the bone's animation.
 */
export function alignedMount(bone, frame, worldPoint) {
  const mount = new THREE.Object3D();
  bone.updateWorldMatrix(true, false);
  frame.updateWorldMatrix(true, false);
  const target = frame.matrixWorld.clone().setPosition(worldPoint);
  _m.copy(bone.matrixWorld).invert().multiply(target);
  _m.decompose(mount.position, mount.quaternion, mount.scale);
  bone.add(mount);
  return mount;
}

let _coreTex = null;
/** Soft radial glow sprite for chest cores. */
export function glowTexture() {
  if (_coreTex) return _coreTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  _coreTex = new THREE.CanvasTexture(c);
  return _coreTex;
}
