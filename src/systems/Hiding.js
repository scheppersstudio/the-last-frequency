import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { events } from '../core/EventBus.js';
import { NOISE } from './NoiseSystem.js';
import { bark, barkAny } from './bark.js';
import { FOREST_HIDESPOTS } from '../world/forest/hidespots.js';

/**
 * N2 HIDING. Lockers (slatted view), under desks, behind crate stacks, in wall ducts, in bushes and a
 * hollow log. E to get in / out; the camera moves into the spot (limited look). Silent unless:
 *  - an Echo comes within 3.2 m: HOLD BREATH (Space, ~5 s of breath). Not holding: a breath escapes
 *    every ~2.5 s (noise 2.2 m); running out: a gasp (4 m).
 *  - an Echo that heard something close by may come and listen at the spot (Echo 'probe' state):
 *    a breath then and it pulls you out (QTE grab).
 * Spots per scene below (from scripts/hide-scan.mjs maps); the forest's come from
 * src/world/forest/hidespots.js. Events: hide:enter, hide:exit, hide:breath {level}.
 */
const SPOTS = {
  facility: [
    { kind: 'locker', x: -10.55, z: -10.6, yaw: Math.PI / 2 }, // generator room
    { kind: 'desk', x: 9.15, z: -21.4, yaw: -Math.PI / 2 }, // lab
    { kind: 'crate', x: -7.35, z: -37.6, yaw: Math.PI / 2 }, // containment hall, by the door
    { kind: 'locker', x: 7.4, z: -61, yaw: -Math.PI / 2 }, // containment hall, by the lift
    { kind: 'vent', x: -7.3, z: -61.2, yaw: Math.PI / 2 },
  ],
  tunnel: [
    { kind: 'crate', x: -1.45, z: -8, yaw: Math.PI / 2 },
    { kind: 'locker', x: -7.9, z: -26.5, yaw: Math.PI / 2 }, // armory
    { kind: 'locker', x: 1.55, z: -30, yaw: -Math.PI / 2 },
    { kind: 'crate', x: 1.45, z: -48, yaw: -Math.PI / 2 },
  ],
  reactor: [
    // the approach: against the outer wall either side of the entrance, looking at the core
    { kind: 'crate', x: -6.55, z: 12.45, yaw: Math.atan2(6.55, -12.45) },
    { kind: 'locker', x: 6.6, z: 12.5, yaw: Math.atan2(-6.6, -12.5) },
  ],
  forest: FOREST_HIDESPOTS,
};
/** eye: camera height · front: where an Echo stands to listen (m along the facing) · tip: on-screen hint. */
const KIND = {
  locker: { eye: 1.55, front: 1.0, tip: 'Locker' },
  desk: { eye: 0.55, front: 1.05, tip: 'Desk' },
  crate: { eye: 0.85, front: 1.75, tip: 'Crates' },
  vent: { eye: 0.42, front: 1.1, tip: 'Duct' },
  bush: { eye: 0.8, front: 1.45, tip: 'Bushes' },
  log: { eye: 0.5, front: 1.5, tip: 'Hollow log' },
};
const DANGER = 3.2; // m: an Echo this close to the spot -> hold your breath
const BREATH = { max: 5, regen: 0.35, every: 2.5 };
const LOOK = { yaw: 0.65, pitch: 0.35 };

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();

let mats = null;
function materials() {
  mats ??= {
    metal: new THREE.MeshStandardMaterial({ color: 0x2c333b, metalness: 0.55, roughness: 0.55 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x0b0d10, metalness: 0.3, roughness: 0.8 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x4d3b27, roughness: 0.9 }),
    woodDark: new THREE.MeshStandardMaterial({ color: 0x33271a, roughness: 0.95 }),
    leaf: new THREE.MeshStandardMaterial({ color: 0x1b2817, roughness: 1, flatShading: true }),
    bark: new THREE.MeshStandardMaterial({ color: 0x2b2117, roughness: 1, side: THREE.DoubleSide, flatShading: true }),
    tag: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 0.6, 1.0), fog: true }),
  };
  return mats;
}

