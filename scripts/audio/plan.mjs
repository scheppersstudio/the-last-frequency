// Audio phase 1: builds reports/A0-audio-plan.md from the catalog below. No network, no secrets.
// Run: node scripts/audio/plan.mjs
import { writeFileSync } from 'node:fs';
import { DIALOGUE } from '../../src/data/dialogue.js';

const SFX_RATE = 40; // credits per second, duration specified (ElevenLabs docs)
const MUSIC_RATE = 50; // ESTIMATE: derived from API price ($0.15/min music vs $0.12/min SFX @ 40 cr/s); verify with 1 real call
const TTS_MULT = { turbo: 0.5, full: 1 }; // eleven_v4_turbo vs eleven_v4 / eleven_v3 (character_cost_multiplier from GET /v1/models)
const BALANCE = { used: 9824, limit: 10000 };

// ---------- VOICES ----------------------------------------------------------------------
// [id, speaker, tag, text|null (null = from dialogue.js), trigger, status, prio, hero]
const V = [
  ['f_mara_01', 'MARA', '[hushed, trembling, close to tears but steady]', null, 'ForestScene.update → dialogue.play (3 s after New Game, radio on car hood)', 'existing', 'P1', true],
  ['f_elias_01', 'ELIAS', '[stunned, barely audible, low]', null, 'ForestScene #takeRadio → dialogue.play', 'existing', 'P1'],
  ['f_mara_02', 'MARA', '[urgent whisper, hopeful]', null, 'ForestScene #takeRadio (after f_elias_01)', 'existing', 'P1'],
  ['f_unknown_01', 'UNKNOWN', '[whispers, slow, hollow]', null, 'ForestScene #onScannerUsed (first scanner:toggle)', 'existing', 'P1'],
  ['f_elias_02', 'ELIAS', '[low, uneasy, muttering]', null, 'ForestScene #takeEmitter', 'existing', 'P1'],
  ['f_mara_03', 'MARA', '[urgent, breathless]', null, 'ForestScene #afterEcho (first Echo dissolved)', 'existing', 'P1'],
  ['fa_mara_04', 'MARA', '[calm, quiet, guiding]', null, 'FacilityScene.start (1.6 s after arrival)', 'existing', 'P1'],
  ['fa_elias_03', 'ELIAS', '[quiet, reading aloud, thoughtful]', null, 'FacilityScene.update (enter generator room)', 'existing', 'P1'],
  ['lost_01', 'THE LOST', '[faint breathy whisper, fragile, drifting]', null, 'FacilityScene.update (near Lost hologram, power on)', 'existing', 'P1'],
  ['fa_unknown_02', 'UNKNOWN', '[whispers, slow, seductive]', null, 'FacilityScene #powerOn (2.2 s after)', 'existing', 'P1'],
  ['fa_mara_05', 'MARA', '[tense whisper, cautious]', null, 'FacilityScene #openDoor (1.2 s after security door opens)', 'existing', 'P1'],
  ['r_mara_06', 'MARA', '[soft, overwhelmed, relieved]', null, 'ReactorScene.start (1.4 s after arrival)', 'existing', 'P1', true],
  ['r_elias_04', 'ELIAS', '[tender, voice breaking]', null, 'ReactorScene.start (after r_mara_06)', 'existing', 'P1', true],
  ['r_mara_07', 'MARA', '[gentle, serious]', null, 'ReactorScene.start (after r_elias_04)', 'existing', 'P1'],
  ['r_unknown_03', 'UNKNOWN', '[whispers, layered, pleading]', null, 'ReactorScene #openNode (first node, 2.5 s after)', 'existing', 'P1'],
  ['r_mara_08', 'MARA', '[sad, quiet, torn between hope and fear]', null, 'ReactorScene.update (player near Mara hologram)', 'existing', 'P1', true],
  ['endA_mara', 'MARA', '[warm, tearful, peaceful]', null, 'EndingSystem #endingA (epilogue, radio on car hood)', 'existing', 'P1', true],
  ['endB_mara', 'MARA', '[echoing, calm, haunting, resolute]', null, 'EndingSystem #endingB (core shattered)', 'existing', 'P1', true],
  ['f_elias_pack', 'ELIAS', '[low, grim]', 'Strap torn clean through. Whoever carried this didn’t stop to pick it up.', 'ForestScene backpack onInteract → dialogue.say (ad-hoc line; needs an id added to dialogue.js)', 'existing', 'P2'],
  ['ui_elias_gameover', 'ELIAS', '[broken, whisper]', '...Mara...', 'UI.showGameOver (SIGNAL LOST screen text "ELIAS: ...Mara...", currently silent)', 'existing', 'P2'],
];
const SELF = [
  ['Keep moving, Elias.', 'stairwell / long walk idle'],
  ['Breathe. Just breathe.', 'HP < 35 % (UI health "low")'],
  ['Something is wrong with this place.', 'enter a new scene'],
  ['That sound again...', 'scanner interference spikes'],
  ['I am not leaving without her.', 'after Mara line, before a fight'],
  ['Quiet. Stay quiet.', 'Listener within 15 m, crouching'],
  ['Don’t run. Don’t run.', 'Listener within 15 m, sprint pressed'],
  ['What did they do down here?', 'reading a Lullaby document'],
  ['Almost there.', 'objective nearly complete'],
  ['It is listening. I can feel it.', 'Listener / boss idle near'],
  ['Come on, Mara. Talk to me.', 'radio silent for 60 s'],
  ['One more door.', 'door opened'],
  ['The static. It is getting louder.', 'Echo within 20 m, unseen'],
  ['I have to end this.', 'before the boss / the cannon'],
  ['Not today. Not like this.', 'after taking heavy damage'],
];
for (const [i, [text, trig]] of SELF.entries()) {
  V.push([`pl_elias_${String(i + 1).padStart(2, '0')}`, 'ELIAS', '[low, murmured to himself]', text, `PLANNED self-talk: ${trig} (placeholder id + text)`, 'planned', 'P3']);
}
const voices = V.map(([id, speaker, tag, text, trigger, status, prio, hero]) => {
  const t = text ?? DIALOGUE[id]?.text;
  if (!t) throw new Error('no text for ' + id);
  return { id, speaker, tag, text: t, trigger, status, prio, hero: !!hero, chars: t.length, tagged: `${tag} ${t}`.length };
});

