import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { Enemy } from './Enemy.js';
import { RAPIER } from '../core/Physics.js';
import { events } from '../core/EventBus.js';
import { assets } from '../core/assets.js';
import { SIZES, normalizeObject } from '../core/normalize.js';
import { addStealthClips, measureStride } from './clips.js';
import { LOOKS, eyeMaterial, isEyeMaterial, frontPoint, nearestBone, alignedMount, glowTexture } from './look.js';

export const ECHO_CFG = {
  radius: 0.3,
  halfHeight: 0.75, // capsule -> 2.1 m
  height: 1.9, // visual height (dissolve volume, hitbox)
  sight: 20,
  sightCos: Math.cos(THREE.MathUtils.degToRad(60)),
  hearSprint: 12,
  patrolSpeed: 1.1,
  chaseSpeed: 3.5,
  attackRange: 1.8,
  attackDamage: 15,
  attackWindup: 0.4,
  attackCooldown: 1.2,
  stunTime: 1.5,
  hitsToDissolve: 3,
  dissolveTime: 1.4,
  loseTime: 6,
  turnRate: 5,
  pause: [3, 6], // idle pause between patrol waypoints (s)
  twitchEvery: [4, 8], // Twitch clip while idle (s)
  interference: 22, // radio interference range (m)
  interferenceGain: 1,
  emergeTime: 1.9, // clawing out of the ground / a wall (s)
  cannonDamage: 3, // hits dealt by one charged Resonance Cannon beam (kills an Echo)
  ignoreLight: false, // true: the flashlight does not slow it
  // N2 hearing (blind: src/systems/NoiseSystem.js)
  hearMul: 1, // scales every noise radius for this kind
  alertDist: 4.5, // a player noise closer than this = hunt at once
  loudNoise: 12, // a player noise with a radius this big (sprint, shot, landing) = hunt
  investigateSpeed: 1.8,
  searchTime: 6,
  lockTime: 2.5, // s it tracks the player after the alert without hearing more
  touch: 1.3, // brushing past it (any noise at all)
};
/** States without their own clip list borrow another state's. */
const CLIP_ALIAS = { investigate: 'patrol', search: 'idle', probe: 'idle', grab: 'attack', listen: 'idle', alert: 'detect' };

/** Clip names in the GLB (Tripo: Idle, Walk, Run, Attack, Hit, Twitch, Shamble; Listener adds Roar). */
const CLIP_PATTERNS = {
  idle: /^idle/i, walk: /^walk/i, shamble: /shamble/i, run: /^(run|sprint|chase)/i,
  attack: /^(attack|swipe|slash)/i, hit: /^(hit|hurt|stun)/i, twitch: /twitch/i, roar: /roar|scream/i,
  listen: /^listen$/i, search: /^search$/i, alert: /^alert$/i, grab: /^grab$/i, // N3 stealth clips (clips.js)
};
/** Clips shorter than this (single-frame exports) are only used as held poses. */
const MIN_CLIP = 0.2;
/** Creature GLBs preloaded with the Echo (encounters mix them in any scene). */
const VARIANT_GLBS = ['assets/models/brute.glb', 'assets/models/crawler.glb'];
const EYE_GEO = new THREE.SphereGeometry(1, 8, 6);

const _to = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _ray = new THREE.Vector3();
const _eye = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _box = new THREE.Box3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();

