# How we built The Last Frequency with AI

A Siam University team of two built this game in about 30 hours at the AI Game Making hackathon
(16–17 Dec 2026). The design document was written before the event as a pre-written prompt, as the
rules allow. All code and assets were made after the theme reveal, in this repo.

## Tools

| Tool | Role |
| --- | --- |
| **Claude Code** (CLI) with Claude Opus 5.5 and Claude Sonnet 5.5 | Wrote all the code, shaders, tests and docs. Debugged from headless screenshots and logs. Drove the asset tools through MCP servers |
| **Tripo** (Studio + MCP) | 3D models: the Echo creature (image → model → rig → animation clips) and two batches of props |
| **ElevenLabs** (API script + MCP) | All 61 voice lines (4 library voices), about 117 sound effects, 5 ambience beds and 10 music tracks |
| **ChatGPT** | Concept images for the mood board only. Nothing from it ships |
| Sketchfab (CC BY 4.0), Poly Haven (CC0) | Free models, textures and the night HDRI, all credited in [CREDITS.md](../CREDITS.md) |
| Playwright, ffmpeg, glTF-Transform | Automated play-through tests and screenshots, audio levelling, model optimisation |

There is no game engine or visual editor. Everything is plain JavaScript in the browser: three.js,
Rapier, postprocessing and Howler (see [TECH.md](TECH.md)).

## Workflow

1. **Rules first.** [CLAUDE.md](../CLAUDE.md) holds the hard rules: browser JS only, no engines,
   libraries declared, no gore, no secrets in files, speaker names on every line. It also holds the
   performance targets and the end-of-task checklist. [GAME_DESIGN.md](../GAME_DESIGN.md) holds the
   design, and its "Hackathon build scope" section cuts it to a size that fits 30 hours. Every
   session prompt starts with "Read CLAUDE.md".
2. **One prompt = one session = one numbered step.** Each prompt names a goal, the files it may
   touch, the budgets (≥40 FPS on Medium, ≤90 draw calls) and the acceptance checks. The model plans,
   edits, runs the game headless, reads its own screenshots and iterates.
3. **Two PCs in parallel, split by file ownership.** One teammate's sessions owned the forest, held
   items and audio; the other's owned the facility, tunnel, reactor, enemies, combat and menus. Each
   prompt lists what the session must not touch, and fixes needed in the other area go into a notes
   file in `reports/` for the owner. Everyone runs `git pull --rebase --autostash` before
   and after work and never force-pushes.
4. **Every task ends the same way:** `npm run build` plus the smoke test (no console errors), a
   dated DEVLOG entry, a numbered commit and push, and a report of at most 25 lines in `reports/`.
5. **Screenshots as the review loop.** `npm run look` renders fixed views of each scene and prints
   draw calls, triangles and FPS. The model reads the images, finds problems (melted props, blown-out
   lights, invisible enemies) and fixes them. Before/after shots are kept in `reports/`.
6. **Scripted play-throughs as the safety net.** Playwright tests play each area with real keyboard
   and mouse input (`test:opening`, `test:facility`, `test:tunnel`, `test:reactor`), plus
   `test:audio` and `test:fullrun`. They catch a blocked path or an unreachable prompt the moment a
   change breaks it.
7. **Assets through the same loop.** The model called Tripo and ElevenLabs through MCP servers, then
   optimised the models (`npm run optimize`), levelled the audio (`scripts/audio/level.mjs`),
   checked them in screenshots and test runs, and wrote the credits.

## Sessions

The numbered sessions match DEVLOG entries and commits. Exported logs are listed in
[ai-logs/README.md](../ai-logs/README.md).

| # | Session | What it did |
| --- | --- | --- |
| 00 | Repo setup | Repo, CLAUDE.md, design doc |
| 01 | Foundation | Vite + three.js + Rapier game loop, first-person controller, renderer, quality presets |
| 02–03 | Forest opening, combat | Radio, scanner, emitter, first Echo, Echo AI, health, checkpoints |
| 04–05 | Assets + look-dev | Tripo models and Poly Haven textures wired in; lighting and performance pass |
| 06 | Echo model + facility | Rigged Tripo Echo, facility scene, frequency puzzle, documents |
| 07 / 07b | Forest realism | Procedural ez-tree forest, impostors, asphalt road, fog; free Sketchfab models; held items |
| 08 | Finale | Facility upgrade, reactor, endings, credits |
| A0–A2b | Audio | ElevenLabs voices, SFX, ambience and music; AudioManager; click-to-start; footsteps |
| 09 | Combat expansion | Ground spawns, THE DEEP tunnel, Resonance Cannon, boss fight |
| 10 | Forest clarity | Hood radio, flashlight, crate, relay station |
| 11A | Story | Beat sheet, objectives, easier puzzle, 29 new voice lines |
| 13G | Facility/reactor graphics | Teammate's visual pass |
| 14S | Overnight polish | Forest graphics, held items, audio mix, full-run length test, these docs, itch build check |

## Budget: from Bedrock to personal accounts

The first sessions ran Claude Code through **Amazon Bedrock** on the organiser-provided budget
(logs named `claude-kit-…`). **At 21:59 on 16 Dec the team's Bedrock budget ran out.** From then on
we used **personal Claude accounts** (logs named `claude-personal-…`), as noted in the DEVLOG. Nothing
else changed: same repo, same rules, same models. ElevenLabs and Tripo ran on their own plans, and
the credits used are logged per session in the DEVLOG.

No API key or token is ever written to a file. The ElevenLabs key is read from `.env.local`, which is
git-ignored. Bedrock tokens (prefix `ABSK`) never appear in the repo.

## Saving tokens

- **"Keep tokens low" rules in CLAUDE.md:** read only the files you need, don't re-read big files,
  prefer small focused edits.
- **`/clear` between sessions.** Each session starts fresh from CLAUDE.md and the reports instead of
  a long history.
- **Short reports (≤25 lines) and a DEVLOG** carry the state between sessions, so a new session reads
  20 lines instead of re-discovering the code.
- **Tools that summarise instead of dumping:** `npm run look` prints one line per view (draws, tris,
  FPS). The tests print milestones and fail with one clear message. `test:audio` writes a short
  coverage table.
- **The right model for the job:** Sonnet for routine wiring and asset batches, Opus for the big
  multi-system sessions.
- **Scripts over chat:** loudness checks, model optimisation and audio generation are scripts the
  model runs, so large files never pass through the conversation.

## What the AI did not do

The design, the story idea, the scope cuts, the playtests, and the decisions about what to keep or
cut were the team's. The AI implemented them and reported back. Every external asset was checked for
its licence and credited.
