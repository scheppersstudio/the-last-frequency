import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BaseScene } from './BaseScene.js';
import { assets } from '../core/assets.js';
import { fitGLB, instancedFromGLB, buildCellarHatch } from './forest/props.js';
import { mergeGLB } from '../world/forest/props.js';
import { rng } from './facility/dressing.js';
import { radioSong } from '../audio/radioSong.js';
import { tapeTexture } from './forest/crash.js';

/**
 * Ending A epilogue, "The Silence Ends" (C3): the RESULT of the choice, not the car. A small dawn
 * valley of its own, filmed by END_A_DAWN (src/data/cutscenes.js) in five fixed shots:
 *   ep_dawn      the dead forest at sunrise; colour flows back into the trees (endA_mara)
 *   ep_tower     birds flying past the radio tower
 *   ep_facility  the cabin and the hatch to the facility, quiet and still in the mist
 *   ep_town      a town far below: windows light up one by one, a radio somewhere plays a song
 *   ep_radio     Elias's radio on a rock, tuned to her, silent; one last breath of static
 * Everything that moves is driven from the shot stages (stage.js forwards them to stageEnter /
 * stageUpdate here). No player control.
 */
const SUN = new THREE.Vector3(0.97, 0.16, 0.12).normalize(); // east: side light on the forest, the town lit from the right
const TOWER = new THREE.Vector3(-30, 0, -30);
const CABIN = new THREE.Vector3(24, 0, -4);
const ROCK = new THREE.Vector3(3, 0, 24);
const TOWN = new THREE.Vector3(-6, 0, 132);
const HATCH = new THREE.Vector3(CABIN.x + 3.5, 0, CABIN.z - 4.5);
// camera spots (x, z): the forest keeps clear of them
const CAMS = { dawn: [-2, 10], tower: [TOWER.x + 16, TOWER.z + 22], facility: [HATCH.x + 7, HATCH.z - 6.2], town: [-1, 34] };
const RADIO_CAM = new THREE.Vector3(-0.28, 0.17, -0.36); // the radio close-up, from its centre
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Ground height: a meadow ridge that falls away north into the valley where the town is. */
function heightAt(x, z) {
  const fall = -Math.min(17, Math.max(0, z - 30) * 0.24);
  const hills = smooth(165, 240, z) * 28 + smooth(50, 110, Math.abs(x) - (z > 40 ? 30 : 200)) * 10;
  return fall + hills + Math.sin(x * 0.07) * Math.cos(z * 0.05) * 0.8;
}

function modelPaths() {
  const pick = (...names) => assets.first(...names.map((n) => `assets/models/${n}.glb`));
  return {
    green: ['pine_01', 'spruce_01', 'conifer_01'].map((n) => pick(n)).filter(Boolean),
    dead: ['tree_dead_01', 'tree_dead_02', 'dead_pine_01'].map((n) => pick(n)).filter(Boolean),
    tower: pick('tower'), cabin: pick('cabin_wood', 'cabin'), radio: pick('radio', 'radio_prc152'), rock: pick('rock_01'), sign: pick('warning_sign'),
  };
}

/** Warm the model cache while END_A plays, so the white before the dawn is short. */
export function preloadEpilogue(loader) {
  const p = modelPaths();
  for (const path of [...p.green, ...p.dead, p.tower, p.cabin, p.radio, p.rock, p.sign]) if (path) loader.tryGLB(path);
}

export class EpilogueScene extends BaseScene {
  constructor(game) {
    super(game);
    this.noCheckpoint = true;
    this.spawn = { position: new THREE.Vector3(0, 0, 8), yaw: 0 };
    this.env = {
      fogColor: 0x5c5f6e, fogDensity: 0.0058, moonIntensity: 0.6, moonColor: 0xff9a6a, moonDir: [SUN.x, SUN.y, SUN.z],
      hemiIntensity: 0.55, hemiSky: 0x8a8aa0, hemiGround: 0x23201c, sky: false, hdri: false, exposure: 1.1,
    };
    this.surface = 'dirt';
    this.ambience = 'epilogue_dawn';
    this.t = 0;
    this.grade = { uSat: { value: 0 } };
  }

