import * as THREE from 'three';
import { BaseScene } from './BaseScene.js';
import { events } from '../core/EventBus.js';
import { assets } from '../core/assets.js';
import { normalizeObject } from '../core/normalize.js';
import { Echo } from '../enemies/Echo.js';
import { Boss } from '../enemies/Boss.js';
import { FrequencyPuzzle } from '../ui/FrequencyPuzzle.js';
import { DocumentReader } from '../ui/DocumentReader.js';
import { FOREST_MARKINGS } from '../data/signals.js';
import { fitGLB, instancedFromGLB, mergeStatic, buildRechargeCell } from './forest/props.js';
import { rng, buildHologram, characterHologramMaterials, cableGeometry, debrisGeometry, paperTexture } from './facility/dressing.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { fixClipUnits } from '../enemies/Echo.js';
import { coreMaterial, beamMaterial, barrierMaterial, buildFragments } from './reactor/fx.js';
import { lightConeMaterial, uiAtlasTexture, framedScreen, recessedStrip, floorGroove, offsetUV, cyl, part, boxGeo } from './facility/kit.js';

const _objT = new THREE.Vector3(); // objectiveTarget scratch

// --- layout (metres): a round chamber, the core hangs over a pit, a bridge leads to it -----
const R = 15; // wall radius
const H = 16; // ceiling
const PIT = 6.5; // pit radius (railing just inside)
const PLAT = 2.4; // central platform radius
const BRIDGE_W = 2.2;
const CORE_Y = 5.6; // energy sphere centre
const NODE_R = 9.4; // node consoles
const freqOf = (where) => Number(FOREST_MARKINGS.find((m) => m.where === where).label);
/** The three nodes (angle 0 = +z, the entrance side). Keys: where the player learnt the number. */
const NODES = [
  { id: 'A', angle: -60, target: freqOf('rock'), gain: 0.6, start: 121.4, startGain: 0.3, key: 'KEY: SURVEY MARK (STONE)' },
  { id: 'B', angle: 180, target: freqOf('tree'), gain: 0.82, start: 101.7, startGain: 0.45, key: 'KEY: SURVEY MARK (TREE)' },
  { id: 'C', angle: 60, target: 61.2, gain: 0.5, start: 96.3, startGain: 0.2, key: 'KEY: MAINTENANCE TAG' },
];
const WAVE = { pauseDist: 3 }; // node waves: encounters.js reactor_nodes (one small wave)
const SPAWNS = [100, 145, 215, 260, 320, 40, 70, 125, 170, 190, 235, 290, 340].map((a, i) => polar(a, i < 6 ? R - 2 : 10.6));
const RING_R = (PIT + R) / 2 + 0.2; // boss path: the middle of the walkway round the pit

function polar(deg, r, y = 0) {
  const a = THREE.MathUtils.degToRad(deg);
  return new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r);
}

/**
 * Scene 3 — THE HEART OF THE SIGNAL.
 * Round reactor chamber: reactor_core_ext.glb hangs over a pit (animated energy shader, bloom,
 * slow rings), suspended machinery, red warning lights, metal platforms, floating memory fragments.
 * Finale: THE HEART — tune nodes A (88.6, forest stone), B (147.3, forest tree), C (61.2, doc_05)
 * with the FrequencyPuzzle while Echoes come in waves (max 2 alive, 6 total; tuning pauses when one
 * is within 3 m). Each tuned node beams into the core. Then Mara's hologram appears on the core
 * platform → THE LAST FREQUENCY → final choice (EndingSystem) → ending A or B.
 * Endings drive this scene through playEnding(id) + cinematicCamera(id).
 */
export class ReactorScene extends BaseScene {
  constructor(game) {
    super(game);
    this.spawn = { position: new THREE.Vector3(0, 0, R - 2.6), yaw: 0 };
    this.env = {
      fogColor: 0x03060a, fogDensity: 0.028, moonIntensity: 0, sky: false,
      hemiIntensity: 0.16, hemiSky: 0x2a3e55, hemiGround: 0x080404, exposure: 1.05,
    };
    this.surface = 'metal';
    this.ambience = 'reactor_drone';
    this.offs = [];
    this.timers = [];
    this.static = new THREE.Group();
    this.static.name = 'reactor-static';
    this.root.add(this.static);
    this.stage = 'boss'; // boss → nodes → choice
    this.boss = null;
    this.alarm = 0; // 0..1 red arena lights (boss phase 2+)
    this.tuned = [false, false, false];
    this.progress = [null, null, null]; // dial position per node (resumes where the player left it)
    this.engaged = false; // waves start when a node is first opened
    this.spawned = 0;
    this.killed = 0;
    this.waveT = 0;
    this.echoes = [];
    this.flags = {};
    this.ending = null;
  }

