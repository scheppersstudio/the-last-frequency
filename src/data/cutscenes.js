/**
 * In-engine cutscenes as data (N1). The player is src/systems/Cutscene.js (Dilshan laptop);
 * this file only says WHAT to show. Spec + anchor list: docs/CUTSCENES.md.
 *
 * Cutscene: { id, scene, maxDur, skippable, letterbox, music?, shots: [Shot], onEnd? }
 * Shot: {
 *   id, dur (s),
 *   camera: { from, to?, target, fov?, ease? }   // anchor ids (see ANCHORS); `to` = dolly end (else static)
 *           | 'black'                            // black screen, sound only
 *   lines:  [{ id, at }]                         // dialogue ids (src/data/dialogue.js), at = s into the shot
 *   sfx:    [{ ev, at, payload? }]               // events.emit(ev, payload) — names from docs/AUDIO-EVENTS.md
 *   fx:     [{ kind, at, dur?, value? }]         // 'fade-in' | 'fade-out' | 'static' (screen noise 0..1) | 'shake' | 'flash' | 'title' (value = text)
 * }
 * A shot never waits for VO: if a line runs past `dur` the next shot starts anyway (lines are timed to fit).
 * Total of every cutscene's shot durations <= maxDur (checked by validateCutscenes()).
 */

/**
 * Camera anchors. A scene resolves them with `scene.cutsceneAnchor?.(id)` -> { position: Vector3, target?: Vector3 }.
 * `fallback` = what the player can use if the scene does not expose the anchor (offsets from the player / a node).
 */
export const ANCHORS = {
  // forest (ForestScene, owned by Sun)
  'forest.sky': { scene: 'forest', about: 'high above the road looking down the treeline toward the tower', fallback: 'player + (0, 14, 10), looking at the tower' },
  'forest.radio': { scene: 'forest', about: 'close on the hood radio, amber screen in frame', fallback: 'player spawn + (0, 1.3, -1.2)' },
  'forest.car_wide': { scene: 'forest', about: 'wide on the crashed car from the road, headlight flickering', fallback: 'player spawn + (4, 2, 6)' },
  'forest.car_door': { scene: 'forest', about: 'driver door, low, the spot where Elias wakes', fallback: 'player spawn + (0.6, 0.6, 0.8)' },
  'forest.eye': { scene: 'forest', about: "Elias's eye position at spawn (hand-off to gameplay)", fallback: 'camera at spawn' },
  'forest.tower': { scene: 'forest', about: 'the comm tower against the moon (look target)', fallback: 'tower position' },
  // reactor (ReactorScene, owned by Dilshan PC; please expose these)
  'reactor.entry': { scene: 'reactor', about: 'reactor doorway, player eye height, core ahead', fallback: 'camera at the moment the cutscene starts' },
  'reactor.mara_wide': { scene: 'reactor', about: 'wide: Mara on the core platform, cables up into the column', fallback: 'maraGroup + (0, 2.5, 7)' },
  'reactor.mara_close': { scene: 'reactor', about: "close on Mara's face / hologram, slight low angle", fallback: 'maraGroup + (0, 1.5, 1.8)' },
  'reactor.mara': { scene: 'reactor', about: "Mara's head (look target)", fallback: 'maraGroup + (0, 1.6, 0)' },
  'reactor.core': { scene: 'reactor', about: 'the core / signal column (look target)', fallback: 'core position' },
  'reactor.eye': { scene: 'reactor', about: "Elias's eye position (hand-off to gameplay)", fallback: 'camera at the moment the cutscene starts' },
};

