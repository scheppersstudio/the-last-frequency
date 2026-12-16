# 03 · Combat, Echo, assets, lighting

**Assets:** `git pull` brought none (`models/raw` is empty, no ASSETS-BATCH files), so all screenshots show the procedural fallbacks. The pipeline is ready: `npm run optimize` = meshopt + 1024 WebP + budgeted simplify (tested on a 20k-tri model: 20000 → 2000 / 8000 tris). It also merges the batch tables into CREDITS.md. On load every GLB is centred, grounded and scaled to real size (`core/normalize.js`).

**60-second rule (`test:opening`, play seconds):** radio 3.0 · scanner 6.1 · emitter 17 · Echo trigger 22 (limit 60) · Echo defeated ~28 · hatch → facility ~43. No console errors. Passed 4 runs in a row.

**Built**
- Lighting: blue-grey fog #0d1522, strong cold hemisphere fill, moon rim-light shader on trees/rocks/tower/props, exposure 1.3. Flashlight: warm, 35°, penumbra 0.6, 25 m.
- Supply case (z=-30) → signal emitter + f_elias_02. The radio is on the belt and shows while scanning. 6 charges, 0.45 s cooldown, +1/5 s, 2 recharge cells. Bolt + bloom, muzzle flash, static sparks, charge HUD.
- Health 100 (top-left bar), red vignette pulse, shake, audio muffle, regen after 6 s.
- Echo: patrol / detect (20 m cone, hears sprint 12 m) / chase / attack 15 dmg / stun 1.5 s / dissolve on 3 hits. Rapier controller + ray avoidance, flashlight slows it 50%, radio interference rises as it nears. `echo.glb` with clip mapping, or a procedural smoke/static humanoid with glowing eyes.
- Cabin GLB = solid box-collided exterior. The way down is a warning-striped cellar hatch beside it.
- Checkpoints (scene start, each objective, emitter pickup) · SIGNAL LOST (Retry / Main Menu) · pause (Resume / Restart / Settings / Main Menu) · main menu (New Game / Settings / Credits).
- `test:death`: an Echo kills the player → Retry → Esc Restart → mid-encounter death respawns the Echo.

**Budgets:** ~93k tris incl. shadows, 162 draw calls with the Echo on screen at 1080p (~33 FPS Medium, AMD iGPU headless). The Echo is ~3k tris.

**Screenshots:** `03-echo.png`, `03-combat.png`, `03-death.png`, `03-menu.png`. Lighting: `light-start/mid/tower.png`. Assets (fallbacks): `asset-car/trees/cabin/echo.png`.

**Next:** drop the Tripo GLBs + batch files into `models/raw`, run `npm run optimize` and `npm run shots`. Wire the Echo spawns for the facility/reactor.
