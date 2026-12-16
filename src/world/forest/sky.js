import * as THREE from 'three';

const RADIUS = 440;

const VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = p.xyww; // always at the far plane
  }`;

// Overcast moonlit sky: fbm cloud deck projected on a plane, lit cold blue with a silver
// lining towards the moon, the moon disc dimmed by the cloud in front of it, a wide halo,
// a few stars only where the deck breaks. Below ~4° it is exactly the fog colour, so distant
// trees melt into it; just above the tree line a lighter band reads as glowing far fog.
const FRAG = /* glsl */ `
  uniform vec3 uMoonDir, uFog, uHorizon, uZenith, uCloudDark, uCloudLit;
  uniform float uTime, uMoonSize, uStars;
  varying vec3 vDir;

  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
    return v;
  }

  void main() {
    vec3 d = normalize(vDir);
    float up = max(d.y, 0.0);
    float mu = dot(d, uMoonDir);

    // cloud deck (plane projection, slow drift)
    vec2 cp = d.xz / (up + 0.12) * 1.15 + vec2(uTime * 0.004, uTime * 0.0015);
    float n = fbm(cp);
    float n2 = fbm(cp * 2.7 + 3.1);
    float cover = smoothstep(0.38, 0.72, n * 0.8 + n2 * 0.3);
    float thick = smoothstep(0.5, 0.95, n + n2 * 0.25);

    // sky behind the clouds
    float glow = pow(max(mu, 0.0), 6.0);
    vec3 sky = mix(uHorizon, uZenith, smoothstep(0.02, 0.55, up));
    sky += vec3(0.10, 0.14, 0.24) * glow * 0.9;

    // stars only in gaps, high enough above the trees
    vec2 sg = d.xz / (up + 0.3) * 160.0;
    float s = hash(floor(sg));
    float star = step(0.9965, s) * smoothstep(0.35, 0.1, length(fract(sg) - 0.5));
    sky += vec3(0.6, 0.7, 1.0) * star * uStars * (1.0 - smoothstep(0.05, 0.3, cover)) * smoothstep(0.25, 0.5, up) * (1.0 - glow);

    // moon: disc + tight corona, both dimmed by the cloud in front
    float disc = smoothstep(uMoonSize, uMoonSize * 0.86, acos(clamp(mu, -1.0, 1.0)));
    float corona = pow(max(mu, 0.0), 900.0) * 1.4 + pow(max(mu, 0.0), 160.0) * 0.5;
    float veil = mix(1.0, 0.45, cover) * mix(1.0, 0.5, thick);
    vec3 moon = vec3(1.0, 1.02, 1.08) * (disc * 5.5 + corona) * veil;

    // clouds: dark undersides, cold blue lit edges, bright silver lining near the moon
    float lit = pow(max(mu, 0.0), 14.0);
    vec3 cloud = mix(uCloudDark, uCloudLit, (1.0 - thick) * 0.55 + lit * 1.6);
    cloud += vec3(0.25, 0.32, 0.45) * pow(max(mu, 0.0), 40.0) * (1.0 - thick) * 2.0;
    vec3 col = mix(sky, cloud, cover * smoothstep(0.0, 0.08, up));
    col += moon;
    col += vec3(0.05, 0.07, 0.12) * pow(max(mu, 0.0), 3.0) * (0.5 + cover); // light scattered in the deck

    // horizon: lighter band just above the tree line, fog below it
    float band = exp(-up * 9.0);
    col = mix(col, uHorizon * 1.15, band * 0.6);
    col = mix(uFog, col, smoothstep(-0.02, 0.07, d.y));
    gl_FragColor = vec4(col, 1.0);
  }`;

/**
 * Procedural night sky dome for the forest (replaces the shared starfield/HDRI dome there).
 * moonDir is where the moon is drawn; the shadow light can come from elsewhere.
 */
export class ForestSky {
  constructor({ moonDir, fogColor }) {
    const c = (h) => new THREE.Color(h);
    this.uniforms = {
      uMoonDir: { value: moonDir.clone().normalize() },
      uFog: { value: c(fogColor) },
      uHorizon: { value: c(0x34455e) },
      uZenith: { value: c(0x0a1020) },
      uCloudDark: { value: c(0x111a2a) },
      uCloudLit: { value: c(0x4d6286) },
      uTime: { value: 0 },
      uMoonSize: { value: 0.03 },
      uStars: { value: 1 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG,
      side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(RADIUS, 48, 24), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
    this.mesh.name = 'forest-sky';
  }

  update(camera, time) {
    this.mesh.position.copy(camera.position);
    this.uniforms.uTime.value = time;
  }

  /** Pre-filtered environment of this sky (for wet road / puddle / car reflections). */
  bakeEnvironment(renderer) {
    const scene = new THREE.Scene();
    const dome = new THREE.Mesh(this.mesh.geometry, this.mesh.material.clone());
    dome.material.uniforms = THREE.UniformsUtils.clone(this.uniforms);
    dome.material.uniforms.uStars.value = 0;
    scene.add(dome);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const rt = pmrem.fromScene(scene, 0, 0.1, 1000);
    pmrem.dispose();
    dome.material.dispose();
    return rt.texture;
  }
}
