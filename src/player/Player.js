import * as THREE from 'three';
import { RAPIER } from '../core/Physics.js';
import { events } from '../core/EventBus.js';

const CFG = {
  radius: 0.3,
  halfHeight: 0.55, // capsule cylinder half height -> total height 1.7 m
  eyeHeight: 1.6, // above the feet
  walkSpeed: 3.2,
  sprintSpeed: 5.4,
  crouchSpeed: 1.5,
  crouchDrop: 0.6, // eye height drop when crouching
  groundAccel: 12,
  airAccel: 2.5,
  jumpSpeed: 4.6,
  gravity: 15,
  lookSensitivity: 0.0022,
  stepLength: { walk: 1.05, sprint: 1.45 }, // metres per footstep
  bobAmount: { walk: 0.032, sprint: 0.05 },
  bobSide: 0.022,
};

const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _wish = new THREE.Vector3();

/**
 * First-person controller on Rapier's KinematicCharacterController.
 * Movement runs in fixed 60 Hz steps (fixedUpdate); the camera interpolates between
 * steps (updateCamera) so it stays smooth at any frame rate.
 */
export class Player {
  constructor({ camera, input }) {
    this.camera = camera;
    this.input = input;
    this.cfg = CFG;

    this.yaw = 0;
    this.pitch = 0;
    this.velocity = new THREE.Vector3();
    this.grounded = false;
    this.sprinting = false;
    this.crouching = false;
    this.crouchK = 0; // smoothed 0..1 for the camera
    this.jumpBuffer = 0;
    this.enabled = false;

    this.prevPos = new THREE.Vector3(); // capsule centre, previous fixed step
    this.currPos = new THREE.Vector3(); // capsule centre, latest fixed step
    this.position = new THREE.Vector3(); // interpolated feet position (read by other systems)
    this.horizontalSpeed = 0;

    this.bobPhase = 0;
    this.bobWeight = 0;
    this.bobOffset = new THREE.Vector3();
    this.landDip = 0;
    this.landDipVel = 0;
    this.surface = 'dirt';
  }

  get centreToFeet() {
    return this.cfg.halfHeight + this.cfg.radius;
  }

  /** Creates the body in a (new) physics world and places the player at the spawn. */
  attach(physics, spawn = {}) {
    const { world } = physics;
    this.physics = physics;
    const p = spawn.position ?? new THREE.Vector3(0, 0, 0);
    this.spawn = { position: p.clone(), yaw: spawn.yaw ?? 0, pitch: spawn.pitch ?? 0 };

    const centre = { x: p.x, y: p.y + this.centreToFeet + 0.05, z: p.z };
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(centre.x, centre.y, centre.z));
    this.collider = world.createCollider(RAPIER.ColliderDesc.capsule(this.cfg.halfHeight, this.cfg.radius), this.body);

    const cc = world.createCharacterController(0.02);
    cc.setUp({ x: 0, y: 1, z: 0 });
    cc.setMaxSlopeClimbAngle((46 * Math.PI) / 180);
    cc.setMinSlopeSlideAngle((50 * Math.PI) / 180);
    cc.enableAutostep(0.35, 0.2, true);
    cc.enableSnapToGround(0.3);
    cc.setSlideEnabled(true);
    this.controller = cc;

