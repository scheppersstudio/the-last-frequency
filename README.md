# The Last Frequency

A short first-person horror adventure for the browser. A radio operator follows a
signal through a night-time forest into an abandoned relay station and down to the
reactor that is still transmitting. Built for the AI Game Making hackathon with
three.js + Rapier: plain JavaScript, no game engine. No blood or gore.

Hackathon scope: 3 small scenes joined by fades: forest path (~80 m) → facility
corridor + 3 rooms → reactor room.

## Run

Requires Node 22+.

```bash
npm install
npm run dev          # http://localhost:5173
```

| Script | What it does |
| --- | --- |
| `npm run dev` | Vite dev server (reloads when files in `public/assets` are added/removed) |
| `npm run build` | Production build to `dist/` (relative paths, runs on itch.io) |
| `npm run preview` | Serve `dist/` locally |
| `npm run optimize` | `public/assets/models/raw/*.glb` → `public/assets/models/` (meshopt, textures ≤1024 px, WebP) |
| `npm run test:smoke` | Build, open it in headless Chromium for ~10 s, fail on any console error, save `reports/smoke.png` |
| `npm run test:opening` | Build, play the whole forest with scripted input (radio, scanner, emitter, first Echo, hatch), check the 60-second rule, save screenshots |
| `npm run test:death` | Build, let an Echo kill the player, check SIGNAL LOST → Retry (incl. a mid-encounter checkpoint) and pause → Restart |
| `npm run shots` | Build, save fixed review views (assets, lighting) to `reports/` |

First time running the smoke test: `npx playwright install chromium`.

## Controls

| Key | Action |
| --- | --- |
| WASD | Move |
| Mouse | Look (click to capture the pointer) |
| Shift | Sprint |
| Space | Jump |
| E | Interact |
| Left mouse | Fire the signal emitter (6 charges, recharge cells refill) |
| F | Flashlight |
| R | Radio scanner |
| Arrow keys | Look (keyboard alternative to the mouse) |
| 1 / 2 | Radio / emitter |
| Esc | Pause: Resume / Restart from checkpoint / Settings / Main Menu |
| F3 | Debug / FPS overlay (PgUp/PgDn switch scene while open) |

## Adding assets

The game only loads files that exist in `public/assets` (a build-time manifest), so
missing assets never cause errors; placeholders are used instead.

- **Handheld models:** `models/radio.glb`, `models/emitter.glb`. They replace the placeholder meshes automatically.
- **Textures:** `textures/<set>_<basecolor|normal|roughness|ao>.<png|jpg|webp|ktx2>`. Sets: `forest_ground`, `forest_path`, `facility_wall`, `facility_floor`, `reactor_wall`, `reactor_floor`.
- **Audio:** `audio/footstep_<dirt|concrete|metal>_<n>.ogg`, `flashlight_click`, `forest_ambience`, `facility_hum`, `reactor_drone` (ogg/mp3/wav/webm/m4a).
- **Voice-over:** `audio/vo/<line id>.mp3` (ids in `src/data/dialogue.js`, e.g. `f_mara_01.mp3`). The subtitle then lasts as long as the clip.
- **Forest models:** `models/car.glb`, `cabin.glb` (solid exterior, box collider), `tree_dead_01..03.glb`, `rock_01..02.glb` (instanced), `echo.glb` (clips named Idle/Walk/Run/Attack/Hit, any missing is fine). Texture set `bark` is used for procedural trees.
- **Sizes on load** (`src/core/normalize.js`): every GLB is centred on X/Z, grounded at y=0 and scaled: tree 8–12 m tall (random), car 4.5 m long, rock_01 1.5 m, rock_02 0.8 m, cabin 5 m wide, radio 0.22 m, emitter 0.3 m, Echo 2.3 m.
- **Triangle budgets** (`npm run optimize` simplifies towards them): radio/emitter 3k, car 5k, trees 5k, rocks 2k, cabin 8k, other props 4k, characters 10k (skinned never below 8k). It also merges `models/raw/ASSETS-BATCH*.md` tables into CREDITS.md.
- Put raw Tripo exports in `models/raw/` and run `npm run optimize`. `raw/` is excluded from builds.

## Folder map

`src/core` engine, `src/player`, `src/systems`, `src/enemies`, `src/scenes`, `src/ui`, `src/data`, `scripts/`, `public/assets`. Full map in [CLAUDE.md](CLAUDE.md#folder-map).

## Docs

- [DEVLOG.md](DEVLOG.md): per-session log
- [TECH.md](TECH.md): languages, libraries, AI tools, services
- [CREDITS.md](CREDITS.md): asset sources and licences
- [PLAYTEST.md](PLAYTEST.md): playtest issues
- [GAME_DESIGN.md](GAME_DESIGN.md) / [CLAUDE.md](CLAUDE.md): design doc and AI working rules
