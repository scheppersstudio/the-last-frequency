import * as THREE from 'three';
import { BaseScene } from './BaseScene.js';

const R = 12; // room radius
const H = 10;
const SEGMENTS = 20;

/**
 * Scene 3 — STUB reactor room: round hall with a glowing transmitter core and a console
 * that triggers the (stub) ending. Will be replaced by a GLB environment.
 */
export class ReactorScene extends BaseScene {
  constructor(game) {
    super(game);
    this.spawn = { position: new THREE.Vector3(0, 0, R - 2), yaw: 0 };
    this.env = {
      fogColor: 0x04080a, fogDensity: 0.05, moonIntensity: 0, sky: false,
      hemiIntensity: 0.2, hemiSky: 0x1d3440, hemiGround: 0x050505,
    };
    this.surface = 'metal';
    this.ambience = 'reactor_drone';
  }

  async load() {
    const wallMat = await this.game.loader.pbrMaterial('reactor_wall', { color: 0x3a3f44, roughness: 0.6, metalness: 0.6 }, [1, 1]);
    const floorMat = await this.game.loader.pbrMaterial('reactor_floor', { color: 0x222629, roughness: 0.55, metalness: 0.7 }, [1, 1]);

    const floor = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.5, R + 0.5, 0.2, 40), floorMat);
    floor.position.y = -0.1;
    floor.receiveShadow = true;
    this.root.add(floor);
    this.wall([2 * R + 2, 0.2, 2 * R + 2], [0, -0.1, 0]);
    this.box([2 * R + 2, 0.2, 2 * R + 2], [0, H, 0], wallMat, { cast: false });

    // Ring wall made of segments
    const segW = ((2 * Math.PI * R) / SEGMENTS) * 1.02;
    for (let i = 0; i < SEGMENTS; i++) {
      const a = (i / SEGMENTS) * Math.PI * 2;
      this.box([segW, H, 0.4], [Math.sin(a) * R, H / 2, Math.cos(a) * R], wallMat, { rotY: a, cast: false });
    }

    // Core
    this.coreMat = new THREE.MeshStandardMaterial({ color: 0x0a1a20, emissive: 0x4fd8ff, emissiveIntensity: 1.3 });
    const core = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, H - 1, 24), this.coreMat);
    core.position.y = (H - 1) / 2;
    this.root.add(core);
    const cageMat = new THREE.MeshStandardMaterial({ color: 0x2b2f33, roughness: 0.4, metalness: 0.9 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      this.box([0.15, H - 1, 0.15], [Math.sin(a) * 2.2, (H - 1) / 2, Math.cos(a) * 2.2], cageMat, { collider: false });
    }
    this.physics.addCylinder(new THREE.Vector3(0, H / 2, 0), 2.6, H); // keep the player off the core

    this.coreLight = new THREE.PointLight(0x4fd8ff, 30, 22, 1.6);
    this.coreLight.position.set(0, 3, 0);
    this.root.add(this.coreLight);

    // Console
    const consoleGroup = new THREE.Group();
    this.root.add(consoleGroup);
    this.box([1.2, 1, 0.6], [0, 0.5, 5], cageMat, { parent: consoleGroup });
    const screen = this.box([0.9, 0.35, 0.02], [0, 1.15, 5.2],
      new THREE.MeshStandardMaterial({ color: 0x050a0a, emissive: 0xff6a3d, emissiveIntensity: 1.2 }), { collider: false, parent: consoleGroup });
    screen.rotation.x = -0.5;
    this.interactable(consoleGroup, {
      prompt: 'Shut down the transmitter',
      once: true,
      onInteract: () => {
        this.game.objectives.complete('shutdown');
        this.game.endings.trigger('silence');
      },
    });
  }

  start() {
    this.game.objectives.set('shutdown', 'Shut down the transmitter');
  }

  update(dt) {
    super.update(dt);
    const pulse = 0.75 + Math.sin(this.time * 2.1) * 0.25;
    this.coreMat.emissiveIntensity = 1.3 * pulse;
    this.coreLight.intensity = 30 * pulse;
  }
}
