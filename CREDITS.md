# Credits

Every third-party or AI-generated asset in the game is listed here.
Code libraries are listed in [TECH.md](TECH.md).

| Asset | Source / tool | Licence | Date | Changes |
| --- | --- | --- | --- | --- |
| Rajdhani font (400/600/700) | Indian Type Foundry via @fontsource/rajdhani 5.3.1 | SIL OFL 1.1 | 2026-12-16 | None (latin, latin-ext, devanagari subsets bundled by Vite) |
| Placeholder geometry (trees, rocks, crates, facility, reactor, radio/emitter stand-ins) | Procedural, written in code (Claude Code) | Project's own | 2026-12-16 | To be replaced with Tripo models |
| Moon, star field, beacon glow | Procedural canvas textures in code | Project's own | 2026-12-16 | |
| Forest props: dead trees, rocks, crashed car, cabin + hatch, lattice comm tower, Echo silhouette | Procedural, written in code (Claude Code) | Project's own | 2026-12-16 | Replaced automatically by Tripo GLBs when added |
| Forest textures: soil, path, bark, planks, mist noise, footprints, frequency markings | Procedural canvas textures in code | Project's own | 2026-12-16 | Replaced by CC0 texture sets when added |
| Radio crackle, scanner beeps, static | Synthesised at runtime with the Web Audio API | Project's own | 2026-12-16 | |
| Echo (procedural fallback body, smoke/static shader), supply case, recharge cells, cellar hatch with warning stripes, emitter bolt + static sparks | Procedural, written in code (Claude Code) | Project's own | 2026-12-16 | Echo replaced by `echo.glb` when added |
| Emitter zap, Echo shriek, radio interference, damage muffle | Synthesised at runtime with the Web Audio API | Project's own | 2026-12-16 | Still used for beeps, static bursts, interference and UI ticks; samples layer over them |
| Voice lines (61: 35 in A1, 26 added in sessions 09/11A; MARA, ELIAS, UNKNOWN, THE LOST) → `public/assets/audio/vo/` | ElevenLabs text-to-speech (Eleven v4 for the 8 key lines, v4 Turbo for the rest). Voices from the ElevenLabs voice library: **Karla – Youthful, Soft, and Breathy** (MARA), **Miles Reed – Calm Grit** (ELIAS), **Tony Smyles – The Art of the Whisper** (UNKNOWN), **Blondie – Whispery** (THE LOST). Prompts/tags: `src/audio/voices.js` | ElevenLabs terms (Creator plan, commercial use) | 2026-12-16 | AI-generated speech. Radio effect (band-pass, light distortion, static bed) and UNKNOWN layering applied at runtime in code. 14S: levelled to −21 LUFS ±1 with ffmpeg (`scripts/audio/level.mjs`) |
| Sound effects (80) and ambience loops (5) → `public/assets/audio/sfx`, `amb` | ElevenLabs Sound Effects (eleven_text_to_sound_v3), prompts in `src/audio/sounds.js` | ElevenLabs terms (Creator plan, commercial use) | 2026-12-16 | AI-generated. Some reused at other pitches in code |
| Footsteps (24) → `public/assets/audio/sfx/footstep_*` | Cut from four ElevenLabs Sound Effects walking takes (prompts `footsteps_walk_*` in `src/audio/sounds.js`) by `scripts/audio/footsteps.mjs` | ElevenLabs terms (Creator plan, commercial use) | 2026-12-16 | AI-generated; replaces the single-step clips |
| A2 sounds (23) → `public/assets/audio/sfx`: footsteps on asphalt, landing, objective chime, Echo hit static, forest / facility / reactor one-shots (owl, distant howl, branch snap, leaves, wind gust, tower creak and static, far thunder, drips, vent, metal bangs, light buzz, far alarm, energy crackle, deep pulse), generator and lamp-buzz loops | ElevenLabs Sound Effects (eleven_text_to_sound_v3), prompts in `src/audio/sounds.js` (A2 section) | ElevenLabs terms (Creator plan, commercial use) | 2026-12-16 | AI-generated. Quiet files levelled with ffmpeg (`scripts/audio/normalize.mjs`) |
| Music (10 tracks) → `public/assets/audio/music` | ElevenLabs Music (music_v2, instrumental), prompts in `src/audio/sounds.js` | ElevenLabs terms (Creator plan, commercial use) | 2026-12-16 (menu theme regenerated 2026-12-17) | AI-generated; crossfaded and looped in code. Main menu theme: 100 s, levelled to −19.5 LUFS with a 1.5 s fade-in for the loop |
| echo.glb (Echo creature, 78-joint rig, 7 clips) | Tripo Studio (image to model, rig, 6 preset retargets + 1 text-to-motion), see `public/assets/models/raw/ASSETS-CREATURES.md` | Tripo commercial (organiser Pro plan) | 2026-12-16 | Optimised to 9,999 tris; clip root-scale fixed at load; 13C signal-creature shader (metalness off, wet roughness, cold rim, pulsing veins, static/glitch), glowing eyes added in code; also the Sleeper (dusty grey until it wakes) |
| listener.glb (Listener boss, 78-joint biped rig, clips Idle, Walk, Run, Attack, Hit, Roar) | Tripo AI-generated (Tripo Studio: model, rig, retargets) | Tripo commercial (organiser Pro plan) | 2026-12-17 | Optimised 29.7k -> 9,998 tris; scaled to 4 m for the boss, turned to face +Z; signal-creature shader (rim, blue veins), chest core + weak-point crystals mounted on the spine in code |
| brute.glb (Brute, 78-joint biped rig, clips Idle, Walk, Run, Attack, Hit) | Tripo AI-generated (Tripo Studio: model, rig, retargets) | Tripo commercial (organiser Pro plan) | 2026-12-17 | Optimised 29.8k -> 9,978 tris; scaled to 2.2 m, turned to face +Z; red-orange veins, eyes and chest core added in code |
| crawler.glb (Crawler, quadruped, 52-joint rig, Walk clip) | Tripo AI-generated (Tripo Studio: model, quadruped rig, Walk retarget) | Tripo commercial (organiser Pro plan) | 2026-12-17 | Optimised 29.8k -> 10,000 tris; 1.8 m long. The Walk retarget folds the body, so the gait (idle/walk/run), lunge and flinch are procedural on its limb bones; green veins and eyes added in code |
| Facility level: walls/floors/stairs, Lost hologram (figure + shader), Listener fallback body, glass tube, puddles, rubble, cables, papers, card reader, elevator | Procedural, written in code (Claude Code) | Project's own | 2026-12-16 | Facility textures: concrete, metal_floor, metal_rust sets in `public/assets/textures` (see the texture rows) |
| Frequency puzzle + document overlays | HTML/CSS/canvas in code (Claude Code) | Project's own | 2026-12-16 | |
| Asphalt 02 (diff, nor_gl, arm, 1k JPG) → `public/assets/textures/asphalt/` | Rob Tuytel, [Poly Haven](https://polyhaven.com/a/asphalt_02) (API download) | CC0 | 2026-12-16 | None; shader adds crumbling edges, moss, centre line, puddles |
| Forest Leaves 04 (diff, nor_gl, arm, 1k JPG) → `public/assets/textures/forest_floor/` | Rob Tuytel, [Poly Haven](https://polyhaven.com/a/forest_leaves_04) (API download) | CC0 | 2026-12-16 | None; shader darkens, adds wet patches and puddles |
| Old Military Crate (glTF 1k) → `public/assets/models/military_crate.glb` (source in `models/ext/`) | Jack Mava, [Poly Haven](https://polyhaven.com/a/old_military_crate) (API download) | CC0 | 2026-12-16 | Closed crate "a" only, re-centred; 10.5k → 4k tris, WebP textures; holds the signal emitter on its lid, soft highlight in code |
| Relay Station 7 dressing: roof mast + dish, generator, cables, door lamp, chain-link fence, warning sign, station plate | Procedural, written in code (Claude Code) | Project's own | 2026-12-16 | |
| 13G facility + reactor pieces: generator, pipe runs, security door (frame, sliding panels, hazard stripes), ceiling fixtures, recessed light strips, framed holo screens + UI atlas, capacitor pods, soft beacon cones, Listener stand-in body (`src/scenes/facility/kit.js`, `src/enemies/Listener.js`) | Procedural, written in code (Claude Code); textures reuse metal_rust / metal_floor / concrete | Project's own | 2026-12-17 | Replace the Tripo generator, pipes, door_security, machinery_hanging and cable_bundle in the scenes (GLBs kept in the repo, unused) |
| Rock Face 03 (diff, nor_gl, arm, 1k JPG) → `public/assets/textures/tunnel_rock/` | Photography Dario Barresi, processing Rico Cilliers, [Poly Haven](https://polyhaven.com/a/rock_face_03) | CC0 | 2026-12-16 | None; THE DEEP mine tunnel walls (noise-displaced in code); since session 14S also the forest rocks (procedural split stones in `src/scenes/forest/rocks.js`, moss baked in vertex colours), which replace the Tripo rock_01/rock_02 GLBs in the forest |
| Night sky HDRI (2048×1024 Radiance .hdr) → `public/assets/hdri/night.hdr` | Rogland Clear Night (`rogland_clear_night_2k`), [Poly Haven](https://polyhaven.com/a/rogland_clear_night) (downloaded by the team on 2026-12-16, commit feefb88) | CC0 | 2026-12-16 | Dimmed, tinted cold blue and faded into the fog as the sky dome; a PMREM of the dome lights the scenes at 10 %. |
| THE DEEP mine tunnel (rock sweep, timber supports, rails, mine cart, lamps, puddles, armory racks, blast door), Resonance Cannon (held + bench prop), Boss Listener body + weak-point crystals, ground-spawn crack decals / dirt / shockwave rings, stasis fields, health + cannon-cell pickups | Procedural, written in code (Claude Code) | Project's own | 2026-12-16 | No `gun_cannon.glb` in models/ext and no `listener.glb` in models/raw, so both use the procedural builds |
| Forest trees (6 variants) + `pine_color.png` needle card | Daniel Greenheck, [ez-tree](https://github.com/dgreenheck/ez-tree) 1.1.0 | MIT | 2026-12-16 | Grown procedurally at load; needles tinted/desaturated; impostor atlas baked at runtime |
| Forest sky (clouds, moon, stars), grass/fern/bush/leaf masks, roadblock/sign textures, dust and leaf particles | Procedural shaders and canvas textures in code (Claude Code) | Project's own | 2026-12-16 | |

## External models (Sketchfab, CC BY 4.0)

Also credited on the in-game Credits screen (main menu + after both endings), from `src/data/credits.js`.
Sources: `public/assets/models/ext/SOURCES.md`.

| Model (title) | Author | Licence | URL | Used for | Changes |
| --- | --- | --- | --- | --- | --- |
| Sci-Fi Corridor - Revisited 2019 | mesh-masters | CC BY 4.0 | https://sketchfab.com/3d-models/e3bc70aa659a4459b8dc29bd563aff08 | Facility corridor tubes (`scifi_corridor.glb`) | Simplified to 14k tris, 512 px textures; instanced + mirrored, darkened, emergency-red light strips |
| Sci-fi lab | a_wilczek | CC BY 4.0 | https://sketchfab.com/3d-models/a676e149e343403bb5e57686f3d31da5 | Facility lab room (`scifi_lab.glb` + `scifi_lab_lod1.glb`) | 180k → 46k tris (LOD1 29.7k), 512 px textures, small glass parts removed, albedo darkened, flickering screens |
| SciFi Reactor Core | iedalton | CC BY 4.0 | https://sketchfab.com/3d-models/b3fe00d6b73841a0b6b3a288efc03668 | Reactor centrepiece (`reactor_core_ext.glb`) | Simplified to 20k tris, 512 px textures; energy shader, halo and rings added in code |
| Reactor chamber, node pylons, beams, barrier, memory fragments, Mara hologram, dawn sky (epilogue) | Procedural, written in code (Claude Code) | Project's own | | Scene 3 + endings | |

## Free 3D models (Sketchfab, CC BY 4.0)

Licence: [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/). Files in
`public/assets/models/ext/` (sources in its SOURCES.md), optimised into `public/assets/models/` with
`node scripts/optimize-ext.mjs` (meshopt, WebP textures ≤1024 px). Also listed on the in-game Credits screen.

| Asset | Title / author / source | Licence | Date | Changes |
| --- | --- | --- | --- | --- |
| pine_01.glb | “Pine Tree” by evolveduk, [Sketchfab](https://sketchfab.com/3d-models/d45218a3fab349e5b1de040f29e7b6f9) | CC BY 4.0 | 2026-12-16 | Forest conifer (variant 2); bark simplified to 1.8k tris at load, tinted darker; impostor baked at runtime |
| spruce_01.glb | “Spruce” by evolveduk, [Sketchfab](https://sketchfab.com/3d-models/a50a5df3164246a5af97992cec33a143) | CC BY 4.0 | 2026-12-16 | Forest conifer (variant 1); bark simplified to 1.6k tris at load, needle cards merged, tinted |
| conifer_01.glb | “Conifer (medium-Poly)” by Sereib, [Sketchfab](https://sketchfab.com/3d-models/38fb9cc46832422fb9bded278134ad83) | CC BY 4.0 | 2026-12-16 | Dense dark conifer (variant 0); 7 leaf materials merged onto one alpha-tested material, bark simplified |
| dead_tree_01.glb | “Old tree” by evolveduk, [Sketchfab](https://sketchfab.com/3d-models/3cb4d59eb4844dc4802480e9ee53785e) | CC BY 4.0 | 2026-12-16 | Dead tree (variant 3); bark simplified to 2.2k tris |
| dead_pine_01.glb | “Mid Poly Dead Pine Tree” by sujirour, [Sketchfab](https://sketchfab.com/3d-models/84b73e8b6efb4ca7b47409c89689927a) | CC BY 4.0 | 2026-12-16 | Dead pine (variant 4), the crash tree and the fallen tree across the road |
| car_cadillac.glb | “Dirty Car - Cadillac 75 Sedan 1953” by roh3d, [Sketchfab](https://sketchfab.com/3d-models/e08f2486cc0c49a7a2102561fb9b3377) | CC BY 4.0 | 2026-12-16 | Crashed car at the spawn; meshes merged, alpha-tested, roughness/metal maps dropped, darkened |
| tower.glb | “Broadcast tower (Game ready)” by PT34, [Sketchfab](https://sketchfab.com/3d-models/e0bd9e8f693c496280e0afeb32fece26) | CC BY 4.0 | 2026-12-16 | Comm tower scaled to 35 m; lattice alpha-tested, thin fog; 4 red aviation lights added in code |
| cabin_wood.glb | “Wooden Cabin” by donnichols, [Sketchfab](https://sketchfab.com/3d-models/c90674a377864ac1b8fd141ad1917ee3) | CC BY 4.0 | 2026-12-16 | Cabin at the end of the road; meshes merged, darkened; warm window glow added in code |
| stump_01.glb | “Realistic Cracked Tree Game-Ready prop” by aliosa123, [Sketchfab](https://sketchfab.com/3d-models/b0edfdc157e94ea093ee959c65db38de) | CC BY 4.0 | 2026-12-16 | Broken stumps beside the road (instanced, distance LOD) |
| fallen_spruce.glb | “Fallen Spruce Tree” by kj3987, [Sketchfab](https://sketchfab.com/3d-models/8b1b542d948c418fa78b723040dc7b2d) | CC BY 4.0 | 2026-12-16 | Fallen logs past the corridor walls; scanned ground patch trimmed off at load (instanced, LOD) |
| gun_emitter.glb | “Sci-Fi Style Pneumatic Revolver RX-ZCS” by valterjherson1, [Sketchfab](https://sketchfab.com/3d-models/a454d9835c7344f59676b76d8f2dfdf7) | CC BY 4.0 | 2026-12-16 | Held signal emitter; simplified 19k → 9k tris; blue emissive panels + halos added in code |
| radio_prc152.glb | “PRC 152” by r4m, [Sketchfab](https://sketchfab.com/3d-models/00e19a0326c84dabb2a995d92985470b) | CC BY 4.0 | 2026-12-16 | Held radio + hood/stump radios; screen glows amber (emissive re-tinted) |
| flashlight.glb | “[Horror game] Flashlight [Download Game-ready]” by Wenedi, [Sketchfab](https://sketchfab.com/3d-models/a8def4fb92ee4b3383726d053ff0f0e1) | CC BY 4.0 | 2026-12-16 | Not used since session 10 (the flashlight has no visible model now) |

<!-- asset-batches:start -->

## Asset batches (merged from `public/assets/models/raw/ASSETS-BATCH*.md`)

| Asset | Source / tool | Licence | Date | Changes |
| --- | --- | --- | --- | --- |
| radio.glb |  |  |  | old handheld military field radio with a long antenna and a small glowing screen; Task id (generate): 01a27d4a-947b-7dfe-81e0-7a9d6abdc688; Model id: pending; Steps: 1 (Smart Mesh, 3k); Credits: 115 (Smart Mesh, per Tripo Usage History); Triangles: n/a; File size: not downloaded (task unfinished); Preview: n/a; from ASSETS-BATCH1.md |
| emitter.glb |  |  |  | prototype signal emitter pistol, metal body with glowing blue coils and cables; Task id (generate): 01a27d4d-4960-75aa-a5a8-ca50194bb908; Model id: 01a27d4f-2af6-7a8a-90c6-5acb6e5c115d; Steps: 2; Credits: 45 (model 30 + texture 10 + PBR 5); Triangles: not measured; File size: 10.9 MB; Preview: see note; from ASSETS-BATCH1.md |
| car.glb |  |  |  | abandoned rusted 1990s sedan, flat tyres, broken windows; Task id (generate): 01a27d4d-4c66-71c1-840f-fc74c45ffa25; Model id: 01a27d4e-e4ca-7e32-b48d-2cb2707e705a; Steps: 2; Credits: 45 (model 30 + texture 10 + PBR 5); Triangles: not measured; File size: 10.3 MB; Preview: see note; from ASSETS-BATCH1.md |
| tree_dead_01.glb |  |  |  | dead leafless pine tree, twisted bare branches; Task id (generate): 01a27d4d-4f2a-7eaf-a052-2bd5f20aa68e; Model id: 01a27d4e-7562-7894-8c3c-55511e60fa9e; Steps: 2; Credits: 45 (model 30 + texture 10 + PBR 5); Triangles: not measured; File size: 6.5 MB; Preview: see note; from ASSETS-BATCH1.md |
| tree_dead_02.glb |  |  |  | dead tree trunk snapped in half, bare branches; Task id (generate): 01a27d4d-52e9-706d-bccb-37d43acad5fe; Model id: 01a27d4e-a13d-71a2-ac3c-e2a20a1a1286; Steps: 2; Credits: 45 (model 30 + texture 10 + PBR 5); Triangles: not measured; File size: 7.3 MB; Preview: see note; from ASSETS-BATCH1.md |
| tree_dead_03.glb |  |  |  | tall thin dead birch tree, peeling bark; Task id (generate): 01a27d4e-22df-7bf5-b757-58d86b86ee07; Model id: 01a27d4f-7260-777a-8236-3f68af3ef344; Steps: 2; Credits: 45 (model 30 + texture 10 + PBR 5); Triangles: not measured; File size: 7.2 MB; Preview: see note; from ASSETS-BATCH1.md |
| rock_01.glb |  |  |  | large mossy boulder; Task id (generate): 01a27d4e-2591-77a6-8cf9-c77bd01739bb; Model id: 01a27d50-544c-7850-b690-f63a26601332; Steps: 2; Credits: 45 (model 30 + texture 10 + PBR 5); Triangles: not measured; File size: 11.2 MB; Preview: see note; from ASSETS-BATCH1.md |
| rock_02.glb |  |  |  | cluster of small flat rocks; Task id (generate): 01a27d4e-286c-7927-8fc1-b81180a60c0d; Model id: 01a27d4f-f026-7e26-a04a-93e57d6e7130; Steps: 2; Credits: 45 (model 30 + texture 10 + PBR 5); Triangles: not measured; File size: 10.6 MB; Preview: see note; from ASSETS-BATCH1.md |
| cabin.glb |  |  |  | small wooden radio station cabin, metal door, one window, antenna on the roof; Task id (generate): 01a27d4e-2b2a-7189-93e8-1edd93815d31; Model id: 01a27d50-1b16-7196-b33d-e9e4da507613; Steps: 2; Credits: 45 (model 30 + texture 10 + PBR 5); Triangles: not measured; File size: 9.5 MB; Preview: see note; from ASSETS-BATCH1.md |
| generator.glb |  |  | 16 Dec 2026 | 45; Task id (generate): 01a27d53-c653-7bf8-9c66-5cc6efa7ac9a; Model id: 01a27d56-13cb-766b-a92e-086d9959e9ba; Steps: 2; File size: 11.4 MB; from ASSETS-BATCH2.md |
| terminal.glb |  |  | 16 Dec 2026 | 45; Task id (generate): 01a27d53-c99d-76d4-a052-21d9f346de02; Model id: 01a27d55-9fd7-7e52-8d9e-105605c46c60; Steps: 2; File size: 9.5 MB; from ASSETS-BATCH2.md |
| freq_console.glb |  |  | 16 Dec 2026 | 45; Task id (generate): 01a27d53-cc60-7616-834a-7d000948cf2a; Model id: 01a27d55-9660-719d-acc9-44a2ae3ae376; Steps: 2; File size: 9.9 MB; from ASSETS-BATCH2.md |
| door_security.glb |  |  | 16 Dec 2026 | 45; Task id (generate): 01a27d53-cf25-71f0-b01b-78efd3ed9bb7; Model id: 01a27d55-a299-750a-b3d0-67204d5e5e22; Steps: 2; File size: 10.7 MB; from ASSETS-BATCH2.md |
| containment_tube.glb |  |  | 16 Dec 2026 | 45; Task id (generate): 01a27d53-d1ea-73e6-875d-5c2caea52e8e; Model id: 01a27d55-8900-79a0-89e7-e5c244b1f8f4; Steps: 2; File size: 10.2 MB; from ASSETS-BATCH2.md |
| lab_table.glb |  |  | 16 Dec 2026 | 45; Task id (generate): 01a27d53-d4d5-7d78-ae21-491d9f456b7e; Model id: 01a27d55-cce5-7094-95f9-21a623b4ff3b; Steps: 2; File size: 9.8 MB; from ASSETS-BATCH2.md |
| server_rack.glb |  |  | 16 Dec 2026 | 45; Task id (generate): 01a27d53-db48-78e8-abd1-15d89d4e8bc1; Model id: 01a27d55-8888-78d4-baef-bd08c91fa59f; Steps: 2; File size: 9.0 MB; from ASSETS-BATCH2.md |
| pipes.glb |  |  | 16 Dec 2026 | 45; Task id (generate): 01a27d53-de0e-7858-a1d8-40c5ab20d850; Model id: 01a27d55-df54-70f8-a135-bc913f5114e6; Steps: 2; File size: 10.6 MB; from ASSETS-BATCH2.md |
| access_card.glb |  |  | 16 Dec 2026 | 45; Task id (generate): 01a27d53-e324-713b-88df-d6287d27c9fd; Model id: 01a27d55-9dcb-7e8c-ace6-28a38759ad87; Steps: 2; File size: 9.9 MB; from ASSETS-BATCH2.md |
| warning_sign.glb |  |  | 16 Dec 2026 | 45; Task id (generate): 01a27d53-e5d4-7c1c-b95b-4e6c8488d71f; Model id: 01a27d55-d688-776c-bce2-fbb3ef2d0737; Steps: 2; File size: 10.0 MB; from ASSETS-BATCH2.md |
| reactor_core.glb |  |  | 16 Dec 2026 | 45; Task id (generate): 01a27d5b-a77b-77b2-a64b-d9fdef32b61d; Model id: 01a27d5e-0185-7380-9c1b-569783afb9c1; Steps: 2; File size: 11.6 MB; from ASSETS-BATCH2.md |
| control_panel.glb |  |  | 16 Dec 2026 | 45; Task id (generate): 01a27d5b-ab47-7347-a770-6aec34cd3399; Model id: 01a27d5d-481c-734c-bc75-83dc7a61dd6d; Steps: 2; File size: 9.8 MB; from ASSETS-BATCH2.md |
| machinery_hanging.glb |  |  | 16 Dec 2026 | 45; Task id (generate): 01a27d5b-afa3-74cd-a3c7-f2e676b5be89; Model id: 01a27d5d-5340-7404-af5c-a5e946e2839c; Steps: 2; File size: 10.2 MB; from ASSETS-BATCH2.md |
| cable_bundle.glb |  |  | 16 Dec 2026 | 45; Task id (generate): 01a27d5b-b458-7553-8090-7d5f7900fd41; Model id: 01a27d5d-c16e-7675-8a7d-4f562fad2cb7; Steps: 2; File size: 11.3 MB; from ASSETS-BATCH2.md |

<!-- asset-batches:end -->