  async load() {
    const l = this.game.loader;
    const paths = modelPaths();
    const load = (p) => (p ? l.tryGLB(p) : Promise.resolve(null));
    const [ground, tower, cabin, radio, rock, sign, ...trees] = await Promise.all([
      l.pbrMaterial('forest_ground', { color: 0x4a4636, roughness: 0.95 }, [90, 90]),
      load(paths.tower), load(paths.cabin), load(paths.radio), load(paths.rock), load(paths.sign),
      ...paths.green.map(load), ...paths.dead.map(load),
    ]);
    const greens = trees.slice(0, paths.green.length).filter(Boolean);
    const deads = trees.slice(paths.green.length).filter(Boolean);

    this.sky = dawnSky();
    this.root.add(this.sky);
    this.#ground(this.#graded(ground));
    this.wall([600, 0.2, 600], [0, -0.1, 0]);
    this.#forest(greens, deads);
    this.#tower(tower);
    this.#facility(cabin, sign);
    this.#town();
    this.#radio(radio, rock);
    this.birds = buildBirds(12);
    this.birds.group.visible = false;
    this.root.add(this.birds.group);
    this.mist = buildMist();
    this.root.add(this.mist.group);
  }

  // --- set pieces ------------------------------------------------------------------------------

  #graded(material) {
    const m = material.clone();
    const grade = this.grade;
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uSat = grade.uSat;
      sh.fragmentShader = `uniform float uSat;\n${sh.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        { float l = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
          diffuseColor.rgb = mix(vec3(l) * vec3(0.82, 0.86, 0.95), diffuseColor.rgb, uSat); }`,
      )}`;
    };
    m.customProgramCacheKey = () => 'epilogue-grade';
    return m;
  }

  #gradeAll(object) {
    object.traverse((o) => {
      if (!o.isMesh || o.userData.keepColour) return;
      o.material = Array.isArray(o.material) ? o.material.map((m) => this.#graded(m)) : this.#graded(o.material);
    });
  }

  #ground(material) {
    const geo = new THREE.PlaneGeometry(600, 600, 200, 200).rotateX(-Math.PI / 2);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, heightAt(p.getX(i), p.getZ(i)));
    geo.computeVertexNormals();
    const floor = new THREE.Mesh(geo, material);
    floor.receiveShadow = true;
    this.root.add(floor);
  }

  #forest(greens, deads) {
    const r = rng(11);
    const clear = [[TOWER, 9], [CABIN, 9], [HATCH, 6], [ROCK, 9], ...Object.values(CAMS).map(([x, z]) => [new THREE.Vector3(x, 0, z), 9])];
    const spot = (x, z) => !clear.some(([c, rad]) => Math.hypot(x - c.x, z - c.z) < rad);
    const place = (n, area) => {
      const list = [];
      for (let tries = 0; list.length < n && tries < n * 6; tries++) {
        const x = area.x0 + r() * (area.x1 - area.x0);
        const z = area.z0 + r() * (area.z1 - area.z0);
        if (!spot(x, z)) continue;
        list.push({ position: new THREE.Vector3(x, heightAt(x, z) - 0.1, z), rotY: r() * 6.28, scale: 9 + r() * 6 });
      }
      return list;
    };
    const areas = [
      { x0: -70, x1: 60, z0: -90, z1: -12 }, // the forest north of the ridge (the dawn shot)
      { x0: 34, x1: 80, z0: -12, z1: 40 }, // round the cabin
      { x0: -80, x1: -30, z0: -10, z1: 120 }, // the valley's west side
      { x0: 30, x1: 90, z0: 40, z1: 130 }, // and east
      { x0: -50, x1: 40, z0: 150, z1: 200 }, // behind the town
    ];
    greens.forEach((tree, k) => {
      const list = areas.flatMap((a, i) => place(i === 0 ? 34 : 14, a));
      const g = instancedFromGLB(tree, list, { height: 1 }, 1);
      g.traverse((o) => o.isMesh && ((o.castShadow = k === 0), (o.receiveShadow = false)));
      this.#gradeAll(g);
      this.root.add(g);
    });
    deads.forEach((tree) => {
      // the dead ones stay further off, smaller: the grey that remains behind the green
      const list = place(8, { x0: -60, x1: 50, z0: -90, z1: -38 }).map((o) => ({ ...o, scale: o.scale * 0.55 }));
      const g = instancedFromGLB(tree, list, { height: 1 }, 1);
      this.#gradeAll(g);
      this.root.add(g);
    });
  }

  #tower(gltf) {
    if (!gltf) return;
    const tower = fitGLB(gltf, { height: 35 });
    tower.position.set(TOWER.x, heightAt(TOWER.x, TOWER.z) - 0.15, TOWER.z);
    tower.rotation.y = 0.5;
    tower.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material;
      if (m.transparent) Object.assign(m, { transparent: false, depthWrite: true, alphaTest: 0.2, side: THREE.DoubleSide });
      m.color.multiplyScalar(0.6);
      o.castShadow = true;
    });
    this.#gradeAll(tower);
    this.root.add(tower);
    // its warning lamp, now just a slow red blink at dawn
    this.beacon = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: new THREE.Color(3, 0.4, 0.3), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.beacon.scale.setScalar(1.6);
    this.beacon.position.set(TOWER.x, tower.position.y + 35.4, TOWER.z);
    this.beacon.userData.keepColour = true;
    this.root.add(this.beacon);
  }

  #facility(cabinGltf, signGltf) {
    const y = heightAt(CABIN.x, CABIN.z);
    if (cabinGltf) {
      const cabin = fitGLB(mergeGLB(cabinGltf), { width: 5 });
      cabin.position.set(CABIN.x, y - 0.08, CABIN.z);
      cabin.rotation.y = -0.6;
      cabin.traverse((o) => o.isMesh && ((o.castShadow = o.receiveShadow = true), o.material.color?.setRGB(0.7, 0.65, 0.6)));
      this.#gradeAll(cabin);
      this.root.add(cabin);
    }
    const metal = new THREE.MeshStandardMaterial({ color: 0x3a3d40, roughness: 0.5, metalness: 0.75 });
    const hatch = buildCellarHatch(metal);
    this.hatchPos = HATCH.clone().setY(heightAt(HATCH.x, HATCH.z));
    hatch.position.copy(this.hatchPos);
    hatch.rotation.y = 0.75;
    this.#gradeAll(hatch);
    this.root.add(hatch);
    if (signGltf) {
      const sign = fitGLB(signGltf, { height: 1.3 });
      sign.position.copy(this.hatchPos).add(new THREE.Vector3(1.4, 0, 1.3));
      sign.rotation.y = 0.75;
      this.#gradeAll(sign);
      this.root.add(sign);
    }
  }

  /** A small town in the valley: gabled houses, a church, a water tower, windows that can light. */
  #town() {
    const r = rng(23);
    const walls = [];
    const roofs = [];
    const windows = [];
    const tint = new THREE.Color();
    const addHouse = (x, z, w, d, h, rot) => {
      const y = heightAt(x, z);
      const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot), new THREE.Vector3(1, 1, 1));
      const box = new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0).toNonIndexed();
      tint.setHSL(0.07 + r() * 0.06, 0.18 + r() * 0.2, 0.42 + r() * 0.25);
      const cols = new Float32Array(box.attributes.position.count * 3);
      for (let i = 0; i < cols.length; i += 3) cols.set([tint.r, tint.g, tint.b], i);
      box.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      walls.push(box.applyMatrix4(m));
      const roof = gableRoof(w + 0.5, d + 0.5, h * 0.55).translate(0, h, 0).toNonIndexed();
      tint.setHSL([0.02, 0.03, 0.58, 0.08][Math.floor(r() * 4)], 0.25 + r() * 0.2, 0.2 + r() * 0.12); // red tile, rust, slate, brown
      const rc = new Float32Array(roof.attributes.position.count * 3);
      for (let i = 0; i < rc.length; i += 3) rc.set([tint.r, tint.g, tint.b], i);
      roof.setAttribute('color', new THREE.BufferAttribute(rc, 3));
      roofs.push(roof.applyMatrix4(m));
      if (r() < 0.7) {
        const ch = new THREE.BoxGeometry(0.6, 1.6, 0.6).translate(w * 0.25, h + h * 0.4, d * 0.2).toNonIndexed();
        ch.setAttribute('color', new THREE.BufferAttribute(new Float32Array(ch.attributes.position.count * 3).fill(0.32), 3));
        walls.push(ch.applyMatrix4(m));
      }
      // windows on the side that faces the ridge (-z), two rows when tall
      const rows = h > 4.2 ? [1.3, 3.4] : [1.4];
      for (const wy of rows) {
        for (let wx = -w / 2 + 1.1; wx <= w / 2 - 1; wx += 1.7) {
          if (r() < 0.25) continue;
          const at = new THREE.Vector3(wx, wy, -d / 2 - 0.03).applyMatrix4(m);
          windows.push({ at, rot, on: 0.3 + r() * 4.6 });
        }
      }
    };
    for (let i = 0; i < 64; i++) {
      const ring = Math.sqrt(r()) * 40;
      const a = r() * Math.PI * 2;
      const x = TOWN.x + Math.cos(a) * ring * 1.3;
      const z = TOWN.z + Math.sin(a) * ring * 0.8;
      addHouse(x, z, 5 + r() * 4, 6 + r() * 3, 3.2 + r() * 2.6, (r() - 0.5) * 0.5);
    }
    // the church on the green and its steeple
    addHouse(TOWN.x + 6, TOWN.z - 4, 7, 13, 7, 0.1);
    const sy = heightAt(TOWN.x + 6, TOWN.z - 11);
    const steeple = new THREE.BoxGeometry(3, 11, 3).translate(TOWN.x + 6, sy + 5.5, TOWN.z - 11).toNonIndexed();
    steeple.setAttribute('color', new THREE.BufferAttribute(new Float32Array(steeple.attributes.position.count * 3).fill(0.62), 3));
    walls.push(steeple);
    const spire = new THREE.ConeGeometry(2.4, 7, 4).rotateY(Math.PI / 4).translate(TOWN.x + 6, sy + 14.5, TOWN.z - 11).toNonIndexed();
    spire.setAttribute('color', new THREE.BufferAttribute(new Float32Array(spire.attributes.position.count * 3).fill(0.18), 3));
    roofs.push(spire);
    // a water tower at the edge
    const wt = new THREE.Vector3(TOWN.x - 34, 0, TOWN.z + 6);
    wt.y = heightAt(wt.x, wt.z);
    const metalParts = [new THREE.CylinderGeometry(3, 3, 3.4, 18).translate(wt.x, wt.y + 13, wt.z), new THREE.ConeGeometry(3.3, 1.6, 18).translate(wt.x, wt.y + 15.5, wt.z)];
    for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) metalParts.push(new THREE.CylinderGeometry(0.15, 0.15, 11.5).translate(wt.x + dx, wt.y + 5.75, wt.z + dz));

    const plain = (g) => {
      const n = g.index ? g.toNonIndexed() : g;
      for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'color') n.deleteAttribute(k);
      return n;
    };
    const wallMat = this.#graded(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, map: stripeTexture('siding') }));
    const roofMat = this.#graded(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, map: stripeTexture('tiles') }));
    const metalMat = this.#graded(new THREE.MeshStandardMaterial({ color: 0x8a8f94, roughness: 0.5, metalness: 0.6 }));
    const town = new THREE.Group();
    town.add(new THREE.Mesh(worldUV(mergeGeometries(walls.map(plain)), 0.5, 2.2), wallMat)); // a clapboard every ~45 cm
    town.add(new THREE.Mesh(worldUV(mergeGeometries(roofs.map(plain)), 0.8, 3), roofMat)); // tile rows
    town.add(new THREE.Mesh(mergeGeometries(metalParts.map(plain)), metalMat));
    town.traverse((o) => o.isMesh && (o.receiveShadow = true));
    this.root.add(town);

    // windows: dark until the town wakes; warm and bright enough to bloom when lit
    const win = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.85, 1.0), new THREE.MeshBasicMaterial({ toneMapped: false }), windows.length);
    win.userData.keepColour = true;
    const m = new THREE.Matrix4();
    windows.forEach((w, i) => {
      m.compose(w.at, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), w.rot + Math.PI), new THREE.Vector3(1, 1, 1));
      win.setMatrixAt(i, m);
      win.setColorAt(i, new THREE.Color(0.05, 0.05, 0.06));
    });
    this.windows = { mesh: win, list: windows };
    this.root.add(win);
  }

  #radio(radioGltf, rockGltf) {
    const y = heightAt(ROCK.x, ROCK.z);
    const rock = rockGltf ? fitGLB(rockGltf, { maxDim: 1 }, 1.3) : new THREE.Mesh(new THREE.DodecahedronGeometry(0.6), new THREE.MeshStandardMaterial({ color: 0x6a6660 }));
    rock.position.set(ROCK.x, y - 0.25, ROCK.z);
    rock.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = true));
    this.#gradeAll(rock);
    this.root.add(rock);
    rock.updateMatrixWorld(true);
    const top = new THREE.Box3().setFromObject(rock).max.y;
    const radio = radioGltf ? fitGLB(radioGltf, { maxDim: 1 }, 0.24) : new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, 0.04), new THREE.MeshStandardMaterial({ color: 0x1d2024 }));
    radio.position.set(ROCK.x - 0.05, top - 0.02, ROCK.z - 0.05);
    radio.rotation.set(-0.12, 2.6, 0.04);
    radio.traverse((o) => o.isMesh && (o.castShadow = true));
    this.root.add(radio);
    radio.updateMatrixWorld(true);
    this.radioObj = radio;
    this.radioBox = new THREE.Box3().setFromObject(radio);
    // its power LED: on, steady, waiting on her channel
    const led = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: new THREE.Color(0.4, 2.6, 0.9), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    led.scale.setScalar(0.012);
    led.position.copy(this.radioBox.getCenter(new THREE.Vector3())).setY(this.radioBox.max.y - 0.07);
    this.led = led;
    this.root.add(led);
    // its little screen lit, tuned to her: a soft green glow on the face
    // (the box includes the tall antenna: the body's middle is low in it)
    this.radioFace = new THREE.Vector3((this.radioBox.min.x + this.radioBox.max.x) / 2, this.radioBox.min.y + 0.065, (this.radioBox.min.z + this.radioBox.max.z) / 2);
    const glow = new THREE.PointLight(0x7dffb0, 0.012, 0.25, 2);
    glow.position.copy(this.radioFace).addScaledVector(RADIO_CAM.clone().normalize(), 0.09);
    this.radioGlow = glow;
    this.root.add(glow);
    // its screen, lit: her name on the channel, the signal line flat (nobody is talking)
    const eye = this.radioFace.clone().add(RADIO_CAM);
    const look = this.radioFace.clone().add(new THREE.Vector3(0, -0.015, 0)).sub(eye).normalize();
    const face = new THREE.Raycaster(eye, look, 0, 1).intersectObject(radio, true)[0];
    if (face?.face) {
      this.screen = screenTexture();
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.034), new THREE.MeshBasicMaterial({ map: this.screen.tex, toneMapped: false, transparent: true }));
      const n = face.face.normal.clone().transformDirection(face.object.matrixWorld);
      screen.position.copy(face.point).addScaledVector(n, 0.0015);
      screen.lookAt(screen.position.clone().add(n));
      screen.userData.keepColour = true;
      this.root.add(screen);
    }
    // and Elias's tape from the car, stuck to the rock, the arrow pointing at the radio
    const tape = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.037), new THREE.MeshStandardMaterial({ map: tapeTexture(), roughness: 0.85, alphaTest: 0.5, side: THREE.DoubleSide }));
    const c = this.radioFace;
    const toCam = RADIO_CAM.clone().setY(0).normalize();
    const from = c.clone().addScaledVector(toCam, 0.11).add(new THREE.Vector3(0, 0.3, 0));
    const hit = new THREE.Raycaster(from, new THREE.Vector3(0, -1, 0), 0, 1.2).intersectObject(rock, true)[0];
    tape.position.copy(hit?.point ?? from.setY(top)).add(new THREE.Vector3(0, 0.004, 0));
    const n = hit?.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
    tape.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    tape.rotateZ(Math.atan2(c.z - tape.position.z, c.x - tape.position.x) * -1 + Math.PI);
    tape.userData.keepColour = true;
    this.tape = tape;
    this.root.add(tape);
  }

  // --- camera anchors --------------------------------------------------------------------------

  /** Fixed shots of END_A_DAWN. */
  cutsceneAnchor(id) {
    const at = (x, yUp, z) => new THREE.Vector3(x, heightAt(x, z) + yUp, z);
    switch (id) {
      case 'epilogue.dawn': return { position: at(CAMS.dawn[0], 2.6, CAMS.dawn[1]), target: at(7, 6.5, -45) }; // the sun just off the right edge, light across the trees
      case 'epilogue.tower': return { position: at(CAMS.tower[0], 1.4, CAMS.tower[1]), target: new THREE.Vector3(TOWER.x, heightAt(TOWER.x, TOWER.z) + 17, TOWER.z) };
      case 'epilogue.facility': return { position: at(CAMS.facility[0], 1.35, CAMS.facility[1]), target: at(HATCH.x * 0.65 + CABIN.x * 0.35, 0.7, HATCH.z * 0.65 + CABIN.z * 0.35) };
      case 'epilogue.town': return { position: at(CAMS.town[0], 3.2, CAMS.town[1]), target: new THREE.Vector3(TOWN.x, heightAt(TOWN.x, TOWN.z) + 5, TOWN.z) };
      case 'epilogue.radio': {
        const c = this.radioFace;
        return { position: c.clone().add(RADIO_CAM), target: c.clone().add(new THREE.Vector3(0, -0.015, 0)) };
      }
      default: return null;
    }
  }

  // --- shot stages (forwarded by stage.js) ---------------------------------------------------

  stageEnter(id) {
    const a = this.game.audio;
    this.inDawn = id === 'ep_dawn';
    if (id === 'ep_tower') {
      const v = this.cutsceneAnchor('epilogue.tower');
      const dir = v.target.clone().sub(v.position).normalize();
      const right = new THREE.Vector3().crossVectors(dir, THREE.Object3D.DEFAULT_UP).normalize();
      Object.assign(this.birds, {
        t: 0,
        start: v.position.clone().addScaledVector(dir, 27).addScaledVector(right, -22).add(new THREE.Vector3(0, 4, 0)),
        vel: right.multiplyScalar(8).add(new THREE.Vector3(0, 0.6, 0)),
      });
      this.birds.group.visible = true;
      a.play('dawn_birdsong', { volume: 0.55, jitter: false });
    } else if (id === 'ep_town') {
      a.endingTrack = null; // the score steps back: from here it's the radio in the town
      this.song = radioSong(a, 'radio_song_dawn', { volume: 0.32, fadeIn: 3 });
      this.windows.t = 0;
    } else if (id === 'ep_radio') {
      this.song?.stop(3.2);
    }
  }

  stageUpdate(id, t) {
    if (id === 'ep_town' && this.windows) this.windows.t = t;
    if (id !== 'ep_radio') return;
    // one last breath of static on her channel, then nothing
    if (t > 3.3 && !this.breathed) {
      this.breathed = true;
      this.game.audio.staticBurst(0.9, 0.045, 2200);
      this.game.mark('radio_silent');
    }
    if (this.led) this.led.material.opacity = !this.breathed ? 1 : t < 3.7 ? 0.4 + Math.random() * 0.8 : 0.85;
    this.screen?.draw(this.breathed && t < 3.9 ? (t - 3.3) / 0.6 : 0, t);
  }

  /** Older callers (stage 'radio_dash'): the radio goes silent. */
  radioOff() {
    this.game.mark('radio_silent');
  }

  update(dt) {
    super.update(dt);
    this.t += dt;
    const t = this.t;
    // sunrise over the whole epilogue: colour returns in the first shot, the light keeps warming
    const rise = smooth(0, 30, t);
    const sunUp = smooth(1.5, 11, t); // the light comes up with the colour, in the first shot
    this.grade.uSat.value = 0.04 + 0.96 * smooth(2.6, 10.5, t); // after the white has cleared, so it's seen
    const env = this.game.environment;
    // the dawn shot gets its own stronger sunrise on the trees; it eases off for the wider shots after
    this.dawnBoost = Math.max(0, (this.dawnBoost ?? 1) - (this.inDawn === false ? dt * 0.5 : 0));
    env.moonLight.intensity = 0.35 + sunUp * (1.9 + this.dawnBoost * 1.6) + rise * 0.6;
    env.moonLight.color.setHSL(0.06 + rise * 0.03, 0.9 - rise * 0.35, 0.62 + rise * 0.14);
    env.hemi.intensity = 0.45 + sunUp * (0.7 + this.dawnBoost * 0.6) + rise * 0.3;
    env.hemi.color.lerpColors(HEMI0, HEMI1, rise);
    env.scene.fog?.color.lerpColors(FOG0, FOG1, rise); // cold grey-blue to a warm haze (no green on the way)
    this.sky.material.uniforms.uRise.value = rise;
    if (this.beacon) this.beacon.material.opacity = Math.sin(t * 2.2) > 0.6 ? 0.9 : 0.08;
    this.#updateBirds(dt);
    this.#updateWindows();
    this.mist?.update(dt);
  }

  #updateBirds(dt) {
    const b = this.birds;
    if (!b?.group.visible || !b.start) return;
    b.t += dt;
    for (const bird of b.list) {
      bird.obj.position.copy(b.start).addScaledVector(b.vel, b.t).add(bird.offset);
      bird.obj.position.y += Math.sin(b.t * 1.3 + bird.phase) * 0.3;
      bird.obj.lookAt(_v.copy(bird.obj.position).add(b.vel));
      const flap = Math.sin(b.t * bird.rate + bird.phase) * 0.7;
      bird.left.rotation.z = flap;
      bird.right.rotation.z = -flap;
    }
  }

  #updateWindows() {
    const w = this.windows;
    if (!w || w.t === undefined) return;
    let changed = false;
    w.list.forEach((win, i) => {
      const k = smooth(win.on, win.on + 0.5, w.t);
      if (win.k === k) return;
      win.k = k;
      changed = true;
      _c.setRGB(0.05 + k * 2.8, 0.05 + k * 1.75, 0.06 + k * 0.7);
      w.mesh.setColorAt(i, _c);
    });
    if (changed) w.mesh.instanceColor.needsUpdate = true;
  }

  dispose() {
    this.song?.stop(0.5);
    super.dispose();
  }
}

const _v = new THREE.Vector3();
const HEMI0 = new THREE.Color(0x7c8098);
const HEMI1 = new THREE.Color(0xe6cdb4);
const FOG0 = new THREE.Color(0x5c5f6e);
const FOG1 = new THREE.Color(0xc9b4a2);
const _c = new THREE.Color();

// --- small builders ---------------------------------------------------------------------------------

/** World-space UVs (u along x + z, v up), so siding and tiles keep one size on every house. */
function worldUV(geo, su, sv) {
  const p = geo.attributes.position;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    uv[i * 2] = (p.getX(i) + p.getZ(i)) * su;
    uv[i * 2 + 1] = p.getY(i) * sv;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

/** Small tiling textures for the town: 'siding' (clapboards) or 'tiles' (roof rows). Multiplied by the vertex colour. */
function stripeTexture(kind) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = rng(kind === 'tiles' ? 51 : 52);
  const grad = g.createLinearGradient(0, 0, 0, 64);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.85, kind === 'tiles' ? '#c9c9c9' : '#e4e4e4');
  grad.addColorStop(0.9, '#6a6a6a'); // the shadow line under each board / row
  grad.addColorStop(1, '#9a9a9a');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  if (kind === 'tiles') {
    g.fillStyle = 'rgba(0,0,0,0.25)';
    for (let x = 0; x < 64; x += 16) g.fillRect(x, 0, 2, 58); // tile joints
  }
  for (let i = 0; i < 160; i++) {
    g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${0.04 + r() * 0.06})`;
    g.fillRect(r() * 64, r() * 64, 1 + r() * 6, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/** A gable roof as a closed prism (w across, d deep, h tall), base at y = 0. */
function gableRoof(w, d, h) {
  const shape = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]);
  return new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2);
}

