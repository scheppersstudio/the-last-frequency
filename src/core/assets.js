import manifest from 'virtual:asset-manifest';

/**
 * Knows which files actually exist in public/assets (generated at dev/build time by
 * the vite plugin). Nothing is fetched unless it is listed here, so the game never
 * 404s on optional assets.
 */
const files = new Set(manifest);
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
   * Looks for a PBR texture set in assets/textures, e.g. forest_ground_basecolor.webp,
   * forest_ground_normal.png, forest_ground_roughness.jpg (also _diff/_albedo/_nor/_rough).
   */
  textureSet(name) {
    const img = '\\.(png|jpe?g|webp|ktx2)$';
    const pick = (keys) => {
      const re = new RegExp(`^${name}[_-](${keys})${img}`, 'i');
      return assets.find('assets/textures', re)[0] ?? null;
    };
    const set = {
      map: pick('basecolor|base_color|albedo|diff|diffuse|color|col'),
      normalMap: pick('normal|nor_gl|nor|nrm'),
      roughnessMap: pick('roughness|rough'),
      aoMap: pick('ao|ambientocclusion|occlusion'),
    };
    return set.map || set.normalMap || set.roughnessMap ? set : null;
  },
};

function normalize(p) {
  return p.replace(/^\.?\//, '').replace(/^public\//, '');
}
