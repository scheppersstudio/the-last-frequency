# 10: forest clarity (radio, flashlight, crate, relay station)

**Held items:** the flashlight model is gone; the light comes from a camera rig with a slight lag/sway. The radio rises from the bottom-left only while scanning (and during Mara's first line right after pickup), then lowers. Once taken, the emitter stays in the right hand. Nothing floats.
**Hood radio:** real size (~0.27 m), on the hood corner nearest the spawn, screen to the player. Pulsing amber screen, small glow, amber light spill, 3D crackle. The prompt shows only with the radio in view (crosshair just under it).
**Before pickup:** only 3D static plus a broken, filtered "...Dad?..." cut from f_mara_01 (marks the radio line at 3.0 s). Her full line plays after pickup, through the held radio.
**Flashlight:** inverse-square falloff plus auto-dim from two physics rays (about 4 lux inside ~6 m). The RELAY STATION 7 and ROAD CLOSED signs are readable in the beam (`reports/look10-after-sign.png`).
**Crate:** Poly Haven "Old Military Crate" (CC0, Jack Mava), 4k tris, emitter on the lid, soft highlight within reach. Credited in CREDITS.md and credits.js; the flashlight credit was removed from the in-game list (model unused).
**Relay station:** roof mast + dish aimed at the tower, red tip light, generator + cables, door lamp, chain-link fence with a warning sign, and a station plate. Merged to about 7 draws.
**Perf (look, Medium):** 61–87 draws (≤90), 60 FPS cap in all 7 views. Screenshots are in `reports/look10-before-*` and `look10-after-*`.
**Tests:** build, test:smoke and test:opening pass.
**Not touched:** WeaponSystem, facility/reactor, combat files. Note: the scanner can now be used with the gun out.
