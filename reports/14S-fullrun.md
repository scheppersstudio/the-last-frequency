# 14S full run: length check

Menu → ending A → menu in one session (`npm run test:fullrun`). Started from the main menu: **yes**. Ending phases: sequence → epilogue → title → credits → menu.

| Section | Bot play time | Path (m) | Voice heard (s) | Docs | Puzzles | Enemies | First-time estimate: brisk – thorough (thorough breakdown, s) |
|---|---|---|---|---|---|---|---|
| forest | 1:08 | 92 | 60.4 (14 lines) | 0 | 1 | echo 6, brute 1 | **2:29 – 3:48** (walk 56, listen 30, docs 0, puzzles 45, fights 62, scripted 14) |
| facility | 0:40 | 177 | 33.3 (7 lines) | 4 | 1 | crawler 2, echo 4 | **3:09 – 5:12** (walk 108, listen 17, docs 72, puzzles 45, fights 42, scripted 0) |
| tunnel | 0:45 | 75 | 34 (7 lines) | 1 | 0 | echo 2, crawler 2, brute 1 | **1:36 – 2:30** (walk 46, listen 17, docs 18, puzzles 0, fights 48, scripted 8) |
| reactor | 1:10 | 54 | 62.9 (13 lines) | 1 | 3 | boss 1, echo 2, crawler 1 | **3:52 – 6:11** (walk 33, listen 31, docs 18, puzzles 105, fights 131, scripted 19) |
| ending | 0:25 | 0 | 4.3 (1 lines) | 0 | 0 | – | **0:25 – 0:25** (walk 0, listen 0, docs 0, puzzles 0, fights 0, scripted 25) |
| **Total** | 4:09 | | | | | | **11:31 – 18:06, mid 14:49: IN RANGE** |

Brisk model: explore ×1.15, listen ×0.3, doc 9, puzzle 30/20, enemy 5, Brute 14, boss 75, no retry. Thorough model:
Model (s): walk = path × 1.3 ÷ 3.2 m/s × 1.5; listen = 0.5 × voice; doc 18; puzzle 45 first / 30 after; enemy 7, Brute 20, boss 110; scripted = 0.35 × (bot time − bot walking); × 1.1 for a death or getting lost.
The bot teleports between objectives and defeats enemies instantly, so its play time is a floor (dialogue, transitions, waves and the ending sequence still run in real time).
Audio log: 114 distinct sounds played across the full run.
