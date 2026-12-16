import * as THREE from 'three';
import { Echo, ECHO_CFG } from './Echo.js';
import { events } from '../core/EventBus.js';

/**
 * Echo variants (same echo.glb, different body + numbers):
 *  Brute   — 1.3x, darker, slower, 6 emitter hits (2 cannon beams), hits for 25, roars.
 *  Crawler — 0.9x, low and hunched (Shamble), fast, 2 hits, screeches.
 *  Sleeper — an Echo standing in a containment tube; noise near it (walking upright, sprinting,
 *            shots) fills its stir meter until it breaks the glass. Crouching past is silent.
 */
const BRUTE_CFG = {
  ...ECHO_CFG,
  radius: 0.42, halfHeight: 0.9, height: 2.47,
  patrolSpeed: 0.85, chaseSpeed: 2.6, attackRange: 2.2, attackDamage: 25, attackWindup: 0.55, attackCooldown: 1.6,
  hitsToDissolve: 6, stunTime: 0.6, dissolveTime: 1.8, turnRate: 3.6, emergeTime: 2.4, cannonDamage: 3,
  interference: 26, interferenceGain: 1.15, ignoreLight: true,
};

export class Brute extends Echo {
  static SIZE = { height: 2.47 };
  static CFG = BRUTE_CFG;
  static KIND = 'brute';
  static TINT = 0.42;

  onStateChange(state, prev) {
    super.onStateChange(state, prev);
    if (state === 'detect') {
      this.game.shake(0.15);
      events.emit('brute_roar', { position: this.feet.clone(), enemy: this });
    }
  }

  onStrike() {
    this.game.shake(0.45);
  }

  clipSpeed(key, state, entry) {
    if (key === 'run' && state === 'chase') return 0.8;
    if (key === 'walk' && state === 'chase') return 1.3;
    return super.clipSpeed(key, state, entry);
  }
}

const CRAWLER_CFG = {
  ...ECHO_CFG,
  radius: 0.28, halfHeight: 0.42, height: 1.71,
  patrolSpeed: 1.4, chaseSpeed: 4.7, attackRange: 1.5, attackDamage: 10, attackWindup: 0.28, attackCooldown: 0.9,
  hitsToDissolve: 2, stunTime: 0.8, dissolveTime: 1.1, turnRate: 7, emergeTime: 1.4, cannonDamage: 2, hearSprint: 16,
};

export class Crawler extends Echo {
  static SIZE = { height: 1.71 };
  static CFG = CRAWLER_CFG;
  static KIND = 'crawler';
  static TINT = 0.8;
  static HUNCH = { squash: 0.7, lean: 0.38 };
  static STATE_CLIPS = { ...Echo.STATE_CLIPS, patrol: ['shamble', 'walk'], chase: ['shamble', 'run', 'walk'], detect: ['twitch', 'idle'] };

  constructor(game, opts) {
    super(game, opts);
    // the body is squashed: shrink the hit volume with it
    this.hitbox.scale.y = 0.72;
    this.hitbox.position.y *= 0.72;
  }

  onStateChange(state, prev) {
    super.onStateChange(state, prev);
    if (state === 'detect') events.emit('crawler_screech', { position: this.feet.clone(), enemy: this });
  }

  clipSpeed(key, state, entry) {
    if (key === 'shamble' && state === 'chase') return 2.9;
    return super.clipSpeed(key, state, entry);
  }
}

const SLEEP = { walk: 6.5, walkRate: 0.42, sprint: 11, sprintRate: 2.6, shot: 14, cannon: 18, touch: 1.4, decay: 0.08 };

export class Sleeper extends Echo {
  static KIND = 'sleeper';
  static STATE_CLIPS = { ...Echo.STATE_CLIPS, sleep: ['idle'], break: ['attack', 'hit'] };