// ---------- SFX / AMBIENCE / MUSIC / UI ------------------------------------------------
// [id, cat, trigger, prompt, dur(s), loop, status, prio, src(GEN|CODE|REUSE)]
const S = [];
const add = (...a) => S.push(a);
const G = 'GEN', C = 'CODE', R = 'REUSE';

// -- player
for (const [surf, desc, scene] of [['dirt', 'dry packed dirt, dead leaves and twigs in a cold forest', 'forest'], ['concrete', 'bare concrete floor in an empty corridor, slight echo', 'facility'], ['metal', 'steel grating floor in a large industrial room, hollow ring', 'reactor']]) {
  for (let n = 1; n <= 3; n++) add(`footstep_${surf}_${n}`, 'sfx', `Player.js → player:footstep (${scene}, surface "${surf}"; AudioSystem.footstep picks random + ±8 % rate)`, `Single boot footstep on ${desc}, one step only, close microphone, dry, no music`, 0.5, false, 'existing', 'P1', G);
}
add('player_land', 'sfx', 'Player.js → player:land (reuses footsteps at volume; no new file)', 'reuse footstep_<surface>_N at higher volume', 0, false, 'existing', 'P1', R);
add('player_jump', 'sfx', 'Player.js → player:jump (no handler yet; add)', 'Short cloth rustle and a small breath of a man jumping, no words', 0.5, false, 'existing', 'P3', G);
add('flashlight_click', 'sfx', 'Flashlight.js → flashlight:toggle (AudioSystem already plays "flashlight_click")', 'Single heavy plastic flashlight switch click, crisp, close, dry', 0.5, false, 'existing', 'P1', G);
add('player_hurt_1', 'sfx', 'HealthSystem.damage → player:damaged (no handler yet; add; Echo attack 25? / Listener 40)', 'A man grunting in pain from a hard impact, short, breathy, no words, not graphic', 0.8, false, 'existing', 'P1', G);
add('player_hurt_2', 'sfx', 'HealthSystem.damage → player:damaged (variant)', 'A man hissing through his teeth after a hard hit, short pained exhale, no words, not graphic', 0.8, false, 'existing', 'P2', G);
add('signal_lost_sting', 'sfx', 'Game.#gameOver → player:died (SIGNAL LOST screen)', 'Radio signal dying: descending electronic tone sliding into a flatline beep and then fading static hiss, ominous', 3, false, 'existing', 'P1', G);
add('heartbeat_low_loop', 'sfx', 'UI.setHealth k < 0.35 (health "low" state; add handler)', 'Slow muffled human heartbeat, steady double thump, close, dark, no other sounds', 3, true, 'existing', 'P2', G);
// -- radio / scanner
add('radio_switch_on', 'sfx', 'ForestScene.update stage "wait"→"crackle" (replaces staticBurst 1.1 s at the 3 s mark)', 'Old military handheld radio switching on by itself: a speaker pop, a soft clunk and a rising burst of static, then settling crackle', 1.5, false, 'existing', 'P1', G);
add('radio_pickup', 'sfx', 'ForestScene #takeRadio', 'Picking up a rugged handheld radio off a metal car hood, plastic and metal clunk, short squelch', 1, false, 'existing', 'P2', G);
add('radio_squelch', 'sfx', 'DialogueSystem.#next / #finish for every line with radio:true (play forward at start, rate 1.3 at end)', 'Short two-way radio squelch click and a puff of static, push-to-talk key-up, dry', 0.5, false, 'existing', 'P1', G);
add('radio_effect_voice', 'sfx', 'AudioSystem: Web Audio chain on vo/* of radio:true lines (bandpass 350–3200 Hz, soft clip, noise bed; "clear" lines lighter)', 'APPLY IN CODE, do not generate', 0, false, 'existing', 'P1', C);
add('radio_static_burst', 'sfx', 'AudioSystem.staticBurst (≈20 call sites: radio, Echo hit, doors, nodes, puzzle) — already procedural', 'keep procedural', 0, false, 'existing', 'P1', C);
add('scanner_on', 'sfx', 'ScannerSystem → scanner:toggle active=true', 'A handheld radio scanner powering on: short rising electronic sweep with a soft digital chirp, then a faint hum', 0.8, false, 'existing', 'P1', G);
add('scanner_off', 'sfx', 'ScannerSystem → scanner:toggle active=false', 'A handheld scanner powering off: quick falling electronic tone and a small click', 0.5, false, 'existing', 'P2', G);
add('scanner_hum_beeps', 'sfx', 'AudioSystem.startHum + ScannerSystem tracking beep (procedural)', 'keep procedural', 0, false, 'existing', 'P1', C);
add('scanner_ping_found', 'sfx', 'ForestScene #checkMarkings → scanner:marking ("FREQUENCY LOGGED")', 'Soft sonar-like digital ping with a short shimmering tail, sci-fi, clean', 1, false, 'existing', 'P2', G);
add('echo_interference', 'sfx', 'EnemySystem → AudioSystem.setInterference (grows as Echoes approach) — procedural', 'keep procedural', 0, false, 'existing', 'P1', C);
// -- weapon / pickups
add('emitter_fire_1', 'sfx', 'WeaponSystem.#fire → AudioSystem.zap (replace/layer)', 'Sci-fi signal emitter pulse: short resonant energy zap with a low thump and a bit of radio static, not a gunshot', 0.8, false, 'existing', 'P1', G);
add('emitter_fire_2', 'sfx', 'WeaponSystem.#fire (variant)', 'Compact sci-fi radio-wave pulse blast, sharp crackle then a falling tone, not a gunshot', 0.8, false, 'existing', 'P2', G);
add('emitter_empty_click', 'sfx', 'WeaponSystem: charges < 1 (procedural beep 220 Hz)', 'keep procedural', 0, false, 'existing', 'P2', C);
add('emitter_case_open', 'sfx', 'ForestScene #takeEmitter (case lid opens)', 'Metal equipment case with two latches unclipping and the lid swinging open, short', 1.2, false, 'existing', 'P2', G);
add('pickup_cell', 'sfx', 'ForestScene #takeCell, ReactorScene recharge cells (replaces beep 1800 Hz)', 'Energy cell pickup: bright rising electronic chirp with a soft charge-up shimmer', 1, false, 'existing', 'P2', G);
add('equip_swap', 'sfx', 'ViewModel.equip radio ↔ emitter (keys 1 / 2)', 'Small handheld device swapped in the hand, light plastic clack and strap rustle', 0.5, false, 'existing', 'P3', G);
add('paper', 'sfx', 'DocumentReader.open → audio.play("paper") (already wired)', 'A sheet of old paper picked up and unfolded, soft rustle, close', 0.8, false, 'existing', 'P1', G);
// -- Echo
add('echo_alert_1', 'sfx', 'Echo.onStateChange "detect" (replaces procedural screech)', 'A distorted digital shriek like a radio signal screaming, human-sounding but wrong, layered static, unsettling, not gory', 1.5, false, 'existing', 'P1', G);
add('echo_alert_2', 'sfx', 'Echo.onStateChange "detect" (variant)', 'A glitching broken-radio wail, rising pitch, tearing static, ghostly, not gory', 1.5, false, 'existing', 'P2', G);
add('echo_murmur_loop', 'sfx', 'Echo.update, positional loop while patrol/idle (volume by distance)', 'Faint distorted whispering voices buried in radio static, unintelligible, eerie, steady, no sudden peaks', 4, true, 'existing', 'P2', G);
add('echo_step_1', 'sfx', 'Echo.update gait events (new hook)', 'A slow dragging shuffle footstep of a heavy stumbling figure on concrete, one step', 0.5, false, 'existing', 'P3', G);
add('echo_attack_swipe', 'sfx', 'Echo state "attack" at windup (C.attackWindup)', 'Fast whooshing arm swipe through air with a rasp of static, short', 0.8, false, 'existing', 'P2', G);
add('echo_hit_glitch', 'sfx', 'Echo.hit → enemy:hit (staticBurst 0.35 s, procedural)', 'keep procedural', 0, false, 'existing', 'P1', C);
add('echo_dissolve', 'sfx', 'Echo.hit → state "dissolve" (replaces staticBurst 1.6 s). Also reused by every enemy at other rates', 'A creature dissolving into radio static: a descending crumble of white noise, a fading digital whisper and a soft final hiss, no gore', 2, false, 'existing', 'P1', G);
// -- Listener (existing)
add('listener_roar', 'sfx', 'Listener.onStateChange "detect" (with screech 0.3 + staticBurst 1.0)', 'A huge distorted roar of a blind giant creature through radio static, deep layered growl, long breath, not gory', 2.5, false, 'existing', 'P1', G);
add('listener_step_1', 'sfx', 'Listener gait (new hook, 2 variants; rate ±)', 'A very heavy slow footstep of a giant creature on concrete, deep thud with a slight floor rumble', 1, false, 'existing', 'P1', G);
add('listener_step_2', 'sfx', 'Listener gait (variant)', 'Another heavy giant footstep on concrete, deep thud, short rubble rattle', 1, false, 'existing', 'P2', G);
add('listener_slam', 'sfx', 'Listener.onStrike (staticBurst 0.5 + shake 0.7)', 'A massive overhead fist slam on a concrete floor, deep boom with a crack and falling debris', 1.2, false, 'existing', 'P1', G);
add('listener_breath_loop', 'sfx', 'Listener idle/patrol/search (positional loop)', 'Slow deep wheezing breath of a huge creature listening in the dark, low rumble, eerie, steady', 4, true, 'existing', 'P2', G);
add('listener_hit_groan', 'sfx', 'Listener.hit → stunned', 'A short pained distorted grunt of a giant creature, low, with static, not gory', 0.8, false, 'existing', 'P2', G);
add('listener_dissolve', 'sfx', 'Listener state "dissolve" (2.2 s)', 'A giant creature collapsing into radio static: a long descending groan fading into hiss and crumbling noise, no gore', 3, false, 'existing', 'P1', G);
// -- world: forest / facility
add('hatch_open', 'sfx', 'ForestScene hatch onInteract (just before scenes.load("facility"))', 'Heavy rusty metal cellar hatch hauled open: chain rattle, groaning hinges, a thud against the ground', 2.5, false, 'existing', 'P1', G);
add('power_on', 'sfx', 'FacilityScene #powerOn (replaces staticBurst 0.8 s)', 'Industrial generator spooling up with a heavy relay clunk, then fluorescent tubes stuttering on with electric buzz, ending in a steady hum', 4, false, 'existing', 'P1', G);
add('lab_door_open', 'sfx', 'FacilityScene #powerOn → lab door slides (1.3 s)', 'Heavy sci-fi sliding door opening with a pneumatic hiss and a mechanical clunk', 1.5, false, 'existing', 'P1', G);
add('security_door_open', 'sfx', 'FacilityScene #openDoor (door slides 1.8 s)', 'Massive blast door sliding open: deep motor grind, metal scrape, a final thud and a hiss of air', 2.5, false, 'existing', 'P1', G);
add('keycard_ok', 'sfx', 'FacilityScene #takeCard + #openDoor (beep 1500 Hz)', 'Access card reader accepting a card: short double electronic beep, bright, then a lock unlatching click', 0.8, false, 'existing', 'P2', G);
add('access_denied', 'sfx', 'FacilityScene #denied, ReactorScene echo-too-close (beep 240 Hz)', 'Harsh low electronic buzzer, access denied, short', 0.5, false, 'existing', 'P2', G);
add('puzzle_solved', 'sfx', 'FrequencyPuzzle solve chime (procedural 880/1320/1760 Hz) — optional upgrade', 'A clean terminal success chime: three rising soft digital tones with a short shimmering tail', 1.5, false, 'existing', 'P3', G);
add('puzzle_terminal_beeps', 'sfx', 'FrequencyPuzzle open static + lock beeps (procedural)', 'keep procedural', 0, false, 'existing', 'P1', C);
add('hologram_appear', 'sfx', 'FacilityScene Lost figure (power on, near) + ReactorScene Mara hologram', 'A ghostly hologram flickering into existence: electric shimmer, a low sub-bass swell and a faint whisper-like hiss', 2, false, 'existing', 'P2', G);
add('elevator_ride', 'sfx', 'FacilityScene #takeLift (beep 660 Hz) → scenes.load("reactor") fade', 'Industrial elevator: button beep, doors closing, motor humming and descending, a long ride, final soft arrival ding', 5, false, 'existing', 'P1', G);
// -- reactor / endings
add('node_locked', 'sfx', 'ReactorScene #lockNode (replaces staticBurst 0.5 + shake)', 'An energy node locking onto a reactor core: a deep resonant tone, a beam surge and a metallic clunk', 1.5, false, 'existing', 'P1', G);
add('core_converge', 'sfx', 'ReactorScene #converge (3rd node; staticBurst 1.2 + shake 0.7 + burst)', 'Massive energy surge as three beams converge into a reactor core: rising whoosh into a deep boom, ringing aftermath, radio static', 4, false, 'existing', 'P1', G);
add('barrier_drop', 'sfx', 'ReactorScene barrier fade (1.2 s after converge)', 'A force-field barrier collapsing: electric crackle fading down with a glassy ring', 1.5, false, 'existing', 'P3', G);
add('echo_spawn_static', 'sfx', 'ReactorScene #updateWaves (staticBurst 0.5, procedural)', 'keep procedural', 0, false, 'existing', 'P2', C);
add('core_shatter', 'sfx', 'ReactorScene #updateEnding ending B: en.shattered (staticBurst 1.5 + shake 1)', 'A glowing energy core shattering into thousands of shards of light: huge boom, glassy crash, ringing and a rush of voices-like static', 3, false, 'existing', 'P1', G);
add('ending_b_voices', 'sfx', 'EndingSystem #endingB, 3 s before white noise (the released rise from the pit)', 'Hundreds of ghostly whispering voices rising together, breathy choir of the lost, static, eerie but not violent', 8, false, 'existing', 'P2', G);
add('ending_b_rumble', 'sfx', 'EndingSystem #endingB audio.rumble(15 s) — procedural', 'keep procedural', 0, false, 'existing', 'P1', C);
add('ending_a_surge', 'sfx', 'EndingSystem #endingA (core stabilises, 7.2 s; staticBurst 1.2)', 'A warm swelling surge of light-like sound: a rising harmonic hum resolving into a pure soft tone, peaceful', 6, false, 'existing', 'P2', G);
add('radio_power_down', 'sfx', 'EpilogueScene.radioOff (end of ending A)', 'A handheld radio fading out: final soft static, a falling tone, a click, then silence', 3, false, 'existing', 'P1', G);
// -- ambience
add('forest_ambience', 'ambience', 'ForestScene.ambience → SceneManager → AudioSystem.setAmbience (loop, 0.5)', 'Dead cold forest at night: low wind through bare branches, creaking trunks, very distant faint radio static, no birds, no music', 20, true, 'existing', 'P1', G);
add('facility_hum', 'ambience', 'FacilityScene.ambience (loop)', 'Abandoned underground facility: low electrical mains hum, slow ventilation, distant metallic creaks and drips, dark, empty', 20, true, 'existing', 'P1', G);
add('reactor_drone', 'ambience', 'ReactorScene.ambience (loop)', 'Giant reactor chamber: deep pulsing energy drone, rhythmic low throb, high ghostly resonance, distant whispers in the hum', 20, true, 'existing', 'P1', G);
add('epilogue_dawn', 'ambience', 'EpilogueScene.ambience (currently null; set to this)', 'Forest at dawn after a long night: soft calm wind, a few distant birds waking, peaceful, gentle', 12, true, 'existing', 'P2', G);
// -- music
add('music_menu', 'music', 'Game.#showTitle (new: AudioSystem.music("menu"); title screen)', 'Sparse dark ambient horror theme: a slow detuned radio-tone drone, faint morse-like pulses, a lonely low piano note now and then, tense and sad, instrumental, no drums', 30, true, 'existing', 'P2', G);
add('music_explore_forest', 'music', 'AudioManager: explore layer in the forest (quiet, under ambience)', 'Very sparse dark ambient: a low cold drone, a distant detuned radio tone and faint slow piano notes, lonely and uneasy, quiet, instrumental, no drums, loopable', 30, true, 'existing', 'P2', G);
add('music_explore_facility', 'music', 'AudioManager: explore layer in the facility (and mining tunnel)', 'Dark industrial ambient: slow metallic drone, distant mechanical pulses, faint high glassy tones, cold and uneasy, quiet, instrumental, no drums, loopable', 30, true, 'existing', 'P2', G);
add('music_explore_reactor', 'music', 'AudioManager: explore layer in the reactor (before waves)', 'Ominous sci-fi ambient: deep slow pulsing synth bass, shimmering resonant pads and faint whispering textures, awe and dread, quiet, instrumental, loopable', 30, true, 'existing', 'P2', G);
add('music_tension', 'music', 'EnemySystem: any Echo in chase (new adaptive layer, crossfade)', 'Tense horror chase layer: low pulsing synth, scraping strings, ticking percussion, fast but restrained, instrumental, loopable', 24, true, 'existing', 'P2', G);
add('music_finale', 'music', 'ReactorScene waves (engaged; stops at converge)', 'Epic dark sci-fi finale loop: heavy low drums, rising resonant synth arpeggio, choir pad, urgent but hopeful, instrumental', 30, true, 'existing', 'P2', G);
add('music_ending_a', 'music', 'EndingSystem #endingA → title card → credits', 'Emotional hopeful piano and warm strings, slow, gentle, bittersweet resolution, a father and daughter reunion, instrumental', 30, false, 'existing', 'P2', G);
add('music_ending_b', 'music', 'EndingSystem #endingB → title card → credits', 'Eerie ethereal ending: slow whispering choir, cold glassy synths and a low sub pulse, unsettling but awe-filled, instrumental', 30, false, 'existing', 'P2', G);
// -- ui
add('ui_click', 'ui', 'UI.#showScreen buttons (hover/click/back/pause/resume/slider) — do in code (Web Audio tick) first', 'keep procedural (short high tick, 40 ms)', 0, false, 'existing', 'P1', C);
add('ui_pause_resume', 'ui', 'game:pause / game:resume (add low-pass + short tone in code)', 'keep procedural', 0, false, 'existing', 'P2', C);
add('ui_start_game', 'ui', 'Game.#newGame (New Game button)', 'A single deep cinematic hit with a short radio static burst and a long dark tail, title-card style', 2, false, 'existing', 'P2', G);
add('ui_choice_select', 'ui', 'UI.showChoice A / B select', 'A soft but weighty confirmation tone, low resonant chime with a faint static tail', 1.5, false, 'existing', 'P3', G);

