import * as THREE from 'three';

/**
 * Free environment models (Sketchfab, CC BY 4.0 — see CREDITS.md) prepared for the facility:
 *  - scifi_corridor.glb ("Sci-Fi Corridor - Revisited 2019", mesh-masters): a half tube (one wall).
 *    Laid out as instanced segments, the wall/columns mirrored for the other side.
 *  - scifi_lab.glb ("Sci-fi lab", a_wilczek): a bright white lab, darkened and dirtied here,
 *    transmission glass swapped for cheap transparent glass. lod1 = same layout, fewer triangles.
 * The optimised GLBs are meshopt-quantised (int16 positions + node scale), so their geometry is
 * never re-baked with big transforms; instances carry the full matrix instead.
 */

/** Corridor model units are cm. */
export const TUBE_CM = 0.01;
/** Interior profile at scale 1 (cm), measured with raycasts: walkway y, portal, walls. */
export const TUBE_PROFILE = { walkY: 9, portalHalfW: 45, portalTop: 142, ceil: 172, wallIn: 107, len: 768 };

const _m = new THREE.Matrix4();
const MIRROR_X = new THREE.Matrix4().makeScale(-1, 1, 1);

/** Copy of a geometry with reversed triangle winding (for mirrored instances). */
function flipWinding(geo) {
  const g = geo.clone();
  if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
  const idx = g.index.array.slice();
  for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

/**
 * Instanced corridor tube: one InstancedMesh per GLB mesh (+ mirrored wall and columns),
 * one instance per segment. segments: [Matrix4] (segment origin, already scaled to metres).
 * Returns { group, materials: {name: material} }.
 */
export function buildTubeCorridor(gltf, segments, { skip = /Doorway_door/, mirror = /Wall|Column/ } = {}) {
  const group = new THREE.Group();
  group.name = 'tube-corridor';
  const materials = {};
  gltf.scene.updateMatrixWorld(true);
  const make = (geo, mat, mats) => {
    const im = new THREE.InstancedMesh(geo, mat, mats.length);
    mats.forEach((m, i) => im.setMatrixAt(i, m));
    im.castShadow = false;
    im.receiveShadow = false;
    im.computeBoundingSphere();
    group.add(im);
    return im;
  };
  gltf.scene.traverse((o) => {
    if (!o.isMesh || skip.test(o.name)) return;
    const name = o.name.replace(/^SciFiC_|_0$/g, '');
    const mat = o.material.clone();
    materials[name] = mat;
    make(o.geometry, mat, segments.map((s) => s.clone().multiply(o.matrixWorld)));
    if (mirror.test(o.name)) {
      make(flipWinding(o.geometry), mat, segments.map((s) => s.clone().multiply(MIRROR_X).multiply(o.matrixWorld)));
    }
  });
  return { group, materials };
}

/** MeshPhysicalMaterial -> MeshStandardMaterial (no transmission pass); glass becomes plain transparent. */
function cheapen(m) {
  const glass = (m.transmission ?? 0) > 0 || /szyb|glass/i.test(m.name);
  const s = new THREE.MeshStandardMaterial({
    name: m.name, map: m.map, normalMap: m.normalMap, roughnessMap: m.roughnessMap, metalnessMap: m.metalnessMap,
    aoMap: m.aoMap, emissiveMap: m.emissiveMap, emissive: m.emissive, emissiveIntensity: m.emissiveIntensity,
    color: m.color, roughness: m.roughness, metalness: m.metalness, side: m.side,
    alphaTest: m.alphaTest, transparent: m.transparent, opacity: m.opacity,
  });
  if (m.normalScale) s.normalScale.copy(m.normalScale);
  if (glass) {
    Object.assign(s, { transparent: true, opacity: 0.16, depthWrite: false, roughness: 0.1, metalness: 0.3, side: THREE.DoubleSide });
    s.color.setRGB(0.55, 0.7, 0.75);
    s.userData.glass = true;
  }
  return s;
}

/**
 * Prepares the lab GLB in place: cheap materials, grimy dark albedo, emissive screens registered
 * for flicker. Returns the list of emissive materials ({mat, base, phase, broken}).
 */
export function prepareLab(root, rand, { drop = /^(duz_soik_szybka|soik_may_szybka|szafka_szyba|SZYBKA)$/ } = {}) {
  const screens = [];
  const done = new Map();
  const dropped = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (drop.test(o.material.name)) {
      dropped.push(o); // small glass panes: not worth a draw call each
      return;
    }
    o.castShadow = o.receiveShadow = false;
    o.material = [o.material].flat().map((m) => {
      if (done.has(m)) return done.get(m);
      const s = cheapen(m);
      if (!s.userData.glass) {
        // abandoned: the white panels go grey-brown, rougher
        s.color.multiply(new THREE.Color(0.2, 0.19, 0.175));
        s.roughness = Math.min(1, Math.max(0.65, s.roughness * 1.3));
      }
      if (s.emissiveMap || s.emissive.getHex() !== 0) {
        if (s.emissive.getHex() === 0) s.emissive.setRGB(1, 1, 1);
        const base = s.emissiveIntensity || 1;
        screens.push({ mat: s, base, phase: rand() * 100, broken: rand() < 0.35 });
      }
      done.set(m, s);
      return s;
    })[0];
  });
  for (const o of dropped) o.removeFromParent();
  return screens;
}

