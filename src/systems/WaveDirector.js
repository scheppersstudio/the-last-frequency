import * as THREE from 'three';
import { events } from '../core/EventBus.js';
import { ENCOUNTERS } from '../data/encounters.js';

const _n = new THREE.Vector3();
const _c = new THREE.Vector3();

/**
 * Runs the encounters in src/data/encounters.js: waves of Echoes that claw up out of the
 * ground / floor / walls (Echo 'emerge' state + crack decal + dirt), never more than maxAlive.
 *
 *   game.waves.arm('facility_lab', { when, onClear, points })  — waits for its data trigger
 *   game.waves.start('facility_lab')                            — starts now
 *   game.waves.done('facility_lab') / active(id) / stop(id)
 * Events: wave_start {id, wave, count}, wave_clear {id, wave}, encounter:clear {id},
 *         spawn_dig {position, kind} + enemy:emerge {position} for every spawn.
 * Corpses dissolve and are removed by the enemy itself. Cleared on every scene load;
 * scenes keep finished ids in their checkpoint state (`completed`) and pass them back in restore().
 */
export class WaveDirector {
  constructor(game) {
    this.game = game;
    this.list = new Map(); // id -> runtime
    this.completed = new Set();
    events.on('scene:loading', () => this.clear());
    events.on('mark', ({ name }) => {
      for (const e of this.list.values()) if (e.state === 'armed' && e.def.trigger?.mark === name) this.start(e.id);
    });
  }

  /** Marks ids as already finished (checkpoint restore). */
  restore(ids = []) {
    for (const id of ids) this.completed.add(id);
  }

  arm(id, opts = {}) {
    const def = ENCOUNTERS[id];
    if (!def) throw new Error(`unknown encounter ${id}`);
    if (this.completed.has(id)) return null;
    const enc = { id, def, opts, state: 'armed', wave: -1, queue: [], spawned: [], spawnT: 0, waveT: 0, used: new Map() };
    this.list.set(id, enc);
    return enc;
  }

  start(id, opts) {
    let enc = this.list.get(id);
    if (!enc) enc = this.arm(id, opts);
    else if (opts) Object.assign(enc.opts, opts);
    if (!enc || enc.state === 'running' || enc.state === 'done') return enc;
    enc.state = 'running';
    enc.points = this.#points(enc);
    this.#nextWave(enc);
    enc.opts.onStart?.(enc);
    return enc;
  }

  /** Is this encounter (or, without an id, any encounter) running? */
  active(id = null) {
    if (!id) return [...this.list.values()].some((e) => e.state === 'running');
    return this.list.get(id)?.state === 'running';
  }

  done(id) {
    return this.completed.has(id);
  }

  /** Living enemies of an encounter (or of all of them). */
  alive(id = null) {
    const out = [];
    for (const e of this.list.values()) if (!id || e.id === id) for (const x of e.spawned) if (!x.dead && x.state !== 'dissolve') out.push(x);
    return out;
  }

  /** Ends an encounter now; its living enemies dissolve (boss death, reactor convergence). */
  stop(id, { kill = true } = {}) {
    const enc = this.list.get(id);
    if (!enc) return;
    if (kill) for (const x of enc.spawned) if (!x.dead && x.state !== 'dissolve') x.hit(99);
    enc.queue = [];
    this.#finish(enc);
  }

  clear() {
    this.list.clear();
    this.completed.clear();
  }

