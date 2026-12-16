import * as THREE from 'three';
import { Echo, ECHO_CFG } from './Echo.js';
import { events } from '../core/EventBus.js';
import { LOOKS } from './look.js';

/**
 * Echo variants (13C: own Tripo models, shared signal-creature look with identity accents):
 *  Brute   — brute.glb, 2.2 m, red-orange chest core + veins, heavy and slow, 6 emitter hits
 *            (2 cannon beams), hits for 25, roars.
 *  Crawler — crawler.glb quadruped (1.8 m long), green glow, fast, 2 hits, screeches. The model
 *            only has Walk: idle/run are Walk at 0.15x/1.8x, the attack lunge and hit flinch are procedural.
 *  Sleeper — echo.glb, dusty grey with dark eyes in a containment tube; noise near it (walking upright,
 *            sprinting, shots) fills its stir meter until it breaks the glass, then eyes and veins ignite.
 */
const BRUTE_CFG = {
  ...ECHO_CFG,
  radius: 0.42, halfHeight: 0.75, height: 2.2,
  patrolSpeed: 0.85, chaseSpeed: 2.6, attackRange: 2.2, attackDamage: 25, attackWindup: 0.55, attackCooldown: 1.6,
  hitsToDissolve: 6, stunTime: 0.6, dissolveTime: 1.8, turnRate: 3.6, emergeTime: 2.4, cannonDamage: 3,
  interference: 26, interferenceGain: 1.15, ignoreLight: true,
};

export class Brute extends Echo {
  static GLB = 'assets/models/brute.glb';
  static SIZE = { height: 2.2 };
  static CFG = BRUTE_CFG;
  static KIND = 'brute';
  static LOOK = 'brute';
  static EYE_BAND = [0.06, 0.1];
  static EYE_SPREAD = 0.04;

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
    if (key === 'walk') return 0.7; // heavy, deliberate steps
    return super.clipSpeed(key, state, entry);
  }
}

const CRAWLER_CFG = {
  ...ECHO_CFG,
  radius: 0.32, halfHeight: 0.3, height: 0.95,
  patrolSpeed: 1.4, chaseSpeed: 4.7, attackRange: 1.9, attackDamage: 10, attackWindup: 0.28, attackCooldown: 0.9,
  hitsToDissolve: 2, stunTime: 0.8, dissolveTime: 1.1, turnRate: 7, emergeTime: 1.4, cannonDamage: 2, hearSprint: 16,
};
const WALK_ONLY = ['walk', 'shamble', 'idle'];

export class Crawler extends Echo {
  static GLB = 'assets/models/crawler.glb';
  static SIZE = { length: 1.8 };
  static CFG = CRAWLER_CFG;
  static KIND = 'crawler';
  static LOOK = 'crawler';
  static MODEL_YAW = 0;
  static EYE_BAND = [0.15, 0.45];
  static EYE_SPREAD = 0.05;
  static EYE_SCALE = 1.4;
  static STATE_CLIPS = {
    idle: WALK_ONLY, patrol: WALK_ONLY, detect: WALK_ONLY, chase: WALK_ONLY, attack: WALK_ONLY,
    stunned: WALK_ONLY, dissolve: WALK_ONLY, emerge: WALK_ONLY,
  };

  constructor(game, opts) {
    super(game, opts);
    // long and low: a horizontal hit capsule along its body
    this.hitbox.geometry.dispose();
    this.hitbox.geometry = new THREE.CapsuleGeometry(0.42, 1.0, 2, 8).rotateX(Math.PI / 2);
    this.hitbox.position.set(0, 0.45, 0.05);
  }

  onStateChange(state, prev) {
    super.onStateChange(state, prev);
    if (state === 'detect') events.emit('crawler_screech', { position: this.feet.clone(), enemy: this });
  }

