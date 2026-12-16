# 02 · Forest opening: radio, scanner, objectives, subtitles

**Goal:** a playable opening for Scene 1 (THE DEAD FOREST) that meets the 60-second rule.

**Result (`npm run test:opening`, in-game seconds, scripted walk without sprinting):**
radio line 3.0 s (limit 10) · radio picked up 4.2 s · scanner used 5.5 s (limit 30) · both markings logged 9.9 / 14.8 s · Echo trigger 20.5 s (limit 60) · no console errors.
Screenshots: `opening-start.png`, `opening-scanner.png`, `opening-tower.png`.

**Built**
- `src/data/dialogue.js` (5 lines) + DialogueSystem `play(id)`: optional VO from `audio/vo/<id>.mp3`, otherwise reading time. Subtitles always start with the speaker in caps. Radio lines resolve out of static; whispers are faint italic.
- Objective box top-right: THE CALL → DEAD AIR → THE FIRST ECHO → BELOW ZERO.
- Opening: radio on the car hood crackles at 3 s → E picks it up (view-model) → `[R] SCANNER` hint.
- Scanner (R): dedicated post pass (tint, scanlines, chromatic offset), waveform panel, ambience ducks, beeps speed up as you face the trail. Reveals the particle + footprint trail and 2 frequency markings (147.3, 88.6 in `src/data/signals.js`).
- Procedural dead trees, rocks, car, cabin + hatch, textures and mist. Tripo GLBs / CC0 textures replace them automatically when added.
- 25 m lattice tower with 4 blinking emissive aviation lights. `echo_first_encounter` event + a silhouette that dissolves into static in the flashlight beam. Hatch → facility.

**Budgets:** ~90k triangles incl. the shadow pass, ~100 draw calls. The scanner pass is off when not in use.

**Notes / next**
- Prompt 3: listen for `echo_first_encounter` {position} to spawn the real Echo.
- Headless tests use the GPU (SwiftShader runs at ~2 FPS). `OPENING_SWIFTSHADER=1` forces software rendering.
- Waiting on assets: Tripo models, CC0 textures, VO mp3s, forest ambience.
