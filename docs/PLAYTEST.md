# Playtesting

The running issue log (every issue found by people and by the automated reviews, with severity and
status) is the root [PLAYTEST.md](../PLAYTEST.md). This page has the form we hand to playtesters and
a list of what the automated tests cover.

## Playtest form (copy one per tester)

```
Tester:            Date:            Build (e.g. itch-02):          Browser / GPU:
Quality preset:    FPS felt smooth?  yes / mostly / no   (F3 shows FPS)
Played: menu → forest → facility → tunnel → reactor → ending A / B   (circle how far)

Time per section (mm:ss, from the HUD objective changes):
  Forest ____   Facility ____   Tunnel ____   Reactor ____   Ending ____   Total ____

60-second test (from New Game):  radio spoke ≤10 s? __  used the scanner ≤30 s? __  first Echo ≤60 s? __

Where were you lost or stuck? (what were you looking for, how long)
Any prompt you could not reach / door that did not open / fall through the floor?
Combat: too easy / fair / too hard.   Deaths: ____   Where:
Puzzles: understood the frequency match without help?  yes / after a while / no
Audio: could you always hear the voices over music and effects?  Any silent stretch?
Did every subtitle say who is speaking?
Scariest moment:                       Most confusing moment:
Bugs (what you did → what happened → what you expected):
One thing to change before submission:
```

Severity for the log: **blocker** (cannot continue), **major** (hurts the experience), **minor** (polish).

## What the automated tests cover

Every test runs the production build (`npm run build`) in headless Chromium and fails on any
console error, failed request or HTTP error.

| Test | Covers |
| --- | --- |
| `test:smoke` | Boot, asset loading, first frames, draw-call count, no debug UI visible; screenshot |
| `test:opening` | Whole forest with scripted keyboard/mouse: radio pickup, scanner, emitter crate, first Echo fight, hatch frequency lock under two Echo waves (incl. a Brute) → facility. Asserts the 60-second rule (radio ≤10 s, scanner ≤30 s, Echo ≤60 s) |
| `test:facility` | Stairs → generator puzzle (tuned by reading the meter like a player) → power → lab, documents, the Lost, access card, two Echo encounters → security door → crouching past the sleepers (none may wake) → elevator. Checks objective order, titles and speaker names |
| `test:tunnel` | Lift → armory → Resonance Cannon → maintenance log → ambush incl. a Brute (charged beams) → reactor door |
| `test:reactor` | Boss (crystals, adds, shockwaves jumped) → three node puzzles under a wave → bridge → Mara → choice A → ending A → credits → menu; then restart from checkpoint → choice B → ending B. Checks every ending line and milestone |
| `test:death` | An Echo kills the player → SIGNAL LOST → Retry restores the checkpoint (HP, scene, state); Esc → Restart from checkpoint |
| `test:audio` | All areas with every sound request logged: played / failed / never played, game events with no sound, start-screen audio gate, menu music. Also the longest silence per scene, the music and ambience gain under voice lines, and the master limiter |
| `test:fullrun` | Main menu → New Game → whole game → ending A → credits → menu in one session (helpers for fights, puzzles and prompts). Logs time, path, voice, documents, puzzles and enemies per section and estimates first-time play length (`reports/14S-fullrun.md`) |
| `fps` (15Q) | Real frame rate in a **headed** browser on this laptop (Intel Iris Xe), 1920×1080, Medium: 20 s per area with a camera sweep, average and 1 % low. Quality pinned to Medium, window occlusion throttling off |
| `scripts/scan-check.mjs` (15Q) | Toggles the scanner 40 times per scene while walking/turning and reads back every frame, flagging solid black rectangles that appear out of nothing (the bloom NaN bug) |
| `scripts/bounds.mjs` (15Q) | From start points in every scene, sprints into the edges in 8 directions with real keys, then walks back: flags falls out of the map and spots you cannot walk out of |
| `look`, `held`, `shots` | Not pass/fail: fixed views per scene with draw calls, triangles and FPS on Medium. The before/after screenshots in `reports/` are how visual changes are reviewed |

## Real FPS on the target laptop (15Q, 2026-12-17)

`npm run fps`: Intel Iris Xe, Chrome (Playwright Chromium, headed), 1920×1080 at device scale 1,
Medium (render 1344×756), 20 s per area, camera sweeping ±50°. The display is 60 Hz, so 60 is the cap;
the 1 % low of ~29.5 is a frame that missed one vsync (33 ms).

| Area | Avg FPS | 1 % low | Draw calls |
| --- | --- | --- | --- |
| Main menu | 47.0 | 29.5 | — |
| Forest start (car) | 44.6 | 29.5 | 86 |
| Forest tower | 45.6 | 29.5 | 86 |
| Forest deep (off the road) | 45.7 | 24.3 | 86 |
| Facility start | 55.1 | 29.7 | 76 |
| Generator room | 56.8 | 29.7 | 85 |
| Corridor | 54.5 | 29.7 | 76 |
| Tunnel (ambush, 3 Echoes) | 55.1 | 29.7 | 64 |
| Reactor boss fight (+3 Echoes) | 54.5 | 27.3 | 81 |

Every area is ≥ 40, so nothing was optimised. After the 15Q fixes (NaN guard pass +1 draw, flashlight
spill on foliage) the forest measured 41.9 / 47.2 / 51.9 and the reactor boss 54.3. Numbers vary by
±5 FPS between runs on this laptop (heat, background load); a window covered by another one drops to
1 FPS in Chrome unless occlusion detection is off, so first runs with other apps on top were invalid.

## Test results (15Q, 2026-12-17)

| Test | Result |
| --- | --- |
| smoke, opening, death, facility, tunnel, audio, fullrun | PASS (death fixed: accepts `first-echo-weapon`; audio: 87 sounds, 0 failed, 0 s silence gaps) |
| reactor | 5 of 6 PASS with the final slam values (1 bot death in phase 3 before the damage log existed); 3 of 3 PASS in the last batch |
| scan-check | black squares from a NaN found and fixed (reactor 4 bad frames → 0 in 1773) |
| bounds | 184 pushes: no fall out of the map, no roof climb, no stuck spot |
| fullrun HEADED + CONTINUE + ending B | not completed (the run was killed); ending B and checkpoint restore are covered by test:reactor |

Not covered automatically: how scary it feels, puzzle clarity for a new player, mouse feel and
pointer lock in a real browser, Safari and Firefox, low-end GPUs other than the one on the test machine.
Those are what the playtest form is for.