/** One mesh per material (a locker is ~20 boxes): keeps the facility's draw count flat. */
function merge(group) {
  group.updateMatrixWorld(true);
  const by = new Map();
  for (const m of group.children) if (m.isMesh) (by.get(m.material) ?? by.set(m.material, []).get(m.material)).push(m);
  for (const [mat, list] of by) {
    if (list.length < 2) continue;
    const geos = list.map((m) => {
      const g = m.geometry.clone().applyMatrix4(m.matrix);
      return g.index ? g.toNonIndexed() : g;
    });
    const merged = new THREE.Mesh(mergeGeometries(geos), mat);
    merged.castShadow = merged.receiveShadow = true;
    geos.forEach((g) => g.dispose());
    for (const m of list) {
      m.removeFromParent();
      if (!m.geometry.userData.shared) m.geometry.dispose();
    }
    group.add(merged);
  }
  return group;
}

/** Local frame: origin = the hidden player's feet, +z = the way out. Returns {group, box: [size, centre]}. */
function build(kind) {
  const M = materials();
  const g = new THREE.Group();
  const box = (s, p, m, r = null) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(...s), m);
    b.position.set(...p);
    if (r) b.rotation.set(...r);
    b.castShadow = b.receiveShadow = true;
    g.add(b);
    return b;
  };
  switch (kind) {
    case 'locker': {
      box([0.78, 0.04, 0.62], [0, 2.0, 0], M.metal);
      box([0.04, 2.0, 0.62], [-0.37, 1.0, 0], M.metal);
      box([0.04, 2.0, 0.62], [0.37, 1.0, 0], M.metal);
      box([0.78, 2.0, 0.04], [0, 1.0, -0.29], M.metal);
      box([0.78, 0.06, 0.62], [0, 0.03, 0], M.metal);
      // the door: a frame with horizontal slats (you look out between them)
      box([0.7, 0.5, 0.03], [0, 0.35, 0.3], M.metal);
      box([0.7, 0.36, 0.03], [0, 1.8, 0.3], M.metal);
      box([0.06, 1.0, 0.03], [-0.32, 1.1, 0.3], M.metal);
      box([0.06, 1.0, 0.03], [0.32, 1.1, 0.3], M.metal);
      for (let i = 0; i < 7; i++) box([0.58, 0.05, 0.02], [0, 0.66 + i * 0.13, 0.3], M.metal, [0.5, 0, 0]);
      box([0.03, 0.14, 0.03], [0.26, 1.15, 0.33], M.dark);
      box([0.12, 0.03, 0.005], [0, 1.88, 0.318], M.tag); // faint blue tag: readable in the dark
      return { group: g, box: [[0.8, 2.05, 0.64], [0, 1.02, 0]] };
    }
    case 'desk': {
      box([1.5, 0.05, 0.8], [0, 0.76, 0], M.metal);
      for (const [x, z] of [[-0.7, -0.35], [0.7, -0.35], [-0.7, 0.35], [0.7, 0.35]]) box([0.05, 0.74, 0.05], [x, 0.37, z], M.dark);
      box([1.42, 0.6, 0.03], [0, 0.42, -0.36], M.dark); // modesty panel
      box([0.4, 0.03, 0.3], [0.35, 0.8, -0.1], M.dark); // a keyboard / papers
      return { group: g, box: [[1.5, 0.8, 0.8], [0, 0.4, 0]] };
    }
    case 'crate': {
      box([0.8, 0.8, 0.7], [-0.42, 0.4, 0.78], M.wood, [0, 0.05, 0]);
      box([0.8, 0.8, 0.7], [0.42, 0.4, 0.8], M.woodDark, [0, -0.04, 0]);
      box([0.72, 0.56, 0.62], [0.05, 1.08, 0.82], M.wood, [0, 0.12, 0]);
      box([0.6, 0.6, 0.6], [-0.95, 0.3, 0.15], M.woodDark, [0, 0.3, 0]);
      for (const x of [-0.42, 0.42]) box([0.84, 0.06, 0.04], [x, 0.4, 1.15], M.woodDark);
      return { group: g, box: [[1.75, 1.4, 0.75], [0, 0.7, 0.8]] };
    }
    case 'vent': {
      box([1.0, 0.05, 1.3], [0, 0.9, -0.1], M.metal);
      box([1.0, 0.05, 1.3], [0, 0.02, -0.1], M.metal);
      box([0.05, 0.9, 1.3], [-0.5, 0.45, -0.1], M.metal);
      box([0.05, 0.9, 1.3], [0.5, 0.45, -0.1], M.metal);
      for (let i = 0; i < 6; i++) box([0.92, 0.04, 0.02], [0, 0.14 + i * 0.13, 0.56], M.dark, [0.6, 0, 0]); // grille
      return { group: g, box: [[1.05, 0.95, 1.35], [0, 0.47, -0.1]] };
    }
    case 'bush': {
      const geo = new THREE.IcosahedronGeometry(1, 1);
      const rnd = (i) => Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * Math.PI * 2;
        const r = 0.75 + rnd(i) * 0.25;
        const m = new THREE.Mesh(geo, M.leaf);
        const s = 0.45 + rnd(i + 3) * 0.3;
        m.scale.set(s * 1.2, s, s * 1.2);
        m.position.set(Math.sin(a) * r, 0.35 + rnd(i + 7) * 0.5, Math.cos(a) * r * (Math.cos(a) > 0.6 ? 0.55 : 1));
        m.castShadow = true;
        g.add(m);
      }
      return { group: g, box: [[1.9, 1.2, 1.9], [0, 0.6, 0]] };
    }
    case 'log': {
      const geo = new THREE.CylinderGeometry(0.62, 0.7, 2.8, 9, 1, true).rotateX(Math.PI / 2);
      const m = new THREE.Mesh(geo, M.bark);
      m.position.set(0, 0.6, -0.65);
      m.rotation.z = 0.15;
      m.castShadow = m.receiveShadow = true;
      g.add(m);
      box([0.3, 0.3, 0.3], [0.5, 0.15, 0.85], M.bark, [0.3, 0.6, 0]);
      return { group: g, box: [[1.4, 1.25, 2.8], [0, 0.62, -0.65]] };
    }
    default:
      return { group: g, box: [[0.5, 0.5, 0.5], [0, 0.25, 0]] };
  }
}

