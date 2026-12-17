import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Listener } from './Listener.js';
import { ECHO_CFG } from './Echo.js';
import { events } from '../core/EventBus.js';

const CFG = {
  ...ECHO_CFG,
  radius: 0.85, halfHeight: 1.15, height: 4.0,
  sight: 0, chaseSpeed: 2.5, patrolSpeed: 1.4, turnRate: 2.4,
  hitsToDissolve: 1e9, dissolveTime: 3.6, ignoreLight: true,
  interference: 45, interferenceGain: 1.4,
};
/** Per phase (1..3): movement, slam rhythm, charges, shockwaves. */
const PHASES = [
  null,
  { speed: 2.4, windup: 1.0, slamCd: 2.6, waves: 1, charge: false },
  { speed: 2.7, windup: 0.9, slamCd: 2.3, waves: 1, charge: false },
  { speed: 3.5, windup: 0.85, slamCd: 1.7, waves: 2, charge: true }, // 15Q: 0.62 s could not be escaped
];
const HEAR = { walk: 16, sprint: 34, shot: 46, cannon: 60, land: 22, touch: 3.2 };
// 15Q fairness: reach 2.7 → 2.2, radius 3.4 → 2.0 (max 4.2 m) and longer windups (the hit area reached 6.1 m, past the 4.4 m trigger:
// backing off on the screech never escaped, 16/16 hits in a test; now it can be dodged, standing still still hurts)
const SLAM = { range: 4.4, reach: 2.2, radius: 2.0, damage: 35, ring: 15, ringSpeed: 8.5, ringMax: 13, arc: 1.2 };
const CHARGE = { speed: 11, max: 1.7, damage: 30, hit: 2.1, wind: 0.85, cd: 6, min: 6, maxDist: 17 };
const CRYSTAL_HP = 34;
/** Damage per hit: [weapon][part] (part: crystal | body). Only charged cannon beams really crack crystals. */
const DMG = { cannon: { crystal: 13, body: 3 }, emitter: { crystal: 2.4, body: 0.5 } };
/** Crystal mounts on the procedural body's torso (local, before the 1.6x body scale). Two chest, one back. */
const MOUNTS = [[-0.15, 0.8, 0.14, 0.25], [0.15, 0.6, 0.14, -0.2], [0, 0.9, -0.15, 3.14]];
const BODY_SCALE = 1.6; // the procedural Listener body is 2.5 m; the boss is 4 m

const _to = new THREE.Vector3();
const _d = new THREE.Vector3();
const _w = new THREE.Vector3();
const _p = new THREE.Vector3();
const _m4 = new THREE.Matrix4();
const _q4 = new THREE.Quaternion();
const _e = new THREE.Euler();
const _one = new THREE.Vector3(1, 1, 1);

/** Merges every mesh into its nearest ancestor in `keep` (the parts that animate): fewer draws. */
function consolidate(root, keep) {
  root.updateMatrixWorld(true);
  const byOwner = new Map();
  root.traverse((o) => {
    if (!o.isMesh) return;
    let owner = o.parent;
    while (owner && !keep.has(owner)) owner = owner.parent;
    if (!owner) return;
    const key = owner.uuid + o.material.uuid;
    if (!byOwner.has(key)) byOwner.set(key, { owner, meshes: [] });
    byOwner.get(key).meshes.push(o);
  });
  for (const { owner, meshes } of byOwner.values()) {
    if (meshes.length < 2) continue;
    const inv = new THREE.Matrix4().copy(owner.matrixWorld).invert();
    const geos = meshes.map((m) => {
      const g = m.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
      const out = g.index ? g.toNonIndexed() : g;
      for (const k of Object.keys(out.attributes)) if (!['position', 'normal', 'uv'].includes(k)) out.deleteAttribute(k);
      return out;
    });
    const merged = mergeGeometries(geos);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, meshes[0].material);
    mesh.castShadow = meshes[0].castShadow;
    for (const m of meshes) {
      m.removeFromParent();
      m.geometry.dispose();
    }
    owner.add(mesh);
  }
}