  /** opts.front: where it lands when it breaks out; opts.canWake(): false once enough are awake. */
  constructor(game, opts) {
    super(game, { ...opts, aware: false });
    this.front = opts.front.clone();
    this.tubePos = opts.position.clone();
    this.canWake = opts.canWake ?? (() => true);
    this.stir = 0;
    this.cfg.loseTime = 30;
    this.cfg.sight = 30;
    this.setState('sleep');
    // the tube is opaque: a faint stasis field round it shows it is occupied, flaring as it stirs
    this.field = new THREE.Mesh(FIELD_GEO, new THREE.ShaderMaterial({
      uniforms: { uTime: { value: Math.random() * 10 }, uStir: { value: 0 } },
      vertexShader: FIELD_VERT, fragmentShader: FIELD_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    }));
    this.field.renderOrder = 3;
    this.object.add(this.field);
    this.offs = [
      events.on('weapon:pulse', ({ origin }) => this.#noise(origin, SLEEP.shot, 1.2)),
      events.on('cannon:fire', ({ origin }) => origin && this.#noise(origin, SLEEP.cannon, 1.2)),
      events.on('player:land', ({ speed }) => speed > 3 && this.#noise(this.game.player.position, 6, 0.5)),
    ];
  }

  get asleep() {
    return this.state === 'sleep';
  }

  #noise(origin, range, amount) {
    if (this.asleep && origin.distanceTo(this.tubePos) < range) this.stir += amount;
  }

  sense(dist) {
    return this.asleep || this.state === 'break' ? false : super.sense(dist);
  }

  clipSpeed(key, state, entry) {
    if (state === 'sleep') return 0.22; // barely breathing
    return super.clipSpeed(key, state, entry);
  }

  extraState(dt, dist) {
    if (this.state === 'sleep') {
      const p = this.game.player;
      const d = p.position.distanceTo(this.tubePos);
      const moving = p.grounded && p.horizontalSpeed > 0.6;
      let rate = -SLEEP.decay;
      if (p.sprinting && p.horizontalSpeed > 1 && d < SLEEP.sprint) rate = SLEEP.sprintRate;
      else if (moving && !p.crouching && d < SLEEP.walk) rate = SLEEP.walkRate * (1.4 - d / SLEEP.walk);
      if (d < SLEEP.touch) rate = 5;
      this.stir = Math.max(0, this.stir + rate * dt);
      if (this.stir >= 1 && this.canWake(this)) this.#wake();
      return { move: 0, face: null };
    }
    if (this.state === 'break') {
      const k = Math.min(1, this.stateTime / 0.55);
      if (!this.shattered && this.stateTime > 0.35) this.#shatter();
      if (k >= 1) this.setState('detect');
      void dist;
      return { move: 0, face: _to.subVectors(this.game.player.position, this.feet).setY(0) };
    }
    return null;
  }

  #wake() {
    this.setState('break');
    this.hitFlash = 1;
    events.emit('sleeper:wake', { position: this.tubePos.clone(), enemy: this });
    events.emit('tube:crack', { position: this.tubePos.clone().setY(1.4) });
  }

  /** The glass gives: shards, static, and it lands in front of its tube. */
  #shatter() {
    this.shattered = true;
    this.field.visible = false;
    const g = this.game;
    const at = this.tubePos.clone().setY(1.3);
    events.emit('tube:shatter', { position: at });
    events.emit('sleeper_break', { position: at, enemy: this });
    g.effects.burst(at, { count: 60, speed: 4.5, life: 0.9, size: 0.06, spread: 3 });
    g.combatFx?.dirt(at.clone().setY(0.4), { count: 18, speed: 2.5, spread: 0.8, size: 0.035 });
    g.shake(0.2);
    // step out through the broken front
    this.pos.x = this.front.x;
    this.pos.z = this.front.z;
    this.body.setNextKinematicTranslation(this.pos);
    this.object.position.set(this.front.x, this.object.position.y, this.front.z);
    this.yaw = Math.atan2(this.game.player.position.x - this.front.x, this.game.player.position.z - this.front.z);
  }

  update(dt) {
    super.update(dt);
    if (this.field.visible) {
      const u = this.field.material.uniforms;
      u.uTime.value += dt;
      u.uStir.value = this.state === 'break' ? 1.4 : this.stir;
    }
    if (!this.eyes) return;
    if (this.asleep) {
      // eyes stay dark until it stirs, then flicker on
      const on = this.stir > 0.35 && Math.random() < this.stir;
      for (const e of this.eyes) e.visible = on;
      for (const u of this.glitch ?? []) u.uGlitch.value = Math.max(u.uGlitch.value, this.stir * 0.5);
    }
  }
}

const _to = new THREE.Vector3();

/** Stasis field shell round an occupied tube (open cylinder, additive scan lines + static). */
const FIELD_GEO = new THREE.CylinderGeometry(0.82, 0.82, 2.2, 24, 1, true).translate(0, 1.25, 0);
const FIELD_VERT = /* glsl */ `
  varying vec3 vN; varying vec3 vV; varying vec3 vW;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    vV = cameraPosition - w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const FIELD_FRAG = /* glsl */ `
  uniform float uTime; uniform float uStir;
  varying vec3 vN; varying vec3 vV; varying vec3 vW;
  float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void main() {
    float fr = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);
    float band = 0.55 + 0.45 * sin(vW.y * 26.0 - uTime * 3.0);
    float st = step(0.82 - uStir * 0.3, h(floor(vW.xz * 40.0 + vW.y * 23.0) + floor(uTime * 18.0)));
    float k = (0.05 + uStir * 0.45) * (0.4 + fr) * band + st * (0.03 + uStir * 0.3);
    k *= smoothstep(0.1, 0.5, vW.y) * (1.0 - smoothstep(2.0, 2.35, vW.y));
    gl_FragColor = vec4(vec3(0.35, 0.7, 1.0) * k, 1.0);
  }`;
