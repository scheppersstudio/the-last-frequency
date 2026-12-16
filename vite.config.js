import { defineConfig } from 'vite';
import { readdirSync, existsSync, rmSync } from 'node:fs';
import { resolve, relative, sep } from 'node:path';

const PUBLIC_ASSETS = resolve(import.meta.dirname, 'public/assets');
/** Source model folders: optimised into public/assets/models by `npm run optimize`, never loaded or shipped. */
const SOURCE_DIRS = ['models/raw', 'models/ext'];

/** Recursively list files under public/assets as 'assets/...' paths (posix). */
function scanAssets(dir = PUBLIC_ASSETS, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = resolve(dir, entry.name);
    if (entry.isDirectory()) {
      // raw/ and ext/ hold unoptimised source models; they are never loaded at runtime.
      if (SOURCE_DIRS.some((d) => full === resolve(PUBLIC_ASSETS, d))) continue;
      scanAssets(full, out);
    } else if (!entry.name.startsWith('.')) {
      out.push('assets/' + relative(PUBLIC_ASSETS, full).split(sep).join('/'));
    }
  }
  return out.sort();
}

/**
 * Exposes `virtual:asset-manifest`, the list of files that really exist in public/assets.
 * The game only requests files listed here, so missing assets never produce 404s
 * (and placeholders are swapped for real GLBs/textures/audio as soon as files appear).
 * In dev, adding/removing an asset triggers a full reload.
 */
function assetManifest() {
  const VIRTUAL = 'virtual:asset-manifest';
  const RESOLVED = '\0' + VIRTUAL;
  return {
    name: 'tlf-asset-manifest',
    resolveId(id) {
      if (id === VIRTUAL) return RESOLVED;
    },
    load(id) {
      if (id === RESOLVED) return `export default ${JSON.stringify(scanAssets())};`;
    },
    configureServer(server) {
      server.watcher.add(PUBLIC_ASSETS);
      const onChange = (file) => {
        if (!resolve(file).startsWith(PUBLIC_ASSETS)) return;
        const mod = server.moduleGraph.getModuleById(RESOLVED);
        if (mod) server.moduleGraph.invalidateModule(mod);
        server.ws.send({ type: 'full-reload' });
      };
      server.watcher.on('add', onChange);
      server.watcher.on('unlink', onChange);
    },
    // Keep source models (raw/, ext/) and .gitkeep placeholders out of the shipped build.
    closeBundle() {
      const distAssets = resolve(import.meta.dirname, 'dist/assets');
      for (const d of SOURCE_DIRS) {
        const dir = resolve(distAssets, d);
        if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
      }
      const strip = (dir) => {
        if (!existsSync(dir)) return;
        for (const e of readdirSync(dir, { withFileTypes: true })) {
          const full = resolve(dir, e.name);
          if (e.isDirectory()) strip(full);
          else if (e.name === '.gitkeep') rmSync(full);
        }
      };
      strip(distAssets);
    },
  };
}

/**
 * Forest only: @dgreenheck/ez-tree's published build inlines ~4 MB of base64 textures and its
 * textures module loads all 20 of them on import. We only use its geometry generator, so import
 * its src/ and swap that one module for a stub (src/world/forest/ezTreeTextures.js).
 */
function ezTreeLite() {
  const EZ = resolve(import.meta.dirname, 'node_modules/@dgreenheck/ez-tree/src/lib');
  return {
    name: 'tlf-ez-tree-lite',
    enforce: 'pre',
    resolveId(id, importer) {
      if (id === '@dgreenheck/ez-tree') return resolve(EZ, 'index.js');
      if (id.startsWith('ez-tree-assets/')) return resolve(EZ, 'assets', id.slice('ez-tree-assets/'.length));
      if (id === './textures' && importer && resolve(importer).startsWith(EZ)) {
        return resolve(import.meta.dirname, 'src/world/forest/ezTreeTextures.js');
      }
    },
  };
}

export default defineConfig({
  base: './', // relative paths so dist/ runs from any folder (itch.io)
  plugins: [ezTreeLite(), assetManifest()],
  build: {
    target: 'es2022',
    assetsDir: 'bundle', // keep Vite output apart from public/assets
    chunkSizeWarningLimit: 6000, // one game chunk; rapier3d-compat inlines its WASM (~4.3 MB of it)
  },
  server: { port: 5173 },
  preview: { port: 4173 },
});
