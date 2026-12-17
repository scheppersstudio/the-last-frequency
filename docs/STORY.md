# THE LAST FREQUENCY: story beat sheet (12–15 min)

**The why, in one breath.** Kessler's team found a signal 3 km down and built a network (**Project Lullaby**) to keep it asleep. The network only holds if human minds stay connected. Thousands were pulled in, and the signal is now the only thing keeping those minds *alive*. **Echoes** are the minds that slipped out. They crawl up out of the ground to **protect the signal**, not to hunt Elias: every time he tunes, opens or breaks something on the network, they come. The network was collapsing, so **Mara connected herself** to hold it together. The **Listener** is the network's guardian: it hears every breach. The doubt the player keeps is whether this is really Mara, or something using her voice.

## Timeline
- **2046.** Mara Vale, a signal engineer on Project Lullaby, sees the network failing. She records a last log ("The network is failing. If no one holds it, everything goes quiet. I'm going in, Dad. Don't come looking.") and connects herself. Contact lost.
- **2046–2049.** Elias never stops searching: her photo on the sun visor, a map with the zones he has checked circled in red, an old radio always tuned to her frequency.
- **2049, tonight.** He follows rumours of "singing in the ground" into the dead forest. Near the zone the signal surges, the car's electrics die and he crashes.
- **He wakes** and the radio catches her voice for the first time in three years. She can reach him only because he is close and on her frequency. Her mind is inside the network, which is why she knows the way and can guide him.

