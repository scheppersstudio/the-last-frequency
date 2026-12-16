import * as THREE from 'three';
import { BaseScene } from './BaseScene.js';
import { events } from '../core/EventBus.js';
import { addRim } from '../core/rim.js';
import { SIZES, pickSize } from '../core/normalize.js';
import { Echo } from '../enemies/Echo.js';
import { FOREST_MARKINGS } from '../data/signals.js';
import {
  deadTreeGeometry, rockGeometry, towerGeometry, towerLightPositions, buildCar, buildCabin,
  buildMist, mergeStatic, fitGLB, buildCellarHatch, buildSupplyCase, buildRechargeCell,
} from './forest/props.js';
import {
  groundTextures, pathTextures, barkTextures, plankTextures, glowTexture, footprintTexture,
  markingTexture, mistTexture,
} from './forest/textures.js';
import { InstancedLOD } from './forest/lod.js';
import { WIND, buildGrass, buildBranches, buildTowerFog, buildWindowGlow } from './forest/dressing.js';

const PATH_START = 10; // path runs from +z to -z
const DOOR_Z = -66; // cabin door (end of the path)
const CABIN_Z = DOOR_Z - 2.2; // cabin centre
const TOWER_Z = -58;
const ECHO_TRIGGER_Z = -42; // first Echo trigger (≈16 m before the tower)
const BOUND_X = 19;
const RADIO_DELAY = 3; // seconds after New Game before the radio switches on

/** Gentle S-curve centre line of the path. */
export const pathX = (z) => Math.sin(z * 0.045) * 2.6;
const CABIN_X = pathX(DOOR_Z) - 0.9; // door (offset +0.9 in the cabin) lines up with the path
const TOWER_X = pathX(TOWER_Z) - 7.5;
const ECHO_POS = new THREE.Vector3(TOWER_X + 2.2, 0, TOWER_Z - 3);
const CASE_Z = -30; // ≈12 s of walking from the car
const CELLAR_POS = new THREE.Vector3(CABIN_X + 4.1, 0, CABIN_Z + 1.4); // beside the cabin

/**
 * Scene 1 — THE DEAD FOREST. Opening beats (60-second rule):
 *  0 s fade in beside the crashed car · 3 s radio on the hood crackles (MARA) · E picks it
 *  up (ELIAS, MARA: "Press R") · R scanner reveals the trail + 2 markings (UNKNOWN whisper)
 *  · supply case (~12 s walk) holds the signal emitter (ELIAS) · comm tower trigger →
 *  'echo_first_encounter' spawns the first Echo · when it dissolves MARA points to the
 *  cellar hatch beside the cabin · E on the hatch → facility.
 * getState()/start(state) let checkpoints restore any point of this.
 */
export class ForestScene extends BaseScene {
  constructor(game) {
    super(game);
    // Cold moonlit fog: dark but readable silhouettes, nothing important pure black.
    this.env = {
      fogColor: 0x0d1522, fogDensity: 0.034, moonIntensity: 1.05, moonColor: 0xaec4ff,
      hemiIntensity: 1.15, hemiSky: 0x4a5f88, hemiGround: 0x050608,
      moonDir: [-0.22, 0.3, -0.93], // low moon ahead, just above the tree line
      rimStrength: 0.42, rimColor: 0x8fa6d6, exposure: 1.3,
      hdri: true, skyBrightness: 0.2, skyTint: 0x3c4c70, envIntensity: 0.1,
    };
    this.surface = 'dirt';
    this.ambience = 'forest_ambience';
    this.rng = mulberry32(1337);
    this.clock = 0;
    this.stage = 'wait'; // radio: wait → crackle → pickedUp
    this.echoFired = false;
    this.echoState = 'none'; // none → active → defeated
    this.emitterTaken = false;
    this.offs = [];
  }

  async load() {
    const loader = this.game.loader;
    await document.fonts?.load?.('700 64px Rajdhani').catch(() => {});
    const [groundMat, pathMat, models] = await Promise.all([
      loader.pbrMaterial('forest_ground', { color: 0xffffff, roughness: 0.97, metalness: 0 }, [40, 40]),
      loader.pbrMaterial('forest_path', { color: 0xffffff, roughness: 0.93, metalness: 0 }, [2, 24]),
      this.#loadModels(),
      Echo.preload(loader),
      InstancedLOD.ready,
    ]);
    this.models = models;
    if (!groundMat.map) Object.assign(groundMat, groundTextures(this.rng, [40, 40]), { bumpScale: 2 });
    if (!pathMat.map) Object.assign(pathMat, pathTextures(this.rng, [1, 22]), { bumpScale: 1.5 });
    groundMat.needsUpdate = pathMat.needsUpdate = true;

    this.barkMat = await loader.pbrMaterial('bark', { color: 0xffffff, roughness: 0.95, metalness: 0 }, [2, 3]);
    if (!this.barkMat.map) Object.assign(this.barkMat, barkTextures(this.rng), { bumpScale: 3 });
    this.barkMat.color.set(0x9a948c);
    addRim(this.barkMat);

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.z = -30;
    ground.receiveShadow = true;
    this.root.add(ground);
    this.wall([200, 1, 200], [0, -0.5, -30]);

    this.#buildPath(pathMat);
    this.#buildCar();
    this.#buildCabin();
    this.#buildTower();
    this.#buildTrees();
    this.#buildRocks();
    this.#buildMarkings();
    this.#buildTrail();
    this.#buildMist();
    this.#buildSign();
    this.#buildCase();
    this.#buildCells();
    this.#buildDressing();
    this.#trimShadows();

    // Invisible bounds keep the player in the playable strip.
    const len = PATH_START - CABIN_Z + 14;
    const midZ = (PATH_START + CABIN_Z) / 2;
    this.wall([1, 6, len], [-BOUND_X, 3, midZ]);
    this.wall([1, 6, len], [BOUND_X, 3, midZ]);
    this.wall([BOUND_X * 2, 6, 1], [0, 3, PATH_START + 4]);
    this.wall([BOUND_X * 2, 6, 1], [0, 3, CABIN_Z - 6]);
  }

