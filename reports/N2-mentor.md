# N2 mentor round (Dilshan PC): boss fix, noise stealth, hiding, QTE, frequency powers
1. Boss jitter: two causes, measured with `npm run probe:boss` (headed, 10 s video `N2-boss.webm`). Walk/Run Hip tracks popped ~0.25 m at each loop wrap, and enemies moved only in 60 Hz steps with no interpolation. Fixed both, plus an avoid-side flip-flop. Crystal jump on the body: 0.28 → 0.08 m; feet ≤ 4 cm/frame.
2. Crystals: covered while it attacks (dim, 30 % damage); exposed ones pulse with a fresnel shell and a HUD diamond. A hit gives an X hitmarker, flash, shake and `crystal:hit`; a break gives shards, `crystal:break` and `boss:pain`. Mara calls the openings.
3. Noise: `NoiseSystem.js` gives each action a radius (sprint 14 … crouched still 0, shot 22, scanner 6). Echoes are blind: a close or loud noise gets an alert and a hunt; a far one gets investigate → search → lost. HUD waveform meter; `echo:*`, `heartbeat:near`, `noise:ping`.
4. Hiding: 14 procedural spots (facility 5, tunnel 4, reactor 2, forest 3) with a camera inside and a slat overlay. Hold Space to hold your breath; searching Echoes listen at spots and pull you out on a breath.
5. QTE: grabs (mash E), the facility door jam (mash while an Echo claws up), the tunnel rockfall and boss-slam dodges (Space). `?smoke` auto-passes; `&qte=manual|fail`.
6. Frequency: lure beacon (scanner + RMB, 3 charges), tune + stun (RMB, 3 s), boss jam at the node consoles (deaf 5 s, crystals open).
7. Reactor `cutsceneAnchor()` added. Holes: none at 0.1 m in the stairwell or on the reactor ring (`scripts/holes.mjs`), so no collider change; the falls were bot teleports.
8. Tests PASS: stealth (new), smoke, opening, death, facility, tunnel, reactor ×2, fullrun (14:49 mid estimate), fps (≥ 58 on Medium).
9. Bots: death.mjs makes noise at the tower; reactor.mjs logs a heartbeat. One reactor run went silent for 12 min and was stopped; the cause was not found and the reruns passed.
10. Not done: Sun's dialogue/audio files untouched (lines and sounds fire by id); the boss is not lured by beacons (by design).
Screenshots: `reports/N2-*.png`.
