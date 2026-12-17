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
      this.kinds[type] = parts.map(({ geometry, material, ground = false }) => {
        const im = new THREE.InstancedMesh(geometry, material, CAP);
        im.userData.ground = ground; // glow ring: stays on the floor, no spin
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
        const ground = im.userData.ground;
        items.forEach((p, i) => {
          _q.setFromAxisAngle(_up, ground ? 0 : p.obj.rotation.y);
          _s.setScalar(p.obj.visible ? 1 : 0);
          if (ground) _s.multiplyScalar(0.92 + Math.sin(this.time * 2.2 + p.phase) * 0.08); // breathes with the bob
          _v.copy(p.obj.position);
          if (ground) _v.y = p.base + 0.03;
          im.setMatrixAt(i, _m.compose(_v, _q, _s));
        });
        im.count = items.length;
        // draw budget: only when one is out AND within 40 m (they are small; fog hides them beyond)
        const cam = this.game.camera.position;
        im.visible = items.some((p) => p.obj.visible && p.obj.position.distanceToSquared(cam) < 1600);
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
      p.obj.rotation.y = this.time * 0.9 + p.phase; // slow spin
      p.obj.position.y = p.base + 0.38 + Math.sin(this.time * 2.2 + p.phase) * 0.05;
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

/**
 * Med cell (13C): an energy cell, not a white tin. Brushed-steel end caps with collars and three
 * tie rods, a clear glass sleeve, a glowing green core with a bright filament, and a soft glow ring
 * on the floor. 4 instanced draws while any is out.
 */
function buildHealth() {
  const caps = [];
  for (const sy of [-1, 1]) {
    caps.push(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 16).translate(0, sy * 0.155, 0));
    caps.push(new THREE.CylinderGeometry(0.075, 0.09, 0.025, 16).translate(0, sy * 0.19, 0)); // collar
    caps.push(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 8).translate(0, sy * 0.215, 0)); // terminal
  }
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    caps.push(new THREE.CylinderGeometry(0.008, 0.008, 0.27, 5).translate(Math.cos(a) * 0.088, 0, Math.sin(a) * 0.088));
  }
  const glass = new THREE.CylinderGeometry(0.078, 0.078, 0.26, 18, 1, true);
  const core = mergeSimple([
    new THREE.CylinderGeometry(0.03, 0.03, 0.24, 10),
    new THREE.CylinderGeometry(0.05, 0.05, 0.012, 12).translate(0, 0.06, 0),
    new THREE.CylinderGeometry(0.05, 0.05, 0.012, 12).translate(0, -0.06, 0),
  ]);
  const ring = new THREE.PlaneGeometry(0.9, 0.9).rotateX(-Math.PI / 2);
  return [
    { geometry: mergeSimple(caps), material: new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.32, metalness: 0.9, emissive: 0x1a2a20, emissiveIntensity: 0.6 }) },
    { geometry: core, material: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 3.0, 1.3) }) },
    { geometry: glass, material: new THREE.MeshStandardMaterial({ color: 0x9fe8c0, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.28, emissive: 0x2a7a4a, emissiveIntensity: 0.5, depthWrite: false, side: THREE.DoubleSide }) },
    { geometry: ring, ground: true, material: glowRing(new THREE.Color(0.25, 1.0, 0.5)) },
  ];
}

/** Soft additive glow disc on the floor under a pickup. */
function glowRing(color) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,0.9)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.35)');
  grd.addColorStop(0.62, 'rgba(255,255,255,0.5)'); // faint ring at the edge of the pool
  grd.addColorStop(0.75, 'rgba(255,255,255,0.08)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 });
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
    { geometry: new THREE.PlaneGeometry(0.8, 0.8).rotateX(-Math.PI / 2), ground: true, material: glowRing(new THREE.Color(1.0, 0.7, 0.3)) },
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
