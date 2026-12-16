/**
 * Voice casting + delivery for every line in src/data/dialogue.js (used by scripts/gen-audio.mjs
 * and, for the speaker map, by AudioManager). `tag` is an ElevenLabs audio tag prefix (it is spoken
 * as direction, not read aloud). hero: true -> full Eleven v4; the rest use v4 Turbo (half price).
 * Library voices are added to the account by gen-audio.mjs when they are missing.
 */
export const VOICES = {
  MARA: { name: 'Karla – Youthful, Soft, and Breathy', id: '0TfZ4rvne3QI7UjDxVkM', backup: 'RwZADRjd8b3vxKTsTtLP' }, // backup: Isabel
  ELIAS: { name: 'Miles Reed – Calm Grit', id: 'AbC8oPOKZtEsnzX1POyd', backup: '3YzGaTGef0x5PLEK9yGq' }, // backup: Atlas
  UNKNOWN: { name: 'Tony Smyles – The Art of the Whisper', id: 'kIGjGXPDMVeeNzyvQ4hG', backup: null },
  'THE LOST': { name: 'Blondie – Whispery', id: 'NNlPuk2Pv2RnraA6G8yp', backup: '3YXAuwCx7wB8kSkKCqsu' }, // backup: Lyan
};

export const VO_MODELS = { hero: 'eleven_v4', normal: 'eleven_v4_turbo' };

/** id -> { tag, hero? }. Text comes from DIALOGUE. */
export const VO = {
  f_mara_01: { tag: '[hushed, trembling, close to tears but steady]', hero: true },
  f_elias_01: { tag: '[stunned, barely audible, low]' },
  f_mara_02: { tag: '[urgent whisper, hopeful]' },
  f_unknown_01: { tag: '[whispers, slow, hollow]' },
  f_elias_02: { tag: '[low, uneasy, muttering]' },
  f_mara_03: { tag: '[urgent, breathless]' },
  fa_mara_04: { tag: '[calm, quiet, guiding]' },
  fa_elias_03: { tag: '[quiet, reading aloud, thoughtful]' },
  lost_01: { tag: '[faint breathy whisper, fragile, drifting]' },
  fa_unknown_02: { tag: '[whispers, slow, seductive]' },
  fa_mara_05: { tag: '[tense whisper, cautious]' },
  r_mara_06: { tag: '[soft, overwhelmed, relieved]', hero: true },
  r_elias_04: { tag: '[tender, voice breaking]', hero: true },
  r_mara_07: { tag: '[gentle, serious]' },
  r_unknown_03: { tag: '[whispers, layered, pleading]' },
  r_mara_08: { tag: '[sad, quiet, torn between hope and fear]', hero: true },
  endA_mara: { tag: '[warm, tearful, peaceful]', hero: true },
  endB_mara: { tag: '[echoing, calm, haunting, resolute]', hero: true },
  f_elias_pack: { tag: '[low, grim]' },
  ui_elias_gameover: { tag: '[broken, whisper]' },
  st_wake: { tag: '[groggy, dazed, low]' },
  st_radio_wait: { tag: '[muttering to himself, tense]' },
  st_scanner: { tag: '[quiet, curious, uneasy]' },
  st_echo: { tag: '[shaken, low, almost whispering]' },
  st_hatch: { tag: '[dry, resigned, low]' },
  st_facility: { tag: '[low, careful, observing]' },
  st_kessler_1: { tag: '[thoughtful, uneasy, murmured]' },
  st_kessler_2: { tag: '[grim, quiet, disturbed]' },
  st_lost: { tag: '[soft, sorrowful, murmured]' },
  st_listener: { tag: '[hushed, tense, barely a breath]' },
  st_lift: { tag: '[quiet, tender, determined]' },
  st_reactor: { tag: '[low, focused, awed]' },
  st_tunnel: { tag: '[low, echoing, uneasy]' },
  st_boss: { tag: '[hushed, horrified, steady]' },
  st_choice: { tag: '[broken, tender, murmured]', hero: true },
  // session 09 combat lines (voiced in 11A)
  f_elias_lock: { tag: '[low, focused, muttering]' },
  f_mara_guard: { tag: '[urgent, frightened, protective]' },
  fa_elias_grates: { tag: '[alarmed, shouting, tense]' },
  fa_elias_ambush: { tag: '[breathless, realising, grim]' },
  fa_mara_sleep: { tag: '[tense whisper, very quiet]' },
  t_mara_09: { tag: '[hushed, uneasy, echoing]' },
  t_elias_cannon: { tag: '[impressed, grim, low]' },
  t_unknown_04: { tag: '[whispers, layered, warning]' },
  r_unknown_boss: { tag: '[whispers, layered, menacing]' },
  r_mara_boss: { tag: '[urgent, shouting over noise]', hero: true },
  r_elias_boss: { tag: '[exhausted, determined, low]' },
  // 11A story
  f_mara_lock: { tag: '[alarmed, urgent, breathless]' },
  f_mara_key: { tag: '[pleading, emotional, quiet urgency]', hero: true },
  f_elias_key: { tag: '[low, stunned, bitter]' },
  hint_1473: { tag: '[gentle, patient, helping]' },
  hint_886: { tag: '[gentle, patient, helping]' },
  hint_612: { tag: '[gentle, patient, helping]' },
  fa_mara_power: { tag: '[shaken, breathy, awed]' },
  fa_elias_lost: { tag: '[grim, quiet, heartbroken]' },
  t_mara_01: { tag: '[sad, hushed, echoing]' },
  t_mara_02: { tag: '[serious, focused, warning]' },
  t_elias_01: { tag: '[low, dry, weary]' },
  b_mara_01: { tag: '[terrified whisper, urgent]', hero: true },
  b_mara_02: { tag: '[shouting over noise, urgent, hopeful]' },
  b_elias_01: { tag: '[growl, determined, low]' },
  b_mara_03: { tag: '[relieved, soft, exhausted]' },
};
