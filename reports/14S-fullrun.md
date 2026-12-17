# 14S full run: length check

Menu → ending A → menu in one session (`npm run test:fullrun`). Started from the main menu: **yes**. Ending phases: sequence → epilogue → title → credits → menu.

| Section | Bot play time | Path (m) | Voice heard (s) | Docs | Puzzles | Enemies | First-time estimate: brisk – thorough (thorough breakdown, s) |
|---|---|---|---|---|---|---|---|
| forest | 1:15 | 95 | 71.8 (16 lines) | 0 | 1 | echo 6, brute 1 | **2:36 – 3:58** (walk 58, listen 36, docs 0, puzzles 45, fights 62, scripted 16) |
| facility | 0:44 | 127 | 38.1 (8 lines) | 4 | 1 | crawler 2, echo 5 | **2:53 – 4:50** (walk 77, listen 19, docs 72, puzzles 45, fights 49, scripted 1) |
| tunnel | 0:47 | 76 | 35 (7 lines) | 1 | 0 | echo 2, crawler 2, brute 1 | **1:37 – 2:32** (walk 46, listen 18, docs 18, puzzles 0, fights 48, scripted 8) |
| reactor | 1:15 | 51 | 67.8 (14 lines) | 1 | 3 | echo 2, boss 1, crawler 2 | **3:59 – 6:21** (walk 31, listen 34, docs 18, puzzles 105, fights 138, scripted 21) |
| ending | 0:26 | 0 | 4.3 (1 lines) | 0 | 0 | – | **0:26 – 0:26** (walk 0, listen 0, docs 0, puzzles 0, fights 0, scripted 26) |
| **Total** | 4:26 | | | | | | **11:31 – 18:07, mid 14:49: IN RANGE** |

Brisk model: explore ×1.15, listen ×0.3, doc 9, puzzle 30/20, enemy 5, Brute 14, boss 75, no retry. Thorough model:
Model (s): walk = path × 1.3 ÷ 3.2 m/s × 1.5; listen = 0.5 × voice; doc 18; puzzle 45 first / 30 after; enemy 7, Brute 20, boss 110; scripted = 0.35 × (bot time − bot walking); × 1.1 for a death or getting lost.
The bot teleports between objectives and defeats enemies instantly, so its play time is a floor (dialogue, transitions, waves and the ending sequence still run in real time).
Audio log: 134 distinct sounds played across the full run.
