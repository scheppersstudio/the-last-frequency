import * as THREE from 'three';
import { events } from '../core/EventBus.js';
import { barkAny } from './bark.js';

/**
 * N2 NOISE STEALTH. The Echoes are blind (lore: they hunt by sound). Everything the player does
 * has a noise radius; an Echo inside it hears it (Echo.hear() in src/enemies/Echo.js decides:
 * investigate a far/soft noise, hunt a close/loud one).
 *
 *   continuous (from movement):  sprint 14 m · walk 5 · crouch-walk 1.2 · standing 0.8 · crouched still 0
 *                                 radio scanner up: +6 (static)
 *   one-shot:                     emitter shot 22 · cannon 30 · landing 4–14 (by fall speed)
 *                                 doors / hatches / lifts 8 · QTE struggle 10 · breath while hidden 2.2
 *                                 a lure beacon 18 every 0.7 s (freq:lure)
 *   other systems:                events.emit('noise', { position, radius, kind, player? })
 *
 * Feeds the HUD noise meter (a small waveform) and fires noise:ping when an Echo actually hears the
 * player (throttled), heartbeat:near from the nearest hunting Echo. Hidden player = silent unless a
 * breath escapes (src/systems/Hiding.js).
 */
export const NOISE = {
  sprint: 14, walk: 5, crouch: 1.2, stand: 0.8, scanner: 6,
  shot: 22, cannon: 30, door: 8, qte: 10, breath: 2.2, lure: 18,
};
const MAX_AGE = 0.25; // s a one-shot noise stays "in the air" (enemies poll at 60 Hz)

export class NoiseSystem {
  constructor(game) {
    this.game = game;
    this.list = []; // one-shot noises {pos, r, t, kind, player, id}
    this.nextId = 1;
    this.radius = 0; // the player's continuous radius right now
    this.meter = 0;
    this.pingCd = 0;
    this.barkCd = 0;
    this.heardBy = new Set();
    const P = () => game.player.position;
    this.offs = [
      events.on('weapon:pulse', ({ origin }) => this.emit(origin ?? P(), NOISE.shot, 'shot')),
      events.on('cannon:fire', ({ origin }) => this.emit(origin ?? P(), NOISE.cannon, 'cannon')),
      events.on('player:land', ({ speed = 4 } = {}) => speed > 2.5 && this.emit(P(), THREE.MathUtils.clamp(speed * 1.6, 4, 14), 'land')),
      events.on('interact', ({ target } = {}) => /door|hatch|lift|gate|shutter|vent/i.test(target?.prompt ?? '') && this.emit(P(), NOISE.door, 'door')),
      events.on('noise', (n) => n?.position && this.emit(n.position, n.radius ?? 6, n.kind ?? 'misc', n.player ?? false)),
    ];
  }

  /** A one-shot noise at `pos` heard within `r` metres. player: the player made it (Echoes hunt you). */
  emit(pos, r, kind = 'misc', player = kind !== 'lure' && kind !== 'misc') {
    const p = new THREE.Vector3(pos.x, pos.y, pos.z);
    this.list.push({ pos: p, r, t: this.game.playTime, kind, player, id: this.nextId++ });
    if (player) this.meterKick = Math.max(this.meterKick ?? 0, Math.min(1, r / 22));
    return p;
  }

  /** Continuous player noise radius from movement (0 when hidden / crouched still / in a cutscene). */
  #playerRadius() {
    const g = this.game;
    const p = g.player;
    if (g.hiding?.hidden || !p.enabled) return 0;
    let r = 0;
    const moving = p.grounded && p.horizontalSpeed > 0.4;
    if (moving) r = p.sprinting ? NOISE.sprint : p.crouching ? NOISE.crouch : NOISE.walk * Math.min(1, p.horizontalSpeed / 3);
    else if (!p.crouching && p.grounded) r = NOISE.stand;
    if (g.scanner?.active) r = Math.max(r, NOISE.scanner);
    return r;
  }

  /**
   * What `enemy` hears this tick: the loudest new noise reaching it, or the player's continuous noise.
   * Returns {pos, r, kind, player, d} or null. `mul` scales the radii (keen-eared kinds).
   */
  hear(enemy, mul = 1) {
    const at = enemy.feet;
    let best = null;
    const cursor = enemy.noiseCursor ?? 0;
    for (const n of this.list) {
      if (n.id <= cursor) continue;
      const d = Math.hypot(n.pos.x - at.x, n.pos.z - at.z) + Math.abs(n.pos.y - at.y) * 0.5;
      if (d > n.r * mul) continue;
      // lures win over the player's own small sounds; otherwise the loudest (relative to distance)
      const score = (n.kind === 'lure' ? 2 : 1) * (1 - d / (n.r * mul));
      if (!best || score > best.score) best = { ...n, d, score };
    }
    if (this.list.length) enemy.noiseCursor = this.list[this.list.length - 1].id;
    const r = this.radius * mul;
    if (r > 0) {
      const pp = this.game.player.position;
      const d = Math.hypot(pp.x - at.x, pp.z - at.z) + Math.abs(pp.y - at.y) * 0.5;
      if (d < r && (!best || best.kind !== 'lure') && (!best || 1 - d / r > best.score)) best = { pos: pp.clone(), r, kind: 'move', player: true, d, score: 1 - d / r };
    }
    if (best?.player) this.heardBy.add(enemy);
    return best;
  }

  update(dt, playing) {
    const g = this.game;
    const now = g.playTime;
    this.list = this.list.filter((n) => now - n.t < MAX_AGE);
    this.radius = playing ? this.#playerRadius() : 0;
    // meter: continuous radius + a kick from one-shot noises
    this.meterKick = Math.max(0, (this.meterKick ?? 0) - dt * 1.6);
    const level = Math.max(Math.min(1, this.radius / 16), this.meterKick);
    // who is hunting / homing in on the player: meter turns red, heartbeat
    let near = 0;
    let alert = false;
    for (const e of g.enemies.list) {
      if (e.dead || e.state === 'dissolve' || e.kind === 'boss') continue;
      const hunting = e.state === 'chase' || e.state === 'attack' || e.state === 'detect' || e.state === 'investigate' || e.state === 'grab';
      if (!hunting && e.state !== 'search') continue;
      alert ||= hunting && e.state !== 'investigate';
      const d = e.feet.distanceTo(g.player.position);
      near = Math.max(near, THREE.MathUtils.clamp(1 - (d - 1.5) / 12, 0, 1));
    }
    g.hudx?.setNoise(playing ? level : 0, alert, dt);
    this.heartT = (this.heartT ?? 0) - dt;
    if (this.heartT <= 0 && (near > 0 || this.lastNear > 0)) {
      this.heartT = 0.5;
      events.emit('heartbeat:near', { level: playing ? near : 0 });
      this.lastNear = near;
    }
    // an Echo heard the player: a sonar ping + now and then a line
    this.pingCd -= dt;
    this.barkCd -= dt;
    if (this.heardBy.size && this.pingCd <= 0) {
      this.pingCd = 1.4;
      events.emit('noise:ping', { position: g.player.position.clone(), level: Math.max(0.3, level) });
      if (this.barkCd <= 0 && level > 0.3) {
        this.barkCd = 35;
        barkAny(g, ['n_noise_01', 'n_noise_02', 'n_noise_03'], { cooldown: 35 });
      }
    }
    this.heardBy.clear();
  }

  clear() {
    this.list = [];
    this.heardBy.clear();
  }
}
