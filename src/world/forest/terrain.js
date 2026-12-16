import * as THREE from 'three';
import { pathX, heightAt, roadDist, noise2, ROAD_HALF, TERRAIN } from './layout.js';

// Shared GLSL: value noise on world xz (puddles, wet patches, crumbling road edge).
const NOISE = /* glsl */ `
  float tlfHash(vec2 p) { p = fract(p * vec2(233.34, 851.73)); p += dot(p, p + 23.45); return fract(p.x * p.y); }
  float tlfNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(tlfHash(i), tlfHash(i + vec2(1, 0)), u.x), mix(tlfHash(i + vec2(0, 1)), tlfHash(i + vec2(1, 1)), u.x), u.y);
  }
  float tlfFbm(vec2 p) { return tlfNoise(p) * 0.55 + tlfNoise(p * 2.13 + 7.1) * 0.3 + tlfNoise(p * 4.37 - 3.3) * 0.15; }`;

/** Adds a world-position varying to a standard material's shaders. */
function withWorld(sh) {
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
    .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n  vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWPos;\n${NOISE}`);
}

/**
 * Ground: one road-aligned grid (dense next to the road, coarse deep in the trees), leaf-litter
 * PBR texture in world metres, darker and wetter towards the ditches, with standing water in them.
 */
export function buildTerrain(material, envMap) {
  // lateral offsets from the road centre (m)
  const cols = [];
  for (let s = -52; s < -12; s += 3) cols.push(s);
  for (let s = -12; s < -5; s += 1) cols.push(s);
  for (let s = -5; s <= 5.001; s += 0.5) cols.push(s);
  for (let s = 6; s <= 12; s += 1) cols.push(s);
  for (let s = 15; s <= 52; s += 3) cols.push(s);
  const rows = [];
  for (let z = TERRAIN.zMax; z >= TERRAIN.zMin; z -= TERRAIN.step) rows.push(z);
  const nc = cols.length;
  const pos = new Float32Array(rows.length * nc * 3);
  const uv = new Float32Array(rows.length * nc * 2);
  const wet = new Float32Array(rows.length * nc);
  rows.forEach((z, r) => {
    const cx = pathX(z);
    cols.forEach((s, c) => {
      const i = r * nc + c;
      const x = cx + s;
      const y = heightAt(x, z) - (Math.abs(s) < ROAD_HALF + 0.1 ? 0.03 : 0);
      pos.set([x, y, z], i * 3);
      uv.set([x / 3.2, z / 3.2], i * 2);
      const d = Math.abs(s);
      // wet: ditch water, damp road shoulder, random damp hollows
      const ditch = Math.max(0, 1 - Math.abs(d - (ROAD_HALF + 0.75)) / 0.75);
      wet[i] = Math.min(1, ditch * (0.55 + noise2(x * 0.4, z * 0.4) * 0.6) + (noise2(x * 0.15 + 9, z * 0.15) > 0.74 ? 0.3 : 0));
    });
  });
  const idx = [];
  for (let r = 0; r < rows.length - 1; r++) {
    for (let c = 0; c < nc - 1; c++) {
      const a = r * nc + c, b = a + 1, d = a + nc, e = d + 1;
      idx.push(a, b, d, b, e, d); // CCW seen from above (normals up)
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('wet', new THREE.BufferAttribute(wet, 1));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  material.color.set(0x857c6c);
  material.envMap = envMap;
  material.envMapIntensity = 0.22;
  material.onBeforeCompile = (sh) => {
    withWorld(sh);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float wet;\nvarying float vWet;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vWet = wet;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vWet;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float macro = tlfFbm(vWPos.xz * 0.08);
        diffuseColor.rgb *= mix(0.62, 1.12, macro);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.78, 0.82, 0.72), smoothstep(0.55, 0.8, tlfNoise(vWPos.xz * 0.3))); // moss
        float pool = smoothstep(0.62, 0.78, vWet * (0.6 + 0.6 * tlfNoise(vWPos.xz * 0.9)));
        diffuseColor.rgb *= mix(1.0, 0.6, vWet) * mix(1.0, 0.45, pool);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.8, vWet);
        roughnessFactor = mix(roughnessFactor, 0.06, pool);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), pool));`);
  };
  material.customProgramCacheKey = () => 'tlf-terrain';
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  return mesh;
}

