# Cutscenes (C1)

Fixed-shot, dialogue-led cutscenes, written as data in **`src/data/cutscenes.js`** and played by **`src/systems/Cutscene.js`**.
Effects that belong to one shot are in `src/cinematics/stage.js`; the archive-footage overlay is `src/cinematics/archive.js`.

## Camera rules (enforced by the player, checked by `npm run test:cutscenes`)
- Every shot is a tripod: one anchor gives position and look target, resolved once at the start of the shot.
- The only movement is a straight push-in along the view axis (`push` metres, at most 0.3 m/s). No pan, roll, drift or orbit.
- Centimetre shake on impacts only. 3–5 shots per scene, each 3–6 s, hard cuts or fades.

| Cutscene | Shots | Where | What |
|---|---|---|---|
| COLDOPEN (17.5 s, any skip key) | 4 | forest, NEW GAME | static and Mara → "2049" → driver's seat of the wreck → the wreck from the road |
| OPENING (28.5 s, hold to skip) | 5 | forest | archive footage: lab, sleepers, reactor (Kessler) → Mara's message → Elias |
| HEART (15 s) | 3 | reactor | walk up to Mara (push 1.7 m) → close on her → hold |
| CHOICE (15.6 s) | 3 | reactor | Mara and the nodes → close → nodes; the choice cards sit on that view |
| END_A (13 s) + END_A_DAWN (16.5 s) | 3 + 3 | reactor, epilogue | hum fades → Mara turns to light → white; the wreck at dawn → dashboard radio → silence |
| END_B (17.5 s) | 3 | reactor | tubes open → Mara → the eye below the grate |

Endings skip with Space / Esc / Enter (EndingSystem). Recordings: `reports/C1-*.mp4`.

The archive stills are in `public/assets/textures/archive/`: `lab.jpg` and `reactor.jpg` from `node scripts/archive-stills.mjs`; `tubes.jpg` is a frame of ending B's sleepers.