// -- PLANNED -------------------------------------------------------------------------
// Echoes clawing out of the ground
add('echo_emerge_ground', 'sfx', 'PLANNED Echo emerge (clawing out of the ground)', 'Hands clawing up through hard dry dirt: cracking soil, grit falling, muffled scratching and a rising distorted static moan', 3, false, 'planned', 'P3', G);
add('echo_emerge_burst', 'sfx', 'PLANNED Echo emerge, ground breaks', 'Earth bursting open as a creature pushes out, dirt spray and a short static screech, no gore', 1.5, false, 'planned', 'P3', G);
// Brute
add('brute_roar', 'sfx', 'PLANNED Brute detect', 'A thick distorted bellow of a hulking static-covered creature, deep and wide, ending in a rasp, not gory', 2, false, 'planned', 'P3', G);
add('brute_step', 'sfx', 'PLANNED Brute gait (also derive 2nd variant via rate 0.85)', 'Heavy lumbering stomp of a large creature on concrete, deep thud, short rattle', 1, false, 'planned', 'P3', G);
add('brute_smash', 'sfx', 'PLANNED Brute attack', 'A huge double-fisted smash on a floor, deep impact, cracking concrete, dust falling', 1.2, false, 'planned', 'P3', G);
add('brute_dissolve', 'sfx', 'PLANNED Brute dissolve: REUSE echo_dissolve at rate 0.7', 'reuse echo_dissolve', 0, false, 'planned', 'P3', R);
// Crawler
add('crawler_skitter_loop', 'sfx', 'PLANNED Crawler move (positional loop, rate by speed)', 'Fast dry skittering of a low crawling creature on concrete, clicking scuttle, rhythmic, unsettling, not insect gore', 3, true, 'planned', 'P3', G);
add('crawler_screech', 'sfx', 'PLANNED Crawler detect', 'A thin high-pitched distorted screech through radio static, sharp, short', 1.2, false, 'planned', 'P3', G);
add('crawler_leap', 'sfx', 'PLANNED Crawler attack (leap)', 'A quick scrabbling lunge and a hissing swipe, fast whoosh with a rasp of static', 0.8, false, 'planned', 'P3', G);
add('crawler_dissolve', 'sfx', 'PLANNED Crawler dissolve: REUSE echo_dissolve at rate 1.3', 'reuse echo_dissolve', 0, false, 'planned', 'P3', R);
// Sleepers
add('tube_crack', 'sfx', 'PLANNED Sleeper tube: glass starts cracking (before break)', 'Thick glass containment tube cracking under pressure, creaking fractures spreading, liquid dripping, tense', 2, false, 'planned', 'P3', G);
add('tube_shatter', 'sfx', 'PLANNED Sleeper breaks out of its tube', 'A large glass cylinder shattering outward with a splash of liquid and a hiss of escaping vapor, big crash', 2.5, false, 'planned', 'P3', G);
add('sleeper_wake_gasp', 'sfx', 'PLANNED Sleeper wakes', 'A long rasping gasp and shaky breaths of someone waking after years, distorted slightly with static, no words, not gory', 1.5, false, 'planned', 'P3', G);
// Mining tunnel
add('tunnel_ambience', 'ambience', 'PLANNED MiningTunnelScene.ambience (loop)', 'Deep mine tunnel: slow dripping water, distant rock creaks, faint cold wind, deep room tone, claustrophobic', 20, true, 'planned', 'P3', G);
add('tunnel_rockfall', 'sfx', 'PLANNED tunnel event (rockfall / collapse)', 'Rocks and gravel tumbling down in a tunnel, rumble, scattered stone impacts, dust settling', 3, false, 'planned', 'P3', G);
add('tunnel_creak', 'sfx', 'PLANNED tunnel wooden supports / mine cart', 'Old wooden mine support beams creaking under load and a rusty mine cart wheel squeaking, short', 2, false, 'planned', 'P3', G);
// Resonance Cannon
add('cannon_equip', 'sfx', 'PLANNED Resonance Cannon pickup/equip', 'A heavy sci-fi cannon being shouldered, metal latches, a rising capacitor whine and a soft thunk', 1.5, false, 'planned', 'P3', G);
add('cannon_charge', 'sfx', 'PLANNED Resonance Cannon charge (hold LMB; rate scales with charge)', 'Sci-fi energy weapon charging up: a rising oscillating whine with growing harmonic resonance, builds steadily', 3, false, 'planned', 'P3', G);
add('cannon_fire_heavy', 'sfx', 'PLANNED Resonance Cannon heavy fire', 'A massive sci-fi resonance cannon blast: a deep shockwave boom, a ringing tone and a trailing radio crackle, cinematic', 2.5, false, 'planned', 'P3', G);
add('cannon_vent', 'sfx', 'PLANNED Cannon cooldown / overheat', 'Steam venting from an overheated energy weapon, hiss and metallic ticking as it cools', 1.5, false, 'planned', 'P3', G);
// Listener boss
add('boss_roar', 'sfx', 'PLANNED Listener boss intro / phase change', 'An enormous terrifying roar of a colossal blind creature, deep layered growl, huge, with radio static, long echo, not gory', 3, false, 'planned', 'P3', G);
add('boss_slam', 'sfx', 'PLANNED boss slam attack', 'A colossal ground slam, deep earth-shaking boom, concrete cracking, debris', 1.5, false, 'planned', 'P3', G);
add('boss_shockwave', 'sfx', 'PLANNED boss shockwave (after slam)', 'A radiating sonic shockwave rolling outward: low sub-bass sweep, rumbling air and a distorted ring', 2.5, false, 'planned', 'P3', G);
add('boss_step_heavy', 'sfx', 'PLANNED boss footsteps (2nd variant = rate 0.8; also shakes camera)', 'Colossal footstep of a giant creature, extremely deep thud with floor tremor and rattling debris', 1.2, false, 'planned', 'P3', G);
add('boss_weakpoint_crack', 'sfx', 'PLANNED weak point hit (armour cracking, hit-stop)', 'A hard crystalline crack as a glowing weak point fractures, sharp crack, high ring and a pained distorted groan', 1.5, false, 'planned', 'P3', G);
add('boss_stagger', 'sfx', 'PLANNED boss stagger', 'A colossal creature groaning and staggering, heavy scrape and deep pained moan with static', 1.5, false, 'planned', 'P3', G);
add('boss_death', 'sfx', 'PLANNED boss death (dissolve into static)', 'A colossal creature dying: a long descending roar breaking into overwhelming radio static, then fading to silence, no gore', 6, false, 'planned', 'P3', G);
add('music_boss', 'music', 'PLANNED Listener boss fight (loop, 2 layers by phase)', 'Intense dark boss battle: heavy pounding drums, distorted bass, screeching strings, radio-static textures, relentless and epic, instrumental, loopable', 40, true, 'planned', 'P3', G);
add('music_boss_victory', 'music', 'PLANNED boss defeated sting', 'A short relieved sting: low drone settling into a quiet piano chord, exhausted, hopeful, instrumental', 6, false, 'planned', 'P3', G);

