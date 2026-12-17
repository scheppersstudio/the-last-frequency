# AI session logs

Exported Claude Code sessions (`/export`), one file per session or per run of sessions.
- `claude-kit-*`: Claude Code through Amazon Bedrock on the organiser-provided budget.
- `claude-personal-*`: personal Claude accounts, used after the Bedrock budget ran out at 21:59 on 16 Dec.

The number after the date is the session order on each machine; 5x numbers are asset sessions run on the second PC.
The session numbers in the table match [DEVLOG.md](../DEVLOG.md) entries and commit messages.
How we worked is described in [docs/DEVELOPMENT.md](../docs/DEVELOPMENT.md).

| File | Account / model | Session(s) | What the session did |
| --- | --- | --- | --- |
| `claude-kit-1216-00.txt` | Bedrock, Sonnet 5.5 | 00 | Repo setup: cloned the repo, added the design doc and CLAUDE.md |
| `claude-kit-1216-01.txt` | Bedrock, Opus 5.5 | 01 | Foundation: Vite + three.js + Rapier game loop, first-person controller, renderer, quality presets, UI shell |
| `claude-kit-1216-02.txt` | Bedrock, Opus 5.5 | 02 | Forest opening: radio on the car, scanner, signal trail, emitter, first Echo trigger, the 60-second rule |
| `claude-kit-1216-03.txt` | Bedrock, Opus 5.5 | 02 + 03 | Session 02 again plus 03: combat, Echo AI, health and checkpoints, first real assets, lighting fix |
| `claude-kit-1216-04.txt` | Bedrock, Sonnet 5.5 | 04 | Forest assets: `npm run optimize`, Poly Haven textures wired, model scale/rotation checks, screenshots |
| `claude-kit-1216-05.txt` | Bedrock, Opus 5.5 | 05 | Look-dev and performance pass on the forest (HDRI sky, fog, draw calls) |
| `claude-kit-1216-06.txt` | Bedrock, Opus 5.5 | 06 | Rigged Tripo Echo wired in; the Forgotten Facility scene, frequency puzzle, documents |
| `claude-kit-1216-07.txt` | Bedrock, Opus 5.5 | 08 | Facility upgrade (Sketchfab sci-fi kit), reactor finale, both endings, credits |
| `claude-kit-1216-53.txt` | Bedrock | Assets | Tripo MCP: game props, batch 1 |
| `claude-kit-1216-54.txt` | Bedrock | Assets | Tripo MCP: props batch 2 and fixing the asset table |
| `claude-kit-1216-55.txt` | Bedrock | Assets | Tripo MCP: the Echo creature (image → model → rig → clips) |
| `claude-kit-1216-56.txt` | Bedrock, Opus 5.5 | 07 | Forest realism pass: ez-tree forest, impostors, asphalt road, ground cover, sky and fog |
| `claude-kit-1216-57.txt` | Bedrock, Opus 5.5 | 07b | Free Sketchfab models in the forest (car, cabin, tower, conifers), held radio and emitter |
| `claude-kit-1216-58.txt` | Bedrock, Opus 5.5 | A0–A1 | Audio audit and plan, then ElevenLabs voices, SFX, ambience and music through the ElevenLabs MCP; AudioManager |
| `claude-personal-1216-01.txt` | Personal, Opus 5.5 | 10 | Budget switch noted in the DEVLOG; forest clarity: hood radio, flashlight, crate, relay station |
| `claude-personal-1216-02.txt` | Personal, Opus 5.5 | A2 | Audio fixes: click-to-start screen, footsteps audible, full coverage test, ambience |
| `claude-personal-1216-03.txt` | Personal, Opus 5.5 | A2 + A2b + 11A | Session A2 again (longer export), A2b footsteps cut from walking takes, 11A story, objectives, easier puzzle, 29 voice lines |
| `claude-personal-1216-04.txt` | Personal, Opus 5.5 | 14S | Overnight polish: forest graphics, held items, audio mix, full-run test, judge docs, itch build check |
| `claude-personal-1216-51.txt` | Personal, Opus 5.5 | 09 | Combat expansion: ground spawns, the hatch lock waves, THE DEEP tunnel, Resonance Cannon, boss |
| `claude-personal-1216-52.txt` | Personal, Opus 5.5 | 13G | Facility and reactor graphics pass: generator room, pipes, security door, Listener look |
| `claude-personal-1216-53.txt` | Personal, Opus 5.5 | 13C | Tunnel blast door and props, new creatures (Listener, brute, crawler) wired in, character graphics |
| `claude-personal-1216-55.txt` | Personal | Assets | Tripo MCP: rigged and animated Listener, brute and crawler (no code changes) |
| `claude-personal-1216-05.txt` | Personal, Opus 5.5 | 15Q | QA pass: real FPS on Iris Xe, all tests, scan and forest visual bugs, objective diamond, itch-03 build |

Not exported yet: **12M** (teammate's cinematic main menu, pause and loading screens). There is no `-54` log. `-05` (15Q) is exported at the end of that session.

Note: some logs show local file paths from the machines they ran on. No keys or tokens are in any log.
