/**
 * Who may speak when (feedback: "Mara talks too much"). Every MARA and ELIAS line in dialogue.js has a
 * priority here; src/systems/DialogueDirector.js applies the rules to every play call:
 *   STORY   key beats — always play (long ones stop at a sentence end, see SHORT)
 *   HELP    hints / tips — the key prompt is on screen; Mara says it only when the player is stuck
 *           (fails twice, or `stuck` seconds without doing it), once per run
 *   FLAVOUR the rest — Mara: never within 45 s of another Mara line, never while hiding or hunted;
 *           Elias: 30 s apart, never while hiding
 *   EFFORT  Elias grunting through a grab — plays
 * CUT lines keep their id + voice file but are never played (merged with a line that says the same thing,
 * or dropped so silence carries the scene). Cutscene lines and signal memories are not gated.
 * The full list with triggers + fullrun counts: reports/MARA-lines.md.
 */
export const PRIORITY = {
  // --- MARA -----------------------------------------------------------------------------------------
  n_hook_mara_call: 'STORY', // cold open (cutscene)
  c2_log_mara: 'STORY', // OPENING cutscene: why she went in
  f_mara_01: 'STORY', // first contact (shortened)
  c2_mara_years: 'STORY', // first contact: three years
  c2_mara_close: 'STORY', // first contact: follow my frequency
  f1_mara_radio: 'STORY', // F1: first contact ends: switch me off near them
  f1_elias_radio_1: 'HELP', // F1: a held Mara line (RadioSwitch nag)
  f1_elias_radio_2: 'HELP',
  f_mara_02: 'HELP', // "Press R" (the [R] SCANNER hint is on screen)
  n_gun_hint: 'HELP', // "Click to fire" ([LMB] FIRE hint)
  f_mara_03: 'STORY', // the station under the cabin
  f_mara_key: 'STORY', // the Echoes truth: they protect the signal (shortened)
  hint_1473: 'HELP', // puzzle hints: FrequencyPuzzle only asks after 20 s stuck
  hint_886: 'HELP',
  hint_612: 'HELP',
  fa_mara_power: 'FLAVOUR', // the network flinched
  fa_mara_sleep: 'HELP', // sleepers: stay low (spoken if the player wakes them)
  t_mara_01: 'STORY', // every Echo was someone
  r_mara_06: 'STORY', // HEART: "Dad. You came."
  b_mara_01: 'STORY', // the Listener intro
  n_boss_crystal_03: 'HELP', // boss: wait for the glow (once)
  b_mara_02: 'STORY', // boss phase 2
  r_mara_07: 'STORY', // nodes, then the choice
  r_mara_08: 'STORY', // the choice, by her hologram (shortened)
  n_cs_heart_mara: 'STORY',
  n_cs_choice_mara_1: 'STORY', // Lullaby reveal
  n_cs_choice_mara_2: 'STORY',
  endA_mara: 'STORY',
  endB_mara: 'STORY',
  n_tip_crouch: 'HELP',
  n_hide_01: 'HELP',
  n_freq_lure: 'HELP',
  n_freq_stun: 'HELP',
  n_freq_jam: 'HELP',
  n_hide_04: 'FLAVOUR', // "It's gone. Go."
  n_noise_03: 'FLAVOUR', // "you're too loud"
  // cut (merged or dropped)
  n4_relay_mara: 'FLAVOUR', // the lamps say it
  f_mara_guard: 'FLAVOUR', // hatch waves: Elias's lock line + the waves say it
  fa_mara_04: 'FLAVOUR', // facility arrival: the objective says it, hint_1473 if stuck
  t_mara_02: 'FLAVOUR', // = t_elias_cannon
  t_mara_09: 'FLAVOUR', // = t_mara_01
  r_mara_boss: 'FLAVOUR', // = b_mara_01 + the boss HUD hint
  n_boss_crystal_01: 'FLAVOUR', // = n_boss_crystal_03
  n_boss_crystal_02: 'FLAVOUR',
  n_boss_crystal_last: 'FLAVOUR',
  b_mara_03: 'FLAVOUR', // after the boss: silence
  n_hide_02: 'FLAVOUR', // while hiding: silence
  n_hide_03: 'FLAVOUR',
  n_qte_03: 'FLAVOUR', // during a grab
  // never called (kept in dialogue.js)
  n_hook_mara: 'FLAVOUR',
  n_cs_open_mara: 'STORY',
  fa_mara_05: 'FLAVOUR',
  f_mara_lock: 'FLAVOUR',

  // --- ELIAS ----------------------------------------------------------------------------------------
  c2_hook_elias: 'STORY',
  n_hook_elias: 'STORY',
  n_cs_open_elias: 'STORY',
  n_cs_heart_elias: 'STORY',
  f_elias_01: 'STORY',
  f_elias_02: 'STORY', // Lullaby
  f_elias_key: 'STORY',
  f_elias_lock: 'STORY', // the lock: it starts the hatch fight
  fa_elias_03: 'STORY',
  fa_elias_lost: 'STORY',
  t_elias_01: 'STORY',
  t_elias_cannon: 'STORY',
  r_elias_04: 'STORY',
  r_elias_boss: 'STORY',
  b_elias_01: 'STORY',
  n_gun_reveal: 'STORY',
  n_gun_pickup: 'STORY',
  ui_elias_gameover: 'STORY',
  fa_elias_grates: 'FLAVOUR',
  fa_elias_ambush: 'FLAVOUR',
  f_elias_pack: 'STORY', // player-triggered (E on the pack)
  st_radio_wait: 'FLAVOUR',
  st_scanner: 'FLAVOUR',
  st_echo: 'FLAVOUR',
  st_kessler_1: 'FLAVOUR',
  st_kessler_2: 'FLAVOUR',
  st_lost: 'FLAVOUR',
  st_listener: 'FLAVOUR',
  st_lift: 'FLAVOUR',
  st_boss: 'FLAVOUR',
  st_choice: 'FLAVOUR',
  n_noise_01: 'FLAVOUR',
  n_noise_02: 'FLAVOUR',
  n_freq_elias: 'FLAVOUR',
  n_boss_crystal_hit: 'FLAVOUR',
  n_qte_01: 'EFFORT',
  n_qte_02: 'EFFORT',
  // cut
  st_wake: 'FLAVOUR', // the cold open shows it
  st_hatch: 'FLAVOUR', // the objective says it
  st_facility: 'FLAVOUR',
  st_reactor: 'FLAVOUR', // = r_mara_07
  st_tunnel: 'FLAVOUR', // = t_mara_01
  n4_stone_elias: 'FLAVOUR', // = st_scanner
  n4_relay_elias: 'FLAVOUR', // the lamps say it
  n_hide_elias: 'FLAVOUR', // while hiding: silence
  n_qte_win: 'FLAVOUR',
};