const sfx = S.map(([id, cat, trigger, prompt, dur, loop, status, prio, src]) => {
  const rate = cat === 'music' ? MUSIC_RATE : SFX_RATE;
  return { id, cat, trigger, prompt, dur, loop, status, prio, src, credits: src === G ? Math.round(dur * rate) : 0 };
});

// ---------- numbers -------------------------------------------------------------------
const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
const remaining = BALANCE.limit - BALANCE.used;
const genSfx = sfx.filter((x) => x.src === G);
const byCat = (cat) => genSfx.filter((x) => x.cat === cat);
const vCred = (v, m) => Math.round(v.tagged * m);
const tot = {
  voiceExisting: voices.filter((v) => v.status === 'existing'),
  voicePlanned: voices.filter((v) => v.status === 'planned'),
};
const prioSum = (p) => sum(genSfx.filter((x) => x.prio === p), (x) => x.credits) + sum(voices.filter((v) => v.prio === p), (v) => vCred(v, TTS_MULT.turbo));

const esc = (s) => String(s).replace(/\|/g, '\\|');
const lines = [];
const out = (s = '') => lines.push(s);

out('# A0 — Audio plan (Phase 1: audit + plan only, nothing generated)');
out();
out(`Written 2026-12-16. Source: full code read (dialogue.js, every \`events.emit/on\`, all 3 scenes + epilogue, Player, Flashlight, Weapon, Scanner, FrequencyPuzzle, Echo, Listener, UI, Game, EndingSystem, AudioSystem). Generated by \`scripts/audio/plan.mjs\` (numbers are computed, not typed). API key was read from \`process.env\` only and never printed or stored.`);
out();
out('## 0. Read this first');
out(`- **Remaining ElevenLabs balance: ${remaining} credits** (used ${BALANCE.used} / limit ${BALANCE.limit}; tier "payg"; \`can_extend_character_limit: false\`; resets 2026-12-28, i.e. *after* the 17 Dec deadline).`);
out(`- The full plan below costs **~${sum(genSfx, (x) => x.credits) + sum(voices, (v) => vCred(v, TTS_MULT.turbo))} credits**; the P1 (must-have for the demo) subset alone costs **~${prioSum('P1')}**. So ${remaining} credits will not cover even the 17 dialogue lines. **A top-up / plan upgrade is required before Phase 2** (or we cut hard: see section 6).`);
out(`- Voice slots: **${13} used / 3 allowed**. Library (shared) voices must be added to "My Voices" to be usable by the API → the 4 proposed library voices are probably blocked until slots are freed (delete unused generated voices, or upgrade). Premade voices and the account's own voices work without a slot (fallbacks listed in section 4).`);
out('- Today the game ships **zero audio files**: `public/assets/audio` is empty. All sound is procedural (beeps, static, zap, screech, rumble, muffle). AudioSystem loads `<name>.(ogg|mp3|wav|webm|m4a)` from `assets/audio/` automatically, and `vo/<line id>` for subtitles, so generated files only need the right names (ids below).');
out('- Priorities: **P1** = needed for the submission build; **P2** = polish; **P3** = planned features / extras. `src`: GEN = generate with ElevenLabs, CODE = keep/do in Web Audio (0 credits), REUSE = existing file at another rate (0 credits).');
out();

