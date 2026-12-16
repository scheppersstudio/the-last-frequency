import * as THREE from 'three';
import { Tree, TreePreset } from '@dgreenheck/ez-tree';
import spruceCardUrl from 'ez-tree-assets/leaves/pine_color.png';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WIND } from '../../scenes/forest/dressing.js';
import { floatGeometry } from './props.js';
import { simplified } from '../../scenes/forest/lod.js';

const NEAR = 22; // m: real geometry inside this (in view), baked impostor cards beyond
const FAR = 90; // m: fog hides everything past this
const SHADOW_R = 30; // m around the player: only these cast (cheap card) shadows
const REFRESH = 0.1; // s between re-sorts
const COLS = 4, ROWS = 2; // impostor atlas: 4×2 slots of 256×512 in 1024²
export const SHADOW_LAYER = 1; // shadow-only meshes (moon shadow camera has it enabled)

/**
 * Eight variants. 0–4: free Sketchfab trees (CC BY 4.0, see CREDITS.md), loaded from
 * assets/models/<file>.glb; each falls back to the ez-tree recipe in `ez` if the file is missing.
 * 5–7: procedural ez-tree conifers used only as far filler (always impostors, never geometry).
 * h/r/len are ez-tree units (geometry is normalised to 1 m height, instances scale it to metres).
 */
const EZ = {
  'spruce-tall': { kind: 'conifer', seed: 9101, r: 0.8, kids: 36, start: 0.08, len: 0.27, angle: 116, leaves: 7, leafSize: 4.4 },
  spruce: { kind: 'conifer', seed: 9202, r: 0.85, kids: 34, start: 0.06, len: 0.33, angle: 124, leaves: 7, leafSize: 4.6 },
  pine: { kind: 'conifer', seed: 9303, r: 0.75, kids: 24, start: 0.42, len: 0.3, angle: 98, leaves: 9, leafSize: 5 },
  'spruce-young': { kind: 'conifer', seed: 9404, r: 0.9, kids: 30, start: 0.04, len: 0.38, angle: 128, leaves: 7, leafSize: 4.6 },
  'dead-snag': { kind: 'dead', seed: 9505 },
  'dead-bare': { kind: 'dead', seed: 9606 },
};
export const VARIANTS = [
  // bark: triangle budget for the near geometry (trunks are hidden in the dark; the needles are not)
  { name: 'conifer', file: 'conifer_01', ez: 'spruce', kind: 'conifer', height: [13, 18], bark: 1600, tint: 0x4f574a, leafTint: 0x46523f },
  { name: 'spruce', file: 'spruce_01', ez: 'spruce-tall', kind: 'conifer', height: [15, 20], bark: 1600, tint: 0x5b5249, leafTint: 0x50604a },
  { name: 'pine', file: 'pine_01', ez: 'pine', kind: 'conifer', height: [15, 19], bark: 1800, tint: 0x5f564c, leafTint: 0x52604a },
  { name: 'dead-old', file: 'dead_tree_01', ez: 'dead-bare', kind: 'dead', height: [9, 13], bark: 2200, tint: 0x77706a, leafTint: 0x5c574f },
  { name: 'dead-pine', file: 'dead_pine_01', ez: 'dead-snag', kind: 'dead', height: [12, 17], bark: 1800, tint: 0x7a736c },
  { name: 'ez-spruce-tall', ez: 'spruce-tall', kind: 'conifer', filler: true, height: [16, 20] },
  { name: 'ez-spruce', ez: 'spruce', kind: 'conifer', filler: true, height: [13, 17] },
  { name: 'ez-spruce-young', ez: 'spruce-young', kind: 'conifer', filler: true, height: [12, 15] },
];
export const FILLER = VARIANTS.map((v, i) => (v.filler ? i : -1)).filter((i) => i >= 0);

