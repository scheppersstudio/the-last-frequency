import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Echo, ECHO_CFG, echoMaterial, smokeWisps } from './Echo.js';
import { events } from '../core/EventBus.js';
import { SIZES } from '../core/normalize.js';

const CFG = {
  ...ECHO_CFG,
  radius: 0.55,
  halfHeight: 0.7, // capsule -> 2.5 m
  height: 2.5,
  sight: 0, // blind
  hearSprint: 15,
  hearShot: 25,
  hearWalk: 4, // footsteps when walking upright; crouch-walk is silent
  touch: 1.6, // senses you when you are this close while it hunts
  patrolSpeed: 0.75,
  chaseSpeed: 4.6,
  attackRange: 2.4,
  attackDamage: 40,
  attackWindup: 0.65,
  attackCooldown: 1.7,
  stunTime: 2,
  hitsToDissolve: 8,
  dissolveTime: 2.2,
  detectTime: 1.1, // roar before the charge
  searchTime: 4.5,
  turnRate: 3.2,
  pause: [3, 6],
  interference: 40,
  interferenceGain: 1.35,
};

/**
 * The Listener: blind guardian of the containment hall. Hears sprinting (15 m), emitter shots
 * (25 m) and walking footsteps within 4 m; crouch-walking (Ctrl / C) is silent. When it hears
 * you it roars, charges (Run) to where the sound came from and hits hard (40). If it arrives and
 * hears nothing it listens for a few seconds, then returns to its patrol. 8 emitter hits, stunned
 * 2 s per hit. Strong radio interference around it.
 * Visual: listener.glb if present (clips Idle, Walk, Run, Attack, Hit, Roar), otherwise a
 * procedural hulking eyeless figure with the Echo static shader.
 */
export class Listener extends Echo {
  static GLB = 'assets/models/listener.glb';
  static SIZE = SIZES.listener;
  static CFG = CFG;
  static KIND = 'listener';
  static EYES = false; // it has none
  static MODEL_YAW = 0;
  static STATE_CLIPS = {
    idle: ['idle'], patrol: ['walk'], detect: ['roar', 'idle'], chase: ['run', 'walk'], search: ['idle'],
    attack: ['attack'], stunned: ['hit', 'idle'], dissolve: ['hit', 'idle'],
  };

  constructor(game, opts) {
    super(game, opts);
    this.shotHeard = false;
    this.listenTurn = 0;
    this.offs = [
      events.on('weapon:pulse', ({ origin }) => {
        if (!this.dead && origin.distanceTo(this.feet) < this.cfg.hearShot) this.shotHeard = true;
      }),
    ];
  }

  /** Eyeless: never "sees". Noise only. */
  sense(dist) {
    const C = this.cfg;
    const p = this.game.player;
    const moving = p.grounded && p.horizontalSpeed > 0.6;
    let heard = false;
    if (p.sprinting && p.horizontalSpeed > 1 && dist < C.hearSprint) heard = true;
    else if (moving && !p.crouching && dist < C.hearWalk) heard = true;
    if (this.shotHeard) {
      heard = true;
      this.shotHeard = false;
    }
    const hunting = this.state === 'chase' || this.state === 'attack' || this.state === 'search';
    if (hunting && dist < C.touch) heard = true;
    this.heardNow = heard;
    return heard;
  }

  chasePoint() {
    return this.target; // where it last heard you
  }

  chaseCheck(dist, toTarget) {
    if (toTarget < 1.1 && this.lastSeen > 0.4) return 'search';
    return null;
  }

  extraState(dt, dist, sensed) {
    if (this.state !== 'search') return null;
    if (sensed) this.setState('chase');
    else if (this.stateTime > this.cfg.searchTime) this.setState('patrol');
    return { move: 0, face: null };
  }

  onStateChange(state, prev) {
    super.onStateChange(state, prev);
    const a = this.game.audio;
    if (state === 'detect') {
      a.screech(0.3);
      a.staticBurst(1.0, 0.3, 900);
      this.game.shake(0.35);
      events.emit('listener:alert', { enemy: this });
    }
  }

  onStrike() {
    this.game.shake(0.7);
    this.game.audio.staticBurst(0.5, 0.35, 700);
  }

  buildFallback() {
    return buildListenerBody();
  }