  async #loadModels() {
    const l = this.game.loader;
    const names = ['car', 'cabin', 'tree_dead_01', 'tree_dead_02', 'tree_dead_03', 'rock_01', 'rock_02'];
    const res = await Promise.all(names.map((n) => l.tryGLB(`assets/models/${n}.glb`)));
    return Object.fromEntries(names.map((n, i) => [n, res[i]]));
  }

  /** state: null for a new game, or a checkpoint from getState(). */
  start(state) {
    const g = this.game;
    g.viewModel.setHidden(true);
    g.scanner.unlocked = false;
    g.weapon.lock();
    g.viewModel.equip('radio', true);
    g.scanner.setGuide(() => this.#guidePoint());
    this.offs.push(
      events.on('dialogue:line', (l) => l.id === 'f_mara_01' && g.mark('radio_line')),
      events.on('scanner:toggle', ({ active }) => active && this.#onScannerUsed()),
      events.on('echo_first_encounter', ({ position }) => this.#spawnEcho(position)),
      events.on('enemy:dissolved', ({ enemy }) => enemy === this.echo && this.#afterEcho()),
    );
    if (!state) {
      g.objectives.set('the-call', 'Find the source of the signal', 'THE CALL');
      return;
    }
    // Restore from a checkpoint (objectives are restored by the CheckpointSystem).
    if (state.radio) this.#takeRadio(true);
    if (state.emitter) this.#takeEmitter(true);
    this.scannerUsed = !!state.scannerUsed;
    state.cells?.forEach((taken, i) => taken && this.#takeCell(this.cells[i], true));
    for (const m of this.markings) m.found = state.markings?.includes(m.id) ?? false;
    if (state.echo !== 'none') {
      this.echoFired = true;
      this.echoState = state.echo;
      if (state.echo === 'active') this.#spawnEcho(ECHO_POS);
    }
  }

  getState() {
    return {
      radio: this.stage === 'pickedUp',
      emitter: this.emitterTaken,
      scannerUsed: !!this.scannerUsed,
      cells: this.cells.map((c) => c.taken),
      markings: this.markings.filter((m) => m.found).map((m) => m.id),
      echo: this.echoState,
    };
  }

  update(dt) {
    super.update(dt);
    const g = this.game;
    const live = g.state === 'playing' && !g.transitioning;
    if (live) this.clock += dt;
    const t = this.time;

    // Opening: the radio switches on 3 s after New Game, crackles until picked up.
    if (this.stage === 'wait' && this.clock >= RADIO_DELAY) {
      this.stage = 'crackle';
      this.crackle = 1.2;
      this.nextCrackle = 7;
      g.audio.staticBurst(1.1, 0.3);
      g.dialogue.play('f_mara_01');
    }
    if (this.stage === 'crackle') {
      this.nextCrackle -= live ? dt : 0;
      if (this.nextCrackle <= 0 && !g.dialogue.busy) {
        this.nextCrackle = 6 + Math.random() * 3;
        this.crackle = 0.6;
        g.audio.staticBurst(0.6, 0.18);
      }
    }
    if (this.crackle > 0) this.crackle -= dt;
    const radioOn = this.stage === 'crackle';
    const flick = this.crackle > 0 ? (Math.random() > 0.45 ? 1 : 0.1) : 0.55 + Math.sin(t * 3) * 0.1;
    if (this.stage === 'pickedUp') {
      // The radio no longer needs its light: the same PointLight becomes the cabin lamp
      // (constant light count → no shader recompiles, no extra per-pixel cost).
      if (this.radioLight.parent !== this.root) {
        this.root.add(this.radioLight);
        this.radioLight.position.copy(this.windowLightPos);
        this.radioLight.color.set(0xffa860);
        this.radioLight.distance = 6;
      }
      const lamp = 0.92 + Math.sin(t * 7.3) * 0.04 + Math.sin(t * 17.1) * 0.03;
      this.radioLight.intensity = 2.2 * lamp;
      this.windowGlow.material.color.setRGB(1.7 * lamp, 0.9 * lamp, 0.34 * lamp);
    } else this.radioLight.intensity = radioOn ? 0.9 * flick : 0;
    this.radioScreen.emissiveIntensity = radioOn ? 0.4 + 2.2 * flick : 0.05;

    if (!this.echoFired && live && g.player.position.z < ECHO_TRIGGER_Z) this.#triggerEcho();

    // Recharge cells: bob, spin, auto-pickup when walked over.
    for (const c of this.cells) {
      if (c.taken) continue;
      c.mesh.position.y = 0.35 + Math.sin(t * 2 + c.phase) * 0.06;
      c.mesh.rotation.y = t * 1.2;
      if (live && g.weapon.unlocked && g.player.position.distanceTo(_v.copy(c.mesh.position).setY(0)) < 1.4) this.#takeCell(c);
    }

    // Aviation lights: two slow pulses, the mid pair offset by half a cycle.
    this.towerLights.forEach((l, i) => {
      const ph = (t + (i >= 2 ? 0.75 : 0)) % 1.5;
      const on = ph < 0.55 ? Math.sin((ph / 0.55) * Math.PI) : 0;
      l.material.color.setRGB(0.5 + on * 5, 0.02 + on * 0.25, 0.02 + on * 0.15);
      l.scale.setScalar(0.5 + on * 1.1);
    });
    const pulse = Math.max(...this.towerLights.map((l) => l.scale.x - 0.5)) / 1.1;
    this.towerGlow.material.opacity = 0.02 + pulse * 0.05;
    WIND.uWind.value = t;

    // Scanner-revealed trail (points are a ShaderMaterial, driven here).
    const lvl = g.scanner.level;
    this.trail.material.uniforms.uLevel.value = lvl;
    this.trail.material.uniforms.uTime.value = t;
    this.trail.visible = lvl > 0.01;
    this.prints.visible = lvl > 0.01;
    for (const m of this.markings) m.mesh.visible = lvl > 0.01;
    if (lvl > 0.8) this.#checkMarkings();

    for (const l of this.lods) l.update(dt, g.camera);

    // Mist follows the camera (snapped so the noise does not swim).
    for (const m of this.mist) {
      m.position.x = Math.round(g.camera.position.x / 4) * 4;
      m.position.z = Math.round(g.camera.position.z / 4) * 4;
      m.material.uniforms.uTime.value = t;
    }
  }

  dispose() {
    this.offs.forEach((off) => off());
    const g = this.game;
    g.viewModel.setHidden(false);
    g.scanner.unlocked = true;
    g.weapon.unlocked = true;
    g.ui.setHint(null);
    super.dispose();
  }

  // --- story beats -----------------------------------------------------------------

  #takeRadio(silent = false) {
    const g = this.game;
    this.stage = 'pickedUp';
    this.radioProp.visible = false;
    if (this.radioPick) g.interaction.unregister(this.radioPick);
    g.viewModel.setHidden(false);
    g.viewModel.equip('radio', true);
    g.scanner.unlocked = true;
    if (silent) return;
    g.mark('radio_pickup');
    g.mark('scanner_unlocked');
    g.objectives.complete('the-call');
    g.dialogue.play('f_elias_01');
    g.dialogue.play('f_mara_02', {
      onStart: () => {
        g.objectives.set('dead-air', 'Follow the signal', 'DEAD AIR');
        if (!this.scannerUsed) g.ui.setHint('[R] SCANNER');
      },
    });
  }

  #takeEmitter(silent = false) {
    const g = this.game;
    this.emitterTaken = true;
    this.caseEmitter.visible = false;
    this.caseLid.rotation.x = -1.9;
    if (this.casePick) g.interaction.unregister(this.casePick);
    g.viewModel.setHidden(false);
    g.weapon.unlock();
    if (silent) return;
    g.mark('emitter_pickup');
    g.audio.staticBurst(0.25, 0.1, 5000);
    g.ui.toast('SIGNAL EMITTER · [LMB] FIRE');
    g.dialogue.play('f_elias_02');
    g.checkpoints.save();
  }

  #takeCell(c, silent = false) {
    c.taken = true;
    c.mesh.visible = false;
    if (silent) return;
    const g = this.game;
    g.weapon.addCharges(3);
    g.effects.burst(c.mesh.position, { count: 20, speed: 1.8, life: 0.5 });
    g.audio.beep(1800, 0.12, 0.12);
    g.ui.toast('RECHARGE CELL · +3');
    g.mark(`cell_${this.cells.indexOf(c)}`);
  }

  #onScannerUsed() {
    const g = this.game;
    if (this.scannerUsed) return;
    this.scannerUsed = true;
    g.mark('scanner_used');
    g.ui.setHint(null);
    g.dialogue.play('f_unknown_01');
  }

  #triggerEcho() {
    const g = this.game;
    this.echoFired = true;
    this.echoState = 'active';
    g.mark('echo_trigger');
    g.flashlight.flicker = 1.2; // the light stutters as it arrives
    g.audio.staticBurst(0.9, 0.22, 600);
    events.emit('echo_first_encounter', { position: ECHO_POS.clone() });
    g.objectives.complete('dead-air');
    g.objectives.set('first-echo', 'Survive', 'THE FIRST ECHO');
  }

  #spawnEcho(position) {
    if (this.echo && !this.echo.dead) return;
    const p = this.game.player.position;
    const yaw = Math.atan2(p.x - position.x, p.z - position.z); // facing the player
    this.echo = this.game.enemies.spawnEcho({ position, yaw, patrolRadius: 4 });
  }

  #afterEcho() {
    const g = this.game;
    this.echoState = 'defeated';
    g.mark('echo_defeated');
    g.objectives.complete('first-echo');
    g.dialogue.play('f_mara_03', {
      onEnd: () => g.objectives.set('below-zero', 'Find a way underground', 'BELOW ZERO'),
    });
  }

  /** Point on the trail ~8 m ahead of the player: what the scanner beeps towards. */
  #guidePoint() {
    if (this.game.player.position.z < DOOR_Z + 6) return _guide.copy(this.hatchPos).setY(1);
    const z = Math.max(DOOR_Z, Math.min(PATH_START, this.game.player.position.z - 8));
    return _guide.set(pathX(z), 1, z);
  }

  #checkMarkings() {
    const cam = this.game.camera;
    const fwd = cam.getWorldDirection(_w);
    for (const m of this.markings) {
      if (m.found) continue;
      _v.copy(m.position).sub(cam.position);
      const d = _v.length();
      if (d < 10 && _v.normalize().dot(fwd) > 0.85) {
        m.found = true;
        this.game.mark(`marking_${m.id}`);
        this.game.ui.toast(`FREQUENCY LOGGED · ${m.label}`);
        events.emit('scanner:marking', { id: m.id, label: m.label });
      }
    }
  }

  // --- builders --------------------------------------------------------------------

  #buildPath(material) {
    const segs = 90;
    const length = PATH_START - DOOR_Z + 2;
    const geo = new THREE.PlaneGeometry(3.0, length, 4, segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const zOffset = PATH_START - length / 2;
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i) + zOffset;
      const edge = Math.abs(pos.getX(i)) > 1.4 ? (this.rng() - 0.5) * 0.8 : 0; // ragged edges
      pos.setXYZ(i, pos.getX(i) + pathX(z) + edge, 0.012, z);
    }
    geo.computeVertexNormals();
    const path = new THREE.Mesh(geo, material);
    path.receiveShadow = true;
    this.root.add(path);
  }

  #buildCar() {
    const carPos = new THREE.Vector3(pathX(1) + 3.1, 0, 1);
    const carRot = -0.55; // nose pointing off the path into a tree
    const car = new THREE.Group();
    car.position.copy(carPos);
    car.rotation.set(0.035, carRot, -0.03); // nose dipped into the ditch
    let hoodLocal;
    if (this.models.car) {
      const m = fitGLB(this.models.car, SIZES.car);
      m.rotation.y = Math.PI / 2; // Tripo car is modelled along X; the scene expects the nose at -Z
      m.traverse((o) => o.isMesh && o.material.color?.multiplyScalar(0.3)); // pale paint blows out under the torch
      car.add(m);
      hoodLocal = new THREE.Vector3(-0.42, 1.0, -1.3);
      this.root.add(car);
      car.updateMatrixWorld(true);
      // find the real hood height under the radio spot
      const rc = new THREE.Raycaster(car.localToWorld(hoodLocal.clone().setY(4)), new THREE.Vector3(0, -1, 0));
      const hit = rc.intersectObject(m, true)[0];
      if (hit) hoodLocal = car.worldToLocal(hit.point.clone());
      // Two boxes: low body, and a cabin block behind the hood so the radio on the hood is not inside a collider.
      const q = new THREE.Quaternion().setFromEuler(car.rotation);
      this.physics.addBox(car.localToWorld(new THREE.Vector3(0, 0.45, 0)), new THREE.Vector3(1.8, 0.9, 4.5), q);
      this.physics.addBox(car.localToWorld(new THREE.Vector3(0, 1.2, 0.5)), new THREE.Vector3(1.7, 0.6, 2.2), q);
    } else {
      const c = buildCar();
      car.add(c.group);
      hoodLocal = c.hood;
      this.root.add(car);
      car.updateMatrixWorld(true);
      c.colliderMeshes.forEach((m) => this.physics.addBoxFromMesh(m));
      this.physics.addBox(car.localToWorld(new THREE.Vector3(0, 1.2, 0.35)), new THREE.Vector3(1.6, 0.6, 2.1),
        new THREE.Quaternion().setFromEuler(car.rotation));
    }
    car.traverse((o) => o.isMesh && o.material?.isMeshStandardMaterial && addRim(o.material));
    // the tree it hit
    this.crashTree = car.localToWorld(new THREE.Vector3(0.1, 0, -2.75));
    this.crashTree.y = 0;

    // Radio on the hood (clone of the handheld so it matches when picked up).
    const radio = this.game.viewModel.items.radio.clone(true);
    radio.visible = true;
    radio.traverse((o) => {
      if (o.isMesh) {
        o.material = o.material.clone();
        o.castShadow = true;
        if (o.material.emissive && o.material.emissive.g > 0.5) this.radioScreen = o.material;
      }
    });
    this.radioScreen ??= new THREE.MeshStandardMaterial();
    radio.position.copy(hoodLocal).add(new THREE.Vector3(0, 0.09, 0));
    radio.rotation.set(-0.2, 0.6, 0.1);
    car.add(radio);
    this.radioProp = radio;
    // Pre-allocated light (always in the scene so switching it on never recompiles shaders).
    this.radioLight = new THREE.PointLight(0x9ff5d0, 0, 3.5, 2);
    this.radioLight.position.copy(hoodLocal).add(new THREE.Vector3(0, 0.3, 0.1));
    car.add(this.radioLight);

    // Generous invisible pickup volume around the radio.
    const pick = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.6, 0.55), new THREE.MeshBasicMaterial({ visible: false }));
    pick.position.copy(radio.position).add(new THREE.Vector3(0, 0.15, 0));
    car.add(pick);
    this.radioPick = this.interactable(pick, { prompt: 'Pick up radio', once: true, distance: 2.4, onInteract: () => this.#takeRadio() });

    // Spawn beside the hood, looking down at the radio.
    car.updateMatrixWorld(true);
    const radioWorld = radio.getWorldPosition(new THREE.Vector3());
    const side = new THREE.Vector3(-1, 0, 0.35).applyAxisAngle(_up, carRot).normalize();
    const spawn = radioWorld.clone().addScaledVector(side, 1.15).setY(0);
    const dx = radioWorld.x - spawn.x;
    const dz = radioWorld.z - spawn.z;
    const dist = Math.hypot(dx, dz);
    this.spawn = {
      position: spawn,
      yaw: Math.atan2(-dx, -dz),
      pitch: -Math.atan2(1.6 - radioWorld.y, dist),
    };
  }

  #buildCabin() {
    const metal = addRim(new THREE.MeshStandardMaterial({ color: 0x2d3034, roughness: 0.5, metalness: 0.75 }));
    if (this.models.cabin) {
      // GLB: solid exterior only, one box collider from its bounds (no interior).
      const cabin = fitGLB(this.models.cabin, SIZES.cabin);
      cabin.position.set(CABIN_X, 0, CABIN_Z);
      cabin.traverse((o) => o.isMesh && o.material?.isMeshStandardMaterial && addRim(o.material));
      this.root.add(cabin);
      cabin.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(cabin);
      this.cabinBox = box;
      this.physics.addBox(box.getCenter(new THREE.Vector3()), box.getSize(new THREE.Vector3()));
    } else {
      const wood = addRim(new THREE.MeshStandardMaterial({ color: 0xa89a8a, roughness: 0.92, metalness: 0 }));
      Object.assign(wood, plankTextures(this.rng, [1.5, 1]), { bumpScale: 1.5 });
      const c = buildCabin(wood, metal);
      c.group.position.set(CABIN_X, 0, CABIN_Z);
      this.root.add(c.group);
      c.group.updateMatrixWorld(true);
      c.colliders.forEach((m) => this.physics.addBoxFromMesh(m));
    }

    // The way down: metal cellar hatch in the ground beside the cabin.
    const hatch = buildCellarHatch(metal);
    hatch.position.copy(CELLAR_POS);
    hatch.rotation.y = 0.15;
    mergeStatic(hatch);
    this.root.add(hatch);
    this.hatchPos = CELLAR_POS.clone();
    this.interactable(hatch, {
      prompt: 'Open the cellar hatch',
      distance: 2.8,
      once: true,
      onInteract: () => {
        const g = this.game;
        g.mark('hatch');
        g.objectives.complete('below-zero');
        g.audio.staticBurst(0.4, 0.15, 400);
        g.scenes.load('facility');
      },
    });
  }

  #buildTower() {
    const steel = addRim(new THREE.MeshStandardMaterial({ color: 0x3a3e44, roughness: 0.55, metalness: 0.75 }));
    const tower = new THREE.Mesh(towerGeometry(25), steel);
    tower.position.set(TOWER_X, 0, TOWER_Z);
    tower.rotation.y = 0.3;
    tower.castShadow = true;
    tower.receiveShadow = true;
    this.root.add(tower);
    for (const [x, z] of [[-1.6, -1.6], [1.6, -1.6], [1.6, 1.6], [-1.6, 1.6]]) {
      const p = new THREE.Vector3(x, 1.5, z).applyAxisAngle(_up, 0.3).add(tower.position);
      this.physics.addCylinder(p, 0.12, 3);
    }
    // concrete footings
    const conc = new THREE.MeshStandardMaterial({ color: 0x3c3b38, roughness: 0.95 });
    for (const [x, z] of [[-1.6, -1.6], [1.6, -1.6], [1.6, 1.6], [-1.6, 1.6]]) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.3, 0.5), conc);
      f.position.set(x, 0.1, z);
      tower.add(f);
    }
    mergeStatic(tower);
    // 4 red aviation lights: emissive sprites (bloom), no real lights. Ignore fog so they
    // read from the car like distant warning beacons.
    const tex = glowTexture();
    this.towerLights = towerLightPositions(25).map((p) => {
      const mat = new THREE.SpriteMaterial({ map: tex, fog: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending });
      const s = new THREE.Sprite(mat);
      s.position.copy(p);
      tower.add(s);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 0.2, 0.1), fog: false }));
      bulb.position.copy(p);
      tower.add(bulb);
      return s;
    });
  }

  #buildTrees() {
    const variants = ['tree_dead_01', 'tree_dead_02', 'tree_dead_03'];
    const lists = variants.map(() => []);
    this.lods = [];
    const placed = [];
    const avoid = [
      { x: pathX(1) + 3.1, z: 1, r: 4 }, // car
      { x: CABIN_X, z: CABIN_Z, r: 6 },
      { x: TOWER_X, z: TOWER_Z, r: 4 },
    ];
    const add = (x, z, scale, rotY, v) => {
      placed.push([x, z]);
      lists[v].push({ position: new THREE.Vector3(x, 0, z), rotY, scale });
      if (Math.abs(x) < BOUND_X + 1) this.physics.addCylinder(new THREE.Vector3(x, 3, z), 0.32 * scale, 6);
    };
    // the tree the car hit + the marked tree
    add(this.crashTree.x, this.crashTree.z, 1.1, 0.4, 0);
    this.markTree = new THREE.Vector3(pathX(-18) - 2.4, 0, -18);
    add(this.markTree.x, this.markTree.z, 1.25, 1.2, 1);

    const count = 190;
    for (let tries = 0, n = 0; n < count && tries < count * 25; tries++) {
      const z = PATH_START + 12 - this.rng() * (PATH_START - CABIN_Z + 30);
      const x = (this.rng() * 2 - 1) * 48;
      const distPath = Math.abs(x - pathX(z));
      if (distPath < 3.2 + (Math.abs(x) < 6 ? this.rng() * 1.5 : 0)) continue;
      if (avoid.some((a) => (a.x - x) ** 2 + (a.z - z) ** 2 < a.r * a.r)) continue;
      if (placed.some(([px, pz]) => (px - x) ** 2 + (pz - z) ** 2 < 5.5)) continue;
      add(x, z, 0.7 + this.rng() * 0.65, this.rng() * Math.PI * 2, n % 3);
      n++;
    }

    lists.forEach((list, v) => {
      const gltf = this.models[variants[v]];
      if (gltf) {
        // real height 8–12 m per tree
        const sized = list.map((t) => ({ ...t, scale: pickSize(SIZES.tree, this.rng) }));
        const lod = new InstancedLOD(gltf, sized, SIZES.tree, 1);
        this.lods.push(lod);
        this.root.add(lod.group);
        return;
      }
      const geo = deadTreeGeometry(this.rng, 8 + v * 1.2);
      const im = new THREE.InstancedMesh(geo, this.barkMat, list.length);
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      list.forEach((t, i) => {
        q.setFromAxisAngle(_up, t.rotY);
        m.compose(t.position, q, _v.set(t.scale, t.scale * (0.9 + (i % 5) * 0.05), t.scale));
        im.setMatrixAt(i, m);
      });
      im.castShadow = im.receiveShadow = true;
      im.computeBoundingSphere();
      this.root.add(im);
    });
  }

  #buildRocks() {
    const list = [];
    for (let i = 0; i < 26; i++) {
      const z = PATH_START - 2 - this.rng() * (PATH_START - DOOR_Z - 4);
      const side = this.rng() > 0.5 ? 1 : -1;
      const r = 0.3 + this.rng() * 0.6;
      list.push({ position: new THREE.Vector3(pathX(z) + side * (2.3 + this.rng() * 6), 0, z), rotY: this.rng() * 6.28, scale: r });
    }
    // marked boulder beside the path
    this.markRock = new THREE.Vector3(pathX(-34) + 2.6, 0, -34);
    list.push({ position: this.markRock.clone(), rotY: 0.4, scale: 1.05 });

    const halves = [list.filter((_, i) => i % 2 === 0), list.filter((_, i) => i % 2 === 1)];
    halves.forEach((part, v) => {
      const gltf = this.models[`rock_0${v + 1}`];
      if (gltf) {
        const spec = SIZES[`rock_0${v + 1}`];
        const sized = part.map((t) => ({ ...t, scale: THREE.MathUtils.clamp(t.scale / 0.6, 0.6, 1.7) }));
        const lod = new InstancedLOD(gltf, sized, spec, undefined, 1, 0.15);
        this.lods.push(lod);
        this.root.add(lod.group);
        for (const t of sized) this.physics.addBall(t.position.clone().setY(spec.maxDim * 0.2 * t.scale), spec.maxDim * 0.4 * t.scale);
        return;
      } else {
        const mat = addRim(new THREE.MeshStandardMaterial({ color: v ? 0x2e3033 : 0x35322d, roughness: 0.92, flatShading: true }));
        Object.assign(mat, { bumpMap: this.barkMat.bumpMap, bumpScale: 0.6 });
        const im = new THREE.InstancedMesh(rockGeometry(this.rng, 1), mat, part.length);
        const m = new THREE.Matrix4();
        const q = new THREE.Quaternion();
        part.forEach((t, i) => {
          q.setFromEuler(new THREE.Euler(this.rng() * 0.4, t.rotY, this.rng() * 0.4));
          m.compose(t.position.clone().setY(t.scale * 0.15), q, _v.setScalar(t.scale));
          im.setMatrixAt(i, m);
        });
        im.castShadow = im.receiveShadow = true;
        im.computeBoundingSphere();
        this.root.add(im);
      }
      for (const t of part) this.physics.addBall(t.position.clone().setY(t.scale * 0.2), t.scale * 0.7);
    });
  }

  /** Two frequency numbers only the scanner shows (reused by the puzzles later). */
  #buildMarkings() {
    const spots = {
      tree: { pos: this.markTree.clone().add(new THREE.Vector3(0.52, 1.7, 0.05)) },
      rock: { pos: this.markRock.clone().add(new THREE.Vector3(-1.12, 0.5, 0.15)) },
    };
    this.markings = FOREST_MARKINGS.map((def) => {
      const s = spots[def.where];
      const mat = new THREE.MeshBasicMaterial({
        map: markingTexture(def.label), color: new THREE.Color(1.6, 2.6, 3.2), transparent: true,
        depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2,
      });
      this.game.scanner.reveal(mat, 1);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.35), mat);
      mesh.position.copy(s.pos);
      // face the path
      mesh.lookAt(pathX(s.pos.z), s.pos.y, s.pos.z + 1.5);
      mesh.visible = false;
      this.root.add(mesh);
      return { ...def, mesh, position: s.pos, found: false };
    });
  }

  /** Glowing particles + footprints from the car to the cabin door; visible in scanner mode. */
  #buildTrail() {
    const z0 = -1;
    const pts = [];
    const seeds = [];
    for (let z = z0; z > DOOR_Z; z -= 0.28) {
      const x = pathX(z) + Math.sin(z * 0.6) * 0.25 + (this.rng() - 0.5) * 0.5;
      pts.push(x, 0.15 + this.rng() * 1.2, z);
      seeds.push(this.rng() * 10);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    geo.setAttribute('seed', new THREE.Float32BufferAttribute(seeds, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uLevel: { value: 0 }, uTime: { value: 0 }, uTex: { value: glowTexture() } },
      vertexShader: /* glsl */ `
        attribute float seed; uniform float uTime; varying float vA;
        void main() {
          vec3 p = position;
          p.y += sin(uTime * 0.8 + seed) * 0.15;
          p.x += sin(uTime * 0.5 + seed * 2.0) * 0.08;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(55.0 / -mv.z, 1.5, 9.0);
          vA = (0.55 + 0.45 * sin(uTime * 2.0 + seed * 3.0)) * (1.0 - smoothstep(18.0, 40.0, -mv.z));
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uTex; uniform float uLevel; varying float vA;
        void main() {
          float a = texture2D(uTex, gl_PointCoord).r * vA * uLevel;
          gl_FragColor = vec4(vec3(0.55, 0.85, 1.6) * a, a);
        }`,
    });
    this.trail = new THREE.Points(geo, mat);
    this.trail.visible = false;
    this.trail.frustumCulled = false;
    this.root.add(this.trail);

    // Footprints (instanced quads on the ground)
    const steps = [];
    let left = true;
    for (let z = z0; z > DOOR_Z + 0.5; z -= 0.72) {
      const dx = pathX(z - 0.1) - pathX(z + 0.1);
      const ang = Math.atan2(-dx, 0.2);
      steps.push({ x: pathX(z) + Math.sin(z * 0.6) * 0.25 + (left ? -0.14 : 0.14), z, ang });
      left = !left;
    }
    const pmat = new THREE.MeshBasicMaterial({
      map: footprintTexture(), color: new THREE.Color(0.9, 1.7, 2.6), transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4,
    });
    this.game.scanner.reveal(pmat, 0.85);
    const prints = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.13, 0.28).rotateX(-Math.PI / 2), pmat, steps.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    steps.forEach((s, i) => {
      q.setFromAxisAngle(_up, s.ang);
      m.compose(_v.set(s.x, 0.03, s.z), q, _w.set(1, 1, 1));
      prints.setMatrixAt(i, m);
    });
    prints.computeBoundingSphere();
    prints.visible = false;
    this.prints = prints;
    this.root.add(prints);
  }

  #buildMist() {
    const tex = mistTexture(this.rng);
    this.mist = [
      buildMist(tex, { y: 0.35, opacity: 0.2, scale: 0.03, speed: 0.01, color: 0x4c5a74 }),
      buildMist(tex, { y: 0.95, opacity: 0.1, scale: 0.02, speed: 0.016, color: 0x44506a }),
      buildMist(tex, { y: 1.8, opacity: 0.06, scale: 0.012, speed: 0.022, color: 0x3e4a62 }),
    ];
    this.mist.forEach((m) => this.root.add(m));
  }

  /** Ground clutter, tower fog + red scatter, cabin window glow. */
  #buildDressing() {
    const zFrom = PATH_START + 6;
    const zTo = DOOR_Z - 4;
    this.root.add(buildGrass(this.rng, pathX, zFrom, zTo));
    this.root.add(buildBranches(this.rng, pathX, zFrom, zTo, this.barkMat));
    const tf = buildTowerFog(this.rng, new THREE.Vector3(TOWER_X, 0, TOWER_Z), 25);
    this.towerGlow = tf.glow;
    this.root.add(tf.fog, tf.glow);
    // Window on the path-facing wall, left of the door.
    this.windowGlow = buildWindowGlow(1.05, 0.8);
    // Glass of the GLB's front window (measured from the cabin's bounds).
    const front = this.cabinBox ? this.cabinBox.max.z - 0.32 : DOOR_Z + 0.05;
    this.windowGlow.position.set(CABIN_X - 0.3, 3.45, front - 0.04);
    this.root.add(this.windowGlow);
    this.windowLightPos = this.windowGlow.position.clone().add(new THREE.Vector3(0, 0, 0.9));
  }

  /** Small props don't cast shadows (each caster is an extra draw in the shadow pass). */
  #trimShadows() {
    const sphere = new THREE.Sphere();
    this.root.updateMatrixWorld(true);
    this.root.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || !o.castShadow || !o.geometry) return;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      sphere.copy(o.geometry.boundingSphere).applyMatrix4(o.matrixWorld);
      if (sphere.radius < 0.6) o.castShadow = false;
    });
  }

  #buildSign() {
    const wood = new THREE.MeshStandardMaterial({ color: 0x2b2219, roughness: 0.9 });
    const board = new THREE.MeshStandardMaterial({ color: 0x4a4436, roughness: 0.8 });
    const sign = new THREE.Group();
    const z = -6;
    sign.position.set(pathX(z) - 2.0, 0, z);
    sign.rotation.set(0, 0.5, 0.08);
    this.box([0.12, 1.4, 0.12], [0, 0.7, 0], wood, { parent: sign, collider: false });
    this.box([1.1, 0.6, 0.06], [0, 1.35, 0.07], board, { parent: sign, collider: false });
    mergeStatic(sign);
    this.root.add(sign);
    this.physics.addBox(sign.position.clone().setY(0.7), new THREE.Vector3(0.3, 1.4, 0.3));
    this.interactable(sign, {
      prompt: 'Read sign',
      onInteract: () => this.game.dialogue.say([
        { speaker: 'SIGN', text: 'RELAY STATION 7 — RESTRICTED AREA' },
        { speaker: 'SIGN', text: 'Do not leave the path after dark. Report any unusual radio signals.' },
      ]),
    });
  }

  /** Supply case beside the path holding the signal emitter. */
  #buildCase() {
    const c = buildSupplyCase(this.rng);
    const z = CASE_Z;
    c.group.position.set(pathX(z) - 1.85, 0, z);
    c.group.rotation.set(0, Math.PI / 2 - 0.25, 0.03); // lid hinge away from the path
    c.materials.forEach(addRim);
    const emitter = this.game.viewModel.items.emitter.clone(true);
    emitter.visible = true;
    emitter.traverse((o) => {
      if (o.isMesh) o.material = o.material.clone();
    });
    emitter.position.copy(c.slot);
    emitter.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
    c.group.add(emitter);
    this.root.add(c.group);
    this.caseEmitter = emitter;
    this.caseLid = c.lid;
    this.physics.addBox(c.group.position.clone().setY(0.2), new THREE.Vector3(0.6, 0.4, 0.95));
    // faint blue glow so it reads in the dark
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(), color: new THREE.Color(0.15, 0.35, 0.7), depthWrite: false, transparent: true, blending: THREE.AdditiveBlending,
    }));
    glow.position.set(0, 0.45, 0);
    glow.scale.setScalar(1.3);
    c.group.add(glow);
    this.caseGlow = glow;
    const pick = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.7, 0.7), new THREE.MeshBasicMaterial({ visible: false }));
    pick.position.y = 0.3;
    c.group.add(pick);
    this.casePick = this.interactable(pick, {
      prompt: 'Take the signal emitter', distance: 2.9, once: true,
      onInteract: () => {
        this.caseGlow.visible = false;
        this.#takeEmitter();
      },
    });
  }

  /** Two blue recharge cells: one past the case, one on the way to the cabin. */
  #buildCells() {
    const spots = [new THREE.Vector3(pathX(-37) + 0.5, 0, -37), new THREE.Vector3(pathX(-55) - 0.9, 0, -55)];
    const glowTex = glowTexture();
    this.cells = spots.map((p, i) => {
      const mesh = buildRechargeCell();
      mesh.position.copy(p).setY(0.35);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex, color: new THREE.Color(0.3, 0.7, 1.6), depthWrite: false, transparent: true, blending: THREE.AdditiveBlending,
      }));
      glow.position.y = 0.15;
      glow.scale.setScalar(0.8);
      mesh.add(glow);
      this.root.add(mesh);
      return { mesh, taken: false, phase: i * 2 };
    });
  }
}

const _up = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _guide = new THREE.Vector3();

function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
