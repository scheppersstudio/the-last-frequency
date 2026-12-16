import * as THREE from 'three';
import { BaseScene } from './BaseScene.js';
import { assets } from '../core/assets.js';
import { fitGLB, instancedFromGLB } from './forest/props.js';
import { rng } from './facility/dressing.js';

/**
 * Ending A epilogue: the forest at dawn. The crashed car, the radio on its hood; Mara's last line
 * comes through it, then the radio goes silent. A small clearing of its own (it does not touch the
 * main ForestScene) using the same GLBs. No player control: EndingSystem drives cinematicCamera().
 */
export class EpilogueScene extends BaseScene {
  constructor(game) {
    super(game);
    this.noCheckpoint = true;
    this.spawn = { position: new THREE.Vector3(0, 0, 8), yaw: 0 };
    this.env = {
      fogColor: 0x8c8790, fogDensity: 0.03, moonIntensity: 1.4, moonColor: 0xffc49a, moonDir: [0.75, 0.16, -0.64],
      hemiIntensity: 0.75, hemiSky: 0xd8c0b0, hemiGround: 0x2a2620, sky: false, hdri: false, exposure: 1.15,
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
    // the car, the radio on the hood
    const carObj = car ? fitGLB(car, { length: 1 }, 4.6) : fallbackCar();
    carObj.rotation.y = 0.35;
    carObj.position.y = -0.16; // the crashed model's bbox reaches below the wheels: settle it in the grass
    this.root.add(carObj);
    carObj.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(carObj);
    const along = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), carObj.rotation.y);
    const len = bb.max.x - bb.min.x > bb.max.z - bb.min.z ? bb.max.x - bb.min.x : bb.max.z - bb.min.z;
    const spot = carObj.position.clone().addScaledVector(along, len * 0.3);
    const ray = new THREE.Raycaster(spot.clone().setY(5), new THREE.Vector3(0, -1, 0));
    const hit = ray.intersectObject(carObj, true)[0];
    spot.y = hit ? hit.point.y : bb.max.y * 0.7;
    const radioObj = radio ? fitGLB(radio, { maxDim: 1 }, 0.24) : fallbackRadio();
    radioObj.position.copy(spot);
    radioObj.rotation.y = carObj.rotation.y + 0.5;
    this.root.add(radioObj);
    this.radioPos = spot.clone().add(new THREE.Vector3(0, 0.1, 0));
    this.ledMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 2.6, 0.8) });
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), this.ledMat);
    led.position.copy(spot).add(new THREE.Vector3(0, 0.2, 0));
    this.root.add(led);
    this.radioGlow = new THREE.PointLight(0x7fffb0, 0.6, 2.5, 2);
    this.radioGlow.position.copy(led.position);
    this.root.add(this.radioGlow);
    this.carDir = along;
    // a ring of trees around the clearing
    const r = rng(5);
    trees.filter(Boolean).forEach((tree, k) => {
      const list = [];
      for (let i = 0; i < 14; i++) {
        const a = r() * Math.PI * 2;
        const d = 9 + r() * 24;
        list.push({ position: new THREE.Vector3(Math.sin(a) * d, 0, Math.cos(a) * d - 4), rotY: r() * 6, scale: 8 + r() * 5 });
      }
      const g = instancedFromGLB(tree, list, { height: 1 }, 1);
      g.traverse((o) => o.isMesh && ((o.castShadow = k === 0), (o.receiveShadow = false)));
      this.root.add(g);
    });
  }

  /** Slow dolly towards the radio on the hood. */
  cinematicCamera() {
    const target = this.radioPos;
    const side = new THREE.Vector3(-this.carDir.z, 0, this.carDir.x);
    const from = target.clone().addScaledVector(this.carDir, 2.6).addScaledVector(side, 2.2).setY(target.y + 0.9);
    const to = target.clone().addScaledVector(this.carDir, 0.9).addScaledVector(side, 0.7).setY(target.y + 0.35);
    let t = 0;
    return (dt, camera) => {
      t += dt;
      const k = Math.min(1, t / 15);
      const e = k * k * (3 - 2 * k);
      camera.position.lerpVectors(from, to, e);
      camera.position.y += Math.sin(t * 0.7) * 0.02;
      camera.lookAt(target);
    };
  }

  /** The radio goes silent. */
  radioOff() {
    this.radioOn = false;
    this.ledMat.color.setRGB(0.05, 0.08, 0.06);
    this.radioGlow.intensity = 0;
    this.game.audio.staticBurst(0.25, 0.08, 2600);
  }

  update(dt) {
    super.update(dt);
    if (!this.radioOn) return;
    this.crackleT -= dt;
    if (this.crackleT <= 0) {
      this.crackleT = 0.5 + Math.random() * 0.9;
      this.game.audio.staticBurst(0.12, 0.035, 2400);
    }
    this.radioGlow.intensity = 0.5 + Math.sin(this.time * 9) * 0.1;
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
