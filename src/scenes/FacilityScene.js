import * as THREE from 'three';
import { BaseScene } from './BaseScene.js';
import { events } from '../core/EventBus.js';
import { Echo } from '../enemies/Echo.js';
import { Listener } from '../enemies/Listener.js';
import { instancedFromGLB, fitGLB, mergeStatic } from './forest/props.js';
import { FrequencyPuzzle } from '../ui/FrequencyPuzzle.js';
import { DocumentReader } from '../ui/DocumentReader.js';
import { FOREST_MARKINGS } from '../data/signals.js';
import { rng, buildHologram, puddleGeometry, debrisGeometry, cableGeometry, paperGeometry, paperTexture } from './facility/dressing.js';

// --- layout (metres; the player walks towards -z) ------------------------------------
const T = 0.25; // wall thickness
const H = 3; // corridor / room ceiling
const CW = 1.5; // corridor half width
const STAIR = { top: 3.2, zTop: 5, zBottom: 0.5, zBack: 8, ceil: 6.4 };
const CORRIDOR_END = -34;
const GEN = { x0: -10.5, x1: -CW, z0: -1.5, z1: -10.5, door: -6 };
const LAB = { x0: CW, x1: 11.5, z0: -12, z1: -23, door: -17 };
const HALL = { x: 8, z0: CORRIDOR_END, z1: -66, h: 6 };
const LIFT = { w: 1.6, z1: -69 };
const DOOR_W = 1.6;
const SEC_W = 2.4; // security door opening
const PUZZLE_FREQ = Number(FOREST_MARKINGS[0].label); // 147.3, seen on the tree in the forest

/** GLB props: how each is sized (normalize spec) and turned to face +z. */
const PROPS = {
  generator: { spec: { length: 1 }, yaw: 0 },
  pipes: { spec: { height: 1 }, yaw: 0 },
  freq_console: { spec: { height: 1 }, yaw: 0 },
  lab_table: { spec: { length: 1 }, yaw: 0 },
  server_rack: { spec: { height: 1 }, yaw: 0 },
  terminal: { spec: { height: 1 }, yaw: 0 },
  containment_tube: { spec: { height: 1 }, yaw: 0 },
  access_card: { spec: { maxDim: 1 }, yaw: 0 },
  door_security: { spec: { height: 1 }, yaw: Math.PI / 2 },
  warning_sign: { spec: { height: 1 }, yaw: Math.PI / 2 },
  cable_bundle: { spec: { maxDim: 1 }, yaw: 0, tint: 0.3 }, // its texture is near white: darken to rubber
};

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
const _guide = new THREE.Vector3();

