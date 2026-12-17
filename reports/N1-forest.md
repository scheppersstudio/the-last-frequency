# N1 — mentor feedback round (Sun): dialogue, cutscene data, audio, forest opening

**Part 1** `docs/NIGHT-PLAN.md`, `docs/AUDIO-EVENTS.md` (+ `src/audio/events.js`), 37 `n_` lines + KESSLER, `src/data/cutscenes.js` + `docs/CUTSCENES.md` (3dd6ef5).
**Part 2** 37 VO lines (KESSLER = "AK – British Posh Well-Spoken Old Man"), all 98 VO at −22…−20 LUFS (44cd315). ~870 ElevenLabs credits.
**Part 3** 43 sounds (every AUDIO-EVENTS event, glassy crystal hit + shatter, listening clicks, near-Echo heartbeat, 12 area one-shots) (dbb8525).
**Part 4** forest:
- Cold open on NEW GAME, 9.6 s, skippable: static → MARA "DAD!" → crash + headlights → Echo silhouette → 2049 → wake. Then OPENING via `game.cutscenes.play` (Dilshan laptop's player), forest clock paused for both.
- Emitter on a crate stand (top 1.3 m) 19 m from the car: cold blue pulsing light, beacon over the roadblock, floating "E — Take the Emitter", `gun:reveal` pulse, objective `take-emitter`.
- First Echo 5–8 s after pickup, 11 m ahead, claws out of the road, 1.9 m/s; `[LMB] FIRE` hint + Mara once.

| Test | Result |
|---|---|
| test:smoke | PASSED |
| test:opening | PASSED — radio 3 s, emitter 13.5 s, first Echo 20.6 s (6.9 s after pickup), 3 shots |
| test:audio | PASSED — 31/31 N1 event sounds, 123 distinct, 0 failed |
| npm run n1 | PASSED — 11 checks (cold open ≤10 s, skips, OPENING, clock waits, emitter reach, Echo timing/position) |
| test:fullrun | FAILED — "falls out of the map" in the facility (+ reactor); the same failure on 040e49d before N1, so not from this work. Forest section fine. |

Screenshots: `reports/N1-coldopen-*.png`, `N1-opening-*.png`, `N1-wake.png`, `N1-emitter-*.png`, `N1-first-echo.png`.
Open: the facility bot falls (Dilshan PC's scene); reactor anchors `reactor.*` (Cutscene.js falls back today).