export const CUT = new Set([
  'n4_relay_mara', 'f_mara_guard', 'fa_mara_04', 't_mara_02', 't_mara_09', 'r_mara_boss',
  'n_boss_crystal_01', 'n_boss_crystal_02', 'n_boss_crystal_last', 'b_mara_03', 'n_hide_02', 'n_hide_03', 'n_qte_03',
  'n_hook_mara', 'fa_mara_05', 'f_mara_lock',
  'st_wake', 'st_hatch', 'st_facility', 'st_reactor', 'st_tunnel', 'n4_stone_elias', 'n4_relay_elias', 'n_hide_elias', 'n_qte_win',
]);

/** Long STORY lines stop at a sentence end (`end` s into the clip, inside a pause); same voice file. */
export const SHORT = {
  f_mara_01: { text: "Dad... if you can hear me, please don't shut it down.", end: 3.75 },
  f_mara_key: { text: "They're not hunting you, Dad. They're protecting the signal.", end: 3.2 },
  r_mara_08: { text: 'If you stabilise it, the world hears itself again — but I stay inside.', end: 3.3 },
};

/**
 * HELP lines: when Mara may say them. Default: after the player fails twice (hurt, grabbed, spotted, or the
 * same hint asked for again). `stuck`: also after this many seconds without `done`. `done`: drop it.
 * Puzzle hints (hint_*) pass straight away — the terminal already waited 20 s.
 */
export const HELP = {
  f_mara_02: { stuck: 30, done: (g) => g.metrics.scanner_used !== undefined },
  n_gun_hint: { stuck: 20, done: (g) => g.metrics.echo_defeated !== undefined },
  fa_mara_sleep: {},
  n_tip_crouch: { done: (g) => g.player?.crouching },
  n_hide_01: { done: (g) => g.hiding?.hidden },
  n_freq_lure: { done: (g) => g.metrics.freq_lure !== undefined },
  n_freq_stun: { done: (g) => g.metrics.freq_stun !== undefined },
  n_freq_jam: { done: (g) => g.metrics.freq_jam !== undefined },
};

/** The Listener fight: Mara says at most these, three lines in all (intro, the glow once, phase 2). */
export const BOSS_MARA = new Set(['b_mara_01', 'n_boss_crystal_03', 'b_mara_02']);