// ---- voices
out('## 1. Voice lines (category: voice)');
out(`Model: **eleven_v4_turbo** (×0.5 per character, supports audio tags). Hero lines (★) can be re-rolled on **eleven_v4** (×1) if budget allows. Chars = text only; "billed" = tag + text. Radio filter is applied **in code**, never generated.`);
out();
out('| id | speaker | delivery tag | line | chars | billed | cr @ turbo | trigger | status | prio |');
out('|---|---|---|---|---:|---:|---:|---|---|---|');
for (const v of voices) out(`| ${v.id}${v.hero ? ' ★' : ''} | ${v.speaker} | ${esc(v.tag)} | ${esc(v.text)} | ${v.chars} | ${v.tagged} | ${vCred(v, TTS_MULT.turbo)} | ${esc(v.trigger)} | ${v.status} | ${v.prio} |`);
out();
const vE = tot.voiceExisting, vP = tot.voicePlanned;
out(`Existing voice lines: **${vE.length}** (${sum(vE, (v) => v.chars)} chars; ${sum(vE, (v) => v.tagged)} billed → **${sum(vE, (v) => vCred(v, 0.5))} cr** turbo / ${sum(vE, (v) => vCred(v, 1))} cr full). Planned self-talk: **${vP.length}** (${sum(vP, (v) => v.chars)} chars; ${sum(vP, (v) => v.tagged)} billed → **${sum(vP, (v) => vCred(v, 0.5))} cr** turbo).`);
out();

