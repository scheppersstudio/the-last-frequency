import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { Enemy } from './Enemy.js';
import { RAPIER } from '../core/Physics.js';
import { events } from '../core/EventBus.js';
import { assets } from '../core/assets.js';
import { SIZES, normalizeObject } from '../core/normalize.js';

const CFG = {
  radius: 0.3,
  halfHeight: 0.75, // capsule -> 2.1 m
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
};
const GLB = 'assets/models/echo.glb';
const CLIPS = { idle: /idle/i, walk: /walk/i, run: /run|sprint|chase/i, attack: /attack|swipe|hit_?a/i, hit: /hit|hurt|damage|stun/i };

const _to = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _ray = new THREE.Vector3();
const _eye = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _box = new THREE.Box3();

let glbPromise = null;

/**
 * The Echo: patrol → detect (sight cone 20 m, hears sprinting within 12 m) → chase →
 * attack (1.8 m melee, 15 dmg, 1.2 s cycle) → stunned (1.5 s per hit) → dissolve (3 hits).
 * Rapier kinematic character controller + steering with 3-ray obstacle avoidance.
 * A steady flashlight beam on it halves its speed.
 */
export class Echo extends Enemy {
  /** Loads echo.glb once if it exists (call from the scene's load()). */
  static preload(loader) {
    if (!assets.has(GLB)) return Promise.resolve(null);
    glbPromise ??= loader.tryGLB(GLB);
    return glbPromise;
  }

