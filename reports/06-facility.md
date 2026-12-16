# 06 Echo model + facility

| View (Medium, 1080p, AMD iGPU) | Draws | Tris | FPS |
|---|---|---|---|
| corridor (emergency light) | 60 | 107k | 59 |
| generator room | 53 | 91k | 56 |
| lab (the Lost, 2 Echoes) | 62 | 102k | 45 |
| containment hall (Listener) | 60 | 81k | 56 |

- Echo: `echo.glb` (9,999 tris, 1.9 m). Patrol = Shamble, chase = Run, attack = Attack, stun = Hit, idle = Idle with a Twitch every 4–8 s. It keeps the static/glitch overlay on top of its texture, glowing eyes on the head bone and the dissolve. Shots: `reports/echo-*.png` and `03-echo.png` / `03-combat.png` from the forest test.
- Asset bug: the Tripo clips scale `BoneRoot` to 0.01 and only half the bones carry translation tracks, so the body collapsed. `fixClipUnits()` repairs it at load. The model faces +X (`MODEL_YAW`).
- Facility: stairwell → red corridor (3 point lights) → generator room / lab / security door → containment hall → elevator → reactor stub. Static boxes are merged per material; GLB props are instanced.
- Frequency puzzle (`ui/FrequencyPuzzle.js`, reusable for the reactor): A/D or wheel tune, W/S gain. 1.5 s inside tolerance gives SIGNAL LOCK. Answer 147.3. E/Esc exit.
- Documents: 4 notes, author line on top. Lost hologram + whisper. Card pickup. Card-reader door.
- Listener: blind; hears sprint 15 m, shots 25 m, walking 4 m; crouch (C or Ctrl) is silent. Charges, 40 damage, 8 hits, 2 s stun, strong interference. No `listener.glb`, so it uses the procedural 2.5 m hulk.
- Objectives in order: BELOW ZERO → PROJECT LULLABY → THE LOST → HER VOICE → THE HEART.
- Tests: `test:facility` (new, full level with keys/mouse only, puzzle tuned by reading the screen), `test:smoke`, `test:opening`, `test:death`: all PASS, no console errors.
- Shots: `06-facility-{corridor,generator,lab,hall}.png`, `06-puzzle.png`, `06-doc.png`, `06-lost.png`, `06-listener.png`.
- Open: the Tripo lab tables look like crumpled blobs. No audio files yet (VO, whisper and signal_lock fall back to subtitles/beeps). Listener GLB not made. Reactor is still the stub.
