# 04 Forest assets integrated

| Model | Triangles before → after | File KB before → after |
|---|---|---|
| car | 1,945,800 → 4,998 | 10,055 → 205 |
| cabin | 1,973,846 → 7,998 | 9,263 → 178 |
| emitter | 1,945,254 → 2,848 | 10,597 → 280 |
| rock_01 | 1,969,434 → 1,926 | 10,941 → 235 |
| rock_02 | 1,989,860 → 2,170 | 10,375 → 163 |
| tree_dead_01 | 990,676 → 3,526 | 6,340 → 264 |
| tree_dead_02 | 1,228,188 → 5,000 | 7,087 → 254 |
| tree_dead_03 | 1,155,086 → 4,998 | 7,029 → 326 |

- radio.glb is still missing, so the handheld radio is the procedural one.
- Textures wired: ground/path, bark (procedural trees), concrete walls, metal_floor, metal_rust (facility + reactor). ARM maps to AO/rough/metal.
- Fixed: car rotated 90° (it was modelled along X), car collider no longer covers the radio, car albedo ×0.3, UVs in metres on boxes.
- Checked in game: cabin, trees, rocks and car stand on the ground at the right size. The radio now sits on the hood.
- Screenshots: asset-car, asset-trees, asset-cabin, asset-emitter, light-start in reports/.
- FPS (opening test, D3D11, 1280x720, this laptop): ~27 clean run. It read ~20 when another test ran at the same time. This is under the 30 FPS target.
- test:smoke and test:opening pass.
