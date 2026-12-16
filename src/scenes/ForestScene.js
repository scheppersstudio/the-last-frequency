import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BaseScene } from './BaseScene.js';

const PATH_LENGTH = 80;
const PATH_START = 8; // z of path start (player spawns near it, walks towards -z)
const GATE_Z = PATH_START - PATH_LENGTH - 2;
const BOUND_X = 19;

/** Gentle S-curve centre line of the path. */
const pathX = (z) => Math.sin(z * 0.045) * 2.6;

/**
 * Scene 1 — the forest path (~80 m). Currently the movement test scene: instanced
 * pines, a curving dirt path, test colliders (step, crate, ramp, log, rocks),
 * a readable sign and the facility gate that loads the next scene.
 */
export class ForestScene extends BaseScene {
  constructor(game) {
    super(game);
    this.spawn = { position: new THREE.Vector3(pathX(PATH_START - 2), 0, PATH_START - 2), yaw: 0 };
    this.env = { fogColor: 0x080b12, fogDensity: 0.04, moonIntensity: 0.75, hemiIntensity: 0.45 };
    this.surface = 'dirt';
    this.ambience = 'forest_ambience';
    this.rng = mulberry32(1337);
  }

  async load() {
    const loader = this.game.loader;
    const [groundMat, pathMat] = await Promise.all([
      loader.pbrMaterial('forest_ground', { color: 0x171a13, roughness: 0.97, metalness: 0 }, [60, 60]),
      loader.pbrMaterial('forest_path', { color: 0x2c2720, roughness: 0.95, metalness: 0 }, [2, 30]),
    ]);

    // Ground
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.root.add(ground);
    this.wall([240, 1, 240], [0, -0.5, 0]);

    this.#buildPath(pathMat);
    this.#buildTrees();
    this.#buildTestProps();
    this.#buildSign();
    this.#buildGate();
    this.#buildBeacon();

    // Invisible bounds keep the player in the playable strip.
    const len = PATH_LENGTH + 30;
    const midZ = PATH_START - PATH_LENGTH / 2;
    this.wall([1, 6, len], [-BOUND_X, 3, midZ]);
    this.wall([1, 6, len], [BOUND_X, 3, midZ]);
    this.wall([BOUND_X * 2, 6, 1], [0, 3, PATH_START + 8]);

    this.game.scanner.addSource(new THREE.Vector3(0, 2, GATE_Z - 20), { id: 'facility', range: 90 });
  }

  start() {
    this.game.objectives.set('reach-gate', 'Follow the path to the relay station');
  }

  update(dt) {
    super.update(dt);
    // Beacon blinks slowly (two short pulses every 3 s).
    const t = this.time % 3;
    const on = t < 0.12 || (t > 0.3 && t < 0.42);
    this.beacon.material.color.setScalar(on ? 6 : 0.25).multiply(BEACON_TINT);
  }