export class Hiding {
  constructor(game) {
    this.game = game;
    this.spots = [];
    this.spot = null; // the one the player is in
    this.breath = BREATH.max;
    this.offs = [events.on('scene:loaded', ({ key, scene }) => this.#setup(key, scene))];
  }

  get hidden() {
    return !!this.spot;
  }

  #setup(key, scene) {
    const g = this.game;
    if (this.spot) {
      g.player.frozen = false;
      g.hudx?.setHidden(null);
      document.body.classList.remove('modal-open');
    }
    this.spot = null;
    this.spots = [];
    for (const def of SPOTS[key] ?? []) {
      const k = KIND[def.kind] ?? KIND.crate;
      const dir = new THREE.Vector3(Math.sin(def.yaw), 0, Math.cos(def.yaw));
      const pos = new THREE.Vector3(def.x, def.y ?? 0, def.z);
      const { group, box } = build(def.kind);
      merge(group);
      group.position.copy(pos);
      group.rotation.y = def.yaw;
      group.name = `hide-${def.kind}`;
      scene.root.add(group);
      group.updateMatrixWorld(true);
      _q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, def.yaw);
      const centre = new THREE.Vector3(...box[1]).applyQuaternion(_q).add(pos);
      const collider = g.physics.addBox(centre, new THREE.Vector3(...box[0]), { x: _q.x, y: _q.y, z: _q.z, w: _q.w });
      const spot = {
        kind: def.kind, pos, dir, yaw: def.yaw, group, collider,
        eye: pos.clone().setY(pos.y + k.eye),
        front: pos.clone().addScaledVector(dir, k.front),
        tip: k.tip,
      };
      spot.entry = g.interaction.register(group, { prompt: `Hide (${k.tip.toLowerCase()})`, distance: 2.4, ignore: collider, onInteract: () => this.enter(spot) });
      this.spots.push(spot);
    }
  }

  /** Nearest spot to a point (within r). */
  nearest(p, r = 3) {
    let best = null;
    let bd = r;
    for (const s of this.spots) {
      const d = s.front.distanceTo(p);
      if (d < bd) (bd = d), (best = s);
    }
    return best;
  }

