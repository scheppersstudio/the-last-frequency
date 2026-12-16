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
};