  /**
   * Tripo's quadruped Walk is a bad retarget (its spine keys fold the body in half), so the gait is
   * procedural on the limb bones: a diagonal walk cycle whose rate is the "Walk" clip's role per
   * state (idle 0.15x, run 1.8x, slowed for the lunge and the flinch).
   */
  setupModel(gltf) {
    super.setupModel(gltf);
    this.mixer.stopAllAction();
    this.clips = {};
    this.currentKey = null;
    this.object.updateWorldMatrix(true, true);
    const q = this.rig.getWorldQuaternion(new THREE.Quaternion());
    const side = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    const centre = this.rig.getWorldPosition(new THREE.Vector3());
    const local = (bone, axis) => axis.clone().applyQuaternion(bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize();
    const joint = (bone) => ({ bone, rest: bone.quaternion.clone(), side: local(bone, side), fwd: local(bone, fwd), up: local(bone, up) });
    this.legs = [];
    this.spine = [];
    this.model.traverse((o) => {
      if (!o.isBone) return;
      if (/Spine_\d$/.test(o.name)) this.spine.push(joint(o));
      const m = o.name.match(/(\d)_(Left|Right)_Limb_0$/);
      if (!m) return;
      const knee = o.children.find((c) => c.isBone);
      const at = o.getWorldPosition(new THREE.Vector3()).sub(centre);
      const front = at.dot(fwd) > 0;
      const left = at.dot(side) > 0;
      this.legs.push({ hip: joint(o), knee: knee ? joint(knee) : null, diag: front !== left ? 1 : 0, out: left ? 1 : -1 });
    });
    this.gait = 0;
  }

  #pose(dt) {
    const rate = { idle: 0.15, detect: 0.3, chase: 1.8, attack: 0.5, stunned: 0.15, dissolve: 0.1, emerge: 1.4 }[this.state] ?? 1;
    const moving = this.state === 'patrol' || this.state === 'chase' || this.state === 'emerge' ? Math.min(1, 0.25 + this.speed / 1.4) : 1;
    this.gait += dt * Math.PI * 2 * 1.5 * rate * moving;
    const amp = this.state === 'chase' ? 0.55 : 0.38;
    const _q = Crawler._q ??= new THREE.Quaternion();
    for (const L of this.legs) {
      const ph = this.gait + L.diag * Math.PI;
      const swing = Math.sin(ph) * amp;
      const lift = Math.max(0, Math.cos(ph));
      const h = L.hip;
      h.bone.quaternion.copy(h.rest)
        .premultiply(_q.setFromAxisAngle(h.side, swing))
        .premultiply(_q.setFromAxisAngle(h.fwd, lift * 0.3 * L.out));
      if (L.knee) L.knee.bone.quaternion.copy(L.knee.rest).premultiply(_q.setFromAxisAngle(L.knee.side, -lift * 0.45));
    }
    for (const [i, S] of this.spine.entries()) {
      S.bone.quaternion.copy(S.rest).premultiply(_q.setFromAxisAngle(S.up, Math.sin(this.gait + i) * 0.06 * (rate > 0.5 ? 1 : 0.4)));
    }
  }

  update(dt) {
    super.update(dt);
    if (this.dead || !this.model) return;
    if (this.legs) this.#pose(dt);
    if (this.state === 'emerge' || this.state === 'dissolve') return;
    const r = this.rig;
    const t = this.stateTime;
    if (this.state === 'attack') {
      // crouch back, then a short forward lunge at the strike, then settle
      const w = this.cfg.attackWindup;
      const z = t < w ? -0.18 * (t / w) : -0.18 + 0.75 * Math.sin(Math.min(1, (t - w) / 0.32) * Math.PI);
      r.position.set(0, t < w ? -0.05 * (t / w) : 0, Math.max(-0.18, z));
      r.rotation.x = t < w ? 0.12 * (t / w) : -0.18 * Math.sin(Math.min(1, (t - w) / 0.32) * Math.PI);
    } else if (this.state === 'stunned') {
      // quick flinch: recoil back and up, trembling
      const k = Math.max(0, 1 - t / 0.35);
      r.position.set((Math.random() - 0.5) * 0.06 * k, 0.04 * k, -0.22 * k);
      r.rotation.x = -0.35 * k;
      r.rotation.z = (Math.random() - 0.5) * 0.2 * k;
    } else {
      r.position.set(0, 0, 0);
      r.rotation.set(0, 0, 0);
    }
  }
}

const SLEEP = { walk: 6.5, walkRate: 0.42, sprint: 11, sprintRate: 2.6, shot: 14, cannon: 18, touch: 1.4, decay: 0.08 };

export class Sleeper extends Echo {
  static KIND = 'sleeper';
  static LOOK = 'sleeper';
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
    this.ignite = 0; // eyes and veins burst on, the dust burns off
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
    if (this.ignite !== undefined && this.glitch && this.ignite < 1) {
      this.ignite = Math.min(1, this.ignite + dt / 1.2);
      const k = this.ignite;
      const echo = LOOKS.echo;
      this.veinOverride = k < 1 ? echo.veinBase * (1 + 2.5 * (1 - k) * (1 - k)) + 0.3 : null;
      if (k >= 1) this.look = echo; // hunts with the plain Echo pulse from now on
      for (const m of this.meshes) {
        const u = m.material.userData.glitch;
        u.uDust.value = 1 - k;
        u.uRimColor.value.setRGB(...LOOKS.sleeper.rim).lerp(_rim.setRGB(...echo.rim), k);
        m.material.color.set(LOOKS.sleeper.skin).lerp(_skin.set(echo.skin), k);
      }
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
const _rim = new THREE.Color();
const _skin = new THREE.Color();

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
