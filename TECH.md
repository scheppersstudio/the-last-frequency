# Tech

## Languages

- JavaScript (ES2022 modules), runs in the browser only
- HTML + CSS for the UI overlay
- No game engine. Rendering, physics and audio come from the libraries below.
- Browser Web Audio API (built in, no library) synthesises the radio crackle, scanner beeps and static.

## Runtime libraries

| Library | Version | Licence | Used for |
| --- | --- | --- | --- |
| [three](https://threejs.org) | 0.187.0 | MIT | Rendering, GLTF/Draco/KTX2 loaders, meshopt decoder, BufferGeometryUtils, SkeletonUtils (Echo GLB clones) |
| [@dimforge/rapier3d-compat](https://rapier.rs) | 0.21.0 | Apache-2.0 | Physics, KinematicCharacterController |
| [postprocessing](https://github.com/pmndrs/postprocessing) | 6.39.6 | Zlib | Bloom, ACES tone mapping, vignette, film grain, SMAA |
| [howler](https://howlerjs.com) | 2.2.4 | MIT | Audio playback |
| [@fontsource/rajdhani](https://fontsource.org/fonts/rajdhani) | 5.3.1 | OFL-1.1 | UI font (self-hosted, no CDN) |
| [@dgreenheck/ez-tree](https://github.com/dgreenheck/ez-tree) | 1.1.0 | MIT | Procedural forest trees (6 variants grown at load, instanced + runtime impostor atlas). Imported from its `src/` through the `tlf-ez-tree-lite` Vite plugin in `vite.config.js`, which swaps its eager texture module for a stub so only the pine needle card is bundled |

These ship with three (from `three/examples/jsm/libs`) and are bundled by Vite. They are
only fetched when a model needs them: Draco decoder (Apache-2.0), Basis Universal
transcoder (Apache-2.0), meshoptimizer decoder (MIT).

## Dev tools

| Tool | Version | Licence | Used for |
| --- | --- | --- | --- |
| [Vite](https://vite.dev) | 8.4.4 | MIT | Dev server + production build (`base: './'`) |
| [@gltf-transform/cli](https://gltf-transform.dev) | 4.5.1 | MIT | `npm run optimize` (meshopt, WebP, 1024 px textures; 512 px for the big Sketchfab scenes; `OPT_RAW`/`OPT_OUT` to optimise `models/ext`; `LODS` writes `scifi_lab_lod1.glb`); `node scripts/optimize-ext.mjs` optimises the forest/held-item models from `models/ext/` |
| [@gltf-transform/core](https://gltf-transform.dev), [functions](https://gltf-transform.dev/functions), [extensions](https://gltf-transform.dev/extensions) | 4.5.1 | MIT | `npm run optimize`: budgeted simplify step (read/write GLB, weld, simplify) |
| [meshoptimizer](https://github.com/zeux/meshoptimizer) | 1.2.0 | MIT | Simplifier + meshopt encoder/decoder for the optimize script; at runtime builds the far LOD of instanced trees/rocks/stumps (`src/scenes/forest/lod.js`) and trims the GLB tree trunks to a triangle budget (`src/world/forest/trees.js`) |
| [Playwright](https://playwright.dev) | 1.66.0 | Apache-2.0 | `npm run test:smoke`, `test:opening`, `test:death`, `test:facility`, `test:reactor`, `look`, `shots`, `scripts/echo-look.mjs` (headless Chromium) |
| Node.js | 24.x | MIT | Build tooling |

## AI tools

| Tool | Used for |
| --- | --- |
| Claude Code via Amazon Bedrock (Claude Opus 5.5, Claude Sonnet 5.5) | Code, docs, debugging. Session logs are in `ai-logs/` |
| Tripo | 3D models (GLB), optimised with `npm run optimize` before use |
| ElevenLabs | Voice lines and sound effects |
| ChatGPT | Concept images only. No ChatGPT output ships in the game |

## Services

- GitHub: source repository
- itch.io: hosting the web build (`builds/web-XX.zip` = contents of `dist/`)

## Changes from declaration

| Date | Change | Reason |
| --- | --- | --- |
| 2026-12-16 | None. Everything above matches the declared stack. | |
| 2026-12-16 | Added dev dependencies @gltf-transform/core, /functions, /extensions and meshoptimizer (already installed as CLI sub-dependencies, now declared directly) | The optimize script imports them for the triangle-budget simplify step |
| 2026-12-16 | No new libraries for session 06. three.js addons now also used: SkeletonUtils (Echo clones), BufferGeometryUtils (facility/Listener merges) | Echo GLB + facility level |
| 2026-12-16 | meshoptimizer moved from devDependencies to dependencies; three.js `HDRLoader` addon (part of three) used for the night sky | Runtime LOD simplify in the browser; night.hdr sky dome + PMREM environment |
| 2026-12-16 | Added @dgreenheck/ez-tree 1.1.0 (dependency) + forest-only Vite resolve plugin | Replaces the Tripo trees with procedural conifers and dead snags; the stub keeps about 4 MB of inlined textures out of the bundle |
