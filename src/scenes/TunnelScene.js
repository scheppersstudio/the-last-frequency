import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BaseScene } from './BaseScene.js';
import { events } from '../core/EventBus.js';
import { Echo } from '../enemies/Echo.js';
import { DocumentReader } from '../ui/DocumentReader.js';
import { mergeStatic } from './forest/props.js';
import { rng, paperTexture, debrisGeometry } from './facility/dressing.js';
import { buildCannonModel } from '../player/cannonModel.js';
import { smokeTex } from '../enemies/Echo.js';

// --- layout (metres): the lift cage at +z, the tunnel runs to -z, the armory opens to the left ---
const W = 1.85; // half width (collider inner face)
const WALL_H = 2.2; // where the walls bend into the arched roof
const H = 3.35; // roof crown
const Z0 = 4.2; // back of the lift cage
const Z1 = -63; // end wall with the reactor door
const DOOR_Z = Z1 + 0.6;
const ARM = { x0: -W - 6.4, x1: -W, z0: -18.6, z1: -27.6, h: 3, door0: -21, door1: -25 }; // armory side room
const BENCH = new THREE.Vector3(ARM.x0 + 1.0, 0, (ARM.z0 + ARM.z1) / 2);
const LAMP_Z = [-2, -10, -18, -26, -34, -42, -50, -58];
const LIGHTS = 3; // point lights that follow the lamps nearest to the player (constant light count)

const _v = new THREE.Vector3();
const _guide = new THREE.Vector3();
const _objT = new THREE.Vector3();

/** Cheap 3D value noise (deterministic) for the rock walls. */
function hash(x, y, z) {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}
function noise(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const l = (a, b, t) => a + (b - a) * t;
  const c = (dx, dy, dz) => hash(ix + dx, iy + dy, iz + dz);
  return l(l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v), l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v), w);
}
const rough = (x, y, z) => noise(x * 0.9, y * 0.9, z * 0.9) * 0.65 + noise(x * 2.7, y * 2.7, z * 2.7) * 0.35;

/**
 * A rock surface swept along z: profile(t) -> [x, y, nx, ny] (outward normal), displaced outwards
 * by noise so the cut rock looks hewn. UVs in metres / tile.
 */