// ---- sfx tables per category
const cats = [['sfx', '2. Sound effects (category: sfx)'], ['ambience', '3. Ambience loops (category: ambience)'], ['music', '3b. Music (category: music)'], ['ui', '3c. UI sounds (category: ui)']];
for (const [cat, title] of cats) {
  const rows = sfx.filter((x) => x.cat === cat);
  out(`## ${title}`);
  out(cat === 'sfx' ? `Model: **eleven_text_to_sound_v3** (v2 is deprecated, removed 1 Mar 2027). Always pass \`duration_seconds\` (billed ${SFX_RATE} cr/s; min 0.5 s). \`loop:true\` for loops.` : cat === 'ambience' ? `Same endpoint/model, \`loop:true\`, ${SFX_RATE} cr/s.` : cat === 'music' ? `Model: **music_v2** (music_v1 is deprecated, removed 31 Jan 2027), \`force_instrumental:true\`. Cost per second is not documented; **${MUSIC_RATE} cr/s is an estimate** (to be confirmed after the first real call).` : 'Procedural unless noted.');
  out();
  out('| id | trigger (file + event) | ElevenLabs prompt | dur s | loop | credits | src | status | prio |');
  out('|---|---|---|---:|---|---:|---|---|---|');
  for (const x of rows) out(`| ${x.id} | ${esc(x.trigger)} | ${esc(x.prompt)} | ${x.src === G ? x.dur : '–'} | ${x.loop ? 'yes' : 'no'} | ${x.credits} | ${x.src} | ${x.status} | ${x.prio} |`);
  out();
}