const glbCache = new Map();
const haloMats = new Map();
/** Additive glow round each eye (one shared material per kind), so the eyes read in the dark. */
function eyeHaloMaterial(kind) {
  if (!haloMats.has(kind)) {
    const c = eyeMaterial(kind).color.clone().multiplyScalar(0.14);
    haloMats.set(kind, new THREE.SpriteMaterial({ map: glowTexture(), color: c, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  }
  return haloMats.get(kind);
}

/**
 * The Echo: patrol (with idle pauses) → detect (sight cone 20 m, hears sprinting within 12 m)
 * → chase → attack (1.8 m melee, 15 dmg, 1.2 s cycle) → stunned (1.5 s per hit) → dissolve (3 hits).
 * Rapier kinematic character controller + steering with 3-ray obstacle avoidance.
 * A steady flashlight beam on it halves its speed.
 *
 * Visual: echo.glb (skinned, 7 clips) with a static/glitch shader overlay and glowing eyes on
 * the eye bones; procedural fallback body when the GLB is missing. Subclasses (Listener)
 * override the static GLB/SIZE/CFG and the hooks sense(), chasePoint(), extraState(), buildFallback().
 */
export class Echo extends Enemy {
  static GLB = 'assets/models/echo.glb';
  static SIZE = SIZES.echo;
  static CFG = ECHO_CFG;
  static KIND = 'echo';
  static EYES = true;
  /** Turns the GLB so it faces +Z (Tripo's Echo faces +X). */
  static MODEL_YAW = -Math.PI / 2;
  /** Eye band below the top of the head, as fractions of the height. */
  static EYE_BAND = [0.05, 0.075];
  /** Which clip each state plays (first existing wins). */
  static STATE_CLIPS = {
    idle: ['idle'], patrol: ['shamble', 'walk'], detect: ['alert', 'idle'], investigate: ['walk', 'shamble'], probe: ['listen', 'idle'], chase: ['run', 'walk', 'shamble'],
    attack: ['attack'], stunned: ['hit', 'idle'], dissolve: ['hit', 'idle'], emerge: ['shamble', 'walk'],
    // stealth states (N3 clips Listen / Search / Alert / Grab; Idle where a rig has none)
    listen: ['listen', 'idle'], search: ['search', 'idle'], alert: ['alert', 'idle'], grab: ['grab', 'attack'], qte: ['grab', 'attack'],
  };
  /** Material colour multiplier (variants: the Brute is darker). */
  static TINT = 1;
  /** Body pose: scale.y squash and forward lean (radians) of the rig (the Crawler runs low). */
  static HUNCH = { squash: 1, lean: 0 };
  /** Shared creature look (look.js LOOKS key). */
  static LOOK = 'echo';
  /** Chest band (fractions of height from the bottom) for the core accent. */
  static CORE_BAND = [0.66, 0.72];

  /** Loads the GLB once if it exists (call from the scene's load()). The Echo also loads its variants'. */
  static preload(loader) {
    const load = (path) => {
      if (!assets.has(path)) return Promise.resolve(null);
      if (!glbCache.has(path)) glbCache.set(path, loader.tryGLB(path));
      return glbCache.get(path);
    };
    if (this === Echo) VARIANT_GLBS.forEach(load);
    return load(this.GLB);
  }

  /**
   * opts.emerge: {mode: 'ground' | 'wall', normal?: Vector3} → starts inside the floor / wall and
   * claws its way out (state 'emerge'), then hunts the player.
   */
  constructor(game, { position, yaw = 0, patrolRadius = 5, aware = false, route = null, emerge = null } = {}) {
    super();
    this.game = game;
    this.cfg = { ...this.constructor.CFG };
    this.kind = this.constructor.KIND; // survives minification (class names do not)
    const C = this.cfg;
    this.home = position.clone();
    this.patrolRadius = patrolRadius;
    this.route = route?.map((p) => p.clone()) ?? null;
    this.routeIndex = 0;
    this.yaw = yaw;
    this.hits = 0;
    this.hitFlash = 0;
    this.lastSeen = 0;
    this.speed = 0;
    this.lit = false;
    this.vy = 0;
    this.phase = Math.random() * 10;
    this.twitch = { t: 1 + Math.random() * 2, dur: 0, z: 0 };
    this.twitchClip = 0;
    this.flankSign = Math.random() < 0.5 ? -1 : 1;
    this.waypoint = position.clone();
    this.target = position.clone();
    this.sightTimer = 0;
    this.canSeeCached = false;

    this.object = new THREE.Group();
    this.object.position.copy(position);
    this.object.rotation.y = yaw;
    // rig: everything visible (offset while emerging, hunched for the Crawler); the hitbox stays on object
    this.rig = new THREE.Group();
    const hunch = this.constructor.HUNCH;
    this.rig.scale.y = hunch.squash;
    this.rig.rotation.x = hunch.lean;
    this.object.add(this.rig);
    this.emerge = emerge ? { mode: emerge.mode ?? 'ground', t: 0 } : null;
    if (this.emerge) this.#applyEmerge(0);
    this.ready = this.#buildVisual();

    // Invisible hit volume for the emitter raycast (slightly generous).
    const capR = C.radius + 0.12;
    this.hitbox = new THREE.Mesh(new THREE.CapsuleGeometry(capR, Math.max(0.2, C.height - 2 * capR - 0.2), 2, 8), new THREE.MeshBasicMaterial({ visible: false }));
    this.hitbox.position.y = C.height / 2 + 0.2;
    this.hitbox.userData.enemy = this;
    this.object.add(this.hitbox);

    const { world } = game.physics;
    const c = { x: position.x, y: position.y + C.halfHeight + C.radius + 0.05, z: position.z };
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(c.x, c.y, c.z));
    this.collider = world.createCollider(RAPIER.ColliderDesc.capsule(C.halfHeight, C.radius), this.body);
    this.controller = world.createCharacterController(0.02);
    this.controller.enableAutostep(0.35, 0.2, true);
    this.controller.enableSnapToGround(0.4);
    this.controller.setSlideEnabled(true);
    this.pos = new THREE.Vector3(c.x, c.y, c.z); // capsule centre
    this.world = world;

    if (this.route) this.waypoint.copy(this.route[0]);
    this.setState(this.emerge ? 'emerge' : aware ? 'detect' : 'patrol');
  }

  get feet() {
    return this.object.position;
  }

  // --- visuals ---------------------------------------------------------------------

  async #buildVisual() {
    const path = this.constructor.GLB;
    const gltf = glbCache.has(path) ? await glbCache.get(path) : null;
    if (this.dead) return;
    if (gltf) this.setupModel(gltf);
    else {
      const body = this.buildFallback();
      this.parts = body.parts;
      this.material = body.material;
      this.smoke = body.smoke;
      this.visual = body.root;
      this.rig.add(body.root);
      this.#tint(body.material);
    }
  }

  buildFallback() {
    return buildEchoBody();
  }

  #tint(material) {
    const k = this.constructor.TINT;
    if (k === 1) return;
    if (material.color) material.color.multiplyScalar(k);
    else if (material.uniforms?.uTint) material.uniforms.uTint.value = k;
  }

  /** Rig offset while clawing out: k 0 = fully inside the floor/wall, 1 = out. */
  #applyEmerge(k) {
    const e = 1 - (1 - k) * (1 - k) * (1 - k); // ease out: fast at first, then hauls itself up
    const H = this.cfg.height;
    const hunch = this.constructor.HUNCH;
    if (this.emerge.mode === 'wall') {
      this.rig.position.set(0, 0, -1.1 * (1 - e));
      this.rig.rotation.x = hunch.lean + 0.5 * (1 - e);
    } else {
      this.rig.position.set(0, -H * 1.02 * (1 - e), 0.25 * (1 - e));
      this.rig.rotation.x = hunch.lean + 0.45 * (1 - e) * (1 - e);
    }
  }

  setupModel(gltf) {
    fixClipUnits(gltf);
    addStealthClips(gltf);
    const model = cloneSkinned(gltf.scene);
    this.model = model;
    this.glitch = [];
    this.look = LOOKS[this.constructor.LOOK] ?? LOOKS.echo;
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = false;
      o.frustumCulled = false; // skinned bounds are unreliable
      o.material = glitchMaterial(o.material, this.look);
      // quantized GLB positions: normalise object space to ~2 units over the mesh's longest side
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const size = o.geometry.boundingBox.getSize(_a);
      o.material.userData.glitch.uObjScale.value = 2 / Math.max(size.x, size.y, size.z, 1e-6);
      this.glitch.push(o.material.userData.glitch);
      this.meshes = [...(this.meshes ?? []), o];
    });
    this.visual = normalizeObject(model, this.constructor.SIZE);
    this.rig.add(this.visual);
    // world matrices from the root down: the enemy may not have been rendered yet (stale matrixWorld)
    this.object.updateWorldMatrix(true, false);
    this.object.updateMatrixWorld(true); // (SkinnedMesh refreshes bindMatrixInverse only here)
    for (const m of this.meshes ?? []) m.skeleton?.update(); // bone matrices are only refreshed at render time
    if (this.constructor.EYES) this.#addEyes(model);
    if (this.look.core) this.#addCore(model);
    this.visual.rotation.y = this.constructor.MODEL_YAW;

    this.mixer = new THREE.AnimationMixer(model);
    this.clips = {};
    for (const [key, re] of Object.entries(CLIP_PATTERNS)) {
      const clip = gltf.animations.find((a) => re.test(a.name));
      if (clip) this.clips[key] = { action: this.mixer.clipAction(clip), pose: clip.duration < MIN_CLIP };
    }
    this.currentKey = null;
    // feet that don't slide: each locomotion clip's ground speed, so playback follows the real speed
    this.strides = {};
    for (const k of ['walk', 'shamble', 'run']) {
      const c = this.clips[k];
      if (c && !c.pose) this.strides[k] = measureStride(this, c.action.getClip());
    }
    this.#playClip(this.state);
  }

  /** Plays a clip by name now ('listen' | 'search' | 'alert' | 'grab' | any CLIP_PATTERNS key); false if missing. */
  playClip(key) {
    if (!this.clips?.[key]) return false;
    this.#fadeTo(key);
    return true;
  }

  /** Model forward in world space (bind pose, before the MODEL_YAW turn). */
  modelForward() {
    return new THREE.Vector3(0, 0, 1).applyAxisAngle(THREE.Object3D.DEFAULT_UP, -this.constructor.MODEL_YAW).applyQuaternion(this.rig.getWorldQuaternion(new THREE.Quaternion()));
  }

  /**
   * Two small HDR spheres on the head bone (nearest bone for rigs without one), so the eyes glow
   * over the texture. Placed from the bind-pose mesh: the front-most vertices of the eye band.
   */
  #addEyes(model) {
    const mesh = this.meshes?.[0];
    if (!mesh) return;
    const fwd = this.modelForward();
    const side = new THREE.Vector3().crossVectors(THREE.Object3D.DEFAULT_UP, fwd);
    const [lo, hi] = this.constructor.EYE_BAND;
    const fp = frontPoint(mesh, fwd, lo, hi, true);
    if (!fp) return;
    const head = nearestBone(model, fp.point, /^head$/i) ?? nearestBone(model, fp.point);
    if (!head) return;
    const H = this.cfg.height;
    const r = 0.017 * (H / 1.9) * (this.constructor.EYE_SCALE ?? 1);
    const spread = (this.constructor.EYE_SPREAD ?? 0.032) * (H / 1.9);
    const mount = alignedMount(head, this.rig, fp.point.clone().addScaledVector(fwd, -r * 0.5));
    // draw budget: both eyes are ONE mesh (merged spheres) with ONE halo between them (was 4 draws)
    const qInv = mount.getWorldQuaternion(new THREE.Quaternion()).invert();
    const ms = mount.getWorldScale(new THREE.Vector3());
    const geos = [-1, 1].map((k) => {
      const at = side.clone().multiplyScalar(k * spread).applyQuaternion(qInv).divide(ms);
      return EYE_GEO.clone().scale(r / ms.x, (r * 0.6) / ms.y, r / ms.z).translate(at.x, at.y, at.z);
    });
    const eyes = new THREE.Mesh(mergeGeometries(geos), eyeMaterial(this.constructor.LOOK));
    geos.forEach((g) => g.dispose());
    const glow = new THREE.Sprite(eyeHaloMaterial(this.constructor.LOOK));
    glow.scale.set((spread * 2 + r * 5) / ms.x, (r * 4.8) / ms.y, 1);
    glow.raycast = () => {};
    eyes.add(glow);
    mount.add(eyes);
    this.eyes = [eyes];
  }

  /** Glowing chest core (Brute red-orange, Listener blue): HDR bead + soft additive halo on the spine. */
  #addCore(model) {
    const mesh = this.meshes?.[0];
    if (!mesh) return;
    const fwd = this.modelForward();
    const fp = frontPoint(mesh, fwd, ...this.constructor.CORE_BAND, false);
    if (!fp) return;
    const bone = nearestBone(model, fp.point, /spine/i) ?? nearestBone(model, fp.point);
    const mount = alignedMount(bone, this.rig, fp.point);
    const s = this.look.coreSize * (this.cfg.height / 1.9);
    const ws = mount.getWorldScale(new THREE.Vector3()).x;
    const col = new THREE.Color(...this.look.core);
    const bead = new THREE.Mesh(EYE_GEO, new THREE.MeshBasicMaterial({ color: col, fog: false }));
    bead.scale.setScalar((s * 0.45) / ws);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(), color: col.clone().multiplyScalar(0.35), blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    }));
    halo.scale.setScalar((s * 4) / ws);
    halo.raycast = () => {}; // never a ray target (Sprite.raycast needs a camera)
    mount.add(bead, halo);
    this.core = { bead, halo, color: col, mount };
    this.coreMount = mount;
    this.corePoint = fp;
  }

  #playClip(state) {
    if (!this.clips) return;
    const SC = this.constructor.STATE_CLIPS;
    const keys = SC[state] ?? SC[CLIP_ALIAS[state]] ?? ['idle'];
    let key = keys.find((k) => this.clips[k] && (!this.clips[k].pose || state === 'stunned' || state === 'dissolve'));
    key ??= this.clips.walk ? 'walk' : Object.keys(this.clips)[0];
    if (!key) return;
    this.#fadeTo(key, state);
  }

  #fadeTo(key, state = this.state) {
    const entry = this.clips[key];
    const action = entry.action;
    const once = key === 'attack' || key === 'hit' || key === 'twitch' || key === 'roar' || key === 'alert';
    if (!once && key === this.currentKey) {
      action.timeScale = this.clipSpeed(key, state, entry); // same loop, new pace (Crawler: Walk for every state)
      return;
    }
    action.reset();
    action.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    action.clampWhenFinished = once;
    action.timeScale = this.clipSpeed(key, state, entry);
    action.fadeIn(0.22).play();
    const prev = this.currentKey && this.clips[this.currentKey].action;
    if (prev && prev !== action) prev.fadeOut(0.22);
    this.currentKey = key;
  }

  /** Playback rate per clip: Walk stands in for Shamble at 0.8x and for a broken Run at 1.9x. */
  clipSpeed(key, state, entry) {
    const dur = entry.action.getClip().duration;
    if (key === 'walk') return state === 'chase' ? 1.9 : state === 'patrol' ? 0.8 : 1;
    if (key === 'shamble' && state === 'chase') return 2.2;
    if (key === 'shamble' && state === 'emerge') return 1.6;
    if (key === 'attack') return Math.max(1, dur / (this.cfg.attackCooldown * 1.6));
    return 1;
  }

  onStateChange(state) {
    this.#playClip(state);
    const audio = this.game.audio;
    if (state === 'detect') {
      audio.screech(0.12);
      this.lockT = this.cfg.lockTime ?? 2.5;
      if (this.kind !== 'boss') events.emit('echo:alert', { position: this.feet.clone(), enemy: this });
    }
    if (state === 'search') this.clickT = 0.4;
    if (state !== 'investigate' && state !== 'probe') this.lured = state === 'search' ? this.lured : false;
    if (state === 'attack') this.struck = false;
    if (state === 'idle') {
      this.pauseFor = this.cfg.pause[0] + Math.random() * (this.cfg.pause[1] - this.cfg.pause[0]);
      this.twitchClip = 1.2 + Math.random() * 2;
    }
  }

  // --- combat ----------------------------------------------------------------------

  /** Emitter pulse / cannon beam hit. info: {weapon: 'emitter' | 'cannon', part}. */
  hit(amount = 1, point = null, info = {}) {
    if (this.dead || this.state === 'dissolve') return;
    void info;
    const C = this.cfg;
    this.hits += amount;
    this.hitFlash = 1;
    this.lastSeen = 0;
    this.lockT = Math.max(this.lockT ?? 0, 1.5); // it felt where that came from
    this.target.copy(this.game.player.position);
    this.game.audio.staticBurst(0.35, 0.28, 2600);
    events.emit('enemy:hit', { enemy: this, hits: this.hits, point });
    if (this.hits >= C.hitsToDissolve) {
      this.rig.position.set(0, 0, 0);
      this.setState('dissolve');
      this.world.removeCollider(this.collider, false);
      this.collider = null;
      this.meshes?.forEach((m) => (m.castShadow = false));
      this.game.audio.staticBurst(1.6, 0.35, 1800);
      _box.setFromCenterAndSize(this.feet.clone().setY(this.feet.y + C.height / 2), new THREE.Vector3(C.radius * 2.4, C.height, C.radius * 1.7));
      this.game.effects.dissolve(_box, Math.round(140 * (C.height / 1.9)));
      events.emit('enemy:dissolving', { enemy: this });
    } else if (this.state !== 'emerge') {
      this.setState('stunned');
    }
  }

  /** N2: pushed back (QTE break-free); stops at walls. */
  shove(dir, dist) {
    if (!this.collider) return;
    this.controller.computeColliderMovement(this.collider, { x: dir.x * dist, y: 0, z: dir.z * dist });
    const m = this.controller.computedMovement();
    this.pos.x += m.x;
    this.pos.z += m.z;
    this.body.setNextKinematicTranslation(this.pos);
  }

  // --- perception hooks (overridden by the Listener) ------------------------------

  /**
   * N2: blind. True when it hears the player this tick (NoiseSystem: footsteps, sprint, shots,
   * landings, the scanner's static, breath) or is still locked on after its alert. Other sounds (a
   * lure) land in this.heardNoise and are handled by react() / the stealth states.
   */
  sense(dist) {
    const g = this.game;
    const n = g.noise ? g.noise.hear(this, this.cfg.hearMul ?? 1) : null;
    this.heardNoise = n;
    if (this.lockT > 0 && !g.hiding?.hidden) return true;
    if (n?.player) return true;
    return dist < this.cfg.touch && (g.noise?.radius ?? 1) > 0;
  }

  /** A sound reached it while idle / patrolling / searching: hunt (close or loud) or go and listen. */
  react(dist, sensed) {
    const n = this.heardNoise;
    if (this.constructor.BLIND_AI === false) return sensed && this.setState('detect');
    if (n && !n.player) return this.investigate(n.pos, n.kind === 'lure');
    if (!sensed) return;
    if (this.#wantsHunt(dist, n)) this.setState('detect');
    else this.investigate(n?.pos ?? this.game.player.position);
  }

  #wantsHunt(dist, n) {
    const C = this.cfg;
    if (this.lockT > 0) return true;
    if (!n?.player) return dist < C.touch;
    return dist < C.alertDist || (n.r >= C.loudNoise && n.kind !== 'move') || (n.kind === 'move' && n.r >= C.loudNoise && dist < n.r * 0.6);
  }

  /** Walk over to a sound (lured: a frequency beacon, it hurries). */
  investigate(pos, lured = false) {
    this.target.copy(pos);
    this.lured = lured;
    this.probeSpot = null;
    if (this.state !== 'investigate') this.setState('investigate');
  }

  /** Where the chase heads: the player while it is locked on / hearing them, else the last sound. */
  chasePoint() {
    return this.lockT > 0 || this.lastSeen < 0.3 ? this.game.player.position : this.target;
  }

  /** Called each chase tick; return a state name to switch to. */
  chaseCheck(dist, toTarget) {
    const n = this.heardNoise;
    if (n?.kind === 'lure' && this.lastSeen > 0.5) {
      this.target.copy(n.pos);
      this.lured = true;
      return 'investigate';
    }
    if (this.lastSeen > 1.0 && toTarget < 1.3) return 'search';
    if (this.lastSeen > this.cfg.loseTime) return 'search';
    return null;
  }

  /** Investigate / search / probe (a hiding spot) / grab (QTE): base stealth states. */
  stealthState(dt, dist, sensed) {
    const C = this.cfg;
    const g = this.game;
    const n = this.heardNoise;
    switch (this.state) {
      case 'investigate': {
        if (sensed && this.#wantsHunt(dist, n)) {
          this.setState('detect');
          return { move: 0, face: _to };
        }
        if (n && (!n.player || sensed) && !this.probeSpot) this.target.copy(n.pos); // follow the newest sound
        const to = _dir.subVectors(this.target, this.feet).setY(0);
        if (to.length() < (this.probeSpot ? 0.9 : 1.3) || this.stateTime > 14) {
          this.setState(this.probeSpot ? 'probe' : 'search');
          return { move: 0, face: null };
        }
        return { move: this.lured ? C.chaseSpeed * 0.75 : C.investigateSpeed, face: to };
      }
      case 'search': {
        if (sensed || (n && !n.player)) {
          this.react(dist, sensed);
          if (this.state !== 'search') return { move: 0, face: null };
        }
        this.clickT -= dt;
        if (this.clickT <= 0) {
          this.clickT = 1.2 + Math.random() * 0.8;
          events.emit('echo:search', { position: this.feet.clone().setY(this.feet.y + C.height * 0.85), enemy: this });
        }
        // a hiding spot close by: it may go and check it (src/systems/Hiding.js)
        if (!this.probed && this.stateTime > 1.2) {
          this.probed = true;
          const spot = g.hiding?.spotToProbe(this);
          if (spot) {
            this.investigate(spot.front);
            this.probeSpot = spot;
            return { move: 0, face: null };
          }
        }
        this.yaw += Math.sin(this.stateTime * 1.3) * dt * 0.9; // head and chest sweeping
        if (this.stateTime > C.searchTime) {
          events.emit('echo:lost', { position: this.feet.clone().setY(this.feet.y + C.height * 0.8), enemy: this });
          this.probed = false;
          this.setState('patrol');
        }
        return { move: 0, face: null };
      }
      case 'probe': {
        // right outside the spot, listening: a breath gives the player away
        const spot = this.probeSpot;
        this.probed = true; // one look per search
        if (sensed && g.hiding?.hidden && spot && g.hiding.spot === spot) {
          g.hiding.pullOut(this);
          return { move: 0, face: null };
        }
        if (this.stateTime > 2.6 || !spot) {
          // nothing: it gives up and walks off (N2b: it used to stand at the door and outlast the breath)
          this.probeSpot = null;
          events.emit('echo:lost', { position: this.feet.clone().setY(this.feet.y + C.height * 0.8), enemy: this });
          this.probed = false;
          this.#newWaypoint();
          this.setState('patrol');
        }
        return { move: 0, face: spot ? _dir.subVectors(spot.pos, this.feet).setY(0) : null };
      }
      case 'grab':
        return { move: 0, face: _to }; // the QTE (src/systems/QTE.js) ends it
      default:
        return null;
    }
  }

  /** Extra states for subclasses: return {move, face} or null. */
  extraState() {
    return null;
  }

  // --- AI + movement (fixed 60 Hz) -------------------------------------------------

  fixedUpdate(dt) {
    if (this.dead) return;
    const C = this.cfg;
    this.stateTime += dt;
    const g = this.game;
    const player = g.player;
    _to.subVectors(player.position, this.feet).setY(0);
    const dist = _to.length();
    if (this.lockT > 0) this.lockT -= dt;
    const sensed = this.sense(dist);
    if (sensed) {
      this.lastSeen = 0;
      this.target.copy(player.position);
    } else this.lastSeen += dt;

    let move = 0;
    let face = null;
    switch (this.state) {
      case 'idle':
        if (sensed || this.heardNoise) this.react(dist, sensed);
        if (this.state !== 'idle') break;
        if (this.stateTime > this.pauseFor) this.setState('patrol');
        break;
      case 'patrol':
        _dir.subVectors(this.waypoint, this.feet).setY(0);
        if (_dir.length() < 0.6 || this.stateTime > 14) {
          this.#newWaypoint();
          if (C.pause[1] > 0) this.setState('idle');
          else this.stateTime = 0;
        }
        move = C.patrolSpeed;
        face = _dir;
        if (sensed || this.heardNoise) this.react(dist, sensed);
        break;
      case 'detect':
        face = _to;
        if (this.stateTime > (C.detectTime ?? 0.7)) this.setState('chase');
        break;
      case 'chase': {
        let p = this.chasePoint();
        // N2c flank: with others on the hunt, come in from the side (the offset shrinks as it closes)
        if (dist > 3.2 && p === player.position && g.enemies.list.some((e) => e !== this && !e.dead && e.state === 'chase' && e.kind !== 'boss')) {
          _a.subVectors(this.feet, p).setY(0).normalize().applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.flankSign * 0.7);
          p = _b.copy(p).addScaledVector(_a, Math.min(dist * 0.55, 3.5));
        }
        face = _dir.subVectors(p, this.feet).setY(0);
        move = C.chaseSpeed;
        // one attacker at a time: the rest hold just out of reach, facing the player
        const queued = dist < C.attackRange + 1.1 && this.game.enemies.attacking(this);
        if (queued) (move = dist < C.attackRange + 0.7 ? 0 : C.chaseSpeed * 0.4), (face = _to);
        if (queued) break;
        if (dist < C.attackRange && this.lastSeen < 1) this.game.enemies.takeToken(this), this.setState('attack');
        else {
          const next = this.chaseCheck(dist, face.length());
          if (next) this.setState(next);
        }
        break;
      }
      case 'attack':
        face = _to;
        // step into the swing during the first half of the wind-up (backing off still beats it)
        if (this.stateTime < C.attackWindup * 0.5 && dist > C.attackRange * 0.75) move = C.chaseSpeed * 0.35;
        if (!this.struck && this.stateTime >= C.attackWindup) {
          this.struck = true;
          // N2: now and then it grabs instead (QTE: mash E) — Echo and Brute only
          if (dist < C.attackRange + 0.4 && g.qte?.tryGrab(this)) break;
          if (dist < C.attackRange + 0.4) {
            g.health.damage(C.attackDamage, this);
            this.onStrike?.();
            events.emit('enemy:strike', { enemy: this });
          }
        }
        if (this.stateTime >= C.attackCooldown) {
          if (dist < C.attackRange) {
            this.stateTime = 0; // swing again
            this.struck = false;
            if (this.clips?.attack) this.#fadeTo('attack');
          } else this.setState('chase');
        }
        break;
      case 'stunned':
        if (this.stateTime > C.stunTime) this.setState('chase');
        break;
      case 'emerge':
        face = this.emerge?.mode === 'wall' ? null : _to; // out of a wall: straight out first
        if (this.stateTime > C.emergeTime) {
          this.emerge = null;
          this.rig.position.set(0, 0, 0);
          this.rig.rotation.x = this.constructor.HUNCH.lean;
          this.setState('detect');
        }
        break;
      case 'dissolve':
        if (this.stateTime > C.dissolveTime) this.#remove();
        return;
      default: {
        const r = this.extraState(dt, dist, sensed) ?? this.stealthState(dt, dist, sensed);
        if (r) ({ move, face } = r);
        break;
      }
    }
    if (this.lit && !C.ignoreLight) move *= 0.5;

    // Turn towards the facing direction
    if (face && face.lengthSq() > 1e-4) {
      const want = Math.atan2(face.x, face.z);
      let d = want - this.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yaw += THREE.MathUtils.clamp(d, -C.turnRate * dt, C.turnRate * dt);
    }

    // Steering with obstacle avoidance
    const desired = _dir.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    // N2c unstick: pressing into geometry (a door frame, a tube, a crate) -> slide along it for a moment
    if (this.slideT > 0) {
      this.slideT -= dt;
      if (move > 0) desired.applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.slideSide * 1.25);
    }
    if (move > 0) this.#avoid(desired);
    this.speed += (move - this.speed) * Math.min(1, dt * 6);
    this.vy = this.controller.computedGrounded?.() ? -1 : this.vy - 15 * dt;
    const want = { x: desired.x * this.speed * dt, y: this.vy * dt, z: desired.z * this.speed * dt };
    this.controller.computeColliderMovement(this.collider, want);
    const m = this.controller.computedMovement();
    this.pos.x += m.x;
    this.pos.y += m.y;
    this.pos.z += m.z;
    this.body.setNextKinematicTranslation(this.pos);
    this.object.position.set(this.pos.x, this.pos.y - C.halfHeight - C.radius, this.pos.z);
    this.object.rotation.y = this.yaw;
    this.#checkStuck(dt, move, Math.hypot(m.x, m.z) / dt);
    this.endStep();
  }

  /**
   * N2 render interpolation: AI + physics run at a fixed 60 Hz; each rendered frame draws the enemy
   * between its last two simulated poses (Game.alpha), so it never stutters or skips when the frame
   * rate and the physics rate disagree. EnemySystem calls beginStep() before every fixed step.
   */
  beginStep() {
    if (!this.simFeet) return;
    // from the capsule (the authority: a scripted move of this.pos, e.g. the Sleeper stepping out, wins)
    const C = this.cfg;
    this.object.position.set(this.pos.x, this.pos.y - C.halfHeight - C.radius, this.pos.z);
    this.object.rotation.y = this.simYaw;
    this.prevFeet.copy(this.simFeet);
    this.prevYaw = this.simYaw;
  }

  endStep() {
    if (!this.simFeet) {
      this.simFeet = this.object.position.clone();
      this.prevFeet = this.simFeet.clone();
      this.prevYaw = this.object.rotation.y;
    } else this.simFeet.copy(this.object.position);
    this.simYaw = this.object.rotation.y;
  }

  #interpolate() {
    if (!this.simFeet) return;
    const a = this.game.alpha ?? 1;
    if (this.prevFeet.distanceToSquared(this.simFeet) > 2.25) return; // a real teleport (Sleeper steps out of its tube)
    this.object.position.lerpVectors(this.prevFeet, this.simFeet, a);
    const d = Math.atan2(Math.sin(this.simYaw - this.prevYaw), Math.cos(this.simYaw - this.prevYaw));
    this.object.rotation.y = this.prevYaw + d * a;
  }

  /** Moving < 30 % of the intended speed for 0.5 s: slide along whatever blocks it (the freer side). */
  #checkStuck(dt, move, actual) {
    if (move < 0.5 || this.state === 'attack' || this.state === 'emerge') {
      this.stuckT = 0;
      return;
    }
    this.stuckT = actual < Math.min(move, this.speed + 0.2) * 0.3 ? (this.stuckT ?? 0) + dt : Math.max(0, (this.stuckT ?? 0) - dt * 2);
    if (this.stuckT < 0.5) return;
    this.stuckT = 0;
    this.stuckCount = (this.stuckCount ?? 0) + 1;
    const origin = _eye.set(this.pos.x, this.pos.y, this.pos.z);
    const fwd = _fwd.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const left = this.#free(origin, _ray.copy(fwd).applyAxisAngle(THREE.Object3D.DEFAULT_UP, Math.PI / 2), 2.5);
    const right = this.#free(origin, _ray.copy(fwd).applyAxisAngle(THREE.Object3D.DEFAULT_UP, -Math.PI / 2), 2.5);
    // alternate if the same side failed last time
    this.slideSide = left === right ? -(this.slideSide || 1) : left > right ? 1 : -1;
    this.slideT = 0.9;
    if (this.state === 'patrol') this.#newWaypoint();
  }

  #newWaypoint() {
    if (this.route) {
      this.routeIndex = (this.routeIndex + 1) % this.route.length;
      this.waypoint.copy(this.route[this.routeIndex]);
      return;
    }
    const a = Math.random() * Math.PI * 2;
    const r = this.patrolRadius * (0.4 + Math.random() * 0.6);
    this.waypoint.set(this.home.x + Math.cos(a) * r, this.home.y, this.home.z + Math.sin(a) * r);
  }

  /** Three short rays (ahead, ±40°); turns away from the blocked side. */
  #avoid(desired) {
    const origin = _eye.set(this.pos.x, this.pos.y, this.pos.z);
    const ahead = this.#free(origin, desired, 1.6);
    if (ahead >= 1.6) return;
    const left = this.#free(origin, _ray.copy(desired).applyAxisAngle(THREE.Object3D.DEFAULT_UP, 0.7), 1.6);
    const right = this.#free(origin, _ray.copy(desired).applyAxisAngle(THREE.Object3D.DEFAULT_UP, -0.7), 1.6);
    // N2: keep the chosen side for a moment (it flip-flopped every step along railings: a sideways jitter)
    const now = this.game.playTime;
    if (!(now < this.avoidUntil)) {
      this.avoidSide = left >= right ? 1 : -1;
      this.avoidUntil = now + 0.6;
    }
    desired.applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.avoidSide);
  }

  #free(origin, dir, len) {
    const g = this.game;
    const hit = g.physics.castRay(origin, dir, len, this.collider, (c) => c.handle !== g.player.collider.handle);
    return hit ? hit.distance : len;
  }

  #canSee(dist, aware) {
    const g = this.game;
    if (dist > this.cfg.sight) return false;
    if (!aware) {
      _fwd.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
      if (dist > 1.5 && _fwd.dot(_ray.copy(_to).normalize()) < this.cfg.sightCos) return false;
    }
    _eye.set(this.pos.x, this.pos.y + 0.8, this.pos.z);
    _ray.copy(g.camera.position).sub(_eye);
    const d = _ray.length();
    const hit = g.physics.castRay(_eye, _ray.divideScalar(d), d, this.collider);
    return !hit || hit.collider.handle === g.player.collider.handle || hit.distance > d - 0.4;
  }

  // --- per-frame visuals -----------------------------------------------------------

  update(dt) {
    if (this.dead) return;
    const g = this.game;
    this.#interpolate();
    // Flashlight: a steady beam on it slows it down
    const fl = g.flashlight;
    _ray.set(this.pos.x, this.pos.y + 0.4, this.pos.z).sub(g.camera.position);
    const d = _ray.length();
    g.camera.getWorldDirection(_fwd);
    this.lit = fl.on && fl.level > 0.6 && fl.flicker <= 0 && d < fl.light.distance
      && _ray.divideScalar(d).dot(_fwd) > Math.cos(fl.light.angle * 0.9);

    this.hitFlash = Math.max(0, this.hitFlash - dt * 3);
    if (this.emerge && this.state === 'emerge') this.#updateEmerge(dt);
    if (this.mixer) this.#animateModel(dt);
    else if (this.material) this.animateFallback(dt);
  }

  /** Dirt + blue static thrown off while it claws out (a few chips per frame). */
  #updateEmerge(dt) {
    const k = Math.min(1, this.stateTime / this.cfg.emergeTime);
    this.#applyEmerge(k);
    const em = this.emerge;
    em.t += dt;
    if (em.t < 0.06 || k >= 1) return;
    em.t = 0;
    const g = this.game;
    const wall = em.mode === 'wall';
    _a.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    _b.copy(this.feet);
    if (wall) _b.addScaledVector(_a, -0.45).setY(this.feet.y + 0.4 + Math.random() * 1.4);
    g.combatFx?.dirt(_b, { count: k < 0.7 ? 4 : 1, speed: wall ? 2.6 : 3.4, normal: wall ? _a : null, spread: wall ? 0.6 : 0.9 });
    if (Math.random() < 0.35) g.effects.burst(_b.clone().setY(_b.y + 0.15), { count: 3, speed: 1.6, life: 0.5, size: 0.05, rise: 1.2 });
  }

  /** GLB path: mixer, random Twitch while idle, glitch/dissolve uniforms. */
  #animateModel(dt) {
    if (this.state === 'idle' && this.clips.twitch) {
      this.twitchClip -= dt;
      if (this.twitchClip <= 0) {
        const [a, b] = this.cfg.twitchEvery;
        this.twitchClip = a + Math.random() * (b - a);
        this.#fadeTo('twitch');
        this.twitchBack = this.clips.twitch.action.getClip().duration;
      }
    }
    if (this.twitchBack > 0 && (this.twitchBack -= dt) <= 0 && this.state === 'idle') this.#fadeTo('idle');
    // Stunned on a single-frame Hit pose: shake the whole body so it still reads as a jolt.
    if (this.visual) {
      const shaking = this.state === 'stunned' && this.stateTime < 0.5;
      this.visual.rotation.z = shaking ? (Math.random() - 0.5) * 0.12 : 0;
      this.visual.position.x = shaking ? (Math.random() - 0.5) * 0.05 : 0;
    }
    // locomotion playback follows the ground speed (no sliding feet)
    const stride = this.strides?.[this.currentKey];
    if (stride && this.speed > 0.15 && this.state !== 'emerge') {
      this.clips[this.currentKey].action.timeScale = THREE.MathUtils.clamp(this.speed / stride, 0.35, 2.6);
    }
    this.mixer.update(dt);
    const t = (this.glitchTime = (this.glitchTime ?? 0) + dt);
    const glitch = Math.max(this.hitFlash, this.state === 'stunned' ? 0.8 : 0, this.lit ? 0.15 : 0);
    const dissolve = this.state === 'dissolve' ? Math.min(1, this.stateTime / this.cfg.dissolveTime) : 0;
    // veins pulse slowly, faster while it hunts; flare on hits; fade as it dissolves
    const hunting = this.state === 'chase' || this.state === 'attack' || this.state === 'detect' || this.state === 'charge' || this.state === 'windup';
    const L = this.look;
    const rate = hunting ? L.pulse[1] : L.pulse[0];
    this.veinPhase = (this.veinPhase ?? Math.random() * 6) + dt * rate;
    const pulse = 0.55 + 0.45 * Math.sin(this.veinPhase);
    this.veinLevel = this.veinOverride ?? (L.veinBase * (hunting ? 1.35 : 1));
    const vein = this.veinLevel * pulse * (1 - dissolve) + this.hitFlash * 0.8;
    for (const u of this.glitch) {
      u.uTime.value = t;
      u.uHit.value = this.hitFlash;
      u.uGlitch.value = glitch;
      u.uDissolve.value = dissolve;
      u.uVein.value = vein;
    }
    if (this.core) {
      const k = (0.75 + 0.25 * pulse) * (1 - dissolve) * (Math.random() < 0.03 ? 0.4 : 1) + this.hitFlash;
      this.core.bead.material.color.copy(this.core.color).multiplyScalar(k);
      this.core.halo.material.opacity = k;
    }
    if (this.eyes) for (const e of this.eyes) e.visible = dissolve < 0.45 && !(this.state === 'stunned' && Math.random() < 0.3);
  }

  animateFallback(dt) {
    const C = this.cfg;
    const u = this.material.uniforms;
    u.uTime.value += dt;
    u.uHit.value = this.hitFlash;
    u.uGlitch.value = Math.max(this.hitFlash, this.state === 'stunned' ? 0.8 : 0, this.lit ? 0.35 : 0);
    if (this.state === 'dissolve') u.uDissolve.value = Math.min(1, this.stateTime / C.dissolveTime);

    const p = this.parts;
    const t = u.uTime.value;
    const moveK = Math.min(1, this.speed / 1.2);
    this.phase += dt * (1.5 + this.speed * 2.1);
    const s = Math.sin(this.phase);
    const c = Math.cos(this.phase);
    p.thighL.rotation.x = s * 0.6 * moveK;
    p.thighR.rotation.x = -s * 0.6 * moveK;
    p.shinL.rotation.x = Math.max(0, -c) * 0.9 * moveK;
    p.shinR.rotation.x = Math.max(0, c) * 0.9 * moveK;
    p.hips.position.y = 1.16 + Math.abs(c) * 0.04 * moveK;
    p.torso.rotation.x = 0.5 + moveK * 0.15 + Math.sin(t * 1.3) * 0.03; // hunched

    let armX = -s * 0.35 * moveK + 0.15;
    let armZ = 0.08;
    if (this.state === 'attack') {
      const k = this.stateTime < C.attackWindup ? this.stateTime / C.attackWindup : Math.max(0, 1 - (this.stateTime - C.attackWindup) * 4);
      armX = -2.4 * k + 0.15;
      armZ = 0.25 * k;
    }
    p.armL.rotation.set(armX, 0, armZ);
    p.armR.rotation.set(this.state === 'attack' ? armX : s * 0.35 * moveK + 0.15, 0, -armZ);
    p.foreL.rotation.x = -0.25 - (this.state === 'attack' ? 0.4 : 0);
    p.foreR.rotation.x = -0.25 - (this.state === 'attack' ? 0.4 : 0);

    // Head: slow tilt plus sudden twitches; snaps sideways when it notices you.
    const tw = this.twitch;
    tw.t -= dt;
    if (tw.t <= 0) {
      tw.t = 0.8 + Math.random() * 2.4;
      tw.dur = 0.14;
      tw.z = (Math.random() - 0.5) * 1.1;
    }
    tw.dur -= dt;
    const twitch = tw.dur > 0 ? tw.z : 0;
    p.head.rotation.set(-0.55 + Math.sin(t * 0.7) * 0.05, Math.sin(t * 0.4) * 0.2, (this.state === 'detect' ? 0.6 : 0.15) + twitch);

    if (this.state === 'stunned') {
      p.torso.rotation.x = -0.25 + (Math.random() - 0.5) * 0.2;
      p.head.rotation.z += (Math.random() - 0.5) * 0.6;
    }
    this.smoke?.update(dt);
  }

  #remove() {
    this.dead = true;
    this.#dropPhysics();
    events.emit('enemy:dissolved', { enemy: this });
    this.dispose();
  }

  /** Capsule, body and controller out of the world (once; a disposed world is left alone). */
  #dropPhysics() {
    if (this.physicsGone) return;
    this.physicsGone = true;
    if (this.world !== this.game.physics?.world) return; // the scene's world was already thrown away
    try {
      if (this.collider) this.world.removeCollider(this.collider, false);
      this.collider = null;
      this.world.removeRigidBody(this.body);
      this.world.removeCharacterController(this.controller);
    } catch {
      /* world freed */
    }
  }

  dispose() {
    this.dead = true;
    this.#dropPhysics(); // N2b: enemies.clear() mid-scene left invisible capsules behind
    this.offs?.forEach((off) => off());
    this.object.removeFromParent();
    this.mixer?.stopAllAction();
    this.object.traverse((o) => {
      if (isEyeMaterial(o.material)) return;
      if (!this.mixer) o.geometry?.dispose();
      // GLB path: geometry/textures are shared with the cached GLB; only the cloned material is ours.
      if (o.material) [o.material].flat().forEach((m) => m.dispose());
    });
  }
}

