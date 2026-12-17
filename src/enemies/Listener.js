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
  static BLIND_AI = false; // its own hearing (below); lures still pull it
  static LOOK = 'listener';
  static CORE_BAND = [0.64, 0.7];
  static MODEL_YAW = -Math.PI / 2; // GLB only (Tripo faces +X); the procedural body ignores it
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
    // N2: a lure beacon / other sounds pull it (it charges the sound, then listens there)
    const n = this.kind === 'boss' ? null : this.game.noise?.hear(this, 1.2);
    if (n && !n.player && (this.state === 'idle' || this.state === 'patrol' || this.state === 'search')) {
      this.target.copy(n.pos);
      this.lastSeen = 2;
      this.setState('chase');
    }
    const moving = p.grounded && p.horizontalSpeed > 0.6;
    let heard = false;
    if (p.sprinting && p.horizontalSpeed > 1 && dist < C.hearSprint) heard = true;
    else if (moving && !p.crouching && dist < C.hearWalk) heard = true;
    if (this.shotHeard) {
      heard = true;
      this.shotHeard = false;
    }
    const hunting = this.state === 'chase' || this.state === 'attack' || this.state === 'search';
    if (hunting && dist < C.touch && !this.game.hiding?.hidden) heard = true;
    if (this.game.hiding?.hidden) heard = this.shotHeard = false;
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
    p.hips.position.y = HIP + Math.abs(c) * 0.05 * moveK - run * 0.08;
    p.hips.rotation.z = s * 0.05 * moveK; // weight shift

    const breath = Math.sin(t * 1.6);
    p.chest.scale.set(1 + breath * 0.025, 1 + breath * 0.015, 1 + breath * 0.03);
    let lean = 0.3 + run * 0.4 + breath * 0.02;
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
      lean = 0.3 - 0.55 * k; // rears up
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
      lean = 0.3 - 0.3 * k + (this.stateTime > w ? 0.6 * Math.max(0, 1 - (this.stateTime - w) * 3) : 0);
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
    // signal distortion: the figure skips sideways for a frame now and then; the cracked core
    // flickers like a bad carrier, and fades with the dissolve
    const skip = Math.random() < (this.state === 'detect' || this.state === 'stunned' ? 0.12 : 0.025);
    p.torso.position.x = skip && this.kind !== 'boss' ? (Math.random() - 0.5) * 0.12 : 0;
    if (p.glow) {
      const fl = (0.8 + Math.sin(t * 13) * Math.sin(t * 3.1) * 0.2) * (Math.random() < 0.04 ? 0.3 : 1) * (this.heardNow ? 1.4 : 1);
      p.glow.color.setRGB(0.35 * fl, 1.1 * fl, 2.4 * fl);
      p.glow.opacity = 1 - u.uDissolve.value;
    }
    this.smoke?.update(dt);
  }
}

const HIP = 1.2;

/**
 * Tall, thin, eyeless figure (~2.6 m): long legs, a spine of dark overlapping plates, a cracked
 * blue core glowing through the chest, very long arms with long fingers, a narrow blank head with
 * two receiver blades. Plates use the Echo static shader; the core and cracks a glow material.
 */
/** Merges the meshes that share a pivot (they never move on their own): ~35 draws -> ~17. */
function mergeRigidParts(root, keep) {
  const groups = [];
  root.traverse((o) => o.isGroup && groups.push(o));
  for (const g of groups) {
    const all = g.children.filter((c) => c.isMesh && c !== keep);
    for (const mat of new Set(all.map((m) => m.material))) {
    const meshes = all.filter((m) => m.material === mat);
    if (meshes.length < 2) continue;
    const geos = meshes.map((m) => {
      m.updateMatrix();
      const geo = m.geometry.clone().applyMatrix4(m.matrix);
      m.geometry.dispose();
      return geo;
    });
    const mixed = geos.some((x) => !x.index);
    const merged = new THREE.Mesh(mergeGeometries(mixed ? geos.map((x) => (x.index ? x.toNonIndexed() : x)) : geos), meshes[0].material);
    merged.castShadow = meshes[0].castShadow;
    geos.forEach((x) => x.dispose());
    meshes.forEach((m) => m.removeFromParent());
    g.add(merged);
    }
  }
}

