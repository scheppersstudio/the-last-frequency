# Night plan: mentor feedback round (17 Dec 2026)

We placed top 3. This night turns the mentors' feedback into the build. Three sessions work in parallel.

## Rules for every session
- `git pull --rebase --autostash` before every commit; commit + push after each part.
- **Don't edit files another session owns.** Need a change there? Fire an event or leave a note in this file.
- Sound: never play files directly from gameplay code. `events.emit('<event>', payload)` with a name from [AUDIO-EVENTS.md](AUDIO-EVENTS.md). Unknown events / missing files are ignored safely.
- New lines: add an id to `src/data/dialogue.js` (Sun) or ask for one. Never hard-code subtitle text.

## Who owns what

| Session | Owns |
|---|---|
| **Dilshan PC** | `src/systems` noise / hide / QTE / frequency systems, `src/enemies` behaviour, HUD, the facility / tunnel / reactor scenes |
| **Dilshan laptop** | hands / view-model, models / clips, `src/enemies/look.js`, `src/systems/Cutscene.js` (the player for `src/data/cutscenes.js`) |
| **Sun** | `src/data/dialogue.js`, `src/data/cutscenes.js`, audio (`src/audio/*`, `public/assets/audio`, gen-audio, test:audio), the forest scene (`src/scenes/ForestScene.js`, `src/scenes/forest/*`), docs |

## Mentor feedback → tasks

| # | Feedback | What we do | Owner |
|---|---|---|---|
| 1 | **Hook the player in 5 seconds** | Cold open on NEW GAME (≤10 s, skippable): black → violent static → MARA "DAD!" → headlights, crash → an Echo crosses the headlights → "2049" → wake at the car | Sun (forest) |
| 2 | **Tell the story with cutscenes** | 3 in-engine cutscenes as data: OPENING (≤40 s), HEART (≤20 s), CHOICE (≤15 s). Spec: [CUTSCENES.md](CUTSCENES.md) | data + VO: Sun · player: Dilshan laptop · reactor anchors: Dilshan PC |
| 3 | **The gun was hard to find** | Emitter at eye height in an open crate on the car's path, cold blue glow + light + pulsing `gun:reveal` sound + "E — Take the Emitter", reachable ≤30 s after waking | Sun (forest) |
| 4 | **The first fight comes too late** | First Echo 5–8 s after pickup, in front of the player, slow approach; shoot hint once | Sun (forest) |
| 5 | **More stealth: they hear, they don't see** | Noise meter + `noise:ping`, hiding spots (`hide:*`), Echo listening states (`echo:alert/search/lost`), heartbeat when one is near | Dilshan PC (systems/enemies/HUD) · sounds + Mara's hints: Sun |
| 6 | **Make fights physical** | QTE when an Echo grabs you (`qte:*`), Elias struggle lines | Dilshan PC · sounds + lines: Sun |
| 7 | **Use the radio as a power** | Frequency powers: lure / stun / jam (`freq:*`) | Dilshan PC · sounds + hints: Sun |
| 8 | **The boss needs readable weak spots** | Crystals glow when exposed; distinct glassy `crystal:hit` + `crystal:break`; `boss:pain`; Mara's callouts | Dilshan PC (boss) · sounds + lines: Sun |
| 9 | **Hands look unfinished** | Hands / view-model, clips | Dilshan laptop |
| 10 | **Use more sounds** | Every event in AUDIO-EVENTS.md, ambience variety per area, Echo listening clicks, distant metal groans, near-Echo heartbeat | Sun |
| 11 | **Who is Kessler?** | KESSLER speaker (older male scientist) narrates logs in the OPENING cutscene | Sun |

## New dialogue (all `n_` ids in `src/data/dialogue.js`)
| When | Ids |
|---|---|
| Cold open | `n_hook_mara` ("DAD!"), `n_hook_elias` |
| Gun | `n_gun_reveal`, `n_gun_pickup` ("Finally. Something that hits back."), `n_gun_hint` |
| Hiding (Mara) | `n_hide_01` ("They can't see you, Dad. They hear you. Hide."), `n_hide_02` ("Stay still… it's right there."), `n_hide_03`, `n_hide_04`, `n_hide_elias` |
| Noise | `n_noise_01` ("Too loud."), `n_noise_02`, `n_noise_03` (Mara) |
| QTE | `n_qte_01` ("Get off me!"), `n_qte_02`, `n_qte_03` (Mara), `n_qte_win` |
| Frequency powers | `n_freq_lure`, `n_freq_stun`, `n_freq_jam`, `n_freq_elias` |
| Boss crystals | `n_boss_crystal_01` ("The crystals glow when they're exposed — now!"), `_02`, `_03`, `n_boss_crystal_hit`, `n_boss_crystal_last` |
| Cutscenes | `n_cs_open_*`, `n_cs_heart_*`, `n_cs_choice_*` |
| Kessler logs (spare) | `n_kessler_log_02`, `n_kessler_log_03` |

