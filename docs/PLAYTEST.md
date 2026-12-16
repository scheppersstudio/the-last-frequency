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
| `look`, `held`, `shots` | Not pass/fail: fixed views per scene with draw calls, triangles and FPS on Medium. The before/after screenshots in `reports/` are how visual changes are reviewed |

Not covered automatically: how scary it feels, puzzle clarity for a new player, mouse feel and
pointer lock in a real browser, Safari and Firefox, low-end GPUs other than the one on the test machine.
Those are what the playtest form is for.
