# C2: story timeline + car wreck polish (18 Dec)

- Timeline in docs/STORY.md: 2046 Mara connects herself, contact lost; 2046–49 Elias searches; 2049 he crashes near the zone; her voice reaches him because he is close.
- COLDOPEN 10 s (3/3/4): static + Mara's weak call (voiced, runs on under the title cards) → "MARA VALE — MISSING 3 YEARS" → "2049" → Elias in the wreck: "Three years… that's her voice." (`reports/C2-coldopen.mp4`, -1…-6.png)
- OPENING 2046 → OPENING_2049 (chained, 39.5 s, hold Space skips both): Kessler over 2 stills, Mara's taped last log, CONTACT LOST; photo on the visor, map, radio "MARA →", "TONIGHT, THE SIGNAL CAME BACK", crash flash, wake. (`reports/C2-opening.mp4`, -1…-6.png)
- First contact: `c2_mara_years`, `c2_mara_close` after "Mara...? That's not possible."; VO for 5 lines listed in docs/NIGHT-PLAN.md "VO needed".
- Wreck: creases, tree notch, dents, mud (body + ground), skid marks, airbags, smashed headlight with a flickering bulb, wind-blown steam, more glass. Stills: `reports/C2-wreck-{spawn,front,driver,skid}.png` (`node scripts/wreck-shots.mjs`).
- FPS: machine loaded (menu 18 fps); A/B within noise, +8 draws / +5k tris. ≥40 not verifiable here.
- Note for Dilshan PC (NIGHT-PLAN): the N2 NOISE meter stays visible in cutscenes.
- Tests: test:cutscenes, test:smoke, test:opening PASS.
