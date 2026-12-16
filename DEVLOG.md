# Devlog

## 2026-12-16 · Session 00: repo setup

- **Goal:** Get the hackathon repo ready.
- **Before the event:** `GAME_DESIGN.md` was written before the hackathon as a pre-written prompt (full design plus a "HACKATHON BUILD SCOPE" section that overrides it). No game code was written in advance.
- **Built:** Session 00 set up the repo. The GitHub repo `the-last-frequency` was cloned into `Projects/` and the `ai-logs/` folder was created for session logs.
- **Tools/models:** Claude Code via Amazon Bedrock, Claude Sonnet 5.5.
- **Problems:** The step that copies `GAME_DESIGN.md` and `CLAUDE.md` from Downloads failed because the files were not there. The session stopped as instructed, so nothing was committed.
- **Fixes:** None in this session. The design scope and hard rules were carried into session 01 through the prompt.
- **Decisions:** Session log saved as `ai-logs/claude-kit-1216-00.txt`.

## 2026-12-16 · Session 01: foundation + player

- **Goal:** Vite project, rendering pipeline, first-person controller, scene system with fades, test scene, docs, smoke test, first web build.
- **Built:**
  - Vite 8 + ES modules. Dependencies: three 0.187, Rapier 0.21 (compat), postprocessing 6.39, howler, Rajdhani. Dev: gltf-transform, Playwright.
  - Rendering: ACES (in the post chain), sRGB output, FogExp2, one moonlight with a texel-snapped 36 m shadow frustum that follows the player, and a camera flashlight (F) with no shadows. Post chain: bloom, vignette, film grain and SMAA.
  - Quality Low/Med/High (render scale 0.66/0.8/1.0, shadow map 1024/1024/2048). It drops one level automatically after 3 s below 28 FPS.
  - Player: Rapier KinematicCharacterController with a fixed 60 Hz step and an interpolated camera. Walk/sprint/jump, autostep, snap to ground, gentle head bob, landing dip, and `player:footstep`/`player:land` events.
  - View-model anchor with placeholder radio and emitter that swap to `radio.glb`/`emitter.glb` as soon as those files exist. Interaction raycast checks physics occlusion and shows an `[E]` prompt.
  - Systems: objectives, subtitles/dialogue, ending stub (title card, then restart), Howler audio (manifest-driven, silent until files exist). Stubs: scanner, emitter weapon, enemy base class.
  - Scenes: forest test path (~80 m, instanced pines, test colliders, sign, gate) → facility stub (corridor + 3 rooms, terminal) → reactor stub (core + console → ending).
  - F3 debug overlay, hidden by default. `npm run optimize`, `npm run test:smoke`.
- **Tools/models:** Claude Code via Amazon Bedrock, Claude Opus 5.5.
- **Problems:**
  - `CLAUDE.md` and `GAME_DESIGN.md` are still not in the repo. A nested `the-last-frequency/ai-logs/` folder was left over from session 00.
  - three r187's Draco/KTX2 loaders resolve their decoders via `import.meta.url`, so the `public/libs` copy I first wrote was redundant. Vite 8 (Rolldown) also split chunks in a misleading way with `manualChunks`.
  - Headless Chromium renders WebGL in software (SwiftShader) at ~1–4 FPS, so it is no guide to real performance.
  - Screenshot review found the radio blown out by the flashlight and the moonlit ground reading as snow. A scripted run-through found the reactor console could not be targeted from standing height.
  - A browser 404 on an optional asset logs a console error, which would fail the smoke test.
- **Fixes:**
  - Moved the session-00 log into `ai-logs/` and removed the nested folder.
  - Used the loaders' default decoder paths and dropped `manualChunks`.
  - Moved the flashlight in front of the view-model and toned the moon down. The console is now registered as a whole group, screen included.
  - Added a Vite plugin that generates `virtual:asset-manifest`. The game only requests files that exist, so a missing asset never causes a 404.
- **Decisions:**
  - Each scene gets a fresh Rapier world.
  - The flashlight toggles intensity, not visibility, so toggling never recompiles shaders.
  - The moon light is disabled indoors, which also skips its shadow pass.
  - Tone mapping lives in the post chain so bloom works on HDR values.
  - PCFShadowMap with radius, because PCFSoft was removed in r187.
  - Auto quality drops are not saved, but manual choices are.
  - `?smoke` URL mode skips the title screen and pointer lock for tests.
  - Raw models are stripped from `dist/`.
