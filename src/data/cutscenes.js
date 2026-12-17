/**
 * In-engine cutscenes as data. The player is src/systems/Cutscene.js; this file only says WHAT to
 * show. Spec + anchor list: docs/CUTSCENES.md.
 *
 * Cutscene: { id, scene, maxDur, skippable: true (hold) | 'press' | false, letterbox, holdClock?,
 *             instant? (false = plays in ?smoke too), music?, shots: [Shot], onEnd? }
 * Shot: {
 *   id, dur (s),
 *   camera: { at, push?, fov? }        // TRIPOD: anchor `at` gives position + look target, fixed for the
 *           | 'black' | 'archive'      // whole shot; `push` = straight push-in in metres (≤0.3 m/s)
 *   archive: { image, cam, time }      // with camera 'archive' (src/cinematics/archive.js)
 *   stage:  id                         // shot-only effects (src/cinematics/stage.js)
 *   lines:  [{ id, at }]               // dialogue ids (src/data/dialogue.js), at = s into the shot
 *   sfx:    [{ ev, at, payload? }]     // events.emit(ev, payload) — names from docs/AUDIO-EVENTS.md
 *   fx:     [{ kind, at, dur?, value?, big? }] // fade-in | fade-out | white-in | white-out | static |
 *                                      //  glitch | shake (impacts only) | flash | title (value = text)
 * }
 * Rules (validateCutscenes): 3–5 shots, each 3–6 s; push ≤ 0.3 m/s; total ≤ maxDur.
 */

export const ANCHORS = {
  // forest (ForestScene.cutsceneAnchor)
  'forest.seat': "Elias's eyes, slumped in the driver's seat, looking out over the bent hood",
  'forest.exit': 'standing beside the road, the crashed car nosed into the tree',
  'forest.eye': "Elias's eye position at spawn (hand-off to gameplay)",
  // reactor (src/cinematics/stage.js)
  'reactor.walk': 'on the bridge at eye height, Mara ahead',
  'reactor.close': 'steady close shot of Mara',
  'reactor.medium': 'Mara from the knees up',
  'reactor.choice': 'walkway at eye height: Mara centred, the three nodes in frame',
  'reactor.tubes': 'the tubes on the walkway',
  'reactor.pit': 'the floor grate over the pit, looking down',
  // epilogue (EpilogueScene.cutsceneAnchor)
  'epilogue.road': 'the crashed car on the forest road at dawn',
  'epilogue.seat': 'inside the car, the radio on the dashboard',
};

