import manifest from 'virtual:asset-manifest';

/**
 * Knows which files actually exist in public/assets (generated at dev/build time by
 * the vite plugin). Nothing is fetched unless it is listed here, so the game never
 * 404s on optional assets.
 */
const files = new Set(manifest);
/** Material name -> texture folder (when they differ). */
const TEXTURE_FOLDERS = {
  forest_ground: 'ground',
  forest_path: 'ground',
  facility_wall: 'concrete',
  facility_floor: 'metal_floor',
  reactor_wall: 'metal_rust',
  reactor_floor: 'metal_floor',
};
const BASE = import.meta.env.BASE_URL; // './' in production

export const assets = {
  list: manifest,

  has(path) {
    return files.has(normalize(path));
  },

  url(path) {
    return BASE + normalize(path);
  },

  /** First existing path among candidates, or null. */
  first(...candidates) {
    for (const c of candidates.flat()) if (files.has(normalize(c))) return normalize(c);
    return null;
  },

  /** All paths in a folder matching a regex (tested against the file name). */
  find(folder, regex) {
    const prefix = normalize(folder).replace(/\/?$/, '/');
    return manifest.filter((p) => p.startsWith(prefix) && regex.test(p.slice(prefix.length)));
  },

  /**
   * Looks for a PBR texture set in assets/textures/<folder>/ (Poly Haven naming:
   * *_diff_1k.jpg, *_nor_gl_1k.jpg, *_rough_1k.jpg or *_arm_1k.jpg; also basecolor/albedo/normal...).
   * `name` is a material name; TEXTURE_FOLDERS maps it to a folder (default: same name).
   * arm = R occlusion, G roughness, B metalness.
   */
  textureSet(name) {
    const folder = TEXTURE_FOLDERS[name] ?? name;
    const img = '(_\\d+k)?\\.(png|jpe?g|webp|ktx2)$';
    const pick = (keys) => {
      const re = new RegExp(`_(${keys})${img}`, 'i');
      return assets.find(`assets/textures/${folder}`, re)[0] ?? assets.find('assets/textures', new RegExp(`^${name}[_-](${keys})${img}`, 'i'))[0] ?? null;
    };
    const set = {
      map: pick('basecolor|base_color|albedo|diff|diffuse|color|col'),
      normalMap: pick('normal|nor_gl|nor|nrm'),
      roughnessMap: pick('roughness|rough'),
      arm: pick('arm'),
      aoMap: pick('ao|ambientocclusion|occlusion'),
    };
    return set.map || set.normalMap || set.roughnessMap || set.arm ? set : null;
  },
};

function normalize(p) {
  return p.replace(/^\.?\//, '').replace(/^public\//, '');
}