/** Makes `lod` reuse the materials of `hi` (same node order), so the textures are uploaded once. */
export function shareMaterials(hi, lod) {
  const a = [];
  hi.traverse((o) => o.isMesh && a.push(o));
  let i = 0;
  lod.traverse((o) => {
    if (!o.isMesh) return;
    const src = a[i++];
    const old = o.material;
    if (src) o.material = src.material;
    if (old !== o.material) {
      for (const v of Object.values(old)) if (v?.isTexture) v.dispose();
      old.dispose();
    }
    o.castShadow = o.receiveShadow = false;
  });
}

/**
 * Slow drifting dust motes (one Points draw). box: [x0, x1, y0, y1, z0, z1].
 * Small, soft (radial falloff), low opacity, additive, and only visible inside the pools of the
 * given lights (up to 4 positions; radius in metres), so the air reads lit, not noisy.
 * pts.setLights([Vector3...], radius, strength[]) updates them; strength 0 hides a light's motes.
 */
export function buildDust(box, count, rand, lights = [], radius = 3.2) {
  const [x0, x1, y0, y1, z0, z1] = box;
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = x0 + rand() * (x1 - x0);
    pos[i * 3 + 1] = y0 + rand() * (y1 - y0);
    pos[i * 3 + 2] = z0 + rand() * (z1 - z0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const L = [0, 1, 2, 3].map((i) => new THREE.Vector4(0, -999, 0, 0));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uLow: { value: y0 }, uH: { value: y1 - y0 }, uL: { value: L }, uR: { value: radius } },
    vertexShader: /* glsl */ `
      uniform float uTime; uniform float uLow; uniform float uH; uniform vec4 uL[4]; uniform float uR;
      varying float vA;
      void main() {
        vec3 p = position;
        float s = fract(sin(dot(p.xz, vec2(12.9, 78.2))) * 437.5);
        p.y = uLow + mod(p.y - uLow - uTime * (0.015 + s * 0.02), uH);
        p.x += sin(uTime * 0.3 + s * 6.0) * 0.12;
        p.z += cos(uTime * 0.25 + s * 5.0) * 0.12;
        float lit = 0.0;
        for (int i = 0; i < 4; i++) {
          float d = distance(p, uL[i].xyz) / uR;
          lit += uL[i].w * exp(-d * d * 2.2);
        }
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float z = -mv.z;
        gl_PointSize = (0.6 + s * 0.9) * 4.5 / max(0.8, z);
        // fade out far away and right in front of the lens (no big blobs)
        vA = min(lit, 1.0) * smoothstep(6.0, 1.5, z) * smoothstep(0.5, 1.3, z) * (0.06 + s * 0.12);
      }`,
    fragmentShader: /* glsl */ `
      varying float vA;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = vA * exp(-d * d * 3.5) * (1.0 - smoothstep(0.85, 1.0, d));
        gl_FragColor = vec4(vec3(0.78, 0.8, 0.82) * a, 1.0);
      }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 2;
  pts.update = (t) => (mat.uniforms.uTime.value = t);
  pts.setLights = (list, r = radius, strength = []) => {
    L.forEach((v, i) => (list[i] ? v.set(list[i].x, list[i].y, list[i].z, strength[i] ?? 1) : v.set(0, -999, 0, 0)));
    mat.uniforms.uR.value = r;
  };
  pts.setLights(lights, radius);
  return pts;
}

/** World AABB of a mesh (quantised geometry is fine: matrixWorld carries the scale). */
export function meshBox(mesh) {
  mesh.updateWorldMatrix(true, false);
  mesh.geometry.computeBoundingBox();
  return mesh.geometry.boundingBox.clone().applyMatrix4(_m.copy(mesh.matrixWorld));
}