function treeOptions(name) {
  const v = { name, ...EZ[name] };
  if (v.name === 'dead-bare') {
    const o = structuredClone(TreePreset['Ash Medium']);
    o.seed = v.seed;
    o.branch.levels = 2;
    o.branch.children = { 0: 6, 1: 4, 2: 0 };
    o.branch.sections = { 0: 8, 1: 4, 2: 3, 3: 2 };
    o.branch.segments = { 0: 6, 1: 4, 2: 3, 3: 3 };
    o.branch.gnarliness = { 0: 0.12, 1: 0.28, 2: 0.3, 3: 0 };
    o.branch.radius[0] *= 0.7;
    o.leaves.count = 0;
    return o;
  }
  const o = structuredClone(TreePreset['Pine Large']);
  o.seed = v.seed;
  o.branch.levels = 1;
  o.branch.length[0] = 60;
  o.branch.radius[0] = v.r ?? 0.8;
  o.branch.sections = { 0: 10, 1: 3, 2: 2, 3: 2 };
  o.branch.segments = { 0: 6, 1: 3, 2: 3, 3: 3 };
  o.branch.gnarliness = { 0: 0.04, 1: 0.1, 2: 0, 3: 0 };
  if (v.name === 'dead-snag') {
    o.branch.length[0] = 50;
    o.branch.children[0] = 22;
    o.branch.length[1] = 9;
    o.branch.angle[1] = 104;
    o.branch.start[1] = 0.25;
    o.branch.gnarliness = { 0: 0.08, 1: 0.35, 2: 0, 3: 0 };
    o.leaves.count = 0;
    return o;
  }
  o.branch.children[0] = v.kids;
  o.branch.start[1] = v.start;
  o.branch.length[1] = 60 * v.len;
  o.branch.angle[1] = v.angle;
  o.leaves.count = v.leaves;
  o.leaves.size = v.leafSize;
  o.leaves.start = 0.15;
  o.leaves.billboard = 'double';
  return o;
}

/** Grows one ez-tree recipe and returns { trunk, leaves, radius, crown } normalised to 1 m height. */
function grow(name) {
  const v = EZ[name];
  const t = new Tree();
  t.loadFromJson(treeOptions(name));
  const trunk = t.branchesMesh.geometry;
  const leaves = v.kind === 'conifer' ? t.leavesMesh.geometry : null;
  t.branchesMesh.material.dispose();
  t.leavesMesh.material.dispose();
  if (!leaves) t.leavesMesh.geometry.dispose();
  trunk.computeBoundingBox();
  const k = 1 / trunk.boundingBox.max.y;
  trunk.scale(k, k, k);
  // Trunk base radius (for colliders) from the lowest ring.
  const p = trunk.attributes.position;
  let base = 0;
  for (let i = 0; i < Math.min(8, p.count); i++) base = Math.max(base, Math.hypot(p.getX(i), p.getZ(i)));
  let crown = 0;
  if (leaves) {
    leaves.scale(k, k, k);
    const lp = leaves.attributes.position;
    for (let i = 0; i < lp.count; i++) crown = Math.max(crown, Math.hypot(lp.getX(i), lp.getZ(i)));
    canopyNormals(leaves, crown);
  } else {
    for (let i = 0; i < p.count; i++) crown = Math.max(crown, Math.hypot(p.getX(i), p.getZ(i)));
  }
  trunk.computeBoundingSphere();
  return { trunk, leaves, radius: base, crown };
}

/** Canopy normals: outward from the trunk and up, so the crown shades as one volume. */
function canopyNormals(geo, crown) {
  const lp = geo.attributes.position, n = geo.attributes.normal;
  const tmp = new THREE.Vector3();
  for (let i = 0; i < lp.count; i++) {
    tmp.set(lp.getX(i) / crown, 0.45 + (lp.getY(i) - 0.5) * 0.5, lp.getZ(i) / crown).normalize();
    n.setXYZ(i, tmp.x, tmp.y, tmp.z);
  }
  n.needsUpdate = true;
  geo.computeBoundingSphere();
}

/**
 * GLB tree -> { parts: [{kind, geo, src}], radius, crown } normalised to 1 m height. The model's
 * origin is the ground (roots below y = 0 stay buried). All opaque meshes merge into one bark part,
 * all alpha meshes into one leaf part on the dominant leaf material: ≤2 draws per variant.
 */
