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

## 2026-12-16 · Session 03: combat, Echo, assets, lighting

- **Goal:** Get the real assets in, fix the lighting, and add combat, the first Echo, health, game over and checkpoints, while keeping the 60-second rule.
- **Built:**
  - Asset pipeline: `npm run optimize` now runs meshopt + 1024 px WebP, then a budgeted meshoptimizer simplify. The ratio is target ÷ current and the step is skipped when a model is already under. Targets: radio/emitter 3k, car 5k, trees 5k, rocks 2k, cabin 8k, props 4k, characters 10k (skinned never below 8k). `scripts/credits.mjs` merges `raw/ASSETS-BATCH*.md` tables into a regenerated block in CREDITS.md and keeps the batch files. On load, `src/core/normalize.js` centres every GLB on X/Z, grounds it at y=0 and scales it to real size (tree 8–12 m random, car 4.5 m, rocks 1.5/0.8 m, cabin 5 m wide, radio 0.22 m, emitter 0.3 m, Echo 2.3 m).
  - Cabin: `cabin.glb` becomes a solid exterior with one box collider, and the procedural cabin is skipped when the GLB is present. The way down is now a metal cellar hatch with a warning-stripe frame on the ground beside the cabin.
  - Lighting: fog #0d1522, hemisphere fill 1.15 (cold blue sky, near-black ground), moon 1.05 and exposure 1.3. A shared moon rim-light shader patch (`core/rim.js`) adds fresnel edges, strongest when backlit, to trees, rocks, tower, car, cabin and case. Flashlight: warm white, 35° cone, penumbra 0.6, 25 m range, brighter. Medium stays the default quality.
  - Emitter: a battered supply case at z=-30 (about 12 s of walking) holds it, with f_elias_02. The radio clips to the belt and the view-model shows it while scanning. Left mouse fires a hit-scan pulse; a visible bolt (HDR core + trail, bloom) resolves the hit on arrival. 6 charges, 0.45 s cooldown, +1 every 5 s, 2 recharge cells (+3 each). Charges HUD bottom-right, recoil kick, pre-allocated muzzle-flash light (no shadows) and blue static impact sparks (`systems/Effects.js`, one pooled draw call).
  - Health: 100 HP bar top-left. Damage gives a red edge vignette pulse, screen shake and a muffle (low-pass on Howler's master bus, which the synth sounds share now). Regenerates after 6 s without damage.
  - Echo (`enemies/Echo.js`): patrol → detect (20 m sight cone with line of sight, hears sprinting within 12 m) → chase → attack (1.8 m, 15 dmg, 1.2 s cycle) → stunned (1.5 s per hit) → dissolve (3 hits: glitch, static particles, discard-noise fade). Rapier character controller with 3-ray obstacle avoidance. The flashlight beam halves its speed. `echo.glb` is used when present, with clips mapped by name (missing ones are fine). Otherwise a procedural hunched, thin humanoid: long arms and fingers, smoke/static shader (ragged edges, scan bands, speckle, vertex glitch), smoke wisps and glowing white eyes. Nearby Echoes raise radio interference (audio + scanner noise and glitch).
  - First encounter: the tower trigger emits `echo_first_encounter` and the forest spawns the Echo there. When it dissolves: f_mara_03 → BELOW ZERO.
  - Checkpoints (`systems/CheckpointSystem.js`): saved at every scene start, every new objective and the emitter pickup. Each holds the scene state (`getState()`/`start(state)`), objectives, position and emitter state. Death fades to SIGNAL LOST (Retry / Main Menu). Pause has Resume / Restart from checkpoint / Settings / Main Menu. The main menu has New Game / Settings (volume, mouse sensitivity, quality, saved) / Credits.
  - Tests: `test:opening` plays radio → scanner → case → Echo fight (scripted shots) → hatch → facility. `test:death` covers an Echo kill → SIGNAL LOST → Retry, Esc → Restart, and a mid-encounter death that respawns the Echo. `npm run shots` saves the review views.
- **Results:** radio 3.0 s, scanner used 6.1 s, emitter 17 s, Echo trigger 22 s, Echo defeated about 28 s, hatch about 43 s (play time). About 93k triangles incl. shadows and 162 draw calls with the Echo on screen at 1080p.
- **Tools/models:** Claude Code via Amazon Bedrock, Claude Opus 5.5.
- **Problems:**
  - `git pull` brought no assets: `models/raw` is still empty and there are no ASSETS-BATCH files, so every screenshot shows the procedural fallbacks.
  - The first lighting pass rim-lit trees and rocks so strongly they read as frosted.
  - The first Echo looked like a clean mannequin.
  - The opening test was flaky: its fight loop was capped by iteration count, and it stopped 2.8 m from the case (interact range 2.6 m).
  - The death test's Echo spawned inside the car.
- **Fixes:** Rim 0.9 → 0.42. Echo: no joint knobs, deeper hunch, darker fresnel, scan bands, thicker smoke. Test: time-based fight loop, walk up to the case, case reach 2.9 m. Death test spawns the Echo behind the player. The opening test passed 4 runs in a row after the fix.
- **Decisions:**
  - The simplify step runs on the raw model before meshopt quantisation (the CLI's own error-based simplify is off). Compression has to be the last step.
  - The hit is resolved when the bolt arrives, so what you see matches what happens.
  - Enemy AI runs in the fixed 60 Hz step.
  - In `?smoke` mode, mouse clicks register without pointer lock and Esc pauses directly.
  - The cellar hatch is always used, with or without the cabin GLB.


## 2026-12-16: 04 forest assets integrated
- **Goal:** Optimise Sun's Tripo models, wire Poly Haven textures into materials, check every forest model in-game.
- **Built:** `npm run optimize` on 8 models (1.0–2.0M tris down to the budget). `assets.textureSet` now reads `textures/<folder>/*_diff|_nor_gl|_rough|_arm_1k.jpg`; ARM feeds ao/roughness/metalness. Ground, path, bark, facility wall (concrete), facility floor + reactor floor (metal_plate), facility props + reactor walls (metal_rust). `BaseScene.box` rescales UVs to metres so textures do not stretch on large boxes. `npm run shots` gained `asset-emitter`.
- **Tools/models:** Claude Code (Sonnet 5.5), gltf-transform, meshoptimizer, Playwright (D3D11).
- **Problems:** The Tripo car is modelled along X (nose at +X), but the scene assumed the nose at -Z, so the radio floated beside the car. The car collider box (1.4 m high) swallowed the radio, so the pickup prompt never appeared. Pale car paint blew out under the torch.
- **Fixes:** Car model rotated 90° in the loader (`ForestScene #buildCar`), collider split into a low body and a cabin block, car albedo ×0.3.
- **Decisions:** All fixes live in loader settings; the GLBs are untouched. Smoke and opening tests must not run at the same time (the opening test flakes under load).


## 2026-12-16: 05 look-dev + perf
- **Goal:** Get the forest to ≤90 draw calls and ≥45 FPS on Medium. Make it read like a cold, foggy, moonlit night without brightening it.
- **Built:**
  - `forest/lod.js` InstancedLOD for trees and rocks: original geometry within 12 m, a meshopt-simplified far mesh (12–15 %) out to 72 m, per-instance cone and fog culling, re-sorted every 0.12 s.
  - `mergeStatic()` merges the hatch, sign and tower footings. Small props (<0.6 m) don't cast shadows.
  - Bloom uses 5 mip levels. Medium render scale 0.8 → 0.7.
  - Look: night.hdr sky dome (20 %, cold tint, faded into fog below about 16°) plus a PMREM of that dome as the environment at 10 %. Larger moon with a soft halo, about 17° up.
  - Third mist layer, tower fog puffs and a red scatter glow that pulses with the aviation lights.
  - 700 instanced grass/weed cards (alpha-mask, wind sway) and 70 fallen branches.
  - Cabin window pane. After the radio pickup, the radio's PointLight becomes the cabin lamp, so the light count stays the same.
  - Flashlight: additive beam cone with dust motes.
  - The scanner pass is now always on and does the grade (teal shadows, warm highlights, contrast) and edge-only chromatic aberration. Scanner overlay cut to about 40 % with thin blue edges. Gentler vignette, finer grain.
  - `npm run look -- <prefix>` saves the 4 views and prints draws/tris/FPS.
- **Results (Medium, 1080p, AMD Radeon iGPU via D3D11):** draws 58/109/92/93 → 56/89/73/73 (start/mid/tower/cabin). Tris incl. shadow pass 1.86M → 134–281k. FPS 34/42/25/37 → 44–47/47–52/53–55/53–56.
- **Tools/models:** Claude Code (Opus 5.5), meshoptimizer (runtime), Playwright.
- **Problems:**
  - The real cost was 192 trees at about 5k tris, drawn in full in both the main and shadow passes (one InstancedMesh can't be culled per instance).
  - Tripo meshes are split at every UV seam, so simplify stalled at 98 %. Sloppy simplify turned trees into blocks.
  - Grass cards rendered black: canvas alpha fringes, and DoubleSide flipped the normal on back faces.
  - The HDRI's mountains showed above the horizon.
  - The far LOD sparkled from self-shadow acne.
  - `test:smoke` (SwiftShader) dropped to about 2 FPS and failed its walk check.
- **Fixes:**
  - Weld by position, then simplify with the `Permissive` flag (3.5k → 418 tris at 0.8 % error).
  - Grass uses an alpha mask plus a forced world-up normal.
  - The sky fades into fog up to 16°.
  - Far LOD meshes don't receive shadows.
  - The smoke test now uses ANGLE/D3D11 like the other tests.
- **Decisions:**
  - Fill rate, not draw calls, limits this GPU class (0.3× scale hits 60 FPS), hence the render-scale change.
  - No new lights.
  - The start view stays borderline at 44–47 FPS (car and torch close-up).

## 2026-12-16: 06 Echo model + facility
- **Goal:** Put the real Echo model in the game and make Scene 2, THE FORGOTTEN FACILITY, a playable level, within budget (≥40 FPS on Medium, ≤90 draws).
- **Built:**
  - Echo: `echo.glb` (9,999 tris after `npm run optimize`, 1.9 m). Patrol uses Shamble (Walk at 0.8× as fallback), chase Run, attack Attack, stun Hit, idle Idle with a Twitch every 4–8 s. Patrols now pause at waypoints and can follow a route. Glitch overlay is an `onBeforeCompile` patch on the GLB's own textured material: shear bands, scan lines, static, fresnel edge, hit flash and the noise dissolve. Glowing eyes are placed on the head bone from the bind-pose mesh.
  - `Echo` is now a base class (static GLB/SIZE/CFG/STATE_CLIPS plus hooks `sense` / `chasePoint` / `chaseCheck` / `extraState`). `Listener.js` extends it. Listener is blind: it hears sprinting (15 m), shots (25 m) and walking footsteps (4 m). Crouch-walking is silent. It roars, charges to the sound, hits for 40, takes 8 hits, is stunned 2 s per hit, searches, then goes back to patrol. Without `listener.glb` it uses a procedural 2.5 m eyeless hulk with membrane "ears"; rigid parts are merged (≈35 → 17 draws).
  - Player crouch (C or Ctrl): 1.5 m/s, eye height −0.6 m, quiet footsteps. Mouse wheel added to Input.
  - `ui/FrequencyPuzzle.js`, reusable for the reactor: target vs player waveform, a band dial, MHz readout, gain and match meters. A/D or the wheel tune, W/S set gain. 1.5 s inside tolerance gives SIGNAL LOCK, the `puzzle:lock` event and the `signal_lock` sound (beeps if that file is missing). E or Esc exits. The answer (147.3) comes from the forest marking.
  - `ui/DocumentReader.js` + `data/documents.js`: 4 notes, each with the author line on top; the handwritten one has its own styling. `Game.openModal()` freezes play while a terminal is open.
  - `FacilityScene`: stairwell with a ladder to the hatch → red-lit corridor (emissive strips, 3 point lights, no shadows) → generator room (generator, pipes, console, security memo) → lab (tables, racks, terminal log, tubes, the Lost hologram in a glass tube, access card) → security door with card reader and Mara's note → containment hall (10 tubes, the Listener) → elevator → reactor. Textures: concrete, metal_floor, metal_rust (normal + ARM). Dressing: warning signs, cable bundles, hanging cables, rubble, papers, puddles. Static boxes are merged per material; repeated GLBs are instanced. Power-on makes the panels stutter on, opens the lab and spawns 2 corridor Echoes. Checkpoint state covers power, docs, card, door and kills. The scanner guides to the next door.
  - Dialogue fa_mara_04, fa_elias_03, lost_01, fa_unknown_02, fa_mara_05. Objectives BELOW ZERO → PROJECT LULLABY → THE LOST → HER VOICE → THE HEART.
  - Tests: `test:facility` plays the level with keys and mouse only and tunes the puzzle by reading the readout and the match meter. `look -- <prefix> facility` captures facility views. `scripts/echo-look.mjs` shoots one screenshot per Echo state. `scripts/inspect.mjs` dumps GLB info.
- **Results (Medium, 1080p, AMD iGPU):** corridor 60 draws / 107k tris / 59 FPS · generator 53 / 91k / 56 · lab 62 / 102k / 45 · hall 60 / 81k / 56.
- **Tools/models:** Claude Code (Opus 5.5), Tripo GLBs (batch 2 + creatures), gltf-transform/meshoptimizer, Playwright.
- **Problems:**
  - The Echo rendered as a collapsed sliver. Tripo clips animate `BoneRoot.scale` to 0.01 with translations in cm, but only 39 of 78 bones have translation tracks.
  - The model faces +X.
  - Its pale texture read as a mannequin.
  - The console prompt was blocked by its own box collider.
  - A doc on the lab table was hidden by the table's collider, which reaches up to the equipment height.
  - Class names are minified in the build, so the test's enemy check failed.
  - Python edits on Windows read files as cp1252.
- **Fixes:**
  - `fixClipUnits()` drops the constant root-scale track and rescales the descendant position tracks.
  - `MODEL_YAW = −π/2`.
  - The material is tinted cold and dark under the overlay.
  - Interactables can ignore their own collider (`ignore`).
  - Table colliders stop at 0.75 m, and doc/card heights come from a downward raycast.
  - Enemies have `kind`.
  - Python runs with `PYTHONUTF8=1`.
- **Decisions:**
  - The Lost tube is procedural glass so the hologram shows through.
  - The security door moves the story on even if the note was skipped.
  - C is the safe crouch key (Ctrl+W closes the tab).
  - Flashlight 70 indoors.
  - Reactor stub unchanged.

## 2026-12-16: 07 forest realism pass

- **Goal:** move the forest closer to the "Dead Forest" reference: a narrow road corridor, dense dark conifers, wet ground, an overcast moon sky, the tower and cabin readable from the spawn. Keep ≥40 FPS on Medium and ≤90 draws. Forest files only (the facility is being built in parallel).
- **Built (src/world/forest/):**
  - `layout.js`: road path, height field (road crown, ditches, rolling rise, clearing) and POIs every 10–15 m.
  - `terrain.js`: road-aligned terrain plus an asphalt ribbon (Poly Haven PBR) with crumbling edges, moss, centre line and sky-reflecting puddles.
  - `trees.js` (ez-tree):
    - 6 variants (4 conifers, 2 dead), ~25 % dead.
    - Real geometry within 22 m; beyond that, crossed-card impostors from a runtime 1024² atlas.
    - Card shadows only within 30 m. Per-instance view-cone culling.
  - `scatter.js`: grid-hashed placement with sightlines to the tower and the cabin window.
  - `vegetation.js`: instanced grass, ferns, dead bushes, leaf litter, logs and stumps (with wind sway).
  - `props.js`: roadblock with a burnt flare, backpack, stump radio, road sign, fence, and the tower with Points lights.
  - `sky.js`: fbm clouds with the moon through thin cloud, stars only in gaps; baked to PMREM for wet reflections.
  - `particles.js`: dust/ash and falling leaves.
  - Car: crashed half off the road, wet rust, a flickering headlight beam on the radio.
- **Results (Medium, 1080p, AMD iGPU, D3D11):**

  | View | Draws (before → after) | Tris (before → after) | FPS (before → after) |
  | --- | --- | --- | --- |
  | start | 56 → 85 | 187k → 191k | 46 → 50–55 |
  | car | new → 58 | new → 165k | new → 58 |
  | mid | 89 → 79 | 281k → 198k | 60 → 59 |
  | tower | 73 → 72 | 218k → 146k | 60 → 60 |
  | cabin | 74 → 76 | 134k → 127k | 58 → 60 |

- **Tools/models:** Claude Code (Opus 5.5), Poly Haven API, ez-tree, Playwright (`npm run look`, new "car" view).
- **Problems:**
  - ez-tree's published build inlines about 4 MB of textures.
  - Terrain and road had downward normals (winding), so the ground was culled.
  - The start view rose to 141 draws.
  - The crash tree blocked the tower view, and later the walking route.
  - The fallen tree read as a pale pole.
  - Needles were neon under the torch.
- **Fixes:**
  - A Vite plugin imports ez-tree's `src` with a texture stub.
  - Fixed the index winding.
  - Merged and colour-baked props; tower lights as one Points draw; far-prop culling past 46 m.
  - Moved the crash tree; the fallen tree now slopes down to the shoulder.
  - Desaturated the needle tint.
- **Decisions:**
  - Tripo rocks kept (darker); Tripo trees no longer used in the forest.
  - Shadow softness and bias are set only while the forest is active and restored on dispose.
  - `public/assets/models/ext/` not committed (teammate's).

## 2026-12-16: 08 facility upgrade + reactor finale + endings

- **Goal:** replace the blob-looking facility walls/tables with the free Sketchfab models, build Scene 3 (THE HEART OF THE SIGNAL) as a real finale, and add both endings, the choice screen and the credits roll.
- **Built:**
  - `optimize.mjs`: per-file triangle budgets for the ext models, 512 px textures for the big scenes, a `LODS` step (`scifi_lab_lod1.glb`), `OPT_RAW`/`OPT_OUT` to read `models/ext`.
  - Facility (`FacilityScene.js`, `facility/models.js`): main corridor is two 12.3 m instanced Sci-Fi Corridor tubes (mirrored walls, red emergency strips until power, white after) joined by junctions and bulkheads; the Sketchfab lab replaces the Tripo tables/terminal (furniture colliders from the model's own boxes, dark albedo, flickering screens, glass removed). Lab renders only from its door (LOD1) or inside (full); the tube is hidden while inside. Dust motes, debris, cables. Kept Tripo generator, freq_console, door_security, containment_tube, server_rack, pipes. `scene.nav` now holds the test waypoints.
  - Reactor (`ReactorScene.js`, `reactor/fx.js`): 30 m round chamber, pit with bridge and core platform, `reactor_core_ext` centrepiece with an animated energy shader, halo, 3 rotating rings, bloom; hanging machinery, cables, red beacons, gantries, holographic memory fragments (each names its speaker). Three node consoles (A 88.6 / B 147.3 / C 61.2 from doc_05), each opens the FrequencyPuzzle live; Echo waves (max 2 alive, 6 total); the puzzle suspends (dial kept) when an Echo is within 3 m. Each tuned node fires a beam into the core; after three the barrier drops and Mara's hologram (girl silhouette, no mara.glb yet) speaks r_mara_08.
  - Endings (`EndingSystem.js`, `EpilogueScene.js`, UI): two-card choice screen (mouse or A/B), A = core stabilises → forest at dawn, radio on the hood, endA_mara, radio goes silent; B = core shatters, released figures rise, rumble, endB_mara, white noise. Then title card, credits roll (models from `src/data/credits.js`), main menu. Space/Esc/Enter skips. New `cinematic` game state + `cameraOverride`.
  - Dialogue r_mara_06/07/08, r_elias_04, r_unknown_03, endA_mara, endB_mara (speaker always shown).
  - `test:reactor` (`scripts/reactor.mjs`, helpers in `scripts/lib/drive.mjs`): tunes the three nodes by reading the screen, fights the waves, picks A by key, follows the ending to the menu, restarts from the checkpoint and picks B by mouse.
- **Results (Medium, 1080p, `npm run look`):** facility corridor 66 draws / 85k tris, generator 64 / 103k, junction 67 / 104k, lab 81 / 132k, lab door 90 / 139k, hall 61 / 81k. Reactor entrance 73 / 105k, nodes 73 / 105k, ring 74 / 105k, heart 70 / 100k. FPS 35–56 in the facility and 39–49 in the reactor across runs; a separate dev server and Chrome were running on the machine, so FPS was noisy.
- **Tools/models:** Claude Code (Opus 5.5), gltf-transform + meshoptimizer, Playwright. Models: Sci-Fi Corridor - Revisited 2019 (mesh-masters), Sci-fi lab (a_wilczek), SciFi Reactor Core (iedalton), all CC BY 4.0; Tripo control_panel, machinery_hanging, cable_bundle.
- **Problems:** quantised meshopt geometry clamps baked transforms; lab 100 draws / 166k tris at first; dust drawn as blobs; the terminal prompt hit the stand's thin pole; node beams too thin, barrier too bright, Mara inside the light column; choice prompt out of reach from the bridge; epilogue car floating; MAIN MENU button over the credits roll.
- **Fixes:** per-instance matrices (never baked) + flipped-winding mirrored geometry; dropped glass meshes, zone visibility, tube hidden inside the lab, one room light that moves; smaller points; prompt at the top of the stand; wider/brighter beams, dimmer barrier, column only above the core; nav ends on the platform and prompt range 3.6 m; car settled 0.16 m; button pinned bottom-right.
- **Decisions:** the lab LOD1 stops at 29.7k tris (simplifier limit) and the core at 20k, both inside the 150k on-screen budget. The puzzle "pause" closes the terminal and keeps the dial position, so the player can fight. `public/assets/models/ext/` (raw, ~160 MB) still ships in `dist/` because the teammate uses it; it can be excluded once the forest models are optimised.
- **Tests:** smoke, opening, death, facility and the new reactor test pass when run one at a time. `smoke.mjs` now waits for the `playing` state instead of a fixed 4 s: the forest took longer than that to build on this machine, and HEAD failed the same way.

## 2026-12-16: 07b free models in forest + held items
- **Goal:** replace the forest's trees, car, cabin and tower with the free Sketchfab models (CC BY 4.0) in `ext/`, add stumps and fallen spruces, and use real GLBs for the held radio, emitter and flashlight. Only forest, view-model, credits and docs files were touched; facility, reactor and enemy files belong to the teammate.
- **Built:**
  - `scripts/optimize-ext.mjs` runs `ext/*.glb` through gltf-transform (meshopt, WebP ≤1024). It simplifies only above a per-file triangle cap (trees ≤30k). For trees it folds every primitive onto one alpha and one opaque material and prunes unused textures (conifer 2.8 MB → 0.66 MB).
  - Trees:
    - 5 GLB variants: conifer_01, spruce_01 and pine_01, plus dead_tree_01 and dead_pine_01 (about 25% dead trees).
    - Bark is simplified at runtime to 1.6–2.2k tris. Leaves share the needle material.
    - Same instanced near pass and 8-slot impostor atlas as before.
    - The ez-tree procedural trees are now only filler past 23 m in the fog. Conifer crowns are swapped to spruce next to the road.
  - Car (`car_cadillac`): crashed half off the road with the flickering headlight. Its two lower colliders lean outward so the character controller can't jam against them.
  - Cabin (`cabin_wood`): the window glow is placed by a raycast.
  - Tower: 4 red aviation lights. alphaTest on the lattice keeps it visible at distance.
  - Ground detail: 12 stump_01 and 7 fallen_spruce, drawn with InstancedLOD. `trimGround` drops the base plates baked into the models.
  - Held items:
    - `radio_prc152`: faint orange greyscale-tinted screen.
    - `gun_emitter`: blue glow on its coil panels, plus halo sprites.
    - `flashlight`: held bottom-left while the torch is on, with a lens flare.
    - All three get a dim view-space fill and rim light added by an `onBeforeCompile` patch.
  - Credits: all 13 models are in the CREDITS.md table and in `src/data/credits.js`, which feeds the in-game Credits screen (title, author, CC BY 4.0). The model list is laid out in two columns.
- **Tools/models:** Claude Code (Opus 5.5), gltf-transform CLI and meshoptimizer, Playwright (`npm run look`, `test:smoke`, `test:opening`). Sketchfab models are listed in CREDITS.md. scifi_lab, scifi_corridor and reactor_core_ext were not used.
- **Problems:**
  - Quantised GLB positions overflowed when world matrices were baked.
  - Triangles doubled to 450k.
  - The start view went over 90 draws.
  - The PRC-152 screen glowed green.
  - The player stuck on the car: the Rapier KCC jams in the acute crease between a vertical box and ground that slopes toward it.
  - test:smoke failed once; time-to-playing varied 1.7–6.7 s with machine load.
- **Fixes:**
  - `floatGeometry` de-quantises positions before baking.
  - Runtime bark budgets, and the emitter cut to 9k tris.
  - Draw calls: car, cabin and held items merged per material; the case-clone halos and procedural logs removed; far stump shadows off.
  - The radio screen uses a greyscale emissive map, and the screen light spill is amber.
  - The car colliders lean outward.
  - Profiling showed the forest build takes about 0.3 s. Tree textures were pruned offline anyway.
- **Decisions:** the GLB is always preferred, with the old Tripo/procedural model as fallback if a file is missing; ext models are credited per file.
- **Results** (`npm run look`, Medium):

  | view | draws | tris | FPS |
  | --- | --- | --- | --- |
  | start | 85 → 86 | 191k → 259k | 50 → 47 |
  | car | 58 → 62 | 165k → 250k | 58 → 56 |
  | mid | 79 → 83 | 198k → 323k | 59 → 55 |
  | tower | 72 → 76 | 146k → 212k | 60 → 60 |
  | cabin | 76 → 70 | 127k → 190k | 60 → 56 |

  Triangle counts include the shadow pass. build, `test:smoke` (87 draws, no console errors) and `test:opening` pass.

## 2026-12-16: A1 audio (ElevenLabs voices, SFX, ambience, music + AudioManager)
- **Goal:** replace the procedural-only sound with real audio: 35 voice lines, SFX, ambience, music, all wired through the events bus.
- **Built:**
  - `scripts/gen-audio.mjs` (`npm run gen:audio`) generates every file from `src/audio/voices.js` + `sounds.js` + `dialogue.js`, skips files that exist, and prints the credits spent. 132 mp3 in `public/assets/audio/{vo,sfx,amb,music}` (7.7 MB).
  - `src/audio/AudioManager.js` (extends AudioSystem, Howler): music crossfades (menu, explore per scene, combat when an enemy is detect/chase/attack, finale while the reactor waves run, boss, ending A/B), ambience per scene, 3D positional enemy sounds (alert, step, strike, dissolve, breathing loops), footsteps by surface, low-health heartbeat, hurt/death stings, marks → pickups, doors, power, elevator, nodes, core. `src/audio/VoiceClip.js` plays voice lines through Web Audio: radio effect in code for `radio:true` lines (band-pass, light distortion, static bed, squelch), UNKNOWN layered with 2 detuned copies, subtitle timing from the clip length.
  - `src/systems/SelfTalk.js` + 15 Elias lines (`st_*` in dialogue.js; `st_tunnel` and `st_boss` wait for the `tunnel:enter` / `boss:intro` events). The two ad-hoc lines (backpack, game over) got ids.
  - Settings: master / music / SFX / voice sliders (saved). New one-line emits: `mark`, `game:new`, `game:title`, `game:over`, `enemy:state`, `enemy:strike`, `viewmodel:equip`. Planned-feature sounds (boss, cannon, ground spawn, Brute, Crawler, Sleepers, tunnel) have files and event handlers: see the comment above `PLANNED` in AudioManager.
- **Tools / models:** ElevenLabs API (TTS Eleven v4 for 8 hero lines, v4 Turbo for the rest; Sound Effects `eleven_text_to_sound_v3`; Music `music_v2`). Voices: Karla (MARA), Miles Reed (ELIAS), Tony Smyles (UNKNOWN), Blondie (THE LOST).
- **Problems:** the first key was the old free account and a preset shell variable overrode `.env.local` (the script now reads the file itself); the new key lacks `voices_write`, so library voices could not be added, but TTS accepts them directly; two lines failed once with a 409 "already_running" on the first call to a new voice and passed on re-run.
- **Decisions:** keep beeps, static bursts, interference and UI ticks procedural (0 credits) and layer samples over them; radio effect in code; tags checked by transcription (not read aloud); mp3 64 kbps for SFX/voice, 128 for music.
- **Credits:** used 7,179 of 131,000 (123,821 left; the plan had estimated about 25,000, music was cheaper than the 50 cr/s guess).
- **Checks:** `npm run build`, `test:smoke`, `test:opening` pass; `scripts/audio/audio-check.mjs` (headless) shows music, ambience, decoded radio clip and surfaces loaded.

## 2026-12-16: 10 forest clarity (radio, flashlight, crate, relay station)
- **Note:** at 21:59 the team's Bedrock budget ran out; from this session on we use a personal Claude account (logs named `claude-personal-…`).
- **Goal:** fix forest playtest problems: floating held items, radio unreadable at spawn, Mara speaking before pickup, flashlight burning out close surfaces, the supply case, and a cabin that did not read as a destination. Scope: forest files, view-model, flashlight, forest prompts only (combat work runs in parallel on another PC).
- **Built:**
  - `Flashlight.js`: no visible model; SpotLight on a small camera rig that lags the turn rate (sway). Physically based falloff (decay 2, 130 cd), and auto-dim: two physics rays 5×/s (beam centre + lower cone) keep about 4 lux on the surface hit inside ~6 m. Visible cone fades with the dim.
  - `ViewModel.js`: radio in the left hand, raised from the bottom-left with a short ease/tilt only while something asks for it (`holdRadio('scan' | 'call')`), lowered after. Once taken, the emitter stays in the right hand: a non-instant `equip('radio')` no longer lowers it, so WeaponSystem needed no change. Flashlight GLB no longer loaded.
  - Hood radio: real size (~0.27 m with antenna), standing on the hood corner nearest the spawn, screen turned to the player. The amber screen pulses, with a small glow sprite, and the pooled PointLight sits in front of it as amber spill. Pickup box hugs the radio; the spawn crosshair sits just under it, so `[E] Pick up radio` only shows when it is in view.
  - `forest/hoodRadio.js`: 3D Web Audio source on the hood (PannerNode, shared context). It plays a flickering crackle bed, static bursts, and a broken "...Dad?..." (the first 0.85 s of `f_mara_01`, band-passed, clipped and gated), repeated every 14–18 s. The first fragment marks `radio_line` (3.0 s). Her full line now plays after pickup, through the raised held radio, then ELIAS / MARA as before.
  - Crate: Poly Haven "Old Military Crate" (CC0), with the emitter lying on the lid, a small blue glow, and a soft cool highlight that fades in within 3.2 m. The procedural case stays as a fallback.
  - `forest/relay.js`: Relay Station 7 dressing on the cabin: roof lattice mast with cross-arms, a whip antenna and a blinking red tip, plus a dish aimed at the comm tower and guy wires. It adds a generator on skids with cables to the wall, a hanging lamp over the door (the pooled light moves there after pickup), a chain-link fence with a DANGER HIGH VOLTAGE sign, and a station plate. Everything is merged per material (about 7 draws).
  - `look.mjs` adds `sign` and `crate` views.
- **Tools/models:** Claude Code (Opus 5.5, personal account), Poly Haven API, gltf-transform + `optimize-ext.mjs` (crate 10.5k → 4k tris, 301 KB), Playwright (look, smoke, opening, a temporary probe script for close-ups).
- **Problems:**
  - SpotLight defaults to position (0, 1, 0), so the light first sat 1 m above the head: a vertical shaft over the car.
  - The radio screen is on +Z, so it first faced away from the player.
  - The window raycast passes through the glass, so the cabin "front" landed on the back wall, and the lamp and plate ended up inside.
  - The held radio sat in front of the light (blown white).
  - `g.physics` is null during scene swaps and crashed the probe.
  - optimize with `OPT_RAW` rewrote the CREDITS batch section (reverted; `optimize-ext.mjs` is the right tool).
- **Fixes:** the light is positioned explicitly. The radio yaw uses +Z. The front wall is found by a raycast on solid planks. The rig moved ahead of the held items. The probe is guarded with try/catch.
- **Decisions:** the radio also comes up for the call right after pickup (her line plays "through the held radio"), then goes down. The scanner can now be used with the gun out (two hands).
- **Results** (`npm run look`, Medium, after): start 83 draws 60 FPS, car 61/60, sign 81/60, crate 87/60, mid 80/60, tower 85/60, cabin 79/60 (all at the vsync cap; before: 86/46, 62/52, n/a, n/a, 83/50, 76/58, 70/52). `test:smoke` and `test:opening` pass (radio 3.0 s, scanner 4.5 s, Echo 23.5 s).

## 2026-12-16: A2 audio fixes (start screen, footsteps, full coverage, ambience)
- **Goal:** fix three playtest bugs (no footsteps, no menu music, a silent world), measure what plays, and fill every gap. Scope: `src/audio/*`, audio assets, `gen-audio`, the start/menu screen; other files only got one-line emits (combat work runs in parallel on another PC).
- **Built:**
  - `src/audio/AudioLog.js`: debug-only `window.__audioLog` (dev / `?smoke`). It records every sound request with played / why not (missing file, locked context, volume 0), taps `events.emit` to see which events made sound, and feeds `npm run test:audio` (`scripts/audio-coverage.mjs`, scripted opening → forest → facility → reactor → menu, plus a CLICK TO START check). Report: `reports/A2-audio-coverage.md`.
  - CLICK TO START screen before the main menu (`UI.showStart`, one line in `Game.init`). The click resumes the shared AudioContext, then the menu music starts. Music stays silent behind the gate. When the tab is hidden the context is suspended; on visible / focus it resumes, and music restarts if it was stopped. `Howler.autoSuspend` is off so the procedural loops keep running.
  - `src/audio/Footsteps.js`: steps by distance walked (0.72 m walk, 0.95 m sprint, 0.55 m crouch, which is also quieter) instead of the head-bob phase. Surface detection: forest road → asphalt (new samples), forest ground → dirt/leaves, facility → concrete, or metal on the scene's metal materials (lift, plates), reactor → metal. It never picks the same variant twice in a row, with ±8 % pitch and ±12 % gain. Jump and the new landing sample play on their events.
  - `src/audio/AmbientLife.js`: 3D one-shots around the player every 6–20 s, held back during voice lines, modals and combat (the reactor is allowed during waves). Forest: owl, distant howl, branch snap, leaves, wind gust, tower creak and static (at the tower), far thunder. Facility: drips, vent shifts, far metal bangs, light buzz, far alarm. Reactor: energy crackle, deep pulse. Positional loops: the relay-station generator and its door lamp (from a new `audio:anchors` emit in ForestScene), and buzz on the two nearest facility lights.
  - Silent events now sound: objective chime, Echo hit static, the first Echo's ground emerge, scanner unlocked, Echo defeated (radio squelch), and pause (world muffled + tick). Frequency-puzzle dial ticks are added, and `signal_lock` (asked for, never generated) is aliased to `puzzle_solved`.
  - Mix: music ducks to 50 % under any voice line (350 ms down, 1.4 s back); per-track music trims (the facility, tension, finale and boss tracks were 6–12 dB hotter than forest); menu music raised (0.55 → 0.8); Echo murmur loop lowered after levelling.
- **Tools / models:** Claude Code (Opus 5.5, personal account), ElevenLabs Sound Effects v3 via `npm run gen:audio` (23 new prompts in `sounds.js`), ffmpeg (`scripts/audio/normalize.mjs`), Playwright.
- **Problems:**
  - The log showed footsteps *were* requested every step. The files peaked at -20..-32 dBFS and played at 0.4 gain, so they came out at about -35 dB, under the music.
  - The ambience beds sat at -38..-52 dB mean, and Mara's radio lines were 15–19 dB under everyone else's.
  - The menu music was blocked by autoplay until the NEW GAME click, which is also the moment the menu music fades out.
  - `metalness` could not be used for surface detection (every textured PBR material has metalness 1).
  - Headless Chromium does not enforce the autoplay block, so the gate check only proves the screen → menu → running-context flow.
- **Fixes:**
  - `normalize.mjs` (idempotent): SFX peaking below -12 dBFS go to a -2 dBFS peak (max +24 dB); ambience to -30 dB mean; voice lines below -26 dB to -23 dB mean. That changed 49 + 17 + 16 files.
  - Facility metal is detected by material identity (`scene.mats.rust / dark / steel`).
- **Decisions:** stride 0.72 m rather than 0.7 m (walk speed is 3.2 m/s, so it is already about 4.4 steps/s). The head-bob `player:footstep` event stays for gameplay listeners but no longer makes sound. Planned-feature sounds (boss, Brute, Crawler, cannon, tunnel) stay unplayed until their code lands.
- **Coverage** (`npm run test:audio`, before → after): distinct sounds played 52 → 84; non-planned manifest sounds never played 32 → 20 (the rest are wired, but outside the run: Listener alert, endings, reactor nodes); events with no sound 7 → 0; failed requests 0 → 0.
- **Credits:** 689 ElevenLabs credits (7,956 of 131,000 used, 123,044 left).
- **Checks:** `npm run build`, `test:smoke`, `test:opening` pass (radio, scanner and Echo times unchanged).

## 2026-12-16: A2b footsteps that sound like walking
- **Goal:** playtest: steps did not sound like walking (soft, smeared, no rhythm). The ask: crisp "tak tak" steps.
- **Built:** four ElevenLabs walking takes (one person, eight heel-toe steps on asphalt / concrete / steel grate / packed dirt; folder `src` → `audio-src/`, not shipped). `scripts/audio/footsteps.mjs` finds every heel strike (onset detection on a 5 ms envelope) and cuts six steps per surface: 6 ms pre-roll, 0.24–0.30 s, 2 ms fade in, cosine fade out, 70 Hz high-pass, each levelled to -1.5 dBFS. Attack is now 7–12 ms to peak. Steps are timed to the head bob again (`player:footstep`: 1.05 m walk / 1.45 m sprint, about 3 steps/s, landing with the camera dip). Feet alternate: left slightly lower in pitch and panned left, right higher and panned right, with ±3 % pitch and ±8 % gain jitter.
- **Tools:** ElevenLabs Sound Effects v3 (`npm run gen:audio -- --kind src`; `gen-audio.mjs` gained the `src` folder), ffmpeg, Claude Code.
- **Problems:** the dirt take has soft crunchy attacks, so only 2 steps passed the 30 % onset threshold (16 % for dirt finds 9). A one-gain-per-surface level left a 13 dB spread between steps, which sounded like limping; each step is now levelled on its own. `test:audio report` hung (browser left open), fixed.
- **Decisions:** the bob-synced stride (1.05 m) replaces the 0.72 m distance stride from A2. At 3.2 m/s that one sounded like jogging.
- **Checks:** `npm run build`, `test:smoke`, `test:opening` pass. `test:audio` shows steps on asphalt, dirt, concrete and metal.
## 2026-12-16: 09 combat expansion (ground spawns, THE DEEP, Resonance Cannon, boss)
- **Goal:** about 12–15 minutes of play with real fights. The Echoes crawl up out of the ground to guard the way down.
- **Built:**
  - **Build size:** one `npm run optimize` for models/raw + models/ext → `public/assets/models` (`optimize-ext.mjs` is now a wrapper). Raw and ext are excluded from the manifest and deleted from `dist/`. dist went from 199 MB to 58 MB (models 169 → 17 MB; audio 7.7, textures 18, hdri 6.6).
  - **Spawns + waves:** `WaveDirector` with data in `src/data/encounters.js` (waves, maxAlive, gap, spawn points, zone/mark triggers). `CombatFX` adds rise-from-ground/wall emergence, dirt + blue static, a crack decal and shockwave rings. Corpses dissolve and are removed.
  - **Variants** (`enemies/variants.js`, same echo.glb):
    - Brute: ×1.3, darker, 6 hits, 25 dmg.
    - Crawler: ×0.9, hunched Shamble, fast, 2 hits.
    - Sleeper: sleeps in a containment tube with a stasis-field shell; noise wakes it, max 3; crouching is silent.
    - One Echo attacks at a time; the others hold just out of reach.
  - **Encounters:**
    - Forest hatch lock (`HatchLock.js`, the one hook in ForestScene): scanner label 88.6, live puzzle, 2 waves (3, then 2 + a Brute); the puzzle pauses within 3 m.
    - Facility: 3 Echoes out of the corridor grates after power, a lab ambush on taking the card, sleepers replace the Listener in the containment hall.
    - THE DEEP (`TunnelScene.js`): 60 m mine tunnel, armory with the cannon and doc_06, a 5-Echo wall ambush incl. a Brute, then the reactor door.
  - **Resonance Cannon:** slot 2 or the wheel. Hold LMB 1 s then release to fire; 5/8 cells; one-shots Echo/Crawler, two-shots a Brute. HUD lists both weapons plus a charge bar. Emitter recharge drops to 1.2 s while an encounter runs. Procedural held model is a placeholder.
  - **Boss:** THE LISTENER (`Boss.js`, procedural 4 m; no listener.glb) has an HP bar, hunts by sound and has 3 crystal weak points.
    - Phase 1: slam (35 dmg) + a shockwave ring to jump.
    - Phase 2: roar, red alarm, 2 waves of 3.
    - Phase 3: charges and double rings.
    - Ammo/med crates respawn; there is a checkpoint at the start. On death it dissolves, then the nodes (1 small wave), Mara and the endings.
  - **Pickups:** instanced health and cannon cells (2–3 per section).
  - **Audio events:** all 15 requested events emitted, plus the bus events the AudioManager already listens to. New subtitle lines without VO yet: f_elias_lock, f_mara_guard, fa_elias_grates, fa_elias_ambush, fa_mara_sleep, t_mara_09, t_elias_cannon, t_unknown_04, r_unknown_boss, r_mara_boss, r_elias_boss.
- **Tools / models:** Claude Code. Poly Haven Rock Face 03 (CC0, 1k). No gun_cannon.glb or listener.glb existed, so both are procedural.
- **Problems → fixes:**
  - The boss's `phase` collided with Echo's gait phase (renamed to `fight`).
  - The boss view had 103 draws; fixed with instanced pickups and crystals, merged boss parts and hidden reactor cells.
  - Boss, sleepers and cannon were unreadable in screenshots; fixed with a rim shader, stasis shells and toned-down materials.
  - The test bot died to 3 simultaneous swings; fixed with the attack token, quicker combat recharge, and a driver "mouse flick" for big turns.
  - Sleeper had no KIND.
- **Tests:** `scripts/lib/drive.mjs` now fights every kind and uses the cannon. Updates:
  - test:opening: hatch tune + 2 waves.
  - test:facility: grates, lab ambush, sleepers crouch path.
  - test:tunnel: new.
  - test:reactor: boss with `?smoke&dmg=3`, then nodes + both endings.
  - All six pass when run one at a time.
- **Look (Medium):**

  | View | Draws | Tris | FPS |
  | --- | --- | --- | --- |
  | tunnel arrive | 51 | 21k | 60 |
  | tunnel armory | 43 | 21k | 60 |
  | tunnel ambush | 56 | 50k | 56 |
  | tunnel door | 45 | 49k | 60 |
  | boss | 77 | 108k | 54 |
  | sleepers hall | 45 | 107k | 60 |
  | forest smoke | 85 | — | — |
- **Merge:** rebased onto the teammate's session 10 (new ViewModel: radio in the left hand, gun stays out). ViewModel is untouched. WeaponSystem shows/hides the cannon slot itself and no longer swaps to the radio while scanning. Their `military_crate` cap moved into the unified optimize.mjs. All six tests were re-run after the merge and pass. Then rebased onto A2 audio: `scripts/audio-coverage.mjs` now tunes the hatch lock and goes through the tunnel. `test:audio` passes; its only misses are the new lines without VO.

## 2026-12-17: 11A story, objectives, puzzle
- **Goal:** make the "why" of the story clear over 12–15 min, give every objective a clear action line, make the frequency puzzle solvable in under 15 s, and voice every subtitle line.
- **Built:**
  - `docs/STORY.md`: beat sheet Forest → Facility → The Deep → The Heart → choice → endings. Each beat lists its trigger, its lines and the hooks for the combat teammate.
  - Dialogue: 15 new lines, all with a speaker. They cover Mara's key line after the hatch fight, Elias reactions, tunnel lines, the Listener warning, a mid-boss line and three number hints. Three new or updated documents: doc_06 (session 09 text extended), doc_07 and doc_08 (Kessler logs, Project Lullaby).
  - `src/data/objectives.js`: every objective (id, title, action line, target). ObjectiveSystem resolves wording from it. Ids that are set more than once (`below-zero`, `the-deep`) pick their step from the scene's text. HER VOICE text follows the marks. Setting the same step again does not chime.
  - Scanner marker: a diamond and the distance to `scene.objectiveTarget(id)`, pinned to the screen edge when the target is off-screen. Forest targets are done. Facility, tunnel and reactor targets are listed for the teammate.
  - `StoryDirector`: plays story beats once per run, on `story:*` events that are bridged from events the scenes already fire (`mark hatch_waves_clear`, `power`, `lost`, `tunnel:enter`, `cannon:equip`, doc_06 read, `boss:intro`, `boss:phase` 2, `boss:death`).
  - FrequencyPuzzle, same API:
    - Tuning: 1.0 MHz taps or wheel notches, Shift for 0.1, holding a key accelerates.
    - Lock: within ±0.8 MHz, held for 1 s. Gain tolerance is 0.25, and the hatch (`id: hatch`) ignores gain.
    - Feedback: a gentle magnet within 1.5 MHz once the keys are released. Smooth SIGNAL MATCH, and wave noise that fades as you get closer.
    - Radio tone: a Web Audio carrier that comes out of the static near the target.
    - SCANNER LOG corner (147.3 · 88.6 · 61.2 once found). After 20 s, Mara reads the number aloud (hint_*).
  - Forest: THE FIRST ECHO shows "Find a weapon: the crate by the road" when the Echo arrives before the emitter is taken.
- **Tools/models:** ElevenLabs TTS through `npm run gen:audio`, same voices. Generated 29 VO files: 16 new 11A lines, plus the 11 subtitle-only session 09 lines and 2 re-recorded boss lines. Used 626 credits (8,220 → 8,846 of 131,000). `scripts/audio/normalize.mjs` raised 16 quiet files.
- **Problems → fixes:**
  - The pull brought session 09 (HatchLock, TunnelScene, Boss). The autostash conflicted in documents.js (both sides added doc_06; merged into one text) and style.css (both appended; kept both).
  - My planned forest hatch fight duplicated HatchLock, so it was dropped. Mara's key line is bridged from `hatch_waves_clear` instead.
  - `t_unknown_04` existed twice; the session 09 text was kept.
  - The boss lines were rewritten for the crystal fight.
  - test:facility logged the title passed by the scene; it now logs the resolved title, and the expected titles were updated.
- **Decisions:**
  - Objectives stay in the teammate's scenes. Only the wording is centralised, so no teammate file was edited.
  - `story:sleepers` is not needed: the HER VOICE text follows `mark door_open`.
  - `f_mara_lock` is kept as a spare line.
- **Tests:** build passes. test:smoke, test:opening, test:facility, test:tunnel and test:reactor all pass, run one at a time.

## 2026-12-17: 13G facility + reactor graphics pass
- **Goal:** the facility and the reactor looked muddy, dark and cheap. Make them clean and readable sci-fi horror: no melted or claw-shaped props, readable lighting, a door that fits its frame, a Listener that reads as horror.
- **Built:**
  - `src/scenes/facility/kit.js`: procedural pieces.
    - Generator: skid, block, grille, radiator fins, ribbed alternator, control box with a screen and blinking LEDs, exhaust, coolant lines.
    - Security door: thick frame that fits the 2.4 × 2.6 m opening, two panels that slide into the wall, hazard bands at top and bottom, seam, status lamp.
    - Ceiling fixtures, recessed wall/floor light grooves, framed holo screens on a canvas UI atlas, soft additive light-cone shader.
  - Facility:
    - Tripo generator, pipes, cable_bundle and door_security are no longer loaded.
    - Generator room: procedural pipe runs, a ceiling fixture with a cold fill light (dim on battery before the power, full after) and a red emergency beacon.
    - Antechamber light: red before the power, cold after. It follows the player into the hall.
    - Hemisphere fill raised to 0.6 (cold). Corridor and hall panels have housings, red strips sit in channels, and panel bloom is capped.
  - Dust (`buildDust`): fewer motes (300 → 160, 260 → 110), smaller, Gaussian soft sprite, low opacity, additive. Only visible inside the light pools: per-light falloff in the shader, `setLights`.
  - Reactor:
    - machinery_hanging and cable_bundle replaced by procedural capacitor pods.
    - Beacon cones use the soft cone shader (fresnel rim + length fade, no depth write).
    - Flat wall screens replaced by framed holo screens. The node "diamonds" are now lenses in collars.
    - Red floor/wall strips are recessed grooves.
    - Wall segments get UV offsets, pipe pairs, inset panels and conduits.
  - Listener stand-in: tall thin body built from dark segmented plates on the Echo static shader. Long hex-plated limbs, long fingers, a blank faceplate with a glowing seam, receiver blades, a cracked blue core showing through split chest plates, emissive cracks, flicker and sideways signal skips. Boss crystals were resized and remounted on the thin chest. listener.glb is still used first if it exists.
- **Tools/models:** no new assets. Everything is procedural. `npm run look` has a `secdoor` view and `BOSSNEAR=m` for a close boss shot.
- **Problems → fixes:**
  - Boss `consolidate` and Listener `mergeRigidParts` merged everything into the first mesh's material, which would have swallowed the glow core. Both now group by material.
  - Painted rust steel made the door look rusty brown, then flat white. The fix was a dark painted steel material that uses only the rust normal and roughness maps.
- **Numbers (Medium, 1080p, look views):**
  - Generator room 62 → 78 draws, 104k → 73k tris.
  - Security door 52 → 64 draws.
  - Reactor 69 → 69 draws, 105k → 75k tris.
  - All views are under 90 draws and run at 43–60 FPS. The corridor is 43 FPS, the same as before.
- **Tests:** build, test:facility, test:tunnel, test:reactor and test:smoke pass. Before/after shots are in `reports/13G-*`.
## 2026-12-17 · 14S-A Forest graphics pass (overnight session)
- **Goal:** a darker, more realistic night forest like `refs/gamepic.png`; the car and cabin should not look cheap; the hood radio should read; nothing melted or clay-like; ≤90 draws and ≥40 FPS on Medium.
- **Built:**
  - `forest/glows.js` GlowBatch: every forest light glow is now one instanced draw of camera-facing quads. That covers the headlight core and halo, the radio screen, dial LED and TX LED, the window halo, the relay lamp and tip, the tower aviation lights and fog scatter, the crate and the recharge cells. It replaced about 12 sprites/points. Each glow is pulled towards the camera so it never cuts into its surface, and lights fade with only part of the fog.
  - `forest/weathering.js`: object-space car weathering in the shader. Sparse rust blooms grow towards the sills, with mud low down, rust streaks, tarnished chrome (it read as pale clay) and wet glossy tops. Also a lit-window canvas texture with glazing bars and curtains.
  - Cabin window: a lit pane on the outside of the glass, at the wall depth found by raycasts beside the window. It now glows up close, not only from far away.
  - Tower lights: a sharp blink with an exponential fade, a dim ember between flashes, and a 5.5 m fog halo for each light.
  - `forest/moonShafts.js`: about 30 moonlight shafts along the shadow light, in one draw. They face the camera about their own axis and fade near the camera, at the ground, at the canopy and in fog. Also a moonlit haze wall 24 m out on both sides, so trunks read as silhouettes. Fog banks went from 46 to 78, lighter and spread deeper.
  - `forest/rocks.js`: procedural split-stone rocks with Poly Haven rock_face_03, box-projected UVs and baked moss. They replace the soft Tripo rocks. Stumps: far LOD 0.3 → 0.5 and less darkening, so they no longer collapse into lumps.
  - Radio on the hood is 1.3× real size, with a green dial LED and a red TX LED that blinks with the crackle. The crate is less washed out.
  - Needle cards dither out within 2.6 m of the eye.
  - `npm run look` gained the `radio`, `relay` and `deep` views and a `HIDE=` debug option.
- **Perf (look, Medium, 1080p):** 61–85 draws, down from 63–90, with 56–60 FPS. Screenshots: `reports/14S-before-*` and `reports/14S-after-*`.
- **Problems:** the glow quads first drew as hard discs because the glow texture keeps its falloff in alpha. The first rust pass covered the car like camouflage, and the wet tops caught the amber radio light like fire. Both were toned down.
- **Open:** a hard-edged dark frame shows when you stand at the corridor edge and stare into the tree wall. It was already in the before build. Hiding the trees group removes it, but no single tree mesh does, so it was left for later.
- **Tests:** build, test:smoke and test:opening pass.

## 2026-12-17 · 14S-B Held items polish
- **Goal:** the emitter and radio view-models should be lit correctly, never clip, sway subtly, bob with walking and have small emissive details.
- **Built (ViewModel.js):**
  - Wall retract: two short Rapier rays (centre and towards the gun tip), every 50 ms. When a wall is closer than 0.85 m the hands pull back and tilt away, so nothing clips. The tall invisible boundary boxes (half-height over 4.5 m) are ignored, so the hands do not retract at invisible walls.
  - Velocity lag in camera space: the hands trail strafing and walking a little. There is also an idle breathing drift and a bob-synced roll.
  - Per-item fill: the radio gets 0.95 (it read as a black slab), the emitter 0.7.
  - Radio: a small amber screen halo and a red TX LED that blinks every 1.3 s. The screen is turned a little more towards the eye.
  - Emitter: the coils breathe slowly (±12 %) and flare with the recoil kick.
  - Hood radio: drops the held radio's halo sprites, since it has its own glows.
- **Tool:** `npm run held -- <prefix>`. It shows forest idle, scanning, mid-walk and torch off, plus the facility spawn and a walk into a wall (logs the retract value). Shots: `reports/14S-held-before-*` and `14S-held-after-*`.
- **Problems:** the test teleport dropped through the facility floor, so the test now uses the spawn. `player.physics` is briefly stale during scene loads, so the probe is guarded.
- **Tests:** build, test:smoke and test:opening pass.

## 2026-12-17 · 14S-C Audio mix
- **Goal:** every sound and voice event should play. Voice must sit clearly above music and ambience, loudness should be consistent, nothing should clip, and no area should go silent.
- **Built:**
  - AudioManager ducking: under a voice line the ambience bed drops −6 dB (×0.5) and the music −8.4 dB (×0.38, was ×0.5). It fades down in 300 ms and back up in 1.2 s. The scanner duck and the voice duck now multiply through a `duck` accessor, so AudioSystem's scanner code keeps working without edits.
  - Master limiter: a DynamicsCompressor (−3 dB, 20:1, 2 ms) inserted after the shared low-pass once the context exists.
  - Tunnel: AudioManager switches to the unused `tunnel_ambience` bed on `scene:loaded` (TunnelScene still names facility_hum). AmbientLife has a new tunnel set: drips, timber creaks, a far rockfall, metal and vents.
  - `scripts/audio/level.mjs` (idempotent, ffmpeg): 29 voice lines moved to −21 LUFS with true peak ≤ −1.5 dBTP. The voice spread went from −23.9…−17.9 LUFS to −22…−20 LUFS. crawler_screech went from −6.9 to −14 LUFS, and hatch_open's true peak (+0.4 dBTP) is now capped.
  - `scripts/audio/loudness.mjs`: EBU R128 survey of every file, written to reports/14S-loudness.json.
  - test:audio gained a 250 ms sampler: the longest stretch with no music and no ambience per scene, the median music and ambience gain under voice lines, and a check that the limiter is present. The results go into reports/A2-audio-coverage.md under "Mix (14S)".
  - sounds.js: the stale `planned` flags are cleared, because brute, crawler, boss, cannon, tube and tunnel events are all emitted since session 09.
- **Results (test:audio):** silence gaps are 0.0 s in forest, facility, tunnel and reactor. Under voice: music ×0.38 and ambience ×0.50 over 209 samples. The limiter is on. 91 sounds played, 0 failed requests, 0 silent events.
- **Problems:** MP3 re-encoding overshoots the limiter, so level.mjs limits 1 dB under the target to stay idempotent.
- **Tests:** build, test:smoke, test:opening and test:audio pass.

## 2026-12-17 · 14S-D Full-game length check
- **Goal:** a Playwright run from the menu to an ending that logs time per section, an estimate of a real first-time player's time, and a check of whether the game lands in 12–15 minutes.
- **Built:** `scripts/fullrun.mjs` (`npm run test:fullrun`), one session:
  - It reaches the main menu through SIGNAL LOST → Main Menu (?smoke skips the title), then clicks New Game.
  - It plays forest → facility → tunnel → reactor → ending A → credits → menu.
  - Debug helpers: interactables are used directly after a teleport next to them (the distance is added to the section path), open frequency puzzles are set to their target, enemies are defeated through `Enemy.hit` (the boss through its crystals with the cannon), and the sleepers are left alone. Dialogue, transitions, waves, the elevator and the ending run in real time.
  - Logged per section: play seconds, path metres, seconds of voice and subtitles on screen, documents, puzzles and enemies by kind.
  - First-time model with two profiles, brisk and thorough. The constants are in the file header.
- **Result:** bot play time 4:09. First-time estimate 11:31–18:06, midpoint 14:49, which is IN RANGE. Forest 2:29–3:48, facility 3:09–5:12, tunnel 1:36–2:30, reactor 3:52–6:11, ending 0:25. The shortest sections are the tunnel and the ending sequence; suggestions are in reports/14S-for-dilshan.md (his scenes).
- **Problems:** the bot first killed the dormant sleepers, so they are now skipped. Play time stops during the ending, so wall time is used there. Voice time is now measured on screen instead of guessed from word counts.
- **Tests:** test:fullrun passes (ending phases sequence → epilogue → title → credits → menu, no console errors).

## 2026-12-17 · 14S-E Docs for judges
- **Goal:** judge-facing docs that explain what the game is, how to play, how it was built with AI, the architecture and budgets, and testing, plus complete credits and a log index. No studio names.
- **Built:**
  - README.md rewritten: pitch, how to play, controls (checked against the code: 1/2 or the wheel switch weapons, C or Ctrl crouches), run/test commands, tools, length result and a docs index. The team is "a Siam University team".
  - docs/DEVELOPMENT.md: tools, the 7-step workflow (rules → one prompt per session → split by file ownership → fixed end-of-task checklist → screenshot review → scripted play-throughs → assets through the same loop), the session table, the Bedrock → personal account switch at 21:59 on 16 Dec, and token saving.
  - docs/TECH.md: architecture diagram, EventBus and data-driven content, scenes, systems, performance budgets and how they are measured.
  - docs/PLAYTEST.md: a playtest form and a test-coverage table. ai-logs/README.md indexes all 18 logs and what each session did (13G and 14S are not exported yet).
- **Credits check:** every model in public/assets/models and every texture set was already credited. Missing were night.hdr (now a Poly Haven CC0 row; the exact asset name was not recorded, so the team must confirm it) and stale audio counts (voice lines 35 → 61). Root TECH.md: AI tools row now names the account switch; a 14S row was added under changes.
- **Checks:** a secret scan of ai-logs found only the pattern name "ABSK" inside earlier scan commands, no token.
- **Tests:** build and test:smoke pass.

## 2026-12-17 · 14S-F itch build check
- **Goal:** confirm the build is ready for itch.io: dist size, relative paths, smoke against the served build, and builds\itch-02.zip. Nothing is uploaded.
- **Result:**
  - `npm run build`: dist is 61 MB in 299 files. Assets are 53 MB (textures 18, models 18, audio 11, HDRI 6.6) and the JS bundle 8.4 MB (index 5.5 MB, 2.0 MB gzip).
  - test:smoke passes on `vite preview`.
  - test:smoke also passes with `SMOKE_URL` against a small static server that serves dist only under `/html/123456/`, like html.itch.zone. There were no requests outside that prefix and no 404s, so the relative paths work.
  - `tar -a -cf builds\itch-02.zip -C dist .` (Windows bsdtar) gives a 52.5 MB zip with 318 entries and a valid CRC. Extracted and served the same way, it passes smoke too, with index.html at the root.
- **Problem → fix:** in Git Bash, `tar` is GNU tar, which ignores `-a` for .zip and wrote a plain TAR named .zip. The zip was re-made with C:\Windows\System32\tar.exe from PowerShell.
- **Note:** the zip entries start with `./` (e.g. `./index.html`). That extracts fine; if itch ever fails to find index.html, re-zip with `Compress-Archive -Path dist\* -DestinationPath builds\itch-02.zip`.

## 2026-12-17 · 12M Cinematic main menu, pause menu, loading screen
- **Goal:** replace the debug-looking title (centred text, three boxes over the dark car) with a AAA-style horror title screen, a matching pause menu and a real loading screen.
- **Built:** (new files `src/ui/MainMenu.js` and `src/ui/menu.css`; hooks only in UI.js `mountScreen()` and Game.js)
  - The live forest renders behind the title. The camera follows an 80 s Catmull-Rom path along the road: low past the crashed car, over the roadblock and fallen tree, then a slow push towards the tower's red lights with the relay window glowing behind. The path loops through a short dip to black. The flashlight and hands are hidden and the FOV is 55.
  - CSS overlays below `#fade`: drifting fog, a dark left-third gradient, a faint blue signal ripple from the tower's screen position every 11–19 s, and rare lightning (moon and hemisphere lights boosted, with a flash, then `amb_thunder_far`).
  - Left-aligned logo "THE LAST / FREQUENCY" with a worn mask texture and a blue edge glow. An RGB-split and slice-jitter glitch plays every 6–10 s. Below it the tagline, then the text menu: NEW GAME, CONTINUE (only when a checkpoint was kept), SETTINGS, CONTROLS, CREDITS. Focus shows a red bar sliding in from the left. W/S, the arrow keys, Enter and the mouse all work. Focus plays a soft static tick and selecting plays a deeper click (synthesized; AudioManager's generic button beep is blocked).
  - A music-reactive waveform (AnalyserNode on Howler's master bus) and the footers, with no studio name.
  - Settings, controls and credits open in a dark glass panel on the right. The controls list was checked against the code: C **or Ctrl** crouches, the arrow keys also look, and the wheel switches weapons only once the cannon is owned.
  - Pause menu in the same style over the blurred game: RESUME, RESTART FROM CHECKPOINT, SETTINGS, CONTROLS, MAIN MENU.
  - NEW GAME: the camera pushes into the fog and fades to black. A loading screen then shows progress from the LoadingManager and scene events, with rotating tips (2.2 s minimum), and the game starts. Pointer lock is requested on the click itself; if it was lost during loading, the screen asks for one more click.
  - CONTINUE: MAIN MENU from pause or SIGNAL LOST keeps the last checkpoint, and CONTINUE restores it. Returning after an ending clears it.
- **Performance:** the first version ran at 32 FPS in the menu (in-game ~38 on this machine). Blend modes, an animated 200% grain layer and a full-screen sky mask cost ~10 FPS. The fix: normal blending, no grain, the mask only while a ripple runs, smaller fog layers, and the waveform at 30 Hz without shadowBlur. Result: **42–45 FPS** at Medium (High is capped to Medium while the menu is up).
- **Tests:** build, test:smoke and test:opening pass. A ?smoke flow check passed: SIGNAL LOST → MAIN MENU → NEW GAME (4.5 s) and → CONTINUE (6.4 s), with no console errors. test:death fails at "waiting for echo encounter", the same as on unmodified main (it never reaches the menu). `npm run menu` saves reports/12M-menu-*.png.

## 2026-12-17 · 13C Tunnel door, new creatures, character graphics
- **Goal:** replace the cheap Deep end door and props; wire the new Tripo Listener, Brute and Crawler; give every enemy one shared "signal creature" look; make the facility start readable on Medium.
- **Built:**
  - Tunnel (`TunnelScene.js`): a blast door made of a rusted steel slab (metal_rust) with ribs, rivets and hazard bands, a lock wheel and two locking bars. Its frame is bolted to anchor plates on the rock. The status lamp goes red → green, and a cold seam glows once the door unlocks. To open, the wheel spins, the bars retract and the slab grinds up into the roof (dust, shake, reactor light spills through); the reactor loads at 2.4 s. The timber supports have a canvas grain texture (knots, damp stain, two grain directions) with straps and clamps. The puddles were dark discs; they are now soft-edged wet patches.
  - Pickups: the white med canister is now an energy cell (steel caps and tie rods, glass sleeve, glowing core). It spins slowly and has a soft glow ring on the floor; the ammo cell gets a ring too.
  - Creatures: `npm run optimize` takes listener/brute/crawler from about 30k to 10k triangles each (brute/crawler added to the character target). Brute is 2.2 m and Crawler 1.8 m long. The boss Listener is 4 m, and its weak-point crystals sit round the chest core on the spine bone. `EnemySystem.spawn` preloads a type's GLB.
  - Look (`look.js`, `glitchMaterial`): metalness off, cooled skin, wet roughness variation, fine normal grain, a cold fresnel rim on the vertex normal and veins whose pulse speeds up while the creature hunts. Eyes have a colour per type. Hits flash and RGB-split; death is the existing static dissolve. Brute: red-orange core and veins. Crawler: green. Listener: blue core, crystals and veins. The Sleeper is dusty grey with dark eyes and ignites when it wakes.
  - Facility start: a caged cold work light over the stairs; hemisphere fill raised from 0.6 to 0.8.
- **Problems → fixes:**
  - The Echo looked near-black. Textures survive optimization unchanged (WebP 1024, same channel means), but the shader multiplied a dark texture (~0.08 linear) by a forced `0x4a5260`, and the Brute's tint was 0.42 on top. Both were replaced by the look table.
  - Vein noise covered the whole body because the positions are quantized; object space is now normalised per mesh.
  - Tripo's quadruped Walk retarget folds the Crawler in half, so the gait (idle 0.15×, run 1.8×), the lunge and the flinch are procedural on its limb bones.
  - The core and crystals landed about 11 m off. At setup the skinned vertex positions were stale: `updateWorldMatrix` skips SkinnedMesh's `bindMatrixInverse` refresh, and bone matrices update only at render. Setup now calls `updateMatrixWorld(true)` and `skeleton.update()` before measuring.
  - Footstep rays crashed on the new sprites (`Sprite.raycast` needs a camera); the sprites are now non-raycastable.
- **Tools:** Claude Code; Tripo Studio models (team); `scripts/creature-look.mjs` takes a close-up of each creature.
- **Tests:** see reports/13C-graphics.md. test:death fails at "echo encounter" on clean HEAD too: the forest objective is now `first-echo-weapon` and the test expects `first-echo` (forest/Sun's area, not changed here).

## 2026-12-17 · 15M Mara hologram model
- **Goal:** replace the capsule placeholder Mara hologram with a Tripo model (art only, feature freeze).
- **Built:** `mara.glb` (image to model HD v3.1, standard geometry, PBR, 30k faces, biped rig, preset Idle) optimised to 9,994 tris. `ReactorScene` shows it at 1.65 m, facing the player, Idle at 0.5x, with float and flicker. `characterHologramMaterials` (`dressing.js`) keeps the scanlines, glitch and rim glow, uses the albedo so the figure reads, and draws depth first so only the front surface glows. The capsule placeholder remains as the fallback.
- **Tools:** Claude Code; Tripo Studio MCP. The reference was `Radio Engineer in Utility Gear.png` in Downloads (no `mara_ref.png` existed).
- **Problems:** the plain additive look washed out face and clothing; fixed with texture-driven brightness. `mara` was already in the optimize character targets, so that script is unchanged.

## 2026-12-17 · 15Q QA pass (feature freeze: bugs only)
- **Goal:** real FPS on the Iris Xe laptop, every test green, the scan black rectangle and forest dark frame, objective diamond everywhere, full-flow smoke, itch-03 build.
- **Built / fixed:** `npm run fps` (headed, 1080p, Medium: all 9 areas 42–57 FPS, nothing to optimise); test:death fixed; objectiveTarget(id) in facility, tunnel, reactor; black rectangle = NaN in the flashlight beam shader (`pow` of a value a hair below 0) spread by bloom into a ~340 px square — clamped + a NaN/Inf guard pass before bloom; forest "dark frame" = near trunks/bushes crushed to pure black flat shapes — flashlight spill on forest Lambert foliage; boss slam was unfair (hit area 6.1 m past its 4.4 m trigger, 16/16 hits even when backing off) — reach/radius/windups tuned so a reacting player escapes; reactor bot backs off and heals; new main menu theme (100 s, ElevenLabs music via scripts/gen-audio.mjs, −19.5 LUFS); `scripts/scan-check.mjs`, `scripts/bounds.mjs`; ai-logs index.
- **Problems:** first FPS runs were invalid (a covered Chrome window drops to 1 FPS; quality auto-dropped between areas) — occlusion detection off, quality pinned. The ElevenLabs connector charges a different account with no credits; the project key in .env.local had 122k. Low memory killed background test runs once.
- **Tools:** Claude Code (Opus 5.5), Playwright headed + headless, ElevenLabs API, ffmpeg.
- **Open:** headed fullrun with CONTINUE → ending B did not complete (killed); 12M log not exported.


## 2026-12-17 · 16P Web pitch deck + gameplay clips (feature freeze: no game changes)
- **Goal:** a 5-minute web pitch deck with looping gameplay clips, working offline and on GitHub Pages.
- **Built:** `pitch/` (9 slides, plain HTML/CSS/JS, Rajdhani, scanlines + title glitch, F fullscreen, N notes); 9 clips + posters in `pitch/clips/`; local QR codes (`scripts/pitch-qr.mjs`); the only game change is a debug-only `?capture` helper (`src/core/Capture.js`, 3 lines in Game.js/main.js); `scripts/capture.mjs` records the clips; `scripts/pitch-shots.mjs` checks the slides.
- **Tools / models:** Claude Code (Opus 5.5), Playwright headed Chromium, MediaRecorder + CDP screencast, ffmpeg, npm `qrcode`.
- **Problems:** software VP9 at 1080p60 dropped frames (clips too short); the radio walk ran into a tree; the first Echo never triggered (z < −42); the generator shot was black; the menu clip showed the game's own title text.
- **Fixes:** H.264 recorder first, with the screencast for HTML-heavy clips; start points from the spawn and the trigger; corridor + door instead of the generator; per-segment trims; the menu clip is cropped.
- **Decisions:** HUD/subtitle clips use the screencast (HTML overlays are not in the canvas); the numbers on the slides are read from the repo (ai-logs, audio folders, src line count, 15Q-qa, 14S-fullrun).
- **16P update:** slide 2 now uses the team's new logline (secret project, human minds, the father's choice: save the world or his daughter), at 40 px. Slide 3's final-choice line and slide 2's notes match it. pitch-shots: all slides OK.
- **16P story + endings:** the Theme slide is replaced by "The Story" (premise + 3-act timeline, clip 5) and "The Choice" (Ending A vs B cards around clip 8, "Save the World is the final choice."), from docs/STORY.md. The deck is now 10 slides; pitch-shots: all OK.


## 2026-12-17 · N1 Mentor feedback round (Sun: dialogue, cutscene data, audio, forest opening)
- **Goal:** turn the mentors' notes (we placed top 3) into the build in one night, three sessions in parallel; plan + ownership in `docs/NIGHT-PLAN.md`.
- **Built (part 1, pushed first):** `docs/AUDIO-EVENTS.md` + `src/audio/events.js` (21 event names for the other sessions; AudioManager ignores unknown events, missing files and bad payloads, never throws into the caller); 37 `n_` lines in `src/data/dialogue.js` (cold open, gun, hiding, noise, QTE, frequency powers, boss crystals, cutscenes, Kessler logs) + a KESSLER speaker; `src/data/cutscenes.js` + `docs/CUTSCENES.md` (OPENING 39 s, HEART 18 s, CHOICE 14 s as shot data with camera anchors and `validateCutscenes()`).
- **Built (part 2):** VO for all 37 lines with gen:audio (same voices; KESSLER = library voice "AK – British Posh Well-Spoken Old Man"), levelled to −21 LUFS (all 98 VO files now −22…−20). Cutscene shots retimed to the real VO lengths.
- **Built (part 3):** 43 sounds (prio N1 in `src/audio/sounds.js`): every AUDIO-EVENTS sound incl. glassy resonant crystal hits and a crack/shatter break, Echo listening clicks, a near-Echo heartbeat loop, cold-open crash/static/sting/whoosh, 12 area ambience one-shots (distant metal groans, pipe knocks, rock settle, whisper choir, crystal hum, tree groans, far steps, ghost radio, crows). AudioManager: heartbeat rises as the nearest enemy closes in (14 → 3 m), Echoes click while searching/idle, emitter pulse loop. test:audio now fires every N1 event and fails on a missing sound.
- **Built (part 4, forest):** cold open on NEW GAME (`src/scenes/forest/coldOpen.js`, 9.6 s, Space/Enter/E/Esc/click skips): black → violent static → MARA "DAD!" → headlight flash + crash → an Echo silhouette crosses the beam → "2049" → wake at the car; then the OPENING cutscene if `src/systems/Cutscene.js` exists (feature-detected with `import.meta.glob`, never throws). The emitter: open case on a crate stand (top 1.3 m) 19 m from the car, cold blue pulsing light, a beacon shaft visible over the roadblock, a floating "E — Take the Emitter" label, `gun:reveal` pulse, objective `take-emitter`. First Echo 5–8 s after the pickup, 11 m in front, clawing out of the road, slow (1.9 m/s, ignores the torch); `[LMB] FIRE` hint + Mara once. `ForestScene.cutsceneAnchor(id)` for the cutscene player. `npm run n1` checks and shoots all of it (reports/N1-*.png).
- **Tools / models:** Claude Code (Opus 5.5), ElevenLabs TTS (v4 / v4 Turbo) + Sound Effects v3, ffmpeg (ebur128 + limiter), Playwright.
- **Problems:** the documents named Kessler "Dr. Ada Kessler" but the brief asked for an older male voice; the first Echo spawned 4 m away when the player was still facing the crate; the cold-open camera sat in the ditch; the stand was blown out up close and hidden behind the roadblock sign from afar.
- **Fixes:** documents say "Dr. A. Kessler"; the Echo spawns straight down the road unless the player is looking down it; road camera ahead of the car + the car's pre-allocated light throws the glare (no new light, no shader recompile); weaker light set higher, 1.6× emitter, beacon shaft, label fades out inside 3 m.
- **Decisions:** the cold open runs in game state `cinematic`, so the 60-second-rule clock waits (radio 3 s, emitter 14.6 s, first Echo 20.7 s of play in test:opening). It only plays on NEW GAME (tests: `?smoke&coldopen`). HUD prompt text stays "Take the signal emitter" (tests use it); the 3D label says "E — Take the Emitter".
- **Integration:** Dilshan laptop's `src/systems/Cutscene.js` (a610dba) plays OPENING through `game.cutscenes.play('OPENING')` after the cold open; the forest's clock also waits while any cutscene runs (it runs in `playing` state). `npm run n1` checks it with `?cuts`.
- **Tests:** test:smoke, test:opening, test:audio and `npm run n1` pass. test:fullrun FAILS on "falls out of the map" in the facility/reactor; a baseline run of 040e49d (before N1) fails the same way, so it is not from N1 (facility is Dilshan PC's scene).
## 2026-12-17 · fix: boss teleport jitter
- **Problem:** the Listener boss (and its crystals) jumped by metres every walk/run loop. The Tripo Walk/Run clips move the Hip bone 1.6 m / 3.1 m forward and snap it back each loop.
- **Fix:** `stripRootMotion` in Echo.js removes each clip's linear Hip drift (the bob stays). The boss's sideways glitch is now a material flicker only: no vertex shift (`uShift`) and no torso jump. Headed 10 s check: the largest per-frame crystal jump fell from 6.4 m to 0.24 m (p99 7 cm). test:reactor/test:smoke were stopped for the demo and re-run in N3.

## 2026-12-17 · N3 mentor round (Dilshan laptop): cutscenes, hands, creatures
- **Goal:** the cutscene player for Sun's data, real first-person hands, and a creature close-up pass with the stealth clips Dilshan PC needs.
- **Built:**
  - `src/systems/Cutscene.js`: plays `src/data/cutscenes.js` with `playCutscene(id)` / `game.cutscenes.play(id)` → Promise. It has letterbox bars, eased dolly camera paths between anchors, fades, flash, screen static, title cards, lines through DialogueSystem, and `sfx` events (`cutscene:whoosh`). Input is locked (Game treats a cutscene like a modal: no movement, combat or enemies). Hold Space/Esc to skip, and it aborts on death or the main menu. Anchors come from `scene.cutsceneAnchor?.(id)`, else the fallbacks. In `?smoke` runs it resolves at once unless `&cuts` is set. Reactor: HEART plays 2.2 s after the nodes converge; CHOICE plays before the choice cards (feature-detected one-liners).
  - Hands: `arm_glove.glb` (Tripo text to model: camo sleeve, fingerless glove, closed grip), one forearm per hand (the left is mirrored), posed on each grip (`src/player/arms.js`). The right hand holds the emitter / cannon, the left holds the radio when scanning and the cannon barrel. A view-model depth layer squeezes held items into the front 2 % of depth, so walls never cut them. New animations: cannon charge pose (pulled in, tilted, trembling when full), weapon-switch roll, and a first-gun pickup (lift, turn, settle). Idle sway, walk bob and recoil were kept.
  - Creatures: `src/enemies/clips.js` builds **Listen / Search / Alert / Grab** from each rig's own Idle (Echo, Sleeper, Brute, Listener). STATE_CLIPS map states `listen`, `search`, `alert`, `grab` / `qte`, and `enemy.playClip('grab')` plays one directly. Locomotion clips are measured once (the planted foot's backward speed), so walk/run playback follows the real ground speed. Eyes got a soft additive halo. Scale was reviewed: Echo 1.9 m, Brute 2.2, Listener 2.5 (boss 4), Crawler 1.8 m long, Mara 1.65; no change needed.
- **Tools / models:** Claude Code (Opus 5.5); Tripo Studio MCP: 1 text-to-model (Smart Mesh Nexus v1, PBR) + 1 GLB export. No text-to-motion was used: the clips are procedural.
- **Problems:** the first arm placement hid the fist below the frame; grips and rolls were tuned from screenshots. The OPENING's high forest shot is blocked by trees until ForestScene exposes `forest.sky`. In the foot-slide A/B the planted-foot drift fell only modestly (Echo 2.7 → 2.2 cm/frame; Brute almost unchanged, it was close already). The metric is noisy.
- **Screenshots:** `reports/N3-*.png` (cut-*, idle/scan/walk/dark/facility/wall, creature-*).

## 2026-12-17 · C1: cinematic cutscenes redo, crashed car, hologram figure
- **Goal:** the old cutscenes floated around the map, the "crashed" car was undamaged, the Echo crossing looked cheap and ending A cut to an unexplained car.
- **Built:** tripod-only cutscene player with a per-frame camera check; new cold open (static, Mara, "2049", driver's seat, climb out; the Echo crossing and crash sound are gone); archive-footage OPENING; fixed-shot HEART, CHOICE and both endings; crumpled front, cracked windshield, smoke, glass and hazards on the car (forest and epilogue, same wreck, nosed into a tree); the Lost is a person instead of the capsule figure.
- **Tools / models:** Claude Code (Sonnet 5.5); Tripo Studio MCP: text to model (HD v3.1), rig, Idle retarget, GLB export. Credits are not reported by the MCP.
- **Problems / fixes:** the facility hides rooms the player is not in (stills were black until the capture moved the player); the pit glow read as a second disc behind the eye (hidden for that shot). Mara has no face rig, so she does not smile.
- **Tests:** smoke, opening, reactor, fullrun, cutscenes: see reports/C1-cutscenes.md.
## 2026-12-17 · N2 mentor round (Dilshan PC): boss fix, noise stealth, hiding, QTE, frequency powers
- **Goal:** the mentors wanted it closer to Alien: Isolation. Fix the live boss bug, then add blind Echoes that hunt by sound, hiding, quick-time events and more uses for the radio.
- **Part 1, boss fix:** `scripts/boss-probe.mjs` (`npm run probe:boss`, headed, records `reports/N2-boss.webm`) samples the boss's feet and its crystals every rendered frame. Two causes. (1) Walk/Run Hip tracks only lost the drift on the travel axis; the vertical/side residue popped about 0.25 m at every loop wrap. `stripRootMotion` now closes the loop on every axis and keeps a quarter of the forward surge. (2) Enemies moved only in the 60 Hz fixed steps, with no interpolation, so they skipped whenever frame and physics rates disagreed. Echo now draws between its last two steps (`Game.alpha`; `beginStep`/`endStep`; hitboxes follow what you see). Also: obstacle avoidance kept a side for 0.6 s (it flip-flopped along railings). Result: crystal jump on the body went from 0.28 to 0.08 m (the roar animation), and the feet move at most 4 cm per frame. Crystal highlight: the boss guards its chest during windup/slam/charge (crystals dim, 30 % damage, Mara "wait for the glow"); exposed crystals pulse with an instanced fresnel shell and a HUD diamond. A hit gives an X hitmarker, a white flash, a shake and `crystal:hit`; a break gives shards, `crystal:break` and `boss:pain`.
- **Part 2, noise:** `src/systems/NoiseSystem.js`, with a radius per action: sprint 14, walk 5, crouch-walk 1.2, standing 0.8, crouched still 0, scanner up 6, shot 22, cannon 30, landing 4–14, doors 8, QTE struggle 10, breath 2.2, lure 18. Echoes are blind (`Echo.sense` = hearing). A close (<4.5 m) or loud noise sends them to alert (Alert clip, `echo:alert`, 2.5 s lock-on) and hunt; a far or soft one sends them to investigate (walk to it), then search (Search clip, `echo:search` clicks), then give up (`echo:lost`) and patrol. HUD noise meter (a live waveform); `heartbeat:near`, `noise:ping` when an Echo hears you; noise lines.
- **Part 3, hiding:** `src/systems/Hiding.js`: procedural lockers (slatted door), desks, crate nooks, wall ducts, bushes and a hollow log, merged per material. Facility 5, tunnel 4, reactor approach 2, forest 3 (`src/world/forest/hidespots.js`). E in/out, a camera inside the spot with limited look, a slat overlay. An Echo within 3.2 m: hold Space (5 s of breath). A breath escapes every ~2.5 s, a gasp when you run out. Searching Echoes may come and listen at a nearby spot (state `probe`); a breath then and it pulls you out into a grab. Spots were placed from `scripts/hide-scan.mjs` floor maps.
- **Part 4, QTE:** `src/systems/QTE.js` + HUD (key, timer ring, mash bar). Grabs: 35 % of Echo/Brute strikes, at most one per 20 s. Mash E 3.2 s: a shove and a long stun, or a 22/32 hit. The facility security door jams: mash E for 6 s while an Echo claws out of the corridor floor. The tunnel ambush rockfall: Space within 1.1 s. The boss slam: Space during the windup, a sidestep. `?smoke` auto-passes (`&qte=manual` / `&qte=fail`).
- **Part 5, frequency:** `src/systems/FreqPowers.js`. Lure: scanner up + right-click throws a beacon (8 s static, 3 charges, ammo crates refill). Stun: hold the scanner on an Echo (tuned to its kind's frequency), then scanner down + right-click stuns that frequency in a 16 m cone for 3 s. Boss jam: during the fight the node consoles take E (a short mash): the Listener is deaf for 5 s with crystals open, 14 s cooldown. Events `freq:lure/stun/jam`.
- **Part 6:** `ReactorScene.cutsceneAnchor()` for reactor.entry/mara_wide/mara_close/mara/core/eye. `scripts/holes.mjs`: a 0.1 m floor grid over the facility stairwell and the whole reactor ring finds no hole, and a capsule dropped at the reported spots (reactor 7, 5.3 etc.) stands. The falls were bot teleports (fixed in dc9ab42), so no collider change.
- **Tools:** Claude Code (Opus 5.5), Playwright. No new libraries, no generated assets.
- **Tests:** all pass: `npm run test:stealth` (new: crouch vs sprint, locker + breath, pulled out + mash, lure, tune + stun, boss jam), smoke, opening, death, facility, tunnel, reactor ×2 (boss down in 54 s), fullrun (no falls, estimate 14:49 mid, target 12–15 min), fps (Medium: every area ≥ 58 avg). reactor.mjs got a 20 s heartbeat line after one run went silent for 12 min (cause not found; the next 2 runs passed). death.mjs: the bot now makes noise at the tower (a still player is no longer found, by design).
- **Decisions:** dialogue lines are played through `src/systems/bark.js` (skipped silently if an id is missing, cooldown per id, never over other lines). The Listener/boss keep their own hearing; lures pull the Listener but not the boss.

## 2026-12-18 · N4 mentor round (Sun): signal memories, dynamic music, forest relay
- **Goal:** add more story and more use of frequencies (mentor feedback), as self-contained modules that do not touch the other sessions' scenes or systems.
- **Built (part 1):** `src/systems/SignalMemories.js` + `src/data/memories.js`. These are 8 optional radio memories: 3 in the forest, 2 in the facility, 2 in the tunnel, 1 in the reactor. Each is hidden until the scanner is on within 13 m, then shows a shimmer and an "UNKNOWN SIGNAL ~94 MHz" label. E opens the existing tuning terminal (±1 MHz). Once tuned: a chime, a ghost radio fragment, the voiced memory over the radio with subtitles, and "MEMORIES n/8" top left and in the pause menu. Game.js gets one import line; the module attaches on `scene:loaded`. There are 20 new VO lines (memories + relay). New library voices: Hank Harvey (RANGER), Caitlyn (TECHNICIAN), Matthew Schmitz (MINER). Where each memory is: `reports/N4-story-music.md`.
- **Built (also, user request):** control now returns after the OPENING cutscene through Elias's eyes: they fall shut, open to a blurred slit, blink, then open fully as the blur clears (`src/scenes/forest/eyesOpen.js`, 3.4 s, skippable).
- **Built (part 2):** `src/audio/MusicDirector.js`. Layered music per area: bed → tension → hunt, with alert and QTE stingers. It steps back down after `echo:lost` or 10 s without a trigger. Hiding low-passes everything to ~700 Hz and adds breathing. The boss track crossfades to a phase-2 track. It reacts to enemy states even without the N2 events, and every handler is wrapped. New ElevenLabs stems (tension, hunt, tunnel bed, boss phase 2) and 3 stingers. `scripts/audio/loopify.mjs` makes seamless levelled Ogg loops (tail crossfaded into head).
- **Built (part 3):** `src/scenes/forest/trailRelay.js`. After the first fight, the stone's 88.6 is read out by Elias. A hidden "RANGER RELAY 118.5 MHz" on the tower shows through the scanner. Tuning the relay box makes 6 trail lamps flicker on from the tower to the cabin hatch, then Elias and Mara speak (18 s in the test). The 2 real lights are pre-allocated at intensity 0.
- **Problems:** my hide filter property shadowed AudioSystem's `muffle()` method (player damage threw). Weapon rays hit the memory sprites ("Raycaster.camera" errors). A desk blocked the first control-room spot. After N2 merged, hiding crates landed next to the reactor memory. Memory lines queue behind scene lines.
- **Fixes:** renamed the property to `hideFilter`; set raycast to a no-op on the visuals; moved the two blocked spots (checked by floor map `scripts/n4-map.mjs` + a line-of-sight check); the tests accept a queued line.
- **Tests:** test:smoke, test:opening, test:audio (new N4 music step; N1 36/36; no silence gaps; music ×0.38 under voices), `npm run n4` (8 memories, relay, eyes) and test:fullrun (ending A reached, no falls, no failed sounds) all pass on merged main (after C1 + N2).
- **Credits:** ElevenLabs 12,373 → 15,221 (2,848 tonight).


## 2026-12-18 · C2: story timeline (Mara missing 3 years) + car wreck polish
- **Goal:** the opening suggested Mara went into the facility minutes before Elias. New timeline (docs/STORY.md "Timeline"): 2046 she connects herself, 2049 he crashes near the zone and hears her for the first time in three years. Also: the wreck looked fake.
- **Built:** COLDOPEN cut to 10 s (static + weak "Dad…? Dad, can you hear me?" → "MARA VALE — MISSING 3 YEARS" → "2049" → "Three years… that's her voice."). OPENING rebuilt as two chained cutscenes (new `next` in Cutscene.js, so each keeps 3–5 shots): 2046 archive (Kessler over lab + reactor, Mara's last log on a cassette, CONTACT LOST) → 2049 in the car (her photo on the visor, the map with red circles, the radio taped "MARA →", "TONIGHT, THE SIGNAL CAME BACK", the crash as a memory flash: road in headlights, static, lights die, crash sound + white, wake in the wreck). Two new live lines at first contact. Wreck: creases, a tree notch and 5 dents in `crumple`, wet/dried mud splatter on the lower body (weathering.js) and mud patches on the ground, skid marks off the road into the ditch, deployed airbags (fabric sheets), the smashed left headlight with a stuttering bare bulb (glow batch, no extra draw), steam + radiator smoke that lean with gusting wind, safety-glass cubes and headlight lens pieces.
- **Tools / models:** Claude Code (Opus 5.5); mara.glb rendered to a texture once for the photo; Playwright + ffmpeg for recordings (`CUTS_TAG=C2`), `scripts/wreck-shots.mjs` for wreck stills + FPS.
- **Problems / fixes:** the airbags first read as low-poly rocks (non-indexed icosahedron = flat normals) → draped sheets; the mud splatter reached the interior pillars and read as camouflage → lower body only; the skid ribbons were back-face culled → DoubleSide and lifted over the road mesh (1.8 cm above the terrain); the cassette reels were stretched by the player's generic `#cs i` rule → spans; the dash tape went inside / behind the radio → raycast onto the dash top, curled towards the driver.
- **Decisions:** Kessler's line 1 and Mara's old "6 days ago" message are dropped from the OPENING (kept in dialogue.js). The interior props are hidden outside the car shots (no draw calls in play). ForestScene: one edit in `#takeRadio` (2 new lines; objective + scanner hint keep their timing). Documents doc_04 / doc_08 are dated 2046.
- **FPS:** this laptop was heavily loaded (menu at 18 fps, so ≥40 could not be measured here). A/B at forest-start: before 17.0 / 11.0, after 15.4 / 15.7 avg: within the noise. Cost: +8 draws, +5k tris.
- **Merge:** Sun voiced `n_hook_mara_call` meanwhile (7.0 s, words end at 6.8 s). Her voice now runs on over the title cards, and Elias cuts in at 7.05 s (new `cut: true` on cutscene lines clears the running line first), so the cold open stays at 10.0 s (shots 3 / 3 / 4 s).
- **Tests:** test:cutscenes (all 6, camera rules), test:smoke, test:opening pass on the merged tree.

## 2026-12-18 · C2b: no gameplay HUD during cutscenes
- **Goal:** the N2 NOISE meter (and the rest of the HUD) showed through the cold open and cutscenes.
- **Built:** `UI` listens to `cutscene:start` / `cutscene:end` and toggles `body.in-cutscene`; one CSS rule hides every child of `#ui` except `#subtitle`, plus N4's `#memories-count`. Chained cutscenes and aborts emit `cutscene:end`, so the HUD always comes back. Verified on `reports/C2-coldopen.mp4` / `C2-opening.mp4` (re-recorded): no meter in any shot, HUD back in play.
- **Tests:** test:cutscenes, test:smoke pass.
## 2026-12-18 · N2b (Dilshan PC): teaching moments, help page, full re-test, difficulty pass
- **Goal:** players won't find the N2 mechanics on their own. Teach each one once, re-test everything on merged main, and check that a first-timer isn't caught or grabbed unfairly.
- **Part 1, teaching:** `src/systems/Tutorial.js` shows each tip once (localStorage): a small key card plus a Mara line. It clears when you do the thing, on Enter, or after 9 s. Tips are at least 12 s apart and never during cutscenes, terminals or QTEs; a more situational tip jumps the queue. The tips: crouch (first Echo near after the first fight), hide (a spot within 5 m with an Echo near), lure (within 4 m of the first ammo crate), stun (an Echo in the facility), jam (near a node console in the boss fight, or after 30 s), glow (the boss first covers its crystals). Pause menu: **? HELP** (also the `?` key) lists every control plus "How to survive". The main-menu Controls panel lists the new keys. The old one-off hide hint and jam bark are folded in. `npm run test:tips`.
- **Part 2:** new line `n_tip_crouch` (MARA, whisper); VO requested in docs/NIGHT-PLAN.md. Every other id the N2 code calls already exists.
- **Part 3:** full suite on merged main (after C1/N4): smoke, opening, death, facility, tunnel, reactor ×2, stealth, tips, cutscenes, audio, fullrun (no falls, mid estimate 15:02), fps (every area ≥ 58 on Medium; forest draws went from ~99 to ~182 with the new forest content, fps unchanged). All pass. The only failed sound is the missing `vo/n_tip_crouch` (requested).
- **Part 4, difficulty** (`scripts/difficulty.mjs`, headed, `&qte=manual`, plays like a first-timer):
  - Before: walking upright past patrols got you heard at ~4.3 m (fair). Grab: a casual 4 presses/s failed. Locker: a player holding their breath correctly still got found, because 5 s of breath ran out while the Echo walked over, listened 3.2 s and then stood at the door.
  - Fixes: breath 5 → 8 s, regen 0.35 → 0.6/s, the prompt at 2.6 m (was 3.2); the Echo listens 2.6 s, then walks away. Grabs 35 % → 25 %, 20 → 25 s apart, 3.5 s window, 0.14 per press, decay 0.15.
  - After: walk heard at 4.2–4.3 m; careful crouch 0/3 heard; grab breaks free at 4/5/6 per s (2.5/1.8/1.5 s); locker safe with 4.5 s of breath left.
  - Bug found: `Echo.dispose()` left the physics capsule in the world, so a mid-scene `enemies.clear()` left invisible blockers. It now removes body, collider and controller (only from the live world).
- **Tools:** Claude Code (Opus 5.5), Playwright.

## 2026-12-18 · Mara talks less: dialogue gate + cuts (Sun)
- **Feedback:** Mara talks all the way through the game; silence and atmosphere should carry the horror.
- **Built:** `src/systems/DialogueDirector.js`. It's a gate inside `DialogueSystem.say`, so every MARA/ELIAS play call goes through it (scenes, StoryDirector, SelfTalk, tips, puzzle hints, boss barks). Priorities, cuts and shortenings live in `src/data/linePriority.js`; the full list with triggers is in `reports/MARA-lines.md`.
  - **STORY:** always plays. Three long ones (f_mara_01, f_mara_key, r_mara_08) now stop at a sentence end, inside a pause, with the same voice file.
  - **HELP:** the on-screen key prompt only. Mara says a tip once, after two fails (hurt, grabbed, spotted) or N s stuck, in a quiet moment. Puzzle hints still come at 20 s.
  - **FLAVOUR:** never within 45 s of another Mara line, never while hiding, grabbed or hunted.
  - **Boss:** at most 3 Mara lines (intro, "wait for the glow" once, phase 2).
  - **Elias:** FLAVOUR lines 30 s apart and quiet while hiding.
  - Dropped lines still run their onStart/onEnd (objectives, the choice prompt) and emit `dialogue:gated`. Cutscenes and signal memories are not gated.
- **Cut:** 13 Mara lines that duplicated another line or talked over hiding, grabs or the boss: f_mara_guard, fa_mara_04, t_mara_02, t_mara_09, r_mara_boss, 3 boss crystal barks, b_mara_03, n_hide_02/03, n_qte_03, n4_relay_mara. Also Elias self-talk 15 → 10 plus 4 Elias barks. Line ids and voice files are kept.
- **Result (bot fullrun, cutscenes skipped):** Mara 26 → 13 lines, Elias 17 → 13 (self-talk/flavour 6 → 2), 17 lines held back. Non-STORY Mara lines within 45 s of another: 15 → 0. Bot play time 4:49 → 3:34 (less waiting on dialogue).
- **Problem:** the 45 s gap first counted from when a line was queued, so a hint played 40 s after a queued STORY line had started. **Fix:** the gap now counts from `dialogue:line`.
- **Tests:** new `npm run test:gate` (8 rules). test:opening, test:reactor, test:audio, test:facility (no longer waits for the cut fa_mara_04), `npm run n4 relay` (lamps now in silence) and test:fullrun pass. test:fullrun now logs every line to `reports/MARA-fullrun-*.json`.
## 2026-12-18 · Forest draw calls back under budget (Dilshan PC)
- **Goal:** the forest grew from ~99 to 182 draw calls tonight (wreck, trail lamps, relay, memories, hide spots, decals, cold open). Target hardware is Intel Iris Xe: forest ≤ 100, other areas ≤ 90.
- **Measured with** `scripts/draws.mjs`: one frame per spot, every draw call attributed to its object (main + shadow pass). Before → after (headless): forest start 188 → 100, wreck 103 → 71, tower 128 → 99, cabin 106 → 89, facility 97 → 54, tunnel 70 → 51, reactor 73 → 69. Headed fps.mjs (max over a ±50° sweep): start 102, tower 99, deep 100; 59.9 fps everywhere on Medium (1 % low ≥ 58).
- **Built:** `src/core/DrawBudget.js` handles every mesh/sprite/points under the scene root:
  - Faded-out objects (opacity 0, or no colour + depth writes) are skipped. three.js still drew the invisible memory ghosts, hit spheres, unlit lamp glows and cold-open headlight cones.
  - Anything whose nearest point is lost in the fog is skipped (< 5 % colour left, small props < 12 %, glowing ones 2–4 %).
  - Small props stop casting moon shadows past 15–22 m.
  - Culled objects go to a spare layer rather than `visible = false`, so game code keeps control of visibility; interaction / weapon / footstep raycasters still see that layer.
  - `mergeByMaterial(group)` merges static props per material (matching GLB-clone materials by signature).
- **Batched:** trail lamps (6 × 6 draws → 3 + glow batch), the wreck's 26 smoke sprites (→ 1 instanced draw, GlowBatch now takes a texture / blending), stump-radio halos → glow batch; roadblock, road sign, relay box, crate stack merged; Echo eyes (2 spheres + 2 halos → 1 + 1, every enemy); pickups only drawn within 40 m.
- **Tests:** smoke, opening, stealth, tips, cutscenes, fullrun all pass (fullrun estimate 15:13 mid).


## 2026-12-18 · C3 part 1/3/4: cutscene UI polish, Ending B eye, opening archive (Sun)
- **Feedback:** the HEART/CHOICE scenes work, but the rest felt off. The cutscene UI looked cheap: a square radio box, title cards in boxes, "CONTACT LOST" as plain text. Shots hard-cut from one to the next, the map and the MARA tape looked bad, and the Kessler line ("give it people to listen to") didn't say what Lullaby really is.
- **UI (src/systems/Cutscene.js, archive.js):**
  - Thin Rajdhani 300 titles with wide tracking that breathe in (blur, then sharpen) and tear now and then like a signal; a hairline under them; no boxes.
  - Letterbox with a soft edge and a vignette. A quiet "SPACE · SKIP" with no key box, also in the endings.
  - The ending cards match the menu.
  - Archive/VHS overlay: full-frame footage, subtle scanlines, a rolling band, timecode, REC dot, and a line waveform instead of a box.
  - The audio-log "radio" is a round dial ring with a live radial waveform.
- **New transition:** `shot.in` = seconds of cross-dissolve. The last frame of the outgoing 3D shot is snapshotted, then softens and fades over the next shot. Used photo → map → MARA tape.
- **Opening archive (src/cinematics/archiveViz.js):** two animated displays instead of still images and text.
  - **Project Lullaby link schematic:** sleepers in their tubes; each mind's signal runs down through the rock into Subject 0, which breathes slower as the sync rises. Kessler's line now says it: "No machine can hold it down there. A hundred sleeping minds, linked as one, can." Re-voiced with the same voice and levelled.
  - **Mara's beacon on a tracker map of Blackpine:** radar sweep, signal bars falling, the blip dies, CONTACT LOST at her last fix. This replaces the big red text card.
- **Car clues (src/scenes/forest/crash.js):**
  - Elias's map: aged folded paper, contours, a river, roads, three years of crossed-out circles with dates ("OCT 47 — nothing"), and tonight's zone ringed hard ("her voice? static here").
  - Masking tape with torn ends, "MARA" in marker and an arrow, now on the dash pointing at the radio.
  - A wire paperclip instead of a grey box on the photo.
  - Warm low light and per-prop exposure (the map was blown out, the tape was neon green).
- **Ending B eye (src/cinematics/stage.js):** a floor grate over an almond eye with a slit pupil, light shafts rising through the bars, and soft dust falling on each rumble, then black → title → "Something is waking."
- **Tests:** test:cutscenes (coldopen, opening, heart, choice, endingB; camera rules pass), smoke, test:opening, test:reactor, test:audio, test:gate pass. Videos: reports/C3-*.mp4.

## 2026-12-18 · C3 part 2: Ending A "The Silence Ends", peaceful epilogue (Sun)
- **Brief:** don't show the car; show the result of the choice, the world getting its peace back, in fixed shots. Bittersweet: the world is saved, Mara stays.
- **New EpilogueScene** (src/scenes/EpilogueScene.js): a small dawn valley of its own: a meadow ridge, forest, the radio tower, the cabin with the facility hatch, and a town down in the valley. END_A_DAWN has 5 shots (30 s) joined by cross-dissolves, each with a slow straight push-in:
  1. **dawn:** the forest from the ridge. Every scene material runs through a saturation grade, so the trees start grey and cold, and colour flows back in as the sun comes up on them. Mara: "You did it, Dad. I can hear the world again."
  2. **tower:** low, looking up the tower; a flock (12 birds, bent "M" wings, flapping) crosses the frame; birdsong swells.
  3. **facility:** the cabin and the hatch (warning sign, striped frame), quiet in low morning mist.
  4. **town:** gabled houses with tiled roofs and chimneys, a church spire and a water tower; the windows light up one by one. The score steps back, and a soft old song plays from a radio somewhere (`src/audio/radioSong.js`: band-pass, soft saturation, a flickering static bed).
  5. **radio:** Elias's radio on a rock, its little screen reading MARA · CH 07, the signal line flat. One last breath of static ripples the line once, the LED flickers, then nothing (`radio_silent` mark). Fade to black, then the title card.
- The light runs through the whole epilogue: the sky lifts from night blue to a warm horizon, the sun warms, and the haze goes from cold grey to peach.
- **New audio** (ElevenLabs, from sounds.js): `radio_song_dawn` (30 s, a gentle 1950s-style instrumental) and `dawn_birdsong` (14 s swell).
- `stage.js` now forwards shot stages to the scene (`stageEnter` / `stageUpdate`), so a scene can stage its own shots. EndingSystem preloads the epilogue's models while END_A plays.
- **Tests:** test:cutscenes endingA (camera rules), test:reactor (ending A: sequence → epilogue → title → credits → menu, `radio_silent`), smoke, test:opening, test:audio.
- **Also (other cutscenes):**
  - Cold open: the first shot shows her voice found in the noise. The round dial ring locks onto the words (archive `bare` mode, no chrome) instead of plain full-screen static.
  - END_A dissolves in close on Mara as she becomes light; its first shot pushes in.
  - END_B: the tubes shot pushes in, Mara dissolves in, the grate pushes in. The room's cyan light strips are hidden during the grate shot (they read as a stray diagonal line; found with a hide-and-count pixel probe).
  - HEART/CHOICE unchanged (playtest: good).
- **Tests:** test:fullrun PASSED (no falls, no failed sounds; bot 3:48; Mara 13, Elias 13 lines).

## 2026-12-18 · C3 part 5: final choice without boxes, VO check (Sun)
- **Final choice screen:** restyled from the cinema stylesheet in Cutscene.js (UI.js and style.css are Dilshan PC's and are untouched; EndingSystem loads the sheet before `showChoice`). Two thin typographic options split by a hairline, each letter in a fine ring, a signal line that opens under the hovered option while the other dims. The backdrop is darker and blurred so the type reads over the reactor. Same buttons and A/B keys.
- **VO:** pulled; the "VO needed" list in docs/NIGHT-PLAN.md is still "none open", so there are no late lines to voice. Only the rewritten Kessler line was re-voiced (noted there).
- **Tests:** test:cutscenes choice, test:reactor (both endings through the choice), smoke.
- **Credits roll (endings):** the same cinema sheet restyles it: thin type, the list rolls all the way through (it used to stop half-read) under soft black edges, and MAIN MENU is a quiet text link in the corner instead of a box sitting over the model list.
- **Ending A town:** clapboard siding on the walls and tile rows on the roofs (small tiling canvas textures, world-space UVs, so every house shares one scale). It reads as a real town in the morning haze instead of flat boxes.

## F1 — gun to fight, radio visibility, radio switch, trail lamps (18 Dec)
- **F1 part 1:** the first Echo claws out 2–3 s after the emitter pickup (was 5–8 s), 7.5 m away in the player's view (it tries the view heading, then fans out ±60° within the corridor with a clear line of sight; the road is the fallback). test:opening checks ≤3.6 s, ≤9.5 m and in view.
- **F1 part 2:** the hood radio reads from the spawn: 1.55× size, a soft green dial bloom, a green/amber light pool on the hood, a red TX LED that blinks with every crackle, louder HRTF static from the radio, and a roomier "E — Pick up the radio" prompt (3 m). reports/F1-radio-spawn.png.
- **F1 part 3 (radio switch):** src/systems/RadioSwitch.js (owned by DialogueDirector, `game.radio`). V turns the radio on/off; off by default after first contact (new STORY line f1_mara_radio: "When they're near, switch me off. They hunt the static."). With it off, Mara's STORY lines wait: INCOMING SIGNAL chip (bottom-left, own CSS) blinks with a double beep every 3 s, the objective box reads "Turn on the radio (V)" (display only, the real objective + checkpoint stay), Elias nudges (f1_elias_radio_1/2, voiced + levelled); V plays them and whatever they chain. HELP/FLAVOUR Mara lines are dropped. On = static crackle + a 6 m player noise every 0.8 s (NoiseSystem): Echoes hear it. Cutscenes/memories/cold open ignore it. Controls + help list V (one line in MainMenu.js). Test bots press V on INCOMING and switch off after (scripts/lib/radioBot.mjs). reports/F1-radio-incoming.png, F1-radio-on.png. smoke + opening pass.
- **F1 part 4 (trail lamps):** the "bubble" glows are gone. Each trail lamp is a short dark-metal post with a foot plate, a caged bulb (4 bars + ring) under a small cap; lit, it lays a warm pool on the ground and a faint fog shaft (instanced, additive, per-lamp colour), with a subtle flicker and rare short dips. One merged mesh + 3 instanced draws for all lamps. The relay tuning already uses the shared FrequencyPuzzle UI. reports/F1-trail-lamps*.png; n4 relay check passes.
## 2026-12-18 · N2c (Dilshan PC): boss threat + pathing, crystal colours, boss bar, Echo AI pass
- **Boss pathing:** the Listener detects when it is walking but not getting anywhere (< 30 % of its speed for 0.45 s against a console, pillar or the railing) and detours along the ring tangent for 0.9 s, alternating sides. In a 40 s headed run (`scripts/ai-check.mjs boss`) it was stuck 0.3–1.1 s in total and took 3–4 detours.
- **Boss threat:** faster (3.1 / 3.8 / 4.4 m/s by phase). Attacks:
  - lunge from 4.8–9.5 m (0.55 s wind-up, 16 damage, a swipe follows if it lands close)
  - 2-hit swipe combo (18 + 15, 0.45–0.55 s telegraph, a 3.3 m arc you can back out of)
  - slam (32) + shockwave
  - charge from phase 2 (28)
  - scream from phase 2: rears up 0.7 s, then shake, 1.6 s screen blur, 45 % move speed, 6 damage up close
  Every wind-up screeches and flares its veins. Shorter recovers in phases 2–3. Heavy steps and shake as before.
  Headed run (first tuning): 8 hits / 159 damage in 32 s on a player who keeps pausing, and the test bot died once at 4 % boss HP, so damage came down to the numbers above. `test:reactor` ×2 then passed (boss down in 39 s / 50 s with the bot's 3× damage, about 2–2.5 min for a player). reactor.mjs now fails fast if the bot dies (it used to hang on the game-over screen).
- **Crystals:** exposed = white-hot core in an amber fresnel outline plus an amber ring pulsing out of it (camera-facing, one draw); covered = dim blue like the body. HUD diamonds are amber.
- **Boss bar:** 448 × 6 px (was 560 × 8), no frame, thinner name.
- **Echo AI (all kinds):**
  - stuck detection: slides along whatever blocks it, alternating sides, and patrol picks a new waypoint
  - flanking: with several hunting, each comes in from its own side (the offset shrinks as it closes)
  - a step-in during the first half of the attack wind-up (backing off still beats it)
  `scripts/ai-check.mjs` (headed, video `reports/AI-*.webm`, frames `reports/AI-*-n.png`), stuck seconds before → after:
  | run | before | after |
  |---|---|---|
  | Echo, hall | 0.2 | 0.1 |
  | Brute, hall | 0.2 | 0.1 |
  | Crawler, hall | 0 | 0 |
  | Echo, generator-room door + corridor | 3.9 | 2.0 |
  | group of 3 | 3.5 | 0.3 |
  Hits landed in every run (6–20). Stealth states unchanged (`test:stealth`).
- **Also:** DrawBudget never culls an interactable within 8 m of the camera (the facility door prompt failed once). tips.mjs accepts a gated HELP line: the laptop's DialogueDirector only lets Mara say tips when the player is stuck, so the card is the teaching moment.
- **Tests:** reactor ×2, stealth, facility, tunnel, fullrun (mid 14:22), tips, smoke: all pass.

## 2026-12-18 · QTE struggle polish (Dilshan PC)
- **Goal:** the grab QTE was "tap E under a plain bar". Make it a physical struggle and polish the other QTEs. Difficulty unchanged (4 presses/s breaks free in about 2.5 s).
- **Grab:** the camera snaps onto the Echo's face (−14° FOV zoom, dutch tilt, tremble), 0.3 s slow-mo, heavy shake, pulsing red edge vignette with blurred edges, shriek + breath + heartbeat every 0.45 s.
  - Each E: the hands punch forward, the camera jolts in, static bursts off its chest, a grunt crackle, the icon pulses.
  - Between presses the Echo pushes the camera back.
  - Win: a big shove (2.2 m), a 0.25 s slow-mo beat, a flash, then the camera eases out facing it.
  - Lose: damage, a red flash, the camera knocked sideways.
- **Prompt:** a round key icon. Mash: the ring fills with your progress (drains when you stop) and a faint outer arc shows the time. Timed (rockfall, boss slam): an amber ring closes in on a dashed mark round the key. The bar is gone.
- **All QTEs are E only** (feedback): grab + jammed door = mash E; rockfall + boss slam = press E when the closing ring reaches the mark (the last 60 % of the window; an early press is a miss). Interaction prompts pause during a dodge so the same E never also opens a console. Space keeps jump + holding the breath. Help page, Controls panel and README updated.
- **Door:** "FORCE THE DOOR" uses the same ring, with hands straining (small punches + tremble). Dodges roll the camera to the side.
- **Clip:** `scripts/qte-clip.mjs` → `reports/QTE-grab.webm` + frames (`QTE-grab-*.png`, `QTE-dodge.png`).
- **Tests (QTE polish):** smoke, stealth, tunnel pass; reactor's boss fight passes (boss down in 19 s). facility and the end of reactor fail on F1's radio switch (Mara lines wait for the radio, "expected both MARA facility lines", "r_mara_08 finished"): the facility/reactor bots need the radio on (scripts/lib/radioBot.mjs), not a QTE issue. stealth.mjs keeps the scanner on a moving Echo while tuning (the F1 radio noise draws it). Fixed: the struggle no longer turns the player 0.35 s after release (it overrode where the player/bot had turned).

## 2026-12-18 · fix: Heart lines ignore radio switch + bots use radio (Dilshan PC)
- `RadioSwitch.blocks()` never blocks in the reactor (THE HEART) or the epilogue: Mara is there as a hologram, so r_mara_06/07/08, the choice and the endings play like cutscene lines. One condition, no other change to the radio code.
- facility.mjs and reactor.mjs start `scripts/lib/radioBot.mjs` (V on INCOMING SIGNAL, off afterwards) like the laptop's bots. facility.mjs counts Mara lines the gate dropped or held because the radio was off (non-STORY lines are dropped by design).
- Tests: facility, reactor, stealth, smoke pass (reactor #2 + fullrun after the push, see the report).

## 2026-12-18 · pitch: mentor feedback round (Dilshan PC)
- New slide 3 "MENTOR FEEDBACK → WHAT WE CHANGED": six rows with icons (cold-open hook, gun + first fight, sound-hunting stealth, E-only QTE struggles, more frequency incl. the radio switch, cinematic story) over a 3-clip strip.
- New clips (scripts/capture.mjs, 1280x720 H.264, ≤3 MB): 10-cold-open (the real NEW GAME flow), 11-hide-locker (tunnel locker, an Echo listening, hold breath), 12-grab-qte (mash E). 07-boss re-recorded: the amber crystals and the Listener closing in.
- Story slides: Mara has been missing for 3 years and Elias catches her frequency tonight; Ending A = dawn, a town lighting up, the radio silent. Boss slide: lunges, swipes, slams, amber crystals. Tech slide: ≈14:30 playthrough, ≤100 draw calls a frame, 12 automated test suites (no hardware/FPS numbers). New speaker notes on every changed slide.
- `node scripts/pitch-shots.mjs --prefix=deck`: 11 slides, every video plays, no text over a video, nothing off-stage, N + F work → reports/deck-*.png.

## C4 Ending B — something under the grate (18 Dec)
- The single eye became a creature: eight slit-pupil eyes in dark flesh with heartbeat-pulsing red veins; the small ones snap open one after another and blink, the great one rolls open last; seven black jointed legs twitch and scrape under the grate; the light shafts and dust turn red (src/cinematics/stage.js buildEye).
- Sound: endB_growl (creature waking, 1.0 s) and endB_sting (world-ending braam, 3.4 s) on top of the rumbles; generated with gen:audio, wired as cutscene sfx events in AudioManager.
- The earlier test:reactor timeout was the radio switch holding Mara's Ending B line (fixed by Dilshan in e666c66), not this effect. Tests: test:cutscenes endingB PASS, test:reactor PASS (both endings → menu). reports/C4-endingB.mp4.
- Ending A's network shot is still only in the stash "C4 endings + bot fixes (WIP, after deadline)", not applied.
- **Pitch deck: two-endings slide** (slide 6, after The Choice): "How it ends", Ending A and Ending B side by side as looping clips (pitch/clips/13-ending-a, 14-ending-b, cut from reports/C3-endingA.mp4 and C4-endingB.mp4, ~1 MB each) with blue/red captions and speaker notes. pitch-shots check: all 12 slides OK (2/2 videos playing, min text 28 px, no overlap).

## Controller support (18 Dec)
- src/core/Gamepad.js (one hook line in Input.js): standard-mapping pads feed the existing key/mouse state, so every system works unchanged. L stick move, R stick look (curved, deadzone), RT shoot/charge, LT lure/stun, A jump/dodge/hold breath, B crouch, X interact/QTE, Y scanner, LB flashlight, RB radio (V), L3 sprint, D-pad weapons, Start pause. Menus still use the mouse. Controls/help list it. Checked with a simulated pad (moves + turns); smoke passes. Build: builds/itch-06.zip.
- **Controller prompts:** src/ui/PadGlyphs.js. While the pad is in use, every on-screen key label shows the pad button (E→X, R→Y, V→RB, F→LB, Space→A, LMB→RT, RMB→LT, C→B, Shift→L3, Enter→VIEW, Esc→START, 1/2→D-pad, puzzle A/D→L stick) in key caps, hints, tips, the radio chip and [X] tokens in toasts; back to keys on the first key press / mouse move. View (Back) now skips tips (Enter). The choice A/B letters and the Controls page are left as they are. reports/F1-pad-glyphs.png. Live itch build (itch-06) checked: no errors, no failed requests, the pad moves/turns. Build: builds/itch-07.zip.
- **Pitch deck updated:** controller support on the Tech slide (+ notes), Ending B caption "something with many eyes wakes below", AI stats from the repo (127 voice lines, 171 sound effects, 30k lines of game code). pitch-shots: all 12 slides OK.

## Controller menus + Mara speaks without the radio (18 Dec)
- **Controller in menus:** with no pointer lock (title, pause, loading) the pad sends the keys the menus already use: D-pad / left stick up-down (with repeat), A or Start = Enter, B = Escape. In play it sends real key events (so cutscene hold-to-skip, press-skip and tips hear it); mouse buttons stay direct. A press that switches menu ↔ play is ignored until released (Start no longer pauses and resumes in one press). Pointer lock needs a click, so a game started or resumed from the pad runs without it (Input #padLock); the first real key or click hands back to keyboard + mouse.
- **Menu fix (MainMenu.js, 2 lines):** the title and pause menus mounted after wiring their keys, so the old screen's cleanup removed the new menu's key handler: arrows / Enter never worked there with a keyboard either. Mount first, then wire.
- **Mara speaks normally (playtest feedback):** players who never turned the radio on missed the story. `RadioSwitch.blocks()` is off (MARA_NEEDS_RADIO = false): Mara's lines play like any other line. V stays as a stealth choice: on = static = Echoes hear you (6 m). Toast, Controls and the deck's mentor slide say so.
- Checked: simulated pad flow (start screen → NEW GAME → hold A skips the cold open → play → Start pauses → A resumes), smoke, test:gate, test:opening pass. Build: builds/itch-08.zip.

## Teaser + presenter chapters (18 Dec)
- **Teaser (pitch/clips/00-teaser.mp4, 19.5 s, 1080p, 13.7 MB):** cut from the game's own footage and sound, in 2.39:1 letterbox. Card "THE WORLD WENT SILENT.", then Mara's radio call over the forest, the tower and the crash. Card "ONE SIGNAL IS STILL CALLING." with Elias, then quick cuts with static flashes: facility, the locker Echo, tunnel, the grab, the boss, the eyes under the grate (endB sting). Title: THE LAST FREQUENCY. Built by scripts/trailer/build-teaser.py (ffmpeg) with cards from scripts/trailer/teaser-cards.mjs (Rajdhani).
- **Presenter chapters (local only):** the title screen gets a CHAPTERS item only when the game runs on localhost and isn't driven by a test browser, so it never shows on itch.io or GitHub Pages. There are 7 checkpoints (data/chapters.js): THE CALL (first Echo), DEAD AIR, BELOW ZERO, PROJECT LULLABY (lab), THE DEEP (tunnel), THE LISTENER (boss), THE LAST FREQUENCY (choice → both endings). Each loads like CONTINUE (Game #menuChapter) and hands over the emitter and scanner after the forest. Mouse, keyboard or pad (up/down + A) in the list. All 7 load into play with no errors; smoke + gate pass.
