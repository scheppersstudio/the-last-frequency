import * as THREE from 'three';
import {
  EffectComposer, RenderPass, EffectPass, BloomEffect, ToneMappingEffect, ToneMappingMode,
  VignetteEffect, NoiseEffect, SMAAEffect, SMAAPreset, BlendFunction,
} from 'postprocessing';
import { Quality } from './Quality.js';
import { ScannerEffect } from './ScannerEffect.js';
import { SafeColorEffect } from './SafeColorEffect.js';
import { events } from './EventBus.js';

/**
 * WebGL renderer + post chain:
 *   Render -> [Bloom, ACES tone mapping, Vignette] -> [SMAA, film grain] -> sRGB output
 * Tone mapping happens in the post chain (renderer.toneMapping stays NoToneMapping) so
 * bloom works on HDR values. Render scale comes from the active quality preset.
 */
export class Renderer {
  constructor(container) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({
      antialias: false, // SMAA instead
      stencil: false,
      depth: false, // composer owns the depth buffer
      powerPreference: 'high-performance',
    });
    const r = this.renderer;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.NoToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.info.autoReset = false; // the composer renders several times per frame
    container.appendChild(r.domElement);
    this.canvas = r.domElement;

    this.quality = new Quality();
    events.on('quality:changed', () => this.applyQuality());
    window.addEventListener('resize', () => this.resize());
  }

  /** Builds the post-processing chain for the shared scene/camera. */
  setup(scene, camera) {
    this.scene = scene;
    this.camera = camera;

    this.composer = new EffectComposer(this.renderer, { frameBufferType: THREE.HalfFloatType });
    this.composer.addPass(new RenderPass(scene, camera));
    // NaN / Inf guard before bloom (a single overflowing pixel becomes a black square in the blur)
    this.safeFx = new SafeColorEffect();
    this.composer.addPass(new EffectPass(camera, this.safeFx));

    this.bloom = new BloomEffect({
      mipmapBlur: true,
      luminanceThreshold: 0.9,
      luminanceSmoothing: 0.25,
      intensity: 0.8,
      radius: 0.7,
      levels: 5, // 3 fewer mip levels: −6 draws, nearly identical halo
    });
    this.toneMapping = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
    this.vignette = new VignetteEffect({ offset: 0.38, darkness: 0.5 });
    this.composer.addPass(new EffectPass(camera, this.bloom, this.toneMapping, this.vignette));

    // Grade + edge chromatic aberration + radio scanner overlay: own pass (samples neighbouring pixels).
    this.scannerFx = new ScannerEffect();
    this.scannerPass = new EffectPass(camera, this.scannerFx);
    this.composer.addPass(this.scannerPass);

    this.smaa = new SMAAEffect({ preset: SMAAPreset[this.quality.preset.smaa] });
    // Film grain after AA so it isn't smoothed away. Premultiplied: stays out of the blacks.
    this.grain = new NoiseEffect({ premultiply: true, blendFunction: BlendFunction.ADD });
    this.grain.blendMode.opacity.value = 0.16; // fine grain
    this.composer.addPass(new EffectPass(camera, this.smaa, this.grain));

    this.applyQuality();
  }

  /** 0..1 scanner overlay strength. */
  setScannerLevel(v, interference = 0) {
    this.scannerFx.level = v;
    this.scannerFx.interference = interference;
  }

  applyQuality() {
    const p = this.quality.preset;
    this.smaa?.applyPreset(SMAAPreset[p.smaa]);
    this.shadowMapSize = p.shadowMapSize;
    events.emit('renderer:shadowsize', p.shadowMapSize);
    this.resize();
  }

  /** Device pixel ratio capped so the drawing buffer never exceeds ~1080p before render scale. */
  get pixelRatio() {
    const dpr = window.devicePixelRatio || 1;
    const fit1080 = Math.max(1, 1920 / Math.max(1, window.innerWidth));
    return Math.min(dpr, fit1080, 2) * this.quality.preset.renderScale;
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h);
    this.composer?.setSize(w, h);
    if (this.camera) {
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
  }

  /** Pre-compiles shaders for everything currently in the scene (avoids first-frame hitches). */
  async warmup() {
    try {
      await this.renderer.compileAsync(this.scene, this.camera);
    } catch {
      /* compileAsync is an optimisation only */
    }
  }

  render(dt) {
    this.renderer.info.reset();
    this.composer.render(dt);
  }
}