/** A flock: dark silhouettes, a body and two flapping wings each. */
function buildBirds(n) {
  const r = rng(31);
  const mat = new THREE.MeshBasicMaterial({ color: 0x15161a, side: THREE.DoubleSide });
  // a swept wing in two panels (inner up, outer bent down and back): the "M" of a bird far off
  const wing = (s) => {
    const rootF = [0, 0, 0.1];
    const rootB = [0, 0, -0.08];
    const elbowF = [s * 0.38, 0.07, 0.07];
    const elbowB = [s * 0.36, 0.06, -0.06];
    const tip = [s * 0.82, -0.04, -0.16];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...rootF, ...rootB, ...elbowB, ...rootF, ...elbowB, ...elbowF, ...elbowF, ...elbowB, ...tip], 3));
    g.computeVertexNormals();
    return g;
  };
  const tail = new THREE.BufferGeometry();
  tail.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.12, -0.07, 0, -0.3, 0.07, 0, -0.3], 3));
  const body = new THREE.SphereGeometry(0.07, 6, 4).scale(0.8, 0.7, 2.4);
  const lw = wing(1);
  const rw = wing(-1);
  const group = new THREE.Group();
  const list = [];
  for (let i = 0; i < n; i++) {
    const obj = new THREE.Group();
    obj.add(new THREE.Mesh(body, mat), new THREE.Mesh(tail, mat));
    const left = new THREE.Mesh(lw, mat);
    const right = new THREE.Mesh(rw, mat);
    obj.add(left, right);
    obj.scale.setScalar(2.1 + r() * 0.7);
    group.add(obj);
    list.push({ obj, left, right, phase: r() * 6.28, rate: 6 + r() * 3, offset: new THREE.Vector3((r() - 0.5) * 9, (r() - 0.5) * 4, (r() - 0.5) * 8) });
  }
  return { group, list, t: 0, start: null, vel: null };
}