  #points(enc) {
    const src = enc.opts.points ?? enc.def.points;
    const raw = typeof src === 'string' ? this.game.scenes.current?.spawnPoints?.(src) ?? [] : src;
    return raw.map((pt) => {
      const p = pt.p ? new THREE.Vector3(...pt.p) : pt.position.clone();
      const n = pt.n ? new THREE.Vector3(...pt.n) : pt.normal?.clone() ?? null;
      const wall = !!n && Math.abs(n.y) < 0.5;
      return { p, n: n ?? new THREE.Vector3(0, 1, 0), mode: wall ? 'wall' : 'ground' };
    });
  }

  #nextWave(enc) {
    enc.wave++;
    const kinds = enc.def.waves[enc.wave];
    if (!kinds) return this.#finish(enc);
    enc.queue = [...kinds];
    enc.waveSpawned = [];
    enc.spawnT = 0.4;
    this.game.mark(`${enc.id}_wave${enc.wave + 1}`);
    events.emit('wave_start', { id: enc.id, wave: enc.wave + 1, waves: enc.def.waves.length, count: kinds.length });
    enc.opts.onWave?.(enc.wave + 1, enc);
  }

  #finish(enc) {
    if (enc.state === 'done') return;
    enc.state = 'done';
    this.completed.add(enc.id);
    this.game.mark(`${enc.id}_clear`);
    events.emit('encounter:clear', { id: enc.id });
    enc.opts.onClear?.(enc);
  }

  update(dt, live) {
    if (!live) return;
    const p = this.game.player.position;
    for (const enc of this.list.values()) {
      if (enc.state === 'armed') {
        const z = enc.def.trigger?.zone;
        const ok = enc.opts.when ? enc.opts.when() : true;
        if (z && ok && p.x > Math.min(z[0], z[2]) && p.x < Math.max(z[0], z[2]) && p.z < Math.max(z[1], z[3]) && p.z > Math.min(z[1], z[3])) this.start(enc.id);
        continue;
      }
      if (enc.state !== 'running') continue;
      const alive = enc.spawned.filter((x) => !x.dead && x.state !== 'dissolve').length;
      if (enc.queue.length) {
        enc.spawnT -= dt;
        if (enc.spawnT <= 0 && alive < (enc.def.maxAlive ?? 3)) {
          this.#spawn(enc, enc.queue.shift());
          enc.spawnT = enc.def.gap ?? 1.2;
        }
      } else if (enc.waveSpawned.every((x) => x.dead || x.state === 'dissolve')) {
        if (enc.waveT === 0) {
          events.emit('wave_clear', { id: enc.id, wave: enc.wave + 1, waves: enc.def.waves.length });
          this.game.mark(`${enc.id}_wave${enc.wave + 1}_clear`);
          enc.waveT = enc.def.waveDelay ?? 3;
          if (enc.wave + 1 >= enc.def.waves.length) enc.waveT = 0.01;
        }
        enc.waveT -= dt;
        if (enc.waveT <= 0) {
          enc.waveT = 0;
          this.#nextWave(enc);
        }
      }
      // forget spawn points a while after use so the same crack is not reused at once
      for (const [pt, t] of enc.used) if ((t - dt) <= 0) enc.used.delete(pt); else enc.used.set(pt, t - dt);
    }
  }

  #spawn(enc, kind) {
    const g = this.game;
    const p = g.player.position;
    const { minDist = 6, maxDist = 30 } = enc.def;
    const pts = enc.points;
    if (!pts.length) return;
    const free = pts.filter((pt) => !enc.used.has(pt));
    const pool = free.length ? free : pts;
    let ok = pool.filter((pt) => {
      const d = pt.p.distanceTo(p);
      return d >= minDist && d <= maxDist;
    });
    if (!ok.length) ok = [...pool].sort((a, b) => b.p.distanceTo(p) - a.p.distanceTo(p)).slice(0, 2);
    const pt = ok[Math.floor(Math.random() * ok.length)];
    enc.used.set(pt, 6);

    const wall = pt.mode === 'wall';
    const yaw = wall ? Math.atan2(pt.n.x, pt.n.z) : Math.atan2(p.x - pt.p.x, p.z - pt.p.z);
    const e = g.enemies.spawn(kind, { position: pt.p.clone(), yaw, aware: true, patrolRadius: 3, emerge: { mode: pt.mode } });
    // guards: they do not give up the hunt
    e.cfg.loseTime = 40;
    e.cfg.sight = Math.max(e.cfg.sight, 35);
    e.encounter = enc.id;
    enc.spawned.push(e);
    enc.waveSpawned.push(e);

    // crack where it comes through + a first burst of dirt and static
    if (wall) {
      _n.copy(pt.n).normalize();
      _c.copy(pt.p).addScaledVector(_n, -0.5).setY(pt.p.y + 1.1);
      g.combatFx?.crack(_c, _n, { size: 2.4 });
    } else {
      _c.copy(pt.p);
      g.combatFx?.crack(_c, pt.n, { size: kind === 'brute' ? 3 : 2.2 });
    }
    g.combatFx?.dirt(_c, { count: 26, normal: wall ? _n : null, speed: 3.6 });
    g.effects.burst(_c.clone().setY(_c.y + 0.2), { count: 26, speed: 2.4, life: 0.8, size: 0.06, rise: 1.0 });
    g.shake(Math.max(0, 0.18 - pt.p.distanceTo(p) * 0.01));
    g.audio.staticBurst?.(0.4, 0.14, 900);
    events.emit('spawn_dig', { position: pt.p.clone(), kind, encounter: enc.id, wall });
    events.emit('enemy:emerge', { position: pt.p.clone(), kind });
  }
}
