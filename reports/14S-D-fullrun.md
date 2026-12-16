# 14S-D: full-game length

**Test:** `npm run test:fullrun`. One session: main menu → New Game → forest → facility → tunnel → reactor (boss, 3 nodes, Mara) → ending A → credits → menu. Helpers handle prompts, puzzles and enemies; dialogue, waves, rides and the ending run in real time. Passes with no console errors.
**Per section (bot play → first-time estimate, brisk–thorough):**
- forest 1:08 → 2:29–3:48 (14 lines, 1 puzzle, 6 Echoes + 1 Brute)
- facility 0:40 → 3:09–5:12 (4 docs, 1 puzzle, 6 enemies)
- tunnel 0:45 → 1:36–2:30 (1 doc, 5 enemies incl. a Brute)
- reactor 1:10 → 3:52–6:11 (boss, 3 node puzzles, 3 enemies)
- ending 0:25 (sequence → epilogue → title)
**Total:** 11:31–18:06, **midpoint 14:49: inside 12–15 min.** Brisk players come in just under 12.
**Too short:** the tunnel (one ambush) and the ending sequence (25 s). Both are Dilshan's area; suggestions are in `14S-for-dilshan.md`.
**Model:** walk = path × 1.3 ÷ 3.2 m/s × explore (1.15/1.5); voice heard × 0.3/0.5; docs 9/18 s; puzzles 30+20 / 45+30 s; enemy 5/7 s, Brute 14/20, boss 75/110; thorough +10 % for a death or getting lost. Full table: `14S-fullrun.md`.