  constructor(game, { position, yaw = 0, patrolRadius = 5, aware = false } = {}) {
    super();
    this.game = game;
    this.home = position.clone();
    this.patrolRadius = patrolRadius;
    this.yaw = yaw;
    this.hits = 0;
    this.hitFlash = 0;
    this.lastSeen = 0;
    this.speed = 0;
    this.lit = false;
    this.vy = 0;
    this.phase = Math.random() * 10;
    this.twitch = { t: 1 + Math.random() * 2, dur: 0, z: 0 };
    this.waypoint = position.clone();
    this.sightTimer = 0;
    this.canSeeCached = false;

    this.object = new THREE.Group();
    this.object.position.copy(position);
    this.object.rotation.y = yaw;
    this.#buildVisual();

    // Invisible hit volume for the emitter raycast (slightly generous).
    this.hitbox = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 1.4, 2, 8), new THREE.MeshBasicMaterial({ visible: false }));
    this.hitbox.position.y = 1.15;
    this.hitbox.userData.enemy = this;
    this.object.add(this.hitbox);

    const { world } = game.physics;
    const c = { x: position.x, y: position.y + CFG.halfHeight + CFG.radius + 0.05, z: position.z };
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(c.x, c.y, c.z));
    this.collider = world.createCollider(RAPIER.ColliderDesc.capsule(CFG.halfHeight, CFG.radius), this.body);
    this.controller = world.createCharacterController(0.02);
    this.controller.enableAutostep(0.35, 0.2, true);
    this.controller.enableSnapToGround(0.4);
    this.controller.setSlideEnabled(true);
    this.pos = new THREE.Vector3(c.x, c.y, c.z); // capsule centre
    this.world = world;

    this.setState(aware ? 'detect' : 'patrol');
  }

  get feet() {
    return this.object.position;
  }

  // --- visuals ---------------------------------------------------------------------

  async #buildVisual() {
    const gltf = glbPromise ? await glbPromise : null;
    if (gltf) {
      const model = cloneSkinned(gltf.scene);
      model.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.frustumCulled = false; // skinned bounds are unreliable
        }
      });
      this.visual = normalizeObject(model, SIZES.echo);
      this.object.add(this.visual);
      this.mixer = new THREE.AnimationMixer(model);
      this.actions = {};
      for (const [key, re] of Object.entries(CLIPS)) {
        const clip = gltf.animations.find((a) => re.test(a.name));
        if (clip) this.actions[key] = this.mixer.clipAction(clip);
      }
      this.#playClip(this.state);
      return;
    }
    const body = buildEchoBody();
    this.parts = body.parts;
    this.material = body.material;
    this.smoke = body.smoke;
    this.visual = body.root;
    this.object.add(body.root);
  }

  #playClip(state) {
    if (!this.actions) return;
    const key = { patrol: 'walk', detect: 'idle', chase: 'run', attack: 'attack', stunned: 'hit', dissolve: 'hit' }[state] ?? 'idle';
    const action = this.actions[key] ?? this.actions.walk ?? this.actions.idle;
    if (!action || action === this.currentAction) return;
    action.reset().fadeIn(0.2).play();
    if (key === 'attack' || key === 'hit') action.setLoop(THREE.LoopOnce, 1).clampWhenFinished = true;
    this.currentAction?.fadeOut(0.2);
    this.currentAction = action;
  }

  onStateChange(state) {
    this.#playClip(state);
    const audio = this.game.audio;
    if (state === 'detect') audio.screech(0.12);
    if (state === 'attack') this.struck = false;
  }

  // --- combat ----------------------------------------------------------------------

  /** Emitter pulse hit. */
  hit(amount = 1, point = null) {
    if (this.dead || this.state === 'dissolve') return;
    this.hits += amount;
    this.hitFlash = 1;
    this.lastSeen = 0;
    this.game.audio.staticBurst(0.35, 0.28, 2600);
    events.emit('enemy:hit', { enemy: this, hits: this.hits, point });
    if (this.hits >= CFG.hitsToDissolve) {
      this.setState('dissolve');
      this.world.removeCollider(this.collider, false);
      this.collider = null;
      this.game.audio.staticBurst(1.6, 0.35, 1800);
      _box.setFromCenterAndSize(this.feet.clone().setY(this.feet.y + 1.1), new THREE.Vector3(0.7, 2.2, 0.5));
      this.game.effects.dissolve(_box, 140);
      events.emit('enemy:dissolving', { enemy: this });
    } else {
      this.setState('stunned');
    }
  }

  // --- AI + movement (fixed 60 Hz) -------------------------------------------------

  fixedUpdate(dt) {
    if (this.dead) return;
    this.stateTime += dt;
    const g = this.game;
    const player = g.player;
    _to.subVectors(player.position, this.feet).setY(0);
    const dist = _to.length();
    this.sightTimer -= dt;
    if (this.sightTimer <= 0) {
      this.sightTimer = 0.15;
      this.canSeeCached = this.#canSee(dist, this.state === 'chase' || this.state === 'attack');
    }
    const sees = this.canSeeCached;
    const hears = player.sprinting && player.horizontalSpeed > 1 && dist < CFG.hearSprint;
    if (sees) this.lastSeen = 0;
    else this.lastSeen += dt;

    let move = 0;
    let face = null;
    switch (this.state) {
      case 'patrol':
        _dir.subVectors(this.waypoint, this.feet).setY(0);
        if (_dir.length() < 0.6 || this.stateTime > 12) {
          this.#newWaypoint();
          this.stateTime = 0;
        }
        move = CFG.patrolSpeed;
        face = _dir;
        if (sees || hears) this.setState('detect');
        break;
      case 'detect':
        face = _to;
        if (this.stateTime > 0.7) this.setState('chase');
        break;
      case 'chase':
        face = _dir.copy(_to);
        move = CFG.chaseSpeed;
        if (dist < CFG.attackRange) this.setState('attack');
        else if (this.lastSeen > CFG.loseTime && dist > 10) this.setState('patrol');
        break;
      case 'attack':
        face = _to;
        if (!this.struck && this.stateTime >= CFG.attackWindup) {
          this.struck = true;
          if (dist < CFG.attackRange + 0.4) g.health.damage(CFG.attackDamage, this);
        }
        if (this.stateTime >= CFG.attackCooldown) {
          if (dist < CFG.attackRange) {
            this.stateTime = 0; // swing again
            this.struck = false;
          } else this.setState('chase');
        }
        break;
      case 'stunned':
        if (this.stateTime > CFG.stunTime) this.setState('chase');
        break;
      case 'dissolve':
        if (this.stateTime > CFG.dissolveTime) this.#remove();
        return;
      default:
        break;
    }
    if (this.lit) move *= 0.5;

    // Turn towards the facing direction
    if (face && face.lengthSq() > 1e-4) {
      const want = Math.atan2(face.x, face.z);
      let d = want - this.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yaw += THREE.MathUtils.clamp(d, -CFG.turnRate * dt, CFG.turnRate * dt);
    }

    // Steering with obstacle avoidance
    const desired = _dir.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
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
    this.object.position.set(this.pos.x, this.pos.y - CFG.halfHeight - CFG.radius, this.pos.z);
    this.object.rotation.y = this.yaw;
  }

  #newWaypoint() {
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
    desired.applyAxisAngle(THREE.Object3D.DEFAULT_UP, left >= right ? 1.0 : -1.0);
  }

  #free(origin, dir, len) {
    const g = this.game;
    const hit = g.physics.castRay(origin, dir, len, this.collider, (c) => c.handle !== g.player.collider.handle);
    return hit ? hit.distance : len;
  }

  #canSee(dist, aware) {
    const g = this.game;
    if (dist > CFG.sight) return false;
    if (!aware) {
      _fwd.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
      if (dist > 1.5 && _fwd.dot(_ray.copy(_to).normalize()) < CFG.sightCos) return false;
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
    // Flashlight: a steady beam on it slows it down
    const fl = g.flashlight;
    _ray.set(this.pos.x, this.pos.y + 0.4, this.pos.z).sub(g.camera.position);
    const d = _ray.length();
    g.camera.getWorldDirection(_fwd);
    this.lit = fl.on && fl.level > 0.6 && fl.flicker <= 0 && d < fl.light.distance
      && _ray.divideScalar(d).dot(_fwd) > Math.cos(fl.light.angle * 0.9);

    this.hitFlash = Math.max(0, this.hitFlash - dt * 3);
    this.mixer?.update(dt);
    if (this.material) this.#animate(dt);
  }

  #animate(dt) {
    const u = this.material.uniforms;
    u.uTime.value += dt;
    u.uHit.value = this.hitFlash;
    u.uGlitch.value = Math.max(this.hitFlash, this.state === 'stunned' ? 0.8 : 0, this.lit ? 0.35 : 0);
    if (this.state === 'dissolve') u.uDissolve.value = Math.min(1, this.stateTime / CFG.dissolveTime);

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
      const k = this.stateTime < CFG.attackWindup ? this.stateTime / CFG.attackWindup : Math.max(0, 1 - (this.stateTime - CFG.attackWindup) * 4);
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
    if (this.collider) this.world.removeCollider(this.collider, false);
    this.world.removeRigidBody(this.body);
    this.world.removeCharacterController(this.controller);
    events.emit('enemy:dissolved', { enemy: this });
    this.dispose();
  }

  dispose() {
    this.object.removeFromParent();
    this.object.traverse((o) => {
      if (!this.mixer) o.geometry?.dispose();
      if (o.material && !this.mixer) [o.material].flat().forEach((m) => m.dispose());
    });
  }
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
  uniform float uTime; uniform float uDissolve; uniform float uHit;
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
    col += vec3(0.7, 0.95, 1.5) * uHit * (0.4 + st);
    col += vec3(0.8, 1.1, 1.8) * (1.0 - smoothstep(uDissolve, uDissolve + 0.1, d)) * step(0.001, uDissolve) * 2.0;
    gl_FragColor = vec4(col, 1.0);
    #include <fog_fragment>
  }`;

function echoMaterial() {
  return new THREE.ShaderMaterial({
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 }, uDissolve: { value: 0 }, uHit: { value: 0 }, uGlitch: { value: 0 },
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
function smokeWisps() {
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
function smokeTex() {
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