// ---- voices proposal
out('## 4. Recommended voices (from the API: GET /v2/voices and GET /v1/shared-voices)');
out();
out('| character | pick (name · id) | why | backup (name · id) |');
out('|---|---|---|---|');
out('| MARA (girl ~16, soft, scared but brave) | **Karla – Youthful, Soft, and Breathy** · `0TfZ4rvne3QI7UjDxVkM` (library, American, young, free-allowed) | soft, breathy, young American; room for a trembling delivery tag | Isabel – Soft Spoken Teen Youth · `RwZADRjd8b3vxKTsTtLP` (teen, soft, Australian accent) |');
out('| ELIAS (tired man ~45, low, gravelly) | **Miles Reed – Calm Grit** · `AbC8oPOKZtEsnzX1POyd` (library, American, middle-aged) | calm, low, gravelly, intimate and emotional; reads as exhausted not aggressive | Atlas – Deep, Gravelly Narrator · `3YzGaTGef0x5PLEK9yGq` |');
out('| UNKNOWN (deep layered whisper) | **WotR Vetala** · `MK3v5l9tboBowuOLOPzO` (your own generated voice: "deep, inhuman, very low, guttural") | already in your account (no slot, no purchase); use `[whispers]` + 2 detuned copies layered in code for the "layered" feel | Tony Smyles – The Art of the Whisper · `kIGjGXPDMVeeNzyvQ4hG` (library, hypnotic whisper) |');
out('| THE LOST (breathy fragile whisper) | **Blondie – Whispery** · `NNlPuk2Pv2RnraA6G8yp` (library, young, soft breathy, cinematic) | airy, delicate, intimate; British lilt is acceptable for a ghost | Lyan – Soft spoken, Intimate, Whispery · `3YXAuwCx7wB8kSkKCqsu` (American; free-allowed = false) |');
out();
out('**No-slot fallbacks (premade, usable immediately):** MARA → Sarah `EXAVITQu4vr4xnSDxMaL` (young, reassuring; add `[trembling]`) · ELIAS → Callum `N2lVS1w4EtoT3dr4eOWO` (gravelly, middle-aged) or Brian `nPczCjzI2devNBz1zQrb` · UNKNOWN → WotR Vetala (own) · THE LOST → Jessica `cgSgspJ2msm6clMCkdW9` or Sarah with `[whispers]`.');
out('Also available in your account but from another project: WotR Ferryman `L6NT85jyWuDlNA0IAwFW` ("tired, heavy-set, ~50") could voice ELIAS but is likely not American. Listen to previews before committing: voices were chosen from metadata only, not from audio.');
out();

// ---- credits
out('## 5. Credits');
out();
out('### Balance (GET /v1/user/subscription, numbers only)');
out(`character_count **${BALANCE.used}** · character_limit **${BALANCE.limit}** · **remaining ${remaining}** · voice_slots_used 13 / voice_limit 3 · next reset 2026-12-28.`);
out();
out('### Pricing basis');
out(`- TTS: 1 credit/char × model multiplier (from \`GET /v1/models\`): eleven_v4 / v3 / multilingual_v2 = ×1; **eleven_v4_turbo, eleven_v3_conversational, flash_v2.5, turbo_v2.5 = ×0.5**. Best value with audio tags and emotion: **eleven_v4_turbo**.`);
out(`- Sound effects: **${SFX_RATE} credits per second** with \`duration_seconds\` set (docs), 0.5–30 s. Best (only) model: **eleven_text_to_sound_v3**.`);
out(`- Music: undocumented credits; API list price $0.15/min vs $0.12/min SFX ⇒ **~${MUSIC_RATE} cr/s (estimate)**, 3 s – 10 min. Best model: **music_v2**.`);
out();
out('### Totals by category (generated items only)');
out();
out('| category | items to generate | credits |');
out('|---|---:|---:|');
const rowsT = [
  ['voice – existing (turbo)', vE.length, sum(vE, (v) => vCred(v, 0.5))],
  ['voice – planned self-talk (turbo)', vP.length, sum(vP, (v) => vCred(v, 0.5))],
  ['sfx – existing', genSfx.filter((x) => x.cat === 'sfx' && x.status === 'existing').length, sum(genSfx.filter((x) => x.cat === 'sfx' && x.status === 'existing'), (x) => x.credits)],
  ['sfx – planned', genSfx.filter((x) => x.cat === 'sfx' && x.status === 'planned').length, sum(genSfx.filter((x) => x.cat === 'sfx' && x.status === 'planned'), (x) => x.credits)],
  ['ambience – existing', genSfx.filter((x) => x.cat === 'ambience' && x.status === 'existing').length, sum(genSfx.filter((x) => x.cat === 'ambience' && x.status === 'existing'), (x) => x.credits)],
  ['ambience – planned', genSfx.filter((x) => x.cat === 'ambience' && x.status === 'planned').length, sum(genSfx.filter((x) => x.cat === 'ambience' && x.status === 'planned'), (x) => x.credits)],
  ['music – existing', genSfx.filter((x) => x.cat === 'music' && x.status === 'existing').length, sum(genSfx.filter((x) => x.cat === 'music' && x.status === 'existing'), (x) => x.credits)],
  ['music – planned', genSfx.filter((x) => x.cat === 'music' && x.status === 'planned').length, sum(genSfx.filter((x) => x.cat === 'music' && x.status === 'planned'), (x) => x.credits)],
  ['ui', byCat('ui').length, sum(byCat('ui'), (x) => x.credits)],
];
for (const r of rowsT) out(`| ${r[0]} | ${r[1]} | ${r[2]} |`);
const grand = sum(rowsT, (r) => r[2]);
out(`| **TOTAL (all)** | **${sum(rowsT, (r) => r[1])}** | **${grand}** |`);
out();
out('By priority (voices at turbo): ' + ['P1', 'P2', 'P3'].map((p) => `**${p} = ${prioSum(p)}**`).join(' · ') + `. Voices at full v4 (×1) instead of turbo would add ${sum(voices, (v) => vCred(v, 1)) - sum(voices, (v) => vCred(v, 0.5))} cr. Remaining balance: **${remaining} cr** → shortfall for P1 only: **${Math.max(0, prioSum('P1') - remaining)} cr**.`);
out();
out('Retry buffer: plan +30 % for regenerations (~' + Math.round(prioSum('P1') * 0.3) + ' cr on P1).');
out();

