# Audio events (N1)

Gameplay code never plays sound files. It fires an event; `src/audio/AudioManager.js` plays the sound.
The table lives in code in `src/audio/events.js`. **Unknown events, missing files and bad payloads are ignored** (nothing plays, nothing throws back into your code), so you can fire an event before its sound exists.

```js
import { events } from '../core/EventBus.js';
events.emit('noise:ping', { position: player.position, level: 0.8 });
```

`position`: a `THREE.Vector3` or `{x, y, z}` → the sound is 3D at that point (else 2D).
`level`: 0..1, scales the volume where noted. `volume`: optional extra multiplier.

## Stealth / noise (Dilshan PC)
| Event | Payload | Sound | When to fire |
|---|---|---|---|
| `noise:ping` | `{ position, level }` | soft sonar ping (2 variants), louder with level | the player makes a noise an Echo can hear (sprint, landing, shot, dropped object) |
| `hide:enter` | — | cloth rustle + held breath in | player enters a hiding spot |
| `hide:exit` | — | breath out, cloth | player leaves it |
| `hide:breath` | `{ level }` | shaky breath (2 variants) | every 2–4 s while hidden and an Echo is near (level = how near) |
| `heartbeat:near` | `{ level }` | heartbeat loop: louder + faster with level, fades out ~1.5 s after the last event. Fire every frame or every 0.5 s. `level: 0` stops it | an Echo is near (1 = touching distance). AudioManager also runs its own distance heartbeat; the event overrides it |

## Echo perception (Dilshan PC, `src/enemies`)
| Event | Payload | Sound | When |
|---|---|---|---|
| `echo:alert` | `{ position? }` | short horror sting (2D) | an Echo locks onto the player (detect). The positional alert screech still plays from `enemy:state` |
| `echo:search` | `{ position }` | clicking / listening clicks (3 variants, 3D) | an Echo is searching, head tilted, listening. Every 1–2 s |
| `echo:lost` | `{ position }` | low exhale, static settling (3D) | it gives up and goes back to patrol |

## QTE (Dilshan PC)
| Event | Payload | Sound | When |
|---|---|---|---|
| `qte:prompt` | — | sharp rising alarm tick | grab starts, the key prompt appears |
| `qte:success` | — | shove + static burst release | the player breaks free |
| `qte:fail` | — | crunching static hit | the player fails |

Lines: `n_qte_01` ("Get off me!"), `n_qte_02`, `n_qte_03` (Mara), `n_qte_win`.

## Boss (Dilshan PC)
| Event | Payload | Sound | When |
|---|---|---|---|
| `crystal:hit` | `{ position }` | **glassy, resonant ring** (2 variants) — clearly not a normal hit | a shot hits an exposed crystal |
| `crystal:break` | `{ position }` | crack + glass shatter + resonant tail | a crystal is destroyed |
| `boss:pain` | `{ position? }` | the Listener's pained howl (2 variants) | after a crystal breaks / big damage |

Existing boss events still work: `boss:intro`, `boss:roar`, `boss:slam`, `boss:shockwave`, `boss:weakpoint`, `boss:stagger`, `boss:death`, `boss:start`, `boss:end`.
Lines: `n_boss_crystal_01` ("The crystals glow when they're exposed — now!"), `_02`, `_03`, `n_boss_crystal_hit`, `n_boss_crystal_last`.

## Frequency powers (Dilshan PC)
| Event | Payload | Sound | When |
|---|---|---|---|
| `freq:lure` | `{ position }` | a warbling radio tone that hangs in the air (3D at the lure point) | lure thrown / placed |
| `freq:stun` | — | sharp resonant burst | stun fired |
| `freq:jam` | — | descending jamming sweep, static wall | jam activated |

Lines: `n_freq_lure`, `n_freq_stun`, `n_freq_jam`, `n_freq_elias`.

## Weapon / forest (Sun)
| Event | Payload | Sound | When |
|---|---|---|---|
| `gun:reveal` | `{ position, state: 'start' \| 'stop' }` | pulsing signal loop at the crate (3D) until pickup or scene change | emitter crate comes into play |
| `gun:pickup` | — | power-up hum + latch; stops the pulse | emitter taken |

## Cutscenes (Dilshan laptop's player, Sun's cold open)
| Event | Payload | Sound |
|---|---|---|
| `cutscene:whoosh` | — | cinematic transition whoosh (2 variants) |
| `cutscene:static` | `{ level? }` | violent radio static burst |
| `cutscene:crash` | — | car crash (tyres, impact, glass) |
| `cutscene:sting` | — | low title sting ("2049") |
| `cutscene:echo_pass` | — | an Echo rushing past (static whoosh) |

## Signal memories + forest relay (N4, Sun)
| Event | Payload | Sound |
|---|---|---|
| `memory:near` | `{ id, position }` | faint radio warble at the hidden memory (3D), first time the scanner shows it |
| `memory:found` | `{ id, title, count, total, scene, position }` | soft glassy chime (the ghost radio hum loop + the voice are played by SignalMemories) |
| `memory:end` | `{ id }` | — |
| `relay:power` | `{ position }` | relay clunk + transformer hum (3D) |
| `relay:lamp` | `{ position }` | one trail lamp flickering on (2 variants, 3D) |

## Music director (N4, `src/audio/MusicDirector.js`)
Listens, never needs to be called. Layers per area (bed → tension → hunt), loops in `public/assets/audio/music/loop/*.ogg` (`node scripts/audio/loopify.mjs`).

| Event | Music |
|---|---|
| `echo:search`, `heartbeat:near` (level > 0.3) | tension layer for 10 s after the last one |
| `echo:alert` | hunt layer + alert stinger (when rising, max one per 8 s) |
| `qte:prompt` / `qte:success` | hunt + QTE stinger / hunt held |
| `echo:lost` | hunt drops to tension at once, then calm after 10 s quiet |
| `hide:enter` / `hide:exit` | everything low-passed (~700 Hz) + slow breathing / clear |
| `boss:start`, `boss:phase` `{ phase ≥ 2 }`, `boss:end` | boss track → phase-2 track → back to the bed |

Without any of these events it still reacts to the enemies themselves (detect/chase/attack = hunt; an Echo searching or within 14 m = tension). Emits `music:state` `{ state }` and `music:sting` `{ id }`.

## Anything else
`events.emit('sfx', { name: 'file_id', position?, volume? })` plays any file in `public/assets/audio/sfx`; an unknown name is ignored.

## Automatic (no event needed)
- Area ambience beds + random one-shots per area (forest, facility, tunnel, reactor), incl. distant metal groans underground.
- Near-Echo heartbeat from the distance to the nearest active Echo.
- Existing: footsteps, enemy loops/steps/alerts/strikes/dissolves (`enemy:*`), scanner, objectives, pickups (`game.mark`).
