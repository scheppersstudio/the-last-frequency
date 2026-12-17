# Tech

## Languages

- JavaScript (ES2022 modules), runs in the browser only
- HTML + CSS for the UI overlay
- No game engine. Rendering, physics and audio come from the libraries below.
- Browser Web Audio API (built in, no library) synthesises the radio crackle, scanner beeps and static, and applies the radio voice effect (band-pass + light distortion + static bed) to voice lines.
- Audio files (mp3) are AI-generated with ElevenLabs by `npm run gen:audio` (`scripts/gen-audio.mjs`, reads `ELEVENLABS_API_KEY` from `.env.local`, skips existing files). `src/audio/AudioManager.js` (Howler) plays them: music crossfades per scene/state (ducked under voice lines), per-scene ambience, 3D positional enemy sounds, heartbeat, master/music/SFX/voice sliders. `src/audio/Footsteps.js`: one step per head-bob half cycle, alternating feet, with surface detection (forest road / ground, facility concrete / metal, reactor metal). `src/audio/AmbientLife.js`: random 3D one-shots every 6–20 s plus positional loops (generator, lamps). A CLICK TO START screen unlocks the AudioContext before the main menu.
- `scripts/audio/footsteps.mjs` cuts single steps out of generated walking takes (`audio-src/`). `scripts/audio/normalize.mjs` (ffmpeg, a command-line tool, not shipped) raises quiet generated files to a usable level; `npm run test:audio` (`scripts/audio-coverage.mjs`) lists every sound request through the debug-only `window.__audioLog` (dev / `?smoke`).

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
| [@gltf-transform/cli](https://gltf-transform.dev) | 4.5.1 | MIT | `npm run optimize` (meshopt, WebP, 1024 px textures; 512 px for the big Sketchfab scenes; `OPT_RAW`/`OPT_OUT` to optimise `models/ext`; `LODS` writes `scifi_lab_lod1.glb`); since session 09 one pipeline optimises everything in `models/raw/` **and** `models/ext/` into `public/assets/models/` (skips up-to-date files; `--force` or file names to redo; `optimize-ext.mjs` is now a wrapper); raw + ext are excluded from the asset manifest and deleted from `dist/` |
| [@gltf-transform/core](https://gltf-transform.dev), [functions](https://gltf-transform.dev/functions), [extensions](https://gltf-transform.dev/extensions) | 4.5.1 | MIT | `npm run optimize`: budgeted simplify step (read/write GLB, weld, simplify) |
| [meshoptimizer](https://github.com/zeux/meshoptimizer) | 1.2.0 | MIT | Simplifier + meshopt encoder/decoder for the optimize script; at runtime builds the far LOD of instanced trees/rocks/stumps (`src/scenes/forest/lod.js`) and trims the GLB tree trunks to a triangle budget (`src/world/forest/trees.js`) |
| [Playwright](https://playwright.dev) | 1.66.0 | Apache-2.0 | `npm run test:smoke`, `test:opening`, `test:death`, `test:facility`, `test:tunnel`, `test:reactor`, `test:audio`, `test:fullrun`, `look`, `held`, `menu`, `shots`, `scripts/echo-look.mjs` (headless Chromium) |
| [qrcode](https://github.com/soldair/node-qrcode) | 1.5.x | MIT | `scripts/pitch-qr.mjs`: the pitch deck's QR codes (itch.io + GitHub), generated locally as SVG, no web service |
| Node.js | 24.x | MIT | Build tooling |

## AI tools

| Tool | Used for |
| --- | --- |
| Claude Code (Claude Opus 5.5, Claude Sonnet 5.5): through Amazon Bedrock until the team budget ran out at 21:59 on 16 Dec, then on personal Claude accounts | Code, docs, debugging. Session logs are in `ai-logs/` (`claude-kit-*` = Bedrock, `claude-personal-*` = personal); see [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) |
| Tripo | 3D models (GLB), optimised with `npm run optimize` before use |
| ElevenLabs (TTS Eleven v4 / v4 Turbo, Sound Effects v3, Music v2) | All voice lines, sound effects, ambience and music (`public/assets/audio`). Prompts in `src/audio/` |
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
| 2026-12-16 | No new libraries for session 09 (combat expansion). New in-house systems: WaveDirector, CombatFX, Pickups, Boss, Resonance Cannon; one optimize pipeline for models/raw + models/ext | dist 199 MB → 58 MB |
| 2026-12-17 | No new libraries for 11A. New in-house: `src/data/objectives.js` (all objective wording), `src/systems/StoryDirector.js` (story beats on bridged events), scanner objective marker in ObjectiveSystem, FrequencyPuzzle radio tone (Web Audio oscillator + noise, no files) | Story, objectives, easier puzzle |
| 2026-12-17 | No new libraries for 14S. New in-house: forest GlowBatch (instanced glows), moon shafts and haze wall, procedural rocks, car weathering shader, view-model wall retract; audio ducking and master limiter (Web Audio DynamicsCompressor); `scripts/audio/level.mjs` and `loudness.mjs` (ffmpeg, a command-line tool, not shipped); `test:fullrun` and `npm run held` | Overnight polish, audio mix, length check |
| 2026-12-17 | No new libraries for 12M. New in-house: `src/ui/MainMenu.js` + `menu.css` (cinematic title over the live forest via `cameraOverride`, CSS overlays, Web Audio AnalyserNode waveform and synthesized menu ticks, loading screen fed by the three.js LoadingManager); `npm run menu` (`scripts/menu-shots.mjs`) | Cinematic main menu, pause, loading |
| 2026-12-17 | `qrcode` (dev only) for the pitch-deck QR codes. New in-house: debug-only `?capture` helper (`src/core/Capture.js`: checkpoint jump + canvas MediaRecorder), `scripts/capture.mjs` (clips, ffmpeg) and `scripts/pitch-shots.mjs`; `pitch/` is plain HTML/CSS/JS, no framework | 16P web pitch deck |
| 2026-12-17 | No new libraries for N2. New in-house: NoiseSystem, Hiding, QTE, FreqPowers, `src/ui/HudExtras.js` (hitmarker, crystal markers, noise meter, QTE ring, hide overlay), enemy render interpolation, fresnel crystal shell (ShaderMaterial); dev scripts `boss-probe.mjs` (Playwright video), `stealth.mjs`, `hide-scan.mjs`, `holes.mjs` | Mentor round: stealth, hiding, QTE, boss fix |

## C1 cutscenes
No new libraries. `npm run test:cutscenes` (Playwright, headed; ffmpeg as a command-line tool, not shipped) records `reports/C1-*.mp4` and checks the camera log. `scripts/archive-stills.mjs` captures the archive-footage stills.