/**
 * FINAL BOSS — THE LISTENER (kind 'boss'), guarding the reactor core. Blind: hunts by sound
 * (footsteps, sprinting, landings, shots); crouch-walking is silent. Three glowing weak-point
 * crystals (two on the chest, one on the back); charged cannon beams crack them, the emitter only
 * chips. Each broken crystal = next phase:
 *  1 (100–66 %): stalks the sound, overhead slam (35) + a shockwave arc you jump over or sidestep.
 *  2 (66–33 %): roars, the arena turns red, calls Echoes up out of the floor (boss_adds: 2 waves of 3).
 *  3 (<33 %): faster, straight-line charges (dodge sideways; it staggers if it hits the railing),
 *             double shockwaves.
 * On death it collapses and dissolves. Visual: listener.glb when present (clips Idle, Walk, Run,
 * Attack, Hit, Roar — missing ones tolerated), else the procedural Listener body scaled to 4 m.
 * Events: boss:intro/roar/slam/shockwave/weakpoint/stagger/death/start/end + boss_roar, boss_slam,
 * boss_shockwave, boss_step, boss_weakpoint_crack, boss_death; 'boss:phase' {phase}.
 */
export class Boss extends Listener {
  static SIZE = { height: 4.0 };
  static CFG = CFG;
  static KIND = 'boss';
  static STATE_CLIPS = {
    rise: ['roar', 'idle'], stalk: ['walk'], search: ['idle'], windup: ['attack'], slam: ['attack'], recover: ['idle'],
    roar: ['roar', 'idle'], chargeWind: ['roar', 'idle'], charge: ['run', 'walk'], stagger: ['hit', 'idle'], dissolve: ['hit', 'idle'],
  };

  /** opts.arena: {center, ringR, pitR} — keeps its path on the walkway round the pit. */
  constructor(game, opts) {
    super(game, { ...opts, aware: false });
    this.arena = opts.arena ?? null;
    this.crystals = [];
    this.fight = 1;
    this.heard = false;
    this.slamCd = 1.5;
    this.chargeCd = 2;
    this.staggerCd = 0;
    this.stepAcc = 0;
    this.lastFeet = this.feet.clone();
    this.offs.push(
      events.on('player:footstep', ({ sprint, crouch }) => {
        const d = this.#playerDist();
        if (!crouch && d < (sprint ? HEAR.sprint : HEAR.walk)) this.heard = true;
      }),
      events.on('player:land', () => this.#playerDist() < HEAR.land && (this.heard = true)),
      events.on('weapon:pulse', ({ origin }) => origin.distanceTo(this.feet) < HEAR.shot && (this.heard = true)),
      events.on('cannon:fire', ({ origin }) => origin.distanceTo(this.feet) < HEAR.cannon && (this.heard = true)),
    );
    this.hitboxes = [this.hitbox];
    this.hitbox.scale.set(0.8, 1, 0.8); // slimmer body volume so the crystals stick out of it
    this.rig.position.y = -CFG.height; // starts under the floor plates
    this.setState('rise');
    this.#buildCrystals();
  }

  get hpFraction() {
    return this.crystals.reduce((n, c) => n + Math.max(0, c.hp), 0) / (CRYSTAL_HP * 3);
  }

  get broken() {
    return this.crystals.filter((c) => c.hp <= 0).length;
  }

  #playerDist() {
    return _to.subVectors(this.game.player.position, this.feet).setY(0).length();
  }

  // --- body --------------------------------------------------------------------------

  buildFallback() {
    const body = super.buildFallback();
    const p = body.parts;
    // one draw per moving part: neck, hands, ear fans and the chest fold into their animated parent
    consolidate(body.root, new Set([body.root, p.hips, p.thighL, p.thighR, p.shinL, p.shinR, p.torso, p.head, p.armL, p.armR, p.foreL, p.foreR]));
    body.root.scale.setScalar(BODY_SCALE);
    body.smoke.points.scale.setScalar(1.35 * 1.2);
    this.crystalParent = p.torso;
    body.root.traverse((o) => o.material?.uniforms?.uEdge && (o.material.uniforms.uEdge.value = 0.55));
    return body;
  }

