/**
 * Audio events for the N1 night round (docs/AUDIO-EVENTS.md is the human copy of this table).
 * Any system fires them with `events.emit(name, payload)`; AudioManager plays the sound.
 * A missing file, an unknown event, a bad payload: nothing plays, nothing throws.
 *
 * sound: file id(s) in public/assets/audio/sfx (an array = random variant)
 * volume: base gain; `payload.volume` multiplies it; `payload.level` (0..1) scales it where `level` is set
 * spatial: plays at payload.position (THREE.Vector3 or {x,y,z}) when given, else 2D
 * ref/max: 3D distance model
 */
export const AUDIO_EVENTS = {
  // noise system (Dilshan PC: src/systems noise/hide)
  'noise:ping': { sound: ['noise_ping_1', 'noise_ping_2'], volume: 0.55, spatial: true, level: true, ref: 4, max: 50 },
  'hide:enter': { sound: 'hide_enter', volume: 0.7 },
  'hide:exit': { sound: 'hide_exit', volume: 0.7 },
  'hide:breath': { sound: ['hide_breath_1', 'hide_breath_2'], volume: 0.6, level: true },
  // Echo perception
  'echo:alert': { sound: 'echo_alert_sting', volume: 0.75 },
  'echo:search': { sound: ['echo_click_1', 'echo_click_2', 'echo_click_3'], volume: 0.7, spatial: true, ref: 3, max: 35 },
  'echo:lost': { sound: 'echo_lost_exhale', volume: 0.6, spatial: true, ref: 3, max: 35 },
  // 'heartbeat:near' {level 0..1}: special (loop that follows level), see AudioManager
  // QTE struggle
  'qte:prompt': { sound: 'qte_prompt', volume: 0.8 },
  'qte:success': { sound: 'qte_success', volume: 0.85 },
  'qte:fail': { sound: 'qte_fail', volume: 0.85 },
  // boss crystals (glassy + resonant, clearly not a normal hit)
  'crystal:hit': { sound: ['crystal_hit_1', 'crystal_hit_2'], volume: 1, spatial: true, ref: 8, max: 90 },
  'crystal:break': { sound: 'crystal_break', volume: 1, spatial: true, ref: 10, max: 120 },
  'boss:pain': { sound: ['boss_pain_1', 'boss_pain_2'], volume: 1, spatial: true, ref: 8, max: 90 },
  // frequency powers
  'freq:lure': { sound: 'freq_lure', volume: 0.8, spatial: true, ref: 5, max: 60 },
  'freq:stun': { sound: 'freq_stun', volume: 0.9 },
  'freq:jam': { sound: 'freq_jam', volume: 0.85 },
  // the emitter (gun) in the forest
  // 'gun:reveal' {position, state: 'start'|'stop'}: special (pulsing 3D loop until pickup), see AudioManager
  'gun:pickup': { sound: 'gun_pickup', volume: 0.85 },
  // cutscenes / cold open
  'cutscene:whoosh': { sound: ['cutscene_whoosh_1', 'cutscene_whoosh_2'], volume: 0.7 },
  'cutscene:static': { sound: 'radio_static_violent', volume: 0.9, level: true },
  'cutscene:crash': { sound: 'car_crash', volume: 1 },
  'cutscene:sting': { sound: 'title_sting_2049', volume: 0.9 },
  'cutscene:echo_pass': { sound: 'echo_pass_whoosh', volume: 0.8 },
  // N4 signal memories (src/systems/SignalMemories.js)
  'memory:near': { sound: 'memory_detect', volume: 0.8, spatial: true, ref: 4, max: 30 },
  'memory:found': { sound: 'memory_chime', volume: 0.75 },
  // N4 forest relay (src/scenes/forest/relay.js)
  'relay:power': { sound: 'relay_power_on', volume: 0.85, spatial: true, ref: 6, max: 70 },
  'relay:lamp': { sound: ['lamp_flicker_on_1', 'lamp_flicker_on_2'], volume: 0.6, spatial: true, ref: 3, max: 40 },
};

/** Every sfx file the table (and the specials) can ask for. */
export const AUDIO_EVENT_SOUNDS = [
  ...new Set([
    ...Object.values(AUDIO_EVENTS).flatMap((e) => [].concat(e.sound)),
    'heartbeat_near_loop',
    'gun_reveal_pulse',
    'memory_ghost_loop',
  ]),
];