  enter(spot) {
    const g = this.game;
    if (this.spot || g.qte?.active) return;
    this.spot = spot;
    this.breath = Math.max(this.breath, 2);
    this.holding = false;
    this.breathT = BREATH.every;
    this.danger = 0;
    this.look = { yaw: 0, pitch: -0.05 };
    this.enterT = 0;
    this.camFrom = g.camera.position.clone();
    this.vmHidden = g.viewModel?.hidden ?? false;
    g.viewModel?.setHidden?.(true);
    g.scanner?.toggle(false);
    g.player.frozen = true;
    g.player.teleport(spot.pos);
    spot.entry.enabled = false;
    // the door / branches: a small sound (an Echo right there hears it)
    g.noise?.emit(spot.pos, 2.6, 'hide', true);
    for (const e of g.enemies.list) if (e.lockT > 0 && e.feet.distanceTo(spot.pos) > 2.6) e.lockT = 0; // blind: it lost you
    events.emit('hide:enter', { kind: spot.kind });
    g.mark('hide_first');
    g.openModal(this.#modal());
    g.cameraOverride = (dt, cam) => this.#camera(dt, cam);
    g.hudx?.setHidden(spot.kind === 'log' ? 'vent' : spot.kind, null, false, '[E] LEAVE');
    document.body.classList.add('modal-open');
  }

  /** Leaves the spot (out the front). forced: pulled out by an Echo. */
  exit(forced = false) {
    const g = this.game;
    const spot = this.spot;
    if (!spot) return;
    this.spot = null;
    g.player.frozen = false;
    g.player.teleport(spot.front.clone().addScaledVector(spot.dir, forced ? -0.25 : 0));
    // face out of the spot
    g.player.yaw = Math.atan2(-spot.dir.x, -spot.dir.z) + this.look.yaw;
    g.player.pitch = 0;
    spot.entry.enabled = true;
    if (!this.vmHidden) g.viewModel?.setHidden?.(false);
    g.hudx?.setHidden(null);
    document.body.classList.remove('modal-open');
    g.cameraOverride = null;
    events.emit('hide:exit', { kind: spot.kind, forced });
    if (g.modal === this.modalObj) {
      this.modalObj.closing = true;
      g.closeModal();
    }
    if (!forced) g.noise?.emit(spot.front, 2.6, 'hide', true);
  }

  /** An Echo found you: dragged out, then the grab QTE (or a hit when there is no QTE). */
  pullOut(enemy) {
    const g = this.game;
    if (!this.spot) return;
    this.exit(true);
    g.shake(0.4);
    if (!g.qte?.grab(enemy, { force: true })) g.health.damage(20, enemy);
  }

  /** Echo search: a spot close by worth checking (the player is in it, or now and then an empty one). */
  spotToProbe(enemy) {
    if (enemy.kind === 'boss' || enemy.kind === 'crawler') return null;
    const near = this.spots.filter((s) => s.front.distanceTo(enemy.feet) < 7);
    if (!near.length) return null;
    if (this.spot && near.includes(this.spot)) {
      // it heard something here: likely to come and listen (more likely the closer the last sound was)
      const d = enemy.target.distanceTo(this.spot.pos);
      return Math.random() < (d < 4 ? 0.85 : 0.5) ? this.spot : null;
    }
    return Math.random() < 0.2 ? near[Math.floor(Math.random() * near.length)] : null;
  }

  #modal() {
    const self = this;
    this.modalObj = {
      live: true,
      open() {},
      close() {
        if (!this.closing && self.spot) self.exit(false); // Esc / another modal: step out
      },
      update(dt, input) {
        self.#updateHidden(dt, input);
      },
    };
    return this.modalObj;
  }

