/**
 * All spoken / transmitted lines. Every line names its speaker (shown in caps).
 * radio: true  -> comes through the radio (static/glitch subtitle style)
 * whisper: true -> quieter, italic subtitle
 * clear: true   -> radio line that comes through clean (no glyph glitching)
 * Voice-over: if public/assets/audio/vo/<id>.mp3 exists it plays and sets the duration;
 * otherwise the subtitle stays up for a reading-time duration.
 */
export const DIALOGUE = {
  f_mara_01: { speaker: 'MARA', radio: true, text: "Dad... if you can hear me, please don't shut it down. They're not what you think they are." },
  f_elias_01: { speaker: 'ELIAS', radio: false, text: "Mara...? That's not possible." },
  f_mara_02: { speaker: 'MARA', radio: true, text: 'Follow the signal. Press R — the scanner shows what they hid.' },
  f_unknown_01: { speaker: 'UNKNOWN', radio: true, whisper: true, text: '...he can hear us...' },
  f_elias_02: { speaker: 'ELIAS', radio: false, text: 'Lullaby... What were they building out here?' },
  f_mara_03: { speaker: 'MARA', radio: true, text: "The station. There's a way down under the cabin. Hurry — they hear the radio too." },
  // Scene 2: the facility
  fa_mara_04: { speaker: 'MARA', radio: true, text: "You're inside. The generators are dead. The numbers on the trees — remember them." },
  fa_elias_03: { speaker: 'ELIAS', radio: false, text: 'One four seven point three. She wanted me to see it.' },
  lost_01: { speaker: 'THE LOST', radio: false, whisper: true, text: '...we were only listening... and it listened back...' },
  fa_unknown_02: { speaker: 'UNKNOWN', radio: true, whisper: true, text: '...stay... stay with us...' },
  fa_mara_05: { speaker: 'MARA', radio: true, text: "Something guards the lift. It can't see you. Don't run." },
  // Scene 3: the heart of the signal (clear: radio line without the glitching)
  r_mara_06: { speaker: 'MARA', radio: true, clear: true, text: 'Dad. You came.' },
  r_elias_04: { speaker: 'ELIAS', radio: false, text: "I'm here. I'm taking you home." },
  r_mara_07: { speaker: 'MARA', radio: true, clear: true, text: "Tune the three nodes. Then you'll have to choose." },
  r_unknown_03: { speaker: 'UNKNOWN', radio: true, whisper: true, text: '...release us... let the world speak...' },
  r_mara_08: { speaker: 'MARA', radio: false, text: 'If you stabilise it, the world hears itself again — but I stay inside. If you free us... something else wakes up.' },
  endA_mara: { speaker: 'MARA', radio: true, clear: true, text: 'You did it, Dad. I can hear the world again.' },
  endB_mara: { speaker: 'MARA', radio: false, text: 'You gave us back our voices. Now let the world speak.' },
};

/** Returns the line with its id, or throws for typos (caught early in dev). */
export function line(id) {
  const l = DIALOGUE[id];
  if (!l) throw new Error(`[dialogue] unknown line ${id}`);
  return { id, ...l };
}
