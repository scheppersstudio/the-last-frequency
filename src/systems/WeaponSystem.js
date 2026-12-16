import * as THREE from 'three';
import { events } from '../core/EventBus.js';
import { buildCannonModel } from '../player/cannonModel.js';

const MAX_CHARGES = 6;
const COOLDOWN = 0.45;
const RECHARGE_TIME = 5; // s per charge
const COMBAT_RECHARGE = 1.2; // s per charge while an encounter runs
const RANGE = 60;
const CANNON = { start: 5, max: 8, chargeTime: 1, cooldown: 0.7, range: 70 };

const _origin = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _muzzle = new THREE.Vector3();

/**
 * Two weapon slots, switched with 1 / 2 or the mouse wheel:
 *  1 SIGNAL EMITTER (left mouse): blue energy pulse, hit-scan resolved when the visible bolt
 *    arrives. 6 charges, 1 per shot, 0.45 s cooldown, +1 charge every 5 s (1.2 s during an
 *    encounter), recharge cells add more.
 *  2 RESONANCE CANNON (found in the Deep's armory): hold left mouse 1 s to charge, release for a
 *    heavy beam (instant). Kills an Echo / Crawler in one, a Brute in two, staggers the boss and
 *    cracks its weak points. 5 cells to start, max 8, pickups refill. Releasing early vents.
 * Non-lethal look: Echoes glitch and dissolve, nothing bleeds.
 *
 * While the scanner is open the radio comes up in the left hand (ViewModel) and the weapon stays out. The cannon's held visual is a procedural
 * placeholder (player/cannonModel.js) registered as the view-model's 'cannon' item unless one exists.
 * Events: weapon:pulse, cannon:equip, cannon:charge {state, level}, cannon:fire, cannon:vent,
 * cannon_charge, cannon_fire, cannon_empty.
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
    this.slot = 'emitter';
    this.cannon = { owned: false, ammo: CANNON.start, max: CANNON.max, charge: 0, charging: false, cooldown: 0 };
    this.damageScale = 1; // test hook (?smoke&dmg=N)
    // Pre-allocated muzzle flash (part of the light count from the start: no recompiles).
    this.flash = new THREE.PointLight(0x7cc4ff, 0, 7, 2);
    this.flash.castShadow = false;
    this.flash.position.set(0.22, -0.16, -0.8);
    this.camera.add(this.flash);
    this.flashT = 0;

    const vm = this.viewModel;
    if (!vm.items.cannon) {
      const model = buildCannonModel();
      model.visible = false;
      vm.items.cannon = model;
      vm.anchor.add(model);
    }

    events.on('scanner:toggle', ({ active }) => this.#onScanner(active));
  }

  get weaponHeld() {
    return this.viewModel.current === 'emitter' || this.viewModel.current === 'cannon';
  }

  reset() {
    this.charges = MAX_CHARGES;
    this.cooldown = 0;
    this.recharge = 0;
    this.slot = 'emitter';
    Object.assign(this.cannon, { owned: false, ammo: CANNON.start, charge: 0, charging: false, cooldown: 0 });
    this.#stopCharge(false);
    this.#hud();
  }

  unlock() {
    this.unlocked = true;
    this.#select(this.slot);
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

  /** The Resonance Cannon (armory pickup). silent: checkpoint restore. */
  grantCannon({ silent = false, ammo = null } = {}) {
    const c = this.cannon;
    c.owned = true;
    if (ammo !== null) c.ammo = Math.min(c.max, ammo);
    if (!silent) {
      this.slot = 'cannon';
      this.#select('cannon');
      events.emit('cannon:equip');
    }
    this.#hud();
  }

  addAmmo(n) {
    this.cannon.ammo = Math.min(this.cannon.max, this.cannon.ammo + n);
    this.#hud();
  }

  #select(slot, instant = false) {
    if (slot === 'cannon' && !this.cannon.owned) return;
    if (this.slot !== slot && this.cannon.charging) this.#stopCharge(true);
    this.slot = slot;
    this.viewModel.equip(slot, instant);
    if (slot === 'cannon') events.emit('cannon:equip');
  }

  /** The radio comes up in the left hand (ViewModel); the weapon stays out, a charge is dropped. */
  #onScanner(active) {
    if (active && this.cannon.charging) this.#stopCharge(true);
  }

  /** ViewModel shows/hides only its own items: the cannon slot follows `current` here. */
  #syncCannon() {
    const vm = this.viewModel;
    const model = vm.items.cannon;
    if (!model) return;
    model.visible = vm.current === 'cannon';
    if (model.visible) vm.hand = model.userData.hand ?? vm.hand;
  }

  update(dt, active) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    const c = this.cannon;
    c.cooldown = Math.max(0, c.cooldown - dt);
    if (this.flashT > 0) {
      this.flashT -= dt;
      this.flash.intensity = Math.max(0, this.flashT / 0.07) * (this.flashBig ? 22 : 9);
    } else this.flash.intensity = c.charging ? c.charge * c.charge * 4 : 0;
    this.flash.color.setHex(c.charging || this.flashBig ? 0xbfe4ff : 0x7cc4ff);

    if (this.unlocked && this.charges < this.max) {
      this.recharge += dt;
      // during an ambush the Echoes' static feeds the emitter: 2 s per charge instead of 5
      if (this.recharge >= (this.game.waves?.active() ? COMBAT_RECHARGE : RECHARGE_TIME)) {
        this.recharge = 0;
        this.charges++;
      }
    } else this.recharge = 0;
    this.viewModel.items.cannon?.userData.setCharge?.(c.charge, c.ammo < 1);
    this.#syncCannon();
    this.#hud();
    if (!active) {
      if (c.charging) this.#stopCharge(true);
      return;
    }

    // slot switching: 1 / 2 / wheel
    if (this.unlocked) {
      if (this.input.wasPressed('Digit1')) this.#select('emitter');
      if (this.input.wasPressed('Digit2')) this.#select('cannon');
      if (Math.abs(this.input.wheel) >= 0.5 && c.owned) this.#select(this.slot === 'emitter' ? 'cannon' : 'emitter');
    }
    if (!this.unlocked) return;
    const vm = this.viewModel;

    if (this.slot === 'cannon') return this.#updateCannon(dt);

    if (!this.input.wasPressed('Mouse0')) return;
    if (vm.current !== 'emitter' || vm.pending) {
      this.#select('emitter');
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

  #updateCannon(dt) {
    const c = this.cannon;
    const vm = this.viewModel;
    const held = this.input.isDown('Mouse0');
    if (this.input.wasPressed('Mouse0')) {
      if (vm.current !== 'cannon' || vm.pending) {
        this.#select('cannon');
        return;
      }
      if (c.cooldown > 0) return;
      if (c.ammo < 1) {
        this.game.audio.beep(180, 0.1, 0.1);
        c.cooldown = 0.35;
        events.emit('cannon_empty');
        this.game.ui.toast('RESONANCE CANNON — NO CELLS', 1.6);
        return;
      }
      c.charging = true;
      c.charge = 0;
      events.emit('cannon:charge', { state: 'start', level: 0 });
      events.emit('cannon_charge', { level: 0 });
    }
    if (!c.charging) return;
    if (held) {
      c.charge = Math.min(1, c.charge + dt / CANNON.chargeTime);
      events.emit('cannon:charge', { state: 'update', level: c.charge });
      this.viewModel.punch(-0.01 * c.charge); // slight pull-back as it winds up
      if (c.charge >= 1 && Math.random() < 0.3) this.game.shake(0.02);
      return;
    }
    // released
    if (c.charge >= 1) this.#fireCannon();
    else this.#stopCharge(true);
  }

  #stopCharge(vent) {
    const c = this.cannon;
    const was = c.charging;
    c.charging = false;
    c.charge = 0;
    if (!was) return;
    events.emit('cannon:charge', { state: 'stop', level: 0 });
    if (vent) {
      events.emit('cannon:vent');
      c.cooldown = 0.3;
    }
  }

  /** Shared hit-scan: nearest enemy (unless a wall is closer) or the wall point. */
  #trace(range) {
    const g = this.game;
    this.camera.getWorldPosition(_origin);
    this.camera.getWorldDirection(_dir);
    const enemyHit = g.enemies.raycast(_origin, _dir, range);
    const wall = g.physics?.castRay(_origin, _dir, range, g.player.collider, (c) => !g.enemies.ownsCollider(c));
    let dist = range;
    let hit = null;
    if (enemyHit && (!wall || enemyHit.distance <= wall.distance + 0.05)) {
      dist = enemyHit.distance;
      hit = enemyHit;
    } else if (wall) dist = wall.distance;
    this.lastShot = { enemy: enemyHit?.distance ?? null, wall: wall?.distance ?? null, hit: !!hit, part: hit?.part ?? null };
    this.shots = (this.shots ?? 0) + 1;
    const point = _origin.clone().addScaledVector(_dir, dist);
    return { hit, point, dist, hitWorld: !hit && dist < range };
  }

  #fire() {
    const g = this.game;
    this.cooldown = COOLDOWN;
    this.charges--;
    this.viewModel.punch(1);
    this.flashT = 0.07;
    this.flashBig = false;
    g.shake(0.12);
    g.audio.zap();
    const { hit, point, hitWorld } = this.#trace(RANGE);
    const target = hit?.enemy ?? null;
    _muzzle.set(0.2, -0.14, -0.75);
    this.camera.localToWorld(_muzzle);
    const normal = _dir.clone().negate();
    g.effects.bolt(_muzzle, point, () => {
      if (target && !target.dead) target.hit(1 * this.damageScale, point, { weapon: 'emitter', part: hit.part });
      if (target || hitWorld) g.effects.burst(point, { count: target ? 34 : 18, speed: target ? 3.5 : 2.2, normal });
    });
    events.emit('weapon:pulse', { origin: _origin.clone(), direction: _dir.clone(), target });
  }

  #fireCannon() {
    const g = this.game;
    const c = this.cannon;
    c.charging = false;
    c.charge = 0;
    c.ammo--;
    c.cooldown = CANNON.cooldown;
    this.cannonShots = (this.cannonShots ?? 0) + 1;
    events.emit('cannon:charge', { state: 'stop', level: 1 });
    this.viewModel.punch(1);
    this.flashT = 0.12;
    this.flashBig = true;
    g.shake(0.38);
    const { hit, point, hitWorld } = this.#trace(CANNON.range);
    const target = hit?.enemy ?? null;
    _muzzle.set(0.21, -0.17, -0.85);
    this.camera.localToWorld(_muzzle);
    g.combatFx?.beamShot(_muzzle, point);
    const normal = _dir.clone().negate();
    if (target && !target.dead) target.hit((target.cfg?.cannonDamage ?? 3) * this.damageScale, point, { weapon: 'cannon', part: hit.part });
    if (target || hitWorld) {
      g.effects.burst(point, { count: target ? 70 : 40, speed: target ? 5.5 : 3.5, normal, life: 0.8, size: 0.07 });
      if (hitWorld) g.combatFx?.dirt(point, { count: 14, normal, speed: 3 });
    }
    const payload = { origin: _origin.clone(), direction: _dir.clone(), target, point: point.clone() };
    events.emit('cannon:fire', payload);
    events.emit('cannon_fire', payload);
    if (c.ammo < 1) events.emit('cannon_empty');
  }

  #hud() {
    const c = this.cannon;
    this.game.ui.setWeapons({
      visible: this.unlocked,
      slot: this.slot,
      emitter: { n: this.charges, max: this.max, progress: this.recharge / RECHARGE_TIME },
      cannon: { owned: c.owned, ammo: c.ammo, max: c.max, charge: c.charge, charging: c.charging },
    });
  }
}
