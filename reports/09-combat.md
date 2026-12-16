# 09: combat expansion: ground spawns, THE DEEP, Resonance Cannon, boss

**Build size:** one optimize pipeline for models/raw + models/ext; the game loads only the optimized files. raw + ext are dropped from dist. **dist 199 MB → 58 MB** (models 169 → 17 MB; this includes the 2.9 MB tunnel rock texture; audio 7.7 MB).
**Waves:** WaveDirector + `src/data/encounters.js` (waves, maxAlive, gap, points, triggers). Echoes claw out of the floor or the rock walls with dirt, blue static and a crack decal, and dissolve on death. Only one attacks at a time.
**Variants:** Echo (3 hits) · Brute (×1.3, dark, 6 hits, 25 dmg) · Crawler (×0.9, hunched, fast, 2 hits) · Sleeper (in a tube, wakes on noise, max 3).
**Encounters:** forest hatch lock (88.6 on the scanner, 2 waves while you tune) · facility corridor grates (3), lab ambush (3), sleepers hall (crouch past) · THE DEEP, a 60 m mine tunnel: armory (cannon, doc_06), then a 5-Echo wall ambush incl. a Brute · reactor: boss, then the nodes (1 small wave).
**Resonance Cannon:** 1/2 or the wheel to switch. Hold LMB 1 s to charge, release to fire. 5/8 cells, pickups. HUD shows both weapons and a charge bar. The held model is a procedural placeholder for the teammate.
**THE LISTENER:** top HP bar, hunts by sound, 3 crystals. P1 slam + shockwave ring · P2 roar, red alarm, 2 waves of 3 · P3 charges, double rings. Checkpoint at the start; crates respawn; procedural 4 m body (no listener.glb).
**Audio hooks:** all 15 requested events are emitted. 11 new subtitle lines have no VO yet (listed in DEVLOG).

| View (Medium) | Draws | Tris | FPS |
| --- | --- | --- | --- |
| tunnel arrive / armory / ambush / door | 51 / 43 / 56 / 45 | 21k / 21k / 50k / 49k | 60 / 60 / 56 / 60 |
| boss fight | 77 | 108k | 54 |
| sleepers hall | 45 | 107k | 60 |

**Tests (one at a time):** smoke, opening (hatch waves), death, facility (grates, lab, sleepers), tunnel (new) and reactor (boss with `?smoke&dmg=3`, nodes, both endings) all pass.
**Open:** boss balance at ×1 is only estimated (9 accurate charged beams, about 2–3 min) and needs a human playtest · the test bot "flicks" big turns by setting the yaw (no pointer lock headless) · merged with the teammate's session 10 (new ViewModel): the cannon's visibility is driven from WeaponSystem, ViewModel untouched; forest smoke now 85 draws.
