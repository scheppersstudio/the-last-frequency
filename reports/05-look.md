# 05 Look-dev + perf (forest, Medium, 1080p)

| View | Draws before → after | Tris (incl. shadows) | FPS before → after |
|---|---|---|---|
| start | 58 → 56 | 1,860k → 187k | 34 → 44–47 |
| mid-path | 109 → 89 | 1,869k → 281k | 42 → 47–52 |
| tower | 92 → 73 | 1,866k → 218k | 25 → 53–55 |
| cabin | 93 → 73 | 1,838k → 134k | 37 → 53–56 |

- Cause: 192 instanced trees at about 5k tris each, drawn in full in the main and shadow passes. Fix: runtime LOD (`forest/lod.js`, meshopt weld + Permissive simplify, cone/fog culling). Static merges and fewer bloom levels cut draws. Medium scale 0.7 because the GPU is fill-bound.
- Sky: night.hdr dome (20 %, cold tint, horizon hidden in fog) + tinted PMREM env at 10 %. Bigger moon with a halo, low.
- Fog: 3 mist layers, tower fog puffs, red scatter pulsing with the aviation lights.
- Ground: 700 swaying grass/weed cards + 70 fallen branches (1 draw each).
- Lights: cabin window glow; the radio's PointLight becomes the cabin lamp (no extra light). Torch beam cone + dust.
- Grade pass: teal shadows, warm highlights, contrast, edge-only CA. Gentler vignette, finer grain. Scanner at about 40 % with thin blue edges.
- Shots: reports/look-before-*.png / look-after-*.png (`npm run look -- <prefix>`).
- Measured on an AMD Radeon iGPU (Iris Xe class) in headless Chrome. FPS varies ±2 between runs. Start view is borderline.
- No reference images: C:\Projects\refs doesn't exist on this PC.