  #updateHidden(dt, input) {
    const g = this.game;
    const spot = this.spot;
    if (!spot) return;
    this.enterT += dt;
    // look round a little (mouse / arrows)
    const s = g.player.cfg.lookSensitivity;
    const ky = (input.isDown('ArrowLeft') ? 1 : 0) - (input.isDown('ArrowRight') ? 1 : 0);
    const kp = (input.isDown('ArrowUp') ? 1 : 0) - (input.isDown('ArrowDown') ? 1 : 0);
    this.look.yaw = THREE.MathUtils.clamp(this.look.yaw - input.mouseDX * s + ky * 1.2 * dt, -LOOK.yaw, LOOK.yaw);
    this.look.pitch = THREE.MathUtils.clamp(this.look.pitch - input.mouseDY * s + kp * 0.9 * dt, -LOOK.pitch, LOOK.pitch);
    // Echoes close to the spot
    let near = 0;
    let close = null;
    for (const e of g.enemies.list) {
      if (e.dead || e.state === 'dissolve' || e.kind === 'boss') continue;
      const d = e.feet.distanceTo(spot.pos);
      if (d < 14) near = Math.max(near, 1 - d / 14);
      if (d < DANGER && (!close || d < close.d)) close = { e, d };
    }
    const danger = !!close;
    const holding = danger && input.isDown('Space') && this.breath > 0;
    if (holding) {
      this.breath -= dt;
      if (this.breath <= 0) {
        // out of breath: a gasp
        this.breath = 0;
        g.noise?.emit(spot.pos, 4, 'breath', true);
        events.emit('hide:breath', { level: 1 });
        this.breathT = BREATH.every;
      }
    } else {
      this.breath = Math.min(BREATH.max, this.breath + BREATH.regen * dt);
      if (danger) {
        this.breathT -= dt;
        if (this.breathT <= 0) {
          this.breathT = BREATH.every * (0.8 + Math.random() * 0.6);
          g.noise?.emit(spot.pos, NOISE.breath, 'breath', true);
          events.emit('hide:breath', { level: 1 - close.d / DANGER });
        }
      }
    }
    if (holding !== this.holding) {
      this.holding = holding;
      if (holding) events.emit('hide:breath', { level: 0.2 }); // the breath in
    }
    // Mara / Elias whisper (only when nothing else is being said)
    if (danger && !this.dangerOn) {
      this.dangerOn = true;
      this.calmT = 0;
      barkAny(g, ['n_hide_02', 'n_hide_elias'], { cooldown: 40 });
    }
    if (!danger && this.dangerOn) {
      this.calmT += dt;
      if (this.calmT > 2.5 && near < 0.6) {
        this.dangerOn = false;
        bark(g, 'n_hide_03', { cooldown: 40 });
      }
    }
    if (this.wasNear && near === 0) bark(g, 'n_hide_04', { cooldown: 60 });
    this.wasNear = near > 0.3;
    g.hudx?.setHidden(spot.kind === 'log' ? 'vent' : spot.kind, danger ? this.breath / BREATH.max : null, holding, danger ? '' : '[E] LEAVE');
    if (input.wasPressed('KeyE') && this.enterT > 0.3) this.exit(false);
  }

  #camera(dt, cam) {
    const spot = this.spot;
    if (!spot) return;
    const k = Math.min(1, this.enterT / 0.35); // ease into the spot
    _v.copy(spot.eye).addScaledVector(spot.dir, 0.05);
    cam.position.lerpVectors(this.camFrom, _v, k * k * (3 - 2 * k));
    const yaw = Math.atan2(-spot.dir.x, -spot.dir.z) + this.look.yaw;
    cam.rotation.set(this.look.pitch + (this.holding ? Math.sin(this.enterT * 30) * 0.002 : 0), yaw, 0, 'YXZ');
  }

  /** Per frame: Mara's first tip when a spot is close and an Echo is about. */
  update(dt, playing) {
    const g = this.game;
    if (!playing || this.spot || !this.spots.length) return;
    this.tipT = (this.tipT ?? 0) - dt;
    if (this.tipT > 0) return;
    this.tipT = 1;
    const s = this.nearest(g.player.position, 5);
    if (s && g.enemies.list.some((e) => !e.dead && e.kind !== 'boss' && e.feet.distanceTo(g.player.position) < 18)) {
      bark(g, 'n_hide_01', { once: true });
      if (!this.hinted) {
        this.hinted = true;
        g.ui.setHint?.(`[E] HIDE — they can't see you, only hear you`);
        setTimeout(() => g.ui.setHint?.(null), 4000);
      }
    }
  }
}