function fromGLB(gltf, v) {
  const groups = { bark: [], leaf: [] };
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    const g = floatGeometry(o.geometry).applyMatrix4(o.matrixWorld);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
    const tris = g.index.count / 3;
    if (tris >= 1) groups[m.alphaTest > 0 || m.transparent ? 'leaf' : 'bark'].push({ g, m, tris });
  });
  let top = 0;
  for (const p of [...groups.bark, ...groups.leaf]) {
    p.g.computeBoundingBox();
    top = Math.max(top, p.g.boundingBox.max.y);
  }
  // trunk centre from bark just above the ground (4–8 % of the height)
  let cx = 0, cz = 0, n = 0;
  for (const { g } of groups.bark) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) / top;
      if (y > 0.04 && y < 0.08) { cx += p.getX(i); cz += p.getZ(i); n++; }
    }
  }
  cx = n ? cx / n : 0;
  cz = n ? cz / n : 0;
  const norm = new THREE.Matrix4().makeScale(1 / top, 1 / top, 1 / top).multiply(new THREE.Matrix4().makeTranslation(-cx, 0, -cz));
  const parts = [];
  let crown = 0;
  for (const [kind, list] of Object.entries(groups)) {
    if (!list.length) continue;
    list.sort((a, b) => b.tris - a.tris);
    const geo = list.length > 1 ? mergeGeometries(list.map((p) => p.g)) : list[0].g;
    geo.applyMatrix4(norm);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.02) crown = Math.max(crown, Math.hypot(p.getX(i), p.getZ(i)));
    parts.push({ kind, geo, src: list[0].m });
  }
  let radius = 0.02;
  const bark = parts.find((p) => p.kind === 'bark')?.geo;
  if (bark) {
    const p = bark.attributes.position;
    const r = [];
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.04 && p.getY(i) < 0.08) r.push(Math.hypot(p.getX(i), p.getZ(i)));
    r.sort((a, b) => a - b);
    if (r.length) radius = r[Math.floor(r.length * 0.8)]; // 80th percentile: ignores root flares
  }
  for (const part of parts) {
    if (part.kind === 'leaf' && v.kind === 'conifer') canopyNormals(part.geo, crown);
    part.geo.computeBoundingSphere();
  }
  return { parts, radius: Math.min(radius, 0.04), crown };
}

/** Needle cards: Lambert, alpha-tested, canopy normals kept on both faces, gentle sway. */
function needleMaterial(map, color = 0x5d6a62, alphaTest = 0.5) {
  const mat = new THREE.MeshLambertMaterial({ map, alphaTest, side: THREE.DoubleSide, color });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = WIND.uWind;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 ip = instanceMatrix[3].xyz;
        float k = position.y * position.y * 0.006;
        float ph = uWind * 0.8 + ip.x * 0.21 + ip.z * 0.17;
        transformed.x += (sin(ph) + 0.4 * sin(ph * 2.3 + position.y * 6.0)) * k;
        transformed.z += cos(ph * 0.7) * k * 0.7;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize(vNormal);')
      .replace('#include <map_fragment>', `#include <map_fragment>
        diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), diffuseColor.rgb, 0.45);
        // brushing against a crown: dither the cards out within ~2.5 m of the eye instead of a black wall
        float camD = length(vViewPosition);
        if (camD < 2.6) {
          float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          if (ign > smoothstep(0.7, 2.6, camD)) discard;
        }`);
  };
  mat.customProgramCacheKey = () => 'tlf-needles';
  return mat;
}

/** Atlas lookup + darker base for the impostor cards (main and depth material share it). */
function atlasPatch(mat, key, lit) {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSlot;\nvarying float vH;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        vec2 slotUv = (vec2(mod(aSlot, ${COLS}.0), floor(aSlot / ${COLS}.0)) + uv) * vec2(${1 / COLS}, ${1 / ROWS});
        #ifdef USE_MAP
          vMapUv = slotUv;
        #endif
        #ifdef USE_ALPHAMAP
          vAlphaMapUv = slotUv;
        #endif
        vH = uv.y;`);
    if (!lit) return;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vH;')
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        diffuseColor.rgb *= mix(0.45, 1.0, smoothstep(0.0, 0.7, vH));`);
  };
  mat.customProgramCacheKey = () => key;
}

/** Three crossed unit cards (1×1, grounded); instances scale x/z by the variant's card width. */
function crossedCards() {
  const parts = [0, 1, 2].map((i) => new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0).rotateY((i * Math.PI) / 3));
  const geo = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const arr = parts.flatMap((g) => Array.from(g.attributes[name].array));
    geo.setAttribute(name, new THREE.Float32BufferAttribute(arr, parts[0].attributes[name].itemSize));
  }
  geo.setIndex(parts.flatMap((g, i) => Array.from(g.index.array, (x) => x + i * 4)));
  return geo;
}

/** A pool of instances re-filled on every sort (count = how many are drawn). */
class Pool {
  constructor(geo, mat, capacity, { slots = false } = {}) {
    this.mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, capacity));
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.array = this.mesh.instanceMatrix.array;
    if (slots) {
      this.slot = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, capacity)), 1);
      this.slot.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aSlot', this.slot);
    }
    this.n = 0;
  }
  push(m, slot) {
    this.array.set(m, this.n * 16);
    if (this.slot) this.slot.array[this.n] = slot;
    this.n++;
  }
  flush() {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.slot) this.slot.needsUpdate = true;
    this.n = 0;
  }
}

