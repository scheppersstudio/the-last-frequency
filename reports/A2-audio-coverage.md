# A2 audio coverage

Scripted run (`npm run test:audio`): opening → forest (walk/sprint/crouch, jump, flashlight, radio, scanner, case,
emitter, documents, first Echo, damage) → hatch → facility (puzzle, power, documents, doors, card, pause, damage)
→ elevator → reactor (node, death) → main menu → new game, plus a CLICK TO START check without ?smoke.
Source: window.__audioLog (debug-only, ?smoke / dev). Before = A1 code with the A1 manifest.

| | before | after |
|---|---|---|
| distinct sounds played | 52 | 91 |
| sound requests that failed | 0 | 0 |
| manifest SFX/amb/music never played (not planned) | 56 | 46 |
| game events with no sound (sound started inside the emit) | 7 | 26 |
| game events with no sound (also none within -0.25..+0.8 s) | – | 0 |

## Played (after)
echo_step_1 ×40, synth:beep ×22, synth:static ×20, radio_squelch ×18, echo_murmur_loop ×14, ui_objective ×11, footstep_dirt ×10, footstep_asphalt ×10, footstep_concrete ×7, echo_emerge_ground ×6, echo_emerge_burst ×5, amb_wind_gust ×4, footstep_metal ×4, amb_light_buzz_loop ×3, music_explore_forest ×3, player_land ×3, amb_branch_snap ×3, music_tension ×3, player_hurt_1 ×3, echo_hit_static ×3, amb_leaves_rustle ×3, amb_tower_static ×3, paper ×3, crawler_skitter_loop ×3, forest_ambience ×2, amb_generator_hum_loop ×2, flashlight_click ×2, echo_alert_2 ×2, puzzle_solved ×2, music_explore_facility ×2, echo_alert_1 ×2, player_hurt_2 ×2, heartbeat_low_loop ×2, boss_roar ×2, amb_deep_pulse ×2, amb_metal_bang_far ×2, amb_energy_crackle ×2, player_jump ×1, amb_thunder_far ×1, radio_pickup ×1, scanner_ping_found ×1, vo/f_mara_01 ×1, radio_switch_on ×1, vo/f_elias_01 ×1, scanner_on ×1, equip_swap ×1, emitter_case_open ×1, scanner_off ×1, vo/f_mara_02 ×1, emitter_fire_1 ×1, vo/f_unknown_01 ×1, pickup_cell ×1, vo/f_elias_02 ×1, echo_dissolve ×1, vo/f_elias_pack ×1, amb_tower_creak ×1, amb_owl_hoot ×1, vo/f_elias_lock ×1, hatch_open ×1, facility_hum ×1, vo/fa_mara_04 ×1, power_on ×1, amb_water_drip ×1, lab_door_open ×1, vo/fa_unknown_02 ×1, vo/fa_mara_power ×1, keycard_ok ×1, security_door_open ×1, crawler_screech ×1, vo/fa_elias_ambush ×1, vo/fa_mara_sleep ×1, vo/st_kessler_2 ×1, vo/st_facility ×1, elevator_ride ×1, tunnel_ambience ×1, vo/st_tunnel ×1, reactor_drone ×1, music_explore_reactor ×1, vo/r_mara_06 ×1, music_boss ×1, vo/r_elias_04 ×1, vo/r_unknown_boss ×1, vo/r_unknown_03 ×1, vo/st_boss ×1, vo/r_mara_boss ×1, echo_attack_swipe ×1, signal_lost_sting ×1, vo/ui_elias_gameover ×1, music_menu ×1, ui_start_game ×1, vo/st_wake ×1

## Failed requests (name: reason)
none

## Never played (manifest, not planned)
emitter_fire_2, listener_roar, listener_step_1, listener_step_2, listener_slam, listener_breath_loop, listener_hit_groan, listener_dissolve, access_denied, hologram_appear, node_locked, core_converge, barrier_drop, core_shatter, ending_b_voices, ending_a_surge, radio_power_down, epilogue_dawn, music_finale, music_ending_a, music_ending_b, ui_choice_select, brute_roar, brute_step, brute_smash, crawler_leap, tube_crack, tube_shatter, sleeper_wake_gasp, tunnel_rockfall, tunnel_creak, cannon_equip, cannon_charge, cannon_fire_heavy, cannon_vent, boss_slam, boss_shockwave, boss_step_heavy, boss_weakpoint_crack, boss_stagger, boss_death, music_boss_victory, amb_wolf_howl, amb_vent_shift, amb_electric_buzz, amb_alarm_beep_far

Still unplayed after A2 = wired, but outside this run: Listener detect/strike/hit/dissolve (the run never alerts it),
Echo strike (it dies first), the locked lab door (access_denied), reactor nodes + converge, endings, epilogue, choice
cards; emitter_fire_1 / echo_alert_1 / amb_* are random picks that can miss in one run.

## Never played (planned features, no game code yet)
none

## Voice lines not reached in this run
38 of 61 (later facility/reactor/ending lines are outside the run)

## Game events with no sound
none

## Before (for comparison)
never played: heartbeat_low_loop, scanner_ping_found, emitter_fire_2, echo_attack_swipe, listener_roar, listener_step_1, listener_step_2, listener_slam, listener_breath_loop, listener_hit_groan, listener_dissolve, power_on, lab_door_open, security_door_open, puzzle_solved, hologram_appear, node_locked, core_converge, barrier_drop, core_shatter, ending_b_voices, ending_a_surge, radio_power_down, epilogue_dawn, music_menu, music_ending_a, music_ending_b, ui_start_game, ui_choice_select, echo_emerge_ground, echo_emerge_burst, brute_roar, brute_step, brute_smash, crawler_skitter_loop, crawler_screech, crawler_leap, tube_crack, tube_shatter, sleeper_wake_gasp, tunnel_ambience, tunnel_rockfall, tunnel_creak, cannon_equip, cannon_charge, cannon_fire_heavy, cannon_vent, boss_roar, boss_slam, boss_shockwave, boss_step_heavy, boss_weakpoint_crack, boss_stagger, boss_death, music_boss, music_boss_victory

silent events: objective:set ×5, mark:scanner_unlocked ×1, echo_first_encounter ×1, enemy:hit ×3, mark:echo_defeated ×1, document:read ×3, game:pause ×1

## Mix (14S)
- Longest stretch with neither music nor ambience audible, per scene (s): forest 0.0, facility 0.0, tunnel 0.0, reactor 0.0
- Under voice lines (median gain ratio, 209 samples): music ×0.38, ambience ×0.50
- Master limiter (DynamicsCompressor −3 dB, 20:1) in the chain: yes
- Loudness survey: `node scripts/audio/loudness.mjs` → reports/14S-loudness.json; voice lines leveled by `scripts/audio/level.mjs` (−21 LUFS ±1, ≤ −1.5 dBTP).
