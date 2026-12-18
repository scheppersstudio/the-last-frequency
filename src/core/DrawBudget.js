import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { events } from './EventBus.js';

/** Objects skipped by the camera and the shadow pass go to this layer (raycasters enable it: see below). */
export const CULL_LAYER = 30;

const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

/**
 * Draw-call budget (Iris Xe: forest ≤ 100, other areas ≤ 90 calls a frame). Two cheap rules for every
 * mesh / sprite / points under the current scene root, re-collected every 3 s:
 *  1. faded out: every material transparent with opacity ≈ 0 (or writes neither colour nor depth).
 *     three.js still issues a draw for those (memory ghosts before you find them, unlit lamps, the
 *     cold-open headlight cones, invisible hit volumes).
 *  2. lost in the fog: anything (not instanced, not skinned) whose NEAREST point (world bounding sphere)
 *     is so deep in the fog that its colour would be under ~5 % of itself
 *     (FogExp2: exp(-(density·d)²)); emissive-looking ones (MeshBasic, sprites) only under 2 %.
 *     Unfogged materials (fog: false) are never distance-culled.
 * Culled objects move to CULL_LAYER instead of `visible = false`, so game code that hides things
 * (taken pickups, cutscene props) keeps full control of `visible`; their old layer mask comes back
 * as soon as the rule no longer holds. Raycasters that must still hit them call `rayLayers(rc)`.
 */
export class DrawBudget {
  constructor(game) {
    this.game = game;
    this.items = [];
    this.root = null;
    this.collectT = 0;
    this.farT = 0;
    this.stats = { faded: 0, far: 0 };
    events.on('scene:loaded', ({ scene }) => this.#collect(scene.root));
    events.on('scene:loading', () => {
      this.items = [];
      this.root = null;
    });
  }

  #collect(root) {
    this.root = root;
    this.collectT = 3;
    const old = new Map(this.items.map((it) => [it.o, it]));
    const items = [];
    root?.traverse((o) => {
      if (!(o.isMesh || o.isSprite || o.isPoints) || o.userData.noBudget) return;
      const mats = [o.material].flat().filter(Boolean);
      if (!mats.length) return;
      const prev = old.get(o);
      if (prev) return items.push(prev);
      const geo = o.geometry;
      if (!geo.boundingSphere) geo.computeBoundingSphere();
      const r0 = geo.boundingSphere?.radius ?? 1;
      o.getWorldScale(_s);
      const r = o.isSprite ? Math.max(_s.x, _s.y) * 0.7 : r0 * Math.max(_s.x, _s.y, _s.z);
      items.push({
        o, mats, r,
        small: !o.isInstancedMesh && o.frustumCulled !== false && !o.isSkinnedMesh,
        centre: o.isSprite ? new THREE.Vector3() : geo.boundingSphere.center.clone(),
        fogged: mats.every((m) => m.fog !== false),
        glowy: mats.some((m) => m.isMeshBasicMaterial || m.isSpriteMaterial || m.isPointsMaterial),
        far: false, culled: false, caster: !!o.castShadow, shadowOff: false,
        // interactables (prompts, documents, doors, hide spots) are never culled within 8 m
        near: () => !!o.userData.interactable,
      });
    });
    this.items = items;
  }

  update(dt) {
    if (!this.root) return;
    if ((this.collectT -= dt) <= 0) this.#collect(this.root);
    const fog = this.game.scene.fog;
    const cam = this.game.camera;
    const checkFar = (this.farT -= dt) <= 0;
    if (checkFar) {
      this.farT = 0.25;
      cam.getWorldPosition(_p);
    }
    let faded = 0;
    let far = 0;
    for (const it of this.items) {
      const o = it.o;
      if (checkFar) {
        it.far = false;
        _s.copy(it.centre).applyMatrix4(o.matrixWorld);
        const d = Math.max(0, _s.distanceTo(_p) - it.r);
        it.dist = d;
        if (it.small && it.fogged && fog?.density) {
          // colour left after the fog: big things < 5 %, small props (< 2.5 m) < 12 %, glowing ones 2 % / 4 %
          const small = it.r < 2.5;
          it.far = d * fog.density > (it.glowy ? (small ? 1.8 : 1.98) : small ? 1.45 : 1.73);
          // small props stop casting moon shadows past 22 m (under 1.5 m: past 15 m) (unreadable at night; the shadow pass is per caster)
          const off = it.caster && ((it.r < 3 && d > 22) || (it.r < 1.5 && d > 15));
          if (off !== it.shadowOff) {
            it.shadowOff = off;
            o.castShadow = !off;
          }
        }
      }
      const gone = it.mats.every((m) => (m.transparent && m.opacity <= 0.003) || (m.colorWrite === false && m.depthWrite === false));
      if (checkFar) it.keep = it.near() && it.dist < 8;
      const cull = !it.keep && (gone || it.far);
      if (cull) (gone ? faded++ : far++);
      if (cull === it.culled) continue;
      it.culled = cull;
      if (cull) {
        it.mask = o.layers.mask;
        o.layers.set(CULL_LAYER);
      } else o.layers.mask = it.mask ?? 1;
    }
    this.stats.faded = faded;
    this.stats.far = far;
  }
}

/**
 * Static prop: one mesh per material (transforms baked into the group's space). Skips skinned,
 * instanced, sprite and morph meshes and anything with userData.keep. Returns the draws saved.
 */
export function mergeByMaterial(group) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const by = new Map();
  group.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || o.userData.keep || o.morphTargetInfluences || Array.isArray(o.material)) return;
    const m = o.material;
    // clones of one GLB carry identical material copies: same name + type + texture + colour = one material
    const k = m.name ? `${m.type}|${m.name}|${m.map?.uuid ?? ''}|${m.color?.getHexString() ?? ''}|${m.transparent}` : m.uuid;
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(o);
  });
  let saved = 0;
  for (const list of by.values()) {
    if (list.length < 2) continue;
    const geos = list.map((m) => {
      const g = m.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
      const out = g.index ? g.toNonIndexed() : g;
      for (const a of Object.keys(out.attributes)) if (!['position', 'normal', 'uv'].includes(a)) out.deleteAttribute(a);
      return out;
    });
    if (!geos.every((g) => g.attributes.normal && g.attributes.uv)) continue;
    const merged = mergeGeometries(geos);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, list[0].material);
    mesh.castShadow = list.some((m) => m.castShadow);
    mesh.receiveShadow = list.some((m) => m.receiveShadow);
    for (const m of list) m.removeFromParent();
    group.add(mesh);
    saved += list.length - 1;
  }
  return saved;
}

/** Lets a raycaster still hit culled objects (interaction prompts, footsteps, weapon rays). */
export function rayLayers(rc) {
  rc.layers.enable(CULL_LAYER);
  return rc;
}
