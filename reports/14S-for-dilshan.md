# 14S: notes for Dilshan (your area; I did not edit these files)

## Length (from `npm run test:fullrun`, see 14S-fullrun.md)
Whole game, first-time estimate: 11:31–18:06, midpoint 14:49. That is inside 12–15 min, but brisk players finish in about 11.5 min.
- **Tunnel is the shortest section (1:36–2:30).** It is one ambush, one doc and a walk. Suggestions:
  - a second, smaller encounter before the reactor door, such as crawlers from the ceiling near z ≈ -45;
  - make the cannon pickup "charge up" (hold E for 2 s, plus an Elias line);
  - a short side niche with a recharge cell and a Kessler note.
  Any one of these adds 30–60 s.
- **The ending sequence is about 25 s** (sequence → epilogue → title). A slower fade into the epilogue and 5–8 s more of dawn before the title would let it land.
- Facility (3:09–5:12) and reactor (3:52–6:11) are well paced; the forest (2:29–3:48) is mine.

## Audio hooks (src/audio is mine; the scene files are yours)
- `TunnelScene.ambience` is `facility_hum`. AudioManager now switches to `tunnel_ambience` on `scene:loaded`, so no change is needed. If you prefer, set `this.ambience = 'tunnel_ambience'` and I will drop the override.
- AmbientLife has a `tunnel` set now (drips, timber creaks, a far rockfall). It keys off `scenes.currentKey === 'tunnel'`.

## Visual
- The facility spawn view (stairwell, Medium) is almost black in `npm run held` (`reports/14S-held-after-facility.png`). If that is not intended, a faint fill or an emergency lamp near the spawn would help. The first frame after the hatch should read.

## Menu work (MainMenu.js / UI.js / Game.js)
- `test:audio` and `test:fullrun` reach the menu through SIGNAL LOST → `.screen button[data-a="menu"]` and start with `button[data-a="new"]`. test:fullrun also falls back to button text ("Main Menu" / "New Game"). Please keep those `data-a` attributes, or tell me the new selectors.