/**
 * The forest's trees: grows the variants, bakes their impostor atlas, then draws every tree as
 * real geometry (near, in view), impostor (far, in view) or not at all; a shadow-only impostor
 * pool around the player provides the moon shadows (distant trees cast none).
 */
export class ForestTrees {
  constructor({ renderer, barkMat, loader }) {
    this.renderer = renderer;
    this.loader = loader;
    this.group = new THREE.Group();
    this.group.name = 'trees';
    this.trees = [];
    this.timer = 0;
    this.barkConifer = barkMat.clone();
    this.barkConifer.color.set(0x5d544b);
    this.barkDead = barkMat.clone();
    this.barkDead.color.set(0x6e6a66);
  }

  async init() {
    const map = await new THREE.TextureLoader().loadAsync(spruceCardUrl);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    this.needles = needleMaterial(map);
    const glbs = await Promise.all(VARIANTS.map((v) => (v.file ? this.loader?.tryGLB(`assets/models/${v.file}.glb`) : null)));
    this.variants = VARIANTS.map((v, i) => ({ ...v, index: i, ...(glbs[i] ? this.#glbVariant(glbs[i], v) : this.#ezVariant(v)) }));
    this.atlas = this.#bakeAtlas();
    return this;
  }

  #ezVariant(v) {
    const t = grow(v.ez);
    const parts = [{ kind: 'bark', geo: t.trunk, mat: t.leaves ? this.barkConifer : this.barkDead }];
    if (t.leaves) parts.push({ kind: 'leaf', geo: t.leaves, mat: this.needles });
    return { parts, radius: t.radius, crown: t.crown };
  }

  #glbVariant(gltf, v) {
    const t = fromGLB(gltf, v);
    for (const p of t.parts) {
      const tris = p.geo.index.count / 3;
      if (p.kind === 'bark' && v.bark && tris > v.bark * 1.2) {
        p.geo = simplified(p.geo, v.bark / tris);
        p.geo.computeBoundingSphere();
      }
      const s = p.src;
      if (s.map) s.map.anisotropy = 4;
      p.mat = p.kind === 'leaf'
        ? needleMaterial(s.map, v.leafTint ?? 0x5d6a62, s.transparent ? 0.42 : 0.5)
        : new THREE.MeshLambertMaterial({ map: s.map, normalMap: s.normalMap ?? null, color: v.tint ?? 0x6a625a });
    }
    return t;
  }

  /** list: [{x, y, z, rotY, height, variant}] */
  place(list) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    for (const t of list) {
      const v = this.variants[t.variant];
      q.setFromAxisAngle(_up, t.rotY);
      p.set(t.x, t.y - 0.15, t.z);
      const near = m.compose(p, q, s.setScalar(t.height)).toArray(new Float32Array(16));
      const imp = m.compose(p, q, s.set(t.height * v.cardW, t.height * 1.03, t.height * v.cardW)).toArray(new Float32Array(16));
      this.trees.push({ x: t.x, z: t.z, v: t.variant, near, imp, reach: v.crown * t.height + 1 });
    }
    const per = this.variants.map((v) => list.filter((t) => t.variant === v.index).length);
    // filler variants get no geometry pools: they are always drawn as impostors
    this.pools = this.variants.map((v, i) => (v.filler || !per[i] ? [] : v.parts.map((p) => this.#pool(new Pool(p.geo, p.mat, per[i])))));
    const cards = crossedCards();
    this.far = this.#pool(new Pool(cards, this.impostorMat, list.length, { slots: true }));
    this.far.mesh.name = 'tree-impostors';
    const shadow = this.#pool(new Pool(cards.clone(), this.impostorMat, list.length, { slots: true }));
    shadow.mesh.castShadow = true;
    shadow.mesh.layers.set(SHADOW_LAYER);
    shadow.mesh.customDepthMaterial = this.depthMat;
    shadow.mesh.name = 'tree-shadows';
    this.shadow = shadow;
  }

  #pool(pool) {
    pool.mesh.receiveShadow = false;
    pool.mesh.castShadow = false;
    this.group.add(pool.mesh);
    return pool;
  }

  /** A single lying copy of a variant's bark (the fallen tree across the road). */
  fallen(variant, position, rotY, height, tilt = 0) {
    const bark = this.variants[variant].parts.find((p) => p.kind === 'bark');
    const mesh = new THREE.Mesh(bark.geo, bark.mat);
    mesh.scale.setScalar(height);
    mesh.position.copy(position);
    // yaw · lay down (+y → +x, tipped down by `tilt`) · spin about the trunk so the limbs splay sideways
    mesh.quaternion.setFromAxisAngle(_up, rotY)
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2 - tilt))
      .multiply(new THREE.Quaternion().setFromAxisAngle(_up, 1.4));
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }

  update(dt, camera, focus) {
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = REFRESH;
    const cx = camera.position.x, cz = camera.position.z;
    camera.getWorldDirection(_d);
    const fl = Math.hypot(_d.x, _d.z);
    const all = fl < 0.35; // looking almost straight up/down: keep everything nearby
    const fx = _d.x / (fl || 1), fz = _d.z / (fl || 1);
    const half = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect) + 0.12;
    const px = focus.x, pz = focus.z;
    for (const t of this.trees) {
      const dx = t.x - cx, dz = t.z - cz;
      const d = Math.hypot(dx, dz);
      if (d < FAR) {
        const vis = all || d < t.reach || (dx * fx + dz * fz) / d > Math.cos(Math.min(Math.PI, half + Math.atan(t.reach / d)));
        if (vis) {
          const pl = this.pools[t.v];
          if (d < NEAR && pl.length) for (const p of pl) p.push(t.near);
          else this.far.push(t.imp, t.v);
        }
      }
      if (Math.hypot(t.x - px, t.z - pz) < SHADOW_R) this.shadow.push(t.imp, t.v);
    }
    for (const pl of this.pools) for (const p of pl) p.flush();
    this.far.flush();
    this.shadow.flush();
  }