  async load() {
    const l = this.game.loader;
    const maraPath = assets.has('assets/models/mara.glb') ? 'assets/models/mara.glb' : null;
    // 13G: machinery_hanging + cable_bundle (melted / claw-like Tripo meshes) replaced by procedural units
    const [core, panel, sign, mara, wall, floor] = await Promise.all([
      l.tryGLB('assets/models/reactor_core_ext.glb'),
      l.tryGLB('assets/models/control_panel.glb'),
      l.tryGLB('assets/models/warning_sign.glb'),
      maraPath ? l.tryGLB(maraPath) : null,
      l.pbrMaterial('reactor_wall', { color: 0x3a3f44, roughness: 0.6, metalness: 0.6 }, [1, 1]),
      l.pbrMaterial('reactor_floor', { color: 0x222629, roughness: 0.55, metalness: 0.7 }, [1, 1]),
      Echo.preload(l),
      Boss.preload(l),
    ]);
    this.glbs = { core, panel, sign, mara };
    wall.userData.tileM = 2.5;
    wall.color.multiplyScalar(0.55);
    floor.userData.tileM = 1.5;
    this.mats = {
      wall, floor,
      dark: new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.45, metalness: 0.85 }),
      steel: new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.4, metalness: 0.9 }),
      red: new THREE.MeshStandardMaterial({ color: 0x140303, emissive: 0xff2414, emissiveIntensity: 2.2 }),
      cyan: new THREE.MeshStandardMaterial({ color: 0x02080a, emissive: 0x4fd8ff, emissiveIntensity: 1.6 }),
      screen: new THREE.MeshStandardMaterial({ color: 0x03070a, emissive: 0x58c8ff, emissiveIntensity: 1.1 }),
      cable: new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.6 }),
      hazard: new THREE.MeshStandardMaterial({ color: 0x5a4610, roughness: 0.8, metalness: 0.2 }),
      // recessed light strips: thin emissive cores in dark channels
      stripRed: new THREE.MeshStandardMaterial({ color: 0x140303, emissive: 0xff2010, emissiveIntensity: 0.75 }),
      channel: new THREE.MeshStandardMaterial({ color: 0x0d0f11, roughness: 0.5, metalness: 0.8 }),
      bezel: new THREE.MeshStandardMaterial({ color: 0x1b1f24, roughness: 0.45, metalness: 0.85 }),
      holo: new THREE.MeshBasicMaterial({ map: uiAtlasTexture(7), color: new THREE.Color(0.9, 1.0, 1.1) }),
      led: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 1.2, 0.5) }),
    };
    this.#shell();
    this.#pit();
    this.#core();
    this.#nodes();
    this.#machinery();
    this.#dressing();
    this.#mara();
    this.#lights();
    mergeStatic(this.static);
  }

  /** Box into the merged static group. */
  #b(size, pos, mat, opts = {}) {
    return this.box(size, pos, mat, { cast: false, receive: false, parent: this.static, ...opts });
  }

  // --- build -------------------------------------------------------------------------

  #shell() {
    const { wall, floor, dark, steel, hazard } = this.mats;
    // walkway floor (ring) + one big floor collider (the pit is fenced off)
    const ringGeo = new THREE.RingGeometry(PIT, R + 0.3, 72, 1).rotateX(-Math.PI / 2);
    const uv = ringGeo.attributes.uv;
    const pos = ringGeo.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 1.5, pos.getZ(i) / 1.5); // 1.5 m tiles
    const ring = new THREE.Mesh(ringGeo, floor);
    this.static.add(ring);
    this.wall([2 * R + 2, 0.2, 2 * R + 2], [0, -0.1, 0]);
    // round wall: segments + pillars + two gantry rings, ceiling
    const SEG = 28;
    const segW = ((2 * Math.PI * R) / SEG) * 1.03;
    for (let i = 0; i < SEG; i++) {
      const a = (i / SEG) * Math.PI * 2;
      const p = polar(THREE.MathUtils.radToDeg(a), R + 0.2);
      const seg = this.#b([segW, H, 0.4], [p.x, H / 2, p.z], wall, { rotY: a, collider: false });
      offsetUV(seg.geometry, (i * 0.37) % 1, (i * 0.61) % 1); // no two segments tile the same
      // wall detail: inset panels with a lit seam, vertical pipe pairs, conduit boxes
      const d = polar(THREE.MathUtils.radToDeg(a), R - 0.05);
      if (i % 3 === 0) {
        for (const off of [-0.45, 0.45]) {
          const t = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)).multiplyScalar(off);
          const pp = polar(THREE.MathUtils.radToDeg(a), R - 0.2);
          part(this.static, cyl(off > 0 ? 0.11 : 0.08, H - 0.4, 'y', 12), steel, [pp.x + t.x, H / 2, pp.z + t.z]);
          for (const y of [1.6, 4.4, 8.4]) part(this.static, cyl((off > 0 ? 0.11 : 0.08) + 0.03, 0.08, 'y', 12), dark, [pp.x + t.x, y, pp.z + t.z]);
        }
      } else if (i % 3 === 1) {
        this.#b([segW * 0.62, 2.3, 0.06], [d.x, 3.1, d.z], dark, { rotY: a, collider: false });
        this.#b([segW * 0.5, 0.9, 0.08], [d.x, 7.6 + (i % 2) * 0.8, d.z], dark, { rotY: a, collider: false });
      } else {
        this.#b([0.5, 0.7, 0.18], [d.x, 1.6, d.z], dark, { rotY: a, collider: false });
        this.#b([0.08, H - 2.0, 0.1], [d.x, (H + 2.0) / 2, d.z], steel, { rotY: a, collider: false });
      }
      if (i % 2 === 0) {
        const q = polar(THREE.MathUtils.radToDeg(a), R - 0.25);
        this.#b([0.6, H, 0.5], [q.x, H / 2, q.z], dark, { rotY: a, collider: false });
      }
      for (const y of [5.2, 10.4]) {
        const g = polar(THREE.MathUtils.radToDeg(a), R - 0.55);
        this.#b([segW, 0.35, 0.8], [g.x, y, g.z], steel, { rotY: a, collider: false });
      }
      // red warning light recessed in a groove low on the wall, hazard band at the floor
      const s = polar(THREE.MathUtils.radToDeg(a), R - 0.02);
      recessedStrip(this.static, { channel: this.mats.channel, light: this.mats.stripRed }, segW * 0.9, [s.x, 0.9, s.z], a + Math.PI, { h: 0.08, depth: 0.08, core: 0.018 });
      this.#b([segW, 0.25, 0.06], [s.x, 0.12, s.z], hazard, { rotY: a, collider: false });
    }
    // wall collider ring
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * 360;
      const p = polar(a, R - 0.1);
      this.physics.addBox(p, new THREE.Vector3(((2 * Math.PI * R) / 20) * 1.1, H, 0.6), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(a)));
    }
    const ceil = new THREE.Mesh(new THREE.CircleGeometry(R + 0.5, 48).rotateX(Math.PI / 2), dark);
    ceil.position.y = H;
    this.static.add(ceil);
    for (const r of [5, 9.5, 13]) {
      const t = new THREE.Mesh(new THREE.TorusGeometry(r, 0.22, 6, 64).rotateX(Math.PI / 2), steel);
      t.position.y = H - 0.6;
      this.static.add(t);
    }
    // radial ceiling beams
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const p = polar(THREE.MathUtils.radToDeg(a), (R + 3) / 2);
      this.#b([0.4, 0.5, R - 3], [p.x, H - 0.8, p.z], steel, { rotY: a, collider: false });
    }
    // elevator alcove behind the spawn
    const z = R - 0.3;
    for (const s of [-1, 1]) this.#b([0.3, 3.2, 1.2], [s * 1.25, 1.6, z], steel);
    this.#b([2.8, 0.4, 1.2], [0, 3.3, z], steel, { collider: false });
    this.#b([2.2, 0.05, 0.05], [0, 3.05, z - 0.62], this.mats.cyan, { collider: false });
    this.#b([2.2, 3.0, 0.1], [0, 1.5, z + 0.45], dark);
  }

  /** Pit (glowing depth), its railing, the bridge and the core platform. */
  #pit() {
    const { dark, steel, cyan, hazard } = this.mats;
    // pit walls going down + a deep glow at the bottom
    const pitWall = new THREE.Mesh(new THREE.CylinderGeometry(PIT, PIT, 18, 48, 1, true), dark);
    pitWall.material = dark.clone();
    pitWall.material.side = THREE.BackSide;
    pitWall.position.y = -9;
    this.static.add(pitWall);
    const glow = new THREE.Mesh(new THREE.CircleGeometry(PIT, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.08, 0.35, 0.7), fog: false }));
    glow.position.y = -17.5;
    this.root.add(glow);
    this.pitGlow = glow;
    // edge trim: cyan strip + hazard band
    const trim = new THREE.Mesh(new THREE.TorusGeometry(PIT + 0.05, 0.04, 4, 72).rotateX(Math.PI / 2), cyan);
    trim.position.y = 0.03;
    this.static.add(trim);
    const band = new THREE.Mesh(new THREE.RingGeometry(PIT, PIT + 0.35, 72).rotateX(-Math.PI / 2), hazard);
    band.position.y = 0.012;
    this.static.add(band);
    // railing around the pit, open where the bridge starts (angle 0)
    const gap = THREE.MathUtils.radToDeg(Math.asin(BRIDGE_W / 2 / PIT)) + 1;
    const N = 36;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * 360 - 180 + 5;
      if (Math.abs(a) < gap + 4) continue;
      const p = polar(a, PIT - 0.15);
      this.#b([0.07, 1.05, 0.07], [p.x, 0.52, p.z], steel, { collider: false });
      const q = polar(a + 5, PIT - 0.15);
      const len = (2 * Math.PI * (PIT - 0.15)) / N;
      this.#b([len, 0.06, 0.06], [q.x, 1.05, q.z], steel, { rotY: THREE.MathUtils.degToRad(a + 5), collider: false });
      this.#b([len, 0.04, 0.04], [q.x, 0.55, q.z], steel, { rotY: THREE.MathUtils.degToRad(a + 5), collider: false });
      this.physics.addBox(q, new THREE.Vector3(len * 1.05, 2.2, 0.3), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(a + 5)));
    }
    // bridge (+z) and the core platform
    const bl = PIT - PLAT + 0.3;
    this.#b([BRIDGE_W, 0.25, bl], [0, -0.125, PLAT + bl / 2 - 0.15], steel, { collider: false });
    for (const s of [-1, 1]) {
      this.#b([0.06, 0.06, bl], [s * (BRIDGE_W / 2 - 0.05), 1.05, PLAT + bl / 2 - 0.15], steel, { collider: false });
      this.#b([0.05, 0.05, bl], [s * (BRIDGE_W / 2 - 0.05), 0.5, PLAT + bl / 2 - 0.15], steel, { collider: false });
      this.#b([0.04, 0.04, bl], [s * (BRIDGE_W / 2 - 0.02), 0.02, PLAT + bl / 2 - 0.15], cyan, { collider: false });
      this.wall([0.3, 2.2, bl], [s * (BRIDGE_W / 2 + 0.1), 1.1, PLAT + bl / 2 - 0.15]);
    }
    const plat = new THREE.Mesh(new THREE.CylinderGeometry(PLAT, PLAT * 0.85, 0.5, 40), steel);
    plat.position.y = -0.25;
    this.static.add(plat);
    const pt = new THREE.Mesh(new THREE.TorusGeometry(PLAT - 0.1, 0.035, 4, 48).rotateX(Math.PI / 2), cyan);
    pt.position.y = 0.02;
    this.static.add(pt);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * 360 + 11.25;
      if (Math.abs(((a + 180) % 360) - 180) < 30) continue; // bridge side open
      const p = polar(a, PLAT - 0.12);
      this.#b([0.06, 1.0, 0.06], [p.x, 0.5, p.z], steel, { collider: false });
      const len = (2 * Math.PI * PLAT) / 16;
      this.physics.addBox(p, new THREE.Vector3(len * 1.1, 2.2, 0.3), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(a)));
    }
    const top = new THREE.Mesh(new THREE.TorusGeometry(PLAT - 0.12, 0.03, 4, 48, Math.PI * 2 - 1.05).rotateX(Math.PI / 2), steel);
    top.rotation.y = Math.PI / 2 + 0.52;
    top.position.y = 1.0;
    this.static.add(top);
    // energy barrier across the bridge until the three nodes are tuned
    this.barrierMat = barrierMaterial();
    this.barrier = new THREE.Mesh(new THREE.PlaneGeometry(BRIDGE_W, 2.6), this.barrierMat);
    this.barrier.position.set(0, 1.3, PIT + 0.15);
    this.barrier.renderOrder = 3;
    this.root.add(this.barrier);
    this.barrierCollider = this.physics.addBox(new THREE.Vector3(0, 1.3, PIT + 0.15), new THREE.Vector3(BRIDGE_W, 2.6, 0.3));
  }

  /** reactor_core_ext.glb + energy sphere, rings, vertical column, core light. */
  #core() {
    const g = new THREE.Group();
    g.position.y = CORE_Y;
    this.root.add(g);
    this.coreGroup = g;
    const gl = this.glbs.core;
    if (gl) {
      const model = gl.scene.clone(true);
      model.traverse((o) => {
        if (!o.isMesh) return;
        o.material = o.material.clone();
        o.material.color.multiplyScalar(0.7);
        o.castShadow = o.receiveShadow = false;
      });
      // centre on the bulb between the two clamps, scale the holder to ~6 m tall
      const bb = new THREE.Box3().setFromObject(model);
      let bulb = null;
      model.traverse((o) => o.isMesh && /bulb/i.test(o.material.name) && (bulb = o));
      const c = bulb ? new THREE.Box3().setFromObject(bulb).getCenter(new THREE.Vector3()) : bb.getCenter(new THREE.Vector3());
      const k = 6.2 / (bb.max.y - bb.min.y);
      const wrap = new THREE.Group();
      model.position.sub(c);
      wrap.add(model);
      wrap.scale.setScalar(k);
      g.add(wrap);
      this.coreModel = wrap;
    }
    this.coreMat = coreMaterial();
    this.sphere = new THREE.Mesh(new THREE.SphereGeometry(1.0, 40, 24), this.coreMat);
    g.add(this.sphere);
    this.halo = new THREE.Mesh(new THREE.SphereGeometry(1.55, 32, 16), coreMaterial({ halo: true }));
    g.add(this.halo);
    this.rings = [2.1, 2.7, 3.3].map((r, i) => {
      const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.045 + i * 0.01, 6, 120), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.7, 1.7, 3.2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.rotation.set(Math.PI / 2 + (i - 1) * 0.45, i * 0.9, 0);
      m.userData.spin = new THREE.Vector3(0.11 + i * 0.05, 0.21 - i * 0.04, 0.07 * (i - 1));
      g.add(m);
      return m;
    });
    this.columnMat = beamMaterial({ color: new THREE.Color(0.35, 0.8, 1.6), speed: 0.6, alpha: 0.55 });
    // the column runs from the core up to the ceiling (the platform below stays clear for Mara)
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, H - CORE_Y, 16, 1, true), this.columnMat);
    col.position.y = (H - CORE_Y) / 2;
    g.add(col);
    this.coreLight = new THREE.PointLight(0x7fd4ff, 55, 34, 1.4);
    this.coreLight.castShadow = false;
    g.add(this.coreLight);
    this.physics.addCylinder(new THREE.Vector3(0, CORE_Y, 0), 1.3, 3); // nothing walks through the core
  }

  /** Node consoles (control_panel.glb), emitter pylons with crystal tips, beams into the core. */
  #nodes() {
    const { steel, dark, cyan } = this.mats;
    const panel = this.glbs.panel;
    this.nodes = NODES.map((n, i) => {
      const yaw = THREE.MathUtils.degToRad(n.angle);
      const p = polar(n.angle, NODE_R);
      // console faces outwards (the player stands with the wall behind, looking at the core)
      let obj;
      if (panel) {
        obj = fitGLB(panel, { height: 1 }, 1.3);
        obj.rotation.y = yaw - Math.PI / 2; // Tripo props face +X
        obj.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = false));
      } else {
        obj = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.2, 0.7).translate(0, 0.6, 0), dark);
        obj.rotation.y = yaw;
      }
      obj.position.copy(p);
      this.root.add(obj);
      this.physics.addBox(new THREE.Vector3(p.x, 0.6, p.z), new THREE.Vector3(1.7, 1.2, 0.8), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
      // base plate + label light
      const plate = polar(n.angle, NODE_R + 0.5);
      this.#b([3.2, 0.06, 2.6], [plate.x, 0.03, plate.z], steel, { rotY: yaw, collider: false });
      // pylon on the core side with a crystal tip; the beam leaves from the tip
      const py = polar(n.angle, NODE_R - 1.25);
      this.#b([0.35, 3.0, 0.35], [py.x, 1.5, py.z], dark, { rotY: yaw });
      for (const y of [0.6, 1.4, 2.2]) this.#b([0.5, 0.08, 0.5], [py.x, y, py.z], steel, { rotY: yaw, collider: false });
      // emitter head: a dark collar with a small glowing lens (not a floating diamond)
      const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 0.04, 0.02) });
      part(this.static, cyl(0.2, 0.16, 'y', 16), dark, [py.x, 3.08, py.z]);
      part(this.static, cyl(0.13, 0.08, 'y', 16), steel, [py.x, 3.2, py.z]);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), lampMat);
      tip.position.set(py.x, 3.3, py.z);
      this.root.add(tip);
      const from = tip.position.clone();
      const to = new THREE.Vector3(0, CORE_Y, 0);
      const len = from.distanceTo(to);
      const beamMat = beamMaterial({ color: new THREE.Color(1.0, 2.4, 4.8), speed: 2.2, alpha: 0 });
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 1, 12, 1, true).translate(0, 0.5, 0).rotateX(Math.PI / 2), beamMat);
      beam.position.copy(from);
      beam.lookAt(to);
      beam.scale.set(1, 1, 0.001);
      beam.visible = false;
      this.root.add(beam);
      // interact proxy over the console
      const proxy = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.3, 0.9).translate(0, 0.65, 0), new THREE.MeshBasicMaterial({ visible: false }));
      proxy.position.copy(p);
      proxy.rotation.y = yaw;
      this.root.add(proxy);
      const entry = this.interactable(proxy, { prompt: `Tune node ${n.id}`, distance: 2.8, onInteract: () => this.#openNode(i) });
      // a red light strip on the plate edge
      const strip = polar(n.angle, NODE_R + 1.78);
      floorGroove(this.static, { channel: this.mats.channel, light: this.mats.stripRed }, 3.0, [strip.x, 0.06, strip.z], yaw);
      void cyan;
      return { ...n, pos: p, stand: polar(n.angle, NODE_R + 1.05), tip, lampMat, beam, beamMat, beamLen: len, beamT: 0, entry, obj };
    });
  }

  /** Suspended machinery (procedural capacitor pods), heavy cables into the core. */
  #machinery() {
    const hang = [30, 120, 150, 240, 290, 330].map((a, i) => ({ a, r: i % 2 ? 11.5 : 10.5, top: 13.2 - (i % 3) * 0.8, size: 2.6 + (i % 3) * 0.4 }));
    const { steel, dark, cyan } = this.mats;
    for (const h of hang) {
      // a ribbed drum on a yoke: clean silhouette, a cold status band, a hazard collar
      const g = new THREE.Group();
      g.position.copy(polar(h.a, h.r, h.top));
      g.rotation.y = THREE.MathUtils.degToRad(h.a);
      const L = h.size * 0.62;
      const r = 0.42 + (h.size - 2.6) * 0.15;
      part(g, boxGeo([1.3, 0.12, 0.3], 1), dark, [0, -0.06, 0]); // yoke
      for (const sx of [-1, 1]) part(g, boxGeo([0.08, 0.5, 0.2], 1), dark, [sx * 0.6, -0.3, 0]);
      part(g, cyl(r, L, 'y', 20, 1.5), steel, [0, -0.55 - L / 2, 0]);
      for (let k = 0; k < 4; k++) part(g, cyl(r + 0.04, 0.06, 'y', 20), dark, [0, -0.62 - k * (L / 3.2), 0]);
      part(g, cyl(r + 0.015, 0.05, 'y', 20), cyan, [0, -0.55 - L * 0.55, 0]);
      part(g, cyl(r * 0.7, 0.18, 'y', 16), dark, [0, -0.55 - L - 0.09, 0]);
      part(g, cyl(r * 0.35, 0.3, 'y', 12), this.mats.hazard, [0, -0.55 - L - 0.33, 0]);
      this.static.add(g);
    }
    const spans = hang.map((h) => {
      const p = polar(h.a, h.r);
      return [p.x, H - 0.4, p.z, p.x + 0.01, h.top, p.z, 0.02];
    });
    // feed cables: from the upper gantry ring down to the core clamps
    for (const a of [15, 75, 135, 195, 255, 315]) {
      const p = polar(a, R - 0.8);
      const q = polar(a + 8, 1.9);
      spans.push([p.x, 10.2, p.z, q.x, CORE_Y + 2.6, q.z, 2.4]);
    }
    for (const a of [45, 165, 285]) {
      const p = polar(a, R - 0.8);
      const q = polar(a - 6, 1.6);
      spans.push([p.x, 5.0, p.z, q.x, CORE_Y - 2.4, q.z, 1.8]);
    }
    const cables = new THREE.Mesh(cableGeometry(spans), this.mats.cable);
    this.root.add(cables);
  }

  /** Warning lights, wall screens, signs, debris, doc_05, recharge cells, memory fragments. */
  #dressing() {
    const r = rng(23);
    const { dark } = this.mats;
    // rotating red warning beacons on the wall
    this.beacons = [];
    for (const a of [90, 180, 270, 0]) {
      const p = polar(a + 22, R - 0.45, 7.6);
      const housing = this.#b([0.5, 0.3, 0.3], [p.x, p.y, p.z], dark, { rotY: THREE.MathUtils.degToRad(a + 22), collider: false });
      void housing;
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), this.beaconMat ??= new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.12, 0.06) }));
      lamp.position.copy(p).add(new THREE.Vector3(0, 0.25, 0));
      this.root.add(lamp);
      // soft volumetric fake: additive, fades at the rim and the far end, no depth write
      const cone = new THREE.Mesh(new THREE.ConeGeometry(1.2, 4.5, 24, 1, true).translate(0, -2.25, 0).rotateX(Math.PI / 2), this.coneMat ??= lightConeMaterial(new THREE.Color(1, 0.1, 0.04), 0.28));
      cone.renderOrder = 5;
      cone.position.copy(lamp.position);
      this.root.add(cone);
      this.beacons.push(cone);
    }
    // wall screens: bezel + lip + UI glass (holo atlas) + status LED, merged into the static group
    for (let i = 0; i < 10; i++) {
      const a = i * 36 + 18;
      if (Math.abs(((a + 180) % 360) - 180) < 20) continue;
      const p = polar(a, R - 0.06, 2.1 + (i % 3) * 0.5);
      const w = 1.0 + (i % 2) * 0.4;
      framedScreen(this.static, { frame: this.mats.bezel, glass: this.mats.holo, led: this.mats.led }, w, w * 0.56, [p.x, p.y, p.z], THREE.MathUtils.degToRad(a) + Math.PI, i % 4);
    }
    // signs
    if (this.glbs.sign) {
      const list = [70, 170, 250, 350].map((a) => ({ position: polar(a, R - 0.1, 2.4), rotY: THREE.MathUtils.degToRad(a) + Math.PI, scale: 0.7 }));
      const group = instancedFromGLB(this.glbs.sign, list, { height: 1 }, 1);
      group.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = false));
      this.root.add(group);
    }
    // debris
    const debris = new THREE.Mesh(debrisGeometry([
      { x: 10.5, z: -6, n: 12, spread: 0.6, slab: true }, { x: -11, z: -3, n: 10, spread: 0.5 }, { x: -4, z: 11.8, n: 8, spread: 0.4, slab: true },
      { x: 6, z: 10.8, n: 7, spread: 0.4 }, { x: -6.5, z: -10.5, n: 9, spread: 0.6 },
    ], r), this.mats.wall);
    this.root.add(debris);
    // doc_05 on a crate by the entrance
    this.#b([0.9, 0.75, 0.6], [2.2, 0.375, R - 3.0], this.mats.steel);
    const doc = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.297), new THREE.MeshStandardMaterial({ map: paperTexture(), color: 0xd8d2c4, roughness: 0.9, emissive: 0x6d6a60, emissiveIntensity: 0.25, side: THREE.DoubleSide }));
    doc.rotation.set(-Math.PI / 2, 0, 0.4);
    doc.position.set(2.15, 0.76, R - 3.0);
    this.root.add(doc);
    this.docObj = doc;
    this.interactable(doc, { prompt: 'Read the maintenance tag', distance: 2.4, onInteract: () => this.game.openModal(new DocumentReader(this.game, 'doc_05')) });
    // recharge cells
    this.cells = [120, 240, 180, 0].map((a, i) => {
      const m = buildRechargeCell();
      m.position.copy(polar(a + (i === 3 ? 8 : 0), i === 3 ? R - 3.6 : R - 2.2, 0.35));
      this.root.add(m);
      return m;
    });
    // holographic memory fragments drifting around the core
    this.fragments = buildFragments(r);
    this.root.add(this.fragments.mesh);
  }

  /** Mara: hologram on the core platform (mara.glb with the hologram shader if it exists). */
  #mara() {
    const g = new THREE.Group();
    g.position.set(0, 0.05, 0);
    g.visible = false;
    this.root.add(g);
    this.maraGroup = g;
    if (this.glbs.mara) {
      this.maraHolo = this.#maraModel(g, this.glbs.mara);
      this.maraMat = this.maraHolo.material;
    } else {
      const h = buildHologram({ girl: true });
      h.mesh.scale.setScalar(1.5 / 1.72);
      g.add(h.mesh);
      this.maraHolo = h;
      this.maraMat = h.mesh.material;
    }
    const proxy = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.6, 8).translate(0, 0.8, 0), new THREE.MeshBasicMaterial({ visible: false }));
    g.add(proxy);
    this.maraEntry = this.interactable(proxy, { prompt: 'Make your choice', distance: 3.6, onInteract: () => this.#choose() });
    this.maraEntry.enabled = false;
  }

  /** The rigged mara.glb at human scale: slow Idle under the hologram look. */
  #maraModel(group, gltf) {
    fixClipUnits(gltf);
    const model = cloneSkinned(gltf.scene);
    const meshes = [];
    model.traverse((o) => o.isSkinnedMesh && meshes.push(o));
    model.updateMatrixWorld(true);
    for (const m of meshes) m.skeleton.update(); // measure the posed mesh, not stale bones
    const visual = normalizeObject(model, { height: 1 }, 1.65);
    visual.rotation.y = -Math.PI / 2; // Tripo bipeds face +X
    group.add(visual);

    const { solid, depth } = characterHologramMaterials(meshes[0]?.material.map ?? null);
    for (const m of meshes) {
      const front = m.clone(); // shares geometry and skeleton
      front.material = depth;
      m.material = solid;
      m.add(front);
      front.position.set(0, 0, 0);
      front.quaternion.identity();
      front.scale.set(1, 1, 1);
      for (const [o, order] of [[front, 1], [m, 2]]) {
        o.renderOrder = order;
        o.frustumCulled = false;
        o.castShadow = o.receiveShadow = false;
      }
    }

    const mixer = new THREE.AnimationMixer(model);
    const idle = gltf.animations.find((c) => /idle/i.test(c.name));
    if (idle) mixer.clipAction(idle).play();
    mixer.timeScale = 0.5;
    let last = null;
    return {
      material: solid,
      faceFull: true,
      update(t, near) {
        mixer.update(last === null ? 0 : Math.min(0.1, t - last));
        last = t;
        solid.uniforms.uTime.value = t;
        solid.uniforms.uNear.value = near;
        solid.uniforms.uFade.value = Math.sin(t * 2.3) * Math.sin(t * 5.1) > 0.85 ? 0.3 : 1;
      },
    };
  }

  /** Point lights: the core (inside its group) + two red warnings. No shadows. */
  #lights() {
    this.redLights = [polar(-90, R - 2, 7), polar(90, R - 2, 7)].map((p) => {
      const l = new THREE.PointLight(0xff2a14, 9, 20, 1.6);
      l.position.copy(p);
      l.castShadow = false;
      this.root.add(l);
      return l;
    });
  }

  // --- story -------------------------------------------------------------------------

  start(state) {
    const g = this.game;
    this.flashBase = g.flashlight.maxIntensity;
    g.flashlight.maxIntensity = 85;
    g.scanner.setGuide(() => this.#guidePoint());
    g.viewModel.setHidden(false);
    this.offs.push(
      events.on('enemy:dissolved', ({ enemy }) => {
        if (enemy.encounter === 'reactor_nodes') this.killed++;
        if (enemy === this.boss) this.#bossDown();
      }),
      events.on('spawn_dig', ({ encounter }) => encounter === 'reactor_nodes' && this.spawned++),
      events.on('boss:phase', ({ phase }) => this.#bossPhase(phase)),
      events.on('document:read', ({ id }) => id === 'doc_05' && g.mark('read_doc_05')),
    );
    // failsafe: the cannon comes from the Deep's armory; never start the boss without it
    if (!g.weapon.cannon.owned) g.weapon.grantCannon({ silent: true });
    if (state) {
      this.stage = state.stage === 'nodes' || state.stage === 'choice' ? state.stage : 'boss';
      this.tuned = [...(state.tuned ?? this.tuned)];
      this.progress = [...(state.progress ?? this.progress)];
      this.killed = this.spawned = state.killed ?? 0;
      this.engaged = !!state.engaged;
      this.flags = { ...(state.flags ?? {}) };
      this.tuned.forEach((t, i) => t && this.#lockNode(i, true));
      if (state.stage === 'choice') this.#converge(true);
      if (this.stage === 'boss') this.#startBoss(true);
      else this.#nodesOnline(true);
      return;
    }
    g.mark('reactor_start');
    this.#nodesOffline();
    this.#after(1.4, () => g.dialogue.play(['r_mara_06', 'r_elias_04']));
    this.bossIn = 7.5; // the Listener rises 7.5 s in, or as soon as the player walks in
  }

  // --- the boss fight ----------------------------------------------------------------

  #nodesOffline() {
    for (const n of this.nodes) n.entry.enabled = false;
  }

  /** The Listener rises out of the floor on the far side. restart: from the checkpoint. */
  #startBoss(restart = false) {
    const g = this.game;
    if (this.boss) return;
    this.stage = 'boss';
    this.bossIn = undefined;
    this.#nodesOffline();
    const at = polar(180, RING_R);
    const p = g.player.position;
    this.boss = g.enemies.add(new Boss(g, {
      position: at, yaw: Math.atan2(p.x - at.x, p.z - at.z), arena: { center: new THREE.Vector3(), ringR: RING_R, pitR: PIT },
    }));
    g.combatFx?.crack(at.clone(), null, { size: 5, life: 14 });
    g.shake(0.4);
    g.mark('boss_start');
    events.emit('boss:intro', { position: at.clone() });
    events.emit('boss:start');
    g.ui.setBoss(1);
    // emitter cells wait until after the fight (the ring pickups replace them; saves draws)
    for (const c of this.cells) (c.userData.held = c.visible), (c.visible = false);
    // cells and med canisters round the ring, they come back while the fight lasts
    for (const a of [90, 215, 300]) g.pickups.add('ammo', polar(a, R - 2.4), { respawn: 14 });
    for (const a of [150, 255]) g.pickups.add('health', polar(a, R - 2.4), { respawn: 30 });
    // checkpoint (objective:set saves): a death restarts the fight, not the scene
    g.objectives.set('heart-boss', 'Defeat THE LISTENER', 'THE HEART');
    if (!restart) {
      this.#after(2.5, () => g.dialogue.play('r_unknown_boss'));
      this.#after(5.5, () => g.dialogue.play('r_mara_boss'));
    } else this.#after(1.5, () => g.dialogue.play('r_mara_boss'));
    this.#after(6, () => {
      if (this.stage !== 'boss') return;
      g.ui.setHint('[2] RESONANCE CANNON · HOLD [LMB] · AIM FOR THE CRYSTALS · [SPACE] JUMP THE SHOCKWAVE');
      this.#after(7, () => g.ui.setHint(null));
    });
  }

  #bossPhase(phase) {
    const g = this.game;
    if (phase === 2) {
      this.alarmTarget = 1;
      g.waves.start('boss_adds');
      g.flashlight.flicker = 1.0;
    }
    if (phase === 3) this.alarmTarget = 1;
  }

  #bossDown() {
    const g = this.game;
    if (this.stage !== 'boss') return;
    this.boss = null;
    g.waves.stop('boss_adds');
    for (const e of g.enemies.list) if (!e.dead && e.state !== 'dissolve') e.hit(99);
    g.ui.setBoss(null);
    events.emit('boss:end');
    this.alarmTarget = 0;
    g.objectives.complete('heart-boss');
    this.#after(1.2, () => g.dialogue.play(['r_elias_boss', 'r_mara_07'], { onEnd: () => this.#nodesOnline() }));
    this.#after(9, () => this.stage === 'boss' && this.#nodesOnline());
  }

  /** After the boss: the nodes accept tuning. */
  #nodesOnline(instant = false) {
    const g = this.game;
    if (this.stage === 'boss') this.stage = 'nodes';
    for (const c of this.cells) if (c.userData.held) (c.visible = true), (c.userData.held = false);
    for (const n of this.nodes) n.entry.enabled = true;
    if (instant || this.flags.nodesOnline) return;
    this.flags.nodesOnline = true;
    g.objectives.set('heart-nodes', 'Tune the three nodes', 'THE HEART');
    this.#after(3, () => {
      if (this.engaged) return;
      g.ui.setHint('[E] TUNE THE NODES · THE NUMBERS ARE IN WHAT YOU SAW');
      this.#after(6, () => g.ui.setHint(null));
    });
  }

  /** Spawn points for encounters.js ('ring': the walkway, away from the entrance and the bridge). */
  spawnPoints(name) {
    if (name !== 'ring') return [];
    return SPAWNS.map((p) => ({ position: p.clone() }));
  }

  getState() {
    return { stage: this.stage, tuned: [...this.tuned], progress: [...this.progress], killed: this.killed, engaged: this.engaged, flags: { ...this.flags } };
  }

  #after(seconds, fn) {
    this.timers.push({ t: seconds, fn });
  }

  get tunedCount() {
    return this.tuned.filter(Boolean).length;
  }

  #openNode(i) {
    const g = this.game;
    const n = this.nodes[i];
    if (this.tuned[i]) {
      g.ui.toast(`NODE ${n.id} — LOCKED TO THE CORE`, 2.2);
      return;
    }
    if (this.#echoClose()) {
      g.audio.beep(240, 0.12, 0.1);
      g.ui.toast('ECHO TOO CLOSE — CAN\'T TUNE', 1.8);
      return;
    }
    if (!this.engaged) {
      this.engaged = true;
      g.mark('waves_start');
      g.waves.start('reactor_nodes');
      this.#after(2.5, () => g.dialogue.play('r_unknown_03'));
    }
    g.mark(`node_${n.id}_open`);
    const saved = this.progress[i];
    g.openModal(new FrequencyPuzzle(g, {
      id: `node_${n.id}`, title: `REACTOR NODE ${n.id}`, subtitle: `CORE LINK ${this.tunedCount + 1} / 3 · ${n.key}`,
      target: n.target, targetGain: n.gain, start: saved?.f ?? n.start, startGain: saved?.g ?? n.startGain,
      min: 40, max: 180, live: true,
      interrupt: () => this.#echoClose(),
      onClose: (solved, f, gn) => (this.progress[i] = solved ? null : { f, g: gn }),
      onSolve: () => this.#lockNode(i),
    }));
  }

  #echoClose() {
    const p = this.game.player.position;
    return this.game.enemies.list.some((e) => !e.dead && e.state !== 'dissolve' && e.feet.distanceTo(p) < WAVE.pauseDist);
  }

  /** A node locks: its beam grows into the core; after the third, the core converges. */
  #lockNode(i, instant = false) {
    const g = this.game;
    const n = this.nodes[i];
    this.tuned[i] = true;
    n.lampMat.color.setRGB(0.6, 1.8, 3.5);
    n.beam.visible = true;
    n.beamT = instant ? 1 : 0;
    n.entry.prompt = `Node ${n.id} — locked`;
    if (instant) return;
    g.mark(`node_${n.id}`);
    g.shake(0.25);
    g.audio.staticBurst(0.5, 0.2, 700);
    const k = this.tunedCount;
    g.ui.toast(`NODE ${n.id} LOCKED — ${k} / 3`, 2.6);
    if (k < 3) g.objectives.set('heart-nodes', `Tune the three nodes (${k}/3)`, 'THE HEART');
    else this.#after(1.2, () => this.#converge());
  }

  /** All three beams meet: the core surges, Echoes dissolve, the barrier drops, Mara appears. */
  #converge(instant = false) {
    const g = this.game;
    this.stage = 'choice';
    this.engaged = false;
    this.game.waves.stop('reactor_nodes');
    for (const e of this.game.enemies.list) if (!e.dead && e.state !== 'dissolve') e.hit(99);
    this.barrierOff = instant ? 1 : 0.001;
    if (this.barrierCollider) {
      this.physics.world.removeCollider(this.barrierCollider, false);
      this.barrierCollider = null;
    }
    this.maraGroup.visible = true;
    this.maraT = instant ? 1 : 0;
    if (this.flags.maraSpoke) this.maraEntry.enabled = true;
    if (instant) return;
    g.mark('converge');
    this.#after(2.2, () => g.cutscenes?.play('HEART')); // first sight of Mara (N3)
    this.surgeT = 0;
    g.shake(0.7);
    g.audio.staticBurst(1.2, 0.3, 500);
    g.effects.burst(new THREE.Vector3(0, CORE_Y, 0), { count: 160, speed: 7, life: 1.6, size: 0.09, spread: 1 });
    g.objectives.complete('heart-nodes');
    g.objectives.set('last-frequency', 'Make your choice', 'THE LAST FREQUENCY');
  }

  #choose() {
    this.game.mark('choice');
    const offer = () => this.game.endings.offerChoice();
    if (this.game.cutscenes) this.game.cutscenes.play('CHOICE').then((ok) => ok && offer());
    else offer();
  }

  /** Objective diamond target while scanning (ids: docs/STORY.md). */
  objectiveTarget(id) {
    const p = this.game.player.position;
    switch (id) {
      case 'heart-boss':
        return this.boss && !this.boss.dead ? _objT.copy(this.boss.feet).setY(this.boss.feet.y + 2) : null;
      case 'heart-nodes': {
        const open = this.nodes.filter((n, i) => !this.tuned[i]).sort((a, b) => a.pos.distanceTo(p) - b.pos.distanceTo(p))[0];
        return open ? _objT.copy(open.pos).setY(1.1) : null;
      }
      case 'last-frequency':
        return this.maraGroup ? this.maraGroup.getWorldPosition(_objT).setY(1.2) : null;
      default:
        return null;
    }
  }

  #guidePoint() {
    if (this.boss && !this.boss.dead) return this.boss.feet.clone().setY(2);
    if (this.stage === 'choice') return this.maraGroup.position.clone().setY(1.2);
    const p = this.game.player.position;
    const open = this.nodes.filter((n, i) => !this.tuned[i]).sort((a, b) => a.pos.distanceTo(p) - b.pos.distanceTo(p))[0];
    return open ? open.pos.clone().setY(1.1) : new THREE.Vector3(0, 1.2, 0);
  }

  /**
   * N2: camera points for the HEART and CHOICE cutscenes (src/data/cutscenes.js). Mara stands on the
   * core platform at the centre; the bridge runs out to the entrance side (+z).
   */
  cutsceneAnchor(id) {
    const v = (x, y, z) => new THREE.Vector3(x, y, z);
    const m = this.maraGroup?.position ?? v(0, 0, 0);
    const head = v(m.x, 1.45, m.z);
    const core = this.sphere?.getWorldPosition(v(0, 0, 0)) ?? v(0, CORE_Y, 0);
    const p = this.game.player.position;
    switch (id) {
      case 'reactor.entry': return { position: v(0.6, 1.65, R - 2.2), target: core };
      case 'reactor.mara_wide': return { position: v(m.x + 1.9, 2.9, m.z + PIT + 0.8), target: head.clone().setY(1.9) };
      case 'reactor.mara_close': return { position: v(m.x + 0.45, 1.28, m.z + 1.5), target: head };
      case 'reactor.mara': return { position: head, target: head };
      case 'reactor.core': return { position: core, target: core };
      case 'reactor.eye': return { position: v(p.x, p.y + 1.6, p.z), target: head };
      default: return null;
    }
  }

  /** Waypoints for the scripted test. */
  get nav() {
    return {
      doc: this.docObj.position.toArray(),
      docStand: [2.2, R - 4.3],
      nodes: this.nodes.map((n) => ({ id: n.id, target: n.target, stand: [n.stand.x, n.stand.z], at: [n.pos.x, 0.9, n.pos.z], angle: n.angle })),
      ringR: NODE_R + 1.6,
      bridge: [[0, PIT + 1.6], [0, PLAT + 0.9], [0, 1.9]],
      mara: [this.maraGroup.position.x, 1.1, this.maraGroup.position.z],
    };
  }

  // --- endings (driven by EndingSystem) ----------------------------------------------

  /** 'A': the core stabilises and light floods out. 'B': it shatters and the released rise. */
  playEnding(id) {
    this.ending = { id, t: 0 };
    this.maraEntry.enabled = false;
    if (id === 'B') {
      this.figures = [];
      for (let i = 0; i < 9; i++) {
        const h = buildHologram({ girl: i % 3 === 0 });
        const a = (i / 9) * 360 + 17;
        const p = polar(a, 3.4 + (i % 3) * 1.0, -6 - (i % 4) * 2.2);
        h.mesh.position.copy(p);
        h.mesh.rotation.y = THREE.MathUtils.degToRad(a) + Math.PI;
        h.mesh.scale.setScalar(0.85 + (i % 4) * 0.08);
        h.speed = 1.0 + (i % 5) * 0.18;
        this.root.add(h.mesh);
        this.figures.push(h);
      }
    }
  }

  /** Camera for the ending: from where the player stands, rising to look at the core / the figures. */
  cinematicCamera(id) {
    const cam = this.game.camera;
    const from = cam.position.clone();
    const target = new THREE.Vector3(0, CORE_Y, 0);
    const dir = from.clone().sub(target).setY(0).normalize();
    const start = from.clone();
    let t = 0;
    const look = new THREE.Vector3();
    return (dt, camera) => {
      t += dt;
      const k = Math.min(1, t / 9);
      const e = k * k * (3 - 2 * k);
      if (id === 'A') {
        camera.position.copy(start).addScaledVector(dir, -1.2 * e).setY(start.y + 0.8 * e);
        look.copy(target);
      } else {
        camera.position.copy(start).addScaledVector(dir, 1.5 * e).setY(start.y + 0.3 * e);
        look.set(0, CORE_Y + Math.min(8, t * 0.7), 0);
      }
      camera.lookAt(look);
      if (this.ending && this.ending.id === 'B' && this.ending.t < 3) camera.position.x += (Math.random() - 0.5) * 0.04;
    };
  }

  #updateEnding(dt) {
    const en = this.ending;
    en.t += dt;
    const t = en.t;
    if (en.id === 'A') {
      const k = Math.min(1, t / 6);
      this.coreMat.uniforms.uPower.value = 1 + k * 3.5;
      this.coreMat.uniforms.uCalm.value = k;
      this.coreLight.intensity = 55 + k * k * 900;
      this.coreLight.color.setRGB(0.75 + k * 0.25, 0.9 + k * 0.1, 1);
      for (const r of this.rings) {
        r.userData.spin.multiplyScalar(Math.max(0, 1 - dt * 0.6));
        r.rotation.x += (Math.PI / 2 - r.rotation.x) * dt * 0.5;
        r.rotation.z += (0 - r.rotation.z) * dt * 0.5;
      }
      for (const l of this.redLights) l.intensity = Math.max(0, l.intensity - dt * 4);
      this.beaconMat.color.setRGB(Math.max(0.2, 4 - t), 0.3, 0.2);
      this.game.renderer.renderer.toneMappingExposure = 1.05 + k * k * 1.6;
    } else {
      if (t < 0.7) {
        this.sphere.scale.setScalar(1 + t * 3);
        this.coreMat.uniforms.uPower.value = 1 + t * 6;
      } else if (!en.shattered) {
        en.shattered = true;
        this.sphere.visible = false;
        this.halo.visible = false;
        const c = new THREE.Vector3(0, CORE_Y, 0);
        this.game.effects.burst(c, { count: 320, speed: 10, life: 2.6, size: 0.12, spread: 1 });
        this.game.effects.burst(c, { count: 120, speed: 4, life: 3.2, size: 0.08, rise: 2 });
        this.game.shake(1);
        this.game.audio.staticBurst(1.5, 0.35, 900);
        this.coreLight.intensity = 400;
      }
      if (en.shattered) {
        this.coreLight.intensity = Math.max(20, this.coreLight.intensity - dt * 120);
        for (const [i, r] of this.rings.entries()) {
          r.scale.multiplyScalar(1 + dt * (0.6 + i * 0.2));
          r.material.opacity = Math.max(0, (r.material.opacity ?? 1) - dt * 0.35);
        }
        if (this.coreModel) this.coreModel.position.set((Math.random() - 0.5) * 0.06, (Math.random() - 0.5) * 0.06, 0);
        for (const l of this.redLights) l.intensity = 9 + Math.sin(t * 9) * 6;
      }
      for (const f of this.figures ?? []) {
        if (t < 1) continue;
        f.mesh.position.y += dt * f.speed;
        f.mesh.rotation.y += dt * 0.1;
        f.update(this.time, 0.6);
        f.mesh.material.uniforms.uFade.value = THREE.MathUtils.clamp((14 - f.mesh.position.y) / 6, 0, 1);
      }
    }
  }

  // --- per frame ---------------------------------------------------------------------

  update(dt) {
    super.update(dt);
    const g = this.game;
    const t = this.time;
    const p = g.player.position;
    for (const tm of [...this.timers]) {
      if ((tm.t -= dt) <= 0) {
        this.timers.splice(this.timers.indexOf(tm), 1);
        tm.fn();
      }
    }
    if (this.bossIn !== undefined && g.state === 'playing') {
      this.bossIn -= dt;
      if (this.bossIn <= 0 || p.z < R - 5.5) this.#startBoss();
    }
    if (this.boss && !this.boss.dead && this.boss.state !== 'dissolve') g.ui.setBoss(this.boss.hpFraction);
    this.alarm += ((this.alarmTarget ?? 0) - this.alarm) * Math.min(1, dt * 1.5);

    // core: pulse, rings, column
    const k = this.tunedCount / 3;
    const u = this.coreMat.uniforms;
    u.uTime.value = t;
    this.halo.material.uniforms.uTime.value = t;
    this.columnMat.uniforms.uTime.value = t;
    if (!this.ending) {
      const pulse = 0.85 + Math.sin(t * 2.1) * 0.15;
      u.uPower.value = (1 + k * 0.9) * pulse + (this.surgeT !== undefined && this.surgeT < 1.5 ? (1.5 - this.surgeT) * 2 : 0);
      this.coreLight.intensity = (55 + k * 40) * pulse;
      for (const r of this.rings) {
        const s = r.userData.spin;
        r.rotation.x += s.x * dt * (1 + k);
        r.rotation.y += s.y * dt * (1 + k);
        r.rotation.z += s.z * dt;
      }
      // red warnings: slow throb, the beacons sweep; the boss's phase 2 turns the arena red
      const al = this.alarm;
      for (const [i, l] of this.redLights.entries()) l.intensity = 7 + Math.sin(t * (2.4 + al * 3) + i * Math.PI) * 4 + al * 14;
      if (al > 0.01) {
        this.coreLight.color.setRGB(0.5 + al * 0.5, 0.83 - al * 0.6, 1 - al * 0.75);
        this.coreLight.intensity *= 1 - al * 0.45;
      } else this.coreLight.color.setHex(0x7fd4ff);
    }
    if (this.surgeT !== undefined) this.surgeT += dt;
    for (const [i, b] of this.beacons.entries()) b.rotation.y = t * (2.2 + this.alarm * 2.5) + i;
    // beams grow from the nodes into the core
    for (const n of this.nodes) {
      if (!n.beam.visible) continue;
      n.beamT = Math.min(1, n.beamT + dt / 0.9);
      n.beam.scale.set(1, 1, n.beamLen * n.beamT * n.beamT);
      n.beamMat.uniforms.uTime.value = t;
      n.beamMat.uniforms.uAlpha.value = 0.9 * n.beamT * (0.85 + Math.sin(t * 17 + n.angle) * 0.1);
      n.tip.rotation.y = t * 1.5;
    }
    // barrier fades out once the nodes are tuned
    this.barrierMat.uniforms.uTime.value = t;
    if (this.barrierOff !== undefined) {
      this.barrierOff = Math.min(1, this.barrierOff + dt / 1.2);
      this.barrierMat.uniforms.uAlpha.value = 1 - this.barrierOff;
      this.barrier.visible = this.barrierOff < 1;
    }
    // Mara
    if (this.maraGroup.visible) {
      this.maraT = Math.min(1, this.maraT + dt / 2);
      const d = Math.hypot(p.x - this.maraGroup.position.x, p.z - this.maraGroup.position.z);
      this.maraHolo.update(t, THREE.MathUtils.clamp(1 - (d - 1.5) / 4, 0, 1));
      this.maraMat.uniforms.uFade.value *= this.maraT;
      this.maraGroup.position.y = 0.05 + Math.sin(t * 1.3) * 0.04;
      this.maraGroup.rotation.y = Math.atan2(p.x - this.maraGroup.position.x, p.z - this.maraGroup.position.z) * (this.maraHolo.faceFull ? 1 : 0.6);
      if (!this.flags.maraSpoke && this.stage === 'choice' && d < 5.5 && !this.ending) {
        this.flags.maraSpoke = true;
        g.mark('mara_holo');
        g.dialogue.play('r_mara_08', { onEnd: () => (this.maraEntry.enabled = true) });
      }
    }
    // recharge cells
    for (const c of this.cells) {
      if (!c.visible) continue;
      c.rotation.y = t * 1.6;
      c.position.y = 0.35 + Math.sin(t * 2 + c.position.x) * 0.06;
      if (Math.hypot(p.x - c.position.x, p.z - c.position.z) < 1.0) {
        c.visible = false;
        g.weapon.addCharges(3);
        g.audio.beep(1200, 0.08, 0.1);
        g.ui.toast('RECHARGE CELL · +3', 2);
      }
    }
    this.fragments.update(t, g.camera, this.ending?.id === 'B' ? this.ending.t : 0);
    this.mats.screen.emissiveIntensity = Math.sin(t * 19) * Math.sin(t * 5.3) > 0.9 ? 0.2 : 1.1;
    const hf = Math.sin(t * 19) * Math.sin(t * 5.3) > 0.92 ? 0.35 : 0.95 + Math.sin(t * 40) * 0.05;
    this.mats.holo.color.setRGB(0.9 * hf, 1.0 * hf, 1.1 * hf);
    this.pitGlow.material.color.setRGB(0.08, 0.3 + k * 0.15 + Math.sin(t * 1.3) * 0.04, 0.7 + k * 0.3);
    if (this.ending) this.#updateEnding(dt);
  }

  dispose() {
    this.offs.forEach((off) => off());
    this.game.ui.setBoss(null);
    if (this.flashBase) this.game.flashlight.maxIntensity = this.flashBase;
    this.game.renderer.renderer.toneMappingExposure = 1;
    this.game.ui.setHint(null);
    this.game.closeModal();
    super.dispose();
  }
}