  /** Three HDR crystals (one InstancedMesh, per-crystal colour) + generous spherical hit volumes (parts 0..2). */
  async #buildCrystals() {
    await this.ready;
    if (this.dead) return;
    // 13C: on listener.glb the crystals sit round its chest core, on a mount that follows the spine bone
    const onCore = !this.crystalParent && !!this.coreMount;
    const k = onCore ? 1.35 : 1;
    const geo = new THREE.OctahedronGeometry(0.16 * k, 0).scale(0.8, 1.5, 0.8); // 13G: smaller, sits on the thin body
    const hitGeo = new THREE.SphereGeometry(0.3 * k, 8, 6);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    // no core mount (GLB without a spine): mount on the rig at chest height
    const glb = !this.crystalParent && !onCore;
    const parent = this.crystalParent ?? this.coreMount ?? this.rig;
    const mounts = onCore ? this.#coreMounts() : MOUNTS;
    this.crystalMesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), mounts.length);
    this.crystalMesh.frustumCulled = false;
    this.crystalMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    parent.add(this.crystalMesh);
    for (const [i, [x, y, z, ry, isBack = z < 0]] of mounts.entries()) {
      const pivot = new THREE.Object3D();
      if (glb) pivot.position.set(x * BODY_SCALE, 1.0 * BODY_SCALE + y * BODY_SCALE, z * BODY_SCALE);
      else pivot.position.set(x, y, z);
      pivot.rotation.set(isBack ? -0.5 : 0.5, ry, 0);
      const hb = new THREE.Mesh(hitGeo, hitMat);
      hb.userData.enemy = this;
      hb.userData.part = i;
      pivot.add(hb);
      parent.add(pivot);
      this.crystals.push({ i, hp: CRYSTAL_HP, pivot, hb, flash: 0, spin: i * 1.3, color: new THREE.Color(), back: isBack });
      this.hitboxes.push(hb);
      this.crystalMesh.setColorAt(i, new THREE.Color(1.2, 3.2, 5.5));
    }
  }

  /**
   * Crystal mounts round the GLB chest core, in the core mount's frame (rig-aligned, before the
   * MODEL_YAW turn): two flanking the core on the chest, one high between the shoulder blades.
   */
  #coreMounts() {
    const yaw = -this.constructor.MODEL_YAW;
    const f = new THREE.Vector3(0, 0, 1).applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
    const sd = new THREE.Vector3().crossVectors(THREE.Object3D.DEFAULT_UP, f);
    const cp = this.corePoint;
    const depth = cp ? cp.point.distanceTo(cp.rear) : 0.8;
    const at = (side, up, fwd) => sd.clone().multiplyScalar(side).addScaledVector(f, fwd).setY(up);
    const front = [at(-0.3, 0.18, 0.02), at(0.3, -0.12, 0.02)];
    // the third sits high between the shoulder blades, sticking up past the shoulders: reachable from the front and the flanks
    const back = at(0, 0.72, -depth * 0.55);
    return [...front, back].map((p, i) => [p.x, p.y, p.z, (i === 2 ? Math.PI : 0) + yaw, i === 2]);
  }

  // --- hearing + damage ----------------------------------------------------------------

  sense(dist) {
    let h = this.heard;
    this.heard = false;
    if (dist < HEAR.touch && this.state !== 'rise') h = true;
    this.heardNow = h;
    return h;
  }

  hit(amount = 1, point = null, info = {}) {
    if (this.dead || this.state === 'dissolve' || this.state === 'rise') return;
    const weapon = info.weapon === 'cannon' ? 'cannon' : 'emitter';
    const scale = this.game.weapon.damageScale ?? 1;
    const c = Number.isInteger(info.part) ? this.crystals[info.part] : null;
    const crystal = c && c.hp > 0 ? c : null;
    const dmg = DMG[weapon][crystal ? 'crystal' : 'body'] * scale;
    // body hits wear down the weakest crystal (slow, but the fight can always be finished)
    const target = crystal ?? this.crystals.filter((x) => x.hp > 0).sort((a, b) => a.hp - b.hp)[0];
    if (!target) return;
    this.hitFlash = 1;
    this.heard = true; // it feels where that came from
    this.target.copy(this.game.player.position);
    target.hp -= dmg;
    target.flash = 1;
    this.game.audio.staticBurst(crystal ? 0.5 : 0.3, crystal ? 0.3 : 0.2, crystal ? 3400 : 1600);
    events.emit('enemy:hit', { enemy: this, hits: 1, point });
    if (crystal) events.emit('boss_weakpoint_crack', { position: point?.clone() ?? this.feet.clone(), hp: Math.max(0, target.hp), crystal: target.i });
    if (target.hp <= 0) return this.#shatter(target, point);
    if (weapon === 'cannon' && this.staggerCd <= 0 && !['charge', 'roar', 'stagger'].includes(this.state)) this.#stagger(0.9);
  }

  #shatter(c, point) {
    const g = this.game;
    c.hp = 0;
    c.pivot.visible = false;
    this.hitboxes = this.hitboxes.filter((h) => h !== c.hb);
    const at = c.pivot.getWorldPosition(_w).clone();
    g.effects.burst(at, { count: 90, speed: 6, life: 1.1, size: 0.08, spread: 1.5 });
    g.shake(0.45);
    events.emit('boss:weakpoint', { position: at, crystal: c.i });
    events.emit('boss_weakpoint_crack', { position: at, hp: 0, crystal: c.i, shattered: true });
    void point;
    const broken = this.broken;
    if (broken >= 3) return this.#die();
    this.fight = broken + 1;
    events.emit('boss:phase', { phase: this.fight, enemy: this });
    g.mark(`boss_phase${this.fight}`);
    this.setState('roar');
  }

  #stagger(t) {
    this.staggerT = t;
    this.staggerCd = 2.2;
    this.setState('stagger');
    events.emit('boss:stagger', { position: this.feet.clone() });
  }

  #die() {
    const g = this.game;
    this.setState('dissolve');
    if (this.collider) {
      this.world.removeCollider(this.collider, false);
      this.collider = null;
    }
    this.meshes?.forEach((m) => (m.castShadow = false));
    g.shake(0.8);
    g.audio.staticBurst(2.2, 0.35, 700);
    const box = new THREE.Box3().setFromCenterAndSize(this.feet.clone().setY(this.feet.y + 1.6), new THREE.Vector3(2.4, 3.2, 2.4));
    g.effects.dissolve(box, 260);
    events.emit('boss:death', { position: this.feet.clone() });
    events.emit('boss_death', { position: this.feet.clone() });
    events.emit('enemy:dissolving', { enemy: this });
    g.mark('boss_dead');
  }

  // --- AI (all custom states run through Echo's extraState hook) -----------------------

  onStateChange(state, prev) {
    super.onStateChange(state, prev);
    const g = this.game;
    if (state === 'roar' || state === 'chargeWind') this.roared = false;
    if (state === 'slam') this.slammed = false;
    if (state === 'windup') this.game.audio.screech(0.15);
    void g;
  }

  /** On the ring walkway: head for a point round the pit instead of straight across it. */
  #path(to) {
    const a = this.arena;
    if (!a) return to;
    const fa = Math.atan2(this.feet.x - a.center.x, this.feet.z - a.center.z);
    const ta = Math.atan2(to.x - a.center.x, to.z - a.center.z);
    let d = ta - fa;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    if (Math.abs(d) < 0.75) return to;
    const na = fa + Math.sign(d) * 0.6;
    return _p.set(a.center.x + Math.sin(na) * a.ringR, 0, a.center.z + Math.cos(na) * a.ringR);
  }

  extraState(dt, dist, sensed) {
    const g = this.game;
    const P = PHASES[this.fight];
    this.slamCd -= dt;
    this.chargeCd -= dt;
    this.staggerCd -= dt;
    const toPlayer = _to.subVectors(g.player.position, this.feet).setY(0);
    switch (this.state) {
      case 'rise': {
        const k = Math.min(1, this.stateTime / 2.6);
        this.rig.position.y = -CFG.height * (1 - (1 - (1 - k) ** 3));
        if (Math.random() < 0.5) {
          _w.copy(this.feet).add(_d.set((Math.random() - 0.5) * 2.4, 0, (Math.random() - 0.5) * 2.4));
          g.combatFx?.dirt(_w, { count: 3, speed: 4.5, spread: 1.2, size: 0.07 });
        }
        if (this.stateTime > 3.2) {
          this.rig.position.y = 0;
          this.setState('roar');
        }
        return { move: 0, face: toPlayer };
      }
      case 'roar': {
        if (!this.roared && this.stateTime > 0.25) {
          this.roared = true;
          g.shake(0.5);
          g.audio.staticBurst(1.2, 0.3, 600);
          events.emit('boss:roar', { position: this.feet.clone() });
          events.emit('boss_roar', { position: this.feet.clone(), phase: this.fight });
        }
        if (this.stateTime > 1.9) {
          this.target.copy(g.player.position);
          this.lastSeen = 0;
          this.setState('stalk');
        }
        return { move: 0, face: toPlayer };
      }
      case 'stalk': {
        if (sensed) this.target.copy(g.player.position);
        const toTarget = _d.subVectors(this.target, this.feet).setY(0);
        const close = dist < SLAM.range && this.lastSeen < 2.5;
        if (close && this.slamCd <= 0) {
          this.setState('windup');
          return { move: 0, face: toPlayer };
        }
        if (P.charge && this.chargeCd <= 0 && this.lastSeen < 1.5 && dist > CHARGE.min && dist < CHARGE.maxDist) {
          this.setState('chargeWind');
          return { move: 0, face: toPlayer };
        }
        if (toTarget.length() < 1.6 && this.lastSeen > 1.2) {
          this.setState('search');
          return { move: 0, face: null };
        }
        const via = this.#path(this.target);
        return { move: close ? 0.6 : P.speed, face: _w.subVectors(via, this.feet).setY(0) };
      }
      case 'search': {
        if (sensed) {
          this.setState('stalk');
          return { move: 0, face: toPlayer };
        }
        if (this.stateTime > 2.8) {
          // wander to where it last heard anything, or a random point on the ring
          const a = this.arena;
          if (a) {
            const ang = Math.random() * Math.PI * 2;
            this.target.set(a.center.x + Math.sin(ang) * a.ringR, 0, a.center.z + Math.cos(ang) * a.ringR);
          }
          this.lastSeen = 0.5;
          this.setState('stalk');
        }
        this.yaw += Math.sin(this.stateTime * 1.7) * dt * 0.9; // sweeping its head
        return { move: 0, face: null };
      }
      case 'windup':
        if (this.stateTime > P.windup) this.setState('slam');
        return { move: 0, face: this.stateTime < P.windup * 0.4 ? toPlayer : null }; // commits early: a sidestep can work
      case 'slam':
        if (!this.slammed) this.#slam();
        if (this.fight >= 3 && !this.secondRing && this.stateTime > 0.45) {
          this.secondRing = true;
          this.#ring();
        }
        if (this.stateTime > 0.8) this.setState('recover');
        return { move: 0, face: null };
      case 'recover':
        if (this.stateTime > (this.fight >= 3 ? 0.7 : 1.0)) this.setState('stalk');
        return { move: 0, face: null };
      case 'chargeWind':
        if (!this.roared && this.stateTime > 0.15) {
          this.roared = true;
          events.emit('boss:roar', { position: this.feet.clone() });
          events.emit('boss_roar', { position: this.feet.clone(), phase: this.fight, charge: true });
          g.ui.toast('IT\'S CHARGING — MOVE SIDEWAYS', 1.4);
        }
        if (this.stateTime > CHARGE.wind) {
          this.chargeDir = toPlayer.clone().normalize();
          this.yaw = Math.atan2(this.chargeDir.x, this.chargeDir.z);
          this.chargeHit = false;
          this.blockedT = 0;
          this.setState('charge');
        }
        return { move: 0, face: toPlayer };
      case 'charge': {
        const moved = this.feet.distanceTo(this.lastFeet) / dt;
        if (this.stateTime > 0.3 && moved < CHARGE.speed * 0.25) this.blockedT += dt;
        if (!this.chargeHit && dist < CHARGE.hit) {
          this.chargeHit = true;
          g.health.damage(CHARGE.damage, this);
          g.player.velocity?.addScaledVector(this.chargeDir, 7).setY(3);
          g.shake(0.7);
          events.emit('boss:slam', { position: this.feet.clone() });
        }
        if (this.blockedT > 0.12) {
          // it ran into the railing / a wall: dazed
          this.chargeCd = CHARGE.cd;
          g.shake(0.4);
          g.combatFx?.dirt(this.feet.clone().addScaledVector(this.chargeDir, 1.2).setY(1), { count: 24, speed: 4 });
          this.#stagger(1.6);
          return { move: 0, face: null };
        }
        if (this.stateTime > CHARGE.max || this.chargeHit) {
          this.chargeCd = CHARGE.cd;
          this.setState('recover');
        }
        this.yaw = Math.atan2(this.chargeDir.x, this.chargeDir.z);
        return { move: CHARGE.speed, face: null };
      }
      case 'stagger':
        if (this.stateTime > this.staggerT) this.setState('stalk');
        return { move: 0, face: null };
      default:
        return null;
    }
  }

  /** Overhead slam: hits hard in front of it, then the shockwave runs along the floor. */
  #slam() {
    const g = this.game;
    this.slammed = true;
    this.secondRing = false;
    this.slamCd = PHASES[this.fight].slamCd;
    const fwd = _d.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const at = this.feet.clone().addScaledVector(fwd, SLAM.reach);
    const p = g.player.position;
    if (Math.hypot(p.x - at.x, p.z - at.z) < SLAM.radius && p.y - at.y < 1.4) g.health.damage(SLAM.damage, this);
    g.shake(Math.max(0.15, 0.8 - this.#playerDist() * 0.04));
    g.audio.staticBurst(0.8, 0.32, 500);
    g.combatFx?.crack(at, null, { size: 3.6, life: 7 });
    g.combatFx?.dirt(at, { count: 40, speed: 5, spread: 1.4, size: 0.06 });
    g.effects.burst(at.clone().setY(at.y + 0.2), { count: 40, speed: 4, life: 0.7, size: 0.07, rise: 0.8 });
    events.emit('boss:slam', { position: at.clone() });
    events.emit('boss_slam', { position: at.clone() });
    this.slamAt = at;
    this.#ring();
  }

  #ring() {
    const g = this.game;
    const fwd = _d.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const at = this.slamAt ?? this.feet;
    const ring = g.combatFx?.ring(at, fwd, { speed: SLAM.ringSpeed, maxR: SLAM.ringMax, arc: SLAM.arc });
    if (ring) {
      ring.owner = this;
      ring.damage = SLAM.ring;
    }
    events.emit('boss:shockwave', { position: at.clone() });
    events.emit('boss_shockwave', { position: at.clone(), phase: this.fight });
  }

  fixedUpdate(dt) {
    this.lastFeet.copy(this.feet);
    super.fixedUpdate(dt);
    if (this.dead) return;
    // shockwave contact: on the ground inside the arc as the front passes (jump it or step aside)
    const g = this.game;
    const p = g.player.position;
    for (const r of g.combatFx?.activeRings ?? []) {
      if (r.owner !== this || r.hit) continue;
      _w.subVectors(p, r.origin).setY(0);
      const d = _w.length();
      if (Math.abs(d - r.r) > r.width * 0.8) continue;
      const ang = Math.acos(THREE.MathUtils.clamp(_w.dot(r.dir) / (d || 1), -1, 1));
      if (ang > r.arc) continue;
      if (p.y - r.origin.y > 0.35) continue; // jumped it
      r.hit = true;
      g.health.damage(r.damage, this);
    }
    // footsteps (heavy): every ~2.4 m walked
    const moved = this.feet.distanceTo(this.lastFeet);
    if (this.state !== 'rise' && this.state !== 'dissolve') {
      this.stepAcc += moved;
      if (this.stepAcc > (this.state === 'charge' ? 3.2 : 2.4)) {
        this.stepAcc = 0;
        events.emit('boss_step', { position: this.feet.clone() });
        const d = this.#playerDist();
        if (d < 14) g.shake(0.08 * (1 - d / 14) + (this.state === 'charge' ? 0.08 : 0));
      }
    }
  }

  // --- visuals -------------------------------------------------------------------------

  update(dt) {
    super.update(dt);
    if (this.dead) return;
    const t = this.glitchTime ?? 0;
    const im = this.crystalMesh;
    if (!im) return;
    for (const c of this.crystals) {
      if (c.hp <= 0) {
        im.setMatrixAt(c.i, _m4.makeScale(0, 0, 0));
        continue;
      }
      c.flash = Math.max(0, c.flash - dt * 4);
      const dmg = 1 - c.hp / CRYSTAL_HP; // cracked crystals flicker and redden
      const flick = dmg > 0.45 && Math.random() < dmg * 0.25 ? 0.3 : 1;
      const wind = this.state === 'chargeWind' || this.state === 'windup' ? 1.6 : 1;
      const k = (0.9 + Math.sin(t * 5 + c.i) * 0.15) * flick * wind + c.flash * 2;
      im.setColorAt(c.i, c.color.setRGB((0.9 + dmg * 1.9) * k, (2.4 - dmg * 1.05) * k, (4.1 - dmg * 2.2) * k));
      c.spin += dt * 1.2;
      _e.set(c.pivot.rotation.x, c.pivot.rotation.y + c.spin, 0);
      im.setMatrixAt(c.i, _m4.compose(c.pivot.position, _q4.setFromEuler(_e), _one));
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
  }

  /** Procedural body: borrow the Listener's poses for the boss states; collapse when it dies. */
  animateFallback(dt) {
    const real = this.state;
    const realT = this.stateTime;
    const C = this.cfg;
    const w = PHASES[this.fight].windup;
    const map = {
      rise: ['detect', Math.max(0, realT - 2.2)], roar: ['detect', realT], chargeWind: ['detect', realT],
      stalk: ['patrol', realT], search: ['search', realT], charge: ['patrol', realT],
      windup: ['attack', realT], slam: ['attack', w + realT], recover: ['idle', realT],
      stagger: ['stunned', realT], dissolve: ['dissolve', realT],
    }[real] ?? [real, realT];
    const prevW = C.attackWindup;
    C.attackWindup = w;
    this.state = map[0];
    this.stateTime = map[1];
    super.animateFallback(dt);
    this.state = real;
    this.stateTime = realT;
    C.attackWindup = prevW;
    const p = this.parts;
    if (real === 'charge') p.torso.rotation.x = 1.05; // head down, shoulders first
    if (real === 'dissolve') {
      const k = Math.min(1, realT / 1.4);
      p.torso.rotation.x = 0.3 + k * 1.1; // folds forward
      p.hips.position.y = 1.2 - k * 0.65; // knees give
      p.armL.rotation.x = p.armR.rotation.x = -0.4 * k;
    }
  }
}