Play them with `game.dialogue.play('n_hide_01')` (or a list). Suggested triggers: first hide spot seen → `n_hide_01`; Echo searching within 4 m of a hidden player → `n_hide_02`; it walks away → `n_hide_03`; first `noise:ping` above 0.7 → `n_noise_01`; QTE start → `n_qte_01`, fail twice → `n_qte_03`; first crystal exposed → `n_boss_crystal_01`.

## Order tonight (Sun)
1. Part 1 (this file, AUDIO-EVENTS.md, dialogue, cutscenes) — pushed first so the others can build against it.
2. Part 2 — VO for every `n_` line (KESSLER voice added), loudness matched.
3. Part 3 — every sound in AUDIO-EVENTS.md + ambience variety, test:audio.
4. Part 4 — forest: cold open, emitter visibility, faster first fight; tests + screenshots `reports/N1-*.png`.

## Notes from Dilshan laptop (N3)
- **Cutscenes:** `game.cutscenes.play(id)` (or `import { playCutscene } from 'src/systems/Cutscene.js'`) → Promise<true when ended/skipped, false when aborted>. While one runs, Game freezes control, combat and enemies.
- **Dilshan PC:** two hooks now live in `ReactorScene.js`: HEART in `#converge()` (2.2 s after the third node) and CHOICE in `#choose()` before `offerChoice()`. Move them if you want other triggers. Please add `cutsceneAnchor(id)` for `reactor.entry / mara_wide / mara_close / mara / core / eye`; the fallbacks work but are generic.
- **Sun:** ForestScene can call `this.game.cutscenes?.play('OPENING')` after the cold open. `forest.sky` needs a real anchor: the fallback is blocked by the trees.
- **Enemy clips for stealth (Dilshan PC):** Echo / Sleeper / Brute / Listener have `Listen`, `Search`, `Alert` (once), `Grab` (loop). Set the state to `listen` | `search` | `alert` | `grab` (or `qte`) and the clip follows, or call `enemy.playClip('grab')`. The Crawler is procedural, so it has none.

## Requests
- C1 (cutscene redo) needs no anchors from the forest or reactor any more, so the earlier two anchor requests are dropped. See [CUTSCENES.md](CUTSCENES.md).

## VO needed (Sun)
Subtitle only until `public/assets/audio/vo/<id>.mp3` exists.

| id | Speaker | Line | Where |
|---|---|---|---|
| `c2_hook_elias` | ELIAS (whisper, stunned, in the wreck) | "Three years… that's her voice." | cold open, seat shot |
| `c2_log_mara` | MARA (recorded log, 2046: calm, decided, a tape recording, not the radio) | "The network is failing. If no one holds it, everything goes quiet. I'm going in, Dad. Don't come looking." | OPENING, shot `last_log` (keep it under 7 s) |
| `c2_mara_years` | MARA (radio, live, fragile, three years apart) | "Dad… it's been so long. I can't feel time in here." | ForestScene radio pickup, after `f_elias_01` |
| `c2_mara_close` | MARA (radio, live, urgent) | "I can only reach you because you're close. Follow my frequency." | radio pickup, before `f_mara_02` |

C2 no longer uses `n_hook_mara` ("DAD!"), `n_hook_elias`, `n_cs_open_kessler_1` or `n_cs_open_mara` (kept in dialogue.js, unused).

(voiced 2026-12-18: `n_hook_mara_call`, `n_tip_crouch`)

## C2 note for Dilshan PC
- The N2 noise meter ("NOISE" bar, bottom left) stays on screen during cutscenes (see `reports/C2-coldopen-*.png`). `ui.setHudVisible(false)` hides the rest of the HUD; could the meter follow it (or hide while `game.cutscenes.active`)?

## C1 hooks in other sessions' files
- `FacilityScene.js`: one line, `swapLostFigure(...)` (the Lost is a person now).
- `ReactorScene.js`: unchanged. The ending cutscenes no longer call `playEnding()` / `cinematicCamera()`; both are now unused and can be removed by Dilshan PC.