export const CUTSCENES = {
  // The 5-second hook: static → Mara → "2049" → Elias comes round in the wreck → climbs out.
  COLDOPEN: {
    id: 'COLDOPEN',
    scene: 'forest',
    maxDur: 18,
    skippable: 'press',
    letterbox: true,
    holdClock: true,
    shots: [
      {
        id: 'signal',
        dur: 5,
        camera: 'black',
        sfx: [{ ev: 'cutscene:static', at: 0.2, payload: { level: 1 } }, { ev: 'cutscene:static', at: 2.6, payload: { level: 0.5 } }],
        lines: [{ id: 'n_hook_mara', at: 0.9 }, { id: 'n_hook_mara_call', at: 2.3 }],
        fx: [{ kind: 'static', at: 0.2, dur: 4.8, value: 0.55 }, { kind: 'glitch', at: 0.9, dur: 3.9, value: 0.9 }],
      },
      {
        id: 'title',
        dur: 3,
        camera: 'black',
        sfx: [{ ev: 'cutscene:sting', at: 0.1 }],
        fx: [{ kind: 'title', at: 0.1, dur: 2.9, value: '2049', big: true }, { kind: 'static', at: 0, dur: 0.25, value: 0.7 }],
      },
      {
        id: 'seat',
        dur: 6,
        camera: { at: 'forest.seat', fov: 68 },
        stage: 'wreck',
        lines: [{ id: 'n_hook_elias', at: 1.8 }],
        fx: [{ kind: 'fade-in', at: 0, dur: 1.8 }, { kind: 'fade-out', at: 5.4, dur: 0.6 }],
      },
      {
        id: 'climb_out',
        dur: 3.5,
        camera: { at: 'forest.exit', fov: 55 },
        stage: 'wreck_out',
        sfx: [{ ev: 'player:land', at: 0.2, payload: { speed: 4 } }],
        fx: [{ kind: 'fade-in', at: 0.1, dur: 0.7 }, { kind: 'fade-out', at: 3, dur: 0.5 }],
      },
    ],
    onEnd: 'gameplay',
  },

  // Archive footage (the station, Kessler's log), Mara's last message, back to Elias.
  OPENING: {
    id: 'OPENING',
    scene: 'forest',
    maxDur: 30,
    skippable: true,
    letterbox: true,
    music: null,
    shots: [
      {
        id: 'archive_lab',
        dur: 6,
        camera: 'archive',
        archive: { image: 'lab', cam: 'CAM 02 · LABORATORY — LOG 41', time: 51732 },
        sfx: [{ ev: 'cutscene:whoosh', at: 0 }],
        fx: [{ kind: 'static', at: 0, dur: 0.6, value: 0.8 }],
        lines: [{ id: 'n_cs_open_kessler_1', at: 0.3 }], // VO 9.2 s
      },
      {
        id: 'archive_tubes',
        dur: 6,
        camera: 'archive',
        archive: { image: 'tubes', cam: 'CAM 05 · CONTAINMENT — SUBJECTS 01–12', time: 74110 },
        fx: [{ kind: 'static', at: 0, dur: 0.3, value: 0.6 }],
        lines: [{ id: 'n_cs_open_kessler_2', at: 3.6 }], // VO 8.6 s
      },
      {
        id: 'archive_reactor',
        dur: 6.5,
        camera: 'archive',
        archive: { image: 'reactor', cam: 'CAM 09 · REACTOR — PROJECT LULLABY', time: 90245 },
        fx: [{ kind: 'static', at: 0, dur: 0.3, value: 0.6 }],
      },
      {
        id: 'archive_message',
        dur: 6,
        camera: 'archive',
        archive: { image: null, cam: 'INCOMING VOICE MESSAGE · M. — 6 DAYS AGO', time: 0 },
        fx: [{ kind: 'static', at: 0, dur: 0.5, value: 0.7 }],
        lines: [{ id: 'n_cs_open_mara', at: 0.3 }], // VO 8 s, carries over the cut back to Elias
      },
      {
        id: 'back',
        dur: 4.5,
        camera: { at: 'forest.eye' },
        fx: [{ kind: 'fade-in', at: 0, dur: 1 }],
        lines: [{ id: 'n_cs_open_elias', at: 2.6 }],
      },
    ],
    onEnd: 'gameplay',
  },

  // First sight of Mara wired into the reactor.
  HEART: {
    id: 'HEART',
    scene: 'reactor',
    maxDur: 20,
    skippable: true,
    letterbox: true,
    music: 'music_finale',
    shots: [
      {
        id: 'walk',
        dur: 6,
        camera: { at: 'reactor.walk', push: 1.7, fov: 55 },
        sfx: [{ ev: 'cutscene:whoosh', at: 0 }, { ev: 'heartbeat:near', at: 1, payload: { level: 0.6 } }],
        fx: [{ kind: 'fade-in', at: 0, dur: 0.8 }],
        lines: [{ id: 'n_cs_heart_elias', at: 1.8 }], // VO 3.4 s
      },
      { id: 'mara', dur: 6, camera: { at: 'reactor.close', fov: 40 }, lines: [{ id: 'n_cs_heart_mara', at: 0.6 }] },
      { id: 'hold', dur: 3, camera: { at: 'reactor.medium', fov: 48 } },
    ],
    onEnd: 'gameplay',
  },

  // Before the final choice: Mara explains, the nodes around her, then the choice cards over this view.
  CHOICE: {
    id: 'CHOICE',
    scene: 'reactor',
    maxDur: 18,
    skippable: true,
    letterbox: true,
    music: 'music_finale',
    shots: [
      { id: 'nodes', dur: 5.6, camera: { at: 'reactor.choice', fov: 62 }, lines: [{ id: 'n_cs_choice_mara_1', at: 0.3 }] },
      { id: 'mara', dur: 6, camera: { at: 'reactor.close', fov: 40 }, lines: [{ id: 'n_cs_choice_mara_2', at: 0.2 }] },
      { id: 'choose', dur: 4, camera: { at: 'reactor.choice', fov: 62 }, fx: [{ kind: 'static', at: 2.2, dur: 0.4, value: 0.2 }] },
    ],
    onEnd: 'choice',
  },

  // Ending A, part 1: the hum fades, Mara dissolves into light, white.
  END_A: {
    id: 'END_A',
    scene: 'reactor',
    maxDur: 14,
    skippable: false,
    instant: false,
    letterbox: true,
    shots: [
      { id: 'hum', dur: 4, camera: { at: 'reactor.medium', fov: 55 }, stage: 'hum_fades' },
      {
        id: 'dissolve',
        dur: 6,
        camera: { at: 'reactor.close', push: 0.5, fov: 42 },
        stage: 'mara_dissolve',
        fx: [{ kind: 'white-out', at: 4, dur: 2 }],
      },
      { id: 'white', dur: 3, camera: 'black', fx: [{ kind: 'white-out', at: 0, dur: 0.01 }] },
    ],
  },

  // Ending A, part 2: the wreck on the forest road at dawn; the radio goes silent.
  END_A_DAWN: {
    id: 'END_A_DAWN',
    scene: 'epilogue',
    maxDur: 18,
    skippable: false,
    instant: false,
    letterbox: true,
    shots: [
      { id: 'road', dur: 5.5, camera: { at: 'epilogue.road', fov: 50 }, fx: [{ kind: 'white-in', at: 0, dur: 2.5 }] },
      { id: 'radio', dur: 6, camera: { at: 'epilogue.seat', fov: 60 }, stage: 'radio_dash', lines: [{ id: 'endA_mara', at: 0.6 }] },
      {
        id: 'quiet',
        dur: 5,
        camera: { at: 'epilogue.road', push: 0.6, fov: 50 },
        fx: [{ kind: 'fade-out', at: 3.6, dur: 1.4 }],
      },
    ],
  },

  // Ending B: the tubes open, Mara speaks, the thing below opens its eye.
  END_B: {
    id: 'END_B',
    scene: 'reactor',
    maxDur: 20,
    skippable: false,
    instant: false,
    letterbox: true,
    shots: [
      {
        id: 'tubes',
        dur: 6,
        camera: { at: 'reactor.tubes', fov: 60 },
        stage: 'tubes_open',
        sfx: [{ ev: 'tube:crack', at: 1.6 }, { ev: 'sleeper:wake', at: 3.4 }],
      },
      { id: 'mara', dur: 5.5, camera: { at: 'reactor.close', fov: 42 }, lines: [{ id: 'endB_mara', at: 0.6 }] },
      {
        id: 'eye',
        dur: 6,
        camera: { at: 'reactor.pit', fov: 60 },
        stage: 'eye_opens',
        sfx: [{ ev: 'tunnel:rockfall', at: 0.6 }, { ev: 'tunnel:rockfall', at: 3.6 }],
        fx: [{ kind: 'shake', at: 0.8, value: 0.7 }, { kind: 'shake', at: 3.6, value: 1 }, { kind: 'fade-out', at: 5.6, dur: 0.4 }],
      },
    ],
  },
};

/** Throws if a cutscene breaks the camera / length rules or names an unknown line or anchor. */
export function validateCutscenes(lines) {
  for (const c of Object.values(CUTSCENES)) {
    const bad = (m) => {
      throw new Error(`[cutscenes] ${c.id}: ${m}`);
    };
    const total = c.shots.reduce((s, x) => s + x.dur, 0);
    if (total > c.maxDur) bad(`${total}s > ${c.maxDur}s`);
    if (c.shots.length < 3 || c.shots.length > 5) bad(`${c.shots.length} shots (3–5)`);
    for (const s of c.shots) {
      if (s.dur < 3 || s.dur > 6.5) bad(`${s.id} lasts ${s.dur}s (3–6)`);
      for (const l of s.lines ?? []) if (!lines.includes(l.id)) bad(`${s.id}: unknown line ${l.id}`);
      if (typeof s.camera !== 'object') continue;
      if (!ANCHORS[s.camera.at]) bad(`${s.id}: unknown anchor ${s.camera.at}`);
      if ((s.camera.push ?? 0) / s.dur > 0.3) bad(`${s.id}: push faster than 0.3 m/s`);
    }
  }
  return true;
}