/**
 * Tripo clips animate the skeleton root's scale to 0.01 and store bone translations in cm, but
 * only half the bones have translation tracks: the rest keep their metre offsets x0.01 and the
 * body collapses. Fix (once per GLB): drop the constant root-scale track, rescale the
 * descendants' position tracks back to metres.
 */
export function fixClipUnits(gltf) {
  if (gltf.userData.clipUnitsFixed) return;
  gltf.userData.clipUnitsFixed = true;
  for (const clip of gltf.animations) {
    const st = clip.tracks.find((t) => t.name.endsWith('.scale') && Math.abs(t.values[0] - 1) > 0.01
      && t.values.every((v) => Math.abs(v - t.values[0]) < 1e-4));
    if (!st) continue;
    const s = st.values[0];
    const root = gltf.scene.getObjectByName(st.name.slice(0, -'.scale'.length));
    const below = new Set();
    root?.traverse((o) => o !== root && below.add(o.name));
    clip.tracks = clip.tracks.filter((t) => t !== st);
    for (const t of clip.tracks) {
      if (t.name.endsWith('.position') && below.has(t.name.slice(0, -'.position'.length))) {
        for (let i = 0; i < t.values.length; i++) t.values[i] *= s;
      }
    }
  }
  stripRootMotion(gltf);
}

