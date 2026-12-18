/**
 * In-engine cutscenes as data. The player is src/systems/Cutscene.js; this file only says WHAT to
 * show. Spec + anchor list: docs/CUTSCENES.md.
 *
 * Cutscene: { id, scene, maxDur, skippable: true (hold) | 'press' | false, letterbox, holdClock?,
 *             instant? (false = plays in ?smoke too), music?, next? (plays on in the same letterbox),
 *             shots: [Shot], onEnd? }
 * Shot: {
 *   id, dur (s),
 *   camera: { at, push?, fov? }        // TRIPOD: anchor `at` gives position + look target, fixed for the
 *           | 'black' | 'archive'      // whole shot; `push` = straight push-in in metres (≤0.3 m/s)
 *   archive: { image, cam, time, mode?: 'tape' | 'lost' | 'lullaby', label?, bare? } // camera 'archive' (src/cinematics/archive.js)
 *   stage:  id                         // shot-only effects (src/cinematics/stage.js)
 *   in:     seconds                    // C3: cross-dissolve from the last frame of the 3D shot before
 *   lines:  [{ id, at, cut? }]         // dialogue ids (src/data/dialogue.js), at = s into the shot; cut ends the running line
 *   sfx:    [{ ev, at, payload? }]     // events.emit(ev, payload) — names from docs/AUDIO-EVENTS.md
 *   fx:     [{ kind, at, dur?, value?, big?, tone? }] // fade-in | fade-out | white-in | white-out | static |
 *                                      //  glitch | shake (impacts only) | flash | title (value = text)
 * }
 * Rules (validateCutscenes): 3–5 shots, each 3–6 s; push ≤ 0.3 m/s; total ≤ maxDur.
 */

export const ANCHORS = {
  // forest (ForestScene.cutsceneAnchor)
  'forest.seat': "Elias's eyes, slumped in the driver's seat, looking out over the bent hood",
  'forest.exit': 'standing beside the road, the crashed car nosed into the tree',
  'forest.eye': "Elias's eye position at spawn (hand-off to gameplay)",
  // inside the wreck + the road behind it (C2 OPENING; crash.js view())
  'car.photo': "Mara's photo clipped to the driver's sun visor",
  'car.map': 'the folded map with red circles on the passenger seat',
  'car.radio': 'the dashboard radio, taped "MARA →"',
  'car.road': 'the road behind the car at windscreen height (memory flash, headlights)',
  // reactor (src/cinematics/stage.js)
  'reactor.walk': 'on the bridge at eye height, Mara ahead',
  'reactor.close': 'steady close shot of Mara',
  'reactor.medium': 'Mara from the knees up',
  'reactor.choice': 'walkway at eye height: Mara centred, the three nodes in frame',
  'reactor.tubes': 'the tubes on the walkway',
  'reactor.pit': 'the floor grate over the pit, looking down',
  // epilogue (EpilogueScene.cutsceneAnchor)
  'epilogue.dawn': 'C3: the dead forest at sunrise from the ridge, colour returning',
  'epilogue.tower': 'C3: low, looking up at the radio tower; birds cross the frame',
  'epilogue.facility': 'C3: the cabin and the facility hatch, quiet in the morning mist',
  'epilogue.town': 'C3: the town far down the valley, windows lighting up',
  'epilogue.radio': "C3: close on Elias's radio on a rock, tuned to her, silent",
};

