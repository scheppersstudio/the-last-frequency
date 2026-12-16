import * as THREE from 'three';
import { events } from './EventBus.js';
import { RIM } from './rim.js';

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
      sky: true, moonDir: [-0.42, 0.4, -0.8], rimStrength: 0, rimColor: 0x9fb8e8,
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
    RIM.uRimStrength.value = e.rimStrength;
    RIM.uRimColor.value.set(e.rimColor);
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
    const size = 128;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.22, 'rgba(240,244,255,1)');
    grd.addColorStop(0.27, 'rgba(160,180,230,0.35)');
    grd.addColorStop(0.6, 'rgba(90,110,170,0.08)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, fog: false, depthWrite: false, transparent: true });
    mat.color.setScalar(2.6); // HDR so the disc blooms a little
    const sprite = new THREE.Sprite(mat);
    sprite.scale.setScalar(70);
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