function buildListenerBody() {
  const mat = echoMaterial();
  mat.side = THREE.DoubleSide;
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.1, 2.4), transparent: true, fog: false });
  const root = new THREE.Group();
  const add = (parent, geo, pos = [0, 0, 0], rot = null, m = mat) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(...pos);
    if (rot) mesh.rotation.set(...rot);
    mesh.castShadow = m === mat;
    parent.add(mesh);
    return mesh;
  };
  // a limb: hexagonal tapered segment (reads as plated, not rubbery) + a joint plate
  const limb = (parent, len, r0, r1, at) => {
    const pivot = new THREE.Group();
    pivot.position.set(...at);
    parent.add(pivot);
    add(pivot, new THREE.CylinderGeometry(r1, r0, len, 6, 2).translate(0, -len / 2, 0));
    add(pivot, new THREE.CylinderGeometry(r0 * 1.25, r0 * 1.1, 0.06, 6), [0, -0.02, 0]);
    return pivot;
  };

  const hips = new THREE.Group();
  hips.position.y = HIP;
  root.add(hips);
  add(hips, new THREE.BoxGeometry(0.34, 0.14, 0.18), [0, 0.02, 0]);
  add(hips, new THREE.BoxGeometry(0.26, 0.06, 0.22), [0, -0.07, 0.01], [0.15, 0, 0]);
  const thighL = limb(hips, 0.62, 0.075, 0.05, [-0.13, -0.04, 0]);
  const thighR = limb(hips, 0.62, 0.075, 0.05, [0.13, -0.04, 0]);
  const shinL = limb(thighL, 0.56, 0.05, 0.026, [0, -0.62, 0]);
  const shinR = limb(thighR, 0.56, 0.05, 0.026, [0, -0.62, 0]);
  for (const [thigh, shin] of [[thighL, shinL], [thighR, shinR]]) {
    add(thigh, new THREE.BoxGeometry(0.1, 0.14, 0.05), [0, -0.6, 0.06], [0.2, 0, 0]); // knee plate
    add(shin, new THREE.BoxGeometry(0.07, 0.035, 0.28).translate(0, 0, 0.08), [0, -0.56, 0]); // long foot
  }

  // torso: a spine of overlapping dark plates, front and back; the chest plates are split and
  // cracked around a glowing core
  const torso = new THREE.Group();
  hips.add(torso);
  add(torso, new THREE.CylinderGeometry(0.035, 0.05, 1.0, 6).translate(0, 0.5, -0.02));
  const chest = new THREE.Group();
  torso.add(chest);
  for (let i = 0; i < 8; i++) {
    const y = 0.12 + i * 0.12;
    const w = 0.2 + 0.14 * Math.sin((i / 7) * Math.PI * 0.85 + 0.25);
    const front = i >= 4 && i <= 6;
    if (front) {
      for (const sx of [-1, 1]) add(chest, new THREE.BoxGeometry(w / 2 - 0.03, 0.095, 0.045), [sx * (w / 4 + 0.015), y, 0.075], [-0.18, sx * 0.12, sx * 0.05]);
    } else add(chest, new THREE.BoxGeometry(w, 0.095, 0.045), [0, y, 0.065], [-0.18, 0, 0]);
    add(chest, new THREE.BoxGeometry(w * 0.9, 0.1, 0.05), [0, y + 0.02, -0.085], [0.2, 0, 0]); // back plate
    if (i % 2 === 0) add(chest, new THREE.BoxGeometry(w * 0.85, 0.03, 0.16), [0, y - 0.05, -0.005]); // rib
  }
  // the cracked core: a faceted crystal behind the split plates + light leaking through cracks
  add(chest, new THREE.IcosahedronGeometry(0.075, 0), [0, 0.7, 0.04], null, glow);
  for (const [x, y, rz, l] of [[0.05, 0.78, 0.6, 0.14], [-0.06, 0.64, 0.9, 0.12], [0.07, 0.6, -0.7, 0.1], [-0.04, 0.82, -0.4, 0.11], [0.0, 0.53, 0.1, 0.09]]) {
    add(chest, new THREE.BoxGeometry(0.008, l, 0.01), [x, y, 0.1], [-0.18, 0, rz], glow);
  }
  // shoulder yoke
  add(torso, new THREE.BoxGeometry(0.66, 0.06, 0.15), [0, 1.0, 0], [0, 0, 0]);
  for (const sx of [-1, 1]) add(torso, new THREE.BoxGeometry(0.16, 0.09, 0.17), [sx * 0.3, 1.02, 0], [0, 0, sx * -0.25]);

  const neck = new THREE.Group();
  neck.position.set(0, 1.02, 0.02);
  torso.add(neck);
  add(neck, new THREE.CylinderGeometry(0.025, 0.035, 0.28, 6).translate(0, 0.14, 0), [0, 0, 0], [0.35, 0, 0]);
  const head = new THREE.Group();
  head.position.set(0, 0.27, 0.1);
  neck.add(head);
  // long blank skull tilted forward, a flat faceplate split by a glowing seam
  add(head, new THREE.CapsuleGeometry(0.06, 0.26, 3, 6), [0, 0.06, 0.02], [-0.5, 0, 0]);
  add(head, new THREE.BoxGeometry(0.075, 0.2, 0.02), [0, 0.0, 0.1], [-0.5, 0, 0]);
  add(head, new THREE.BoxGeometry(0.006, 0.16, 0.012), [0, 0.0, 0.113], [-0.5, 0, 0], glow);
  const fans = [];
  for (const k of [-1, 1]) {
    // receiver blades: thin plates swept back from the skull, they quiver when it hears
    const pivot = new THREE.Group();
    pivot.position.set(k * 0.05, 0.1, -0.04);
    pivot.userData.base = k * 0.25;
    head.add(pivot);
    add(pivot, new THREE.BoxGeometry(0.01, 0.34, 0.05).translate(0, 0.17, 0), [0, 0, 0], [-0.9, 0, k * 0.35]);
    fans.push(pivot);
  }

  const arm = (x) => {
    const shoulder = limb(torso, 0.8, 0.045, 0.034, [x, 0.98, 0]);
    const fore = limb(shoulder, 0.84, 0.034, 0.022, [0, -0.8, 0]);
    const hand = new THREE.Group();
    hand.position.y = -0.84;
    fore.add(hand);
    add(hand, new THREE.BoxGeometry(0.06, 0.09, 0.03), [0, -0.03, 0]);
    for (let f = 0; f < 4; f++) {
      // long thin fingers, slightly curled
      add(hand, new THREE.CylinderGeometry(0.006, 0.009, 0.28, 4).translate(0, -0.14, 0), [(f - 1.5) * 0.018, -0.07, 0.01], [-0.25 - f * 0.04, 0, (f - 1.5) * 0.09]);
    }
    return [shoulder, fore];
  };
  const [armL, foreL] = arm(-0.33);
  const [armR, foreR] = arm(0.33);

  mergeRigidParts(root, null);
  const smoke = smokeWisps();
  smoke.points.scale.setScalar(1.1);
  root.add(smoke.points);
  return { root, material: mat, smoke, parts: { hips, thighL, thighR, shinL, shinR, torso, chest, head, armL, armR, foreL, foreR, fans, glow } };
}
