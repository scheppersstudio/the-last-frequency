import * as THREE from 'three';
import { BaseScene } from './BaseScene.js';

const W = 3; // corridor width
const H = 3; // ceiling height
const LEN = 30; // corridor length (z: 0 -> -LEN)
const ROOM = 6;
const DOOR = 1.4;
const T = 0.2; // wall thickness
const ROOMS = [
  { z: -6, side: -1 },
  { z: -15, side: 1 },
  { z: -24, side: -1 },
];

/**
 * Scene 2 — STUB facility: one corridor + 3 rooms built from boxes, ready to be
 * replaced by a GLB environment. Lit by emissive ceiling panels and a few
 * non-shadow point lights (the moon is disabled indoors).
 */
export class FacilityScene extends BaseScene {
  constructor(game) {
    super(game);
    this.spawn = { position: new THREE.Vector3(0, 0, -1), yaw: 0 };
    this.env = {
      fogColor: 0x05060a, fogDensity: 0.07, moonIntensity: 0, sky: false,
      hemiIntensity: 0.15, hemiSky: 0x303844, hemiGround: 0x0a0a0a,
    };
    this.surface = 'concrete';
    this.ambience = 'facility_hum';
    this.flickerLights = [];
  }

  async load() {
    const loader = this.game.loader;
    const [wallMat, floorMat] = await Promise.all([
      loader.pbrMaterial('facility_wall', { color: 0x4a4d50, roughness: 0.85 }),
      loader.pbrMaterial('facility_floor', { color: 0x2a2b2c, roughness: 0.75, metalness: 0.1 }),
    ]);
    const ceilMat = new THREE.MeshStandardMaterial({ color: 0x2c2e30, roughness: 0.9 });
    const propMat = await loader.pbrMaterial('metal_rust', { color: 0x3d4238, roughness: 0.7, metalness: 0.3 });
    propMat.color.multiplyScalar(0.6);
    const box = (s, p, m = wallMat, o) => this.box(s, p, m, { cast: false, ...o });

    // Floor & ceiling over the whole footprint
    box([2 * (W / 2 + ROOM) + 1, T, LEN + 3], [0, -T / 2, -LEN / 2], floorMat);
    box([2 * (W / 2 + ROOM) + 1, T, LEN + 3], [0, H + T / 2, -LEN / 2], ceilMat);

    // Corridor side walls with door gaps
    for (const side of [-1, 1]) {
      const doors = ROOMS.filter((r) => r.side === side).map((r) => r.z).sort((a, b) => b - a);
      let from = 1.5;
      for (const dz of [...doors, null]) {
        const to = dz === null ? -LEN : dz + DOOR / 2;
        const len = from - to;
        if (len > 0.01) box([T, H, len], [side * (W / 2 + T / 2), H / 2, from - len / 2]);
        if (dz !== null) {
          box([T, H - 2.2, DOOR], [side * (W / 2 + T / 2), 2.2 + (H - 2.2) / 2, dz], wallMat); // lintel
          from = dz - DOOR / 2;
        }
      }
    }
    box([W + 2 * T, H, T], [0, H / 2, 1.5 + T / 2]); // start wall
    box([W + 2 * T, H, T], [0, H / 2, -LEN - T / 2]); // end wall

    // Rooms
    for (const r of ROOMS) {
      const inner = W / 2;
      const outer = inner + ROOM;
      const cx = r.side * (inner + ROOM / 2);
      box([T, H, ROOM], [r.side * (outer + T / 2), H / 2, r.z]); // back wall
      box([ROOM, H, T], [cx, H / 2, r.z + ROOM / 2 + T / 2]);
      box([ROOM, H, T], [cx, H / 2, r.z - ROOM / 2 - T / 2]);
      // placeholder props
      box([1.6, 0.8, 0.8], [cx + r.side * 1.5, 0.4, r.z - 2], propMat);
      box([0.9, 1.8, 0.6], [cx + r.side * 2.3, 0.9, r.z + 2.2], propMat);
      this.#ceilingLight(cx, r.z, 0.55);
    }

    // Corridor lights: emissive panels everywhere, real point lights on a few.
    for (let z = -3; z > -LEN; z -= 6) this.#ceilingLight(0, z, z === -15 ? 0.2 : 1);
    this.#pointLight(0, -4, 0xc8dcff, 4);
    this.#pointLight(0, -16, 0xc8dcff, 4, true);
    this.#pointLight(0, -27, 0xc8dcff, 4);
    this.#pointLight(ROOMS[1].side * 4.5, ROOMS[1].z, 0xff3322, 2.5); // red emergency light

    // Terminal in room 2
    const term = this.box([0.6, 0.45, 0.08], [ROOMS[1].side * 3.2, 1.05, ROOMS[1].z - 2],
      new THREE.MeshStandardMaterial({ color: 0x0a1410, emissive: 0x3dff8a, emissiveIntensity: 0.8 }), { collider: false });
    this.interactable(term, {
      prompt: 'Read terminal',
      onInteract: () => this.game.dialogue.say([
        { speaker: 'Log 14', text: 'Signal strength rising again. The relay is transmitting on its own.' },
        { speaker: 'Log 14', text: 'Reactor access is at the end of the corridor.' },
      ]),
    });

    // Door to the reactor
    const door = this.box([1.4, 2.2, 0.08], [0, 1.1, -LEN + 0.05], new THREE.MeshStandardMaterial({ color: 0x5a3a20, roughness: 0.6, metalness: 0.6 }), { collider: false });
    this.interactable(door, {
      prompt: 'Go down to the reactor',
      once: true,
      onInteract: () => {
        this.game.objectives.complete('find-reactor');
        this.game.scenes.load('reactor');
      },
    });
  }

  start() {
    this.game.objectives.set('find-reactor', 'Find the reactor access');
  }

  update(dt) {
    super.update(dt);
    for (const l of this.flickerLights) {
      const f = Math.sin(this.time * 23) * Math.sin(this.time * 7.3) > 0.6 ? 0.15 : 1;
      l.intensity = l.userData.base * f;
    }
  }

  #ceilingLight(x, z, strength) {
    const mat = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xdde8ff, emissiveIntensity: 2.2 * strength });
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.04, 0.3), mat);
    panel.position.set(x, H - 0.02, z);
    this.root.add(panel);
  }

  #pointLight(x, z, color, intensity, flicker = false) {
    const l = new THREE.PointLight(color, intensity, 9, 1.8);
    l.position.set(x, H - 0.3, z);
    l.castShadow = false;
    l.userData.base = intensity;
    if (flicker) this.flickerLights.push(l);
    this.root.add(l);
  }
}
