# N4 — signal memories, dynamic music, forest relay (Sun)

`npm run n4` checks all of it and writes the screenshots (`reports/N4-*.png`).

## Part 1: signal memories (`src/systems/SignalMemories.js`, `src/data/memories.js`)
Optional collectibles. One import line in `src/core/Game.js`. The system attaches itself on `scene:loaded` and runs its own frame loop.
With the scanner (R) on within 13 m, a faint shimmer and an "UNKNOWN SIGNAL ~94 MHz" label appear. E opens the existing tuning terminal (±1 MHz steps, starts 3–4 MHz off, frequency only). Once tuned you get a soft chime, a ghostly radio fragment floats there, and the memory plays through the radio with subtitles. "MEMORIES n/8" shows top left, and the count is listed in the pause menu. Kept for the run (localStorage), cleared on NEW GAME.

| # | Memory | Scene | Where | MHz | Voices |
|---|---|---|---|---|---|
| 1 | RANGER POST NINE | forest | right of the roadblock, z −10.5 | 101.7 | RANGER |
| 2 | THE OLD RADIO | forest | beside the radio on the stump, z −25.8 | 94.2 | MARA (as a kid), ELIAS |
| 3 | BEFORE SHE LEFT | forest | clearing, between the tower and the cabin porch | 112.4 | MARA |
| 4 | FIRST CONTACT | facility | control room, back left corner past the frequency console | 76.3 | KESSLER |
| 5 | INTAKE LOG | facility | sleeper hall, left wall just inside the security door | 128.9 | TECHNICIAN |
| 6 | THE HUMMING ROCK | tunnel | Resonance Cannon side room, back corner | 69.5 | MINER |
| 7 | THE LOCK | tunnel | left wall, two-thirds of the way to the reactor door (z −46) | 133.1 | KESSLER |
| 8 | HOLD THE DOOR | reactor | left of the entrance walkway, just past the hiding crates | 157.8 | MARA |

Placement: floor maps from physics rays (`node scripts/n4-map.mjs <scene>`), then per spot a check from a path position ≤3.4 m away. The checks: hidden without the scanner, label shown with it, clear line of sight, [E] in reach, tunes, plays, counter goes up. After N2 merged, hiding crates landed next to memory 8, so it moved to (−5, 8.5).
Voices: 17 memory lines (10–16 s per memory) + 3 relay lines. New library voices: Hank Harvey (RANGER), Caitlyn (TECHNICIAN), Matthew Schmitz (MINER). Levelled to −21 LUFS.

## Part 2: music director (`src/audio/MusicDirector.js`)
Calm area bed → tension layer (Echo searching or within 14 m, `echo:search`, `heartbeat:near`) → hunt layer (detect/chase/attack, `echo:alert`, QTE) with alert/QTE stingers. Drops down on `echo:lost` or after 10 s without a trigger (slow fades down, fast up). Hidden: everything low-passed to ~700 Hz plus slow breaths. Boss track, with a crossfade to the phase-2 track on `boss:phase ≥ 2`.
Loops: `scripts/audio/loopify.mjs` crossfades each stem's tail into its head and levels it (beds/tension −24, hunt −21, boss −19, phase 2 −18 LUFS). Output is Ogg (sample-exact loop point). New stems: tension, hunt, tunnel bed, boss phase 2 (ElevenLabs music), plus 3 stingers.
test:audio step: calm → tension → hunt → tension → calm → boss → boss2 → calm, both stingers, 710 Hz while hidden. Music ducks ×0.38 under voices, with no silence gaps.

## Part 3: forest frequency moment (`src/scenes/forest/trailRelay.js`)
After the first fight: the scanner logs 88.6 on the stone and Elias reads it out. The tower shows "RANGER RELAY 118.5 MHz" through the scanner (with a "[R] SCAN THE TOWER" nudge within 14 m). E on the relay box at the tower's foot opens the terminal, starting 5 MHz off. Once tuned, the relay clunks on and 6 trail lamps flicker on in order from the tower to the cabin hatch, then Elias and Mara speak. In the test the whole moment took 18 s (≤40 s). It is optional, and the checkpoint keeps it.

## Also
At the end of the OPENING cutscene, control returns through Elias's eyes: they fall shut, open to a blurred slit, blink, then open fully as the blur clears (3.4 s, any key skips; `src/scenes/forest/eyesOpen.js`).

## Credits
ElevenLabs: 12,373 → 15,221 used (**2,848** tonight: 20 voice lines, 9 sounds, 4 music stems).
