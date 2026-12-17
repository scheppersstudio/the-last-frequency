/**
 * Forest level layout: a narrow old asphalt road from the crashed car (z ≈ +2) to the
 * cabin clearing (z ≈ -68), dense tree walls on both sides, gentle rolling ground beside the road.
 * Everything that sits on the ground asks heightAt(x, z).
 */

/** Gentle S-curve centre line of the road (tests use the same formula). */
export const pathX = (z) => Math.sin(z * 0.045) * 2.6;

export const ROAD_HALF = 2.2; // m: 4.4 m wide single-track forest road
export const CORRIDOR = 7.2; // m from the road centre the player may walk (invisible walls)
export const CLEARING = { zTop: -49, zEnd: -77, xMin: -15.5, xMax: 9 }; // tower + cabin clearing
export const Z_START = 13; // invisible wall behind the car
export const TERRAIN = { xMin: -60, xMax: 60, zMin: -112, zMax: 40, step: 1.25 };

// --- noise ------------------------------------------------------------------------------

function hash(x, z) {
  let h = (x * 374761393 + z * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Smooth 2D value noise, 0..1. */
export function noise2(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const fx = x - xi, fz = z - zi;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export const fbm2 = (x, z) => noise2(x, z) * 0.55 + noise2(x * 2.1 + 17, z * 2.1 - 9) * 0.3 + noise2(x * 4.3 - 5, z * 4.3 + 3) * 0.15;
const smooth = (a, b, t) => {
  const k = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/** 0 outside, 1 inside the flat tower/cabin clearing (soft edge). */
export function clearingMask(x, z) {
  const c = CLEARING;
  const ez = Math.min(smooth(c.zTop + 4, c.zTop - 3, z), smooth(c.zEnd - 4, c.zEnd + 3, z));
  const ex = Math.min(smooth(c.xMin - 4, c.xMin + 3, x), smooth(c.xMax + 4, c.xMax - 3, x));
  return Math.min(ez, ex);
}

/** Distance from the road centre line (good enough: the curve is gentle). */
export const roadDist = (x, z) => Math.abs(x - pathX(z));

/**
 * Ground height. Road: slight crown. Shoulder: shallow wet ditch. Beyond: rolling mounds that
 * rise into the trees (so the player never sees a flat floor), flattened in the clearing.
 */
export function heightAt(x, z) {
  const d = roadDist(x, z);
  if (d < ROAD_HALF) return 0.02 - (d / ROAD_HALF) ** 2 * 0.03;
  const ditch = -0.16 * smooth(ROAD_HALF, ROAD_HALF + 0.6, d) * (1 - smooth(ROAD_HALF + 0.9, ROAD_HALF + 2.2, d));
  const rise = smooth(ROAD_HALF + 1.6, 16, d);
  const roll = fbm2(x * 0.06, z * 0.06) * 2.4 + fbm2(x * 0.22 + 40, z * 0.22) * 0.35;
  let h = ditch + rise * roll + smooth(ROAD_HALF + 0.5, 5, d) * (noise2(x * 0.9, z * 0.9) - 0.5) * 0.12;
  h += smooth(Z_START - 2, Z_START + 14, z) * 2.5; // embankment behind the car
  const m = clearingMask(x, z);
  return h * (1 - m) + m * (noise2(x * 0.5, z * 0.5) - 0.5) * 0.08;
}

/** Points of interest along the road, one every 10–15 m (z, side offset from the centre). */
export const POI = {
  car: { z: 2.4, off: 2.75, rot: -0.32 }, // half off the road (right), nose into the ditch
  sign: { z: -6, off: -3.1 },
  roadblock: { z: -12.5 },
  backpack: { z: -18.5, off: 1.55 },
  markTree: { z: -18, off: -2.9 },
  stumpRadio: { z: -24.5, off: 3.2 },
  supplyCase: { z: -15.5, off: -1.75 }, // N1: emitter stand, ~18 m from the car (was z -30 on the ground)
  markRock: { z: -34, off: 2.6 },
  fallenTree: { z: -40.5 },
  fence: { zFrom: -43, zTo: -56, off: 5.2 },
};
