import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { assets } from './assets.js';

/**
 * GLB loading with meshopt, Draco and KTX2 support, plus a cache.
 * three r187's DRACOLoader/KTX2Loader locate their decoders via import.meta.url, so Vite
 * bundles them as files; they are only fetched when a model actually uses Draco/KTX2.
 */
export class AssetLoader {
  constructor(renderer) {
    this.manager = new THREE.LoadingManager();

    this.draco = new DRACOLoader(this.manager);
    this.ktx2 = new KTX2Loader(this.manager).detectSupport(renderer);

    this.gltf = new GLTFLoader(this.manager)
      .setDRACOLoader(this.draco)
      .setKTX2Loader(this.ktx2)
      .setMeshoptDecoder(MeshoptDecoder);

    this.textureLoader = new THREE.TextureLoader(this.manager);
    this.cache = new Map();
  }

  /** Loads a GLB (cached). Returns the gltf object; clone gltf.scene if you need several. */
  loadGLB(path) {
    const url = assets.url(path);
    if (!this.cache.has(url)) {
      this.cache.set(url, this.gltf.loadAsync(url).then((gltf) => {
        gltf.scene.traverse((o) => {
          if (o.isMesh) {
            o.castShadow = true;
            o.receiveShadow = true;
          }
        });
        return gltf;
      }));
    }
    return this.cache.get(url);
  }

  /** Loads the GLB only if it exists in the manifest; otherwise resolves null. */
  async tryGLB(path) {
    if (!assets.has(path)) return null;
    try {
      return await this.loadGLB(path);
    } catch (err) {
      console.warn(`[assets] failed to load ${path}`, err);
      return null;
    }
  }

  async loadTexture(path, { srgb = false, repeat = null } = {}) {
    const url = assets.url(path);
    const tex = path.endsWith('.ktx2') ? await this.ktx2.loadAsync(url) : await this.textureLoader.loadAsync(url);
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = 4;
    if (repeat) {
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeat[0], repeat[1]);
    }
    return tex;
  }

  /**
   * Builds a MeshStandardMaterial from a texture set in assets/textures (see assets.textureSet)
   * or falls back to a flat PBR colour when no textures exist.
   */
  async pbrMaterial(name, fallback, repeat = [1, 1]) {
    const set = assets.textureSet(name);
    const mat = new THREE.MeshStandardMaterial(fallback);
    if (!set) return mat;
    const jobs = Object.entries(set)
      .filter(([, path]) => path)
      .map(async ([slot, path]) => {
        const tex = await this.loadTexture(path, { srgb: slot === 'map', repeat });
        if (slot === 'arm') Object.assign(mat, { aoMap: tex, roughnessMap: tex, metalnessMap: tex });
        else mat[slot] = tex;
      });
    await Promise.all(jobs);
    if (set.arm) mat.metalness = 1; // metalnessMap (B) is the multiplier source
    if (mat.map) mat.color.set(0xffffff);
    if (mat.roughnessMap) mat.roughness = 1;
    mat.needsUpdate = true;
    return mat;
  }

  dispose() {
    this.draco.dispose();
    this.ktx2.dispose();
  }
}
