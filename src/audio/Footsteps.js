import * as THREE from 'three';
import { rayLayers } from '../core/DrawBudget.js';
import { Howl } from 'howler';
import { assets } from '../core/assets.js';
import { events } from '../core/EventBus.js';
import { roadDist, ROAD_HALF } from '../world/forest/layout.js';

/** Gain and pitch per gait (the step files are single heel strikes at a -1.5 dBFS peak, scripts/audio/footsteps.mjs). */
const GAIN = { walk: 0.4, sprint: 0.52, crouch: 0.13 };
const RATE = { walk: 1, sprint: 1.04, crouch: 0.95 };
const PAN = 0.16; // left / right foot
const _down = new THREE.Vector3(0, -1, 0);
const _o = new THREE.Vector3();
const ray = rayLayers(new THREE.Raycaster());
ray.far = 2.4;

/**
 * Player footsteps, one per head-bob half cycle (Player's 'player:footstep': 1.05 m walking, 1.45 m
 * sprinting, so each heel strike lands with the camera dip), with surface detection:
 *   forest   -> 'asphalt' on the road (roadDist < ROAD_HALF), 'dirt' (leaves/grass) elsewhere
 *   facility -> 'metal' where the floor mesh uses the scene's metal materials (rust / dark / steel:
 *               lift, grates, plates), else 'concrete' (the stair treads are concrete)
 *   reactor  -> 'metal'
 * Feet alternate: left a touch lower and panned left, right higher and panned right. Random variant
 * (never the same twice), ±3 % pitch, ±8 % gain. Jump / land play their own samples. Emits 'player:step' { surface, gait } for anything else that wants it.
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
    this.foot = 0;
    this.lastPick = -1;
    this.surfaceCache = { t: 0, value: 'dirt' };
    events.on('player:jump', () => this.mgr.play('player_jump', { volume: 0.32 }));
    events.on('player:land', ({ speed }) => {
      const k = Math.min(1, speed / 8);
      this.mgr.play('player_land', { volume: 0.35 + k * 0.4 });
      this.step(this.surface(), 'sprint', 0.15 + k * 0.2);
    });
    events.on('player:footstep', ({ sprint, crouch }) => {
      const g = this.mgr.game;
      if (g.state === 'playing' && !g.transitioning) this.step(this.surface(), crouch ? 'crouch' : sprint ? 'sprint' : 'walk');
    });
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
    const vol = (GAIN[gait] + extra) * (0.92 + Math.random() * 0.16);
    this.mgr.log?.note(`footstep_${surface}`, 'step', !!set?.length, vol * this.mgr.mixSfx);
    if (!set?.length) return;
    let i = (Math.random() * set.length) | 0;
    if (set.length > 1 && i === this.lastPick) i = (i + 1) % set.length;
    this.lastPick = i;
    const h = set[i];
    this.foot ^= 1;
    const side = this.foot ? 1 : -1;
    const id = h.play();
    h.volume(Math.min(1, vol) * this.mgr.mixSfx, id);
    h.rate(RATE[gait] * (1 + side * 0.025) * (0.97 + Math.random() * 0.06), id);
    h.stereo(side * PAN, id);
    events.emit('player:step', { surface, gait });
  }
}