out('## 6. How to make it cheaper');
out('1. **Keep the procedural sounds** (beeps, staticBurst, interference, scanner hum, rumble, muffle, UI ticks, puzzle chimes): ~25 call sites, 0 credits. Only replace the ones that matter most (zap, screech, dissolve, power-on, doors).');
out('2. **Radio effect in code**, not generated: one Web Audio chain (bandpass 350–3200 Hz, soft clip, noise bed) on every `radio:true` line; lighter for `clear:true`. One `radio_squelch` clip serves start and end (play reversed rate for the end).');
out('3. **Footsteps: 3 variants × 3 surfaces = 9 × 0.5 s (180 cr)**. `AudioSystem.footstep` already adds ±8 % rate; sprint/crouch/land are only volume changes. Down to 2 variants/surface saves 60 cr. Do **not** generate longer multi-step clips (they cost more).');
out('4. **Reuse at other rates:** all enemy dissolves = `echo_dissolve` (Brute ×0.7, Crawler ×1.3); boss steps = `listener_step_*` at 0.7; Brute step = listener step at 0.85; land = footsteps.');
out('5. **UNKNOWN "layered" whisper:** generate once, play 2–3 copies detuned (−3 / +4 semitones) with a short delay in code instead of generating several takes.');
out('6. **Shorter loops:** ambience 20 s (800 cr each) with `loop:true`; add a second, different-length detail layer in code (e.g. 13 s) so the repeat is never audible; avoid 30 s loops (1200 cr).');
out('7. **Music is the most expensive item per second.** Make 3 loops of ~30 s and reuse: menu music = credits music; ending A/B = 30 s each; boss = 40 s; derive "tension" from the boss loop with a low-pass in code instead of a separate track (saves ~1200 cr). Skip music entirely for forest/facility (ambience only).');
out('8. **Always set `duration_seconds`** (auto-duration is billed as a guess); cache outputs by prompt-hash in the generator so reruns never repay; use `seed`/`prompt_influence 0.5` to get the first take right.');
out('9. **Voices:** use v4 Turbo (×0.5); keep tags short; don\'t voice documents (text only); cut the planned self-talk to ~8 lines or reuse the same line from several triggers; don\'t re-roll more than twice per line.');
out('10. **Order of work:** generate P1 voices first, then P1 ambience, then the rest, stopping when credits run out. All code wiring (events for hurt/doors/hatch/power, radio filter, music crossfade) costs zero credits and can be done now.');
out();

out('## 7. Code gaps found while reading (for Phase 2, no credits)');
out('- No handler yet for `player:damaged` / `player:died` (hurt grunt, heartbeat, death sting), `player:jump`, door/hatch/elevator/power-on beats, reactor node lock and converge, or ending B shatter: only `staticBurst`/`beep` calls exist there.');
out('- `AudioSystem` has no music channel (menu/finale/ending music), no radio voice filter, no positional audio for enemies, and `EpilogueScene.ambience` is `null`.');
out('- Ad-hoc `dialogue.say` lines (ELIAS backpack) have no id, so no VO file can be found; add ids to `dialogue.js`.');
out('- Audio files must be small: export ogg/mp3, mono for SFX; keep total `public/assets/audio` under ~10 MB (itch.io web build).');
out();
out('## 8. Counts');
out();
const count = (f) => sfx.filter(f).length;
out(`| category | existing (needs a sound) | planned | generated items |`);
out(`|---|---:|---:|---:|`);
out(`| voice | ${vE.length} | ${vP.length} | ${voices.length} |`);
for (const c of ['sfx', 'ambience', 'music', 'ui']) out(`| ${c} | ${count((x) => x.cat === c && x.status === 'existing')} (${count((x) => x.cat === c && x.status === 'existing' && x.src === G)} generated) | ${count((x) => x.cat === c && x.status === 'planned')} (${count((x) => x.cat === c && x.status === 'planned' && x.src === G)} generated) | ${count((x) => x.cat === c && x.src === G)} |`);
out();

if (process.argv[2] === 'manifest') {
  const rows = sfx.filter((x) => x.src === G).map((x) => ({ id: x.id, folder: x.cat === 'music' ? 'music' : x.cat === 'ambience' ? 'amb' : 'sfx', prompt: x.prompt, dur: x.dur, loop: x.loop, prio: x.prio, planned: x.status === 'planned' }));
  writeFileSync(new URL('../../src/audio/sounds.js', import.meta.url), '// Generated by scripts/audio/plan.mjs manifest. Sound prompts for scripts/gen-audio.mjs (ElevenLabs).\nexport const SOUNDS = ' + JSON.stringify(rows, null, 1) + ';\n');
  console.log('wrote sounds.js', rows.length);
  process.exit(0);
}
writeFileSync(new URL('../../reports/A0-audio-plan.md', import.meta.url), lines.join('\n') + '\n');
console.log(JSON.stringify({
  voiceExisting: vE.length, voicePlanned: vP.length,
  sfxItems: count((x) => x.cat === 'sfx'), sfxGen: byCat('sfx').length,
  ambience: count((x) => x.cat === 'ambience'), music: count((x) => x.cat === 'music'), ui: count((x) => x.cat === 'ui'),
  credits: Object.fromEntries(rowsT.map((r) => [r[0], r[2]])), grand, P1: prioSum('P1'), P2: prioSum('P2'), P3: prioSum('P3'), remaining,
  voiceCharsExisting: sum(vE, (v) => v.chars), voiceCharsPlanned: sum(vP, (v) => v.chars),
}, null, 1));