  /** Renders each variant from the side (unlit albedo) into one 1024² atlas. */
  #bakeAtlas() {
    const r = this.renderer;
    const W = 1024, H = 1024, sw = W / COLS, sh = H / ROWS;
    const rt = new THREE.WebGLRenderTarget(W, H, {
      type: THREE.HalfFloatType, generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    });
    const scene = new THREE.Scene();
    const flat = (p) => new THREE.MeshBasicMaterial(p.kind === 'leaf'
      ? { map: p.mat.map, color: p.mat.color, alphaTest: p.mat.alphaTest, side: THREE.DoubleSide }
      : { map: p.mat.map, color: p.mat.color });
    const cam = new THREE.OrthographicCamera(-1, 1, 1, 0, 0.1, 10);
    const prev = { rt: r.getRenderTarget(), auto: r.autoClear, color: r.getClearColor(new THREE.Color()), alpha: r.getClearAlpha() };
    r.setRenderTarget(rt);
    r.setClearColor(0x000000, 0);
    r.clear();
    r.autoClear = false;
    for (const v of this.variants) {
      const half = Math.max(v.crown * 1.04, 0.12);
      v.cardW = half * 2;
      cam.left = -half;
      cam.right = half;
      cam.top = 1.02;
      cam.bottom = -0.01;
      cam.position.set(0, 0.5, 5);
      cam.lookAt(0, 0.5, 0);
      cam.updateProjectionMatrix();
      const col = v.index % COLS, row = Math.floor(v.index / COLS);
      rt.viewport.set(col * sw, row * sh, sw, sh);
      rt.scissor.set(col * sw, row * sh, sw, sh);
      rt.scissorTest = true;
      r.setRenderTarget(rt);
      const meshes = v.parts.map((p) => new THREE.Mesh(p.geo, flat(p)));
      scene.add(...meshes);
      r.render(scene, cam);
      scene.remove(...meshes);
      meshes.forEach((m) => m.material.dispose());
    }
    rt.scissorTest = false;
    r.autoClear = prev.auto;
    r.setClearColor(prev.color, prev.alpha);
    r.setRenderTarget(prev.rt);

    this.impostorMat = new THREE.MeshLambertMaterial({ map: rt.texture, alphaTest: 0.5, side: THREE.DoubleSide, color: 0xa8b0a6 });
    atlasPatch(this.impostorMat, 'tlf-impostor', true);
    this.depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: rt.texture, alphaTest: 0.5, side: THREE.DoubleSide });
    atlasPatch(this.depthMat, 'tlf-impostor-depth', false);
    return rt;
  }
}

const _up = new THREE.Vector3(0, 1, 0);
const _d = new THREE.Vector3();