function sweep(zA, zB, profile, nT, tile = 2.4) {
  const dz = 0.45;
  const nZ = Math.max(2, Math.ceil(Math.abs(zB - zA) / dz));
  const pos = [];
  const uv = [];
  const idx = [];
  // arc length along the profile for UVs
  const pts = Array.from({ length: nT + 1 }, (_, i) => profile(i / nT));
  const arc = [0];
  for (let i = 1; i < pts.length; i++) arc.push(arc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  for (let j = 0; j <= nZ; j++) {
    const z = zA + ((zB - zA) * j) / nZ;
    for (let i = 0; i <= nT; i++) {
      const [x, y, nx, ny] = pts[i];
      const d = 0.04 + rough(x, y, z) * 0.34;
      pos.push(x + nx * d, y + ny * d, z + (noise(x * 3, y * 3, z) - 0.5) * 0.08);
      uv.push(arc[i] / tile, z / tile);
    }
  }
  const row = nT + 1;
  for (let j = 0; j < nZ; j++) {
    for (let i = 0; i < nT; i++) {
      const a = j * row + i, b = a + 1, c = a + row, e = c + 1;
      // inside faces: winding so the normals point into the tunnel
      if (zB < zA) idx.push(a, c, b, b, c, e);
      else idx.push(a, b, c, b, e, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * Scene 2b — THE DEEP. The facility lift drops into an old mining tunnel (~60 m): hewn rock
 * (Poly Haven rock_face_03, CC0), timber supports, rails, flickering hanging lamps, puddles, fog.
 * ARMORY side room: the Resonance Cannon on the bench, cells, a med canister, doc_06 (maintenance
 * log). Past it the Echoes come out of the walls (tunnel_ambush: 5, incl. a Brute). The reactor door
 * at the end opens once they are gone. Objective: THE HEART.
 */
export class TunnelScene extends BaseScene {
  constructor(game) {
    super(game);
    this.spawn = { position: new THREE.Vector3(0, 0, 2.4), yaw: 0 };
    this.env = {
      fogColor: 0x050506, fogDensity: 0.07, moonIntensity: 0, sky: false,
      hemiIntensity: 0.1, hemiSky: 0x3a3a40, hemiGround: 0x0a0806, exposure: 1.1,
    };
    this.surface = 'dirt';
    this.ambience = 'facility_hum';
    this.offs = [];
    this.timers = [];
    this.static = new THREE.Group();
    this.static.name = 'tunnel-static';
    this.root.add(this.static);
    this.cannonTaken = false;
    this.docRead = false;
    this.lamps = [];
  }

  async load() {
    const l = this.game.loader;
    const [rock, concrete, metal, rust] = await Promise.all([
      l.pbrMaterial('tunnel_rock', { color: 0x5a544c, roughness: 0.95 }),
      l.pbrMaterial('facility_wall', { color: 0x4a4d50, roughness: 0.9 }),
      l.pbrMaterial('facility_floor', { color: 0x2a2b2c, roughness: 0.7, metalness: 0.2 }),
      l.pbrMaterial('metal_rust', { color: 0x7a706a, roughness: 0.75, metalness: 0.7 }),
      Echo.preload(l),
    ]);
    rust.userData.tileM = 1.4;
    const rustDark = rust.clone();
    rustDark.color.setHex(0x4a4440);
    rock.color.setRGB(0.5, 0.5, 0.52); // cooler, less orange under the warm lamps
    const floor = rock.clone();
    floor.color.setRGB(0.36, 0.33, 0.3);
    concrete.userData.tileM = 2.5;
    concrete.color.multiplyScalar(0.7);
    metal.userData.tileM = 1.6;
    this.mats = {
      rock, floor, concrete, metal, rust, rustDark,
      // 13C: grained, stained timber (two grain directions: posts run along v, cap beams along u)
      wood: woodMaterial(false, 0xa8866a),
      woodBeam: woodMaterial(true, 0x9a7656),
      steel: new THREE.MeshStandardMaterial({ color: 0x3d4146, roughness: 0.45, metalness: 0.85 }),
      rail: new THREE.MeshStandardMaterial({ color: 0x4a4038, roughness: 0.5, metalness: 0.8 }),
      dark: new THREE.MeshStandardMaterial({ color: 0x141619, roughness: 0.5, metalness: 0.7 }),
      // 13C: wet patches, not holes: soft ragged edge, mostly see-through, sharp lamp reflections
      water: new THREE.MeshStandardMaterial({ color: 0x2a3036, roughness: 0.04, metalness: 0.35, transparent: true, opacity: 0.6, alphaMap: puddleAlpha(), depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
      bulb: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.1, 1.1) }),
      bulbBad: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.1, 1.1) }),
      red: new THREE.MeshStandardMaterial({ color: 0x140303, emissive: 0xff2414, emissiveIntensity: 2 }),
      hazard: new THREE.MeshStandardMaterial({ color: 0x8a6a10, roughness: 0.8, metalness: 0.2 }),
      cyan: new THREE.MeshStandardMaterial({ color: 0x02080a, emissive: 0x4fd8ff, emissiveIntensity: 1.4 }),
    };
    this.#rock();
    this.#lift();
    this.#supports();
    this.#rails();
    this.#lampsBuild();
    this.#armory();
    this.#door();
    this.#dressing();
    mergeStatic(this.static);
  }

  #b(size, pos, mat, opts = {}) {
    return this.box(size, pos, mat, { cast: false, receive: true, parent: this.static, ...opts });
  }

  // --- build -------------------------------------------------------------------------

  /** Hewn rock walls + arched roof (one mesh), rock floor, colliders. */
  #rock() {
    const { rock, floor } = this.mats;
    const wallL = (t) => [-W, t * WALL_H, -1, 0];
    const wallR = (t) => [W, (1 - t) * WALL_H, 1, 0];
    const roof = (t) => {
      const a = Math.PI * (1 - t); // left → over the top → right
      const x = Math.cos(a) * W;
      const y = WALL_H + Math.sin(a) * (H - WALL_H);
      const n = new THREE.Vector2(Math.cos(a) / W, Math.sin(a) / (H - WALL_H)).normalize();
      return [x, y, n.x, n.y];
    };
    const zEnd = Z1 - 0.2;
    const geos = [
      sweep(Z0, ARM.door0, wallL, 6), sweep(ARM.door1, zEnd, wallL, 6),
      sweep(Z0, zEnd, wallR, 6), sweep(Z0, zEnd, roof, 12),
    ];
    // the end wall around the door and the wall behind the lift: flat rock faces
    const endWall = new THREE.PlaneGeometry(2 * W + 0.8, H + 0.6, 8, 8).translate(0, (H + 0.6) / 2, Z1);
    const back = new THREE.PlaneGeometry(2 * W + 0.8, H + 0.6, 8, 8).rotateY(Math.PI).translate(0, (H + 0.6) / 2, Z0);
    for (const [g, away] of [[endWall, -1], [back, 1]]) {
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + rough(p.getX(i), p.getY(i), p.getZ(i)) * 0.3 * away);
      g.computeVertexNormals();
      geos.push(g);
    }
    const rockMesh = new THREE.Mesh(mergeGeometries(geos), rock);
    rockMesh.receiveShadow = true;
    this.root.add(rockMesh);
    // floor: rock, darker, with ruts
    const fg = new THREE.PlaneGeometry(2 * W + 0.6, Z0 - Z1, 8, 120).rotateX(-Math.PI / 2).translate(0, 0, (Z0 + Z1) / 2);
    const fp = fg.attributes.position;
    const fuv = fg.attributes.uv;
    for (let i = 0; i < fp.count; i++) {
      const x = fp.getX(i), z = fp.getZ(i);
      fp.setY(i, (Math.abs(x) > W - 0.3 ? 0.05 + rough(x, 0, z) * 0.12 : rough(x * 2, 0, z * 2) * 0.03));
      fuv.setXY(i, x / 2, z / 2);
    }
    fg.computeVertexNormals();
    this.root.add(new THREE.Mesh(fg, floor));
    // colliders: floor, walls (left one split by the armory door), roof, both ends
    const len = Z0 - Z1;
    const mid = (Z0 + Z1) / 2;
    this.wall([2 * W + 2, 0.2, len], [0, -0.1, mid]);
    this.wall([1, H + 1, len], [W + 0.5, (H + 1) / 2, mid]);
    this.wall([1, H + 1, Z0 - ARM.door0], [-W - 0.5, (H + 1) / 2, (Z0 + ARM.door0) / 2]);
    this.wall([1, H + 1, ARM.door1 - Z1], [-W - 0.5, (H + 1) / 2, (ARM.door1 + Z1) / 2]);
    this.wall([2 * W + 2, 0.4, len], [0, H + 0.1, mid]);
    this.wall([2 * W + 2, H + 1, 0.4], [0, (H + 1) / 2, Z0 + 0.2]);
    this.wall([2 * W + 2, H + 1, 0.4], [0, (H + 1) / 2, Z1 - 0.2]);
  }

  /** The lift cage the player arrives in (steel bars, plates, the hoist cable going up). */
  #lift() {
    const { steel, dark, cyan } = this.mats;
    const z0 = 0.9, z1 = Z0 - 0.1;
    this.#b([2.4, 0.08, z1 - z0], [0, 0.04, (z0 + z1) / 2], dark, { collider: false });
    this.#b([2.4, 0.08, z1 - z0], [0, 2.7, (z0 + z1) / 2], dark, { collider: false });
    for (const x of [-1.2, 1.2]) {
      for (let z = z0; z <= z1 + 0.01; z += 0.25) this.#b([0.035, 2.66, 0.035], [x, 1.37, z], steel, { collider: false });
      this.#b([0.08, 0.08, z1 - z0], [x, 1.2, (z0 + z1) / 2], steel, { collider: false });
      this.wall([0.1, 2.7, z1 - z0], [x, 1.35, (z0 + z1) / 2]);
    }
    for (let x = -1.2; x <= 1.21; x += 0.25) this.#b([0.035, 2.66, 0.035], [x, 1.37, z1], steel, { collider: false });
    // open gate folded to the sides, a cyan status strip, the hoist cable
    this.#b([0.05, 2.6, 0.6], [-1.15, 1.3, z0 + 0.35], steel, { collider: false });
    this.#b([2.2, 0.04, 0.04], [0, 2.62, z0 + 0.05], cyan, { collider: false });
    this.#b([0.05, H, 0.05], [0, 2.7 + H / 2, (z0 + z1) / 2], dark, { collider: false });
  }

  /** Timber frames every 4 m (posts + cap beam + braces, iron straps and bolts), posts collide. */
  #supports() {
    const { wood, woodBeam, rail, rustDark } = this.mats;
    const r = rng(77);
    for (let z = -2; z > Z1 + 2; z -= 4) {
      const atArmory = z < ARM.door0 + 1 && z > ARM.door1 - 1;
      const lean = (r() - 0.5) * 0.03; // old timber, not quite plumb
      for (const s of [-1, 1]) {
        if (s < 0 && atArmory) continue;
        const w = 0.2 + r() * 0.05;
        this.#b([w, 2.55, w], [s * (W - 0.25), 1.27, z], wood).rotation.z = lean;
        this.#b([0.12, 0.7, 0.12], [s * (W - 0.55), 2.2, z], wood, { collider: false, rotY: 0 }).rotation.z = s * 0.8;
        // iron strap round the post head + a foot plate, bolt heads on the strap
        this.#b([w + 0.03, 0.09, w + 0.03], [s * (W - 0.25), 2.38, z], rustDark, { collider: false });
        this.#b([w + 0.08, 0.05, w + 0.08], [s * (W - 0.25), 0.03, z], rustDark, { collider: false });
        for (const y of [2.38, 0.7]) this.#b([0.05, 0.05, 0.03], [s * (W - 0.25), y, z + w / 2 + 0.015], rail, { collider: false });
      }
      this.#b([2 * W - 0.2, 0.22 + r() * 0.05, 0.26], [0, 2.62, z], woodBeam, { collider: false }).rotation.z = (r() - 0.5) * 0.025;
      for (const x of [-0.6, 0.6]) this.#b([0.08, 0.3, 0.3], [x, 2.62, z], rustDark, { collider: false }); // beam clamps
      this.#b([0.3, 0.3, 0.3], [-(W - 0.25), 0.15, z], rail, { collider: false }).rotation.y = 0.7;
    }
  }

  /** Two rails on wooden sleepers, the whole length; a tipped-over mine cart. */
  #rails() {
    const { rail, woodBeam, dark } = this.mats;
    const len = 0.4 - Z1 - 1;
    for (const x of [-0.55, 0.55]) this.#b([0.07, 0.09, len], [x, 0.07, 0.4 - len / 2], rail, { collider: false });
    for (let z = 0.2; z > Z1 + 1.2; z -= 0.8) this.#b([1.6, 0.06, 0.2], [0, 0.03, z], woodBeam, { collider: false });
    // mine cart, nose-down on its side
    const cart = new THREE.Group();
    const b = (s, p, m) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(...s), m);
      mesh.position.set(...p);
      cart.add(mesh);
    };
    b([1.0, 0.08, 1.5], [0, 0.25, 0], dark);
    b([0.08, 0.7, 1.5], [0.5, 0.6, 0], dark);
    b([0.08, 0.7, 1.5], [-0.5, 0.6, 0], dark);
    b([1.0, 0.7, 0.08], [0, 0.6, 0.75], dark);
    b([1.0, 0.7, 0.08], [0, 0.6, -0.75], dark);
    for (const z of [-0.5, 0.5]) for (const x of [-0.45, 0.45]) b([0.06, 0.3, 0.3], [x, 0.15, z], rail);
    cart.position.set(1.05, 0, -13.5);
    cart.rotation.set(0, 0.3, -0.25);
    this.static.add(cart);
    this.wall([1.2, 1.1, 1.7], [1.05, 0.55, -13.5]);
  }

  /** Lamps hanging from the cap beams; 3 point lights follow the nearest ones and flicker. */
  #lampsBuild() {
    const { dark, bulb, bulbBad } = this.mats;
    for (const [i, z] of LAMP_Z.entries()) {
      const x = (i % 2 ? 0.35 : -0.35);
      this.#b([0.02, 0.45, 0.02], [x, 2.28, z], dark, { collider: false });
      const housing = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.16, 10, 1, true).translate(0, -0.08, 0), dark);
      housing.position.set(x, 2.1, z);
      this.static.add(housing);
      const bad = i % 3 === 1;
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), bad ? bulbBad : bulb);
      b.position.set(x, 2.0, z);
      this.static.add(b);
      this.lamps.push({ pos: new THREE.Vector3(x, 1.95, z), bad, phase: i * 1.7 });
    }
    this.lights = Array.from({ length: LIGHTS }, () => {
      const l = new THREE.PointLight(0xffb070, 5, 11, 1.6);
      l.castShadow = false;
      this.root.add(l);
      return l;
    });
    // the armory has its own caged lamp
    this.armLight = new THREE.PointLight(0xcfe0ff, 4, 9, 1.5);
    this.armLight.castShadow = false;
    this.armLight.position.set((ARM.x0 + ARM.x1) / 2, ARM.h - 0.4, (ARM.z0 + ARM.z1) / 2);
    this.root.add(this.armLight);
  }

  /** ARMORY B-3: concrete room, racks, the bench with the cannon, cells, doc_06. */
  #armory() {
    const { concrete, metal, steel, dark, cyan, hazard } = this.mats;
    const { x0, x1, z0, z1, h, door0, door1 } = ARM;
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    this.#b([x1 - x0, 0.2, z0 - z1], [cx, -0.1, cz], metal);
    this.#b([x1 - x0, 0.2, z0 - z1], [cx, h + 0.1, cz], concrete);
    this.#b([x1 - x0, h, 0.25], [cx, h / 2, z0 + 0.12], concrete);
    this.#b([x1 - x0, h, 0.25], [cx, h / 2, z1 - 0.12], concrete);
    this.#b([0.25, h, z0 - z1], [x0 - 0.12, h / 2, cz], concrete);
    // front wall (tunnel side) with the doorway
    this.#b([0.25, h, z0 - door0], [x1 - 0.12, h / 2, (z0 + door0) / 2], concrete);
    this.#b([0.25, h, door1 - z1], [x1 - 0.12, h / 2, (door1 + z1) / 2], concrete);
    this.#b([0.25, h - 2.4, door0 - door1], [x1 - 0.12, 2.4 + (h - 2.4) / 2, (door0 + door1) / 2], concrete, { collider: false });
    // steel door frame + hazard band + the sign
    for (const z of [door0, door1]) this.#b([0.4, 2.45, 0.14], [x1 + 0.05, 1.22, z], steel, { collider: false });
    this.#b([0.4, 0.14, door0 - door1 + 0.14], [x1 + 0.05, 2.45, (door0 + door1) / 2], steel, { collider: false });
    this.#b([0.05, 0.12, door0 - door1], [x1 + 0.27, 2.3, (door0 + door1) / 2], hazard, { collider: false });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.35), new THREE.MeshBasicMaterial({ map: signTexture('ARMORY  B-3'), transparent: true }));
    sign.rotation.y = Math.PI / 2;
    sign.position.set(x1 + 0.3, 2.75, (door0 + door1) / 2);
    this.root.add(sign);
    // racks along the back wall: frames + empty slots, two rifles-shaped blanks left behind
    for (let i = 0; i < 3; i++) {
      const z = z0 - 1.3 - i * 2.6;
      this.#b([0.5, 2.1, 1.9], [x0 + 0.3, 1.05, z], dark);
      for (const y of [0.6, 1.2, 1.8]) this.#b([0.52, 0.05, 1.9], [x0 + 0.3, y, z], steel, { collider: false });
    }
    // crates
    this.#b([0.9, 0.7, 0.9], [x1 - 0.9, 0.35, z1 + 0.7], dark);
    this.#b([0.7, 0.55, 0.7], [x1 - 0.9, 0.98, z1 + 0.75], hazard, { rotY: 0.3 });
    this.#b([0.8, 0.6, 0.8], [cx, 0.3, z0 - 0.7], dark, { rotY: 0.2 });
    // the bench with the cannon
    this.#b([1.0, 0.08, 2.0], [BENCH.x + 0.35, 0.92, BENCH.z], steel);
    this.#b([0.9, 0.88, 0.06], [BENCH.x + 0.35, 0.44, BENCH.z - 0.95], dark, { collider: false });
    this.#b([0.9, 0.88, 0.06], [BENCH.x + 0.35, 0.44, BENCH.z + 0.95], dark, { collider: false });
    this.#b([0.04, 0.04, 1.8], [BENCH.x + 0.86, 0.97, BENCH.z], cyan, { collider: false });
    const cannon = buildCannonModel();
    cannon.position.set(BENCH.x + 0.35, 1.08, BENCH.z + 0.1);
    cannon.rotation.set(0, Math.PI / 2 + 0.25, Math.PI / 2);
    cannon.scale.setScalar(2.5);
    cannon.userData.setCharge(0.1);
    this.root.add(cannon);
    this.cannonProp = cannon;
    const proxy = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.4, 1.1), new THREE.MeshBasicMaterial({ visible: false }));
    proxy.position.set(BENCH.x + 0.35, 1.15, BENCH.z + 0.1);
    this.root.add(proxy);
    this.cannonEntry = this.interactable(proxy, { prompt: 'Take the Resonance Cannon', distance: 2.6, onInteract: () => this.#takeCannon() });
    // doc_06 on the bench
    const doc = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.297), new THREE.MeshStandardMaterial({ map: paperTexture(), color: 0xd8d2c4, roughness: 0.9, emissive: 0x6d6a60, emissiveIntensity: 0.25, side: THREE.DoubleSide }));
    doc.rotation.set(-Math.PI / 2, 0, 0.5);
    doc.position.set(BENCH.x + 0.4, 0.965, BENCH.z - 0.72);
    this.root.add(doc);
    this.docObj = doc;
    this.interactable(doc, { prompt: 'Read the maintenance log', distance: 2.4, onInteract: () => this.game.openModal(new DocumentReader(this.game, 'doc_06')) });
  }

  /**
   * 13C blast door: a thick rusted steel slab with ribs, rivets, hazard bands, a central lock wheel
   * and two locking bars, in a steel frame bolted into the rock. Status lamp red -> green when the
   * shaft is clear, a cold seam glows round the slab once it unlocks. Opening: the wheel spins, the
   * bars retract, the slab grinds up into the roof (dust, shake, the reactor's light spills through).
   */
  #door() {
    const { concrete, steel, rust, rustDark, rail } = this.mats;
    const z = DOOR_Z;
    this.#b([0.5, H, 0.5], [-1.5, H / 2, z], concrete);
    this.#b([0.5, H, 0.5], [1.5, H / 2, z], concrete);
    this.#b([3.5, 0.6, 0.5], [0, 2.9, z], concrete, { collider: false });
    // frame: jambs + head + sill, anchor plates on the pillars, bolt heads
    const fz = z + 0.2;
    for (const s of [-1, 1]) {
      this.#b([0.18, 2.7, 0.42], [s * 1.33, 1.35, fz - 0.05], rustDark, { collider: false });
      for (const y of [0.45, 1.35, 2.25]) {
        this.#b([0.26, 0.34, 0.04], [s * 1.6, y, z + 0.27], rustDark, { collider: false });
        for (const [bx, by] of [[-0.08, -0.11], [0.08, -0.11], [-0.08, 0.11], [0.08, 0.11]]) this.#b([0.045, 0.045, 0.04], [s * 1.6 + bx, y + by, z + 0.3], rail, { collider: false });
      }
      for (let y = 0.25; y < 2.6; y += 0.32) this.#b([0.05, 0.05, 0.03], [s * 1.33, y, fz + 0.18], rail, { collider: false });
    }
    this.#b([2.84, 0.2, 0.42], [0, 2.71, fz - 0.05], rustDark, { collider: false });
    this.#b([2.84, 0.06, 0.5], [0, 0.03, fz - 0.05], rustDark, { collider: false });
    for (let x = -1.2; x <= 1.21; x += 0.3) this.#b([0.05, 0.05, 0.03], [x, 2.71, fz + 0.18], rail, { collider: false });

    // the slab (moves): rust steel + ribs + stiffeners + rivets merged, hazard bands, lock wheel, bars
    const slab = new THREE.Group();
    slab.position.set(0, 0, z);
    const part = (size, pos, mat) => this.box(size, pos, mat, { collider: false, cast: false, receive: true, parent: slab });
    part([2.48, 2.58, 0.34], [0, 1.29, 0], rust);
    for (const y of [0.62, 1.29, 1.96]) part([2.48, 0.12, 0.08], [0, y, 0.2], rust);
    for (const x of [-1.16, 1.16]) part([0.12, 2.58, 0.08], [x, 1.29, 0.2], rust);
    part([0.9, 0.9, 0.05], [0, 1.29, 0.19], rustDark); // wheel backing plate
    const rivet = new THREE.SphereGeometry(0.022, 6, 4).scale(1, 1, 0.55);
    const rivets = [];
    for (const y of [0.62, 1.29, 1.96]) for (let x = -1.05; x <= 1.06; x += 0.21) if (Math.abs(x) > 0.5 || y !== 1.29) rivets.push(rivet.clone().translate(x, y + 0.035, 0.245));
    for (const x of [-1.16, 1.16]) for (let y = 0.15; y < 2.5; y += 0.22) rivets.push(rivet.clone().translate(x, y, 0.245));
    const rv = new THREE.Mesh(mergeGeometries(rivets), rust);
    slab.add(rv);
    const hz = new THREE.MeshStandardMaterial({ map: hazardTexture(), roughness: 0.75, metalness: 0.3 });
    for (const y of [0.17, 2.42]) {
      const band = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.26), hz);
      band.position.set(0, y, 0.172);
      slab.add(band);
    }
    mergeStatic(slab);
    this.root.add(slab);
    this.slab = slab;
    // lock wheel (spins open)
    const wheel = new THREE.Group();
    wheel.position.set(0, 1.29, z + 0.3);
    const wheelGeo = [new THREE.TorusGeometry(0.3, 0.035, 8, 28), new THREE.CylinderGeometry(0.08, 0.08, 0.1, 12).rotateX(Math.PI / 2)];
    for (let i = 0; i < 4; i++) wheelGeo.push(new THREE.BoxGeometry(0.6, 0.035, 0.035).rotateZ((i * Math.PI) / 4));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      wheelGeo.push(new THREE.SphereGeometry(0.03, 6, 4).translate(Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0.02)); // grip knobs
    }
    wheel.add(new THREE.Mesh(mergeGeometries(wheelGeo.map((g) => g.index ? g.toNonIndexed() : g)), steel));
    this.root.add(wheel);
    this.wheel = wheel;
    // locking bars: from the hub into the jambs
    this.bars = [-1, 1].map((s) => {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.1, 0.07), steel);
      bar.position.set(s * 0.78, 1.29, z + 0.26);
      this.root.add(bar);
      return bar;
    });
    // seam: glows round the slab once it unlocks
    this.seamMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 0.9, 1.6), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const seam = mergeGeometries([
      new THREE.BoxGeometry(2.56, 0.025, 0.02).translate(0, 2.595, 0), new THREE.BoxGeometry(2.56, 0.025, 0.02).translate(0, 0.07, 0),
      new THREE.BoxGeometry(0.025, 2.55, 0.02).translate(-1.255, 1.33, 0), new THREE.BoxGeometry(0.025, 2.55, 0.02).translate(1.255, 1.33, 0),
    ]);
    const seamMesh = new THREE.Mesh(seam, this.seamMat);
    seamMesh.position.set(0, 0, z + 0.18);
    this.root.add(seamMesh);
    // the reactor's light behind the door, seen once the slab lifts
    this.spill = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 2.6), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 1.0, 1.8), fog: false }));
    this.spill.position.set(0, 1.3, z - 0.3);
    this.spill.visible = false;
    this.root.add(this.spill);

    this.doorCollider = this.physics.addBox(new THREE.Vector3(0, 1.3, z), new THREE.Vector3(2.6, 2.6, 0.3));
    // status lamp in a caged housing above the door: red until the shaft is clear, then green
    this.#b([0.3, 0.2, 0.16], [0, 3.05, z + 0.3], rustDark, { collider: false });
    this.doorLampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.25, 0.12) });
    this.doorLamp = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), this.doorLampMat);
    this.doorLamp.position.set(0, 3.05, z + 0.42);
    this.root.add(this.doorLamp);
    this.doorHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex(), color: new THREE.Color(1, 0.1, 0.05), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.6 }));
    this.doorHalo.scale.setScalar(0.7);
    this.doorHalo.raycast = () => {}; // footstep/interaction rays skip it (Sprite.raycast needs a camera)
    this.doorHalo.position.copy(this.doorLamp.position);
    this.root.add(this.doorHalo);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.4, 0.08), steel);
    panel.position.set(1.25, 1.3, z + 0.3);
    this.root.add(panel);
    this.panelLamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.2, 0.1) });
    const btn = new THREE.Mesh(new THREE.CircleGeometry(0.05, 12), this.panelLamp);
    btn.position.set(1.25, 1.33, z + 0.345);
    this.root.add(btn);
    this.doorEntry = this.interactable(panel, { prompt: 'Open the reactor door', distance: 2.6, onInteract: () => this.#useDoor() });
    this.doorPos = new THREE.Vector3(0, 1.2, z);
    void rail;
  }

  /** Opening sequence (seconds since use): wheel spins, bars retract, slab grinds up into the roof. */
  #animateDoor(dt) {
    const t = (this.doorT += dt);
    const ease = (x) => { x = THREE.MathUtils.clamp(x, 0, 1); return x * x * (3 - 2 * x); };
    const z = DOOR_Z;
    this.wheel.rotation.z = -ease(t / 0.7) * Math.PI * 1.5;
    const b = ease((t - 0.4) / 0.4);
    for (const [i, bar] of this.bars.entries()) bar.position.x = (i ? 1 : -1) * (0.78 - 0.55 * b);
    const k = ease((t - 0.85) / 1.5);
    this.slab.position.y = 2.7 * k;
    this.wheel.position.y = 1.29 + 2.7 * k;
    for (const bar of this.bars) bar.position.y = 1.29 + 2.7 * k;
    this.spill.visible = k > 0;
    this.seamMat.opacity = t < 0.85 ? 0.5 + ease(t / 0.85) * 1.5 : Math.max(0, 2 - k * 4);
    if (k > 0 && !this.dustDone) {
      this.dustDone = true;
      const g = this.game;
      g.shake(0.3);
      g.audio.staticBurst(1.2, 0.25, 260);
      for (let x = -1.1; x <= 1.1; x += 0.55) g.combatFx?.dirt(_v.set(x, 0.1, z + 0.35), { count: 6, speed: 1.6, spread: 0.5, size: 0.04 });
      for (let x = -1.1; x <= 1.1; x += 0.73) g.combatFx?.dirt(_v.set(x, 2.6, z + 0.35), { count: 4, speed: 0.8, spread: 0.4, size: 0.03 });
    }
    if (this.doorCollider && k > 0.6) {
      this.physics.world.removeCollider(this.doorCollider, false);
      this.doorCollider = null;
    }
  }

  /** Puddles, rubble, loose rock, pickups. */
  #dressing() {
    const r = rng(31);
    const puddles = [];
    for (const [x, z, s] of [[-0.6, -5, 1.0], [0.9, -11, 0.7], [-0.3, -19, 1.3], [0.4, -29, 0.9], [-0.8, -38, 1.1], [0.6, -45, 0.8], [0, -53, 1.4], [-0.5, -59, 0.7]]) {
      const g = new THREE.CircleGeometry(1, 18).rotateX(-Math.PI / 2);
      g.scale(s * (0.8 + r() * 0.5), 1, s * (1.2 + r() * 0.8));
      g.translate(x, 0.045, z);
      puddles.push(g);
    }
    const water = new THREE.Mesh(mergeGeometries(puddles), this.mats.water);
    water.renderOrder = 1;
    this.root.add(water);
    const debris = new THREE.Mesh(debrisGeometry([
      { x: -1.4, z: -7, n: 10, spread: 0.5 }, { x: 1.4, z: -16, n: 12, spread: 0.6, slab: true }, { x: -1.3, z: -31, n: 9, spread: 0.5 },
      { x: 1.3, z: -40, n: 14, spread: 0.7 }, { x: -1.4, z: -48, n: 10, spread: 0.5, slab: true }, { x: 1.3, z: -56, n: 8, spread: 0.4 },
    ], r), this.mats.floor);
    this.root.add(debris);
  }

  // --- story -------------------------------------------------------------------------

  start(state) {
    const g = this.game;
    this.flashBase = g.flashlight.maxIntensity;
    g.flashlight.maxIntensity = 75;
    g.scanner.setGuide(() => this.#guidePoint());
    g.viewModel.setHidden(false);
    this.offs.push(
      events.on('document:read', ({ id }) => {
        if (id !== 'doc_06') return;
        this.docRead = true;
        g.mark('read_doc_06');
      }),
    );
    // pickups: med canisters + cannon cells (ids keep taken ones taken across checkpoints)
    const taken = new Set(state?.pickups ?? []);
    const add = (id, type, x, z) => !taken.has(id) && g.pickups.add(type, new THREE.Vector3(x, 0, z), { id });
    add('t_hp1', 'health', ARM.x1 - 1.0, ARM.z0 - 1.6);
    add('t_am1', 'ammo', BENCH.x + 1.3, BENCH.z + 1.6);
    add('t_am2', 'ammo', BENCH.x + 1.3, BENCH.z - 1.6);
    add('t_am3', 'ammo', 0.9, -47);
    add('t_hp2', 'health', -0.9, -52);
    add('t_hp3', 'health', 0.8, -59);

    if (state) {
      g.waves.restore(state.completed ?? []);
      this.docRead = !!state.docRead;
      if (state.cannon) this.#takeCannon(true);
    }
    const ambush = g.waves.arm('tunnel_ambush', {
      onStart: () => {
        g.mark('tunnel_ambush');
        g.flashlight.flicker = 1.4;
        g.shake(0.3);
        events.emit('tunnel:rockfall', { position: new THREE.Vector3(0, 2, -38) });
        g.dialogue.play('t_unknown_04');
        g.objectives.set('the-deep', 'Survive the ambush', 'THE HEART');
      },
      onClear: () => this.#ambushCleared(),
    });
    if (!ambush) this.#ambushCleared(true);
    if (state) return;
    g.mark('tunnel_start');
    g.objectives.set('the-deep', 'Follow the mine tunnel down', 'THE HEART');
    events.emit('tunnel:enter');
    this.#after(2.0, () => g.dialogue.play('t_mara_09'));
    this.#after(5.0, () => events.emit('tunnel:creak', { position: new THREE.Vector3(0, 2.5, -8) }));
  }

  getState() {
    return {
      cannon: this.cannonTaken, docRead: this.docRead,
      completed: [...this.game.waves.completed], pickups: this.game.pickups.taken(),
    };
  }

  #after(seconds, fn) {
    this.timers.push({ t: seconds, fn });
  }

  #takeCannon(silent = false) {
    const g = this.game;
    if (this.cannonTaken) return;
    this.cannonTaken = true;
    this.cannonProp.visible = false;
    g.interaction.unregister(this.cannonEntry);
    if (silent) return;
    g.weapon.grantCannon();
    g.mark('cannon_pickup');
    g.audio.beep(700, 0.15, 0.1);
    g.ui.toast('RESONANCE CANNON · HOLD [LMB] TO CHARGE · [1] / [2] SWITCH', 4);
    g.dialogue.play('t_elias_cannon');
    g.objectives.set('the-deep', 'Reach the reactor door', 'THE HEART');
  }

  #ambushCleared(silent = false) {
    this.cleared = true;
    this.panelLamp.color.setRGB(0.2, 2.6, 0.6);
    this.doorLampMat?.color.setRGB(0.25, 3, 0.7);
    this.doorHalo?.material.color.setRGB(0.1, 1, 0.3);
    if (silent) return;
    const g = this.game;
    g.mark('tunnel_clear');
    g.objectives.set('the-deep', 'Open the reactor door', 'THE HEART');
  }

  #useDoor() {
    const g = this.game;
    if (this.opening) return;
    if (!this.cleared) {
      g.audio.beep(240, 0.12, 0.1);
      g.ui.toast(g.waves.active('tunnel_ambush') ? 'DOOR LOCKED DOWN — ECHOES IN THE SHAFT' : 'DOOR LOCKED DOWN', 2.2);
      return;
    }
    this.opening = true;
    this.doorT = 0;
    g.mark('reactor_door');
    g.objectives.complete('the-deep');
    g.audio.staticBurst(0.5, 0.15, 500);
    this.#after(2.4, () => g.scenes.load('reactor'));
  }

  /** Objective diamond target while scanning (ids: docs/STORY.md): the armory bench, then the reactor door. */
  objectiveTarget(id) {
    if (id !== 'the-deep') return null;
    return this.cannonTaken ? _objT.copy(this.doorPos) : _objT.set(BENCH.x + 0.35, 1.1, BENCH.z);
  }

  #guidePoint() {
    const p = this.game.player.position;
    if (!this.cannonTaken) {
      if (p.x < ARM.x1) return _guide.set(BENCH.x + 0.35, 1.1, BENCH.z);
      return p.z > ARM.door0 + 4 ? _guide.set(0, 1.2, (ARM.door0 + ARM.door1) / 2) : _guide.set(ARM.x1, 1.2, (ARM.door0 + ARM.door1) / 2);
    }
    if (p.x < ARM.x1 - 0.3) return _guide.set(ARM.x1 + 0.5, 1.2, (ARM.door0 + ARM.door1) / 2);
    return _guide.copy(this.doorPos);
  }

  /** Waypoints for the scripted test (the layout lives here). */
  get nav() {
    const dz = (ARM.door0 + ARM.door1) / 2;
    return {
      toArmory: [[0, -10], [0, dz], [ARM.x1 - 1.2, dz], [BENCH.x + 1.4, BENCH.z + 0.3]],
      cannon: [BENCH.x + 0.35, 1.1, BENCH.z + 0.1],
      doc: this.docObj.position.toArray(),
      docStand: [BENCH.x + 1.3, BENCH.z - 0.9],
      out: [[ARM.x1 - 1.2, dz], [0, dz - 0.5]],
      ambush: [[0, -33], [0, -36]],
      toDoor: [[0, -44], [0, -54], [0.4, DOOR_Z + 1.6]],
      panel: [1.25, 1.3, DOOR_Z + 0.3],
    };
  }

  // --- per frame ---------------------------------------------------------------------

  update(dt) {
    super.update(dt);
    const g = this.game;
    const t = this.time;
    for (const tm of [...this.timers]) {
      if ((tm.t -= dt) <= 0) {
        this.timers.splice(this.timers.indexOf(tm), 1);
        tm.fn();
      }
    }
    // the nearest lamps get the point lights; flicker: bad lamps drop out, all stutter a little
    const p = g.player.position;
    const near = [...this.lamps].sort((a, b) => Math.abs(a.pos.z - p.z) - Math.abs(b.pos.z - p.z)).slice(0, LIGHTS);
    for (const [i, l] of this.lights.entries()) {
      const lamp = near[i];
      l.position.copy(lamp.pos);
      const f = lamp.bad
        ? (Math.sin(t * 13 + lamp.phase) * Math.sin(t * 4.1 + lamp.phase) > 0.35 ? 0.08 : 1)
        : 0.92 + Math.sin(t * 9.3 + lamp.phase) * 0.05 + (Math.random() < 0.01 ? -0.6 : 0);
      l.intensity = 5.5 * f;
    }
    const bad = Math.sin(t * 13 + 1.7) * Math.sin(t * 4.1 + 1.7) > 0.35;
    this.mats.bulbBad.color.setRGB(bad ? 0.2 : 3.2, bad ? 0.14 : 2.1, bad ? 0.07 : 1.1);
    this.armLight.intensity = 4 * (Math.sin(t * 17) * Math.sin(t * 3.3) > 0.92 ? 0.2 : 1);
    if (this.cannonProp.visible) this.cannonProp.userData.setCharge(0.08 + Math.max(0, Math.sin(t * 2.4)) * 0.12);
    // status lamp: slow red pulse while locked down, steady green once clear; seam breathes when unlocked
    const pulse = this.cleared ? 1 : 0.55 + Math.sin(t * 5) * 0.45;
    this.doorHalo.material.opacity = 0.6 * pulse;
    if (!this.cleared) this.doorLampMat.color.setRGB(3 * pulse, 0.25 * pulse, 0.12 * pulse);
    if (this.doorT !== undefined) this.#animateDoor(dt);
    else this.seamMat.opacity = this.cleared ? 0.35 + Math.sin(t * 2.2) * 0.15 : 0;
    void _v;
  }

  dispose() {
    this.offs.forEach((off) => off());
    if (this.flashBase) this.game.flashlight.maxIntensity = this.flashBase;
    this.game.ui.setHint(null);
    this.game.closeModal();
    super.dispose();
  }
}