/**
 * Old cracked asphalt ribbon along pathX: crowned, crumbling broken edges (alpha-tested noise),
 * moss in the cracks, faded centre line, and puddles (smooth, dark, flat normal) that reflect the sky.
 */
export function buildRoad(material, envMap, zFrom, zTo) {
  const lanes = 10;
  const w = ROAD_HALF + 0.35;
  const pos = [], uv = [], idx = [];
  let v = 0;
  const rows = [];
  for (let z = zFrom; z >= zTo; z -= 0.8) rows.push(z);
  rows.forEach((z, r) => {
    const dz = 0.05;
    const tx = (pathX(z - dz) - pathX(z + dz)) / (2 * dz); // dx/d(-z)
    const nx = 1 / Math.hypot(1, tx), nz = tx / Math.hypot(1, tx); // lateral unit vector
    for (let c = 0; c <= lanes; c++) {
      const s = -w + (2 * w * c) / lanes;
      const x = pathX(z) + s * nx;
      const zz = z + s * nz;
      pos.push(x, heightAt(x, zz) + 0.018, zz);
      uv.push(s / (2 * w) + 0.5, v);
    }
    v += 0.8 / (2 * w);
    if (r > 0) {
      for (let c = 0; c < lanes; c++) {
        const a = (r - 1) * (lanes + 1) + c, b = a + 1, d = a + lanes + 1, e = d + 1;
        idx.push(a, b, d, b, e, d); // CCW seen from above (normals up)
      }
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  material.color.set(0xb8b8bc);
  material.envMap = envMap;
  material.envMapIntensity = 0.7;
  material.alphaTest = 0.5;
  const edge = (ROAD_HALF / w).toFixed(4);
  material.onBeforeCompile = (sh) => {
    withWorld(sh);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vRoadUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n  vRoadUv = uv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vRoadUv;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float across = abs(vRoadUv.x - 0.5) * 2.0; // 0 centre → 1 outer edge
        float crumble = tlfFbm(vWPos.xz * vec2(1.6, 1.6)) * 0.22 + tlfNoise(vWPos.xz * 7.0) * 0.06;
        if (across > ${edge} - 0.05 + crumble) discard;
        float edgeDirt = smoothstep(${edge} - 0.32, ${edge}, across + crumble * 0.5);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.15, 0.12), edgeDirt * 0.8);
        float patchy = tlfFbm(vWPos.xz * 0.25);
        diffuseColor.rgb *= mix(0.7, 1.08, patchy);
        float moss = smoothstep(0.6, 0.8, tlfNoise(vWPos.xz * 0.6)) * smoothstep(0.35, 0.8, across);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.55, 0.65, 0.45), moss); // moss creeping in from the verges
        float line = (1.0 - smoothstep(0.012, 0.022, abs(vRoadUv.x - 0.5))) * step(0.45, fract(vWPos.z / 6.0)) * smoothstep(0.35, 0.6, tlfNoise(vWPos.xz * 0.7));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.45, 0.43, 0.36), line * 0.5);
        float pool = smoothstep(0.66, 0.74, tlfFbm(vWPos.xz * 0.35 + 4.0) + (1.0 - across) * 0.05);
        float damp = smoothstep(0.5, 0.7, tlfFbm(vWPos.xz * 0.35 + 4.0));
        diffuseColor.rgb *= mix(1.0, 0.75, damp) * mix(1.0, 0.3, pool);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.6, damp);
        roughnessFactor = mix(roughnessFactor, 0.03, pool);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), pool));`);
  };
  material.customProgramCacheKey = () => 'tlf-road';
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  mesh.name = 'road';
  return mesh;
}

export { roadDist };