/**
 * The Tripo Walk/Run clips of the Listener (and Brute) carry the Hip bone metres forward and snap it
 * back every loop: the body (and the boss crystals on its spine) jumped away from the collider.
 * Removes each travelling axis' linear drift and centres it on the rest pose (the bob stays).
 */
function stripRootMotion(gltf) {
  const hip = gltf.scene.getObjectByName('Hip');
  if (!hip) return;
  const rest = hip.position.toArray();
  for (const clip of gltf.animations) {
    const t = clip.tracks.find((x) => x.name === 'Hip.position');
    if (!t || t.times.length < 2) continue;
    const v = t.values;
    const n = t.times.length;
    const t0 = t.times[0];
    const span = t.times[n - 1] - t0;
    for (let a = 0; a < 3; a++) {
      // N2: close the loop on every axis (Walk's vertical/side residue popped at each wrap, ~0.25 m on the boss)
      const drift = v[(n - 1) * 3 + a] - v[a];
      if (Math.abs(drift) > 1e-4) for (let i = 0; i < n; i++) v[i * 3 + a] -= (drift * (t.times[i] - t0)) / span;
      if (Math.abs(drift) < 0.15) continue;
      // the travel axis: centred on the rest pose, and only a quarter of the surge left (the body
      // no longer lunges ahead of its collider and back every step)
      let sum = 0;
      for (let i = 0; i < n; i++) sum += v[i * 3 + a];
      const mean = sum / n;
      for (let i = 0; i < n; i++) v[i * 3 + a] = rest[a] + (v[i * 3 + a] - mean) * 0.25;
    }
  }
}

