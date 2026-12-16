# Creature assets (Tripo)

Source image: ChatGPT concept, 16 Dec (`C:\Projects\refs\echo_concept.png`, WebP data despite the extension). Generated 16 Dec 2026 with the Tripo Studio MCP.

| File | What | Size |
|---|---|---|
| echo.glb | Echo: mesh + 78-joint skeleton + 7 clips (Idle, Walk, Run, Attack, Hit, Twitch, Shamble), textures 1024, meshopt | 2.4 MB, ~17.3k tris (raw; `npm run optimize` simplifies towards the 10k character budget) |
| listener.glb | Listener boss: 78-joint biped + 6 clips (Idle, Walk, Run, Attack, Hit, Roar), textures 1024 | 1.3 MB, 29.7k tris raw -> 9,998 (17 Dec) |
| brute.glb | Brute: 78-joint biped + 5 clips (Idle, Walk, Run, Attack, Hit), textures 1024 | 1.4 MB, 29.8k tris raw -> 9,978 (17 Dec) |
| crawler.glb | Crawler: 52-joint quadruped + Walk (bad retarget, unused: gait is procedural), textures 1024 | 0.9 MB, 29.8k tris raw -> 10,000 (17 Dec) |

## Tripo tasks
| Step | Task id | Settings |
|---|---|---|
| Image to model | 01a27d94-822f-786f-b81c-b719be0ab32f | Smart Mesh Nexus-v2.0-20260801, quad, face limit 10000, texture + PBR. Model 01a27d95-77ad-779e-bf95-b3ffeaed24fc |
| Rig | 01a27da1-2c81-7978-881a-9b461b3c814d | biped, tripo spec. Rigged model 01a27da1-891e-71fb-8091-050c00cbfbd3 |
| Retarget Idle | 01a27da3-357a-7058-ab0d-8e5face69efd | preset:biped:idle |
| Retarget Walk | 01a27da3-37c5-7762-92c6-97b5fa06568f | preset:biped:walk |
| Retarget Run | 01a27da3-3a99-78e8-8213-ced165c06901 | preset:biped:run |
| Retarget Attack | 01a27da3-3ed4-7eba-95c2-589da76cb141 | preset:biped:slash |
| Retarget Hit | 01a27da3-4289-716e-8e46-3602a5905240 | preset:biped:hit_to_body_01 |
| Retarget Twitch | 01a27da3-451f-7748-b0d3-ad976debab59 | preset:biped:freaky |
| Text to motion | 01a27da3-53c5-71fb-bac9-903abcd58a0a | "slow shambling creepy walk, head tilted to one side, arms hanging loose, uneven dragging steps", 6 s |
| Retarget Shamble | 01a27da7-6eda-7d31-b5c4-ca470ef8c476 | motion 01a27da3-60d8-7b6d-998d-5f44fab3b2ef |
| Export GLB | 01a27da8-4bec-7906-b8dc-073d39d4d151 | glb, all 7 retargets baked in order, texture_size 1024 |

## Steps
1. Upload image (signed PUT) -> image to model -> rig (biped) -> 6 preset retargets + 1 text-to-motion retarget.
2. One GLB export with all seven clips. Tripo names them idle.001, walk.001 ... so `node scripts/rename-clips.mjs echo.glb Idle Walk Run Attack Hit Twitch Shamble` renames them.
3. No zombie/creature presets exist in the biped list (100 presets seen); Shamble was generated from text to cover that.

Credits: not reported by the Tripo MCP; check the Tripo Studio dashboard.

The 17 Dec creatures (listener, brute, crawler) were generated in Tripo Studio by the team; their task ids were not recorded in the repo.