export const CUTSCENES = {
  // C2 — the 5-second hook (10 s): static → Mara, weak and broken → "MARA VALE — MISSING 3 YEARS",
  // "2049" → the driver's seat of the wreck: Elias hears her voice for the first time in three years.
  COLDOPEN: {
    id: 'COLDOPEN',
    scene: 'forest',
    maxDur: 10,
    skippable: 'press',
    letterbox: true,
    holdClock: true,
    shots: [
      {
        id: 'signal',
        dur: 3,
        camera: 'archive', // C3: her voice found in the noise: the dial ring locks onto it (no chrome)
        archive: { image: null, mode: 'tape', bare: true, label: 'INCOMING SIGNAL' },
        sfx: [{ ev: 'cutscene:static', at: 0.05, payload: { level: 1 } }, { ev: 'cutscene:static', at: 1.4, payload: { level: 0.35 } }],
        lines: [{ id: 'n_hook_mara_call', at: 0.2 }], // VO 7.0 s (words end at 6.8): runs on over the title cards
        fx: [{ kind: 'static', at: 0.05, dur: 1.2, value: 0.6 }, { kind: 'static', at: 1.25, dur: 1.75, value: 0.22 }, { kind: 'glitch', at: 0.2, dur: 2.6, value: 0.5 }],
      },
      {
        id: 'title',
        dur: 3,
        camera: 'black',
        sfx: [{ ev: 'cutscene:sting', at: 1.5 }],
        fx: [
          { kind: 'title', at: 0.1, dur: 1.35, value: 'MARA VALE — MISSING 3 YEARS' },
          { kind: 'title', at: 1.55, dur: 1.4, value: '2049', big: true },
          { kind: 'static', at: 1.45, dur: 0.12, value: 0.7 },
        ],
      },
      {
        id: 'seat',
        dur: 4,
        camera: { at: 'forest.seat', fov: 68 },
        stage: 'wreck',
        lines: [{ id: 'c2_hook_elias', at: 1.05, cut: true }], // right after her last word (7.0 s)
        fx: [{ kind: 'fade-in', at: 0, dur: 1.2 }, { kind: 'fade-out', at: 3.65, dur: 0.35 }],
      },
    ],
    onEnd: 'gameplay',
  },

  // C2 OPENING, part 1 — 2046, archive footage: Project Lullaby (Kessler), Mara's last log, contact
  // lost. Plays straight on into OPENING_2049 (next); hold Space skips both.
  OPENING: {
    id: 'OPENING',
    scene: 'forest',
    maxDur: 21,
    skippable: true,
    letterbox: true,
    music: null,
    next: 'OPENING_2049',
    shots: [
      {
        id: 'archive_lab',
        dur: 4.5,
        camera: 'archive',
        archive: { image: 'lab', cam: 'CAM 02 · LABORATORY — 2046', time: 51732 },
        stage: 'archive_2046',
        sfx: [{ ev: 'cutscene:whoosh', at: 0 }],
        fx: [{ kind: 'static', at: 0, dur: 0.6, value: 0.8 }, { kind: 'title', at: 0.4, dur: 2.8, value: '2046 — PROJECT LULLABY' }],
        lines: [{ id: 'n_cs_open_kessler_2', at: 0.6 }], // VO 8.6 s, over both stills
      },
      {
        // C3: what Lullaby is: many sleeping minds linked into one signal that holds the thing below
        id: 'archive_lullaby',
        dur: 6,
        camera: 'archive',
        archive: { image: null, mode: 'lullaby', cam: 'TERMINAL 04  ·  LINK SCHEMATIC', time: 90245 },
        fx: [{ kind: 'static', at: 0, dur: 0.3, value: 0.5 }],
      },
      {
        id: 'last_log',
        dur: 6.5,
        camera: 'archive',
        archive: { image: null, mode: 'tape', label: 'M. VALE — LAST LOG', cam: 'AUDIO LOG  ·  RECORDED 2046', time: 0 },
        sfx: [{ ev: 'cutscene:static', at: 0, payload: { level: 0.3 } }],
        fx: [{ kind: 'static', at: 0, dur: 0.4, value: 0.5 }], // C3: the ring's label names the tape; no second title
        lines: [{ id: 'c2_log_mara', at: 0.4 }],
      },
      {
        id: 'contact_lost',
        dur: 3.5,
        camera: 'archive',
        archive: { image: null, mode: 'lost', cam: 'BEACON TRACKER', time: 11564 },
        sfx: [{ ev: 'cutscene:static', at: 0, payload: { level: 0.6 } }, { ev: 'cutscene:static', at: 1.5, payload: { level: 0.9 } }],
        fx: [{ kind: 'static', at: 0, dur: 0.3, value: 0.6 }, { kind: 'static', at: 1.5, dur: 0.35, value: 0.7 }], // C3: the tracker shows it, no big text
      },
    ],
  },

  // C2 OPENING, part 2 — 2049: steady close shots in the car (her photo, the map, the radio on her
  // frequency), the memory of tonight's crash (sound + white, no crash shown), back to the wreck.
  OPENING_2049: {
    id: 'OPENING_2049',
    scene: 'forest',
    maxDur: 21,
    skippable: true,
    letterbox: true,
    music: null,
    shots: [
      {
        id: 'photo',
        dur: 4.5,
        camera: { at: 'car.photo', push: 0.1, fov: 38 },
        stage: 'car_photo',
        fx: [{ kind: 'fade-in', at: 0, dur: 1 }, { kind: 'title', at: 0.5, dur: 3.4, value: '2049 — HE NEVER STOPPED LOOKING' }],
      },
      {
        id: 'map',
        in: 1.2, // C3: dissolve from the photo
        dur: 4,
        camera: { at: 'car.map', push: 0.12, fov: 40 },
        stage: 'car_map',
      },
      {
        id: 'radio',
        in: 1.2, // C3: dissolve from the map
        dur: 4.5,
        camera: { at: 'car.radio', push: 0.08, fov: 27 },
        stage: 'car_radio',
        sfx: [{ ev: 'cutscene:static', at: 1.0, payload: { level: 0.35 } }],
        fx: [{ kind: 'title', at: 1.1, dur: 3.2, value: 'TONIGHT, THE SIGNAL CAME BACK' }, { kind: 'static', at: 3.6, dur: 0.9, value: 0.25 }],
      },
      {
        id: 'flash',
        dur: 3,
        camera: { at: 'car.road', fov: 60 },
        stage: 'memory_flash',
        sfx: [{ ev: 'cutscene:static', at: 0, payload: { level: 1 } }, { ev: 'cutscene:crash', at: 1.85 }],
        fx: [
          { kind: 'static', at: 0, dur: 1.8, value: 0.35 },
          { kind: 'glitch', at: 0.3, dur: 1.5, value: 0.8 },
          { kind: 'shake', at: 1.8, value: 1 },
          { kind: 'white-out', at: 1.9, dur: 0.08 }, // the impact: white, held into the next shot
        ],
      },
      {
        id: 'back',
        dur: 4,
        camera: { at: 'forest.seat', fov: 68 },
        stage: 'wreck',
        fx: [{ kind: 'white-in', at: 0, dur: 1.6 }],
        lines: [{ id: 'n_cs_open_elias', at: 1.3 }],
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
      { id: 'hum', dur: 4, camera: { at: 'reactor.medium', push: 0.5, fov: 55 }, stage: 'hum_fades' },
      {
        id: 'dissolve',
        in: 1.0, // C3: dissolve in close on her
        dur: 6,
        camera: { at: 'reactor.close', push: 0.5, fov: 42 },
        stage: 'mara_dissolve',
        fx: [{ kind: 'white-out', at: 4, dur: 2 }],
      },
      { id: 'white', dur: 3, camera: 'black', fx: [{ kind: 'white-out', at: 0, dur: 0.01 }] },
    ],
  },

  // Ending A, part 2: the wreck on the forest road at dawn; the radio goes silent.
  // C3 "The Silence Ends": the result of the choice — the world gets its peace back, Mara stays.
  END_A_DAWN: {
    id: 'END_A_DAWN',
    scene: 'epilogue',
    maxDur: 31,
    skippable: false,
    instant: false,
    letterbox: true,
    shots: [
      {
        id: 'dawn',
        dur: 6.5,
        camera: { at: 'epilogue.dawn', push: 1.4, fov: 48 },
        stage: 'ep_dawn',
        lines: [{ id: 'endA_mara', at: 1.8 }],
        fx: [{ kind: 'white-in', at: 0, dur: 2.5 }],
      },
      { id: 'tower', in: 1.4, dur: 5.5, camera: { at: 'epilogue.tower', push: 0.9, fov: 52 }, stage: 'ep_tower' },
      { id: 'facility', in: 1.4, dur: 5, camera: { at: 'epilogue.facility', push: 0.7, fov: 42 }, stage: 'ep_facility' },
      { id: 'town', in: 1.6, dur: 6.5, camera: { at: 'epilogue.town', push: 1.2, fov: 30 }, stage: 'ep_town' },
      {
        id: 'radio',
        in: 1.8,
        dur: 6.5,
        camera: { at: 'epilogue.radio', push: 0.12, fov: 32 },
        stage: 'ep_radio',
        fx: [{ kind: 'fade-out', at: 5, dur: 1.5 }],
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
        camera: { at: 'reactor.tubes', push: 0.7, fov: 60 },
        stage: 'tubes_open',
        sfx: [{ ev: 'tube:crack', at: 1.6 }, { ev: 'sleeper:wake', at: 3.4 }],
      },
      { id: 'mara', in: 1.0, dur: 5.5, camera: { at: 'reactor.close', push: 0.3, fov: 42 }, lines: [{ id: 'endB_mara', at: 0.6 }] },
      {
        id: 'eye',
        dur: 6,
        camera: { at: 'reactor.pit', push: 0.5, fov: 46 },
        stage: 'eye_opens',
        sfx: [{ ev: 'tunnel:rockfall', at: 0.6 }, { ev: 'endB:growl', at: 1.0 }, { ev: 'endB:sting', at: 3.4 }, { ev: 'tunnel:rockfall', at: 3.6 }],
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
    if (c.next && !CUTSCENES[c.next]) bad(`next ${c.next} does not exist`);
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
