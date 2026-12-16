# 14S-A: forest graphics pass

**Goal:** a realistic dark night forest like `refs/gamepic.png`. Under 90 draws and at least 40 FPS on Medium.
**Glows:** every forest light glow is now one instanced draw (`forest/glows.js`). That covers the headlight, the radio screen and LEDs, the window halo, the relay lamp and tip, the tower lights and fog scatter, the crate and the cells. It replaced about 12 sprites. The glows no longer cut into the hood as big fuzzy balls.
**Car:** shader weathering (`forest/weathering.js`) adds sparse rust towards the sills, mud, streaks, tarnished chrome and wet tops. The headlight is a hot core in a soft halo, and the broken glass is kept.
**Hood radio:** 1.3× size, with a green dial LED and a red TX LED that blinks with each crackle.
**Cabin / relay:** the lit window pane sits on the outside of the glass (glazing bars, curtains), so it glows up close too.
**Tower:** the red lights blink sharply, keep a dim ember between flashes and have a 5.5 m halo that bleeds through the fog.
**Atmosphere:** about 30 moonlight shafts and a moonlit haze wall in the trees, so trunks read as silhouettes. There are 78 fog banks, up from 46.
**Melted/clay fixes:** the Tripo rocks were replaced with procedural split stones (Poly Haven rock texture, baked moss). The stump far LOD went from 0.3 to 0.5 and the stumps are less darkened.
**Crate:** olive drab instead of lemon under the torch.
**Perf (look, Medium):** 61–85 draws, down from 63–90; 56–60 FPS in all 10 views.
**Screenshots:** `14S-before-*` and `14S-after-*` (start, car, sign, crate, mid, tower, cabin, radio, relay, deep).
**Open:** standing at the corridor edge and staring into the trees shows a hard-edged dark frame from overlapping crowns. It was already in the before build, and no single tree mesh causes it, so it was left.
**Tests:** build, test:smoke and test:opening pass.
