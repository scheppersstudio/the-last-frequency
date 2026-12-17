# A2 audio coverage

Scripted run (`npm run test:audio`): opening → forest (walk/sprint/crouch, jump, flashlight, radio, scanner, case,
emitter, documents, first Echo, damage) → hatch → facility (puzzle, power, documents, doors, card, pause, damage)
→ elevator → reactor (node, death) → main menu → new game, plus a CLICK TO START check without ?smoke.
Source: window.__audioLog (debug-only, ?smoke / dev). Before = A1 code with the A1 manifest.

| | before | after |
|---|---|---|
| distinct sounds played | 52 | 138 |
| sound requests that failed | 0 | 0 |
| manifest SFX/amb/music never played (not planned) | 56 | 54 |
| game events with no sound (sound started inside the emit) | 7 | 35 |
| game events with no sound (also none within -0.25..+0.8 s) | – | 0 |

## Played (after)
echo_step_1 ×50, synth:beep ×22, synth:static ×21, radio_squelch ×16, echo_murmur_loop ×16, cutscene_whoosh_1 ×12, footstep_dirt ×11, hide_breath_2 ×11, ui_objective ×10, footstep_asphalt ×10, echo_click_2 ×10, boss_pain_1 ×10, echo_alert_sting ×9, noise_ping_1 ×9, crystal_hit_2 ×9, echo_emerge_ground ×8, crystal_hit_1 ×8, noise_ping_2 ×8, lamp_flicker_on_2 ×8, lamp_flicker_on_1 ×8, echo_emerge_burst ×7, footstep_concrete ×6, hide_breath_1 ×6, boss_pain_2 ×6, echo_click_1 ×5, boss_step_heavy ×5, player_hurt_1 ×4, amb_wolf_howl ×4, cutscene_whoosh_2 ×4, amb_light_buzz_loop ×3, player_land ×3, gun_pickup ×3, echo_hit_static ×3, heartbeat_near_loop ×3, amb_tree_groan ×3, paper ×3, crawler_skitter_loop ×3, music_sting_qte ×3, qte_prompt ×3, echo_alert_1 ×3, player_hurt_2 ×3, footstep_metal ×3, echo_click_3 ×3, crawler_leap ×3, forest_ambience ×2, gun_reveal_pulse ×2, amb_tower_creak ×2, flashlight_click ×2, memory_detect ×2, music_sting_alert_2 ×2, echo_alert_2 ×2, amb_wind_gust ×2, puzzle_solved ×2, qte_success ×2, crawler_screech ×2, heartbeat_low_loop ×2, echo_lost_exhale ×2, hide_enter ×2, hide_exit ×2, boss_roar ×2, amb_energy_crackle ×2, radio_static_violent ×2, amb_generator_hum_loop ×1, music_explore_forest ×1, music_layer_tension ×1, music_layer_hunt ×1, player_jump ×1, radio_pickup ×1, scanner_ping_found ×1, vo/f_mara_01 ×1, radio_switch_on ×1, vo/f_elias_01 ×1, scanner_on ×1, scanner_off ×1, equip_swap ×1, emitter_case_open ×1, vo/n_gun_pickup ×1, emitter_fire_1 ×1, vo/f_elias_02 ×1, pickup_cell ×1, echo_dissolve ×1, vo/f_elias_pack ×1, amb_branch_snap ×1, amb_crow_wings ×1, amb_leaves_rustle ×1, amb_radio_ghost ×1, vo/f_elias_lock ×1, hatch_open ×1, facility_hum ×1, music_explore_facility ×1, vo/fa_mara_04 ×1, power_on ×1, lab_door_open ×1, amb_door_slam_far ×1, vo/fa_unknown_02 ×1, vo/fa_mara_power ×1, keycard_ok ×1, security_door_open ×1, vo/fa_elias_ambush ×1, vo/fa_mara_sleep ×1, vo/st_facility ×1, vo/st_kessler_2 ×1, elevator_ride ×1, tunnel_ambience ×1, music_bed_tunnel ×1, vo/st_tunnel ×1, tunnel_creak ×1, vo/t_mara_09 ×1, music_boss ×1, music_boss_phase2 ×1, music_boss_victory ×1, reactor_drone ×1, music_explore_reactor ×1, vo/r_mara_06 ×1, vo/r_elias_04 ×1, amb_crystal_hum ×1, amb_choir_whisper ×1, music_sting_alert_1 ×1, vo/r_unknown_boss ×1, amb_metal_bang_far ×1, vo/st_boss ×1, amb_metal_groan_2 ×1, vo/n_boss_crystal_01 ×1, qte_fail ×1, crystal_break ×1, freq_lure ×1, freq_stun ×1, freq_jam ×1, vo/r_mara_boss ×1, car_crash ×1, title_sting_2049 ×1, echo_pass_whoosh ×1, memory_chime ×1, relay_power_on ×1, signal_lost_sting ×1, vo/ui_elias_gameover ×1, music_menu ×1, ui_start_game ×1

