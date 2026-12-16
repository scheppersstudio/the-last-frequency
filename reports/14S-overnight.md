# 14S overnight session: summary

**Done (all pushed; build, smoke and opening pass after every part):**
- **A Forest graphics:** instanced glow batch (draws 63–90 → 61–85), weathered car, lit cabin window, blinking tower lights in the fog, moon shafts and haze, procedural rocks, fixed stumps. `14S-before-*` and `14S-after-*`, ≥56 FPS on Medium.
- **B Held items:** wall retract (no clipping), velocity lag, breathing, per-item fill, radio TX and dial LEDs, coil pulse. New `npm run held`.
- **C Audio:** voice ducks music −8.4 dB and ambience −6 dB, master limiter, all 61 voice lines within −22…−20 LUFS, the tunnel has its own bed. Silence gaps are 0 s in every area. test:audio passes.
- **D Length:** new `test:fullrun` goes menu → ending A → menu (passes). First-time estimate is 11:31–18:06, midpoint 14:49, so in range. The tunnel and the ending are the shortest parts.
- **E Docs:** README, docs/DEVELOPMENT, TECH and PLAYTEST, an ai-logs index, a credits check (HDRI row added).
- **F itch:** dist is 61 MB. Smoke passes from a nested itch-like path. `builds/itch-02.zip` is 52.5 MB and valid. Not uploaded.

**Broken / open:**
- A hard-edged dark frame shows when you stand at the forest corridor edge and stare into the tree wall. It is older than this session, and I could not isolate it.
- **The night.hdr credit needs its exact Poly Haven asset name.** Nobody recorded it.
- The 13G and 14S AI logs are not exported yet (`/export ai-logs/...`).

**For Dilshan (`14S-for-dilshan.md`):**
- The tunnel is short: add one more small encounter or a side niche (+30–60 s).
- The ending sequence is about 25 s: add a slower fade and more time at dawn.
- The facility spawn is almost black on Medium.
- Keep the menu `data-a` selectors that the tests use.
