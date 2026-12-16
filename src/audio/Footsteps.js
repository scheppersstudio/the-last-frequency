import * as THREE from 'three';
import { Howl } from 'howler';
import { assets } from '../core/assets.js';
import { events } from '../core/EventBus.js';
import { roadDist, ROAD_HALF } from '../world/forest/layout.js';

/** Metres per footstep and gain per gait (the walk speed is 3.2 m/s, sprint 5.4, crouch 1.5). */
const STRIDE = { walk: 0.72, sprint: 0.95, crouch: 0.55 };
const GAIN = { walk: 0.42, sprint: 0.55, crouch: 0.14 }; // files peak at -2 dBFS (normalize.mjs)
const _down = new THREE.Vector3(0, -1, 0);
const _o = new THREE.Vector3();
const ray = new THREE.Raycaster();
ray.far = 2.4;

/**
 * Player footsteps by distance walked (not by head-bob phase) with surface detection:
 *   forest   -> 'asphalt' on the road (roadDist < ROAD_HALF), 'dirt' (leaves/grass) elsewhere
 *   facility -> 'metal' where the floor mesh uses the scene's metal materials (rust / dark / steel:
 *               lift, grates, plates), else 'concrete' (the stair treads are concrete)
 *   reactor  -> 'metal'
 * Random variant (never the same twice), ±8 % pitch, ±12 % gain. Jump / land play their own
 * samples. Emits 'player:step' { surface, gait } for anything else that wants it.
 */
export class Footsteps {
  constructor(mgr) {
    this.mgr = mgr;
    this.sets = new Map(); // surface -> Howl[]
    for (const path of assets.find('assets/audio', /^sfx\/footstep_[a-z]+_\d+\./i)) {
      const surface = path.match(/footstep_([a-z]+)_/i)[1].toLowerCase();
      if (!this.sets.has(surface)) this.sets.set(surface, []);
      this.sets.get(surface).push(new Howl({ src: [assets.url(path)], preload: true }));
    }
    this.acc = 0;
    this.last = null;
    this.lastPick = -1;
    this.surfaceCache = { t: 0, value: 'dirt' };
    events.on('player:jump', () => this.mgr.play('player_jump', { volume: 0.32 }));
    events.on('player:land', ({ speed }) => {
      const k = Math.min(1, speed / 8);
      this.mgr.play('player_land', { volume: 0.35 + k * 0.4 });
      this.step(this.surface(), 'sprint', 0.15 + k * 0.2);
      this.acc = 0;
    });
    events.on('scene:loading', () => (this.last = null));
  }

  /** Current surface under the player. */
  surface() {
    const g = this.mgr.game;
    const key = g.scenes?.currentKey;
    const p = g.player.position;
    if (key === 'forest' || key === 'epilogue') return roadDist(p.x, p.z) < ROAD_HALF ? 'asphalt' : 'dirt';
    if (key === 'reactor') return 'metal';
    // facility: what is the floor made of? (cached a moment, steps come ~4 per second)
    const now = performance.now();
    if (now - this.surfaceCache.t < 200) return this.surfaceCache.value;
    let value = g.scenes?.current?.surface ?? 'concrete';
    const sc = g.scenes?.current;
    const metal = [sc?.mats?.rust, sc?.mats?.dark, sc?.mats?.steel].filter(Boolean);
    if (sc?.root && metal.length) {
      ray.set(_o.set(p.x, p.y + 0.6, p.z), _down);
      const hit = ray.intersectObject(sc.root, true).find((h) => h.object.isMesh && h.object.visible && !h.object.material?.emissiveIntensity);
      const m = Array.isArray(hit?.object.material) ? hit.object.material[0] : hit?.object.material;
      if (m && metal.includes(m)) value = 'metal';
    }
    this.surfaceCache = { t: now, value };
    return value;
  }

  step(surface, gait = 'walk', extra = 0) {
    const set = this.sets.get(surface) ?? this.sets.get('dirt') ?? [...this.sets.values()][0];
    const vol = (GAIN[gait] + extra) * (0.88 + Math.random() * 0.24);
    this.mgr.log?.note(`footstep_${surface}`, 'step', !!set?.length, vol * this.mgr.mixSfx);
    if (!set?.length) return;
    let i = (Math.random() * set.length) | 0;
    if (set.length > 1 && i === this.lastPick) i = (i + 1) % set.length;
    this.lastPick = i;
    const h = set[i];
    const id = h.play();
    h.volume(Math.min(1, vol) * this.mgr.mixSfx, id);
    h.rate(0.92 + Math.random() * 0.16, id);
    events.emit('player:step', { surface, gait });
  }

  update() {
    const g = this.mgr.game;
    const p = g.player;
    const live = g.state === 'playing' && !g.transitioning && p.enabled;
    const pos = p.currPos;
    if (!live || !this.last) {
      this.last = pos.clone();
      return;
    }
    const d = Math.hypot(pos.x - this.last.x, pos.z - this.last.z);
    this.last.copy(pos);
    if (d > 1.5) return; // teleport / respawn
    if (!p.grounded || p.horizontalSpeed < 0.5) {
      this.acc = Math.min(this.acc, 0.35); // first step comes quickly after starting to move
      return;
    }
    const gait = p.crouching ? 'crouch' : p.sprinting ? 'sprint' : 'walk';
    this.acc += d;
    if (this.acc >= STRIDE[gait]) {
      this.acc -= STRIDE[gait];
      this.step(this.surface(), gait);
    }
  }
}
