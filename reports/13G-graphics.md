# 13G facility + reactor graphics pass (2026-12-17)
- Removed the melted/claw Tripo props from these scenes: generator, pipes, cable_bundle, door_security, machinery_hanging. Replacements are procedural (`src/scenes/facility/kit.js`) on the metal_rust, metal_floor and concrete textures.
- Generator: clean procedural machine with grille, radiator, alternator, exhaust, a screen and blinking status LEDs. The generator room has a ceiling fixture with a cold fill light and a red beacon.
- Security door: steel frame that fits the opening exactly, two panels that slide apart into the wall, hazard bands, seam, red/green lamp.
- Lighting: cold hemisphere fill (0.6). Practical lights in the generator room and the antechamber, which follows into the hall. Fixtures have housings, red strips sit in channels, and bloom is capped.
- Dust: about half the count, small soft sprites, only visible near lights.
- Reactor: soft additive beacon cones, framed holo screens instead of flat squares, recessed strip grooves, wall UV variation plus pipes and panels, procedural capacitor pods.
- Listener stand-in: tall thin figure of segmented plates, long arms and fingers, cracked glowing core, signal skips. listener.glb is used if present.
- Budgets (Medium, 1080p): every view is at most 78 draws and runs at 43–60 FPS. Before/after: `reports/13G-before-*.png` and `13G-after-*.png`.
- Tests: build, test:facility, test:tunnel, test:reactor and test:smoke pass.
