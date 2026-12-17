# Cutscenes (N1)

Three short in-engine cutscenes, written as data in **`src/data/cutscenes.js`**. The player that reads them is **`src/systems/Cutscene.js`** (Dilshan laptop). Lines are in `src/data/dialogue.js`, voiced in `public/assets/audio/vo/<id>.mp3`. All are skippable and letterboxed.

| Cutscene | Length | Where / trigger | Ends with |
|---|---|---|---|
| **OPENING** | 39 s (≤40) | forest, after the cold open on NEW GAME (ForestScene calls it if `Cutscene.js` exists) | camera at `forest.eye`, control to the player |
| **HEART** | 18 s (≤20) | reactor, the first time Elias sees Mara connected (reactor arrival) | camera at `reactor.eye`, gameplay |
| **CHOICE** | 14 s (≤15) | reactor, after the third node, before the choice cards | `onEnd: 'choice'` → open the choice (ReactorScene `#choose`) |

## How the forest starts it (hook for Cutscene.js)
After the cold open, ForestScene looks for the player in this order and awaits the result (45 s cap; any error is logged as a warning and play continues):
1. `game.cutscenes.play(id)` or `game.cutscene.play(id)` → Promise
2. `src/systems/Cutscene.js` exporting `playCutscene(game, id)` → Promise
3. … or `export class Cutscene { constructor(game); play(id) → Promise }` (named or default)

While it runs, set `game.state = 'cinematic'` (the play clock and the forest's radio timer wait) and drive `game.cameraOverride`; ForestScene puts the state back to `playing`, clears `cameraOverride` and shows the HUD when the promise settles.

## Data format
```
Cutscene { id, scene, maxDur, skippable, letterbox, music?, shots: [Shot], onEnd: 'gameplay' | 'choice' }
Shot {
  id, dur,                                     // seconds
  camera: { from, to?, target, fov?, ease? }   // anchor ids; `to` = dolly end (omit = static); ease 'in'|'out'|'inOut'
        | 'black',                             // black frame, sound only
  lines: [{ id, at }],                         // dialogue ids, `at` = seconds into the shot (game.dialogue.play(id))
  sfx:   [{ ev, at, payload? }],               // events.emit(ev, payload) — see AUDIO-EVENTS.md
  fx:    [{ kind, at, dur?, value? }],         // fade-in | fade-out | static (0..1 screen noise) | shake | flash | title (value = text)
}
```
`validateCutscenes(Object.keys(DIALOGUE))` checks lengths, line ids and anchor ids.
A shot never waits for VO; the lines are timed to fit inside their shot.

## Camera anchors
The scene resolves an anchor id with `scene.cutsceneAnchor?.(id)` → `{ position: Vector3, target?: Vector3 }`. If a scene does not expose it, use the fallback in `ANCHORS` (offsets from the spawn / Mara / the core).
- Forest (Sun adds `cutsceneAnchor` to ForestScene): `forest.sky`, `forest.radio`, `forest.car_wide`, `forest.car_door`, `forest.eye`, `forest.tower`.
- Reactor (**Dilshan PC, please expose**): `reactor.entry`, `reactor.mara_wide`, `reactor.mara_close`, `reactor.mara`, `reactor.core`, `reactor.eye`.

## OPENING (39 s)
| Shot | s | Camera | Sound / lines |
|---|---|---|---|
| static | 4 | black + heavy screen static, title "KESSLER STATION — LOG 41" | whoosh; UNKNOWN "...can you hear us..." |
| kessler_log | 19 | high over the road, slow dolly down to the car, looking at the tower | **KESSLER** (log 41): "The signal is not noise. We sent it a tone. It listened back." … "Project Lullaby is approved. If it wants to listen, we will give it people to listen to. God forgive us." |
| mara_message | 10 | wide car → push in on the hood radio | MARA: "Dad, it's me. I found Kessler's station. The people are still down there. I'm going in. Don't come after me." |
| wake | 6 | low at the driver door → rises to Elias's eyes, fade in | ELIAS: "Mara..." |

## HEART (18 s)
| Shot | s | Camera | Lines |
|---|---|---|---|
| reveal | 7 | from the doorway, dolly toward the core; Mara on the platform, cables into the column | heartbeat swell; ELIAS: "Mara. What did they do to you..." |
| mara | 8 | push in to her face | MARA: "Don't pull the wires, Dad. I'm holding them. All of them." |
| back | 3 | back to Elias's eyes | whoosh |

## CHOICE (14 s)
| Shot | s | Camera | Lines |
|---|---|---|---|
| explain | 6 | wide → close on Mara | MARA: "Kessler fed it people so it would sleep. I'm the lullaby now, Dad." |
| choice | 8 | hold close on Mara, static creeps in | MARA: "Stabilise it and the world is safe, but I stay. Free us, and it wakes. Your choice." → choice cards |

## Cold open (not in cutscenes.js)
The ≤10 s cold open before OPENING is scripted in ForestScene (Sun): black → `cutscene:static` → MARA "DAD!" (`n_hook_mara`) → headlights + `cutscene:crash` → an Echo crosses the headlights (`cutscene:echo_pass`) → "2049" (`cutscene:sting`) → wake at the car. Any key skips it.