// --- static/glitch overlay for the textured GLB material ----------------------------

const GLSL_NOISE = /* glsl */ `
  float h3(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
  float n3(vec3 p) {
    vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }`;

/**
 * Clones a lit GLB material and layers the shared signal-creature look (LOOKS in look.js) on its
 * Tripo textures: cooled skin colour, metalness off (no env map: metal reads black), wet roughness
 * variation and fine normal grain, a cold blue fresnel rim (silhouettes read in the dark), emissive
 * veins that pulse (uVein), glitch bands that shear the skinned mesh, an RGB split + white-blue
 * flash on hits and the noise dissolve into static (bright edge).
 */
export function glitchMaterial(src, look = LOOKS.echo) {
  const m = src.clone();
  m.color?.set(look.skin);
  m.metalness = 0;
  m.metalnessMap = null;
  m.roughness = look.rough;
  const u = {
    uTime: { value: 0 }, uGlitch: { value: 0 }, uDissolve: { value: 0 }, uHit: { value: 0 },
    uVein: { value: look.veinBase }, uVeinColor: { value: new THREE.Color(...look.vein) },
    uRimColor: { value: new THREE.Color(...look.rim) }, uDust: { value: look.dusty ? 1 : 0 },
    uObjScale: { value: 1 },
  };
  u.uShift = { value: look === LOOKS.listener ? 0 : 1 }; // the boss flickers, never shifts
  m.userData.glitch = u;
  m.customProgramCacheKey = () => 'echo-glitch-13c';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uGlitch; uniform float uObjScale; uniform float uShift; varying vec3 vGlW; varying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position * uObjScale;')
      .replace('#include <skinning_vertex>', /* glsl */ `#include <skinning_vertex>
        {
          float band = step(0.9, fract(sin(floor(transformed.y * 7.0) * 91.7 + floor(uTime * 8.0) * 13.1) * 4375.5));
          transformed.x += uShift * band * (0.006 + uGlitch * 0.1) * sin(uTime * 60.0 + transformed.y * 20.0);
          transformed.z += uShift * band * (0.004 + uGlitch * 0.07) * cos(uTime * 47.0);
        }
        vGlW = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTime; uniform float uGlitch; uniform float uDissolve; uniform float uHit;
        uniform float uVein; uniform vec3 uVeinColor; uniform vec3 uRimColor; uniform float uDust;
        varying vec3 vGlW; varying vec3 vObj;\n${GLSL_NOISE}`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        float wet = n3(vObj * 9.0);
        diffuseColor.rgb = mix(diffuseColor.rgb * (0.75 + 0.5 * wet), vec3(dot(diffuseColor.rgb, vec3(0.33))) * 1.25, uDust * 0.75);`)
      .replace('#include <roughnessmap_fragment>', /* glsl */ `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor * mix(0.7 + 0.6 * wet, 1.3, uDust), 0.38, 1.0);`)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        {
          vec3 q = vObj * 22.0;
          vec3 g = vec3(n3(q) - 0.5, n3(q + 17.3) - 0.5, n3(q + 31.7) - 0.5);
          normal = normalize(normal + g * 0.1 * (1.0 - uDust * 0.5));
        }`)
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
        {
          float frE = pow(1.0 - saturate(abs(dot(normalize(vNormal), normalize(vViewPosition)))), 4.0); // vertex normal: no normal-map sparkle
          totalEmissiveRadiance += uRimColor * frE * (1.0 - uDust * 0.7);
          float v1 = 1.0 - abs(n3(vObj * 5.0 + 3.1) * 2.0 - 1.0);
          float v2 = 1.0 - abs(n3(vObj * 11.0 + 7.7) * 2.0 - 1.0);
          float vein = smoothstep(0.955, 0.995, v1) + 0.5 * smoothstep(0.97, 0.997, v2) * step(0.55, n3(vObj * 3.0));
          float flow = 0.7 + 0.3 * sin(vObj.y * 18.0 - uTime * 3.0);
          totalEmissiveRadiance += uVeinColor * vein * uVein * flow;
        }`)
      .replace('#include <opaque_fragment>', /* glsl */ `
        float dn = n3(vGlW * 7.0 + uTime * 0.3);
        if (dn < uDissolve) discard;
        float st = h3(vec3(floor(gl_FragCoord.xy / 2.0), floor(uTime * 24.0)));
        outgoingLight *= 0.86 + 0.14 * step(0.35, fract(vGlW.y * 38.0 - uTime * 2.5));
        outgoingLight += vec3(0.1, 0.14, 0.22) * step(0.985 - uGlitch * 0.3, st) * (0.15 + uGlitch);
        float split = step(0.5, fract(gl_FragCoord.y / 6.0 + floor(uTime * 30.0) * 0.37));
        outgoingLight *= mix(vec3(1.0), mix(vec3(1.7, 0.5, 0.6), vec3(0.4, 1.2, 1.8), split), min(1.0, uGlitch * 0.8));
        outgoingLight += vec3(0.7, 0.95, 1.5) * uHit * (0.5 + st);
        outgoingLight += vec3(0.8, 1.1, 1.8) * (1.0 - smoothstep(uDissolve, uDissolve + 0.1, dn)) * step(0.001, uDissolve) * 2.0;
        #include <opaque_fragment>`);
  };
  return m;
}

