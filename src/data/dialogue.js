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
  // the hatch lock (88.6) and the fight it starts
  f_mara_lock: { speaker: 'MARA', radio: true, text: "They felt that, Dad. The lock is part of the network. Here they come!" },
  f_mara_key: { speaker: 'MARA', radio: true, text: "They're not hunting you, Dad. They're protecting the signal. It's the only thing keeping them… them." },
  f_elias_key: { speaker: 'ELIAS', radio: false, text: 'Protecting it. From me.' },
  // frequency hints: Mara says the number after 20 s stuck on a puzzle
  hint_1473: { speaker: 'MARA', radio: true, text: 'One four seven point three, Dad.' },
  hint_886: { speaker: 'MARA', radio: true, text: 'Eight eight point six, Dad. The stone by the cabin.' },
  hint_612: { speaker: 'MARA', radio: true, text: 'Six one point two, Dad. It was on the tag.' },
  // Scene 2: the facility
  fa_mara_04: { speaker: 'MARA', radio: true, text: "You're inside. The generators are dead. The numbers on the trees — remember them." },
  fa_elias_03: { speaker: 'ELIAS', radio: false, text: 'One four seven point three. She wanted me to see it.' },
  lost_01: { speaker: 'THE LOST', radio: false, whisper: true, text: '...we were only listening... and it listened back...' },
  fa_unknown_02: { speaker: 'UNKNOWN', radio: true, whisper: true, text: '...stay... stay with us...' },
  fa_mara_05: { speaker: 'MARA', radio: true, text: "Something guards the lift. It can't see you. Don't run." },
  fa_mara_power: { speaker: 'MARA', radio: true, text: 'The lights... I felt that, Dad. The whole network flinched.' },
  fa_elias_lost: { speaker: 'ELIAS', radio: false, text: "Kessler's lullaby. They're keeping them alive in there, Mara included." },
  // The Deep (tunnel): tunnel:enter / cannon:equip / doc_06 read
  t_mara_01: { speaker: 'MARA', radio: true, text: 'They dug these tunnels toward the signal. Every Echo down here was someone, Dad.' },
  t_mara_02: { speaker: 'MARA', radio: true, text: "Kessler built that cannon for the thing at the bottom. Don't waste it." },
  t_elias_01: { speaker: 'ELIAS', radio: false, text: "Miners heard it first. Nobody listened to them either." },
  // The Heart: Listener boss (boss:intro / boss:phase 2 / boss:death)
  b_mara_01: { speaker: 'MARA', radio: true, text: "It's the Listener. It hears everything — don't let it hear you." },
  b_mara_02: { speaker: 'MARA', radio: true, text: "One crystal's gone, it's hurting! Keep moving, Dad — the next one!" },
  b_elias_01: { speaker: 'ELIAS', radio: false, text: "Then listen to this." },
  b_mara_03: { speaker: 'MARA', radio: true, clear: true, text: "It's quiet... for the first time in years. I can feel them breathing, Dad." },
  // Scene 3: the heart of the signal (clear: radio line without the glitching)
  r_mara_06: { speaker: 'MARA', radio: true, clear: true, text: 'Dad. You came.' },
  r_elias_04: { speaker: 'ELIAS', radio: false, text: "I'm here. I'm taking you home." },
  r_mara_07: { speaker: 'MARA', radio: true, clear: true, text: "Tune the three nodes. Then you'll have to choose." },
  r_unknown_03: { speaker: 'UNKNOWN', radio: true, whisper: true, text: '...release us... let the world speak...' },
  r_mara_08: { speaker: 'MARA', radio: false, text: 'If you stabilise it, the world hears itself again — but I stay inside. If you free us... something else wakes up.' },
  endA_mara: { speaker: 'MARA', radio: true, clear: true, text: 'You did it, Dad. I can hear the world again.' },
  endB_mara: { speaker: 'MARA', radio: false, text: 'You gave us back our voices. Now let the world speak.' },
  // Session 09: the Echoes guard the way down (subtitle-only until VO exists)
  f_elias_lock: { speaker: 'ELIAS', radio: false, text: "Locked. There's a frequency on the lock... the scanner can read it." },
  f_mara_guard: { speaker: 'MARA', radio: true, text: "They're coming up out of the ground, Dad. They guard the way down. Don't let them stop you." },
  fa_elias_grates: { speaker: 'ELIAS', radio: false, text: 'The power woke them. They are coming up through the grates!' },
  fa_elias_ambush: { speaker: 'ELIAS', radio: false, text: 'The card... they felt me take it.' },
  fa_mara_sleep: { speaker: 'MARA', radio: true, text: "They're asleep in the tubes. Don't run, don't shoot. Stay low and they won't wake." },
  t_mara_09: { speaker: 'MARA', radio: true, text: 'Under the facility there is an old mine. They came up through it. All of them.' },
  t_elias_cannon: { speaker: 'ELIAS', radio: false, text: 'A resonance cannon. Kessler built something that hits back.' },
  t_unknown_04: { speaker: 'UNKNOWN', radio: true, whisper: true, text: '...not further... not further...' },
  r_unknown_boss: { speaker: 'UNKNOWN', radio: true, whisper: true, text: '...it hears you... it always hears...' },
  r_mara_boss: { speaker: 'MARA', radio: true, text: "It's blind, Dad. It hunts by sound. The crystals on its chest and back, hit the crystals!" },
  r_elias_boss: { speaker: 'ELIAS', radio: false, text: "It's down. The nodes. Now." },
  // Elias self-talk (triggered by src/systems/SelfTalk.js; st_tunnel / st_boss wait for the planned events)
  st_wake: { speaker: 'ELIAS', radio: false, text: 'My head... the car. What happened out here?' },
  st_radio_wait: { speaker: 'ELIAS', radio: false, text: "Pick it up, Elias. Just pick up the radio." },
  st_scanner: { speaker: 'ELIAS', radio: false, text: 'Numbers painted on the trees. Someone wanted me to find these.' },
  st_echo: { speaker: 'ELIAS', radio: false, text: 'That was a person once. I saw a face in the static.' },
  st_hatch: { speaker: 'ELIAS', radio: false, text: "A cellar hatch under the cabin. Of course the way is down." },
  st_facility: { speaker: 'ELIAS', radio: false, text: 'Emergency lights. Whoever worked here left in a hurry.' },
  st_kessler_1: { speaker: 'ELIAS', radio: false, text: 'It answers when we listen. Kessler, what did you wake up?' },
  st_kessler_2: { speaker: 'ELIAS', radio: false, text: 'Volunteers: none. Then who are all these people in the tubes?' },
  st_lost: { speaker: 'ELIAS', radio: false, text: "They aren't monsters. They're people, trapped in the signal." },
  st_listener: { speaker: 'ELIAS', radio: false, text: "It can't see. It only listens. Stay low, stay quiet." },
  st_lift: { speaker: 'ELIAS', radio: false, text: "Down again. Hold on, Mara. I'm almost there." },
  st_reactor: { speaker: 'ELIAS', radio: false, text: 'Three nodes. Three numbers. I remember every one.' },
  st_tunnel: { speaker: 'ELIAS', radio: false, text: 'Old mine shafts. They dug straight down to it.' },
  st_boss: { speaker: 'ELIAS', radio: false, text: "So that's what has been listening to us all this time." },
  st_choice: { speaker: 'ELIAS', radio: false, text: "Whatever I choose, there's no taking it back. Forgive me, Mara." },
  // ad-hoc lines that used to be hard-coded
  f_elias_pack: { speaker: 'ELIAS', radio: false, text: "Strap torn clean through. Whoever carried this didn’t stop to pick it up." },
  ui_elias_gameover: { speaker: 'ELIAS', radio: false, text: '...Mara...' },

  // --- Night round (N1, mentor feedback). n_ = new lines; see docs/NIGHT-PLAN.md ----------------
  // 5-second hook (cold open, ForestScene)
  n_hook_mara: { speaker: 'MARA', radio: true, text: 'DAD!' },
  n_hook_mara_call: { speaker: 'MARA', radio: true, text: 'Dad…? Dad, can you hear me?' },
  n_hook_elias: { speaker: 'ELIAS', radio: false, text: 'Mara... hold on. I’m coming.' },
  // the emitter (gun) pickup
  n_gun_reveal: { speaker: 'ELIAS', radio: false, text: "That light... Kessler's crate. Something's still powered in there." },
  n_gun_pickup: { speaker: 'ELIAS', radio: false, text: 'Finally. Something that hits back.' },
  n_gun_hint: { speaker: 'MARA', radio: true, text: 'Aim at the static, Dad. Click to fire.' },
  // hiding (Mara coaches, Elias reacts)
  n_hide_01: { speaker: 'MARA', radio: true, text: "They can't see you, Dad. They hear you. Hide." },
  n_hide_02: { speaker: 'MARA', radio: true, whisper: true, text: 'Stay still… it’s right there.' },
  n_hide_03: { speaker: 'MARA', radio: true, whisper: true, text: "Breathe slow. It's moving on." },
  n_hide_04: { speaker: 'MARA', radio: true, text: "It's gone. Go, Dad, now." },
  n_hide_elias: { speaker: 'ELIAS', radio: false, whisper: true, text: 'Not a sound. Not one.' },
  // first-time tips (N2b, src/systems/Tutorial.js)
  n_tip_crouch: { speaker: 'MARA', radio: true, whisper: true, text: "They're blind, Dad. Stay low and they can't find you." },
  // noise warnings
  n_noise_01: { speaker: 'ELIAS', radio: false, whisper: true, text: 'Too loud.' },
  n_noise_02: { speaker: 'ELIAS', radio: false, whisper: true, text: 'Damn it. They heard that.' },
  n_noise_03: { speaker: 'MARA', radio: true, text: "Dad, you're too loud! They're turning toward you." },
  // QTE struggle (an Echo grabs Elias)
  n_qte_01: { speaker: 'ELIAS', radio: false, text: 'Get off me!' },
  n_qte_02: { speaker: 'ELIAS', radio: false, text: 'Argh... let... go!' },
  n_qte_03: { speaker: 'MARA', radio: true, text: 'Push it off, Dad! Fight it!' },
  n_qte_win: { speaker: 'ELIAS', radio: false, text: 'Not today.' },
  // frequency powers (lure / stun / jam)
  n_freq_lure: { speaker: 'MARA', radio: true, text: 'Throw a frequency away from you, Dad. They follow the sound.' },
  n_freq_stun: { speaker: 'MARA', radio: true, text: 'Hit them with a burst on their own frequency. It stuns them.' },
  n_freq_jam: { speaker: 'MARA', radio: true, text: "Jam the signal and they're deaf for a few seconds. Use it." },
  n_freq_elias: { speaker: 'ELIAS', radio: false, text: "Let's see you listen to this." },
  // boss crystals
  n_boss_crystal_01: { speaker: 'MARA', radio: true, text: 'The crystals glow when they’re exposed — now!' },
  n_boss_crystal_02: { speaker: 'MARA', radio: true, text: "It's open, Dad! Hit the glowing one!" },
  n_boss_crystal_03: { speaker: 'MARA', radio: true, text: "It's covering them. Wait for the glow." },
  n_boss_crystal_hit: { speaker: 'ELIAS', radio: false, text: 'That one cracked. Again!' },
  n_boss_crystal_last: { speaker: 'MARA', radio: true, text: 'One more crystal. Just one more, Dad!' },
  // cutscene OPENING (src/data/cutscenes.js)
  n_cs_open_static: { speaker: 'UNKNOWN', radio: true, whisper: true, text: '...can you hear us...' },
  n_cs_open_kessler_1: { speaker: 'KESSLER', radio: true, text: 'Log forty-one. Doctor Kessler. The signal is not noise. We sent it a tone. It listened back.' },
  n_cs_open_kessler_2: { speaker: 'KESSLER', radio: true, text: 'Project Lullaby is approved. No machine can hold it down there. A hundred sleeping minds, linked as one, can. God forgive us.' },
  n_cs_open_mara: { speaker: 'MARA', radio: true, text: "Dad, it's me. I found Kessler's station. The people are still down there. I'm going in. Don't come after me." },
  n_cs_open_elias: { speaker: 'ELIAS', radio: false, text: 'Mara...' },
  // cutscene HEART
  n_cs_heart_elias: { speaker: 'ELIAS', radio: false, text: "Mara. What did they do to you..." },
  n_cs_heart_mara: { speaker: 'MARA', radio: true, clear: true, text: "Don't pull the wires, Dad. I'm holding them. All of them." },
  // cutscene CHOICE
  n_cs_choice_mara_1: { speaker: 'MARA', radio: true, clear: true, text: "Kessler fed it people so it would sleep. I'm the lullaby now, Dad." },
  n_cs_choice_mara_2: { speaker: 'MARA', radio: true, clear: true, text: 'Stabilise it and the world is safe, but I stay. Free us, and it wakes. Your choice.' },
  // Kessler logs (KESSLER: older male scientist, heard on tapes / the radio)
  n_kessler_log_02: { speaker: 'KESSLER', radio: true, text: 'Log fifty. The volunteers stopped talking. The signal speaks with their voices now.' },
  n_kessler_log_03: { speaker: 'KESSLER', radio: true, text: 'If anyone finds this: it cannot see. It only hears. Be quiet, and you live.' },
  // N4 signal memories (src/data/memories.js): found by scanning + tuning, heard through the radio
  m_radio_mara_1: { speaker: 'MARA', radio: true, text: 'Dad, can we hear other countries? Like, really far away?' },
  m_radio_elias_1: { speaker: 'ELIAS', radio: true, text: 'Once this valve warms up, kiddo, we can hear the whole world. Hold the light still.' },
  m_radio_mara_2: { speaker: 'MARA', radio: true, text: "It's singing! Dad, listen — it's singing!" },
  m_ranger_1: { speaker: 'RANGER', radio: true, text: 'Ranger post nine, last report. The ground is singing again. Low, under the road. Like a choir with its mouth shut.' },
  m_ranger_2: { speaker: 'RANGER', radio: true, text: "Deer won't cross the clearing. Neither will I. If nobody answers this, don't come looking." },
  m_leave_mara_1: { speaker: 'MARA', radio: true, text: "I have to go, Dad. Kessler's network is the only thing holding all of this together." },
  m_leave_mara_2: { speaker: 'MARA', radio: true, text: "If the network fails, Dad, everyone goes quiet. Everyone. I'll call you. I promise." },
  m_contact_kessler_1: { speaker: 'KESSLER', radio: true, text: 'Day one. We broadcast a single tone into the deep array. Four seconds later, the same tone came back.' },
  m_contact_kessler_2: { speaker: 'KESSLER', radio: true, text: 'Not an echo. Something had changed it. It listened back. Write that down. It listened back.' },
  m_vol_tech_1: { speaker: 'TECHNICIAN', radio: true, text: 'Intake log, shift three. Volunteers: none. Again.' },
  m_vol_tech_2: { speaker: 'TECHNICIAN', radio: true, text: "They're bringing people in from the towns now. Buses, at night. Nobody signs anything. I'm logging it anyway." },
  m_miner_1: { speaker: 'MINER', radio: true, text: "Hear that? Put your ear to the rock. It's humming. Same note, all shift." },
  m_miner_2: { speaker: 'MINER', radio: true, text: "Foreman says it's the pumps. Pumps don't hum my mother's lullaby." },
  m_lock_kessler_1: { speaker: 'KESSLER', radio: true, text: 'We were wrong about the Listener. It is not the thing below.' },
  m_lock_kessler_2: { speaker: 'KESSLER', radio: true, text: 'It is the lock on the door. And we have been feeding the lock, so the door stays shut.' },
  m_core_mara_1: { speaker: 'MARA', radio: true, clear: true, text: 'I connected myself, Dad. Someone had to hold the door.' },
  m_core_mara_2: { speaker: 'MARA', radio: true, clear: true, text: "Don't be angry. You taught me how to fix things. This is me, fixing it." },
  // C2 story timeline (2046: Mara connects herself; 2049: Elias crashes near the zone). VO needed.
  c2_hook_elias: { speaker: 'ELIAS', radio: false, whisper: true, text: 'Three years… that’s her voice.' },
  c2_log_mara: { speaker: 'MARA', radio: true, text: "The network is failing. If no one holds it, everything goes quiet. I'm going in, Dad. Don't come looking." }, // recorded log, 2046
  c2_mara_years: { speaker: 'MARA', radio: true, text: 'Dad… it’s been so long. I can’t feel time in here.' },
  c2_mara_close: { speaker: 'MARA', radio: true, text: "I can only reach you because you're close. Follow my frequency." },
  // F1: the radio switch (V)
  f1_mara_radio: { speaker: 'MARA', radio: true, text: "When they're near, switch me off. They hunt the static." },
  f1_elias_radio_1: { speaker: 'ELIAS', radio: false, text: "Turn the radio on... she might be there." },
  f1_elias_radio_2: { speaker: 'ELIAS', radio: false, text: "Something's coming through. The radio." },
  // N4 forest frequency moment (src/scenes/forest/relay.js)
  n4_stone_elias: { speaker: 'ELIAS', radio: false, text: 'Eighty-eight point six. Painted fresh. Somebody wanted this found.' },
  n4_relay_elias: { speaker: 'ELIAS', radio: false, text: "The ranger's relay. There's still a signal in it." },
  n4_relay_mara: { speaker: 'MARA', radio: true, text: 'There, Dad. Follow the lights to the cabin.' },
};

/** Returns the line with its id, or throws for typos (caught early in dev). */
export function line(id) {
  const l = DIALOGUE[id];
  if (!l) throw new Error(`[dialogue] unknown line ${id}`);
  return { id, ...l };
}
