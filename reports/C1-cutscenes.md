# C1: cinematic cutscenes redo, crashed car, hologram figure (2026-12-17)

- Tripod camera in Cutscene.js; `npm run test:cutscenes` records and checks every frame (with a drifting-camera self-test): PASSED.
- New cold open, archive OPENING, fixed HEART / CHOICE / END_A / END_B. Videos and stills: reports/C1-*.
- Car: crumpled, cracked windshield, smoke, glass, hazards, leaning into a tree; same wreck in the epilogue.
- lost_sleeper.glb replaces the capsule figure (10,000 tris, 1.75 m). Placeholder only if the file is missing.
- Tripo tasks: generate 01a284ba-16e3, rig 01a284bb-b8f4, Idle 01a284bc-7588, export 01a284be-fa10. MCP reports no credit cost.
- Tests: smoke, opening, fullrun passed. reactor: bot died in the boss fight once, passed on rerun. n1 passed (updated).
- Not done: Mara does not smile (no face rig).
- VO needed: n_hook_mara_call.
