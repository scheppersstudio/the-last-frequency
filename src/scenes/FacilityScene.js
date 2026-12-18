import * as THREE from 'three';
import { BaseScene } from './BaseScene.js';
import { events } from '../core/EventBus.js';
import { Echo } from '../enemies/Echo.js';
import { instancedFromGLB, fitGLB, mergeStatic } from './forest/props.js';
import { FrequencyPuzzle } from '../ui/FrequencyPuzzle.js';
import { DocumentReader } from '../ui/DocumentReader.js';
import { FOREST_MARKINGS } from '../data/signals.js';
import { rng, buildHologram, puddleGeometry, debrisGeometry, cableGeometry, paperGeometry, paperTexture } from './facility/dressing.js';
import { swapLostFigure } from '../cinematics/lostFigure.js';
import { TUBE_CM, TUBE_PROFILE, buildTubeCorridor, prepareLab, shareMaterials, buildDust, meshBox } from './facility/models.js';
import { buildGenerator, buildSecurityDoor, hazardMaterial, lightFixture, recessedStrip, cyl, part, boxGeo } from './facility/kit.js';

// --- layout (metres; the player walks towards -z) ------------------------------------
const T = 0.25; // wall thickness
const H = 3; // junction / room ceiling
const CW = 1.5; // stairwell half width
const NW = 2.1; // corridor envelope half width (junctions, antechamber); the tubes sit inside it
const STAIR = { top: 3.2, zTop: 5, zBottom: 0.5, zBack: 8, ceil: 6.4 };
const CORRIDOR_END = -34;
// Corridor: tube A → junction 1 (generator door) → tube B → junction 2 (lab door) → antechamber.
const TUBE_K = 1.6 * TUBE_CM; // scifi_corridor.glb scale (cm → m, ×1.6 so the Echo fits the portals)
const TUBE_LEN = TUBE_PROFILE.len * TUBE_K;
const TUBE_Y = -TUBE_PROFILE.walkY * TUBE_K + 0.015; // walkway just above the floor box
const PORTAL = { w: 2 * TUBE_PROFILE.portalHalfW * TUBE_K + 0.06, h: TUBE_PROFILE.portalTop * TUBE_K + TUBE_Y + 0.03 };
const WALK = 1.0; // inner face of the tube side colliders (|x|)
const TUBE_CEIL = TUBE_PROFILE.ceil * TUBE_K + TUBE_Y;
const JN = 2.8; // junction length (0.4 m bulkheads at both ends)
const BULK = 0.4;
const Z0 = STAIR.zBottom - BULK; // tube A north edge (bulkhead at the stair foot)
const J1 = Z0 - TUBE_LEN; // junction 1 north edge (z)
const J2 = J1 - JN - TUBE_LEN; // junction 2 north edge
const ANTE = J2 - JN; // antechamber north edge
const TUBES = [Z0 - TUBE_LEN / 2, J1 - JN - TUBE_LEN / 2]; // tube centres
const GEN = { x0: -NW - 9, x1: -NW, z0: J1 - JN / 2 + 4.5, z1: J1 - JN / 2 - 4.5, door: J1 - JN / 2 };
// The lab is scifi_lab.glb turned -90° (model +z → world -x, model x → world z); front edge on the wall.
const LAB_T = { x: NW + T + 1, z: J2 - JN / 2 + 0.2 }; // model origin: door at model x ≈ -0.2 (clear of the table)
const LAB = { x0: NW + T, x1: NW + T + 8, z0: 11 + LAB_T.z, z1: -3 + LAB_T.z, door: J2 - JN / 2, h: 4.05 };
const HALL = { x: 8, z0: CORRIDOR_END, z1: -66, h: 6 };
const LIFT = { w: 1.6, z1: -69 };
const DOOR_W = 1.6;
const SEC_W = 2.4; // security door opening
const PUZZLE_FREQ = Number(FOREST_MARKINGS[0].label); // 147.3, seen on the tree in the forest
const SLEEPER_TUBES = [[-4.5, -43.6], [4.5, -48.2], [-4.5, -52.8], [4.5, -39]]; // tubes with an Echo inside

/** GLB props: how each is sized (normalize spec) and turned to face +z. */
// 13G: generator, pipes, cable_bundle and door_security (melted / spiky Tripo meshes) are gone:
// the generator, the pipe runs and the security door are procedural (facility/kit.js).
const PROPS = {
  freq_console: { spec: { height: 1 }, yaw: 0 },
  server_rack: { spec: { height: 1 }, yaw: 0 },
  containment_tube: { spec: { height: 1 }, yaw: 0 },
  access_card: { spec: { maxDim: 1 }, yaw: 0 },
  warning_sign: { spec: { height: 1 }, yaw: Math.PI / 2 },
};
/** Free Sketchfab environment models (CC BY 4.0), loaded as they are. */
const ENV_MODELS = ['scifi_corridor', 'scifi_lab', 'scifi_lab_lod1'];

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
const _guide = new THREE.Vector3();
const _objT = new THREE.Vector3();

/**
 * Scene 2 — THE FORGOTTEN FACILITY.
 * Stairwell from the cabin hatch → corridor in red emergency light → three rooms:
 *  GENERATOR ROOM: frequency puzzle (147.3 MHz, from the forest markings) restores power: corridor
 *    lights flicker on, the lab unlocks and two Echoes start patrolling the corridor.
 *  LAB: Project Lullaby records, the Lost (hologram in a containment tube), the access card.
 *  SECURITY DOOR (card) → CONTAINMENT HALL: Echoes asleep in the tubes (Sleepers; crouch past) → ELEVATOR → the Deep.
 * Combat (encounters.js): power on → 3 crawl out of the corridor grates; taking the card → lab ambush of 3.
 * Objectives: BELOW ZERO → PROJECT LULLABY → THE LOST → HER VOICE → THE HEART.
 * Lighting: emissive strips/panels + 3 small point lights (no shadows); the flashlight does the rest.
 * Static geometry is merged per material (~10 draws); repeated GLB props are instanced.
 */
export class FacilityScene extends BaseScene {
  constructor(game) {
    super(game);
    this.spawn = { position: new THREE.Vector3(0, STAIR.top, 7), yaw: 0 };
    this.env = {
      fogColor: 0x040508, fogDensity: 0.075, moonIntensity: 0, sky: false,
      hemiIntensity: 0.8, hemiSky: 0x3c4a62, // 13C: 0.6 -> 0.8, the start read almost black on Medium hemiGround: 0x0d0a0a, exposure: 1.15,
    };
    this.surface = 'concrete';
    this.ambience = 'facility_hum';
    this.offs = [];
    this.timers = [];
    this.static = new THREE.Group();
    this.static.name = 'facility-static';
    this.root.add(this.static);
    // story state
    this.stage = 'power'; // power → lab → lost → hall → heart
    this.power = false;
    this.docs = new Set();
    this.card = false;
    this.lostSeen = false;
    this.doorOpen = false;
    this.echoes = [];
    this.echoesKilled = 0;
    this.listener = null;
    this.listenerDead = false;
    this.powerT = -1;
    this.flags = {};
    this.zones = { gen: [], lab: [], hall: [] }; // props only drawn when their room can be in view
  }

  // --- build -------------------------------------------------------------------------