/** White stencil text on a dark plate (canvas texture). */
function signTexture(text) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(20,22,24,0.9)';
  g.fillRect(0, 0, 512, 128);
  g.strokeStyle = 'rgba(200,170,60,0.9)';
  g.lineWidth = 6;
  g.strokeRect(6, 6, 500, 116);
  g.fillStyle = '#d8d4c8';
  g.font = '700 66px Rajdhani, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 256, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Timber: grain streaks, knots, a water stain rising from the foot. horizontal: grain along u. */
function woodMaterial(horizontal, tint) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 512;
  const g = c.getContext('2d');
  const r = rng(horizontal ? 5 : 9);
  g.fillStyle = '#6e5238';
  g.fillRect(0, 0, 128, 512);
  for (let i = 0; i < 90; i++) {
    const x = r() * 128;
    const w = 0.6 + r() * 2.4;
    const l = 30 + r() * 60;
    g.strokeStyle = `rgba(${r() < 0.5 ? '40,26,16' : '150,118,84'},${0.15 + r() * 0.35})`;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x, 0);
    for (let y = 0; y <= 512; y += 32) g.lineTo(x + Math.sin(y / l + i) * 3, y);
    g.stroke();
  }
  for (let i = 0; i < 5; i++) { // knots
    const x = 15 + r() * 98;
    const y = r() * 512;
    for (let k = 4; k > 0; k--) {
      g.fillStyle = `rgba(45,28,16,${0.25 + (4 - k) * 0.12})`;
      g.beginPath();
      g.ellipse(x, y, k * 2.2, k * 5, 0, 0, Math.PI * 2);
      g.fill();
    }
  }
  const stain = g.createLinearGradient(0, 512, 0, 300); // damp from the floor (v = 0 at the bottom)
  stain.addColorStop(0, 'rgba(20,16,12,0.65)');
  stain.addColorStop(1, 'rgba(20,16,12,0)');
  g.fillStyle = stain;
  g.fillRect(0, 300, 128, 212);
  for (let i = 0; i < 40; i++) { // grime blotches
    g.fillStyle = `rgba(25,20,15,${r() * 0.2})`;
    g.fillRect(r() * 128, r() * 512, 4 + r() * 18, 6 + r() * 40);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  if (horizontal) {
    tex.center.set(0.5, 0.5);
    tex.rotation = Math.PI / 2;
  }
  // faint bounce light so the grain still reads on faces turned away from the lamps
  const m = new THREE.MeshStandardMaterial({ map: tex, color: tint, roughness: 0.88, emissive: 0x3a2818, emissiveMap: tex, emissiveIntensity: 0.55 });
  m.userData.tileM = horizontal ? 1.6 : 2.6;
  return m;
}