## Failed requests (name: reason)
none

## Never played (manifest, not planned)
emitter_fire_2, echo_attack_swipe, listener_roar, listener_step_1, listener_step_2, listener_slam, listener_breath_loop, listener_hit_groan, listener_dissolve, access_denied, hologram_appear, node_locked, core_converge, barrier_drop, core_shatter, ending_b_voices, ending_a_surge, radio_power_down, epilogue_dawn, music_tension, music_finale, music_ending_a, music_ending_b, ui_choice_select, brute_roar, brute_step, brute_smash, tube_crack, tube_shatter, sleeper_wake_gasp, tunnel_rockfall, cannon_equip, cannon_charge, cannon_fire_heavy, cannon_vent, boss_slam, boss_shockwave, boss_weakpoint_crack, boss_stagger, boss_death, amb_owl_hoot, amb_tower_static, amb_thunder_far, amb_water_drip, amb_vent_shift, amb_electric_buzz, amb_alarm_beep_far, amb_deep_pulse, amb_far_steps_leaves, amb_metal_groan_1, amb_pipe_knock, amb_rock_settle, amb_chain_rattle, memory_ghost_loop

Still unplayed after A2 = wired, but outside this run: Listener detect/strike/hit/dissolve (the run never alerts it),
Echo strike (it dies first), the locked lab door (access_denied), reactor nodes + converge, endings, epilogue, choice
cards; emitter_fire_1 / echo_alert_1 / amb_* are random picks that can miss in one run.

## Never played (planned features, no game code yet)
none

## Voice lines not reached in this run
96 of 118 (later facility/reactor/ending lines are outside the run)

## Game events with no sound
none

## Before (for comparison)
never played: heartbeat_low_loop, scanner_ping_found, emitter_fire_2, echo_attack_swipe, listener_roar, listener_step_1, listener_step_2, listener_slam, listener_breath_loop, listener_hit_groan, listener_dissolve, power_on, lab_door_open, security_door_open, puzzle_solved, hologram_appear, node_locked, core_converge, barrier_drop, core_shatter, ending_b_voices, ending_a_surge, radio_power_down, epilogue_dawn, music_menu, music_ending_a, music_ending_b, ui_start_game, ui_choice_select, echo_emerge_ground, echo_emerge_burst, brute_roar, brute_step, brute_smash, crawler_skitter_loop, crawler_screech, crawler_leap, tube_crack, tube_shatter, sleeper_wake_gasp, tunnel_ambience, tunnel_rockfall, tunnel_creak, cannon_equip, cannon_charge, cannon_fire_heavy, cannon_vent, boss_roar, boss_slam, boss_shockwave, boss_step_heavy, boss_weakpoint_crack, boss_stagger, boss_death, music_boss, music_boss_victory

silent events: objective:set ×5, mark:scanner_unlocked ×1, echo_first_encounter ×1, enemy:hit ×3, mark:echo_defeated ×1, document:read ×3, game:pause ×1

## Mix (14S)
- Longest stretch with neither music nor ambience audible, per scene (s): forest 0.0, facility 0.0, tunnel 0.0, reactor 0.0
- Under voice lines (median gain ratio, 234 samples): music ×0.38, ambience ×0.50
- Master limiter (DynamicsCompressor −3 dB, 20:1) in the chain: yes
- Loudness survey: `node scripts/audio/loudness.mjs` → reports/14S-loudness.json; voice lines leveled by `scripts/audio/level.mjs` (−21 LUFS ±1, ≤ −1.5 dBTP).
