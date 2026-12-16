import * as THREE from 'three';
import { events } from './EventBus.js';
import { RIM } from './rim.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

const SHADOW_HALF_EXTENT = 18; // metres: tight frustum around the player
const SKY_DISTANCE = 420;

/**
 * Global lighting rig shared by all scenes: exponential fog, hemisphere fill,
 * the single shadow-casting moonlight (frustum follows the player, texel-snapped
 * to avoid shimmering), and a sky group (moon disc + stars) that follows the camera.
 * Scenes only change parameters via configure(), so no shader recompiles happen.
 */
export class Environment {
  constructor(scene) {
    this.scene = scene;
    this.moonDir = new THREE.Vector3(-0.42, 0.4, -0.8).normalize(); // towards the moon

    scene.fog = new THREE.FogExp2(0x070a10, 0.045);
    scene.background = new THREE.Color(0x070a10);

    this.hemi = new THREE.HemisphereLight(0x2a3450, 0x0a0806, 0.35);
    scene.add(this.hemi);

    const moon = new THREE.DirectionalLight(0x9fb4ff, 0.9);
    moon.castShadow = true;
    const cam = moon.shadow.camera;
    cam.left = cam.bottom = -SHADOW_HALF_EXTENT;
    cam.right = cam.top = SHADOW_HALF_EXTENT;
    cam.near = 1;
    cam.far = 140;
    moon.shadow.bias = -0.0004;
    moon.shadow.normalBias = 0.03;
    moon.shadow.radius = 2; // PCF soft edge
    moon.shadow.mapSize.set(1024, 1024);
    scene.add(moon, moon.target);
    this.moonLight = moon;
    events.on('renderer:shadowsize', (size) => this.setShadowMapSize(size));

    this.sky = new THREE.Group();
    this.sky.add(this.#makeStars(), (this.moonSprite = this.#makeMoon()));
    scene.add(this.sky);

    this.skyEnv = null; // PMREM of the tinted sky dome (forest only)
    this._right = new THREE.Vector3();
    this._up = new THREE.Vector3();
    this._snapped = new THREE.Vector3();
  }

  /** Per-scene look. Every value has a default so scenes only override what they need. */
  configure(env = {}) {
    const e = {
      fogColor: 0x070a10, fogDensity: 0.045,
      moonIntensity: 0.9, moonColor: 0x9fb4ff,
      hemiIntensity: 0.35, hemiSky: 0x2a3450, hemiGround: 0x0a0806,
      sky: true, hdri: false, skyBrightness: 0.2, skyTint: 0x8fb0ff, envIntensity: 0.1, moonDir: [-0.42, 0.4, -0.8], rimStrength: 0, rimColor: 0x9fb8e8,
      ...env,
    };
    this.moonDir.set(...e.moonDir).normalize();
    this.moonSprite.position.copy(this.moonDir).multiplyScalar(SKY_DISTANCE);
    this.scene.fog.color.set(e.fogColor);
    this.scene.fog.density = e.fogDensity;
    this.scene.background.set(e.fogColor);
    this.moonLight.intensity = e.moonIntensity;
    // Indoors: switch the light off entirely so the shadow pass is skipped too.
    // (Changes the light count, but scenes only switch behind a fade + shader warmup.)
    this.moonLight.visible = e.moonIntensity > 0;
    this.moonLight.color.set(e.moonColor);
    this.hemi.intensity = e.hemiIntensity;
    this.hemi.color.set(e.hemiSky);
    this.hemi.groundColor.set(e.hemiGround);
    this.sky.visible = e.sky;
    if (this.dome) {
      const u = this.dome.material.uniforms;
      this.dome.visible = e.hdri && e.sky;
      u.uFog.value.set(e.fogColor);
      u.uTint.value.set(e.skyTint);
      u.uBright.value = e.skyBrightness;
    }
    // Environment lighting only where the night sky is the light source (changes behind a fade+warmup).
    this.scene.environment = e.hdri ? this.skyEnv : null;
    this.scene.environmentIntensity = e.envIntensity;
    RIM.uRimStrength.value = e.rimStrength;
    RIM.uRimColor.value.set(e.rimColor);
  }

  /**
   * Night HDRI as a dark starry sky dome: dimmed, tinted cold blue and faded into the fog colour
   * below ~16° so the HDRI's ground/horizon never shows. A PMREM of the same dome (so also tinted,
   * no ground) is the scene environment at ~10 %.
   */
  async loadSky(renderer, url = 'assets/hdri/night.hdr') {
    let tex;
    try {
      tex = await new HDRLoader().loadAsync(url);
    } catch (err) {
      console.warn('[env] night.hdr missing, plain sky', err?.message);
      return;
    }
    tex.mapping = THREE.EquirectangularReflectionMapping;
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, transparent: true, fog: false,
      uniforms: {
        uTex: { value: tex }, uBright: { value: 1 }, uTint: { value: new THREE.Color(0x8fb0ff) },
        uFog: { value: new THREE.Color(0x070a10) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uTex; uniform float uBright; uniform vec3 uTint, uFog;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          vec2 uv = vec2(atan(d.z, d.x) * 0.15915 + 0.5, asin(clamp(d.y, -1.0, 1.0)) * 0.31831 + 0.5);
          vec3 c = texture2D(uTex, uv).rgb;
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c = mix(vec3(l), c, 0.25) * uTint * uBright; // mostly desaturated, cold
          float h = smoothstep(0.2, 0.5, d.y); // HDRI mountains/horizon stay inside the fog band
          gl_FragColor = vec4(mix(uFog, uFog + c, h), 1.0);
        }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(SKY_DISTANCE + 20, 32, 16), mat);
    this.dome.renderOrder = -3;
    this.dome.frustumCulled = false;
    this.dome.visible = false;
    this.sky.add(this.dome);

    // Environment map: render the dome alone (full brightness; envIntensity scales it).
    const envScene = new THREE.Scene();
    const envDome = new THREE.Mesh(this.dome.geometry, mat.clone());
    envDome.material.uniforms.uTex.value = tex;
    envDome.material.uniforms.uBright.value = 1;
    envDome.material.uniforms.uFog.value.set(0x0d1522);
    envScene.add(envDome);
    const pmrem = new THREE.PMREMGenerator(renderer);
    this.skyEnv = pmrem.fromScene(envScene, 0.04, 0.1, 1000).texture;
    pmrem.dispose();
    envDome.material.dispose();
  }

  setShadowMapSize(size) {
    const s = this.moonLight.shadow;
    if (s.mapSize.x === size) return;
    s.mapSize.set(size, size);
    s.map?.dispose();
    s.map = null;
  }

  /** Keep the shadow frustum centred on the player and the sky around the camera. */
  update(focus, camera) {
    const dir = this.moonDir;
    const texel = (SHADOW_HALF_EXTENT * 2) / this.moonLight.shadow.mapSize.x;
    // Light-space basis; snap the frustum centre to whole shadow texels.
    this._right.crossVectors(THREE.Object3D.DEFAULT_UP, dir).normalize();
    this._up.crossVectors(dir, this._right).normalize();
    const x = Math.round(focus.dot(this._right) / texel) * texel;
    const y = Math.round(focus.dot(this._up) / texel) * texel;
    const z = focus.dot(dir);
    this._snapped.copy(this._right).multiplyScalar(x).addScaledVector(this._up, y).addScaledVector(dir, z);

    this.moonLight.target.position.copy(this._snapped);
    this.moonLight.position.copy(this._snapped).addScaledVector(dir, 70);
    this.moonLight.target.updateMatrixWorld();

    this.sky.position.copy(camera.position);
    camera.updateMatrixWorld();
    RIM.uRimDir.value.copy(this.moonDir).transformDirection(camera.matrixWorldInverse);
  }

  #makeMoon() {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.13, 'rgba(236,242,255,1)');
    grd.addColorStop(0.16, 'rgba(170,190,240,0.42)');
    grd.addColorStop(0.32, 'rgba(110,135,200,0.14)');
    grd.addColorStop(0.65, 'rgba(70,90,150,0.04)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, fog: false, depthWrite: false, transparent: true });
    mat.color.setScalar(2.6); // HDR so the disc blooms a little
    const sprite = new THREE.Sprite(mat);
    sprite.scale.setScalar(150); // disc ≈ 20 units, the rest is halo
    sprite.position.copy(this.moonDir).multiplyScalar(SKY_DISTANCE);
    sprite.renderOrder = -1;
    return sprite;
  }

  #makeStars() {
    const count = 900;
    const pos = new Float32Array(count * 3);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < count; i++) {
      const u = rnd() * Math.PI * 2;
      const v = 0.08 + rnd() * 0.92; // upper hemisphere only
      const r = Math.sqrt(1 - v * v);
      pos.set([Math.cos(u) * r * SKY_DISTANCE, v * SKY_DISTANCE, Math.sin(u) * r * SKY_DISTANCE], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0x8a9bc4, size: 1.4, sizeAttenuation: false, fog: false, depthWrite: false, transparent: true, opacity: 0.8,
    });
    const stars = new THREE.Points(geo, mat);
    stars.renderOrder = -2;
    stars.frustumCulled = false;
    return stars;
  }
}
