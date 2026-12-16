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

## 2026-12-16 · Session 02: forest opening

- **Goal:** Turn Scene 1 (THE DEAD FOREST) into a playable opening that meets the 60-second rule: radio speaks ≤10 s, scanner used ≤30 s, first Echo trigger ≤60 s.
- **Built:**
  - Docs: the folder map now lives in `CLAUDE.md`. README keeps a one-line pointer.
  - `src/data/dialogue.js` (5 forest lines: id, speaker, text, radio, whisper) and `src/data/signals.js` (two frequency markings, 147.3 and 88.6, for the later puzzles).
  - DialogueSystem: `play(id)` plays `assets/audio/vo/<id>.mp3` when the file exists and times the subtitle to the clip, otherwise it uses a reading-time duration. Subtitles are bottom-centre, Rajdhani with a soft shadow, and always start with the speaker in caps (`MARA:`). Radio lines resolve out of static and glitch now and then. Whispers are faint italic.
  - Objective box top-right ("CURRENT OBJECTIVE" / mission title / line) with a slide-in on update. THE CALL → DEAD AIR → THE FIRST ECHO → BELOW ZERO.
  - Opening: fade in beside the crashed car. At 3 s the radio on the hood crackles (green light flicker + static) and plays f_mara_01. Pressing E picks it up, so it becomes the held view-model, then f_elias_01, then f_mara_02 with a `[R] SCANNER` hint.
  - Scanner (R): its own post pass (blue-white tint, scanlines, chromatic offset, glitch bands, edge glow), only enabled while visible. Also a waveform panel bottom-left, ambience ducking and a static bed. It reveals a floating particle trail plus glowing footprints from the car to the cabin and 2 frequency markings (tree and boulder, logged with a toast). Beeps speed up as you face the trail. First use plays f_unknown_01.
  - Environment: procedural dead trees (gnarled trunk + forked branches, ~250 tris, 3 instanced variants, ~190 trees). Procedural bark/soil/path/plank canvas textures with bump maps. Instanced lumpy rocks, two-layer ground mist shader and a low moon behind the tower. Tripo GLBs (car, cabin, tree_dead_01..03, rock_01..02) and CC0 texture sets replace these automatically when present.
  - 25 m steel lattice comm tower (one merged mesh) with 4 blinking red aviation lights (emissive sprites + bloom, no real lights).
  - Tower trigger (z < -42) emits `echo_first_encounter`, sets THE FIRST ECHO and makes the flashlight stutter. A tall black silhouette stands under the tower and dissolves into static once the steady flashlight beam has held on it for 0.5 s. Then f_mara_03 plays and BELOW ZERO is set.
  - Cabin with a door gap, broken comms desk and floor hatch. E on the hatch fades to the facility.
  - Arrow-key look (accessibility, also lets the test steer). `game.playTime` and `game.mark()` record milestones.
  - `npm run test:opening`: Playwright plays the opening with scripted keys and checks the limits. It saves 3 screenshots.
- **Results:** radio line 3.0 s, pickup 4.2 s, scanner used 5.5 s, Echo trigger 20.5 s (in-game seconds, scripted walk without sprinting). About 90k triangles including the shadow pass and about 100 draw calls.
- **Tools/models:** Claude Code via Amazon Bedrock, Claude Opus 5.5.
- **Problems:**
  - Headless SwiftShader runs at about 2 FPS, so wall-clock timings were meaningless.
  - The first screenshots showed an invisible silhouette (fogged to the sky colour), oversized tower glows and trail particles, mist bright enough to read as snow, and subtitles overlapping the scanner panel.
  - The old smoke test walked forward, but the new spawn faces the car.
- **Fixes:**
  - The opening test uses headless Chromium on the real GPU (D3D11, ~60 FPS) and measures in-game play time. `OPENING_SWIFTSHADER=1` falls back to software rendering.
  - The silhouette ignores fog and has a dim fog glow behind it. Sprites and points are smaller, the mist is darker and the subtitle is narrower.
  - The smoke test walks backwards and checks the distance moved from the spawn.
- **Decisions:**
  - The radio light is a pre-allocated PointLight (intensity 0 when off), so it never triggers a shader recompile.
  - The scanner pass is disabled when it is off, so it costs nothing on Iris Xe.
  - The hatch works as soon as you reach it, without waiting for the BELOW ZERO objective.
  - A cabin GLB keeps the procedural colliders and hatch.
  - Sign text now names a speaker (`SIGN:`).

