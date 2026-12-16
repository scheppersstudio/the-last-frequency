import * as THREE from 'three';
import { events } from '../core/EventBus.js';

const _v = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const CAP = 16; // per type

/**
 * Walk-over pickups: health canisters (+35 HP) and Resonance Cannon cells (+2 ammo).
 * One InstancedMesh per part per type (2 draws per type, however many are out), bob + spin,
 * optional respawn (boss arena crates).
 *   game.pickups.add('health' | 'ammo', position, { amount, respawn })
 * Cleared on every scene load. Emits 'pickup' {type, amount}.
 */
export class Pickups {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.time = 0;
    this.kinds = {};
    for (const [type, parts] of Object.entries({ health: buildHealth(), ammo: buildAmmo() })) {
      this.kinds[type] = parts.map(({ geometry, material }) => {
        const im = new THREE.InstancedMesh(geometry, material, CAP);
        im.count = 0;
        im.visible = false;
        im.frustumCulled = false;
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        game.scene.add(im);
        return im;
      });
    }
    events.on('scene:loading', () => this.clear());
  }

  add(type, position, { amount = type === 'health' ? 35 : 2, respawn = 0, id = null } = {}) {
    if (this.list.filter((p) => p.type === type).length >= CAP) return null;
    // obj: a plain transform (no meshes; the instanced meshes draw it)
    const obj = new THREE.Object3D();
    obj.position.copy(position);
    const p = { type, obj, base: position.y, amount, respawn, wait: 0, phase: Math.random() * 6, id };
    this.list.push(p);
    return p;
  }

  /** Ids/indices already taken (for scene checkpoint state). */
  taken() {
    return this.list.filter((p) => !p.obj.visible && !p.respawn).map((p) => p.id).filter((x) => x !== null);
  }

  clear() {
    this.list = [];
    this.#draw();
  }

  #draw() {
    for (const [type, meshes] of Object.entries(this.kinds)) {
      const items = this.list.filter((p) => p.type === type);
      for (const im of meshes) {
        items.forEach((p, i) => {
          _q.setFromAxisAngle(_up, p.obj.rotation.y);
          _s.setScalar(p.obj.visible ? 1 : 0);
          im.setMatrixAt(i, _m.compose(p.obj.position, _q, _s));
        });
        im.count = items.length;
        im.visible = items.some((p) => p.obj.visible);
        im.instanceMatrix.needsUpdate = true;
      }
    }
  }

  update(dt, live) {
    this.time += dt;
    const g = this.game;
    const pp = g.player.position;
    for (const p of this.list) {
      if (!p.obj.visible) {
        if (p.respawn && live && (p.wait -= dt) <= 0) {
          p.obj.visible = true;
          g.effects.burst(p.obj.position, { count: 16, speed: 1.4, life: 0.5 });
        }
        continue;
      }
      p.obj.rotation.y = this.time * 1.4 + p.phase;
      p.obj.position.y = p.base + 0.35 + Math.sin(this.time * 2.2 + p.phase) * 0.06;
      if (!live) continue;
      _v.copy(p.obj.position).setY(pp.y + 0.35);
      if (_v.distanceTo(pp) > 1.25 || Math.abs(p.base - pp.y) > 1.6) continue;
      if (!this.#take(p)) continue;
      p.obj.visible = false;
      p.wait = p.respawn;
    }
    this.#draw();
  }

  #take(p) {
    const g = this.game;
    if (p.type === 'health') {
      if (g.health.hp >= g.health.max - 0.5) return false; // full: leave it for later
      g.health.heal(p.amount);
      g.ui.toast(`MED CANISTER · +${p.amount}`, 1.8);
      g.audio.beep(900, 0.1, 0.1);
    } else {
      const w = g.weapon;
      if (!w.cannon.owned || w.cannon.ammo >= w.cannon.max) return false;
      w.addAmmo(p.amount);
      g.ui.toast(`RESONANCE CELL · +${p.amount}`, 1.8);
      g.audio.beep(1500, 0.08, 0.1);
    }
    g.effects.burst(p.obj.position, { count: 18, speed: 1.6, life: 0.5 });
    events.emit('pickup', { type: p.type, amount: p.amount });
    g.mark(`pickup_${p.type}`);
    return true;
  }
}

/** White canister with a glowing cross band (no red: it reads as a medkit by shape). */
function buildHealth() {
  const body = new THREE.CylinderGeometry(0.11, 0.11, 0.34, 12);
  const caps = new THREE.CylinderGeometry(0.125, 0.125, 0.05, 12);
  const cap2 = caps.clone().translate(0, 0.17, 0);
  caps.translate(0, -0.17, 0);
  const shell = mergeSimple([body, caps, cap2]);
  const band = mergeSimple([
    new THREE.BoxGeometry(0.235, 0.06, 0.02).translate(0, 0, 0.11),
    new THREE.BoxGeometry(0.06, 0.18, 0.02).translate(0, 0, 0.115),
    new THREE.BoxGeometry(0.235, 0.06, 0.02).translate(0, 0, -0.11),
    new THREE.BoxGeometry(0.06, 0.18, 0.02).translate(0, 0, -0.115),
  ]);
  return [
    { geometry: shell, material: new THREE.MeshStandardMaterial({ color: 0xd8dde2, roughness: 0.45, metalness: 0.3 }) },
    { geometry: band, material: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 2.6, 1.2) }) },
  ];
}

/** Resonance Cannon cell: dark casing, bright amber-white core. */
function buildAmmo() {
  const casing = mergeSimple([
    new THREE.BoxGeometry(0.2, 0.08, 0.3).translate(0, -0.1, 0),
    new THREE.BoxGeometry(0.2, 0.08, 0.3).translate(0, 0.1, 0),
    new THREE.BoxGeometry(0.04, 0.2, 0.04).translate(0.08, 0, 0.13),
    new THREE.BoxGeometry(0.04, 0.2, 0.04).translate(-0.08, 0, 0.13),
    new THREE.BoxGeometry(0.04, 0.2, 0.04).translate(0.08, 0, -0.13),
    new THREE.BoxGeometry(0.04, 0.2, 0.04).translate(-0.08, 0, -0.13),
  ]);
  const core = new THREE.CylinderGeometry(0.055, 0.055, 0.24, 10).rotateX(Math.PI / 2);
  return [
    { geometry: casing, material: new THREE.MeshStandardMaterial({ color: 0x23272c, roughness: 0.5, metalness: 0.8 }) },
    { geometry: core, material: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.2, 0.9) }) },
  ];
}

/** Tiny merge for non-indexed + indexed primitives (keeps this module free of addon imports). */
function mergeSimple(geos) {
  const parts = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  const count = parts.reduce((n, g) => n + g.attributes.position.count, 0);
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  let o = 0;
  for (const g of parts) {
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return out;
}
