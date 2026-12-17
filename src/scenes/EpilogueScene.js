import * as THREE from 'three';
import { BaseScene } from './BaseScene.js';
import { assets } from '../core/assets.js';
import { fitGLB, instancedFromGLB } from './forest/props.js';
import { mergeGLB } from '../world/forest/props.js';
import { crumple, dressWreck } from './forest/crash.js';
import { rng } from './facility/dressing.js';

/**
 * Ending A epilogue: the forest road at dawn. The same crashed car nosed into its tree; Mara's last
 * line comes through the dashboard radio, then it goes silent. A small set of its own (it does not
 * touch the main ForestScene). No player control: END_A_DAWN in src/data/cutscenes.js films it.
 */
export class EpilogueScene extends BaseScene {
  constructor(game) {
    super(game);
    this.noCheckpoint = true;
    this.spawn = { position: new THREE.Vector3(0, 0, 8), yaw: 0 };
    this.env = {
      fogColor: 0x8c8790, fogDensity: 0.03, moonIntensity: 1.4, moonColor: 0xffc49a, moonDir: [0.75, 0.16, -0.64],
      hemiIntensity: 1.3, hemiSky: 0xd8c0b0, hemiGround: 0x2a2620, sky: false, hdri: false, exposure: 1.15,
    };
    this.surface = 'dirt';
    this.ambience = 'epilogue_dawn';
    this.radioOn = true;
    this.crackleT = 0;
  }

  async load() {
    const l = this.game.loader;
    const carPath = assets.first('assets/models/car_cadillac.glb', 'assets/models/car.glb');
    const treePaths = assets.find('assets/models', /^(pine|spruce|conifer|dead_pine|tree_dead)[_-]?\d*\.glb$/i).slice(0, 3);
    const radioPath = assets.first('assets/models/radio.glb', 'assets/models/radio_prc152.glb');
    const [car, radio, ground, ...trees] = await Promise.all([
      carPath ? l.tryGLB(carPath) : null,
      radioPath ? l.tryGLB(radioPath) : null,
      l.pbrMaterial('forest_ground', { color: 0x2c2a24, roughness: 0.95 }, [24, 24]),
      ...treePaths.map((p) => l.tryGLB(p)),
    ]);
    // ground + dawn sky
    const floor = new THREE.Mesh(new THREE.CircleGeometry(70, 48).rotateX(-Math.PI / 2), ground);
    floor.receiveShadow = true;
    this.root.add(floor);
    this.wall([140, 0.2, 140], [0, -0.1, 0]);
    this.root.add(dawnSky());
    // the road the wreck left, running past it
    const road = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 140).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3a3a3d, roughness: 0.92 }));
    road.position.set(-3.4, 0.01, 0);
    this.root.add(road);
    const line = new THREE.MeshStandardMaterial({ color: 0xb8ab84, roughness: 0.8 });
    for (let z = -60; z < 60; z += 6) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 2.6).rotateX(-Math.PI / 2), line);
      dash.position.set(-3.4, 0.02, z);
      this.root.add(dash);
    }
    // the same car, half off the road, nose in the tree, leaning
    const wreckCar = new THREE.Group();
    wreckCar.position.set(0.5, -0.13, 0);
    wreckCar.rotation.set(-0.05, -0.32, 0.07, 'YXZ');
    const model = car ? fitGLB(mergeGLB(car), { length: 5.3 }) : fallbackCar();
    model.rotation.y = Math.PI;
    model.traverse((o) => o.isMesh && Object.assign(o.material, { transparent: false, depthWrite: true, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.62, metalness: 0.3 }) && (o.castShadow = o.receiveShadow = true));
    wreckCar.add(model);
    this.root.add(wreckCar);
    crumple(wreckCar, model);
    const radioObj = radio ? fitGLB(radio, { maxDim: 1 }, 0.24) : fallbackRadio();
    const dashRadio = new THREE.Group();
    dashRadio.add(radioObj);
    this.wreck = dressWreck({ car: wreckCar, root: this.root, ground: () => 0, radio: dashRadio });
    this.wreckCar = wreckCar;
    // a ring of trees around the clearing
    const r = rng(5);
    trees.filter(Boolean).forEach((tree, k) => {
      const list = [];
      for (let i = 0; i < 14; i++) {
        const a = r() * Math.PI * 2;
        const d = 9 + r() * 24;
        const at = new THREE.Vector3(Math.sin(a) * d, 0, Math.cos(a) * d - 4);
        if (at.x > -7.5 && at.x < 0.5) at.x = at.x < -3.4 ? at.x - 5 : at.x + 7; // off the road
        list.push({ position: at, rotY: r() * 6, scale: 8 + r() * 5 });
      }
      if (k === 1) list.push({ position: wreckCar.localToWorld(new THREE.Vector3(0.62, 0, -2.75)).setY(0), rotY: 1, scale: 11 });
      for (let i = 0; i < 0; i++) {
      }
      const g = instancedFromGLB(tree, list, { height: 1 }, 1);
      g.traverse((o) => o.isMesh && ((o.castShadow = k === 0), (o.receiveShadow = false)));
      this.root.add(g);
    });
  }

  /** Fixed shots of src/data/cutscenes.js (END_A_DAWN). */
  cutsceneAnchor(id) {
    if (id === 'epilogue.seat') return this.wreck.seatView();
    if (id === 'epilogue.road') return { position: new THREE.Vector3(-4.3, 1.6, -5.6), target: new THREE.Vector3(0.3, 0.8, -0.6) };
    return null;
  }

  /** The radio goes silent. */
  radioOff() {
    this.radioOn = false;
    this.wreck.radioOff();
    this.game.audio.staticBurst(0.25, 0.08, 2600);
  }

  update(dt) {
    super.update(dt);
    this.wreck.update(dt);
    if (!this.radioOn) return;
    this.crackleT -= dt;
    if (this.crackleT <= 0) {
      this.crackleT = 0.5 + Math.random() * 0.9;
      this.game.audio.staticBurst(0.12, 0.035, 2400);
    }
  }
}

function dawnSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y, -0.2, 1.0);
        vec3 sunDir = normalize(vec3(0.75, 0.16, -0.64));
        float sun = pow(max(dot(vDir, sunDir), 0.0), 18.0);
        vec3 horizon = vec3(0.95, 0.66, 0.5);
        vec3 zenith = vec3(0.36, 0.42, 0.55);
        vec3 col = mix(horizon, zenith, smoothstep(0.0, 0.55, h));
        col = mix(vec3(0.55, 0.53, 0.57), col, smoothstep(-0.12, 0.06, h));
        col += vec3(1.4, 0.9, 0.55) * sun;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), mat);
  m.renderOrder = -1;
  return m;
}

function fallbackCar() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x2c3a3a, roughness: 0.6, metalness: 0.5 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.8, 1.8).translate(0, 0.7, 0), mat);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.6, 1.6).translate(-0.4, 1.4, 0), mat);
  g.add(body, cab);
  return g;
}

function fallbackRadio() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x1d2024, roughness: 0.5, metalness: 0.4 });
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.2, 0.05).translate(0, 0.1, 0), mat));
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.22).translate(0.03, 0.31, 0), mat));
  return g;
}