/** Low drifting morning mist: soft billboards hugging the ground, sliding slowly. */
function buildMist() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,.5)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  const r = rng(41);
  const group = new THREE.Group();
  const puffs = [];
  for (let i = 0; i < 40; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xf4e6d8, transparent: true, opacity: 0.1 + r() * 0.08, depthWrite: false }));
    const near = i < 16; // round the cabin and the hatch; the rest along the valley floor
    const px = near ? CABIN.x - 14 + r() * 26 : -60 + r() * 110;
    const pz = near ? CABIN.z - 16 + r() * 26 : 70 + r() * 70;
    const size = near ? 7 + r() * 6 : 22 + r() * 16;
    s.scale.set(size, size * 0.32, 1);
    s.position.set(px, heightAt(px, pz) + size * 0.08, pz);
    group.add(s);
    puffs.push({ s, v: 0.12 + r() * 0.2 });
  }
  return {
    group,
    update(dt) {
      for (const p of puffs) p.s.position.x += p.v * dt;
    },
  };
}

/** The radio's little LCD: "MARA" on the channel and a signal line; draw(breath 0..1) ripples it once. */
function screenTexture() {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 108;
  const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const draw = (breath = 0, t = 0) => {
    g.fillStyle = '#0e2418';
    g.fillRect(0, 0, 160, 108);
    g.fillStyle = 'rgba(150, 255, 190, 0.9)';
    g.font = '600 30px Rajdhani, sans-serif';
    g.letterSpacing = '6px';
    g.textAlign = 'center';
    g.fillText('MARA', 82, 44);
    g.letterSpacing = '0px';
    g.font = '600 13px Rajdhani, sans-serif';
    g.fillStyle = 'rgba(150, 255, 190, 0.55)';
    g.fillText('CH 07  ·  RX', 80, 64);
    g.strokeStyle = 'rgba(150, 255, 190, 0.85)';
    g.lineWidth = 2;
    g.beginPath();
    const amp = breath > 0 && breath < 1 ? Math.sin(breath * Math.PI) * 9 : 0;
    for (let x = 12; x <= 148; x += 3) g.lineTo(x, 86 + Math.sin(x * 0.35 + t * 30) * amp * Math.sin(((x - 12) / 136) * Math.PI));
    g.stroke();
    tex.needsUpdate = true;
  };
  draw();
  return { tex, draw };
}

function softDot() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

/** The dawn sky: night blue lifting to a warm horizon as uRise goes 0 → 1, the sun climbing. */
function dawnSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uRise: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uRise;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y, -0.2, 1.0);
        vec3 sunDir = normalize(vec3(0.97, 0.02 + uRise * 0.16, 0.12));
        float d = max(dot(vDir, sunDir), 0.0);
        float sun = pow(d, 900.0) * 6.0 + pow(d, 24.0) * 0.9 + pow(d, 4.0) * 0.25;
        vec3 horizon = mix(vec3(0.55, 0.42, 0.48), vec3(1.0, 0.72, 0.52), uRise);
        vec3 zenith = mix(vec3(0.12, 0.15, 0.26), vec3(0.42, 0.55, 0.72), uRise);
        vec3 col = mix(horizon, zenith, smoothstep(0.0, 0.5, h));
        col = mix(horizon * 0.8, col, smoothstep(-0.12, 0.04, h));
        col += vec3(1.5, 0.95, 0.55) * sun * (0.5 + uRise * 0.7);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(480, 32, 16), mat);
  m.renderOrder = -1;
  return m;
}