// --- procedural fallback body ------------------------------------------------------

const ECHO_VERT = /* glsl */ `
  #include <common>
  #include <fog_pars_vertex>
  uniform float uTime; uniform float uGlitch;
  varying vec3 vN; varying vec3 vV; varying vec3 vW;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    float band = step(0.9, fract(sin(floor(w.y * 7.0) * 91.7 + floor(uTime * 8.0) * 13.1) * 4375.5));
    w.x += band * (0.035 + uGlitch * 0.15) * sin(uTime * 60.0 + w.y * 20.0);
    w.z += band * (0.02 + uGlitch * 0.1) * cos(uTime * 47.0);
    vW = w.xyz;
    vec4 mvPosition = viewMatrix * w;
    vN = normalize(normalMatrix * normal);
    vV = -mvPosition.xyz;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;

const ECHO_FRAG = /* glsl */ `
  #include <common>
  #include <fog_pars_fragment>
  uniform float uTime; uniform float uDissolve; uniform float uHit; uniform float uEdge;
  varying vec3 vN; varying vec3 vV; varying vec3 vW;
  float h3(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
  float n3(vec3 p) {
    vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  void main() {
    vec3 N = normalize(vN); vec3 V = normalize(vV);
    float fr = pow(1.0 - abs(dot(N, V)), 2.0);
    float smoke = n3(vW * 5.0 + vec3(0.0, uTime * 1.6, 0.0));
    if (fr > 0.3 && smoke < fr + 0.05) discard;          // ragged, smoky outline
    float d = n3(vW * 7.0 + uTime * 0.3);
    if (d < uDissolve) discard;                           // breaks apart
    float st = h3(vec3(floor(gl_FragCoord.xy / 2.0), floor(uTime * 24.0)));
    vec3 col = vec3(0.004, 0.005, 0.009);
    col += vec3(0.07, 0.095, 0.15) * fr * smoke;          // faint smoky edge, not chrome
    col += vec3(0.12, 0.16, 0.24) * step(0.9, st) * (0.4 + fr); // static speckle
    col *= 0.55 + 0.45 * step(0.35, fract(vW.y * 38.0 - uTime * 2.5)); // signal scan bands
    col += vec3(0.16, 0.32, 0.75) * uEdge * fr * (0.5 + smoke);  // boss only: readable blue rim
    col += vec3(0.7, 0.95, 1.5) * uHit * (0.4 + st);
    col += vec3(0.8, 1.1, 1.8) * (1.0 - smoothstep(uDissolve, uDissolve + 0.1, d)) * step(0.001, uDissolve) * 2.0;
    gl_FragColor = vec4(col, 1.0);
    #include <fog_fragment>
  }`;

export function echoMaterial() {
  return new THREE.ShaderMaterial({
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 }, uDissolve: { value: 0 }, uHit: { value: 0 }, uGlitch: { value: 0 }, uEdge: { value: 0 },
    }]),
    vertexShader: ECHO_VERT,
    fragmentShader: ECHO_FRAG,
  });
}

/** Thin, elongated, hunched humanoid with too-long arms and fingers, glowing white eyes. ~3k tris. */
function buildEchoBody() {
  const mat = echoMaterial();
  const root = new THREE.Group();
  const seg = (parent, len, r0, r1, y = 0, x = 0) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    const geo = new THREE.CylinderGeometry(r1, r0, len, 7, 3);
    geo.translate(0, -len / 2, 0);
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    pivot.add(m);
    parent.add(pivot);
    return pivot;
  };
  const hips = new THREE.Group();
  hips.position.y = 1.16;
  root.add(hips);
  const thighL = seg(hips, 0.6, 0.07, 0.05, 0, -0.11);
  const thighR = seg(hips, 0.6, 0.07, 0.05, 0, 0.11);
  const shinL = seg(thighL, 0.62, 0.05, 0.035, -0.6);
  const shinR = seg(thighR, 0.62, 0.05, 0.035, -0.6);
  for (const shin of [shinL, shinR]) {
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.22, 6).rotateX(Math.PI / 2).translate(0, 0, 0.08), mat);
    foot.position.y = -0.62;
    shin.add(foot);
  }
  // torso: spine pointing up from the hips (cylinder flipped)
  const torso = new THREE.Group();
  hips.add(torso);
  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.09, 0.78, 8, 4).translate(0, 0.39, 0), mat);
  chest.scale.z = 0.62;
  chest.castShadow = true;
  torso.add(chest);
  // ribs: thin rings for an emaciated read
  for (let i = 0; i < 4; i++) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.13 - i * 0.008, 0.008, 4, 12), mat);
    rib.rotation.x = Math.PI / 2;
    rib.scale.y = 0.65;
    rib.position.y = 0.42 + i * 0.075;
    torso.add(rib);
  }
  const neck = new THREE.Group();
  neck.position.y = 0.78;
  torso.add(neck);
  const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.2, 6).translate(0, 0.1, 0), mat);
  neck.add(neckMesh);
  const head = new THREE.Group();
  head.position.y = 0.2;
  neck.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), mat);
  skull.scale.set(0.95, 1.55, 1.05);
  skull.position.set(0, 0.13, 0.01);
  head.add(skull);
  const eyeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 7, 8), fog: false });
  for (const x of [-0.04, 0.04]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 4), eyeMat);
    eye.position.set(x, 0.13, 0.105);
    eye.scale.set(1.4, 0.7, 1);
    head.add(eye);
  }
  const arm = (x) => {
    const shoulder = seg(torso, 0.58, 0.045, 0.035, 0.72, x);
    const fore = seg(shoulder, 0.6, 0.035, 0.025, -0.58);
    for (let f = 0; f < 3; f++) {
      const finger = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.009, 0.22, 4).translate(0, -0.11, 0), mat);
      finger.position.set((f - 1) * 0.018, -0.6, 0.01);
      finger.rotation.set(-0.15 + f * 0.05, 0, (f - 1) * 0.12);
      fore.add(finger);
    }
    return [shoulder, fore];
  };
  const [armL, foreL] = arm(-0.2);
  const [armR, foreR] = arm(0.2);
  armL.rotation.z = 0.08;
  armR.rotation.z = -0.08;

  const smoke = smokeWisps();
  root.add(smoke.points);

  return { root, material: mat, smoke, parts: { hips, thighL, thighR, shinL, shinR, torso, head, armL, armR, foreL, foreR } };
}

/** Dark smoke wisps rising off the body. */
export function smokeWisps() {
  const n = 70;
  const pos = new Float32Array(n * 3);
  const life = new Float32Array(n).map(() => Math.random());
  const reset = (i) => pos.set([(Math.random() - 0.5) * 0.5, 0.2 + Math.random() * 1.9, (Math.random() - 0.5) * 0.4], i * 3);
  for (let i = 0; i < n; i++) reset(i);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  const points = new THREE.Points(geo, new THREE.PointsMaterial({
    color: 0x0b0f17, size: 0.42, transparent: true, opacity: 0.5, depthWrite: false, map: smokeTex(),
  }));
  points.frustumCulled = false;
  return {
    points,
    update(dt) {
      for (let i = 0; i < n; i++) {
        life[i] -= dt * 0.6;
        if (life[i] <= 0) {
          life[i] = 1;
          reset(i);
        }
        pos[i * 3 + 1] += dt * 0.35;
        pos[i * 3] += (Math.random() - 0.5) * dt * 0.2;
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
}

let _smokeTex = null;
export function smokeTex() {
  if (_smokeTex) return _smokeTex;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 32, 32);
  _smokeTex = new THREE.CanvasTexture(c);
  return _smokeTex;
}
