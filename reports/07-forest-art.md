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
