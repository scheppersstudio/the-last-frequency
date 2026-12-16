# CLAUDE.md: The Last Frequency

First-person horror adventure for the AI Game Making hackathon (Bangkok Bank × MIT Media Lab, 16–17 Dec 2026). Theme: Save the World.
**Read GAME_DESIGN.md first. Its "HACKATHON BUILD SCOPE" section overrides the full design.**

## Hard rules (breaking them = disqualification)
- JavaScript running in the browser only. No game engines or visual editors (Unity, Unreal, Godot, PlayCanvas Editor, Construct, GameMaker).
- Every library goes in package.json and TECH.md.
- No blood, gore or violent imagery. Echoes dissolve into static.
- Never write tokens, API keys or secrets to any file (Bedrock tokens start with ABSK).
- All code is written during the event, in this repo.

## Stack
Vite + JavaScript ES modules, three.js, @dimforge/rapier3d-compat, postprocessing, howler, @fontsource/rajdhani. Assets: GLB in public/assets/models (raw files in models/raw, optimised with `npm run optimize`).

## Targets
- 30+ FPS on Intel Iris Xe (Chrome/Edge, 1080p). ≤10k tris per character, ≤150k on screen, textures ≤1024.
- Every subtitle/text line names the speaker (MARA:, ELIAS:, UNKNOWN:).
- From New Game: radio speaks ≤10 s, scanner used ≤30 s, first Echo ≤60 s.
- Debug UI only behind F3.

## Every task ends with
1. `npm run build` and `npm run test:smoke` pass (no console errors).
2. Append a dated entry to DEVLOG.md (goal, built, tools/models, problems, fixes, decisions). Update TECH.md / CREDITS.md / PLAYTEST.md if anything changed.
3. Commit with a numbered message and push.
4. Write a short report in reports/NN-name.md (max 25 lines).

## Keep tokens low
Read only the files you need. Don't re-read large files you already know. Prefer small focused edits.

## Folder map

```
src/core      game loop (Game), EventBus, Input, Renderer + Quality presets, Environment
              (fog, moon, shadows), SceneManager (fades), AssetLoader (GLB/meshopt/Draco/KTX2), Physics
src/player    Player (Rapier character controller, head bob, footsteps), Flashlight, ViewModel
src/systems   interaction, scanner, weapon, objectives, dialogue, endings, audio
src/enemies   enemy base class (stub)
src/scenes    BaseScene, ForestScene, FacilityScene, ReactorScene
src/audio      AudioManager (music, ambience, 3D, radio voice fx), VoiceClip, voices.js + sounds.js (ElevenLabs prompts)
src/ui        UI overlay, DebugOverlay (F3), style.css
scripts/      optimize.mjs, smoke.mjs
public/assets models/raw, models, textures, audio, hdri
ai-logs/      exported Claude Code session logs
reports/      smoke screenshot + session reports
```
