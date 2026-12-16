# 01 · Foundation + player (2026-12-16, commit cdecf36, builds/web-01.zip)

**Works (verified in headless Chromium, 0 console errors)**
- Vite 8 build with `base './'`. `npm run test:smoke` passes, and the zip has `index.html` at its root.
- Forest test scene: fog, moon and stars, instanced pines, moon shadows that follow the player, flashlight (F), bloom/vignette/grain/SMAA.
- Rapier character controller: WASD, mouse look, sprint, jump, autostep, slopes, head bob, footstep/land events.
- E-interaction with an occlusion check and prompt. Scripted run: sign → gate → facility → terminal door → reactor → console → ending card → forest.
- Quality Low/Med/High, chosen in the pause menu (Esc). The auto-drop fired correctly in the slow headless run. F3 debug overlay is hidden by default.
- Asset manifest: GLBs, textures and audio are used as soon as the files exist, with no 404s. `npm run optimize` was tested on a sample GLB.

**Stubbed**
- Scanner (signal strength math only, no UI/audio), emitter weapon (pulse event and view-model kick only), Enemy base class (nothing spawns).
- Ending system (one title card, then restart).
- Facility and reactor are box-built placeholders. No audio files or textures exist yet, so the game is silent and uses flat PBR colours.
- No HDRI support yet (`public/assets/hdri` is unused).

**Likely FPS on Iris Xe at 1080p (estimate, not measured: headless used software WebGL)**
- Forest: ~80 draw calls, ~35k triangles, 1024 shadow map, half-float post chain.
- Expect about 50–60 FPS on Med (0.8 scale), 35–45 on High, 60 on Low. Indoor scenes should run faster (no shadow pass).

**Next steps**
1. Add `GAME_DESIGN.md` + `CLAUDE.md` to the repo (still missing), then append the folder map to CLAUDE.md.
2. Measure real FPS on Iris Xe (F3) and tune the presets.
3. Tripo models (radio/emitter, forest props, facility kit) via `optimize`. ElevenLabs ambience and footsteps.
4. Scanner UI and audio, enemy behaviour, and the real facility/reactor layouts from the design doc.
