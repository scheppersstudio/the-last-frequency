# 07 forest realism pass

**Goal:** bring the forest closer to the "Dead Forest" reference panel while staying ≥40 FPS on Medium and ≤90 draws.
- **Road corridor:** Poly Haven asphalt with crumbling edges, moss, a faded centre line and puddles that reflect the sky. Something to see every 10–15 m: car, sign, roadblock + dead flare, backpack, stump radio, case, fallen tree, fence.
- **Trees (ez-tree):** 6 variants, about 25 % dead, instanced. Real geometry within 22 m, runtime impostor atlas beyond. Shadows only within 30 m. The Tripo trees are gone; the Tripo rocks stay.
- **Ground:** leaf-litter PBR floor, wet patches; instanced grass, ferns, dead bushes, leaves, logs, stumps and branches, all with wind sway.
- **Sky and fog:** procedural overcast sky with the moon through thin cloud and stars only in gaps. Layered fog, ground mist, fog banks, drifting dust and falling leaves.
- **Spawn view:** down the road to the 35 m tower (4 red lights, moon behind it) and the warm cabin window. The car is crashed half off the road; one headlight flickers on the hood radio.
| View | Draws | Tris (incl. shadow pass) | FPS (Medium, 1080p, AMD iGPU) |
| --- | --- | --- | --- |
| start | 56 → 85 | 187k → 191k | 46 → 50–55 |
| car | — → 58 | — → 165k | — → 58 |
| mid | 89 → 79 | 281k → 198k | 60 → 59 |
| tower | 73 → 72 | 218k → 146k | 60 → 60 |
| cabin | 74 → 76 | 134k → 127k | 58 → 60 |
**Screenshots:** `reports/look07-before-*` and `reports/look07-final-*`.
**Compared with the reference:** much closer in silhouette density, road framing and moon/fog depth. Still flatter: no volumetric light shafts, and the tree impostors are softer at mid range.
**Tests:** build, `test:smoke` and `test:opening` pass. The opening test caught the crash tree blocking the walk from the car; it has been moved.
**07b, free models:** trees are now 5 Sketchfab GLB conifers (about 25% dead), with ez-tree procedural trees only as far fog filler. Also new: car_cadillac crashed off the road, cabin_wood, the tower with 4 red lights, and stumps and fallen spruces as ground detail.
**07b, held items:** the PRC-152 radio (amber screen), gun_emitter (blue coil glow) and a flashlight bottom-left while the torch is on. All three are lit by a dim fill and rim light, as in the HUD panel of gamepic.
**07b, perf:** `npm run look` on Medium gives 70–86 draws and 47–60 FPS. Bark is simplified at runtime, the impostor atlas is kept, and the car, cabin and held items are merged per material.
**07b, fixes:** the car colliders lean outward so the Rapier controller no longer jams beside it, and conifer crowns are kept off the road.
**07b, credits:** all 13 models are in CREDITS.md and the in-game Credits screen (title, author, CC BY 4.0). Screenshots: `reports/look07b-final-*`.