  /** Procedural animation: heavy gait, breathing, a listening head sweep, roar, overhead slam. */
  animateFallback(dt) {
    const C = this.cfg;
    const u = this.material.uniforms;
    u.uTime.value += dt;
    u.uHit.value = this.hitFlash;
    u.uGlitch.value = Math.max(this.hitFlash, this.state === 'stunned' ? 0.9 : 0, this.state === 'detect' ? 0.5 : 0);
    if (this.state === 'dissolve') u.uDissolve.value = Math.min(1, this.stateTime / C.dissolveTime);
    const p = this.parts;
    const t = u.uTime.value;
    const moveK = Math.min(1, this.speed / 1.0);
    const run = Math.min(1, Math.max(0, (this.speed - 1.5) / 2.5));
    this.phase += dt * (1.2 + this.speed * 1.5);
    const s = Math.sin(this.phase);
    const c = Math.cos(this.phase);

    // legs: short, heavy strides
    p.thighL.rotation.x = s * (0.45 + run * 0.3) * moveK;
    p.thighR.rotation.x = -s * (0.45 + run * 0.3) * moveK;
    p.shinL.rotation.x = Math.max(0, -c) * 0.8 * moveK;
    p.shinR.rotation.x = Math.max(0, c) * 0.8 * moveK;
    p.hips.position.y = 1.0 + Math.abs(c) * 0.06 * moveK - run * 0.08;
    p.hips.rotation.z = s * 0.05 * moveK; // weight shift

    const breath = Math.sin(t * 1.6);
    p.chest.scale.set(1 + breath * 0.025, 1 + breath * 0.015, 1 + breath * 0.03);
    let lean = 0.55 + run * 0.35 + breath * 0.02;
    let armX = -s * 0.4 * moveK + 0.25 + run * 0.4;
    let armXR = s * 0.4 * moveK + 0.25 + run * 0.4;
    let armZ = 0.18;
    let foreX = -0.35;
    let headX = -0.2;
    let headY = 0;
    let headZ = 0;

    if (this.state === 'idle' || this.state === 'search' || this.state === 'patrol') {
      // listening: slow sweeps with sudden stops, head cocked
      this.listenTurn += dt * (this.state === 'search' ? 1.8 : 0.7);
      headY = Math.sin(this.listenTurn) * 0.7;
      headZ = Math.sin(this.listenTurn * 0.5 + 1) * 0.3;
      headX = -0.1 + Math.sin(t * 0.9) * 0.05;
    }
    if (this.state === 'detect') {
      const k = Math.min(1, this.stateTime / 0.3);
      lean = 0.55 - 0.75 * k; // rears up
      armX = armXR = -0.9 * k;
      armZ = 0.9 * k;
      foreX = -0.8 * k;
      headX = -0.6 * k + (Math.random() - 0.5) * 0.08;
    }
    if (this.state === 'attack') {
      const w = C.attackWindup;
      const k = this.stateTime < w ? this.stateTime / w : Math.max(0, 1 - (this.stateTime - w) * 5);
      armX = armXR = -2.9 * k + 0.25;
      armZ = 0.25;
      foreX = -0.3 - 0.6 * k;
      lean = 0.55 - 0.35 * k + (this.stateTime > w ? 0.5 * Math.max(0, 1 - (this.stateTime - w) * 3) : 0);
    }
    if (this.state === 'stunned') {
      lean = 0.1 + (Math.random() - 0.5) * 0.25;
      headZ = (Math.random() - 0.5) * 0.8;
    }
    p.torso.rotation.x = lean;
    p.armL.rotation.set(armX, 0, armZ);
    p.armR.rotation.set(armXR, 0, -armZ);
    p.foreL.rotation.x = foreX;
    p.foreR.rotation.x = foreX;
    p.head.rotation.set(headX, headY, headZ);
    for (const f of p.fans) f.rotation.y = f.userData.base + Math.sin(t * 7 + f.userData.base) * 0.08 * (this.heardNow ? 2 : 1);
    this.smoke?.update(dt);
  }
}

/**
 * Hulking eyeless figure (~2.5 m): broad hunched back, small head with two big membrane "ear"
 * fans, long thick arms that nearly reach the floor, three-clawed hands. ~5k tris.
 */
/** Merges the meshes that share a pivot (they never move on their own): ~35 draws -> ~17. */
function mergeRigidParts(root, keep) {
  const groups = [];
  root.traverse((o) => o.isGroup && groups.push(o));
  for (const g of groups) {
    const meshes = g.children.filter((c) => c.isMesh && c !== keep);
    if (meshes.length < 2) continue;
    const geos = meshes.map((m) => {
      m.updateMatrix();
      const geo = m.geometry.clone().applyMatrix4(m.matrix);
      m.geometry.dispose();
      return geo;
    });
    const merged = new THREE.Mesh(mergeGeometries(geos), meshes[0].material);
    merged.castShadow = true;
    geos.forEach((x) => x.dispose());
    meshes.forEach((m) => m.removeFromParent());
    g.add(merged);
  }
}

