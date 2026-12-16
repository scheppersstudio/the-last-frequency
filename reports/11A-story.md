# 11A: story, objectives, puzzle (2026-12-17)
- **Story:** docs/STORY.md beat sheet (Forest → Facility → The Deep → The Heart → choice). Why: the signal keeps the connected minds alive, the Echoes protect it, Mara connected herself to hold the network, Kessler's logs (doc_07/08) reveal Project Lullaby, and the Listener is the guardian.
- **Lines:** 15 new (Mara's key line, the Listener warning, mid-boss, tunnel, Elias reactions, 3 number hints) + doc_06/07/08. VO for those plus the 11 subtitle-only session 09 lines: 29 files, 626 credits (122,154 left).
- **Objectives:** src/data/objectives.js holds every id with title + action line. Change = chime + slide-in. While scanning, a diamond + distance points at `scene.objectiveTarget(id)` (forest done).
- **Puzzle:** 1 MHz steps (Shift 0.1), ±0.8 MHz held 1 s, loose or ignored gain (the hatch ignores it), magnet within 1.5 MHz, smooth match, cleaner tone near the target, SCANNER LOG corner, Mara reads the number aloud after 20 s. The API is unchanged.
- **Tests:** build, smoke, opening, facility, tunnel and reactor all pass.

## Hooks for the combat teammate (StoryDirector, each plays once)
| Fire | Already bridged from | Plays |
|---|---|---|
| story:hatch_clear | mark hatch_waves_clear | f_mara_key, f_elias_key |
| story:facility_power | mark power | fa_mara_power |
| story:lost | mark lost | fa_elias_lost |
| story:tunnel_enter | tunnel:enter | t_mara_01 |
| story:armory | cannon:equip | t_mara_02 |
| story:tunnel_log | document:read doc_06 | t_elias_01 |
| story:boss_intro / boss_phase2 / boss_dead | boss:intro / boss:phase 2 / boss:death | b_mara_01 / b_mara_02+b_elias_01 / b_mara_03 |

Still to add: `objectiveTarget(id)` in the facility, tunnel and reactor scenes (ids listed in STORY.md). Objective wording comes from objectives.js automatically.
