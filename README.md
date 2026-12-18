# The Last Frequency

**A first-person horror adventure for the browser. Theme: _Save the World_.**
By team Scheppers, made for the AI Game Making hackathon (16–17 Dec 2026).

The world is going silent. Every radio, every satellite, every voice is being swallowed by one
signal. Elias, a radio engineer, wakes beside his crashed car on a forest road at night. The radio
on the hood crackles, and it's his daughter Mara, who has been missing for years: _"...Dad?"_
Follow her voice through the dead forest, down into a forgotten research facility and a flooded
mine tunnel, to the reactor still transmitting at the heart of it all. Then decide: silence the
signal and save the world, or let it play and let the world remember.

- About 12–15 minutes for a first playthrough (see [Playtest and length](#playtest-and-length)).
- 3 areas plus a tunnel: **Dead Forest → Forgotten Facility → The Deep → Heart of the Signal**, with 2 endings.
- Fully voiced (Mara, Elias, an unknown whisper, the Lost). Every subtitle names its speaker.
- Unsettling, not graphic: no blood or gore. Echoes dissolve into static when hit.
- Plain JavaScript in the browser: three.js + Rapier physics, no game engine.

## How to play

Find the source of the signal. Use the **radio scanner** to see what the dark hides: signal trails,
painted frequencies and Echoes through walls. Pick up the **signal emitter** to drive Echoes back into
static. **Tune frequency locks** by matching the waveform, and **read the documents** about Project
Lullaby to learn what happened to Mara.

- **Echoes** hunt by sight; the **Listener** hunts by sound, so walk or crouch near it.
- The emitter has 6 charges. Blue recharge cells refill it.
- Sleepers in the containment tubes stir when you walk upright or run near them. Crouch past.
- Checkpoints save at every story step. SIGNAL LOST → Retry puts you back at the last one.

## Controls

| Key | Action |
| --- | --- |
| WASD | Move |
| Mouse | Look (click to capture the pointer) |
| Shift | Sprint |
| C or Ctrl | Crouch |
| Space | Jump |
| E | Interact / pick up / read / hide in a locker, under a desk, behind crates, in a duct or bush (E again to leave) |
| Space (hidden) | Hold your breath while an Echo is right outside (about 5 s) |
| E | Quick-time events: mash to break free of a grab or force a jammed door; press when the closing ring reaches the mark to dodge a rockfall or the boss's slam |
| Left mouse | Fire the signal emitter (hold with the Resonance Cannon to charge a beam) |
| R | Radio scanner (hold it on an Echo to tune to its frequency) |
| Right mouse, scanner up | Throw a lure beacon: 8 s of static that draws Echoes (3 charges, ammo crates refill) |
| Right mouse, scanner down | Resonant burst on the tuned frequency: stuns those Echoes for 3 s |
| F | Flashlight |
| 1 / 2, mouse wheel | Signal emitter / Resonance Cannon (once found) |
| Arrow keys | Look (keyboard alternative) |
| E at a node (boss fight) | Jam the signal: the Listener is deaf for 5 s and its crystals are exposed |
| Esc | Pause: Resume / Restart from checkpoint / Settings / Main menu |
| F3 | Debug / FPS overlay |

Settings (main menu or pause): master, music, voice and SFX volume, mouse sensitivity, and quality (Low / Medium / High).
Medium is tuned for 30+ FPS on an Intel Iris Xe laptop at 1080p in Chrome or Edge.

## Run it locally

Requires Node 22+.

```bash
npm install
npm run dev          # http://localhost:5173
npm run build        # production build in dist/ (relative paths, runs on itch.io)
npm run preview      # serve dist/
```

### Tests and tools

First time: `npx playwright install chromium`. Every test builds first and fails on any console error.

| Script | What it does |
| --- | --- |
| `npm run test:smoke` | Boots the build in headless Chromium for ~10 s and saves `reports/smoke.png` |
| `npm run test:opening` | Plays the whole forest with scripted keyboard/mouse input and checks the 60-second rule (radio ≤10 s, scanner ≤30 s, first Echo ≤60 s) |
| `npm run test:facility` / `test:tunnel` / `test:reactor` | Scripted play-throughs of each later area. The reactor test covers both endings |
| `npm run test:death` | Death → SIGNAL LOST → retry from checkpoint |
| `npm run test:audio` | Plays every area and lists each sound, unplayed sounds, silent events, silence gaps and the voice ducking |
| `npm run test:fullrun` | One session from the main menu to an ending; logs time per section and estimates first-time play length |
| `npm run look` / `npm run held` / `npm run shots` | Fixed-view screenshots with draw calls, triangles and FPS (scenes, held items, assets) |
| `npm run optimize` | Raw GLB → optimised GLB (meshopt, WebP, textures ≤1024 px, triangle budgets) |
| `npm run gen:audio` | Generates missing voice, SFX and music files with ElevenLabs (needs a key in `.env.local`, never committed) |

## Tools used

- **Code:** JavaScript (ES modules), [three.js](https://threejs.org), [Rapier](https://rapier.rs) (`@dimforge/rapier3d-compat`), [postprocessing](https://github.com/pmndrs/postprocessing), [Howler.js](https://howlerjs.com), [ez-tree](https://github.com/dgreenheck/ez-tree), Vite, glTF-Transform, meshoptimizer, Playwright. Full list with versions and licences: [TECH.md](TECH.md).
- **AI:**
  - **Claude Code** (Claude Opus 5.5 / Sonnet 5.5) wrote and tested the code and docs. It ran first through Amazon Bedrock, then on personal accounts.
  - **Tripo** made 3D models (the Echo creature, props).
  - **ElevenLabs** made every voice line, sound effect, ambience and music track.
  - **ChatGPT** made concept images only; none of its output ships.

  How we worked: [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md). Session logs: [ai-logs/](ai-logs/README.md).
- **Free assets:** Sketchfab models (CC BY 4.0) and Poly Haven textures, HDRI and a crate (CC0), all listed in [CREDITS.md](CREDITS.md).

## Playtest and length

`npm run test:fullrun` plays the whole game from the menu to an ending and estimates a first-time
player at **about 11½–18 minutes, midpoint ≈ 14¾** (table in `reports/14S-fullrun.md`).
Playtest notes and what each automated test covers: [docs/PLAYTEST.md](docs/PLAYTEST.md).

## Documentation

| Doc | Contents |
| --- | --- |
| [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) | How we built it with AI: tools, sessions, workflow, budget, token saving |
| [docs/TECH.md](docs/TECH.md) | Architecture, systems, performance budgets |
| [docs/PLAYTEST.md](docs/PLAYTEST.md) | Playtest template and test coverage |
| [docs/STORY.md](docs/STORY.md) | Story beat sheet |
| [TECH.md](TECH.md) | Languages, libraries, AI tools, services (declaration) |
| [CREDITS.md](CREDITS.md) | Every external model, texture, HDRI, voice, sound and music, with licence |
| [DEVLOG.md](DEVLOG.md) | Dated log of every session |
| [GAME_DESIGN.md](GAME_DESIGN.md) | Design doc (written before the event; its "Hackathon build scope" section rules) |
| [CLAUDE.md](CLAUDE.md) | Rules the AI follows in this repo |
| [ai-logs/README.md](ai-logs/README.md) | Index of the exported AI session logs |

## Folder map

`src/core` (game loop, renderer, physics, scenes, assets) · `src/player` · `src/systems` · `src/enemies` ·
`src/scenes` · `src/audio` · `src/ui` · `src/data` (dialogue, documents, objectives) · `scripts/` (build tools
and tests) · `public/assets` (models, textures, HDRI, audio). Details: [CLAUDE.md](CLAUDE.md#folder-map).