  async load() {
    const l = this.game.loader;
    const names = [...Object.keys(PROPS), ...ENV_MODELS];
    const [glbs, wall, floor, rust] = await Promise.all([
      Promise.all(names.map((n) => l.tryGLB(`assets/models/${n}.glb`))).then((r) => Object.fromEntries(names.map((n, i) => [n, r[i]]))),
      l.pbrMaterial('facility_wall', { color: 0x4a4d50, roughness: 0.9 }),
      l.pbrMaterial('facility_floor', { color: 0x2a2b2c, roughness: 0.7, metalness: 0.2 }),
      l.pbrMaterial('metal_rust', { color: 0x3d4238, roughness: 0.7, metalness: 0.4 }),
      Echo.preload(l),
    ]);
    this.glbs = glbs;
    wall.userData.tileM = 2.5;
    wall.color.multiplyScalar(0.8);
    floor.userData.tileM = 1.6;
    rust.userData.tileM = 1.2;
    const ceil = wall.clone();
    ceil.color.multiplyScalar(0.55);
    ceil.userData.tileM = 3;
    this.mats = {
      wall, floor, rust, ceil,
      dark: new THREE.MeshStandardMaterial({ color: 0x1a1c1f, roughness: 0.55, metalness: 0.7 }),
      red: new THREE.MeshStandardMaterial({ color: 0x120202, emissive: 0xff2a1a, emissiveIntensity: 1.6 }),
      panel: new THREE.MeshStandardMaterial({ color: 0x15171a, emissive: 0xdde8ff, emissiveIntensity: 0 }),
      cyan: new THREE.MeshStandardMaterial({ color: 0x02080a, emissive: 0x3fd0ff, emissiveIntensity: 0.9 }),
      water: new THREE.MeshStandardMaterial({ color: 0x050608, roughness: 0.04, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -2 }),
      paper: new THREE.MeshStandardMaterial({ map: paperTexture(), roughness: 0.95, color: 0x9a968c, side: THREE.DoubleSide }),
      cable: new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.6 }),
      glass: new THREE.MeshStandardMaterial({ color: 0x9fc8e0, roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide }),
      hazard: hazardMaterial(),
      // cold practical light (ceiling fixtures): dim battery glow before the power, full after
      strip: new THREE.MeshStandardMaterial({ color: 0x0c0e10, emissive: 0xcfe2ff, emissiveIntensity: 0.6 }),
      housing: new THREE.MeshStandardMaterial({ color: 0x202326, roughness: 0.5, metalness: 0.8 }),
    };
    // painted machinery (generator) and the security door steel: the rust PBR set, repainted
    const paint = rust.clone();
    paint.color.setHex(0x7d8a80);
    paint.userData.tileM = 1.2;
    // door steel: clean grey paint, the rust set only lends its normal map (wear, dents)
    const steelOf = (hex, rough) => {
      const m = new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: 0.45, normalMap: rust.normalMap, aoMap: rust.aoMap, roughnessMap: rust.roughnessMap });
      if (m.normalMap) m.normalScale.set(1, 1);
      m.userData.tileM = 1.0;
      return m;
    };
    const steel = steelOf(0x363c42, 1);
    const frame = steelOf(0x24282c, 1);
    Object.assign(this.mats, { paint, steel, frame });

    this.#shell();
    this.#stairwell();
    this.#corridor();
    this.#grates();
    this.#generatorRoom();
    this.#lab();
    this.#securityDoor();
    this.#hall();
    this.#elevator();
    this.#dressing();
    this.#lights();
    this.#instances('warning_sign', this.signList, { collide: false });
    mergeStatic(this.static);
  }

  /** Box into the merged static group (mesh + collider). */
  #b(size, pos, mat, opts = {}) {
    return this.box(size, pos, mat, { cast: false, parent: this.static, ...opts });
  }

  /** Floors, ceilings and walls of every area. The corridor envelope is a concrete box the tubes sit in. */
  #shell() {
    const { wall, floor, ceil } = this.mats;
    const b = (s, p, m = wall, o) => this.#b(s, p, m, o);
    const W = NW + T;
    const len = STAIR.zBottom - CORRIDOR_END;
    const mid = (STAIR.zBottom + CORRIDOR_END) / 2;
    // floors (the lab GLB brings its own floor: collider only)
    b([2 * CW + 2 * T, 0.2, STAIR.zBack - STAIR.zBottom], [0, -0.1, (STAIR.zBack + STAIR.zBottom) / 2], floor);
    b([2 * W, 0.2, len], [0, -0.1, mid], floor);
    b([GEN.x1 - GEN.x0, 0.2, GEN.z0 - GEN.z1], [(GEN.x0 + GEN.x1) / 2, -0.1, (GEN.z0 + GEN.z1) / 2], floor);
    this.wall([LAB.x1 - LAB.x0, 0.2, LAB.z0 - LAB.z1], [(LAB.x0 + LAB.x1) / 2, -0.1, (LAB.z0 + LAB.z1) / 2]);
    b([2 * HALL.x, 0.2, HALL.z0 - LIFT.z1], [0, -0.1, (HALL.z0 + LIFT.z1) / 2], floor);
    // ceilings
    b([2 * W, 0.2, len], [0, H + 0.1, mid], ceil);
    b([2 * CW, 0.2, STAIR.zBack - STAIR.zBottom], [0, STAIR.ceil + 0.1, (STAIR.zBack + STAIR.zBottom) / 2], ceil);
    b([2 * CW, STAIR.ceil - H, BULK], [0, (H + STAIR.ceil) / 2, Z0 + BULK / 2], wall); // bulkhead over the stairs
    b([GEN.x1 - GEN.x0, 0.2, GEN.z0 - GEN.z1], [(GEN.x0 + GEN.x1) / 2, H + 0.1, (GEN.z0 + GEN.z1) / 2], ceil);
    b([2 * HALL.x, 0.2, HALL.z0 - HALL.z1], [0, HALL.h + 0.1, (HALL.z0 + HALL.z1) / 2], ceil);
    b([2 * LIFT.w, 0.2, HALL.z1 - LIFT.z1], [0, H + 0.1, (HALL.z1 + LIFT.z1) / 2], ceil);

    // stairwell walls
    for (const s of [-1, 1]) b([T, STAIR.ceil, STAIR.zBack - STAIR.zBottom], [s * (CW + T / 2), STAIR.ceil / 2, (STAIR.zBack + STAIR.zBottom) / 2]);
    b([2 * CW + 2 * T, STAIR.ceil, T], [0, STAIR.ceil / 2, STAIR.zBack + T / 2]); // stairwell back wall
    // corridor envelope side walls with the generator and lab doorways
    const sideWall = (side, doorZ) => {
      const x = side * (NW + T / 2);
      const a = STAIR.zBottom;
      b([T, H, a - (doorZ + DOOR_W / 2)], [x, H / 2, (a + doorZ + DOOR_W / 2) / 2]);
      b([T, H, doorZ - DOOR_W / 2 - CORRIDOR_END], [x, H / 2, (doorZ - DOOR_W / 2 + CORRIDOR_END) / 2]);
      b([T, H - 2.3, DOOR_W], [x, 2.3 + (H - 2.3) / 2, doorZ]); // lintel
    };
    sideWall(-1, GEN.door);
    sideWall(1, LAB.door);
    // the lab is 4 m tall: its wall goes on above the corridor ceiling
    b([T, LAB.h - H, LAB.z0 - LAB.z1 + T], [NW + T / 2, (H + LAB.h) / 2, (LAB.z0 + LAB.z1) / 2], wall, { collider: false });
    // bulkheads with the tube portals (the side away from the tube faces the junction)
    for (const [z, dir] of [[Z0, 1], [J1, -1], [J1 - JN, 1], [J2, -1]]) this.#bulkhead(z + (dir * BULK) / 2);

    // generator room
    b([GEN.x1 - GEN.x0 + T, H, T], [(GEN.x0 + GEN.x1) / 2, H / 2, GEN.z0 + T / 2]);
    b([GEN.x1 - GEN.x0 + T, H, T], [(GEN.x0 + GEN.x1) / 2, H / 2, GEN.z1 - T / 2]);
    b([T, H, GEN.z0 - GEN.z1], [GEN.x0 - T / 2, H / 2, (GEN.z0 + GEN.z1) / 2]);
    // lab: the model has its back and north walls; colliders for those, a real wall on the open south side
    this.wall([LAB.x1 - LAB.x0 + T, LAB.h, T], [(LAB.x0 + LAB.x1) / 2, LAB.h / 2, LAB.z0 + T / 2]);
    this.wall([T, LAB.h, LAB.z0 - LAB.z1], [LAB.x1 + T / 2, LAB.h / 2, (LAB.z0 + LAB.z1) / 2]);
    b([LAB.x1 - LAB.x0 + T, LAB.h, T], [(LAB.x0 + LAB.x1) / 2, LAB.h / 2, LAB.z1 - T / 2]);

    // corridor end wall = hall north wall, with the security door opening
    const zN = CORRIDOR_END - T / 2;
    const side = (HALL.x - SEC_W / 2);
    b([side, HALL.h, T], [-(SEC_W / 2 + side / 2), HALL.h / 2, zN]);
    b([side, HALL.h, T], [SEC_W / 2 + side / 2, HALL.h / 2, zN]);
    b([SEC_W, HALL.h - 2.6, T], [0, 2.6 + (HALL.h - 2.6) / 2, zN]);
    // hall side walls
    for (const s of [-1, 1]) b([T, HALL.h, HALL.z0 - HALL.z1], [s * (HALL.x + T / 2), HALL.h / 2, (HALL.z0 + HALL.z1) / 2]);
    // hall south wall with the lift opening
    const zS = HALL.z1 - T / 2;
    const sw = HALL.x - LIFT.w;
    b([sw, HALL.h, T], [-(LIFT.w + sw / 2), HALL.h / 2, zS]);
    b([sw, HALL.h, T], [LIFT.w + sw / 2, HALL.h / 2, zS]);
    b([2 * LIFT.w, HALL.h - H, T], [0, H + (HALL.h - H) / 2, zS]);
    // lift car
    for (const s of [-1, 1]) b([T, H, HALL.z1 - LIFT.z1], [s * (LIFT.w + T / 2), H / 2, (HALL.z1 + LIFT.z1) / 2], this.mats.rust);
    b([2 * LIFT.w + 2 * T, H, T], [0, H / 2, LIFT.z1 - T / 2], this.mats.rust);
  }

  /** Metal bulkhead across the corridor envelope at z with the tube's portal cut out. */
  #bulkhead(z) {
    const { rust } = this.mats;
    const W = NW + T;
    const pw = PORTAL.w / 2;
    for (const s of [-1, 1]) this.#b([W - pw, H, BULK], [s * (pw + (W - pw) / 2), H / 2, z], rust);
    this.#b([2 * pw, H - PORTAL.h, BULK], [0, PORTAL.h + (H - PORTAL.h) / 2, z], rust, { collider: false });
    this.wall([2 * pw, H - 2.2, BULK], [0, 2.2 + (H - 2.2) / 2, z]); // lintel collider high enough for an Echo
  }

  /** Steps down from the hatch: visual treads on a smooth ramp collider, ladder up to the hatch. */
  #stairwell() {
    const { rust, dark, floor } = this.mats;
    const steps = 16;
    const run = (STAIR.zTop - STAIR.zBottom) / steps;
    const rise = STAIR.top / steps;
    for (let i = 0; i < steps; i++) {
      const top = (i + 1) * rise;
      this.#b([2 * CW, top, run], [0, top / 2, STAIR.zBottom + (i + 0.5) * run], floor, { collider: false });
      this.#b([2 * CW, 0.03, 0.05], [0, top + 0.012, STAIR.zBottom + (i + 1) * run - 0.03], this.mats.red, { collider: false }); // glow nosing
    }
    // landing
    this.#b([2 * CW, 0.2, STAIR.zBack - STAIR.zTop], [0, STAIR.top - 0.1, (STAIR.zBack + STAIR.zTop) / 2], floor);
    // ramp collider (35°) under the treads
    const dz = STAIR.zTop - STAIR.zBottom;
    const angle = Math.atan2(STAIR.top, dz);
    const len = Math.hypot(dz, STAIR.top);
    _q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -angle);
    const n = new THREE.Vector3(0, Math.cos(angle), -Math.sin(angle));
    const c = new THREE.Vector3(0, STAIR.top / 2, (STAIR.zTop + STAIR.zBottom) / 2).addScaledVector(n, -0.12 + rise / 2);
    this.physics.addBox(c, new THREE.Vector3(2 * CW, 0.2, len), _q);
    // handrails
    for (const s of [-1, 1]) {
      const rail = this.#b([0.05, 0.05, len], [s * (CW - 0.08), STAIR.top / 2 + 0.95, (STAIR.zTop + STAIR.zBottom) / 2], dark, { collider: false });
      rail.rotation.x = angle;
      for (let k = 0; k < 4; k++) {
        const z = STAIR.zBottom + 0.4 + k * (dz - 0.6) / 3;
        const y = ((z - STAIR.zBottom) / dz) * STAIR.top;
        this.#b([0.04, 0.95, 0.04], [s * (CW - 0.08), y + 0.475, z], dark, { collider: false });
      }
    }
    // ladder up to the cellar hatch + the hatch, with cold moonlight leaking around it
    const zl = STAIR.zBack - 0.12;
    for (const x of [-0.25, 0.25]) this.#b([0.05, STAIR.ceil - STAIR.top, 0.05], [x, (STAIR.top + STAIR.ceil) / 2, zl], rust, { collider: false });
    for (let y = STAIR.top + 0.3; y < STAIR.ceil; y += 0.32) this.#b([0.5, 0.035, 0.035], [0, y, zl], rust, { collider: false });
    this.#b([0.9, 0.06, 0.9], [0, STAIR.ceil - 0.03, zl - 0.45], rust, { collider: false });
    const leak = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 0.5, 0.9), fog: false });
    this.leakMat = leak;
    for (const [sx, sz, px, pz] of [[0.92, 0.02, 0, -0.45 + 0.46], [0.92, 0.02, 0, -0.45 - 0.46], [0.02, 0.92, 0.46, -0.45], [0.02, 0.92, -0.46, -0.45]]) {
      this.#b([sx, 0.01, sz], [px, STAIR.ceil - 0.065, zl + pz], leak, { collider: false });
    }
    this.#sign(-CW + 0.03, 2.6 + STAIR.top - 1.2, 3.4, Math.PI / 2, 0.55);
  }

  /** The tube segments (scifi_corridor.glb, instanced) + junction dressing + the lab door. */
  #corridor() {
    const { red, panel, rust, dark } = this.mats;
    const gltf = this.glbs.scifi_corridor;
    if (gltf) {
      const segs = TUBES.map((z) => new THREE.Matrix4().compose(new THREE.Vector3(0, TUBE_Y, z), new THREE.Quaternion(), new THREE.Vector3(TUBE_K, TUBE_K, TUBE_K)));
      const { group, materials } = buildTubeCorridor(gltf, segs);
      this.root.add(group);
      this.tube = group;
      this.tubeMats = materials;
      for (const m of Object.values(materials)) {
        m.color.multiplyScalar(0.75); // a little grime
        m.roughness = Math.min(1, m.roughness * 1.15);
        m.userData.emissive = m.emissive.clone();
      }
    } else {
      // fallback: plain walls along the walkway
      for (const zc of TUBES) for (const s of [-1, 1]) this.#b([0.1, TUBE_CEIL, TUBE_LEN], [s * (WALK + 0.05), TUBE_CEIL / 2, zc], this.mats.wall, { collider: false });
    }
    // tube colliders: walkway sides + ceiling (the model itself is visual only)
    for (const zc of TUBES) {
      for (const s of [-1, 1]) this.wall([0.2, H, TUBE_LEN], [s * (WALK + 0.1), H / 2, zc]);
      this.wall([2 * WALK, 0.2, TUBE_LEN], [0, TUBE_CEIL + 0.1, zc]);
    }
    // junctions + antechamber: red emergency strips, ceiling panels, pipes
    const spans = [[J1 - BULK, J1 - JN + BULK], [J2 - BULK, CORRIDOR_END]];
    for (const [za, zb] of spans) {
      const len = za - zb;
      const mid = (za + zb) / 2;
      for (const s of [-1, 1]) {
        // low red emergency strip recessed in a dark channel; the ceiling one in a housing
        recessedStrip(this.static, { channel: dark, light: red }, len - 0.2, [s * NW, 0.28, mid], (-s * Math.PI) / 2, { h: 0.07, depth: 0.05, core: 0.014 });
        this.#b([0.09, 0.05, len - 0.2], [s * (NW - 0.05), H - 0.04, mid], dark, { collider: false });
        this.#b([0.03, 0.015, len - 0.3], [s * (NW - 0.05), H - 0.07, mid], red, { collider: false });
      }
      for (const [x, y, r] of [[-1.7, 2.72, 0.07], [-1.45, 2.78, 0.045], [1.65, 2.7, 0.09]]) {
        const pipe = this.#b([r * 2, r * 2, len], [x, y, mid], rust, { collider: false });
        pipe.geometry.dispose();
        pipe.geometry = new THREE.CylinderGeometry(r, r, len, 10).rotateX(Math.PI / 2);
      }
    }
    for (const z of [J1 - JN / 2, J2 - JN / 2, (ANTE + CORRIDOR_END) / 2]) lightFixture(this.static, { housing: this.mats.housing, diffuser: panel }, 1.1, [0, H - 0.04, z], Math.PI / 2);
    // door frames
    for (const [x, z] of [[-NW, GEN.door], [NW, LAB.door]]) {
      for (const dz of [-1, 1]) this.#b([T + 0.1, 2.3, 0.1], [x, 1.15, z + dz * (DOOR_W / 2 + 0.05)], rust, { collider: false });
      this.#b([T + 0.1, 0.1, DOOR_W + 0.2], [x, 2.35, z], rust, { collider: false });
    }
    // lab door: sliding panel, locked until the power returns (red/green lamp above)
    this.labDoor = this.box([0.08, 2.3, DOOR_W], [NW + T / 2, 1.15, LAB.door], rust, { cast: false, collider: false });
    this.labDoorCollider = this.physics.addBox(new THREE.Vector3(NW + T / 2, 1.15, LAB.door), new THREE.Vector3(T, 2.3, DOOR_W));
    this.labLampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.2, 0.15) });
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.2), this.labLampMat);
    lamp.position.set(NW - 0.03, 2.55, LAB.door);
    this.root.add(lamp);
    this.labDoorEntry = this.interactable(this.labDoor, {
      prompt: 'Lab door',
      onInteract: () => !this.power && this.#denied('NO POWER — DOOR LOCKED'),
    });
  }

  /** Floor grates in the corridor: where the Echoes crawl up once the power wakes them. */
  #grates() {
    const { dark } = this.mats;
    this.grates = [TUBES[0] - 2.2, TUBES[0] + 2.4, J1 - JN / 2 + 0.6, TUBES[1] - 2.2, TUBES[1] + 2.4, (ANTE + CORRIDOR_END) / 2]
      .map((z) => new THREE.Vector3(0, 0, z));
    for (const p of this.grates) {
      this.#b([1.0, 0.025, 0.8], [p.x, 0.028, p.z], dark, { collider: false, receive: true });
      for (let i = -3; i <= 3; i++) this.#b([0.92, 0.03, 0.03], [p.x, 0.045, p.z + i * 0.1], this.mats.rust, { collider: false });
    }
  }

  #generatorRoom() {
    const cx = (GEN.x0 + GEN.x1) / 2;
    const cz = (GEN.z0 + GEN.z1) / 2;
    const { paint, dark, rust, hazard, housing, strip, red } = this.mats;
    // the generator: procedural machine (facility/kit.js), merged, control side facing the door
    this.genLampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 0.15, 0.1) });
    this.genScreenMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 0.7, 1.1) });
    const gen = buildGenerator({ paint, dark, pipe: rust, hazard, screen: this.genScreenMat, led: this.genLampMat });
    const gp = new THREE.Vector3(cx - 1.2, 0, cz + 0.2);
    gen.group.position.copy(gp);
    gen.group.rotation.y = Math.PI / 2; // front (local +z) faces +x, the door
    this.root.add(gen.group);
    mergeStatic(gen.group);
    this.zones.gen.push(gen.group);
    this.physics.addBox(new THREE.Vector3(gp.x, 0.75, gp.z), new THREE.Vector3(1.5, 1.5, 3.3));
    // pipe runs on the west and north walls (replaces the Tripo pipes): flanged, bracketed
    const pipes = new THREE.Group();
    const wx = GEN.x0 + 0.22;
    for (const [y, r] of [[2.3, 0.08], [2.55, 0.055]]) {
      part(pipes, cyl(r, GEN.z0 - GEN.z1, 'z', 12), rust, [wx + (r > 0.06 ? 0 : 0.12), y, cz]);
      for (let z = GEN.z1 + 0.8; z < GEN.z0; z += 1.6) part(pipes, cyl(r + 0.025, 0.06, 'z', 12), dark, [wx + (r > 0.06 ? 0 : 0.12), y, z]);
    }
    for (let z = GEN.z1 + 0.8; z < GEN.z0; z += 1.6) part(pipes, boxGeo([0.3, 0.05, 0.06], 0.5), dark, [GEN.x0 + 0.15, 2.2, z]);
    // a drop into a valve box
    part(pipes, cyl(0.06, 1.85, 'y', 12), rust, [wx, 1.37, cz - 2.2]);
    part(pipes, boxGeo([0.3, 0.4, 0.3], 0.5), paint, [wx + 0.02, 0.2 + 0.2, cz - 2.2]);
    part(pipes, new THREE.TorusGeometry(0.1, 0.018, 6, 14), dark, [wx + 0.19, 0.48, cz - 2.2], [0, Math.PI / 2, 0]);
    part(pipes, cyl(0.05, GEN.x1 - GEN.x0 - 0.6, 'x', 10), rust, [cx, 2.62, GEN.z0 - 0.2]);
    this.root.add(pipes);
    mergeStatic(pipes);
    this.zones.gen.push(pipes);
    // practical light: a ceiling fixture over the floor between the machine and the console,
    // a red emergency beacon over the console (lights[2]), status LEDs on the machine
    lightFixture(this.static, { housing, diffuser: strip }, 2.2, [cx + 0.6, H - 0.04, cz], Math.PI / 2);
    this.#b([0.26, 0.12, 0.16], [cx + 1, H - 0.06, GEN.z1 + 2], dark, { collider: false });
    this.#b([0.18, 0.05, 0.1], [cx + 1, H - 0.14, GEN.z1 + 2], red, { collider: false });
    // frequency console against the south wall, facing into the room
    const con = this.#single('freq_console', { x: cx + 1.2, z: GEN.z1 + 0.55, rotY: 0, size: 1.25 });
    this.zones.gen.push(con);
    this.consolePos = new THREE.Vector3(cx + 1.2, 1.2, GEN.z1 + 0.6);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.32), this.screenMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 0.9, 1.6) }));
    screen.position.set(cx + 1.2, 1.38, GEN.z1 + 0.95);
    screen.visible = false; // only a glow helper if the GLB is missing
    this.root.add(screen);
    this.consoleEntry = this.interactable(con ?? screen, {
      prompt: 'Use the frequency console',
      ignore: con?.userData.collider,
      distance: 2.8,
      onInteract: () => this.#openPuzzle(),
    });
    // desk by the door with the security memo
    this.#b([1.2, 0.05, 0.6], [GEN.x1 - 1.1, 0.76, GEN.z0 - 0.6], this.mats.rust);
    for (const [dx, dz] of [[-0.55, -0.25], [0.55, -0.25], [-0.55, 0.25], [0.55, 0.25]]) this.#b([0.04, 0.74, 0.04], [GEN.x1 - 1.1 + dx, 0.37, GEN.z0 - 0.6 + dz], this.mats.dark, { collider: false });
    this.#document('doc_03', GEN.x1 - 1.0, 0.79, GEN.z0 - 0.6, 0.4);
    this.#sign(GEN.x0 + 0.03, 1.9, cz, Math.PI / 2, 0.6);
  }

  /** The lab: scifi_lab.glb (darkened, LOD, only drawn near/in the lab) + racks, records, card, the Lost. */
  #lab() {
    const r = rng(11);
    const hiG = this.glbs.scifi_lab;
    const place = (o) => {
      o.rotation.y = -Math.PI / 2;
      o.position.set(LAB_T.x, 0, LAB_T.z);
      o.updateMatrixWorld(true);
    };
    const cx = (LAB.x0 + LAB.x1) / 2;
    let model = null;
    if (hiG) {
      model = hiG.scene.clone(true);
      model.name = 'lab-hi';
      this.labScreens = prepareLab(model, r);
      place(model);
      this.root.add(model);
      const loG = this.glbs.scifi_lab_lod1;
      if (loG) {
        const lod = loG.scene.clone(true);
        lod.name = 'lab-lod1';
        shareMaterials(model, lod);
        place(lod);
        lod.visible = false;
        this.root.add(lod);
        this.labLod = lod;
      }
      this.labModel = model;
      // colliders for the big furniture (world AABBs, shrunk a little)
      const parts = {};
      model.traverse((o) => o.isMesh && (parts[o.material.name] ??= o));
      this.labParts = parts;
      const solid = { Panel_sterowania: 0.9, szafka_body: 0.95, rura_gwna_baza: 0.8, rura_przod: 0.9, rura_tylna: 0.9, szafka: 0.9, tablica: 0.8, SCIANA_PODLOGA: 1, stolik: 0.95 };
      for (const [name, k] of Object.entries(solid)) {
        if (!parts[name]) continue;
        const bb = meshBox(parts[name]);
        if (name === 'stolik') bb.max.y = 0.7; // below the work surface, so papers on it can be picked
        const size = bb.getSize(new THREE.Vector3());
        size.x *= k;
        size.z *= k;
        const c = this.physics.addBox(bb.getCenter(new THREE.Vector3()), size);
        if (name === 'tablica') this.termCollider = c;
      }
    } else {
      this.#b([LAB.x1 - LAB.x0, 0.2, LAB.z0 - LAB.z1], [cx, -0.1, (LAB.z0 + LAB.z1) / 2], this.mats.floor, { collider: false });
    }
    const surf = (x, z) => (model ? surfaceY(model, x, z, 0.76, 2) : 0.76);

    // server racks (Tripo) against the south wall
    this.zones.lab.push(this.#instances('server_rack', [
      { x: LAB.x0 + 0.85, z: LAB.z1 + 0.45, rotY: 0, size: 2.1 },
      { x: LAB.x0 + 1.85, z: LAB.z1 + 0.45, rotY: 0, size: 2.1 },
      { x: LAB.x0 + 2.85, z: LAB.z1 + 0.45, rotY: 0, size: 2.1 },
    ]));
    // terminal with Kessler's day-40 log: the lab's own display stand
    const stand = this.labParts?.tablica;
    let termObj = stand;
    if (!stand) {
      termObj = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.24), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 1.1, 0.7) }));
      termObj.position.set(cx, 1.25, LAB.z0 + 3);
      this.root.add(termObj);
    }
    // aim point: the stand's screen at the top (the pole below is thin)
    const sb = stand && meshBox(stand);
    this.termPos = sb ? sb.getCenter(new THREE.Vector3()).setY(sb.max.y - 0.15) : termObj.position.clone();
    this.interactable(termObj, { prompt: 'Read terminal log', ignore: this.termCollider, distance: 2.6, onInteract: () => this.#read('doc_02') });

    // the Lost: in the main containment tube's glass chamber
    const glass = this.labParts?.rura_glowna_szybka;
    if (glass) {
      const bb = meshBox(glass);
      const c = bb.getCenter(new THREE.Vector3());
      this.lostPos = new THREE.Vector3(c.x, bb.min.y + 0.03, c.z);
      this.holoScale = Math.min(1, (bb.max.y - bb.min.y - 0.08) / 1.72);
    } else {
      this.lostPos = new THREE.Vector3(cx + 2, 0, (LAB.z0 + LAB.z1) / 2);
      this.holoScale = 1;
    }
    this.holo = buildHologram();
    this.holo.mesh.position.copy(this.lostPos);
    this.holo.mesh.rotation.y = -Math.PI / 2 - 0.3; // faces the door
    this.holo.mesh.scale.setScalar(this.holoScale);
    this.root.add(this.holo.mesh);
    swapLostFigure(this.game, this.holo); // C1: the Lost is a person, not the capsule placeholder
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.02, 6, 28).rotateX(Math.PI / 2), this.mats.cyan);
    ring.position.copy(this.lostPos).setY(this.lostPos.y + 0.01);
    this.root.add(ring);

    // card + day-1 log at the south end of the table, by the door
    const tb = this.labParts?.stolik ? meshBox(this.labParts.stolik) : new THREE.Box3(new THREE.Vector3(3.3, 0, LAB.door + 0.9), new THREE.Vector3(4.8, 0.74, LAB.door + 3.5));
    const tz = tb.min.z + 0.32;
    const tx = (tb.min.x + tb.max.x) / 2;
    this.#document('doc_01', tx - 0.35, surf(tx - 0.35, tz + 0.05) + 0.012, tz + 0.05, -0.3);
    this.cardObj = this.#single('access_card', { x: tx + 0.3, y: surf(tx + 0.3, tz) + 0.004, z: tz, size: 0.11, lay: true, collide: false });
    if (this.cardObj) {
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.12), new THREE.MeshBasicMaterial({ color: 0x4fb4ff, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending }));
      glow.rotation.x = -Math.PI / 2;
      glow.position.y = 0.004;
      this.cardObj.add(glow);
      this.cardEntry = this.interactable(this.cardObj, { prompt: 'Take the access card', distance: 2.4, once: true, onInteract: () => this.#takeCard() });
    }
    this.#sign(LAB.x0 + 0.03, 1.9, LAB.door - 1.6, Math.PI / 2, 0.5);
    // dust in the stale air
    this.labDust = buildDust([LAB.x0 + 0.1, LAB.x1 - 0.1, 0.2, 3.6, LAB.z1 + 0.1, LAB.z0 - 0.1], 110, r, [], 3.5);
    this.root.add(this.labDust);
  }

  #securityDoor() {
    const z = CORRIDOR_END;
    // procedural heavy door: steel frame that fits the opening exactly (SEC_W x 2.6), two panels
    // sliding apart into the wall, hazard bands, status lamp (red → green with the card)
    const { steel, frame, dark, hazard } = this.mats;
    this.readerMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 0.06, 0.03) });
    const door = buildSecurityDoor({ steel, frameMat: frame, dark, hazard, lamp: this.readerMat }, SEC_W, 2.6);
    const at = (o) => {
      o.position.set(0, 0, z);
      this.root.add(o);
      mergeStatic(o);
      return o;
    };
    at(door.frame);
    this.secPanels = [at(door.left), at(door.right)];
    this.secDoor = door.left; // interaction target (either panel opens it)
    this.secDoorCollider = this.physics.addBox(new THREE.Vector3(0, 1.3, z - 0.1), new THREE.Vector3(SEC_W, 2.6, 0.3));
    // card reader on the corridor wall beside the door
    const reader = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.26, 0.16), this.mats.dark);
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.04, 0.1), this.readerMat);
    led.position.set(-0.03, 0.08, 0);
    reader.add(body, led);
    reader.position.set(NW - 0.03, 1.3, z + 0.6);
    this.root.add(reader);
    const open = { prompt: 'Use the access card', onInteract: () => this.#useDoor() };
    this.readerEntry = this.interactable(reader, open);
    this.doorEntry = this.interactable(this.secDoor, { ...open, distance: 2.4 });
    this.doorEntry2 = this.interactable(door.right, { ...open, distance: 2.4 });
    // Mara's note taped to the wall on the other side
    this.#document('doc_04', -NW + 0.02, 1.45, z + 0.7, 0, true);
    this.#sign(0, 2.95, z + 0.02, 0, 0.5, true);
  }

  #hall() {
    const { red, cyan, dark } = this.mats;
    const tubes = [];
    for (const x of [-4.5, 4.5]) for (let z = -39; z >= -57.5; z -= 4.6) tubes.push({ x, z, rotY: x < 0 ? Math.PI / 2 : -Math.PI / 2, size: 2.6 });
    this.zones.hall.push(this.#instances('containment_tube', tubes));
    // cold glow rings at each tube base + floor strips
    for (const t of tubes) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.02, 5, 24).rotateX(Math.PI / 2), cyan);
      ring.position.set(t.x, 0.03, t.z);
      this.static.add(ring);
    }
    for (const s of [-1, 1]) {
      recessedStrip(this.static, { channel: dark, light: red }, HALL.z0 - HALL.z1 - 1, [s * HALL.x, 0.25, (HALL.z0 + HALL.z1) / 2], (-s * Math.PI) / 2, { h: 0.07, depth: 0.05, core: 0.014 });
    }
    // gantry beams across the ceiling
    for (let z = -37; z > HALL.z1; z -= 6) this.#b([2 * HALL.x, 0.35, 0.3], [0, HALL.h - 0.35, z], dark, { collider: false });
    // a few surviving ceiling lights, very dim
    for (const z of [-44, -58]) lightFixture(this.static, { housing: this.mats.housing, diffuser: this.mats.panel }, 1.4, [0, HALL.h - 0.55, z], Math.PI / 2);
    this.#sign(-HALL.x + 0.03, 2.2, -45, Math.PI / 2, 0.7);
    this.#sign(HALL.x - 0.03, 2.2, -52, -Math.PI / 2, 0.7);
  }

  #elevator() {
    const z = HALL.z1;
    const { rust, cyan } = this.mats;
    // open doors slid into the frame + call panel at the back
    for (const s of [-1, 1]) this.#b([0.7, H - 0.1, 0.08], [s * (LIFT.w - 0.3), (H - 0.1) / 2, z - 0.1], rust, { collider: false });
    this.#b([2 * LIFT.w, 0.08, 0.3], [0, H - 0.04, z - 0.1], cyan, { collider: false });
    const panel = new THREE.Group();
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.45, 0.05), this.mats.dark);
    this.liftLampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 1.6, 2.2) });
    const btn = new THREE.Mesh(new THREE.CircleGeometry(0.045, 14), this.liftLampMat);
    btn.position.set(0, -0.05, 0.03);
    const arrow = new THREE.Mesh(new THREE.CircleGeometry(0.03, 3), this.liftLampMat);
    arrow.rotation.z = -Math.PI / 2;
    arrow.position.set(0, 0.1, 0.03);
    panel.add(plate, btn, arrow);
    panel.position.set(LIFT.w - 0.35, 1.25, LIFT.z1 + 0.06);
    this.root.add(panel);
    this.liftPanel = panel;
    this.liftPos = new THREE.Vector3(0, 1.2, (z + LIFT.z1) / 2);
    this.interactable(panel, { prompt: 'Take the elevator down', distance: 2.8, once: true, onInteract: () => this.#takeLift() });
  }

  /** Puddles, rubble, papers, cables, dust. */
  #dressing() {
    const r = rng(7);
    const { water, wall, paper, cable } = this.mats;
    const add = (geo, mat) => {
      const m = new THREE.Mesh(geo, mat);
      this.root.add(m);
      return m;
    };
    const ante = (ANTE + CORRIDOR_END) / 2;
    add(puddleGeometry([
      { x: 0.2, z: TUBES[0] + 2, r: 0.4 }, { x: -0.25, z: TUBES[1] - 3, r: 0.5 }, { x: 0.5, z: LAB.door, r: 0.6 }, { x: -0.8, z: ante, r: 0.7 },
      { x: -6.5, z: GEN.z0 - 2.5, r: 0.8 }, { x: LAB.x0 + 3, z: LAB.z1 + 2.2, r: 0.6 }, { x: LAB.x1 - 2.5, z: LAB.z0 - 2, r: 0.5 },
      { x: -2.2, z: -40, r: 1.1 }, { x: 2.5, z: -50, r: 0.9 }, { x: -1.4, z: -60, r: 1.2 }, { x: 0.8, z: -63.5, r: 0.6 },
    ], r), water);
    add(debrisGeometry([
      { x: 0.35, z: TUBES[0] - 3, n: 5, spread: 0.25 }, { x: -1.5, z: ante + 0.6, n: 12, spread: 0.45, slab: true }, { x: GEN.x0 + 1.2, z: GEN.z1 + 1.2, n: 8 },
      { x: LAB.x1 - 0.6, z: LAB.z0 - 4.2, n: 9, spread: 0.5, slab: true }, { x: LAB.x0 + 3.9, z: LAB.z1 + 0.9, n: 7, spread: 0.4 },
      { x: LAB.x0 + 5.2, z: LAB.door + 4.5, n: 6, spread: 0.6 },
      { x: -7.2, z: -36, n: 14, spread: 0.6, slab: true }, { x: -7.3, z: -62, n: 10, spread: 0.5 }, { x: 1.6, z: J2 - JN / 2 + 0.6, n: 6, spread: 0.3 },
    ], r), wall);
    add(paperGeometry([
      { x: LAB.x0 + 2.6, z: LAB.door - 0.6, n: 6, spread: 1.0 }, { x: LAB.x0 + 4.8, z: LAB.z0 - 3, n: 5, spread: 1.1 }, { x: -3.5, z: GEN.z0 - 1.7, n: 3 },
      { x: 0.4, z: ante - 0.5, n: 4 }, { x: -0.1, z: TUBES[1] + 4, n: 3, spread: 0.3 }, { x: -2.5, z: -46, n: 4, spread: 1.2 },
    ], r), paper);
    // cables: sagging in the junctions, torn loose in the lab, across the hall
    const y = H - 0.05;
    const ly = LAB.h - 0.15;
    add(cableGeometry([
      [-1.6, y, J1 - 0.6, 1.4, y, J1 - JN + 0.6, 0.9], [1.2, y, J2 - 0.6, -1.5, y, ANTE - 1.5, 1.3],
      [LAB.x0 + 0.6, ly, LAB.z0 - 2, LAB.x0 + 4.5, ly, LAB.z0 - 5, 1.6], [LAB.x0 + 3, ly, LAB.door - 1, LAB.x1 - 1, ly, LAB.door - 3.5, 2.1],
      [LAB.x0 + 1.5, ly, LAB.z1 + 1.5, LAB.x0 + 2.5, ly, LAB.door + 2, 2.4], [LAB.x1 - 2, ly, LAB.z0 - 1, LAB.x1 - 1.2, ly, LAB.z1 + 4, 1.2],
      [-3, 5.6, -41, 2.6, 5.6, -47, 2.2], [3.5, 5.6, -50, -2.0, 5.6, -55, 2.8], [GEN.x1 - 3, y, GEN.z0 - 1, GEN.x1 - 0.6, y, GEN.z0 - 4, 0.8],
    ]), cable);
    this.#sign(-NW + 0.03, 1.7, ante, Math.PI / 2, 0.5);
    this.corridorDust = buildDust([-1.6, 1.6, 0.15, 2.8, CORRIDOR_END + 0.2, STAIR.zBottom], 160, r);
    this.root.add(this.corridorDust);
  }

  /** Four small point lights (no shadows): one per tube, the generator room, the lab. */
  #lights() {
    const mk = (x, y, z, color, intensity, dist) => {
      const l = new THREE.PointLight(color, intensity, dist, 1.8);
      l.position.set(x, y, z);
      l.castShadow = false;
      l.userData.base = intensity;
      this.root.add(l);
      return l;
    };
    this.lights = [
      mk(0, TUBE_CEIL - 0.35, TUBES[0], 0xff2a18, 2.6, 10),
      mk(0, TUBE_CEIL - 0.35, TUBES[1], 0xff2a18, 2.6, 10),
      mk((GEN.x0 + GEN.x1) / 2 + 1, 2.5, GEN.z1 + 2, 0xff3a1e, 3, 8),
    ];
    // the room light lives in the generator room, or in the lab while the player is near it
    this.roomLight = { gen: this.lights[2].position.clone(), lab: new THREE.Vector3((LAB.x0 + LAB.x1) / 2 - 0.5, LAB.h - 0.9, (LAB.z0 + LAB.z1) / 2) };
    // 13G practicals: the generator room's ceiling fixture (cold fill, dim on battery before the
    // power) and the antechamber light in front of the security door (red before, cold after)
    const gcx = (GEN.x0 + GEN.x1) / 2;
    this.genFill = mk(gcx + 0.6, H - 0.6, (GEN.z0 + GEN.z1) / 2, 0x86a8ff, 6, 10);
    this.genFill.decay = 1.4;
    this.anteLight = mk(0, H - 0.3, (ANTE + CORRIDOR_END) / 2, 0xff3a22, 1.8, 7);
    this.anteLight.decay = 1.5;
    // 13C: a caged work light over the stairs on its own battery, so the first room reads without
    // the flashlight (cold and dim; it spills down into the start of the corridor)
    const sz = (STAIR.zTop + STAIR.zBottom) / 2 + 0.6;
    this.stairLight = mk(0, STAIR.ceil - 0.45, sz, 0xa8bcdc, 22, 14);
    this.stairLight.decay = 1.0;
    this.#b([0.9, 0.1, 0.26], [0, STAIR.ceil - 0.06, sz], this.mats.dark, { collider: false });
    const tube = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.04, 0.06), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 2.1, 2.6) }));
    tube.position.set(0, STAIR.ceil - 0.14, sz);
    this.root.add(tube);
    this.stairTube = tube;
    for (const x of [-0.3, 0, 0.3]) this.#b([0.015, 0.08, 0.1], [x, STAIR.ceil - 0.15, sz], this.mats.dark, { collider: false }); // cage
    this.corridorDust.setLights([this.lights[0].position, this.lights[1].position, this.anteLight.position], 3.4);
    this.labDust.setLights([this.roomLight.lab], 4);
  }

  // --- prop helpers ------------------------------------------------------------------

  /**
   * Instanced GLB copies, normalised to 1 m on the prop's spec key, then scaled by `size`.
   * Adds a box collider per instance (shrunk a little so interact rays are not blocked).
   * Returns the group with .top = top height of the first instance.
   */
  #instances(name, list, { collide = true, shrink = 0.85, colliderTop = Infinity } = {}) {
    const gltf = this.glbs[name];
    const P = PROPS[name];
    const transforms = list.map((t) => ({ position: new THREE.Vector3(t.x, t.y ?? 0, t.z), rotY: (t.rotY ?? 0) + P.yaw, scale: t.size }));
    let group;
    let bb;
    if (gltf) {
      group = instancedFromGLB(gltf, transforms, P.spec, 1);
      const im = group.children[0];
      im.geometry.computeBoundingBox();
      bb = im.geometry.boundingBox.clone();
      group.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = false));
      if (P.tint) group.traverse((o) => o.isMesh && o.material.color.multiplyScalar(P.tint));
    } else {
      group = new THREE.Group();
      bb = new THREE.Box3(new THREE.Vector3(-0.4, 0, -0.3), new THREE.Vector3(0.4, 1, 0.3));
      const geo = new THREE.BoxGeometry(0.8, 1, 0.6).translate(0, 0.5, 0);
      const im = new THREE.InstancedMesh(geo, this.mats.rust, transforms.length);
      const m = new THREE.Matrix4();
      transforms.forEach((t, i) => im.setMatrixAt(i, m.compose(t.position, _q.setFromAxisAngle(_up, t.rotY), _v.setScalar(t.scale))));
      group.add(im);
    }
    this.root.add(group);
    if (collide) {
      for (const t of transforms) {
        const size = bb.getSize(new THREE.Vector3()).multiplyScalar(t.scale);
        size.x *= shrink;
        size.z *= shrink;
        const centre = bb.getCenter(new THREE.Vector3()).multiplyScalar(t.scale).applyAxisAngle(_up, t.rotY).add(t.position);
        if (size.y > colliderTop) {
          size.y = colliderTop;
          centre.y = (t.y ?? 0) + colliderTop / 2;
        }
        this.physics.addBox(centre, size, _q.setFromAxisAngle(_up, t.rotY).clone());
      }
    }
    group.top = bb.max.y * (list[0]?.size ?? 1) + (list[0]?.y ?? 0);
    return group;
  }

  /** One GLB clone (own material, interactable). lay: rotate a standing card flat. Null if missing. */
  #single(name, { x, y = 0, z, rotY = 0, size, lay = false, collide = true, shrink = 0.8 }) {
    const gltf = this.glbs[name];
    if (!gltf) return null;
    const P = PROPS[name];
    const obj = fitGLB(gltf, P.spec, size);
    obj.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = false));
    if (lay) {
      // the card GLB stands upright (thin along x): lie it down on the table
      const inner = obj.children[0];
      inner.rotation.z = Math.PI / 2;
      inner.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(inner);
      inner.position.y -= bb.min.y;
    }
    const bb = new THREE.Box3().setFromObject(obj); // local: the wrapper is still at the origin
    obj.position.set(x, y, z);
    obj.rotation.y = rotY + P.yaw;
    this.root.add(obj);
    if (collide) {
      const size = bb.getSize(new THREE.Vector3());
      size.x *= shrink;
      size.z *= shrink;
      const c = bb.getCenter(new THREE.Vector3()).applyAxisAngle(_up, obj.rotation.y).add(obj.position);
      obj.userData.collider = this.physics.addBox(c, size, _q.setFromAxisAngle(_up, obj.rotation.y).clone());
    }
    return obj;
  }

  /** Warning sign (instanced GLB) on a wall. rotY turns its face; ceiling=true hangs it above a door. */
  #sign(x, y, z, rotY, size) {
    (this.signList ??= []).push({ x, y: y - size / 2, z, rotY, size });
  }

  /** A readable sheet of paper (own mesh, faintly self-lit so it can be found with the flashlight). */
  #document(id, x, y, z, rotY = 0, onWall = false) {
    const mat = new THREE.MeshStandardMaterial({ map: paperTexture(), color: 0xd8d2c4, roughness: 0.9, emissive: 0x6d6a60, emissiveIntensity: 0.18, side: THREE.DoubleSide });
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.297), mat);
    if (onWall) {
      sheet.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2;
      sheet.rotation.z = 0.06;
    } else {
      sheet.rotation.x = -Math.PI / 2;
      sheet.rotation.z = rotY;
    }
    sheet.position.set(x, y, z);
    this.root.add(sheet);
    (this.docObjs ??= {})[id] = sheet;
    this.interactable(sheet, { prompt: id === 'doc_04' ? 'Read the handwritten note' : 'Read document', distance: 2.4, onInteract: () => this.#read(id) });
  }

  // --- story -------------------------------------------------------------------------

  start(state) {
    const g = this.game;
    // indoors the walls are close: a softer flashlight keeps near surfaces from blowing out
    this.flashBase = g.flashlight.maxIntensity;
    g.flashlight.maxIntensity = 70;
    g.scanner.setGuide(() => this.#guidePoint());
    this.offs.push(
      events.on('document:read', ({ id }) => this.#onDocument(id)),
      events.on('enemy:dissolved', ({ enemy }) => {
        if (this.echoes.includes(enemy)) this.echoesKilled++;
        if (enemy === this.listener) this.listenerDead = true;
      }),
    );
    g.waves.restore(state?.completed ?? []);
    g.waves.arm('facility_corridor', {
      when: () => this.power,
      onStart: () => {
        g.flashlight.flicker = 1.0;
        this.#after(0.8, () => g.dialogue.play('fa_elias_grates'));
      },
    });
    const taken = new Set(state?.pickups ?? []);
    for (const [id, x, z] of [['f_hp1', GEN.x0 + 1.2, GEN.door - 2.5], ['f_hp2', LAB.x1 - 1.6, LAB.z1 + 1.4], ['f_hp3', -1.4, ANTE + 0.8]]) {
      if (!taken.has(id)) g.pickups.add('health', new THREE.Vector3(x, 0, z), { id });
    }
    if (!state) {
      g.objectives.set('restore-power', 'Restore power', 'BELOW ZERO');
      this.#after(1.6, () => g.dialogue.play('fa_mara_04'));
      g.mark('facility_start');
      return;
    }
    // checkpoint restore (objectives come back through the CheckpointSystem)
    this.stage = state.stage ?? 'power';
    for (const id of state.docs ?? []) this.docs.add(id);
    this.lostSeen = !!state.lostSeen;
    this.flags = { ...(state.flags ?? {}) };
    this.echoesKilled = state.echoesKilled ?? 0;
    this.listenerDead = !!state.listenerDead;
    if (state.card) this.#takeCard(true);
    if (state.power) this.#powerOn(true);
    if (state.doorOpen) this.#openDoor(true);
  }

  getState() {
    return {
      stage: this.stage, power: this.power, docs: [...this.docs], card: this.card, lostSeen: this.lostSeen,
      doorOpen: this.doorOpen, echoesKilled: this.echoesKilled, listenerDead: this.listenerDead, flags: { ...this.flags },
      completed: [...this.game.waves.completed], pickups: this.game.pickups.taken(),
    };
  }

  #after(seconds, fn) {
    this.timers.push({ t: seconds, fn });
  }

  #openPuzzle() {
    const g = this.game;
    if (this.power) {
      g.ui.toast('POWER RESTORED — RELAY STABLE', 2.5);
      return;
    }
    g.mark('puzzle_open');
    g.openModal(new FrequencyPuzzle(g, {
      id: 'generator', title: 'FREQUENCY CALIBRATION', subtitle: 'GENERATOR B-2 · RELAY SYNC',
      target: PUZZLE_FREQ, targetGain: 0.72, start: 112.4, startGain: 0.3,
      onSolve: () => this.#powerOn(),
    }));
  }

  #powerOn(instant = false) {
    const g = this.game;
    if (this.power) return;
    this.power = true;
    this.powerT = instant ? 10 : 0;
    this.genLampMat.color.setRGB(0.2, 2.6, 0.6);
    this.labLampMat.color.setRGB(0.2, 2.6, 0.6);
    this.labDoorOpenT = instant ? 1 : 0;
    if (this.labDoorCollider) {
      this.physics.world.removeCollider(this.labDoorCollider, false);
      this.labDoorCollider = null;
    }
    this.consoleEntry.prompt = 'Frequency console';
    this.labDoorEntry.enabled = false;
    if (instant) return;
    g.mark('power');
    g.audio.staticBurst(0.8, 0.2, 400);
    g.shake(0.15);
    g.objectives.complete('restore-power');
    g.objectives.set('search-lab', 'Search the lab', 'PROJECT LULLABY');
    this.stage = 'lab';
    this.#after(2.2, () => g.dialogue.play('fa_unknown_02'));
  }

  #spawnCorridorEcho(i) {
    const routes = [
      [new THREE.Vector3(0, 0, CORRIDOR_END + 3), new THREE.Vector3(0, 0, TUBES[0])],
      [new THREE.Vector3(0, 0, GEN.door - 1), new THREE.Vector3(0, 0, CORRIDOR_END + 2.5)],
    ];
    const start = [new THREE.Vector3(0, 0, CORRIDOR_END + 2.5), new THREE.Vector3(0, 0, LAB.door + 0.5)][i];
    const echo = this.game.enemies.spawnEcho({ position: start, yaw: Math.PI, route: routes[i] });
    this.echoes.push(echo);
  }

  #read(id) {
    this.game.openModal(new DocumentReader(this.game, id));
  }

  #onDocument(id) {
    if (this.docs.has(id)) return;
    this.docs.add(id);
    this.game.mark(`read_${id}`);
    this.#progress();
  }

  #takeCard(silent = false) {
    this.card = true;
    if (this.cardObj) this.cardObj.visible = false;
    if (this.cardEntry) this.game.interaction.unregister(this.cardEntry);
    this.readerEntry.prompt = this.doorEntry.prompt = 'Use the access card';
    if (silent) return;
    this.game.mark('card');
    this.game.audio.beep(1500, 0.06, 0.08);
    this.game.ui.toast('ACCESS CARD — LEVEL 3 CONTAINMENT', 3);
    this.#progress();
    // the moment the card leaves its tray they come up through the lab floor
    this.game.waves.start('facility_lab', {
      onStart: () => {
        this.game.flashlight.flicker = 0.9;
        this.#after(0.6, () => this.game.dialogue.play('fa_elias_ambush'));
      },
    });
  }

  /** Objective chain; later beats can arrive first (any order), so loop until nothing changes. */
  #progress() {
    const o = this.game.objectives;
    for (let changed = true; changed;) {
      changed = false;
      if (this.stage === 'lab' && this.lostSeen && this.docs.size >= 2) {
        o.complete('search-lab');
        o.set('the-lost', 'Find out what happened here', 'THE LOST');
        this.stage = 'lost';
        changed = true;
      }
      if (this.stage === 'lost' && this.docs.has('doc_04') && this.card) {
        o.complete('the-lost');
        o.set('her-voice', 'Get past the containment hall', 'HER VOICE');
        this.stage = 'hall';
        changed = true;
      }
    }
  }

  #denied(text) {
    this.game.audio.beep(240, 0.12, 0.1);
    this.game.ui.toast(text, 2.2);
  }

  #useDoor() {
    if (this.doorOpen) return;
    if (!this.power) return this.#denied('NO POWER');
    if (!this.card) return this.#denied('ACCESS DENIED — KEYCARD REQUIRED');
    if (this.game.qte && !this.doorForced) return this.#jamDoor();
    this.#openDoor();
  }

  /**
   * N2: the security door jams half-open: mash E to force it. The banging carries (16 m): an Echo
   * claws up out of the corridor floor behind you and comes for the noise.
   */
  #jamDoor() {
    const g = this.game;
    if (g.qte.busy) return;
    g.audio.staticBurst(0.5, 0.2, 260);
    g.shake(0.25);
    g.ui.toast('THE DOOR JAMS — FORCE IT OPEN', 1.8);
    if (!this.jamEcho) {
      this.jamEcho = g.enemies.spawn('echo', { position: new THREE.Vector3(0, 0, -24), yaw: Math.PI, patrolRadius: 1.5, emerge: { mode: 'ground' } });
      events.emit('enemy:emerge', { position: new THREE.Vector3(0, 0, -24) });
    }
    g.qte.mash({
      key: 'KeyE', label: 'FORCE THE DOOR', time: 6, perPress: 0.085, decay: 0.1, noise: 16, style: 'door',
      onTick: (q) => q.t % 0.5 < 0.02 && g.shake(0.06),
      onSuccess: () => {
        this.doorForced = true;
        this.#openDoor();
      },
      onFail: () => g.ui.toast('STILL JAMMED — TRY AGAIN', 1.6),
    });
  }

  #openDoor(instant = false) {
    const g = this.game;
    if (this.doorOpen) return;
    this.doorOpen = true;
    this.doorT = instant ? 1 : 0;
    this.readerMat.color.setRGB(0.1, 1.4, 0.35);
    this.physics.world.removeCollider(this.secDoorCollider, false);
    g.interaction.unregister(this.readerEntry);
    g.interaction.unregister(this.doorEntry);
    g.interaction.unregister(this.doorEntry2);
    this.#spawnSleepers();
    if (instant) return;
    g.mark('door_open');
    g.audio.staticBurst(0.6, 0.15, 500);
    // the door forces the story forward if the note/card order was skipped
    if (this.stage !== 'hall' && this.stage !== 'heart') {
      for (const id of ['restore-power', 'search-lab', 'the-lost']) g.objectives.complete(id);
      g.objectives.set('her-voice', 'Get past the containment hall', 'HER VOICE');
      this.stage = 'hall';
    }
    this.#after(1.2, () => g.dialogue.play('fa_mara_sleep'));
    this.#after(1.4, () => {
      g.ui.setHint('[C] CROUCH — DON\'T WAKE THEM');
      this.#after(7, () => g.ui.setHint(null));
    });
  }

  #takeLift() {
    const g = this.game;
    g.mark('elevator');
    g.objectives.complete('her-voice');
    g.objectives.complete('the-heart');
    g.audio.beep(660, 0.2, 0.1);
    g.scenes.load('tunnel'); // THE DEEP: the old mine below, then the reactor
  }

  /**
   * Containment hall: Echoes asleep in four of the tubes. Noise near one (walking upright, sprinting,
   * shots) fills its stir meter until it breaks out; at most three ever wake. Crouching is silent.
   */
  #spawnSleepers() {
    const g = this.game;
    this.sleepers = SLEEPER_TUBES.map(([x, z]) => {
      const s = Math.sign(x);
      return g.enemies.spawn('sleeper', {
        position: new THREE.Vector3(x, 0, z), yaw: -s * Math.PI / 2,
        front: new THREE.Vector3(x - s * 1.7, 0, z),
        canWake: () => this.sleepers.filter((e) => !e.asleep).length < 3,
      });
    });
    this.offs.push(events.on('sleeper:wake', () => {
      g.mark('sleeper_wake');
      if (!this.flags.wakeHint) {
        this.flags.wakeHint = true;
        g.ui.setHint('[C] CROUCH — STAY LOW, THEY HEAR YOU');
        this.#after(5, () => g.ui.setHint(null));
      }
    }));
  }

  /** Spawn points for encounters.js: corridor floor grates, the lab floor. */
  spawnPoints(name) {
    if (name === 'grates') return this.grates.map((p) => ({ position: p }));
    if (name === 'lab') {
      const tb = this.docObjs.doc_01.position;
      return [
        [LAB.x0 + 3.8, LAB.door + 0.4], [this.lostPos.x - 2.2, this.lostPos.z], [this.termPos.x - 0.9, this.termPos.z - 1.6],
        [tb.x + 0.9, tb.z - 1.0], [0, LAB.door - 1.5], [0, LAB.door + 2],
      ].map(([x, z]) => ({ position: new THREE.Vector3(x, 0, z) }));
    }
    return [];
  }

  /** Objective diamond target while scanning (ids: docs/STORY.md). */
  objectiveTarget(id) {
    const doc = (k) => this.docObjs?.[k] && !this.docs.has(k) ? this.docObjs[k].getWorldPosition(_objT) : null;
    switch (id) {
      case 'restore-power':
        return this.power ? null : _objT.copy(this.consolePos);
      case 'search-lab':
        return doc('doc_01') ?? (!this.lostSeen && this.lostPos ? _objT.copy(this.lostPos).setY(1.2) : null) ?? doc('doc_07') ?? doc('doc_02');
      case 'the-lost':
        if (!this.card && this.cardObj) return this.cardObj.getWorldPosition(_objT);
        return doc('doc_04');
      case 'her-voice':
        if (!this.doorOpen && this.secDoor) return this.secDoor.getWorldPosition(_objT).setY(1.2);
        return _objT.copy(this.liftPos);
      case 'the-heart':
        return this.liftPanel ? this.liftPanel.getWorldPosition(_objT) : _objT.copy(this.liftPos);
      default:
        return null;
    }
  }

  /** Scanner points the way: the next door towards the current goal. */
  #guidePoint() {
    const p = this.game.player.position;
    const inGen = p.x < -NW && p.z < GEN.z0 && p.z > GEN.z1;
    const inLab = p.x > NW && p.z < LAB.z0 && p.z > LAB.z1;
    const inHall = p.z < CORRIDOR_END;
    const goal = this.stage === 'power' ? 'gen' : this.stage === 'lab' || this.stage === 'lost' ? (this.stage === 'lost' && this.card ? 'door' : 'lab') : 'lift';
    if (goal === 'gen') return inGen ? _guide.copy(this.consolePos) : _guide.set(-NW, 1.2, GEN.door);
    if (goal === 'lab') return inLab ? _guide.set(this.lostPos.x - 1.2, 1.2, this.lostPos.z) : _guide.set(NW, 1.2, LAB.door);
    if (inGen) return _guide.set(-NW, 1.2, GEN.door);
    if (inLab) return _guide.set(NW, 1.2, LAB.door);
    if (goal === 'door' || !inHall) return _guide.set(0, 1.2, CORRIDOR_END);
    return _guide.copy(this.liftPos);
  }

  // --- per frame ---------------------------------------------------------------------

  update(dt) {
    super.update(dt);
    const g = this.game;
    const p = g.player.position;
    for (const t of [...this.timers]) {
      if ((t.t -= dt) <= 0) {
        this.timers.splice(this.timers.indexOf(t), 1);
        t.fn();
      }
    }

    // triggers
    if (!this.flags.genRoom && p.x < -NW - 0.4 && p.z < GEN.z0 && p.z > GEN.z1 && !this.power) {
      this.flags.genRoom = true;
      g.dialogue.play('fa_elias_03');
    }
    const lostD = Math.hypot(p.x - this.lostPos.x, p.z - this.lostPos.z);
    if (!this.lostSeen && lostD < 3.6 && this.power) {
      this.lostSeen = true;
      g.mark('lost');
      g.dialogue.play('lost_01');
      this.#progress();
    }
    if (this.stage === 'hall' && p.z < HALL.z1 + 6) {
      this.stage = 'heart';
      g.mark('hall_crossed');
      g.objectives.complete('her-voice');
      g.objectives.set('the-heart', 'Take the elevator down', 'THE HEART');
    }

    // doors
    if (this.labDoorOpenT !== undefined && this.labDoorOpenT < 1) {
      this.labDoorOpenT = Math.min(1, this.labDoorOpenT + dt / 1.3);
    }
    if (this.labDoorOpenT !== undefined) this.labDoor.position.z = LAB.door + 1.55 * smooth(this.labDoorOpenT);
    if (this.doorT !== undefined) {
      this.doorT = Math.min(1, this.doorT + dt / 1.8);
      const k = smooth(this.doorT);
      this.secPanels[0].position.x = -1.25 * k; // panels slide apart into the wall
      this.secPanels[1].position.x = 1.25 * k;
    }

    // lights: red emergency until the power returns, then the panels stutter on
    const t = this.time;
    const red = 0.85 + 0.15 * Math.sin(t * 1.7);
    let on = 0;
    let flick = 1;
    let labFlick = 0;
    const blink = Math.sin(t * 5.5) > 0 ? 1 : 0.15;
    if (!this.power) {
      // battery: the fixture glows dim cold, one red emergency beacon, the generator LEDs blink red
      const bat = 0.85 + 0.15 * Math.sin(t * 0.9) - (Math.sin(t * 29) * Math.sin(t * 3.7) > 0.96 ? 0.5 : 0);
      this.mats.strip.emissiveIntensity = 0.45 * bat;
      this.genFill.intensity = 6 * bat;
      this.stairLight.intensity = 22 * bat;
      this.stairTube.material.color.setRGB(1.8 * bat, 2.1 * bat, 2.6 * bat);
      this.genFill.color.setHex(0x86a8ff);
      this.anteLight.intensity = 3 * red;
      this.genLampMat.color.setRGB(2.2 * blink, 0.12, 0.08);
      this.mats.red.emissiveIntensity = 0.55 * red;
      this.lights[0].intensity = this.lights[0].userData.base * red;
      this.lights[1].intensity = this.lights[1].userData.base * red;
    } else {
      this.powerT += dt;
      const k = this.powerT;
      on = k > 2.4 ? 1 : Math.sin(k * 41) * Math.sin(k * 13.7) > 0.2 - k * 0.25 ? 1 : 0.05;
      flick = Math.sin(t * 23) * Math.sin(t * 7.3) > 0.97 ? 0.4 : 1; // one bad tube
      labFlick = Math.sin(t * 17.3) * Math.sin(t * 3.1) > 0.9 ? 0.25 : 0.85 + Math.sin(t * 50) * 0.08;
      this.mats.panel.emissiveIntensity = 1.3 * on * flick;
      this.mats.strip.emissiveIntensity = 0.45 + 0.9 * on;
      this.genFill.color.setHex(0xc4d8ff);
      this.genFill.intensity = 6 + 4 * on;
      this.anteLight.color.setHex(0xd6e4ff);
      this.anteLight.intensity = 3.2 * on * flick;
      this.genLampMat.color.setRGB(0.15, 2.2, 0.5 + 0.3 * blink);
      this.mats.red.emissiveIntensity = 0.3;
      const lab = this.lightInLab;
      for (const [i, l] of this.lights.entries()) {
        l.color.setHex(i === 2 ? (lab ? 0xb8d4ff : 0xffd9a8) : 0xdfe8ff);
        l.intensity = (i === 2 ? (lab ? 4.2 * labFlick : 3.2) : 4.5) * on * (i === 1 ? flick : 1);
        l.distance = i === 2 && lab ? 13 : 11;
      }
    }
    this.#tubeLights(red, on, flick);
    this.#labView(p, t);
    this.corridorDust?.update(t);
    this.screenMat.color.setRGB(0.2, 0.9 + Math.sin(t * 9) * 0.2, 1.6);
    this.mats.cyan.emissiveIntensity = 0.75 + Math.sin(t * 2.2) * 0.15;
    this.leakMat.color.setRGB(0.3 + Math.sin(t * 0.8) * 0.04, 0.45, 0.85);
    this.holo?.update(t, THREE.MathUtils.clamp(1 - (lostD - 1.5) / 3, 0, 1));
  }

  /** Tube model: emergency red through its light strips until the power returns, then cold white. */
  #tubeLights(red, on, flick) {
    const m = this.tubeMats;
    if (!m) return;
    if (m.light) {
      if (this.power) m.light.emissive.setRGB(1.6, 1.75, 2).multiplyScalar(on * flick);
      else m.light.emissive.setRGB(2.2 * red, 0.12, 0.06);
    }
    const k = this.power ? 0.9 : 0.45;
    for (const [name, mat] of Object.entries(m)) if (name !== 'light') mat.emissive.copy(mat.userData.emissive).multiplyScalar(k);
  }

  /**
   * The lab model is only drawn from inside the lab (full detail) or from the corridor near its
   * open door (lod1); everywhere else it is hidden. Its screens flicker, some are dead.
   */
  #labView(p, t) {
    const inLab = p.x > LAB.x0 - 0.4 && p.z < LAB.z0 && p.z > LAB.z1;
    const atDoor = this.labDoorOpenT > 0 && p.x > -NW && p.z < J1 - JN && p.z > CORRIDOR_END;
    if (this.labModel) {
      this.labModel.visible = inLab;
      if (this.labLod) this.labLod.visible = !inLab && atDoor;
      else this.labModel.visible ||= atDoor;
    }
    // the tubes are hidden from deep inside the side rooms and the far hall (never in view there)
    if (this.tube) this.tube.visible = !(inLab && p.x > LAB.x0 + 0.6) && !(p.x < GEN.x1 - 2.5) && p.z > HALL.z0 - 10;
    // room props: only drawn where their room can be seen (no occlusion culling otherwise)
    const genView = p.x < GEN.x1 + 0.3 || (p.z < J1 + 1 && p.z > J1 - JN - 1);
    const hallView = this.doorOpen && p.z < ANTE + 1;
    for (const o of this.zones.gen) if (o) o.visible = genView;
    for (const o of this.zones.hall) if (o) o.visible = hallView;
    for (const o of this.zones.lab) if (o) o.visible = inLab || atDoor;
    this.holo.mesh.visible = inLab || atDoor;
    this.lightInLab = this.power && (p.z < J1 - JN || p.x > 0.5);
    this.lights[2].position.copy(this.lightInLab ? this.roomLight.lab : this.roomLight.gen);
    this.anteLight.position.set(0, p.z < CORRIDOR_END - 2 ? HALL.h - 0.9 : H - 0.3, p.z < CORRIDOR_END - 2 ? THREE.MathUtils.clamp(p.z - 3, HALL.z1 + 3, HALL.z0 - 4) : (ANTE + CORRIDOR_END) / 2);
    this.anteLight.distance = p.z < CORRIDOR_END - 2 ? 12 : 7;
    const shown = inLab || atDoor;
    this.labDust.visible = inLab;
    if (!shown) return;
    this.labDust.update(t);
    for (const s of this.labScreens ?? []) {
      const n = Math.sin(t * 13.1 + s.phase) * Math.sin(t * 4.7 + s.phase * 2);
      const k = !this.power ? 0.08 : s.broken ? (n > 0.6 ? 0.9 : 0.04) : n > 0.93 ? 0.2 : 0.75 + 0.15 * Math.sin(t * 31 + s.phase);
      s.mat.emissiveIntensity = s.base * k;
    }
  }

  /** Key points for the scripted test (the layout lives here, not in the test). */
  get nav() {
    const v = (o) => o.getWorldPosition(new THREE.Vector3()).toArray();
    const cz = GEN.z0 - 1.6;
    const tb = this.docObjs.doc_01.position;
    return {
      toGen: [[0, 1.0], [0, GEN.door], [-NW - 0.9, GEN.door], [this.consolePos.x, this.consolePos.z + 1.7]],
      console: this.consolePos.toArray(),
      toMemo: [[GEN.x1 - 1.6, GEN.door + 1.5], [GEN.x1 - 1.1, cz]],
      memo: v(this.docObjs.doc_03),
      toLab: [[-NW - 0.9, GEN.door], [0, GEN.door - 0.3], [0, LAB.door], [LAB.x0 + 1.0, LAB.door], [tb.x + 0.9, tb.z - 1.0]],
      toLost: [[LAB.x0 + 3.8, LAB.door + 0.4], [this.lostPos.x - 2.2, this.lostPos.z]],
      lost: [this.lostPos.x, this.lostPos.y + 1.2, this.lostPos.z],
      toTerminal: [[this.termPos.x - 0.9, this.termPos.z - 1.6]],
      terminal: this.termPos.toArray(),
      toNote: [[LAB.x0 + 1.0, LAB.door], [0, LAB.door], [0, CORRIDOR_END + 2.2], [-0.3, CORRIDOR_END + 1.4]],
      note: v(this.docObjs.doc_04),
      toReader: [[0.5, CORRIDOR_END + 1.2]],
      reader: [NW - 0.03, 1.3, CORRIDOR_END + 0.6],
    };
  }

  dispose() {
    this.offs.forEach((off) => off());
    if (this.flashBase) this.game.flashlight.maxIntensity = this.flashBase;
    this.game.ui.setHint(null);
    this.game.closeModal();
    super.dispose();
  }
}

const _ray = new THREE.Raycaster();
/** Height of the first surface of `object` straight below (x, from, z), or fallback. */
function surfaceY(object, x, z, fallback, from = 3) {
  _ray.set(new THREE.Vector3(x, from, z), new THREE.Vector3(0, -1, 0));
  const hit = _ray.intersectObject(object, true)[0];
  return hit ? hit.point.y : fallback;
}

function smooth(k) {
  return k * k * (3 - 2 * k);
}
