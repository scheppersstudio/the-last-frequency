# 14S-B: held items

**No clipping:** two short physics rays from the eye. When a wall is closer than 0.85 m the emitter and radio pull back and tilt away (retract 1.00 measured against the facility wall). Invisible boundary boxes are ignored.
**Motion:** mouse sway is kept. New: a velocity lag (the hands trail strafing and walking), an idle breathing drift and a bob-synced roll.
**Lighting:** per-item view-space fill. The radio is brighter (0.95) so it no longer reads as a black slab; the emitter is at 0.7. The rim is kept.
**Emissive details:** the radio has a small amber screen halo and a red TX LED that blinks every 1.3 s. The emitter coils breathe (±12 %) and flare with the recoil.
**Hood radio:** it no longer inherits the held radio's halo sprites.
**Tool:** `npm run held -- <prefix>` takes forest idle, scan, walk and dark shots, plus the facility spawn and the wall test. Shots: `14S-held-before-*` and `14S-held-after-*`.
**Note:** the facility spawn view is almost black on Medium (13G lighting). That is Dilshan's area, see 14S-for-dilshan.md.
**Tests:** build, test:smoke and test:opening pass.