  #buildPath(material) {
    const segs = 80;
    const geo = new THREE.PlaneGeometry(3.2, PATH_LENGTH + 8, 4, segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const zOffset = PATH_START - (PATH_LENGTH + 8) / 2 + 4;
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i) + zOffset;
      // ragged edges
      const edge = Math.abs(pos.getX(i)) > 1.5 ? (this.rng() - 0.5) * 0.7 : 0;
      pos.setXYZ(i, pos.getX(i) + pathX(z) + edge, 0.012, z);
    }
    geo.computeVertexNormals();
    const path = new THREE.Mesh(geo, material);
    path.receiveShadow = true;
    this.root.add(path);
  }

  #buildTrees() {
    const trunkGeo = new THREE.CylinderGeometry(0.14, 0.3, 11, 7).translate(0, 5.5, 0);
    const canopyGeo = mergeCones();
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x1e1915, roughness: 0.95 });
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0x0f1712, roughness: 0.9, flatShading: true });

    const placed = [];
    const count = 240;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
    const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, count);

    let n = 0;
    for (let tries = 0; n < count && tries < count * 20; tries++) {
      const z = PATH_START + 25 - this.rng() * (PATH_LENGTH + 70);
      const x = (this.rng() * 2 - 1) * 55;
      const distPath = Math.abs(x - pathX(z));
      if (distPath < 3.4) continue;
      if (Math.abs(z - GATE_Z) < 6 && distPath < 10) continue; // clearing at the gate
      if (z > -2 && z < 12 && x > 2.5 && x < 11) continue; // test-prop area
      if (placed.some(([px, pz]) => (px - x) ** 2 + (pz - z) ** 2 < 4.4)) continue;
      placed.push([x, z]);

      const scale = 0.75 + this.rng() * 0.6;
      p.set(x, 0, z);
      q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, this.rng() * Math.PI * 2);
      s.set(scale, scale * (0.85 + this.rng() * 0.3), scale);
      m.compose(p, q, s);
      trunks.setMatrixAt(n, m);
      canopies.setMatrixAt(n, m);
      n++;

      if (Math.abs(x) < BOUND_X + 1) this.physics.addCylinder(new THREE.Vector3(x, 3, z), 0.3 * scale, 6);
    }
    trunks.count = canopies.count = n;
    for (const im of [trunks, canopies]) {
      im.castShadow = true;
      im.receiveShadow = true;
      im.computeBoundingSphere();
      this.root.add(im);
    }
  }

  /** Movement test props next to the start of the path. */
  #buildTestProps() {
    const crateMat = new THREE.MeshStandardMaterial({ color: 0x3a3226, roughness: 0.85 });
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x34363a, roughness: 0.9, flatShading: true });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x2a2018, roughness: 0.95 });
    const x0 = 4.5;

    this.box([1.2, 0.3, 1.2], [x0, 0.15, 6], crateMat); // autostep height
    this.box([1.2, 0.6, 1.2], [x0 + 1.5, 0.3, 6], crateMat); // needs a jump
    this.box([1.2, 1.2, 1.2], [x0 + 3, 0.6, 6], crateMat, { rotY: 0.2 });

    // Ramp (~20°)
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(2, 0.2, 5), woodMat);
    ramp.position.set(x0 + 2, 0.75, 1);
    ramp.rotation.x = THREE.MathUtils.degToRad(18);
    ramp.castShadow = ramp.receiveShadow = true;
    this.root.add(ramp);
    this.physics.addBoxFromMesh(ramp);
    this.box([2, 1.6, 2], [x0 + 2, 0.8, -2.4], crateMat); // ramp top platform

    // Fallen log across the path edge
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 5, 9), woodMat);
    log.rotation.set(0, 0.5, Math.PI / 2);
    log.position.set(pathX(-14) - 3.2, 0.28, -14);
    log.castShadow = log.receiveShadow = true;
    this.root.add(log);
    this.physics.addBoxFromMesh(log);

    // Rocks
    for (let i = 0; i < 14; i++) {
      const z = PATH_START - 4 - this.rng() * (PATH_LENGTH - 10);
      const side = this.rng() > 0.5 ? 1 : -1;
      const r = 0.3 + this.rng() * 0.7;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), rockMat);
      rock.position.set(pathX(z) + side * (2.4 + this.rng() * 4), r * 0.45, z);
      rock.rotation.set(this.rng() * 3, this.rng() * 3, this.rng() * 3);
      rock.scale.y = 0.7;
      rock.castShadow = rock.receiveShadow = true;
      this.root.add(rock);
      this.physics.addBall(rock.position, r * 0.75);
    }
  }

  #buildSign() {
    const wood = new THREE.MeshStandardMaterial({ color: 0x2b2219, roughness: 0.9 });
    const board = new THREE.MeshStandardMaterial({ color: 0x4a4436, roughness: 0.8 });
    const sign = new THREE.Group();
    const z = PATH_START - 6;
    sign.position.set(pathX(z) - 2.1, 0, z);
    sign.rotation.y = 0.5;
    this.box([0.12, 1.4, 0.12], [0, 0.7, 0], wood, { parent: sign, collider: false });
    this.box([1.1, 0.6, 0.06], [0, 1.35, 0.07], board, { parent: sign, collider: false });
    this.root.add(sign);
    this.physics.addBox(sign.position.clone().setY(0.7), new THREE.Vector3(0.3, 1.4, 0.3));

    this.interactable(sign, {
      prompt: 'Read sign',
      onInteract: () => this.game.dialogue.say([
        { text: 'RELAY STATION 7 — RESTRICTED AREA' },
        { text: 'Do not leave the path after dark. Report any unusual radio signals.' },
      ]),
    });
  }

  #buildGate() {
    const metal = new THREE.MeshStandardMaterial({ color: 0x2f3236, roughness: 0.55, metalness: 0.75 });
    const gx = pathX(GATE_Z);
    this.box([0.2, 2.6, 0.2], [gx - 1.9, 1.3, GATE_Z], metal);
    this.box([0.2, 2.6, 0.2], [gx + 1.9, 1.3, GATE_Z], metal);
    // fence to the bounds
    this.box([BOUND_X - 2, 2.2, 0.08], [gx - 1.9 - (BOUND_X - 2) / 2, 1.1, GATE_Z], metal);
    this.box([BOUND_X - 2, 2.2, 0.08], [gx + 1.9 + (BOUND_X - 2) / 2, 1.1, GATE_Z], metal);

    const gate = new THREE.Group();
    gate.position.set(gx, 0, GATE_Z);
    this.box([3.6, 2.2, 0.06], [0, 1.15, 0], metal, { parent: gate, collider: false });
    for (let i = -1.5; i <= 1.5; i += 0.5) this.box([0.05, 2.2, 0.1], [i, 1.15, 0], metal, { parent: gate, collider: false });
    this.root.add(gate);
    this.wall([3.6, 2.4, 0.3], [gx, 1.2, GATE_Z]);

    this.interactable(gate, {
      prompt: 'Enter the relay station',
      distance: 3,
      once: true,
      onInteract: () => {
        this.game.objectives.complete('reach-gate');
        this.game.scenes.load('facility');
      },
    });
  }

  /** Red aircraft-warning light on the (unseen) mast beyond the gate. Ignores fog. */
  #buildBeacon() {
    const mat = new THREE.SpriteMaterial({ map: glowTexture(), fog: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending });
    this.beacon = new THREE.Sprite(mat);
    this.beacon.position.set(pathX(GATE_Z) + 6, 26, GATE_Z - 40);
    this.beacon.scale.setScalar(3.5);
    this.root.add(this.beacon);
  }
}

const BEACON_TINT = new THREE.Color(1, 0.12, 0.08);

function mergeCones() {
  // Three stacked cones as one geometry (pine silhouette), low poly.
  const parts = [
    new THREE.ConeGeometry(2.3, 4.2, 7).translate(0, 5.0, 0),
    new THREE.ConeGeometry(1.8, 3.6, 7).translate(0, 7.2, 0),
    new THREE.ConeGeometry(1.2, 3.0, 7).translate(0, 9.3, 0),
  ];
  const merged = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return merged;
}

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.2, 'rgba(255,255,255,0.6)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
