# 08: facility upgrade + reactor finale + endings

**Facility:** the main corridor is now two instanced Sci-Fi Corridor tubes (red emergency strips until power is restored, white after). The Sketchfab Sci-fi lab replaces the Tripo tables and terminal: it was cut from 180k to 46k tris (LOD1 29.7k), and it only renders from its door or inside. The room is dark, with flickering screens, dust, cables and debris. The good Tripo props stay.
**Reactor (THE HEART):** a round chamber with a pit, a bridge and a core platform. The centrepiece is `reactor_core_ext` with an energy shader, bloom and 3 rotating rings. Hanging machinery, red beacons and memory holograms fill the room. There are 3 node consoles (A 88.6 / B 147.3 / C 61.2, with C's frequency on doc_05). Echo waves come while you tune (max 2 alive, 6 total), and the puzzle suspends with the dial kept if an Echo is within 3 m. Each locked node fires a beam into the core. After all three, Mara's hologram appears and speaks r_mara_08, and the choice screen opens.
**Endings:** A ends at the forest at dawn with the radio on the hood, and the radio goes silent. B shatters the core, the released figures rise and the screen fades to white noise. Both then show the title card, the credits roll (ext models listed) and the main menu. Space, Esc or Enter skips.

| View (Medium) | Draws | Tris | FPS |
| --- | --- | --- | --- |
| facility corridor / generator / junction | 66 / 64 / 67 | 85k / 103k / 104k | 36 / 53 / 45 |
| facility lab / lab door / hall | 81 / 90 / 61 | 132k / 139k / 81k | 46 / 35 / 56 |
| reactor entrance / nodes / ring / heart | 73 / 73 / 74 / 70 | 105k / 105k / 105k / 100k | 40 / 39 / 40 / 42 (46–49 on an earlier run) |

FPS is noisy: a separate Vite dev server and Chrome tabs were running on the test machine. Draw calls (≤90) and tris (≤150k) are within budget everywhere. FPS is at or below the 40 target in some views (corridor and lab door are the lowest).

**Tests:** smoke, opening, death, facility and the new `test:reactor` all pass when run one at a time. `test:reactor` tunes 3 nodes, kills 6 of 6 Echoes, picks A by key, restarts from the checkpoint and picks B by mouse. When I ran another browser test alongside them, death and facility stalled. Smoke now waits for the `playing` state instead of a fixed 4 s, because the forest takes longer than that to build here; HEAD failed smoke the same way before this fix.

**Notes / open:**
- No `mara.glb` yet, so Mara uses a girl-height hologram silhouette.
- In the test run the Echoes were shot before they got within 3 m, so the puzzle-suspend path is not covered by a test.
- `public/assets/models/ext/` (raw, about 160 MB) still ships in `dist/` because the teammate's forest uses it.
- Lab LOD1 stops at 29.7k tris and the core at 20k (simplifier limit).
- `Game.restartFromCheckpoint()` is now public so the test can restart after an ending.
