import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Procedural Resonance Cannon (held item placeholder until a GLB visual replaces it):
 * a heavy two-handed beam caster — boxy receiver, long shrouded barrel with three resonance
 * rings, a capacitor drum on top, side vents, grip and stock. Front = -Z, up = +Y, ~0.5 m long.
 * Three draws (dark metal, gunmetal trim, glowing rings/core). `setCharge(k)` drives the glow.
 */
export function buildCannonModel() {
  const dark = [];
  const trim = [];
  const glow = [];
  const box = (arr, w, h, d, x, y, z, rx = 0) => arr.push(new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z));
  const cyl = (arr, r0, r1, len, x, y, z, seg = 14) => arr.push(new THREE.CylinderGeometry(r0, r1, len, seg).rotateX(Math.PI / 2).translate(x, y, z));

  // receiver + stock + grip
  box(dark, 0.085, 0.085, 0.24, 0, 0, 0.02);
  box(dark, 0.07, 0.06, 0.14, 0, -0.005, 0.2);
  box(trim, 0.06, 0.03, 0.1, 0, 0.03, 0.27);
  box(dark, 0.04, 0.1, 0.05, 0, -0.085, 0.07, -0.25);
  box(trim, 0.03, 0.035, 0.06, 0, -0.055, -0.03); // trigger guard block
  // barrel shroud + inner barrel + muzzle
  cyl(dark, 0.048, 0.052, 0.26, 0, 0.005, -0.21);
  cyl(trim, 0.024, 0.024, 0.08, 0, 0.005, -0.37, 10);
  cyl(dark, 0.042, 0.034, 0.04, 0, 0.005, -0.42, 12);
  // top capacitor drum + rails
  cyl(trim, 0.03, 0.03, 0.16, 0, 0.075, -0.02, 12);
  box(dark, 0.012, 0.03, 0.2, 0.034, 0.06, -0.02);
  box(dark, 0.012, 0.03, 0.2, -0.034, 0.06, -0.02);
  // side vents (fins)
  for (let i = 0; i < 4; i++) {
    box(trim, 0.012, 0.05, 0.012, 0.05, 0.0, -0.06 + i * 0.03);
    box(trim, 0.012, 0.05, 0.012, -0.05, 0.0, -0.06 + i * 0.03);
  }
  // glowing parts: three resonance rings round the shroud, the capacitor window, muzzle core
  for (const z of [-0.13, -0.2, -0.27]) glow.push(new THREE.TorusGeometry(0.054, 0.004, 6, 20).translate(0, 0.005, z));
  box(glow, 0.022, 0.006, 0.09, 0, 0.106, -0.02);
  cyl(glow, 0.016, 0.016, 0.01, 0, 0.005, -0.441, 10);
  box(glow, 0.004, 0.02, 0.09, 0.0445, 0.012, 0.03);
  box(glow, 0.004, 0.02, 0.09, -0.0445, 0.012, 0.03);

  const mats = {
    dark: new THREE.MeshStandardMaterial({ color: 0x15181b, roughness: 0.62, metalness: 0.45, envMapIntensity: 0.3 }),
    trim: new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.5, metalness: 0.6, envMapIntensity: 0.3 }),
    glow: new THREE.MeshStandardMaterial({ color: 0x0a0d10, emissive: 0x2a8cff, emissiveIntensity: 0.6, roughness: 0.3 }),
  };
  const root = new THREE.Group();
  root.name = 'cannon';
  for (const [k, arr] of Object.entries({ dark, trim, glow })) {
    const m = new THREE.Mesh(mergeGeometries(arr.map((g) => (g.index ? g.toNonIndexed() : g))), mats[k]);
    m.castShadow = m.receiveShadow = false;
    root.add(m);
  }
  root.position.set(-0.01, -0.005, -0.04); // a little further out than the emitter, so the barrel reads
  root.scale.setScalar(0.8);
  root.rotation.y = 0.03;
  root.userData.hand = new THREE.Vector3(-0.02, -0.025, 0.03);
  root.userData.setCharge = (k, empty = false) => {
    mats.glow.emissive.setRGB(empty ? 0.9 : 0.12 + k * 0.6, empty ? 0.2 : 0.45 + k * 0.45, empty ? 0.12 : 1);
    mats.glow.emissiveIntensity = empty ? 0.3 : 0.55 + k * k * 6;
  };
  return root;
}
