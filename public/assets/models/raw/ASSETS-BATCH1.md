# ASSETS-BATCH1: forest props (Tripo)

Date: 16 Dec 2026
Source: Tripo Studio MCP (organizer kit account, Pro plan, commercial use)
Settings (all except radio): text_to_model, HD v3.5-20261108, texture on (2K), PBR on, no face limit; GLB export with texture_size 1024 (meshopt-compressed). 2 steps per prop (generate + export). No low-poly/remesh step: triangles are reduced later with gltf-transform simplify.

Suffix added to every prompt: ", realistic, weathered, abandoned, dark muted colours, PBR, game-ready, low poly"

| File | Prompt | Task id (generate) | Model id | Steps | Credits | Triangles | File size | Preview |
|---|---|---|---|---|---|---|---|---|
| radio.glb | old handheld military field radio with a long antenna and a small glowing screen | 01a27d4a-947b-7dfe-81e0-7a9d6abdc688 | pending | 1 (Smart Mesh, 3k) | 115 (Smart Mesh, per Tripo Usage History) | n/a | not downloaded (task unfinished) | n/a |
| emitter.glb | prototype signal emitter pistol, metal body with glowing blue coils and cables | 01a27d4d-4960-75aa-a5a8-ca50194bb908 | 01a27d4f-2af6-7a8a-90c6-5acb6e5c115d | 2 | 45 (model 30 + texture 10 + PBR 5) | not measured | 10.9 MB | see note |
| car.glb | abandoned rusted 1990s sedan, flat tyres, broken windows | 01a27d4d-4c66-71c1-840f-fc74c45ffa25 | 01a27d4e-e4ca-7e32-b48d-2cb2707e705a | 2 | 45 (model 30 + texture 10 + PBR 5) | not measured | 10.3 MB | see note |
| tree_dead_01.glb | dead leafless pine tree, twisted bare branches | 01a27d4d-4f2a-7eaf-a052-2bd5f20aa68e | 01a27d4e-7562-7894-8c3c-55511e60fa9e | 2 | 45 (model 30 + texture 10 + PBR 5) | not measured | 6.5 MB | see note |
| tree_dead_02.glb | dead tree trunk snapped in half, bare branches | 01a27d4d-52e9-706d-bccb-37d43acad5fe | 01a27d4e-a13d-71a2-ac3c-e2a20a1a1286 | 2 | 45 (model 30 + texture 10 + PBR 5) | not measured | 7.3 MB | see note |
| tree_dead_03.glb | tall thin dead birch tree, peeling bark | 01a27d4e-22df-7bf5-b757-58d86b86ee07 | 01a27d4f-7260-777a-8236-3f68af3ef344 | 2 | 45 (model 30 + texture 10 + PBR 5) | not measured | 7.2 MB | see note |
| rock_01.glb | large mossy boulder | 01a27d4e-2591-77a6-8cf9-c77bd01739bb | 01a27d50-544c-7850-b690-f63a26601332 | 2 | 45 (model 30 + texture 10 + PBR 5) | not measured | 11.2 MB | see note |
| rock_02.glb | cluster of small flat rocks | 01a27d4e-286c-7927-8fc1-b81180a60c0d | 01a27d4f-f026-7e26-a04a-93e57d6e7130 | 2 | 45 (model 30 + texture 10 + PBR 5) | not measured | 10.6 MB | see note |
| cabin.glb | small wooden radio station cabin, metal door, one window, antenna on the roof | 01a27d4e-2b2a-7189-93e8-1edd93815d31 | 01a27d50-1b16-7196-b33d-e9e4da507613 | 2 | 45 (model 30 + texture 10 + PBR 5) | not measured | 9.5 MB | see note |

Notes
- Credits: from Tripo Usage History (provided by user), not from the MCP task info.
- Triangles: GLBs are meshopt-compressed; measure with `gltf-transform inspect`. Expect these to be far above the 2k-8k targets until simplified.
- Preview: tripo_get_model_asset returns only short-lived signed image URLs (expire 17 Dec 2026), so they are not stored here. Fetch a fresh one with the model id.
- Radio: still unfinished when this file was written; not downloaded.

night.hdr | Poly Haven "Rogland Clear Night" (Greg Zaal) | CC0 | 16 Dec
textures/bark | Poly Haven "Knotted Pine Bark" | CC0 | 16 Dec
textures/concrete | Poly Haven "Concrete Layers" | CC0 | 16 Dec
textures/metal_rust | Poly Haven "Rusty Metal 05" | CC0 | 16 Dec
textures/metal_floor | Poly Haven "Metal Plate" | CC0 | 16 Dec
textures/ground | Poly Haven "Forrest Ground 01" | CC0 | 16 Dec
