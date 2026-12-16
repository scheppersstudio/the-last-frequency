import { pathX, heightAt, clearingMask, ROAD_HALF } from './layout.js';
import { VARIANTS, FILLER } from './trees.js';

const CONIFER_WEIGHTS = [0.45, 0.33, 0.22]; // conifer_01 (dense, dark), spruce_01, pine_01
const DEAD = [3, 4]; // dead_tree_01, dead_pine_01
const FILLER_D = 23; // m from the road: past this some conifers are procedural impostor-only filler

/** Segment a→b that trees keep clear of (by `r` metres, or r(distance along)), ignoring the first `skip` metres. */
export function sightline(a, b, r, skip = 3) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const len2 = dx * dx + dz * dz;
  const len = Math.sqrt(len2);
  return (x, z) => {
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / len2));
    if (t * len < skip || t > 0.97) return false;
    return Math.hypot(a.x + dx * t - x, a.z + dz * t - z) < (typeof r === 'function' ? r(t * len) : r);
  };
}

function pickConifer(rng) {
  let u = rng();
  for (let i = 0; i < CONIFER_WEIGHTS.length; i++) if ((u -= CONIFER_WEIGHTS[i]) <= 0) return i;
  return 0;
}

/**
 * Dense walls of trees on both sides of the road, sparser and deeper further out (fog hides the
 * rest), ~25 % dead, procedural filler only deep in the fog, a few dead trees only inside the clearing. `fixed` trees are placed first.
 * Returns [{x, y, z, rotY, height, variant}].
 */
export function placeTrees(rng, { free, blocked = [], fixed = [], count = 980 }) {
  const cell = 3.5;
  const grid = new Map();
  const out = [];
  const key = (cx, cz) => cx * 73856 + cz;
  const tooClose = (x, z, r) => {
    const cx = Math.floor(x / cell), cz = Math.floor(z / cell);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const t of grid.get(key(cx + i, cz + j)) ?? []) if ((t.x - x) ** 2 + (t.z - z) ** 2 < r * r) return true;
    }
    return false;
  };
  const add = (t) => {
    const k = key(Math.floor(t.x / cell), Math.floor(t.z / cell));
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(t);
    out.push(t);
  };
  const height = (v) => {
    const [a, b] = VARIANTS[v].height;
    return a + rng() * (b - a);
  };
  for (const f of fixed) add({ y: heightAt(f.x, f.z), rotY: rng() * 6.28, height: f.height ?? height(f.variant), ...f });

  for (let tries = 0; tries < count * 40 && out.length < count + fixed.length; tries++) {
    const z = 38 - rng() * 150;
    const s = (rng() > 0.5 ? 1 : -1) * (ROAD_HALF + 1.0 + Math.pow(rng(), 1.25) * 44);
    const x = pathX(z) + s;
    const d = Math.abs(s);
    if (d < ROAD_HALF + 1.0 + rng() * 1.4) continue;
    const clr = clearingMask(x, z);
    if (clr > 0.25 && rng() > 0.06) continue;
    if (!free(x, z, 1.2) || blocked.some((b) => b(x, z))) continue;
    if (tooClose(x, z, d < 9 ? 2.3 : d < 20 ? 2.9 : 3.6)) continue;
    let v = clr > 0.25 || rng() < 0.25 ? DEAD[Math.floor(rng() * 2)] : pickConifer(rng);
    if (v === 0 && d < ROAD_HALF + 5.5) v = 1; // conifer_01's wide droopy crown would hang over the road
    if (d > FILLER_D && clr < 0.05 && !DEAD.includes(v) && rng() < 0.5) v = FILLER[Math.floor(rng() * FILLER.length)];
    add({ x, z, y: heightAt(x, z), rotY: rng() * Math.PI * 2, height: height(v), variant: v });
  }
  return out;
}
