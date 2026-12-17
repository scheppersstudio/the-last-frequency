# 15Q QA pass (2026-12-17) — Iris Xe, headed Chrome, 1080p, Medium
**FPS (avg / 1% low):** menu 47/30 · forest start 45/30 · tower 46/30 · deep 46/24 · facility start 55/30 · generator 57/30 · corridor 55/30 · tunnel 55/30 · reactor boss + 3 Echoes 55/27. All ≥ 40: nothing optimised. Draw calls ≤ 87.
**Fixed:**
- test:death (expects `first-echo-weapon` too). All tests pass; reactor 5/6 with final values (3/3 last batch), bot now backs off + heals, logs damage on death.
- Black rectangle while scanning: NaN from the flashlight beam shader spread by bloom; clamped + NaN/Inf guard pass (reactor 4 → 0 bad frames). `reports/15Q-before-scan-square.png`, `15Q-after-scan.png`.
- Forest dark frame: near trunks/bushes crushed to flat pure black; flashlight spill on forest foliage. `15Q-before/after-forest-frame.png`.
- Boss slam unfair to players too (hit 16/16 even backing off): now dodgeable (0/16 backing off, 12/16 standing still).
- Objective diamond in facility, tunnel, reactor. New 100 s main menu theme. ai-logs index.
- Bounds: 184 pushes, no falls / roof climbs / stuck spots.
**Still open:**
- Headed fullrun with CONTINUE → ending B was killed before finishing (ending B + checkpoint are covered by test:reactor).
- 12M log not exported; no -54 log. One unexplained reactor bot death (before the damage log).
**Build:** dist 62.5 MB; `builds\itch-03.zip` 54.9 MB, 322 entries, CRC OK, smoke PASSED from a nested path. Not uploaded.