function buildListenerBody() {
  const mat = echoMaterial();
  mat.side = THREE.DoubleSide; // the ear membranes are single discs
  const root = new THREE.Group();
  const add = (parent, geo, pos = [0, 0, 0], scale = null, rot = null) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...pos);
    if (scale) m.scale.set(...scale);
    if (rot) m.rotation.set(...rot);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  const limb = (parent, len, r0, r1, at) => {
    const pivot = new THREE.Group();
    pivot.position.set(...at);
    parent.add(pivot);
    const geo = new THREE.CapsuleGeometry((r0 + r1) / 2, len, 3, 9).translate(0, -len / 2, 0);
    const m = add(pivot, geo);
    m.scale.set(r0 / ((r0 + r1) / 2), 1, 1);
    return pivot;
  };

  const hips = new THREE.Group();
  hips.position.y = 1.0;
  root.add(hips);
  add(hips, new THREE.SphereGeometry(0.32, 14, 10), [0, 0.05, 0], [1.15, 0.8, 0.85]);
  const thighL = limb(hips, 0.42, 0.17, 0.13, [-0.22, 0, 0]);
  const thighR = limb(hips, 0.42, 0.17, 0.13, [0.22, 0, 0]);
  const shinL = limb(thighL, 0.4, 0.13, 0.09, [0, -0.5, 0]);
  const shinR = limb(thighR, 0.4, 0.13, 0.09, [0, -0.5, 0]);
  for (const shin of [shinL, shinR]) add(shin, new THREE.SphereGeometry(0.12, 10, 6), [0, -0.5, 0.08], [0.9, 0.45, 1.6]);

  const torso = new THREE.Group();
  hips.add(torso);
  const chest = add(torso, new THREE.SphereGeometry(0.5, 18, 14), [0, 0.62, 0], [1.25, 1.1, 0.9]);
  add(torso, new THREE.SphereGeometry(0.42, 14, 10), [0, 0.9, -0.22], [1.2, 0.9, 0.8]); // back hump
  // spine ridges along the hump
  for (let i = 0; i < 6; i++) add(torso, new THREE.ConeGeometry(0.05, 0.22, 5), [0, 0.45 + i * 0.13, -0.48 + Math.sin(i * 0.5) * 0.12], null, [-1.0 - i * 0.12, 0, 0]);

  const neck = new THREE.Group();
  neck.position.set(0, 1.05, 0.25);
  torso.add(neck);
  add(neck, new THREE.CapsuleGeometry(0.11, 0.18, 3, 8), [0, 0.08, 0.05], null, [0.6, 0, 0]);
  const head = new THREE.Group();
  head.position.set(0, 0.22, 0.14);
  neck.add(head);
  add(head, new THREE.SphereGeometry(0.17, 14, 10), [0, 0.02, 0.06], [0.85, 0.95, 1.35]); // eyeless, elongated
  add(head, new THREE.SphereGeometry(0.1, 10, 8), [0, -0.08, 0.2], [1.1, 0.6, 1]); // jaw
  const fans = [];
  for (const k of [-1, 1]) {
    // membrane "ears": thin flattened discs that quiver when it hears something
    const pivot = new THREE.Group();
    pivot.position.set(k * 0.13, 0.04, 0.0);
    pivot.userData.base = k * 0.5;
    head.add(pivot);
    add(pivot, new THREE.CircleGeometry(0.24, 9, 0, Math.PI), [k * 0.2, 0, 0], [1, 1.3, 1], [0, k * Math.PI / 2, -k * 0.3]);
    add(pivot, new THREE.CylinderGeometry(0.012, 0.03, 0.4, 5), [k * 0.2, 0.05, 0], null, [0, 0, k * 1.2]);
    fans.push(pivot);
  }

  const arm = (x) => {
    const shoulder = limb(torso, 0.62, 0.15, 0.12, [x, 0.95, 0.05]);
    add(shoulder, new THREE.SphereGeometry(0.2, 12, 8), [0, 0, 0]);
    const fore = limb(shoulder, 0.62, 0.12, 0.09, [0, -0.72, 0]);
    const hand = new THREE.Group();
    hand.position.y = -0.74;
    fore.add(hand);
    add(hand, new THREE.SphereGeometry(0.1, 10, 6), [0, 0, 0], [1.1, 0.7, 1]);
    for (let f = 0; f < 3; f++) {
      const claw = new THREE.ConeGeometry(0.025, 0.32, 5).translate(0, -0.16, 0);
      add(hand, claw, [(f - 1) * 0.06, -0.04, 0.03], null, [-0.35, 0, (f - 1) * 0.25]);
    }
    return [shoulder, fore];
  };
  const [armL, foreL] = arm(-0.66);
  const [armR, foreR] = arm(0.66);

  mergeRigidParts(root, chest);
  const smoke = smokeWisps();
  smoke.points.scale.setScalar(1.35);
  root.add(smoke.points);
  return { root, material: mat, smoke, parts: { hips, thighL, thighR, shinL, shinR, torso, chest, head, armL, armR, foreL, foreR, fans } };
}
