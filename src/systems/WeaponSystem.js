import * as THREE from 'three';
import { events } from '../core/EventBus.js';

const MAX_CHARGES = 6;
const COOLDOWN = 0.45;
const RECHARGE_TIME = 5; // s per charge
const RANGE = 60;

const _origin = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _muzzle = new THREE.Vector3();

/**
 * Signal emitter (left mouse while held): blue energy pulse, hit-scan resolved when the
 * visible bolt arrives. 6 charges, 1 per shot, 0.45 s cooldown, +1 charge every 5 s,
 * recharge cells add more. Recoil kick, muzzle flash light (no shadows), static sparks
 * on impact. Non-lethal look: Echoes glitch and dissolve, nothing bleeds.
 *
 * The radio clips to the belt once the emitter is held; while the scanner is open the
 * view-model shows the radio, and switches back to the emitter when it closes or on fire.
 */
export class WeaponSystem {
  constructor(game) {
    this.game = game;
    this.input = game.input;
    this.viewModel = game.viewModel;
    this.camera = game.camera;
    this.unlocked = true; // the forest locks it until the supply case is opened
    this.charges = MAX_CHARGES;
    this.max = MAX_CHARGES;
    this.cooldown = 0;
    this.recharge = 0;
    this.radioPeek = false;
    // Pre-allocated muzzle flash (part of the light count from the start: no recompiles).
    this.flash = new THREE.PointLight(0x7cc4ff, 0, 7, 2);
    this.flash.castShadow = false;
    this.flash.position.set(0.22, -0.16, -0.8);
    this.camera.add(this.flash);
    this.flashT = 0;

    events.on('scanner:toggle', ({ active }) => this.#onScanner(active));
  }

  reset() {
    this.charges = MAX_CHARGES;
    this.cooldown = 0;
    this.recharge = 0;
    this.radioPeek = false;
    this.#hud();
  }

  unlock() {
    this.unlocked = true;
    this.viewModel.equip('emitter');
    this.#hud();
  }

  lock() {
    this.unlocked = false;
    this.#hud();
  }

  addCharges(n) {
    this.charges = Math.min(this.max, this.charges + n);
    this.#hud();
  }

  #onScanner(active) {
    if (!this.unlocked) return;
    if (active && this.viewModel.current === 'emitter') {
      this.radioPeek = true;
      this.viewModel.equip('radio');
    } else if (!active && this.radioPeek) {
      this.radioPeek = false;
      this.viewModel.equip('emitter');
    }
  }

  update(dt, active) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.flashT > 0) {
      this.flashT -= dt;
      this.flash.intensity = Math.max(0, this.flashT / 0.07) * 9;
    } else this.flash.intensity = 0;

    if (this.unlocked && this.charges < this.max) {
      this.recharge += dt;
      if (this.recharge >= RECHARGE_TIME) {
        this.recharge = 0;
        this.charges++;
      }
    } else this.recharge = 0;
    this.#hud();
    if (!active) return;

    if (this.input.wasPressed('Digit1')) {
      this.radioPeek = false;
      this.viewModel.equip('radio');
    }
    if (this.input.wasPressed('Digit2') && this.unlocked) {
      this.radioPeek = false;
      this.viewModel.equip('emitter');
    }
    if (!this.input.wasPressed('Mouse0') || !this.unlocked) return;
    if (this.viewModel.current !== 'emitter' || this.viewModel.pending) {
      this.radioPeek = false;
      this.viewModel.equip('emitter');
      return;
    }
    if (this.cooldown > 0) return;
    if (this.charges < 1) {
      this.game.audio.beep(220, 0.08, 0.08); // empty click
      this.cooldown = 0.25;
      return;
    }
    this.#fire();
  }

  #fire() {
    const g = this.game;
    this.cooldown = COOLDOWN;
    this.charges--;
    this.viewModel.punch(1);
    this.flashT = 0.07;
    g.shake(0.12);
    g.audio.zap();

    this.camera.getWorldPosition(_origin);
    this.camera.getWorldDirection(_dir);
    const enemyHit = g.enemies.raycast(_origin, _dir, RANGE);
    const wall = g.physics?.castRay(_origin, _dir, RANGE, g.player.collider, (c) => !g.enemies.ownsCollider(c));
    let dist = RANGE;
    let target = null;
    if (enemyHit && (!wall || enemyHit.distance <= wall.distance + 0.05)) {
      dist = enemyHit.distance;
      target = enemyHit.enemy;
    } else if (wall) dist = wall.distance;
    this.lastShot = { enemy: enemyHit?.distance ?? null, wall: wall?.distance ?? null, hit: !!target };
    this.shots = (this.shots ?? 0) + 1;
    const point = _origin.clone().addScaledVector(_dir, dist);
    const hitWorld = !target && dist < RANGE;
    _muzzle.set(0.2, -0.14, -0.75);
    this.camera.localToWorld(_muzzle);
    const normal = _dir.clone().negate();
    g.effects.bolt(_muzzle, point, () => {
      if (target && !target.dead) target.hit(1, point);
      if (target || hitWorld) g.effects.burst(point, { count: target ? 34 : 18, speed: target ? 3.5 : 2.2, normal });
    });
    events.emit('weapon:pulse', { origin: _origin.clone(), direction: _dir.clone(), target });
  }

  #hud() {
    this.game.ui.setCharges(this.unlocked, this.charges, this.max, this.recharge / RECHARGE_TIME);
  }
}
