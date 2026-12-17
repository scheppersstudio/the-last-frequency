# Mara lines: where they play, and the cut ("Mara talks less")

Every MARA and ELIAS play call now goes through `src/systems/DialogueDirector.js` (called from `DialogueSystem.say`); the priorities, cuts and shortenings live in `src/data/linePriority.js`. Voice files and line ids are unchanged; signal memories (`m_*`, player-triggered) and cutscene lines are not gated.

## Rules
- **STORY** always plays. Long ones stop at a sentence end (same voice file, stopped in a pause).
- **HELP** is a key prompt on screen. Mara only says it if the player is stuck: two fails (hurt, grabbed, spotted, or the same tip asked for again) or N s without doing it. Once per run, and only in a quiet moment.
- **FLAVOUR**: never within 45 s of another Mara line, never while hiding, grabbed or hunted (an Echo in detect/chase/attack/grab).
- **Boss**: at most 3 Mara lines in the whole fight: the intro (`b_mara_01`), "wait for the glow" once (`n_boss_crystal_03`), phase 2 (`b_mara_02`).
- **Elias**: self-talk trimmed to 10 of 15 lines; his FLAVOUR lines 30 s apart and never while hiding. Grab effort grunts play.
- A dropped line still runs its onStart/onEnd callbacks (objectives, the radio coming down, the choice prompt) and emits `dialogue:gated`.

## Counts (bot fullrun, `FR_TAG=before|after npm run test:fullrun`)

| | before | after |
|---|---|---|
| **Mara lines heard** | **26** | **13** |
| Mara per scene | forest 9, facility 4, tunnel 4, reactor 8 | forest 5, facility 1, tunnel 1, reactor 5 |
| Mara lines < 45 s after the previous one (any) | 25 | 11 |
| …of them not STORY (the rule: must be 0) | 15 | 0 |
| Elias lines heard | 17 | 13 |
| Elias self-talk / flavour heard | 6 | 2 |
| lines held back by the gate | – | 17 |

The fullrun bot skips cutscenes (`?smoke`), so the cutscene lines (cold open, OPENING, HEART, CHOICE, endings: 9 Mara lines, unchanged) come on top of both counts. HELP lines show up only when the bot fails twice (hurt, grabbed, spotted), so a careful player hears fewer; a struggling one hears each tip at most once.

## Every Mara line (50 ids + the text-only radio fragment): STORY 19, HELP 12, FLAVOUR 19; 16 cut

