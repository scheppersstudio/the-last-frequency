# 15M Mara hologram model

- mara.glb: Tripo image to model (HD v3.1, standard, PBR, 30k faces), biped rig, preset Idle. No paid clips.
- Reference used: Downloads/"Radio Engineer in Utility Gear.png" (mara_ref.png did not exist).
- Optimised 29,914 -> 9,994 tris, 348 KB. mara was already in the optimize.mjs character targets.
- In the reactor: 1.65 m, faces the player, Idle at 0.5x, hologram look and float; capsule fallback kept (not re-tested).
- Screenshots: 15M-mara-before-*.png / 15M-mara-after-*.png.

## Tests
- build: pass. test:smoke: pass.
- test:reactor: NOT passed. Run 1 failed ("died fighting the boss", before Mara appears).
  The reruns were stopped because the machine ran low on memory, so they gave no result.
- So Mara's line, "Make your choice" and both endings are untested with the new model.
- To finish: npm run test:reactor