/**
 * Scene 2 — THE FORGOTTEN FACILITY.
 * Stairwell from the cabin hatch → corridor in red emergency light → three rooms:
 *  GENERATOR ROOM: frequency puzzle (147.3 MHz, from the forest markings) restores power: corridor
 *    lights flicker on, the lab unlocks and two Echoes start patrolling the corridor.
 *  LAB: Project Lullaby records, the Lost (hologram in a containment tube), the access card.
 *  SECURITY DOOR (card) → CONTAINMENT HALL guarded by the blind Listener → ELEVATOR → reactor.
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
      hemiIntensity: 0.12, hemiSky: 0x3a3438, hemiGround: 0x0a0808, exposure: 1.1,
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
  }

  // --- build -------------------------------------------------------------------------

  async load() {
    const l = this.game.loader;
    const names = Object.keys(PROPS);
    const [glbs, wall, floor, rust] = await Promise.all([
      Promise.all(names.map((n) => l.tryGLB(`assets/models/${n}.glb`))).then((r) => Object.fromEntries(names.map((n, i) => [n, r[i]]))),
      l.pbrMaterial('facility_wall', { color: 0x4a4d50, roughness: 0.9 }),
      l.pbrMaterial('facility_floor', { color: 0x2a2b2c, roughness: 0.7, metalness: 0.2 }),
      l.pbrMaterial('metal_rust', { color: 0x3d4238, roughness: 0.7, metalness: 0.4 }),
      Echo.preload(l),
      Listener.preload(l),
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
    };

    this.#shell();
    this.#stairwell();
    this.#corridor();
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

  /** Floors, ceilings and walls of every area. */
  #shell() {
    const { wall, floor, ceil } = this.mats;
    const b = (s, p, m = wall, o) => this.#b(s, p, m, o);
    // floors
    b([2 * CW + 2 * T, 0.2, STAIR.zBack - CORRIDOR_END], [0, -0.1, (STAIR.zBack + CORRIDOR_END) / 2], floor);
    b([GEN.x1 - GEN.x0, 0.2, GEN.z0 - GEN.z1], [(GEN.x0 + GEN.x1) / 2, -0.1, (GEN.z0 + GEN.z1) / 2], floor);
    b([LAB.x1 - LAB.x0, 0.2, LAB.z0 - LAB.z1], [(LAB.x0 + LAB.x1) / 2, -0.1, (LAB.z0 + LAB.z1) / 2], floor);
    b([2 * HALL.x, 0.2, HALL.z0 - LIFT.z1], [0, -0.1, (HALL.z0 + LIFT.z1) / 2], floor);
    // ceilings
    b([2 * CW, 0.2, STAIR.zBottom - CORRIDOR_END], [0, H + 0.1, (STAIR.zBottom + CORRIDOR_END) / 2], ceil);
    b([2 * CW, 0.2, STAIR.zBack - STAIR.zBottom], [0, STAIR.ceil + 0.1, (STAIR.zBack + STAIR.zBottom) / 2], ceil);
    b([2 * CW, STAIR.ceil - H, T], [0, (H + STAIR.ceil) / 2, STAIR.zBottom - T / 2], wall); // bulkhead over the stairs
    b([GEN.x1 - GEN.x0, 0.2, GEN.z0 - GEN.z1], [(GEN.x0 + GEN.x1) / 2, H + 0.1, (GEN.z0 + GEN.z1) / 2], ceil);
    b([LAB.x1 - LAB.x0, 0.2, LAB.z0 - LAB.z1], [(LAB.x0 + LAB.x1) / 2, H + 0.1, (LAB.z0 + LAB.z1) / 2], ceil);
    b([2 * HALL.x, 0.2, HALL.z0 - HALL.z1], [0, HALL.h + 0.1, (HALL.z0 + HALL.z1) / 2], ceil);
    b([2 * LIFT.w, 0.2, HALL.z1 - LIFT.z1], [0, H + 0.1, (HALL.z1 + LIFT.z1) / 2], ceil);

    // corridor + stairwell side walls, with the generator and lab doorways
    const sideWall = (side, doorZ) => {
      const x = side * (CW + T / 2);
      const top = STAIR.zBack;
      b([T, STAIR.ceil, top - STAIR.zBottom], [x, STAIR.ceil / 2, (top + STAIR.zBottom) / 2]);
      const a = STAIR.zBottom;
      b([T, H, a - (doorZ + DOOR_W / 2)], [x, H / 2, (a + doorZ + DOOR_W / 2) / 2]);
      b([T, H, doorZ - DOOR_W / 2 - CORRIDOR_END], [x, H / 2, (doorZ - DOOR_W / 2 + CORRIDOR_END) / 2]);
      b([T, H - 2.3, DOOR_W], [x, 2.3 + (H - 2.3) / 2, doorZ]); // lintel
    };
    sideWall(-1, GEN.door);
    sideWall(1, LAB.door);
    b([2 * CW + 2 * T, STAIR.ceil, T], [0, STAIR.ceil / 2, STAIR.zBack + T / 2]); // stairwell back wall

    // generator room
    b([GEN.x1 - GEN.x0 + T, H, T], [(GEN.x0 + GEN.x1) / 2, H / 2, GEN.z0 + T / 2]);
    b([GEN.x1 - GEN.x0 + T, H, T], [(GEN.x0 + GEN.x1) / 2, H / 2, GEN.z1 - T / 2]);
    b([T, H, GEN.z0 - GEN.z1], [GEN.x0 - T / 2, H / 2, (GEN.z0 + GEN.z1) / 2]);
    // lab
    b([LAB.x1 - LAB.x0 + T, H, T], [(LAB.x0 + LAB.x1) / 2, H / 2, LAB.z0 + T / 2]);
    b([LAB.x1 - LAB.x0 + T, H, T], [(LAB.x0 + LAB.x1) / 2, H / 2, LAB.z1 - T / 2]);
    b([T, H, LAB.z0 - LAB.z1], [LAB.x1 + T / 2, H / 2, (LAB.z0 + LAB.z1) / 2]);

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

  #corridor() {
    const { red, panel, rust, dark } = this.mats;
    const len = STAIR.zBottom - CORRIDOR_END;
    const mid = (STAIR.zBottom + CORRIDOR_END) / 2;
    // red emergency strips low on both walls, and along the ceiling edges
    for (const s of [-1, 1]) {
      this.#b([0.03, 0.04, len - 1], [s * (CW - 0.02), 0.28, mid], red, { collider: false });
      this.#b([0.05, 0.03, len - 1], [s * (CW - 0.05), H - 0.06, mid], red, { collider: false });
    }
    // ceiling light panels (dead until the power comes back)
    for (let z = -2; z > CORRIDOR_END + 1; z -= 4) this.#b([0.9, 0.04, 0.32], [0, H - 0.03, z], panel, { collider: false });
    // pipes + cable tray along the ceiling
    for (const [x, y, r] of [[-1.15, 2.72, 0.07], [-0.92, 2.78, 0.045], [1.12, 2.7, 0.09]]) {
      const pipe = this.#b([r * 2, r * 2, len], [x, y, mid], rust, { collider: false });
      pipe.geometry.dispose();
      pipe.geometry = new THREE.CylinderGeometry(r, r, len, 10).rotateX(Math.PI / 2);
    }
    this.#b([0.4, 0.03, len], [0.55, 2.9, mid], dark, { collider: false });
    // wall ribs every 4 m
    for (let z = -0.5; z > CORRIDOR_END; z -= 4) {
      if (Math.abs(z - GEN.door) < 1.3 || Math.abs(z - LAB.door) < 1.3) continue;
      for (const s of [-1, 1]) this.#b([0.12, H, 0.22], [s * (CW - 0.06), H / 2, z], rust, { collider: false });
    }
    // door frames
    for (const [x, z] of [[-CW, GEN.door], [CW, LAB.door]]) {
      for (const dz of [-1, 1]) this.#b([T + 0.1, 2.3, 0.1], [x, 1.15, z + dz * (DOOR_W / 2 + 0.05)], rust, { collider: false });
      this.#b([T + 0.1, 0.1, DOOR_W + 0.2], [x, 2.35, z], rust, { collider: false });
    }
    // lab door: sliding panel, locked until the power returns (red/green lamp above)
    this.labDoor = this.box([0.08, 2.3, DOOR_W], [CW + T / 2, 1.15, LAB.door], rust, { cast: false, collider: false });
    this.labDoorCollider = this.physics.addBox(new THREE.Vector3(CW + T / 2, 1.15, LAB.door), new THREE.Vector3(T, 2.3, DOOR_W));
    this.labLampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.2, 0.15) });
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.2), this.labLampMat);
    lamp.position.set(CW - 0.03, 2.55, LAB.door);
    this.root.add(lamp);
    this.labDoorEntry = this.interactable(this.labDoor, {
      prompt: 'Lab door',
      onInteract: () => !this.power && this.#denied('NO POWER — DOOR LOCKED'),
    });
  }

  #generatorRoom() {
    const g = this.glbs;
    const cx = (GEN.x0 + GEN.x1) / 2;
    const cz = (GEN.z0 + GEN.z1) / 2;
    this.#single('generator', { x: cx - 1, z: cz + 0.2, size: 3.2 });
    this.#instances('pipes', [
      { x: GEN.x0 + 0.4, z: cz + 1.5, rotY: Math.PI / 2, size: 2.6 },
      { x: GEN.x0 + 0.4, z: cz - 1.6, rotY: Math.PI / 2, size: 2.6 },
      { x: cx - 2.5, z: GEN.z0 - 0.45, rotY: Math.PI, size: 2.4 },
    ]);
    this.#instances('cable_bundle', [
      { x: cx + 1.4, z: cz - 0.6, rotY: 0.6, size: 1.0 },
      { x: cx - 3.2, z: cz - 2.6, rotY: 2.2, size: 0.8 },
    ], { collide: false });
    // frequency console against the south wall, facing into the room
    const con = this.#single('freq_console', { x: cx + 1.2, z: GEN.z1 + 0.55, rotY: 0, size: 1.25 });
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
    // breaker lamps on the generator: red now, green with power
    this.genLampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 0.15, 0.1) });
    for (let i = 0; i < 3; i++) {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), this.genLampMat);
      lamp.position.set(cx - 2 + i * 0.18, 1.62, cz + 0.2);
      this.root.add(lamp);
    }
    // desk by the door with the security memo
    this.#b([1.2, 0.05, 0.6], [GEN.x1 - 1.1, 0.76, GEN.z0 - 0.6], this.mats.rust);
    for (const [dx, dz] of [[-0.55, -0.25], [0.55, -0.25], [-0.55, 0.25], [0.55, 0.25]]) this.#b([0.04, 0.74, 0.04], [GEN.x1 - 1.1 + dx, 0.37, GEN.z0 - 0.6 + dz], this.mats.dark, { collider: false });
    this.#document('doc_03', GEN.x1 - 1.0, 0.79, GEN.z0 - 0.6, 0.4);
    this.#sign(GEN.x0 + 0.03, 1.9, cz, Math.PI / 2, 0.6);
    this.#b([0.4, 0.05, 0.6], [cx + 1.2, 2.995, cz], this.mats.panel, { collider: false });
  }

  #lab() {
    const cx = (LAB.x0 + LAB.x1) / 2;
    this.tables = this.#instances('lab_table', [
      { x: cx - 0.3, z: -15.2, rotY: 0, size: 2.1 },
      { x: cx - 0.3, z: -18.4, rotY: Math.PI, size: 2.1 },
    ], { colliderTop: 0.75 }); // below the work surface, so papers on it can be picked
    this.tables.updateMatrixWorld(true);
    const surf = (x, z) => surfaceY(this.tables, x, z, 0.95);
    this.#instances('server_rack', [
      { x: LAB.x1 - 0.4, z: -13.2, rotY: -Math.PI / 2, size: 2.1 },
      { x: LAB.x1 - 0.4, z: -14.2, rotY: -Math.PI / 2, size: 2.1 },
      { x: LAB.x1 - 0.4, z: -15.2, rotY: -Math.PI / 2, size: 2.1 },
    ]);
    // terminal with Kessler's day-40 log
    const term = this.#single('terminal', { x: LAB.x1 - 0.65, z: -18.0, rotY: -Math.PI / 2, size: 1.45 });
    const termScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.24), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 1.1, 0.7) }));
    termScreen.position.set(LAB.x1 - 1.0, 1.25, -18.0);
    termScreen.rotation.y = -Math.PI / 2;
    termScreen.visible = !term;
    this.root.add(termScreen);
    this.interactable(term ?? termScreen, { prompt: 'Read terminal log', ignore: term?.userData.collider, onInteract: () => this.#read('doc_02') });
    // containment tubes along the back wall: the middle one is open glass with the Lost inside
    this.#instances('containment_tube', [
      { x: cx - 2.2, z: LAB.z1 + 0.9, rotY: 0, size: 2.7 },
      { x: cx + 2.4, z: LAB.z1 + 0.9, rotY: 0, size: 2.7 },
    ]);
    this.lostPos = new THREE.Vector3(cx + 0.1, 0, LAB.z1 + 1.0);
    this.#lostTube(this.lostPos);
    // card + day-1 log on the first table
    this.#document('doc_01', cx - 0.75, surf(cx - 0.75, -15.1) + 0.012, -15.1, -0.3);
    this.cardObj = this.#single('access_card', { x: cx + 0.15, y: surf(cx + 0.15, -15.05) + 0.004, z: -15.05, size: 0.11, lay: true, collide: false });
    if (this.cardObj) {
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.12), new THREE.MeshBasicMaterial({ color: 0x4fb4ff, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending }));
      glow.rotation.x = -Math.PI / 2;
      glow.position.y = 0.004;
      this.cardObj.add(glow);
      this.cardEntry = this.interactable(this.cardObj, { prompt: 'Take the access card', distance: 2.4, once: true, onInteract: () => this.#takeCard() });
    }
    this.#sign(LAB.x0 + 0.03, 1.9, -13.2, Math.PI / 2, 0.5);
    for (const z of [-14, -17, -20.5]) this.#b([0.4, 0.05, 1.2], [cx, 2.995, z], this.mats.panel, { collider: false });
  }

  /** Procedural glass tube (so the hologram shows through) with the Lost hologram. */
  #lostTube(p) {
    const { rust, glass, cyan } = this.mats;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.78, 0.35, 20), rust);
    base.position.set(p.x, 0.175, p.z);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.62, 0.3, 20), rust);
    cap.position.set(p.x, 2.55, p.z);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.025, 6, 28).rotateX(Math.PI / 2), cyan);
    ring.position.set(p.x, 0.37, p.z);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 2.05, 24, 1, true), glass);
    tube.position.set(p.x, 1.38, p.z);
    tube.renderOrder = 3;
    this.static.add(base, cap, ring);
    this.root.add(tube);
    this.physics.addCylinder(new THREE.Vector3(p.x, 1.3, p.z), 0.75, 2.6);
    this.holo = buildHologram();
    this.holo.mesh.position.set(p.x, 0.38, p.z);
    this.holo.mesh.rotation.y = 0.25;
    this.holo.mesh.scale.setScalar(1.02);
    this.root.add(this.holo.mesh);
  }

  #securityDoor() {
    const z = CORRIDOR_END;
    const door = this.#single('door_security', { x: 0, z: z - 0.05, size: 2.6, collide: false });
    this.secDoor = door ?? this.box([SEC_W, 2.6, 0.15], [0, 1.3, z - 0.05], this.mats.rust, { cast: false, collider: false });
    this.secDoorCollider = this.physics.addBox(new THREE.Vector3(0, 1.3, z - 0.1), new THREE.Vector3(SEC_W, 2.6, 0.3));
    this.secDoorX = this.secDoor.position.x;
    // card reader on the corridor wall beside the door
    const reader = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.26, 0.16), this.mats.dark);
    this.readerMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.2, 0.1) });
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.04, 0.1), this.readerMat);
    led.position.set(-0.03, 0.08, 0);
    reader.add(body, led);
    reader.position.set(CW - 0.03, 1.3, z + 0.6);
    this.root.add(reader);
    const open = { prompt: 'Use the access card', onInteract: () => this.#useDoor() };
    this.readerEntry = this.interactable(reader, open);
    this.doorEntry = this.interactable(this.secDoor, { ...open, distance: 2.4 });
    // Mara's note taped to the wall on the other side
    this.#document('doc_04', -CW + 0.02, 1.45, z + 0.7, 0, true);
    this.#sign(0, 2.95, z + 0.02, 0, 0.5, true);
  }

  #hall() {
    const { red, cyan, dark } = this.mats;
    const tubes = [];
    for (const x of [-4.5, 4.5]) for (let z = -39; z >= -57.5; z -= 4.6) tubes.push({ x, z, rotY: x < 0 ? Math.PI / 2 : -Math.PI / 2, size: 2.6 });
    this.#instances('containment_tube', tubes);
    // cold glow rings at each tube base + floor strips
    for (const t of tubes) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.02, 5, 24).rotateX(Math.PI / 2), cyan);
      ring.position.set(t.x, 0.03, t.z);
      this.static.add(ring);
    }
    for (const s of [-1, 1]) {
      this.#b([0.04, 0.04, HALL.z0 - HALL.z1 - 1], [s * (HALL.x - 0.03), 0.25, (HALL.z0 + HALL.z1) / 2], red, { collider: false });
    }
    // gantry beams across the ceiling
    for (let z = -37; z > HALL.z1; z -= 6) this.#b([2 * HALL.x, 0.35, 0.3], [0, HALL.h - 0.35, z], dark, { collider: false });
    // a few surviving ceiling lights, very dim
    for (const z of [-44, -58]) this.#b([0.4, 0.05, 1.4], [0, HALL.h - 0.55, z], this.mats.panel, { collider: false });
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
    this.liftPos = new THREE.Vector3(0, 1.2, (z + LIFT.z1) / 2);
    this.interactable(panel, { prompt: 'Take the elevator down', distance: 2.8, once: true, onInteract: () => this.#takeLift() });
  }

  /** Puddles, rubble, papers, cables. */
  #dressing() {
    const r = rng(7);
    const { water, wall, paper, cable } = this.mats;
    const add = (geo, mat) => {
      const m = new THREE.Mesh(geo, mat);
      this.root.add(m);
      return m;
    };
    add(puddleGeometry([
      { x: 0.4, z: -4.5, r: 0.5 }, { x: -0.6, z: -12, r: 0.7 }, { x: 0.3, z: -23, r: 0.6 }, { x: -0.2, z: -29.5, r: 0.45 },
      { x: -6, z: -3.5, r: 0.8 }, { x: 4.5, z: -21, r: 0.5 }, { x: -2.2, z: -40, r: 1.1 }, { x: 2.5, z: -50, r: 0.9 },
      { x: -1.4, z: -60, r: 1.2 }, { x: 0.8, z: -63.5, r: 0.6 },
    ], r), water);
    add(debrisGeometry([
      { x: 1.1, z: -9, n: 10, spread: 0.4, slab: true }, { x: -1.0, z: -26, n: 12, spread: 0.45 }, { x: -9.5, z: -9.5, n: 8 },
      { x: 10.6, z: -22.2, n: 9, spread: 0.5, slab: true }, { x: -7.2, z: -36, n: 14, spread: 0.6, slab: true },
      { x: -7.3, z: -62, n: 10, spread: 0.5 }, { x: 0.9, z: -31.5, n: 6, spread: 0.3 },
    ], r), wall);
    add(paperGeometry([
      { x: -0.3, z: -14, n: 5 }, { x: 6, z: -17, n: 6, spread: 1.0 }, { x: -3.5, z: -3.2, n: 3 }, { x: 0.4, z: -33, n: 4 },
      { x: -2.5, z: -46, n: 4, spread: 1.2 },
    ], r), paper);
    add(cableGeometry([
      [-0.9, 2.95, -7.5, 0.8, 2.95, -10.5, 0.9], [0.9, 2.95, -19, -0.6, 2.95, -22, 1.4], [-0.7, 2.95, -27, 0.9, 2.95, -29.5, 0.7],
      [-3, 5.6, -41, 2.6, 5.6, -47, 2.2], [3.5, 5.6, -50, -2.0, 5.6, -55, 2.8], [-6, 2.95, -5, -3, 2.95, -8.5, 0.8],
      [4, 2.95, -13, 8, 2.95, -15, 0.6],
    ]), cable);
    this.#instances('cable_bundle', [
      { x: -1.05, z: -20.5, rotY: 1.2, size: 0.7 }, { x: 6.6, z: -64.5, rotY: 0.4, size: 0.9 }, { x: -6.5, z: -47.5, rotY: 2.0, size: 1.0 },
    ], { collide: false });
    this.#sign(CW - 0.03, 1.7, -9, -Math.PI / 2, 0.5);
    this.#sign(-CW + 0.03, 1.7, -24, Math.PI / 2, 0.5);
  }

  /** Exactly three small point lights (no shadows): two in the corridor, one in the generator room. */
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
      mk(0, 2.6, -3.5, 0xff2a18, 2.4, 9),
      mk(0, 2.6, -20, 0xff2a18, 2.4, 9),
      mk((GEN.x0 + GEN.x1) / 2 + 1, 2.5, GEN.z1 + 2, 0xff3a1e, 1.6, 8),
    ];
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
    for (let i = 0; i < 2 - this.echoesKilled; i++) this.#spawnCorridorEcho(i);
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
      [new THREE.Vector3(0, 0, -30), new THREE.Vector3(0.3, 0, -10)],
      [new THREE.Vector3(-0.2, 0, -14), new THREE.Vector3(0, 0, -31)],
    ];
    const start = [new THREE.Vector3(0, 0, -31), new THREE.Vector3(0, 0, -25)][i];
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
    this.#openDoor();
  }

  #openDoor(instant = false) {
    const g = this.game;
    if (this.doorOpen) return;
    this.doorOpen = true;
    this.doorT = instant ? 1 : 0;
    this.readerMat.color.setRGB(0.2, 2.6, 0.6);
    this.physics.world.removeCollider(this.secDoorCollider, false);
    g.interaction.unregister(this.readerEntry);
    g.interaction.unregister(this.doorEntry);
    if (!this.listenerDead) {
      this.listener = g.enemies.spawnListener({
        position: new THREE.Vector3(0, 0, -47), yaw: Math.PI,
        route: [new THREE.Vector3(0, 0, -41.5), new THREE.Vector3(1.4, 0, -49), new THREE.Vector3(0, 0, -56), new THREE.Vector3(-1.4, 0, -49)],
      });
    }
    if (instant) return;
    g.mark('door_open');
    g.audio.staticBurst(0.6, 0.15, 500);
    // the door forces the story forward if the note/card order was skipped
    if (this.stage !== 'hall' && this.stage !== 'heart') {
      for (const id of ['restore-power', 'search-lab', 'the-lost']) g.objectives.complete(id);
      g.objectives.set('her-voice', 'Get past the containment hall', 'HER VOICE');
      this.stage = 'hall';
    }
    this.#after(1.2, () => g.dialogue.play('fa_mara_05'));
    this.#after(1.4, () => {
      g.ui.setHint('[C] CROUCH — MOVE SLOWLY, IT HEARS YOU');
      this.#after(7, () => g.ui.setHint(null));
    });
  }

  #takeLift() {
    const g = this.game;
    g.mark('elevator');
    g.objectives.complete('her-voice');
    g.objectives.complete('the-heart');
    g.audio.beep(660, 0.2, 0.1);
    g.scenes.load('reactor');
  }

  /** Scanner points the way: the next door towards the current goal. */
  #guidePoint() {
    const p = this.game.player.position;
    const inGen = p.x < -CW && p.z < GEN.z0 && p.z > GEN.z1;
    const inLab = p.x > CW && p.z < LAB.z0 && p.z > LAB.z1;
    const inHall = p.z < CORRIDOR_END;
    const goal = this.stage === 'power' ? 'gen' : this.stage === 'lab' || this.stage === 'lost' ? (this.stage === 'lost' && this.card ? 'door' : 'lab') : 'lift';
    if (goal === 'gen') return inGen ? _guide.copy(this.consolePos) : _guide.set(-CW, 1.2, GEN.door);
    if (goal === 'lab') return inLab ? _guide.set(this.lostPos.x, 1.2, -16) : _guide.set(CW, 1.2, LAB.door);
    if (inGen) return _guide.set(-CW, 1.2, GEN.door);
    if (inLab) return _guide.set(CW, 1.2, LAB.door);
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
    if (!this.flags.genRoom && p.x < -CW - 0.6 && p.z < GEN.z0 && p.z > GEN.z1 && !this.power) {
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
      this.secDoor.position.x = this.secDoorX + 2.5 * smooth(this.doorT);
    }

    // lights: red emergency until the power returns, then the panels stutter on
    const t = this.time;
    const red = 0.85 + 0.15 * Math.sin(t * 1.7);
    if (!this.power) {
      this.mats.red.emissiveIntensity = 1.6 * red;
      this.lights[0].intensity = this.lights[0].userData.base * red;
      this.lights[1].intensity = this.lights[1].userData.base * red;
    } else {
      this.powerT += dt;
      const k = this.powerT;
      const on = k > 2.4 ? 1 : Math.sin(k * 41) * Math.sin(k * 13.7) > 0.2 - k * 0.25 ? 1 : 0.05;
      const flick = Math.sin(t * 23) * Math.sin(t * 7.3) > 0.97 ? 0.4 : 1; // one bad tube
      this.mats.panel.emissiveIntensity = 2.0 * on * flick;
      this.mats.red.emissiveIntensity = 0.5;
      for (const [i, l] of this.lights.entries()) {
        l.color.setHex(i === 2 ? 0xffd9a8 : 0xdfe8ff);
        l.intensity = (i === 2 ? 3.2 : 5.5) * on * (i === 1 ? flick : 1);
        l.distance = 11;
      }
    }
    this.screenMat.color.setRGB(0.2, 0.9 + Math.sin(t * 9) * 0.2, 1.6);
    this.mats.cyan.emissiveIntensity = 0.75 + Math.sin(t * 2.2) * 0.15;
    this.leakMat.color.setRGB(0.3 + Math.sin(t * 0.8) * 0.04, 0.45, 0.85);
    this.holo?.update(t, THREE.MathUtils.clamp(1 - (lostD - 1.5) / 3, 0, 1));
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
/** Height of the first surface of `object` straight below (x, 3, z), or fallback. */
function surfaceY(object, x, z, fallback) {
  _ray.set(new THREE.Vector3(x, 3, z), new THREE.Vector3(0, -1, 0));
  const hit = _ray.intersectObject(object, true)[0];
  return hit ? hit.point.y : fallback;
}

function smooth(k) {
  return k * k * (3 - 2 * k);
}