    this.currPos.set(centre.x, centre.y, centre.z);
    this.prevPos.copy(this.currPos);
    this.velocity.set(0, 0, 0);
    this.yaw = this.spawn.yaw;
    this.pitch = this.spawn.pitch;
    this.grounded = false;
    this.updateCamera(1, 0);
  }

  /** Mouse look (+ arrow keys), applied every rendered frame for minimum latency. */
  look(dt = 0) {
    if (!this.enabled) return;
    const s = this.cfg.lookSensitivity;
    const inp = this.input;
    const keyYaw = (inp.isDown('ArrowLeft') ? 1 : 0) - (inp.isDown('ArrowRight') ? 1 : 0);
    const keyPitch = (inp.isDown('ArrowUp') ? 1 : 0) - (inp.isDown('ArrowDown') ? 1 : 0);
    this.yaw -= inp.mouseDX * s - keyYaw * 1.9 * dt;
    this.pitch -= inp.mouseDY * s - keyPitch * 1.4 * dt;
    this.pitch = THREE.MathUtils.clamp(this.pitch, -1.53, 1.53);
    if (this.input.wasPressed('Space')) this.jumpBuffer = 0.15;
  }

  fixedUpdate(dt) {
    if (!this.controller || this.frozen) return; // N2: hidden in a locker / held in a grab
    const inp = this.input;
    const on = this.enabled;
    const fwdAxis = on ? (inp.isDown('KeyW') ? 1 : 0) - (inp.isDown('KeyS') ? 1 : 0) : 0;
    const sideAxis = on ? (inp.isDown('KeyD') ? 1 : 0) - (inp.isDown('KeyA') ? 1 : 0) : 0;

    _fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    _wish.set(0, 0, 0).addScaledVector(_fwd, fwdAxis).addScaledVector(_right, sideAxis);
    const moving = _wish.lengthSq() > 0;
    if (moving) _wish.normalize();

    // Crouch: C or Ctrl (C is the safe default: Ctrl+W closes the browser tab).
    this.crouching = on && (inp.isDown('KeyC') || inp.isDown('ControlLeft') || inp.isDown('ControlRight'));
    this.sprinting = on && moving && fwdAxis > 0 && !this.crouching && (inp.isDown('ShiftLeft') || inp.isDown('ShiftRight'));
    if (this.slowT > 0) this.slowT -= dt; // the Listener's scream: legs like lead for a moment
    const speed = (this.crouching ? this.cfg.crouchSpeed : this.sprinting ? this.cfg.sprintSpeed : this.cfg.walkSpeed) * (this.slowT > 0 ? 0.45 : 1);
    const accel = this.grounded ? this.cfg.groundAccel : this.cfg.airAccel;
    const k = Math.min(1, accel * dt);
    this.velocity.x += (_wish.x * speed - this.velocity.x) * k;
    this.velocity.z += (_wish.z * speed - this.velocity.z) * k;

    // Vertical
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    if (this.grounded) {
      if (this.jumpBuffer > 0 && !this.crouching) {
        this.velocity.y = this.cfg.jumpSpeed;
        this.jumpBuffer = 0;
        events.emit('player:jump');
      } else {
        this.velocity.y = -1; // keeps contact on slopes/steps
      }
    } else {
      this.velocity.y -= this.cfg.gravity * dt;
    }

    const desired = { x: this.velocity.x * dt, y: this.velocity.y * dt, z: this.velocity.z * dt };
    this.controller.computeColliderMovement(this.collider, desired);
    const m = this.controller.computedMovement();

    const wasGrounded = this.grounded;
    const fallSpeed = -this.velocity.y;
    this.grounded = this.controller.computedGrounded();
    if (this.grounded && !wasGrounded && fallSpeed > 2) {
      events.emit('player:land', { speed: fallSpeed });
      this.landDipVel -= Math.min(0.9, fallSpeed * 0.12);
    }
    if (this.velocity.y > 0 && m.y < desired.y * 0.5) this.velocity.y = 0; // bumped head

    this.prevPos.copy(this.currPos);
    this.currPos.set(this.currPos.x + m.x, this.currPos.y + m.y, this.currPos.z + m.z);
    this.body.setNextKinematicTranslation(this.currPos);
    this.horizontalSpeed = Math.hypot(m.x, m.z) / dt;

    if (this.currPos.y < -30) this.respawn();
  }

  /** N2: puts the feet at `p` (hiding spots, QTE shove); velocity cleared. */
  teleport(p) {
    this.currPos.set(p.x, p.y + this.centreToFeet + 0.05, p.z);
    this.prevPos.copy(this.currPos);
    this.velocity.set(0, 0, 0);
    this.horizontalSpeed = 0;
    this.body?.setTranslation(this.currPos, true);
  }

  /** N2: a quick push that respects walls (QTE dodges). */
  nudge(v) {
    if (!this.controller || !this.collider) return;
    this.controller.computeColliderMovement(this.collider, { x: v.x, y: 0, z: v.z });
    const m = this.controller.computedMovement();
    this.currPos.x += m.x;
    this.currPos.z += m.z;
    this.body.setNextKinematicTranslation(this.currPos);
  }

  respawn() {
    const p = this.spawn.position;
    this.currPos.set(p.x, p.y + this.centreToFeet + 0.05, p.z);
    this.prevPos.copy(this.currPos);
    this.velocity.set(0, 0, 0);
    this.body.setTranslation(this.currPos, true);
    this.yaw = this.spawn.yaw;
  }

  /** Interpolates the camera between physics steps and applies head bob. */
  updateCamera(alpha, dt) {
    this.position.lerpVectors(this.prevPos, this.currPos, alpha);
    this.position.y -= this.centreToFeet;

    // Head bob: phase advances with distance travelled, one footstep per half cycle.
    const moving = this.grounded && this.horizontalSpeed > 0.6;
    this.bobWeight += ((moving ? 1 : 0) - this.bobWeight) * Math.min(1, dt * 8);
    if (moving) {
      const stride = this.sprinting ? this.cfg.stepLength.sprint : this.cfg.stepLength.walk;
      const before = Math.floor(this.bobPhase / Math.PI);
      this.bobPhase += ((this.horizontalSpeed * dt) / stride) * Math.PI;
      if (Math.floor(this.bobPhase / Math.PI) !== before) {
        events.emit('player:footstep', { surface: this.surface, sprint: this.sprinting, crouch: this.crouching });
      }
    }
    const amp = (this.sprinting ? this.cfg.bobAmount.sprint : this.cfg.bobAmount.walk) * (this.crouching ? 0.5 : 1);
    this.bobOffset.set(
      Math.sin(this.bobPhase) * this.cfg.bobSide * this.bobWeight,
      -Math.cos(this.bobPhase * 2) * amp * this.bobWeight,
      0,
    );

    // Landing dip: damped spring back to 0.
    if (dt > 0) {
      this.crouchK += ((this.crouching ? 1 : 0) - this.crouchK) * Math.min(1, dt * 10);
      this.landDipVel += (-this.landDip * 120 - this.landDipVel * 14) * dt;
      this.landDip += this.landDipVel * dt;
    }

    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.position.copy(this.position);
    this.camera.position.y += this.cfg.eyeHeight - this.crouchK * this.cfg.crouchDrop + this.landDip * 0.12;
    // side bob in camera space
    _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    this.camera.position.addScaledVector(_right, this.bobOffset.x);
    this.camera.position.y += this.bobOffset.y;
  }
}