/** Yellow/black diagonal hazard stripes, worn at the edges. */
function hazardTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 32;
  const g = c.getContext('2d');
  g.fillStyle = '#1a1712';
  g.fillRect(0, 0, 256, 32);
  g.fillStyle = '#b8901c';
  for (let x = -32; x < 288; x += 32) {
    g.beginPath();
    g.moveTo(x, 32);
    g.lineTo(x + 16, 32);
    g.lineTo(x + 32, 0);
    g.lineTo(x + 16, 0);
    g.fill();
  }
  const r = rng(13);
  for (let i = 0; i < 120; i++) { // chipped paint
    g.fillStyle = `rgba(60,40,28,${0.3 + r() * 0.5})`;
    g.fillRect(r() * 256, r() * 32, 1 + r() * 4, 1 + r() * 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Ragged puddle shape: soft blotchy alpha so the edge never reads as a hole. */
function puddleAlpha() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, 128, 128);
  const r = rng(21);
  for (let i = 0; i < 26; i++) {
    const a = r() * Math.PI * 2;
    const d = r() * 30;
    const x = 64 + Math.cos(a) * d;
    const y = 64 + Math.sin(a) * d;
    const rad = 14 + r() * 22;
    const grd = g.createRadialGradient(x, y, 0, x, y, rad);
    grd.addColorStop(0, 'rgba(255,255,255,0.5)');
    grd.addColorStop(0.7, 'rgba(255,255,255,0.25)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
  }
  return new THREE.CanvasTexture(c);
}
