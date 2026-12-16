# Technical overview

Plain JavaScript (ES modules) in the browser, bundled by Vite. Libraries: three.js (rendering),
Rapier (physics), postprocessing (post effects), Howler (audio) and ez-tree (procedural trees). There is no game engine.
Library versions and licences are in the root [TECH.md](../TECH.md); assets are in [CREDITS.md](../CREDITS.md).

## Architecture

```
main.js → Game (src/core/Game.js)
  ├─ Renderer + Quality   WebGLRenderer, EffectComposer (bloom, ACES, vignette, scanner pass, SMAA), presets
  ├─ Environment          fog, moon (shadow light), hemisphere fill, HDRI sky, per-scene env settings
  ├─ Physics              Rapier world; colliders from scenes; ray casts for prompts, flashlight, view-model
  ├─ Player               Rapier kinematic character controller, head bob, crouch, footsteps, landing dip
  ├─ ViewModel / Flashlight   held emitter + radio (sway, lag, wall retract), camera-rig torch with auto-dim
  ├─ SceneManager         fade, load(key, {state}), dispose; scenes: forest, facility, tunnel, reactor, epilogue
  ├─ Systems              interaction, scanner, weapon, health, dialogue, objectives, checkpoints, waves,
  │                       story director, endings, effects, pickups, self-talk
  ├─ EnemySystem          Echo, Listener, Brute, Crawler, Sleeper, Boss (variants on one Enemy base)
  ├─ AudioManager         Howler + Web Audio: music/ambience/SFX/voice buses, ducking, limiter, 3D sounds
  └─ UI                   DOM overlay (HUD, subtitles, menus, documents, frequency puzzle), F3 debug overlay
```

- **EventBus** (`src/core/EventBus.js`) decouples everything. Scenes and systems emit events
  (`mark`, `scanner:toggle`, `enemy:hit`, `boss:slam`, `dialogue:line`…). Audio, UI and the story
  director listen to them, so a new sound or story beat never edits gameplay code.
- **Data-driven content** lives in `src/data`: dialogue lines (speaker, text, voice file), documents,
  objectives (all wording in one table), encounter waves and the frequency signals.
- **Assets** come in through `AssetLoader` (GLTF with meshopt/Draco/KTX2, PBR texture sets). A
  build-time manifest lists what exists in `public/assets`, so the game never requests a missing file;
  procedural placeholders stand in for anything that is absent.
- **Checkpoints:** each scene's `getState()` and `start(state)` serialise story progress, so
  SIGNAL LOST → Retry restores the exact step.

## Scenes

| Scene | Content | Key tech |
| --- | --- | --- |
| Dead Forest | Crashed car, hood radio, road to the relay station and tower, hatch lock with Echo waves | Instanced conifers with distance LOD and a runtime impostor atlas; shader-blended asphalt with puddles; one instanced glow batch; moon shafts; haze wall; procedural rocks; weathered car shader |
| Forgotten Facility | Generator puzzle, lab with the Lost, access card, containment hall with sleepers, elevator | Sketchfab sci-fi kit merged per material, procedural kit pieces, light-cone shaders, hologram shader |
| The Deep | Mine tunnel, Resonance Cannon, ambush out of the walls (Brute) | Swept rock tunnel, timber supports, wall-emerge spawns |
| Heart of the Signal | Boss (the Listener's crystals), three node puzzles under waves, Mara's hologram, the choice | Crystal weak points, beam FX, converge sequence |
| Epilogue | Forest at dawn (ending A) or white noise (ending B), then credits | Re-lit forest |

## Systems

| System | File | Notes |
| --- | --- | --- |
| Interaction | `systems/InteractionSystem.js` | Physics ray from the eye, prompt + E, `once` entries, disabled states |
| Scanner | `systems/ScannerSystem.js`, `core/ScannerEffect.js` | Blue post pass, reveals trails, markings, Echoes through walls, objective marker |
| Weapons | `systems/WeaponSystem.js` | Emitter (6 charges, recharge), Resonance Cannon (charged beam) |
| Enemies | `enemies/*` | State machine: patrol → detect → chase → attack → stunned → dissolve; the Listener hears noise |
| Waves | `systems/WaveDirector.js` | Scripted encounter waves (hatch, grates, lab, tunnel, reactor), one attacker at a time |
| Dialogue | `systems/DialogueSystem.js` | Queue, voice clip length = subtitle length, speaker on every line |
| Objectives / Story | `systems/ObjectiveSystem.js`, `systems/StoryDirector.js` | HUD titles (the 9 mission names), beats on bridged events |
| Puzzle | `ui/FrequencyPuzzle.js` | Waveform match: frequency + gain lock, held 1 s, radio-tone feedback |
| Endings | `systems/EndingSystem.js` | Choice → sequence → epilogue → title → credits |
| Audio | `audio/AudioManager.js` | Music state machine (explore/tension/boss/finale/endings); voice ducks music −8.4 dB and ambience −6 dB; master limiter; 3D enemy sounds; AmbientLife one-shots per scene |

## Performance budgets

| Budget | Target | How it is checked |
| --- | --- | --- |
| Frame rate | 30+ FPS on Intel Iris Xe (Chrome/Edge, 1080p); we aim for ≥40 on Medium | `npm run look` measures FPS per fixed view on Medium |
| Draw calls | ≤90 per frame | `npm run look` (renderer.info); the forest views measure 61–85 after 14S |
| Triangles | ≤10k per character, ≤150k on screen | `npm run optimize` budgets; `TRIS=1 npm run look` lists the heaviest meshes |
| Textures | ≤1024 px | optimize pipeline (WebP) |
| Shadows | One shadow-casting light (moon / key) plus the flashlight | Small props are excluded from the shadow pass |

Techniques that keep it within budget: instancing (trees, grass, rocks, branches, pickups), meshes
merged per material, runtime meshopt LODs and a tree impostor atlas, glows batched into one instanced
draw, fog limits on draw distance, per-preset render scale (Low 0.66, Medium 0.7, High 1.0) and
shadow map size, and a quality preset saved in localStorage.

## Tests

All tests run the production build in headless Chromium (Playwright) and fail on any console error.
Coverage is listed in [PLAYTEST.md](PLAYTEST.md#what-the-automated-tests-cover).

## Build

`npm run build` → `dist/` with relative paths (`base: './'`), so it runs from any folder or itch.io.
Raw and external source models are excluded from the build. Zip the contents of `dist/` for itch.io.
