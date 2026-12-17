import * as THREE from 'three';
import { events } from '../core/EventBus.js';

/**
 * Environment life: random 3D one-shots around the player every 6–20 s (never while a voice
 * line plays or during combat), plus positional loops (relay-station generator, its door lamp,
 * buzzing facility lights). One-shot: { id, vol, dist: [min, max] m, y: height, ref, w: weight,
 * at: anchor name (plays at/near a fixed point instead of around the player), flat: non-3D }.
 */
const SETS = {
  forest: [
    { id: 'amb_owl_hoot', vol: 0.5, dist: [18, 35], y: 8, ref: 9, w: 2 },
    { id: 'amb_wolf_howl', vol: 0.4, dist: [45, 70], y: 4, ref: 25, w: 1 },
    { id: 'amb_branch_snap', vol: 0.55, dist: [7, 14], y: 0.3, ref: 4, w: 2 },
    { id: 'amb_leaves_rustle', vol: 0.4, dist: [5, 10], y: 0.4, ref: 3, w: 2 },
    { id: 'amb_wind_gust', vol: 0.3, flat: true, w: 2 },
    { id: 'amb_tower_creak', vol: 0.6, at: 'tower', ref: 14, w: 1.5, near: 70 },
    { id: 'amb_tower_static', vol: 0.45, at: 'tower', ref: 10, w: 1.5, near: 60 },
    { id: 'amb_thunder_far', vol: 0.32, flat: true, w: 0.8 },
    // N1 variety
    { id: 'amb_tree_groan', vol: 0.55, dist: [10, 22], y: 5, ref: 8, w: 1.5 },
    { id: 'amb_far_steps_leaves', vol: 0.5, dist: [20, 32], y: 0.3, ref: 8, w: 1 },
    { id: 'amb_radio_ghost', vol: 0.4, dist: [25, 40], y: 1.5, ref: 10, w: 0.8 },
    { id: 'amb_crow_wings', vol: 0.45, dist: [20, 35], y: 10, ref: 10, w: 1 },
  ],
  facility: [
    { id: 'amb_water_drip', vol: 0.45, dist: [4, 10], y: 2.2, ref: 3, w: 3 },
    { id: 'amb_vent_shift', vol: 0.3, dist: [6, 12], y: 2.8, ref: 5, w: 2 },
    { id: 'amb_metal_bang_far', vol: 0.4, dist: [18, 30], y: 1.5, ref: 12, w: 1.5 },
    { id: 'amb_electric_buzz', vol: 0.4, dist: [3, 7], y: 2.6, ref: 3, w: 1.5 },
    { id: 'amb_alarm_beep_far', vol: 0.25, dist: [25, 40], y: 2, ref: 14, w: 0.8 },
    // N1: distant metal groans + variety
    { id: 'amb_metal_groan_1', vol: 0.55, dist: [25, 40], y: 3, ref: 16, w: 1.5 },
    { id: 'amb_metal_groan_2', vol: 0.55, dist: [25, 40], y: 3, ref: 16, w: 1.5 },
    { id: 'amb_pipe_knock', vol: 0.45, dist: [4, 9], y: 2.5, ref: 3, w: 1.5 },
    { id: 'amb_door_slam_far', vol: 0.4, dist: [25, 40], y: 1.5, ref: 14, w: 0.8 },
  ],
  // THE DEEP mine tunnel: dripping rock, timber creaks, distant rockfall, far metal (14S: was silent)
  tunnel: [
    { id: 'amb_water_drip', vol: 0.5, dist: [3, 9], y: 2.4, ref: 3, w: 3 },
    { id: 'tunnel_creak', vol: 0.45, dist: [6, 14], y: 2.6, ref: 6, w: 2 },
    { id: 'tunnel_rockfall', vol: 0.3, dist: [25, 40], y: 1, ref: 15, w: 0.8 },
    { id: 'amb_metal_bang_far', vol: 0.35, dist: [20, 32], y: 1.5, ref: 12, w: 1 },
    { id: 'amb_vent_shift', vol: 0.25, dist: [8, 14], y: 2.8, ref: 5, w: 1 },
    // N1
    { id: 'amb_metal_groan_1', vol: 0.55, dist: [25, 40], y: 2, ref: 16, w: 1.5 },
    { id: 'amb_metal_groan_2', vol: 0.55, dist: [25, 40], y: 2, ref: 16, w: 1 },
    { id: 'amb_rock_settle', vol: 0.5, dist: [5, 12], y: 2.5, ref: 4, w: 1.5 },
    { id: 'amb_chain_rattle', vol: 0.45, dist: [8, 16], y: 2.5, ref: 5, w: 1 },
  ],
  reactor: [
    { id: 'amb_energy_crackle', vol: 0.5, dist: [6, 14], y: 2, ref: 6, w: 3 },
    { id: 'amb_deep_pulse', vol: 0.5, flat: true, w: 2 },
    { id: 'amb_metal_bang_far', vol: 0.35, dist: [20, 30], y: 3, ref: 12, w: 1 },
    // N1
    { id: 'amb_metal_groan_2', vol: 0.5, dist: [25, 40], y: 4, ref: 16, w: 1.5 },
    { id: 'amb_choir_whisper', vol: 0.4, flat: true, w: 1 },
    { id: 'amb_crystal_hum', vol: 0.4, dist: [8, 16], y: 2, ref: 6, w: 1.5 },
  ],
};
const GAP = [6, 20];
const _v = new THREE.Vector3();