On screen (C2): the cold open is the hook (her voice, "MARA VALE — MISSING 3 YEARS", "2049", Elias in the wreck). The OPENING tells the past: 2046 archive (Kessler, Mara's last log, CONTACT LOST), then 2049 in the car (photo, map, radio, "TONIGHT, THE SIGNAL CAME BACK", the crash as a memory flash).

Line ids are in `src/data/dialogue.js`, documents in `src/data/documents.js`, objectives in `src/data/objectives.js`.
**Trigger** = the event or place that starts the beat. ✅ = wired now; 🔌 = hook for the combat teammate (see the end).

## ACT 1: THE DEAD FOREST (≈ 4 min)
**C2 (18 Dec):** NEW GAME opens with a 10 s cold open (static → MARA "Dad…? Dad, can you hear me?" → "MARA VALE — MISSING 3 YEARS" → "2049" → `c2_hook_elias` in the wreck), then the OPENING (2046 archive → 2049 car → crash flash; see Timeline). First contact after the radio pickup: `f_mara_01`, `f_elias_01`, `c2_mara_years`, `c2_mara_close`, `f_mara_02`. The emitter now sits on a crate stand 19 m up the road (objective `take-emitter`, `n_gun_reveal` / `n_gun_pickup`), and the first Echo claws out of the road 5–8 s after the pickup (rows 4–5 below are the fallback if the player skips the crate).
| # | Objective (title — action) | Trigger | Lines / documents |
|---|---|---|---|
| 1 | THE CALL — Pick up the radio on the car | ✅ New Game; the hood radio crackles at 3 s | broken `MARA: ...Dad?...` from the hood; `st_wake`, `st_radio_wait` |
| 2 | DEAD AIR — Press R and follow the signal | ✅ radio picked up | `f_mara_01` "don't shut it down…", `f_elias_01`, `f_mara_02` (press R) |
| 3 | (scanner) | ✅ first scan (`mark scanner_used`) | `f_unknown_01` "...he can hear us...", `st_scanner`; tree **147.3**, stone **88.6** |
| 4 | THE FIRST ECHO — Find a weapon (the crate) | ✅ Echo trigger 16 m before the tower, if the emitter is not taken yet | crate → `f_elias_02` "Lullaby…" |
| 5 | THE FIRST ECHO — Survive | ✅ Echo trigger with the emitter in hand, or the crate taken during the fight | `st_echo` "That was a person once" |
| 6 | BELOW ZERO — Tune the hatch lock (88.6) | ✅ first Echo dissolves; touching the hatch starts the lock (HatchLock, `mark hatch_locked`) | `f_mara_03` "a way down under the cabin", `st_hatch`, `f_elias_lock` "There's a frequency on the lock" |
| 7 | BELOW ZERO — Clear the Echoes from the hatch | ✅ HatchLock waves (`forest_hatch`): Echoes claw up out of the ground | `f_mara_guard` "They guard the way down"; `f_mara_lock` spare line |
| 8 | BELOW ZERO — Climb down the hatch | ✅ waves cleared (`mark hatch_waves_clear` → `story:hatch_clear`) | **`f_mara_key`** "They're not hunting you, Dad. They're protecting the signal…", `f_elias_key` |

## ACT 2: THE FORGOTTEN FACILITY (≈ 4 min)
| # | Objective | Trigger | Lines / documents |
|---|---|---|---|
| 9 | PROJECT LULLABY — Restore power in the generator room | ✅ facility start (`mark facility_start`) | `fa_mara_04` "the numbers on the trees", `st_facility`, memo `doc_03` |
| 10 | (generator puzzle 147.3) | ✅ console opens; hint after 20 s | `hint_1473` "One four seven point three, Dad." |
| 11 | THE LOST — Search the lab for answers | ✅ power on (`mark power` → `story:facility_power`) | `fa_mara_power` "The whole network flinched", `fa_unknown_02`, `doc_01` (Day 1), `doc_07` (Day 112: Lullaby), `st_kessler_1` |
| 12 | (the Lost figure) | ✅ `mark lost` | `lost_01`, `st_lost`, then `fa_elias_lost` "They're keeping them alive in there"; terminal `doc_02` (Day 40), `st_kessler_2` |
| 13 | HER VOICE — Take the access card → Find Mara's note | ✅ 2 documents + the Lost seen (facility `the-lost` step; the text follows `mark card`) | Mara's note `doc_04` |
| 14 | HER VOICE — Open the security door → Sneak past the sleepers | ✅ note + card; the text switches on `mark door_open` | `doc_08` (Kessler's last log: Echoes guard it, the Listener hears breaches, "the Vale girl went in on her own"), `fa_mara_05`, `st_listener`; then THE HEART — Take the elevator down |
| 15 | THE DEEP — Find the armory | ✅ `tunnel:enter` → `story:tunnel_enter` | `t_mara_09` "an old mine", `st_tunnel`, `t_mara_01` "Every Echo down here was someone", `t_unknown_04` (rockfall) |

## ACT 3: THE DEEP → THE HEART (≈ 4–5 min)
| # | Objective | Trigger | Lines / documents |
|---|---|---|---|
| 16 | THE DEEP — Survive the ambush → Get through the tunnel → Open the reactor door | ✅ `cannon:equip` → `story:armory`; `doc_06` read → `story:tunnel_log` | `t_elias_cannon`, `t_mara_02` "Kessler built that for the thing at the bottom", `doc_06` shaft log, `t_elias_01` |
| 17 | THE HEART — Defeat the Listener | ✅ `boss:intro` → `story:boss_intro` | **`b_mara_01`** "It's the Listener. It hears everything — don't let it hear you.", `r_unknown_boss`, `r_mara_boss` (hit the crystals), `st_boss` |
| 18 | (mid-fight) | ✅ `boss:phase` {phase 2} → `story:boss_phase2` | `b_mara_02` "One crystal's gone, it's hurting!", `b_elias_01` "Then listen to this." |
| 19 | THE HEART — Tune the three nodes | ✅ `boss:death` → `story:boss_dead` | `r_elias_boss`, `r_mara_07`, `b_mara_03` "It's quiet… I can feel them breathing", `st_reactor`, tag `doc_05` (61.2) |
| 20 | (nodes 147.3 / 88.6 / 61.2) | ✅ node puzzles; hints after 20 s | `hint_1473`, `hint_886`, `hint_612` |

## FINALE (≈ 1–2 min)
| # | Objective | Trigger | Lines |
|---|---|---|---|
| 21 | THE LAST FREQUENCY — Make your choice | ✅ third node locked | `r_unknown_03`, `r_mara_08` (stabilise vs free), `st_choice` |
| 22 | Ending A — THE SILENCE ENDS | ✅ choice A | `endA_mara` "I can hear the world again." The radio goes silent. |
| 23 | Ending B — THE WORLD REMEMBERS | ✅ choice B | `endB_mara` "Now let the world speak." Something wakes below. |

## Hooks for the combat teammate
`src/systems/StoryDirector.js` plays the extra story lines. Each beat plays once per run. A scene can fire either the story:* name or the event it already emits today (bridged). Objectives stay in the scenes: any `objectives.set(id, text)` gets its wording from `src/data/objectives.js` (for ids that are set more than once, the scene's text picks the step).
| Event (fire with `events.emit`) | Bridged from (already fired) | What it does |
|---|---|---|
| `story:hatch_clear` | `mark hatch_waves_clear` (HatchLock) | `f_mara_key` + `f_elias_key` |
| `story:facility_power` | `mark power` | `fa_mara_power` |
| `story:lost` | `mark lost` | `fa_elias_lost` (after `lost_01`) |
| `story:tunnel_enter` | `tunnel:enter` | `t_mara_01` (after `t_mara_09`) |
| `story:armory` | `cannon:equip` | `t_mara_02` |
| `story:tunnel_log` | `document:read` doc_06 | `t_elias_01` |
| `story:boss_intro` | `boss:intro` | `b_mara_01` (the Listener warning) |
| `story:boss_phase2` | `boss:phase` {phase: 2} | `b_mara_02`, `b_elias_01` |
| `story:boss_dead` | `boss:death` | `b_mara_03` |
| `story:sleepers` | (not used: the text follows `mark door_open`) | (none) |

**Objective targets** (diamond + distance while scanning): a scene may define `objectiveTarget(id) → THREE.Vector3 | null`. ✅ All four scenes have them (15Q):
- **facility:** `restore-power` (console), `search-lab` (doc_01), `the-lost` (card, then Mara's note), `her-voice` (security door, then lift), `the-heart` (elevator panel)
- **tunnel:** `the-deep` (armory, then reactor door)
- **reactor:** `heart-boss` (boss), `heart-nodes` (next untuned node), `last-frequency` (Mara)

**Documents to place:**
- `doc_07` (Kessler, Day 112): in the lab, near `doc_01`
- `doc_08` (Kessler, final log): in the containment hall, before the lift
- `doc_06` (shaft maintenance log): already placed in the tunnel (session 09); the text was extended

Reading any document opens it with `new DocumentReader(game, id)`.
