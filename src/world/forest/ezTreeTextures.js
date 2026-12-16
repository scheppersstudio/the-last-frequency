import * as THREE from 'three';

/**
 * Stand-in for @dgreenheck/ez-tree's textures module (wired up in vite.config.js).
 * The original loads 20 bundled bark/leaf images on import; we only use ez-tree's geometry and
 * apply our own materials, so every lookup returns one shared empty texture.
 */
const blank = new THREE.Texture();

export function getBarkTexture() {
  return blank;
}

export function getLeafTexture() {
  return blank;
}