export class AmbientLife {
  constructor(mgr) {
    this.mgr = mgr;
    this.timer = 8;
    this.lastId = null;
    this.anchors = {};
    this.loops = []; // { name, pos, vol, ref, r }
    this.lights = []; // facility light positions for buzz loops
    this.buzz = new Map(); // light index -> { h, id }
    this.scanT = 0;
    events.on('audio:anchors', (a) => {
      this.anchors = { ...a };
      if (a.generator) this.loops.push({ name: 'amb_generator_hum_loop', pos: a.generator.clone(), vol: 0.55, ref: 2.2, max: 40 });
      if (a.lamp) this.loops.push({ name: 'amb_light_buzz_loop', pos: a.lamp.clone(), vol: 0.35, ref: 1.2, max: 14 });
    });
    events.on('scene:loading', () => this.clear());
    events.on('scene:loaded', ({ key, scene }) => {
      this.timer = 5 + Math.random() * 5;
      this.lights = [];
      if (key === 'facility') {
        scene.root.traverse((o) => {
          if ((o.isPointLight || o.isSpotLight) && o.intensity > 0) this.lights.push(o.getWorldPosition(new THREE.Vector3()));
        });
      }
    });
    events.on('game:pause', () => this.#pauseLoops(true));
    events.on('game:resume', () => this.#pauseLoops(false));
  }

  clear() {
    for (const l of this.loops) l.r?.h.stop(l.r.id);
    this.loops = [];
    for (const b of this.buzz.values()) b.h.stop(b.id);
    this.buzz.clear();
    this.anchors = {};
  }

  #pauseLoops(paused) {
    for (const l of [...this.loops.map((x) => x.r), ...this.buzz.values()]) {
      if (!l) continue;
      if (paused) l.h.pause(l.id);
      else l.h.play(l.id);
    }
  }

  /** Quiet moment? No voice line, no modal, no hunting enemy (the reactor is all waves: allowed there). */
  #quiet() {
    const g = this.mgr.game;
    return g.state === 'playing' && !g.transitioning && !g.modal && !g.dialogue?.current && (this.mgr.combat <= 0 || g.scenes?.currentKey === 'reactor');
  }

  #pick(set, pos) {
    const ok = set.filter((s) => s.id !== this.lastId && (!s.at || (this.anchors[s.at] && this.anchors[s.at].distanceTo(pos) < (s.near ?? 60))));
    let r = Math.random() * ok.reduce((a, s) => a + s.w, 0);
    return ok.find((s) => (r -= s.w) <= 0) ?? ok[0];
  }

  #oneShot() {
    const g = this.mgr.game;
    const set = SETS[g.scenes?.currentKey];
    if (!set) return;
    const p = g.player.position;
    const s = this.#pick(set, p);
    if (!s) return;
    this.lastId = s.id;
    if (s.flat) {
      this.mgr.play(s.id, { volume: s.vol * (0.8 + Math.random() * 0.4) });
      return;
    }
    if (s.at) _v.copy(this.anchors[s.at]);
    else {
      const a = Math.random() * Math.PI * 2;
      const d = s.dist[0] + Math.random() * (s.dist[1] - s.dist[0]);
      _v.set(p.x + Math.cos(a) * d, p.y + s.y, p.z + Math.sin(a) * d);
    }
    this.mgr.play3d(s.id, _v, { volume: s.vol * (0.8 + Math.random() * 0.4), ref: s.ref, max: 120 });
  }

  update(dt) {
    const g = this.mgr.game;
    if (g.state !== 'playing' || g.transitioning) return;
    // random one-shots
    if ((this.timer -= dt) <= 0) {
      if (this.#quiet()) {
        this.#oneShot();
        this.timer = GAP[0] + Math.random() * (GAP[1] - GAP[0]);
      } else this.timer = 2.5; // wait for a quiet moment
    }
    // fixed positional loops start lazily (after the audio context is running)
    for (const l of this.loops) {
      if (!l.r) l.r = this.mgr.play3d(l.name, l.pos, { volume: l.vol, loop: true, ref: l.ref, max: l.max });
    }
    // buzzing facility lights: loops on the two nearest within 7 m
    if (this.lights.length && (this.scanT -= dt) <= 0) {
      this.scanT = 0.5;
      const p = g.player.position;
      const near = this.lights.map((pos, i) => [i, pos.distanceTo(p)]).filter(([, d]) => d < 7).sort((a, b) => a[1] - b[1]).slice(0, 2).map(([i]) => i);
      for (const [i, b] of this.buzz) {
        if (near.includes(i)) continue;
        b.h.fade(b.h.volume(b.id), 0, 400, b.id);
        setTimeout(() => b.h.stop(b.id), 450);
        this.buzz.delete(i);
      }
      for (const i of near) {
        if (this.buzz.has(i)) continue;
        const r = this.mgr.play3d('amb_light_buzz_loop', this.lights[i], { volume: 0.22, loop: true, ref: 1, max: 10 });
        if (r) this.buzz.set(i, r);
      }
    }
  }
}
