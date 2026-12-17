import * as THREE from 'three';

const NOISE = /* glsl */ `
varying vec3 vWObj; varying vec3 vNObj;
uniform float uMinY, uMaxY;
float wh(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float wn(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(wh(i), wh(i + vec3(1, 0, 0)), f.x), mix(wh(i + vec3(0, 1, 0)), wh(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(wh(i + vec3(0, 0, 1)), wh(i + vec3(1, 0, 1)), f.x), mix(wh(i + vec3(0, 1, 1)), wh(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float wf(vec3 p) { return wn(p) * 0.55 + wn(p * 2.3) * 0.3 + wn(p * 5.1) * 0.15; }
float gRust; float gWet; float gChrome;
`;

/**
 * Night-wet, abandoned car paint on top of the Cadillac atlas (object-space noise, no extra
 * textures): rust blooms that grow towards the sills, mud on the lower body, rust streaks running
 * down, tarnished chrome (it read like pale clay), and wet glossy tops that catch the moon.
 * @param {THREE.MeshStandardMaterial} mat
 * @param {THREE.Box3} box object-space bounds of the car geometry
 */
export function weatherCar(mat, box) {
  mat.customProgramCacheKey = () => 'car-weathered';
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uMinY = { value: box.min.y };
    sh.uniforms.uMaxY = { value: box.max.y };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWObj; varying vec3 vNObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWObj = position; vNObj = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${NOISE}`)
      .replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
{
  vec3 p = vWObj;
  float h = clamp((p.y - uMinY) / max(uMaxY - uMinY, 1e-3), 0.0, 1.0);
  #ifdef USE_MAP
    float lum = dot(sampledDiffuseColor.rgb, vec3(0.299, 0.587, 0.114));
  #else
    float lum = 0.0;
  #endif
  gChrome = smoothstep(0.28, 0.55, lum);
  float n = wf(p * 3.6);
  float low = (1.0 - h) * (1.0 - h);
  float rust = smoothstep(0.66, 0.74, n + low * 0.2 + (wn(p * 14.0) - 0.5) * 0.08) * (1.0 - gChrome * 0.6);
  vec3 rustCol = mix(vec3(0.085, 0.04, 0.02), vec3(0.2, 0.09, 0.035), wn(p * 11.0));
  float dirt = (1.0 - smoothstep(0.05, 0.5, h)) * (0.55 + 0.45 * wn(p * 3.7));
  float streak = smoothstep(0.62, 0.95, wn(vec3(p.x * 16.0, p.y * 0.9, p.z * 16.0))) * (1.0 - h * 0.7);
  vec3 c = diffuseColor.rgb;
  c = mix(c, c * vec3(0.34, 0.32, 0.3), gChrome * 0.85);
  c = mix(c, rustCol, rust * 0.75);
  c = mix(c, vec3(0.075, 0.062, 0.05), dirt * 0.7);
  c *= 1.0 - streak * 0.3;
  // C2: mud splatter thrown up from the ditch, wet (dark) and dried (pale) in patches
  float spl = smoothstep(0.6, 0.68, wn(p * 30.0) * 0.75 + wn(p * 6.0) * 0.25 + (1.0 - h) * 0.5 - 0.22) * (1.0 - smoothstep(0.22, 0.45, h)); // lower body only
  float dried = smoothstep(0.42, 0.62, wn(p * 2.3 + 7.0));
  c = mix(c, mix(vec3(0.04, 0.03, 0.021), vec3(0.11, 0.09, 0.066), dried), spl * 0.8);
  diffuseColor.rgb = c;
  gRust = rust;
  gWet = max(smoothstep(0.55, 0.92, normalize(vNObj).y) * (1.0 - rust) * (1.0 - dirt), spl * (1.0 - dried) * 0.8);
}`)
      .replace('#include <roughnessmap_fragment>', /* glsl */ `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.97, gRust);
roughnessFactor = mix(roughnessFactor, 0.38, gWet * 0.6);
roughnessFactor = mix(roughnessFactor, 0.4, gChrome * 0.5);`)
      .replace('#include <metalnessmap_fragment>', /* glsl */ `#include <metalnessmap_fragment>
metalnessFactor = mix(metalnessFactor, 0.0, gRust);
metalnessFactor = mix(metalnessFactor, 0.7, gChrome * 0.6);`);
  };
  mat.needsUpdate = true;
}

/**
 * Warm lit cabin window: four panes with glazing bars, half-drawn curtains glowing from the lamp
 * inside, brighter low in the middle. Meant for a plane on the outside of the glass.
 */
export function litWindowTexture() {
  const w = 128, h = 144;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(w * 0.5, h * 0.62, 4, w * 0.5, h * 0.55, w * 0.75);
  grd.addColorStop(0, 'rgb(255,205,130)');
  grd.addColorStop(0.45, 'rgb(235,140,60)');
  grd.addColorStop(1, 'rgb(110,45,14)');
  g.fillStyle = grd;
  g.fillRect(0, 0, w, h);
  // curtains: folds down both sides, darker where they bunch
  for (const side of [0, 1]) {
    for (let i = 0; i < 7; i++) {
      const x = side ? w - 8 - i * 5 : 8 + i * 5;
      g.fillStyle = `rgba(60,22,6,${0.18 + 0.1 * (i % 2)})`;
      g.fillRect(x - 2, 0, 3, h);
    }
    const cg = g.createLinearGradient(side ? w : 0, 0, side ? w - 40 : 40, 0);
    cg.addColorStop(0, 'rgba(40,14,4,0.75)');
    cg.addColorStop(1, 'rgba(40,14,4,0)');
    g.fillStyle = cg;
    g.fillRect(side ? w - 40 : 0, 0, 40, h);
  }
  // glazing bars + frame
  g.fillStyle = 'rgb(18,10,6)';
  const bar = 7, frame = 8;
  g.fillRect(0, 0, w, frame); g.fillRect(0, h - frame, w, frame);
  g.fillRect(0, 0, frame, h); g.fillRect(w - frame, 0, frame, h);
  g.fillRect(w / 2 - bar / 2, 0, bar, h);
  g.fillRect(0, h / 2 - bar / 2, w, bar);
  // dirty glass: a few dark smears
  for (let i = 0; i < 26; i++) {
    g.fillStyle = `rgba(30,14,6,${0.05 + Math.random() * 0.12})`;
    g.beginPath();
    g.ellipse(Math.random() * w, Math.random() * h, 3 + Math.random() * 12, 2 + Math.random() * 6, Math.random() * 3, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