export const CUTSCENES = {
  // ≤40 s. Plays after the cold open (ForestScene), before control. Elias wakes at the car at the end.
  OPENING: {
    id: 'OPENING',
    scene: 'forest',
    maxDur: 40,
    skippable: true,
    letterbox: true,
    music: null, // radio + static carry it; explore music starts on hand-off
    shots: [
      {
        id: 'static',
        dur: 4,
        camera: 'black',
        sfx: [{ ev: 'cutscene:whoosh', at: 0 }, { ev: 'noise:ping', at: 0.2, payload: { level: 0.3, source: 'cutscene' } }],
        fx: [{ kind: 'static', at: 0, dur: 4, value: 0.9 }, { kind: 'title', at: 0.8, dur: 2.5, value: 'KESSLER STATION — LOG 41' }],
        lines: [{ id: 'n_cs_open_static', at: 1.2 }],
      },
      {
        id: 'kessler_log',
        dur: 19,
        camera: { from: 'forest.sky', to: 'forest.car_wide', target: 'forest.tower', fov: 50, ease: 'inOut' },
        fx: [{ kind: 'fade-in', at: 0, dur: 1.5 }, { kind: 'static', at: 0, dur: 19, value: 0.15 }],
        lines: [{ id: 'n_cs_open_kessler_1', at: 0.3 }, { id: 'n_cs_open_kessler_2', at: 9.9 }], // VO 9.2 s + 8.6 s
      },
      {
        id: 'mara_message',
        dur: 10,
        camera: { from: 'forest.car_wide', to: 'forest.radio', target: 'forest.radio', fov: 42, ease: 'inOut' },
        sfx: [{ ev: 'cutscene:whoosh', at: 0 }],
        fx: [{ kind: 'static', at: 0, dur: 1.2, value: 0.5 }],
        lines: [{ id: 'n_cs_open_mara', at: 0.6 }],
      },
      {
        id: 'wake',
        dur: 6,
        camera: { from: 'forest.car_door', to: 'forest.eye', target: 'forest.tower', fov: 70, ease: 'out' },
        fx: [{ kind: 'fade-out', at: 0, dur: 0.4 }, { kind: 'fade-in', at: 1.2, dur: 2.5 }],
        lines: [{ id: 'n_cs_open_elias', at: 3.2 }],
      },
    ],
    onEnd: 'gameplay', // hand the camera back at forest.eye
  },

  // ≤20 s. First sight of Mara wired into the reactor (ReactorScene arrival).
  HEART: {
    id: 'HEART',
    scene: 'reactor',
    maxDur: 20,
    skippable: true,
    letterbox: true,
    music: 'music_finale',
    shots: [
      {
        id: 'reveal',
        dur: 7,
        camera: { from: 'reactor.entry', to: 'reactor.mara_wide', target: 'reactor.core', fov: 55, ease: 'inOut' },
        sfx: [{ ev: 'cutscene:whoosh', at: 0 }, { ev: 'heartbeat:near', at: 1, payload: { level: 0.6 } }],
        lines: [{ id: 'n_cs_heart_elias', at: 3.4 }], // VO 3.4 s
      },
      {
        id: 'mara',
        dur: 8,
        camera: { from: 'reactor.mara_wide', to: 'reactor.mara_close', target: 'reactor.mara', fov: 38, ease: 'inOut' },
        lines: [{ id: 'n_cs_heart_mara', at: 1 }],
      },
      {
        id: 'back',
        dur: 3,
        camera: { from: 'reactor.mara_close', to: 'reactor.eye', target: 'reactor.mara', fov: 70, ease: 'out' },
        sfx: [{ ev: 'cutscene:whoosh', at: 0 }],
      },
    ],
    onEnd: 'gameplay',
  },

  // ≤15 s. Before the final choice: Mara explains, then the choice cards.
  CHOICE: {
    id: 'CHOICE',
    scene: 'reactor',
    maxDur: 15,
    skippable: true,
    letterbox: true,
    music: 'music_finale',
    shots: [
      {
        id: 'explain',
        dur: 6,
        camera: { from: 'reactor.mara_wide', to: 'reactor.mara_close', target: 'reactor.mara', fov: 40, ease: 'inOut' },
        lines: [{ id: 'n_cs_choice_mara_1', at: 0.4 }],
      },
      {
        id: 'choice',
        dur: 8,
        camera: { from: 'reactor.mara_close', target: 'reactor.mara', fov: 36 },
        lines: [{ id: 'n_cs_choice_mara_2', at: 0.3 }],
        fx: [{ kind: 'static', at: 6, dur: 2, value: 0.25 }],
      },
    ],
    onEnd: 'choice', // open the choice cards (ReactorScene #choose)
  },
};

/** Throws if a cutscene is too long or names an unknown line / anchor. `lines` = DIALOGUE keys. */
export function validateCutscenes(lines) {
  for (const c of Object.values(CUTSCENES)) {
    const total = c.shots.reduce((s, x) => s + x.dur, 0);
    if (total > c.maxDur) throw new Error(`[cutscenes] ${c.id} is ${total}s > ${c.maxDur}s`);
    for (const s of c.shots) {
      for (const l of s.lines ?? []) if (!lines.includes(l.id)) throw new Error(`[cutscenes] ${c.id}/${s.id}: unknown line ${l.id}`);
      if (s.camera !== 'black') for (const a of [s.camera.from, s.camera.to, s.camera.target]) if (a && !ANCHORS[a]) throw new Error(`[cutscenes] ${c.id}/${s.id}: unknown anchor ${a}`);
    }
  }
  return true;
}