| id | priority | trigger | line | now | fullrun before → after |
|---|---|---|---|---|---|
| `n_hook_mara_call` | STORY | Cutscene COLDOPEN shot `signal` (src/data/cutscenes.js) | Dad…? Dad, can you hear me? | kept | 0 → 0 |
| `c2_log_mara` | STORY | Cutscene OPENING shot `last_log` | The network is failing. If no one holds it, everything goes quiet. I'm going in, Dad. Don't come looking. | kept | 0 → 0 |
| `f_mara_01` | STORY | ForestScene radio pickup (E on the radio) | Dad... if you can hear me, please don't shut it down. They're not what you think they are. | kept, **shortened** to “Dad... if you can hear me, please don't shut it down.” | 1 → 1 |
| `c2_mara_years` | STORY | ForestScene radio pickup, after f_elias_01 | Dad… it’s been so long. I can’t feel time in here. | kept | 1 → 1 |
| `c2_mara_close` | STORY | ForestScene radio pickup | I can only reach you because you're close. Follow my frequency. | kept | 1 → 1 |
| `f_mara_02` | HELP | ForestScene radio pickup (last line) | Follow the signal. Press R — the scanner shows what they hid. | key prompt only; voiced once after 2 fails or 30 s stuck | 1 → 0 |
| `n_gun_hint` | HELP | ForestScene first Echo in sight (`#showShootHint`) | Aim at the static, Dad. Click to fire. | key prompt only; voiced once after 2 fails or 20 s stuck | 1 → 0 |
| `f_mara_03` | STORY | ForestScene first Echo defeated (`#afterEcho`) | The station. There's a way down under the cabin. Hurry — they hear the radio too. | kept | 1 → 1 |
| `n4_relay_mara` | FLAVOUR | trailRelay: lamps lit (call removed) | There, Dad. Follow the lights to the cabin. | **cut** | 0 → 0 |
| `f_mara_guard` | FLAVOUR | HatchLock wave 1 | They're coming up out of the ground, Dad. They guard the way down. Don't let them stop you. | **cut** | 1 → 0 |
| `f_mara_key` | STORY | StoryDirector `story:hatch_clear` (mark hatch_waves_clear) | They're not hunting you, Dad. They're protecting the signal. It's the only thing keeping them… them. | kept, **shortened** to “They're not hunting you, Dad. They're protecting the signal.” | 0 → 0 |
| `hint_1473` | HELP | FrequencyPuzzle: 20 s on the generator terminal without the number | One four seven point three, Dad. | stuck 20 s on the puzzle; waits out the 45 s gap | 0 → 0 |
| `hint_886` | HELP | FrequencyPuzzle: 20 s on the hatch lock | Eight eight point six, Dad. The stone by the cabin. | stuck 20 s on the puzzle; waits out the 45 s gap | 0 → 0 |
| `hint_612` | HELP | FrequencyPuzzle: 20 s on a reactor node | Six one point two, Dad. It was on the tag. | stuck 20 s on the puzzle; waits out the 45 s gap | 0 → 0 |
| `fa_mara_04` | FLAVOUR | FacilityScene arrival (after the grates ambush) | You're inside. The generators are dead. The numbers on the trees — remember them. | **cut** | 1 → 0 |
| `fa_mara_power` | FLAVOUR | StoryDirector `story:facility_power` (mark power) | The lights... I felt that, Dad. The whole network flinched. | gated: 45 s gap, not while hiding / hunted | 1 → 0 |
| `fa_mara_sleep` | HELP | FacilityScene sleeper hall entry | They're asleep in the tubes. Don't run, don't shoot. Stay low and they won't wake. | key prompt only; voiced once after 2 fails | 1 → 0 |
| `t_mara_01` | STORY | StoryDirector `story:tunnel_enter` | They dug these tunnels toward the signal. Every Echo down here was someone, Dad. | kept | 1 → 1 |
| `t_mara_02` | FLAVOUR | StoryDirector `story:armory` (cannon:equip) — beat removed | Kessler built that cannon for the thing at the bottom. Don't waste it. | **cut** | 1 → 0 |
| `t_mara_09` | FLAVOUR | TunnelScene, 2 s after the side-room scene | Under the facility there is an old mine. They came up through it. All of them. | **cut** | 1 → 0 |
| `r_mara_06` | STORY | ReactorScene start (+1.4 s) | Dad. You came. | kept | 1 → 1 |
| `r_mara_boss` | FLAVOUR | ReactorScene `#startBoss` (+5.5 s, or +1.5 s on a retry) | It's blind, Dad. It hunts by sound. The crystals on its chest and back, hit the crystals! | **cut** | 1 → 0 |
| `b_mara_01` | STORY | StoryDirector `story:boss_intro` (boss:intro) | It's the Listener. It hears everything — don't let it hear you. | kept | 1 → 1 |
| `n_boss_crystal_01` | FLAVOUR | Boss.js first crystal exposed | The crystals glow when they’re exposed — now! | **cut** | 0 → 0 |
| `n_boss_crystal_02` | FLAVOUR | Boss.js crystal exposed again (30 s cooldown) | It's open, Dad! Hit the glowing one! | **cut** | 0 → 0 |
| `n_boss_crystal_03` | HELP | Boss.js shot a covered crystal (14 s cooldown) + Tutorial `glow` tip | It's covering them. Wait for the glow. | boss: once, if the player shoots a covered crystal / gets the tip | 0 → 0 |
| `n_boss_crystal_last` | FLAVOUR | Boss.js two crystals broken | One more crystal. Just one more, Dad! | **cut** | 1 → 0 |
| `b_mara_02` | STORY | StoryDirector `story:boss_phase2` (boss:phase 2) | One crystal's gone, it's hurting! Keep moving, Dad — the next one! | kept | 1 → 1 |
| `b_mara_03` | FLAVOUR | StoryDirector `story:boss_dead` — beat removed | It's quiet... for the first time in years. I can feel them breathing, Dad. | **cut** | 1 → 0 |
| `r_mara_07` | STORY | ReactorScene `#bossDown` (+1.2 s, after r_elias_boss) | Tune the three nodes. Then you'll have to choose. | kept | 1 → 1 |
| `r_mara_08` | STORY | ReactorScene: walk within 5.5 m of her hologram at the choice | If you stabilise it, the world hears itself again — but I stay inside. If you free us... something else wakes up. | kept, **shortened** to “If you stabilise it, the world hears itself again — but I stay inside.” | 1 → 1 |
| `n_cs_heart_mara` | STORY | Cutscene HEART | Don't pull the wires, Dad. I'm holding them. All of them. | kept | 0 → 0 |
| `n_cs_choice_mara_1` | STORY | Cutscene CHOICE | Kessler fed it people so it would sleep. I'm the lullaby now, Dad. | kept | 0 → 0 |
| `n_cs_choice_mara_2` | STORY | Cutscene CHOICE | Stabilise it and the world is safe, but I stay. Free us, and it wakes. Your choice. | kept | 0 → 0 |
| `endA_mara` | STORY | Cutscene ENDING_A | You did it, Dad. I can hear the world again. | kept | 1 → 1 |
| `endB_mara` | STORY | Cutscene ENDING_B | You gave us back our voices. Now let the world speak. | kept | 0 → 0 |
| `n_tip_crouch` | HELP | Tutorial `crouch` tip (an Echo near after the first fight) | They're blind, Dad. Stay low and they can't find you. | key prompt only; voiced once after 2 fails | 1 → 0 |
| `n_hide_01` | HELP | Tutorial `hide` tip (a hiding spot + an Echo near) | They can't see you, Dad. They hear you. Hide. | key prompt only; voiced once after 2 fails | 1 → 0 |
| `n_freq_lure` | HELP | Tutorial `lure` tip (an ammo crate in reach) | Throw a frequency away from you, Dad. They follow the sound. | key prompt only; voiced once after 2 fails | 1 → 0 |
| `n_freq_stun` | HELP | Tutorial `stun` tip (facility, an Echo near) | Hit them with a burst on their own frequency. It stuns them. | key prompt only; voiced once after 2 fails | 1 → 1 |
| `n_freq_jam` | HELP | Tutorial `jam` tip (boss: near a node console or 30 s in) | Jam the signal and they're deaf for a few seconds. Use it. | key prompt only; voiced once after 2 fails | 0 → 0 |
| `n_hide_02` | FLAVOUR | Hiding.js: an Echo close while hidden (40 s cooldown) | Stay still… it’s right there. | **cut** | 0 → 0 |
| `n_hide_03` | FLAVOUR | Hiding.js: holding breath while an Echo passes | Breathe slow. It's moving on. | **cut** | 0 → 0 |
| `n_hide_04` | FLAVOUR | Hiding.js: the Echo has gone (60 s cooldown) | It's gone. Go, Dad, now. | gated: 45 s gap, not while hiding / hunted | 0 → 0 |
| `n_noise_03` | FLAVOUR | NoiseSystem: loud noise heard by an Echo (35 s cooldown, random of 3) | Dad, you're too loud! They're turning toward you. | gated: 45 s gap, not while hiding / hunted | 0 → 0 |
| `n_qte_03` | FLAVOUR | QTE.js: a grab lasting over 1.1 s | Push it off, Dad! Fight it! | **cut** | 0 → 0 |
| `n_hook_mara` | FLAVOUR | not called (C2 cold open) | DAD! | **cut** | 0 → 0 |
| `n_cs_open_mara` | STORY | not called (C2 OPENING) | Dad, it's me. I found Kessler's station. The people are still down there. I'm going in. Don't come after me. | kept | 0 → 0 |
| `fa_mara_05` | FLAVOUR | not called | Something guards the lift. It can't see you. Don't run. | **cut** | 0 → 0 |
| `f_mara_lock` | FLAVOUR | not called | They felt that, Dad. The lock is part of the network. Here they come! | **cut** | 0 → 0 |
| `(text) ...Dad?... [static]` | FLAVOUR | ForestScene hood radio fragments before the pickup (text only, no voice) | ...Dad?... [static] | gated: 45 s gap, not while hiding / hunted | 0 → 1 |

## Elias cuts

- `st_wake`: My head... the car. What happened out here?
- `st_hatch`: A cellar hatch under the cabin. Of course the way is down.
- `st_facility`: Emergency lights. Whoever worked here left in a hurry.
- `st_reactor`: Three nodes. Three numbers. I remember every one.
- `st_tunnel`: Old mine shafts. They dug straight down to it.
- `n4_stone_elias`: Eighty-eight point six. Painted fresh. Somebody wanted this found.
- `n4_relay_elias`: The ranger's relay. There's still a signal in it.
- `n_hide_elias`: Not a sound. Not one.
- `n_qte_win`: Not today.
