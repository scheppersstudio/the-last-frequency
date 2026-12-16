# THE LAST FREQUENCY — GAME_DESIGN.md

> **Note for judges:** this design document was written by our team before the event as a pre-written prompt (allowed under Rulebook 11.2). All code and assets were made after the theme reveal on 16 Dec 2026, 09:30. The "Hackathon build scope" section below was added on 16 Dec and **overrides the full design where they differ**.

# HACKATHON BUILD SCOPE (16–17 Dec 2026)

Theme: **Save the World**. Team: Siam University students (2 people).
Deadline: submit 17 Dec 15:00 (team target 12:00).

## What we actually build
- **3 small scenes**, joined by fade transitions (not one open world, no streaming):
  1. **Dead Forest**: one ~80 m path. Crashed car (start) → radio on the hood switches on within ~10 s → scanner reveals a blue signal trail → comm tower + station cabin → first Echo near the tower → hatch in the cabin floor.
  2. **Forgotten Facility**: stairwell → main corridor (red emergency light) with 3 rooms: **Generator room** (frequency puzzle 1 → power on), **Lab** (Project Lullaby records, one Lost memory figure, access card), **Security door → Containment hall** (the Listener) → elevator down.
  3. **Heart of the Signal**: one circular reactor room. Tune 3 nodes while Echoes spawn (finale) → Mara's hologram → final choice → Ending A or B → credits.
- The **9 mission names** stay as HUD objective titles, in order.
- **Target length:** 8–12 minutes.
- **The 60-second test:** from New Game, the radio speaks in ≤10 s, the scanner is used in ≤30 s, and the first Echo appears in ≤60 s. (The required gameplay video is 60 s, uncut, starting at the menu.)

## MUST
- Menu (New Game / Settings / Credits), pause, game over + restart from checkpoint, settings (volume, mouse sensitivity, quality).
- First-person controller (Rapier): WASD, mouse, Shift sprint, Space jump, E interact, F flashlight.
- Radio scanner (R): blue overlay, reveals hidden objects and trails, interference sound that grows as Echoes get close.
- Frequency-match puzzle (match a waveform on a terminal), used twice: generator and reactor.
- Signal emitter (left mouse): energy charges, cooldown, recharge pickups. Health, damage vignette, screen shake.
- Echo AI: patrol → detect → chase → attack → stunned → dissolve into static. One Listener encounter (hears sprinting, more health).
- HUD objectives, subtitles that always name the speaker (`MARA:`, `ELIAS:`, `UNKNOWN:`), 4–5 readable documents, Mara's transmissions, final choice, two endings.
- Audio: ambience, SFX, music, voice lines.
- 30+ FPS on Intel Iris Xe in Chrome/Edge. Cross-browser. No console errors.

## NICE
- 1–2 Lost memory figures (hologram shader). Weapon sway and head bob. Scanner shows Echoes through walls. Memory fragments change the ending text.

## CUT
- Inventory grid (the access card is a simple pickup + toast). Continue/save. Exit button. First-person arms (the radio and emitter float in view). Large open forest. Streaming level sections.

## Content rules
- **No blood or gore.** Hit Echoes glitch and dissolve into static. Creatures are unsettling, not graphic.
- Every subtitle and text line names who is speaking.

## Performance budget
- ≤10k triangles per character, a few k per prop, ≤150k on screen. Textures ≤1024. One shadow-casting moonlight + the flashlight. Fog and darkness carry the atmosphere.

## Tech
JavaScript (ES modules), three.js, Vite, Rapier 3D (`@dimforge/rapier3d-compat`), postprocessing, Howler.js / Web Audio, GLB assets. No game engines or visual editors. Built and published as an itch.io browser game.

## UI direction
Match the team's mockup board: cinematic dark UI, thin white/blue sans-serif type (Rajdhani), objective box top-right, health + energy bars top-left, ammo bottom-right, blue holographic scanner overlay with a waveform, a red/blue final-choice screen.

---

# FULL DESIGN (pre-written)
### Complete Game Design Document

**Tagline:** The world is going silent. Something is calling.

**Genre:** First-person action-adventure / psychological horror / mystery  
**Camera:** First-person 3D  
**Visual Direction:** Realistic, cinematic, atmospheric  
**Target Playtime:** 10–15 minutes  
**Platform:** Desktop web browser  
**Programming:** JavaScript  
**3D Rendering:** Three.js  
**Physics:** Rapier 3D  
**Team:** 2 people

---

# 1. THE GAME VISION

THE LAST FREQUENCY is a first-person horror adventure set in a world where communication systems have collapsed after a mysterious signal appeared across the planet.

The player explores abandoned locations, discovers hidden messages, fights distorted creatures, solves environmental puzzles and uncovers a disturbing experiment.

The central gameplay mechanic is a radio frequency scanner that allows the player to detect things that cannot normally be seen or heard.

The game combines:
- Cinematic environmental exploration.
- Fast and responsive combat.
- Radio-based investigation.
- Environmental puzzles.
- Psychological horror.
- A mystery with an emotional conclusion.

The player should constantly feel that something is wrong with the world.

Not every creature is an enemy. Not every voice is trustworthy. And not everything that looks human is still human.

The experience should begin with curiosity, become increasingly frightening, and end with an emotional revelation that makes the player reconsider everything they encountered.

# 2. THE STORY

## The Year 2049 — The Quiet

Humanity has become dependent on global communication networks.

One night, an unidentified radio signal appears across the world.

At first, it seems like a technical disturbance. Then communication networks begin failing. Emergency services lose contact. Electricity becomes unstable. Entire communities disappear.

People begin hearing familiar voices through disconnected radios, televisions and telephones.

Some report hearing dead relatives.

Others see strange human-shaped figures standing in abandoned streets and forests.

Animals become unusually aggressive or disappear completely.

The world begins losing contact with itself.

Humanity names the disaster:

**THE QUIET.**

Nobody knows where the signal originated.

Nobody knows why people are disappearing.

And nobody knows what is speaking through the radio.

## The Main Character — Elias Vale

Elias Vale is a former emergency communications engineer.

Before the disaster, he worked with radio transmission and emergency communication infrastructure.

He lost his daughter during the first days of The Quiet.

Her disappearance destroyed his life. He eventually stopped trying to contact anyone and isolated himself from the remaining population.

He believes Mara is dead.

One night, an old radio turns on by itself.

A familiar voice comes through the static.

> "Dad... if you can hear me, please don't shut it down. They're not what you think they are."

Elias immediately recognizes the voice.

It belongs to his daughter, Mara.

The radio transmits coordinates leading to an abandoned communications station.

Elias decides to investigate.

# 3. THE CENTRAL MYSTERY — PROJECT LULLABY

Following the coordinates, Elias discovers an abandoned communications station connected to an underground research facility.

Inside, he finds evidence of a classified experiment called PROJECT LULLABY.

Years earlier, scientists discovered an unidentified signal beneath the Earth's surface.

It was not ordinary radio communication. It appeared to interact with human consciousness.

Scientists developed a global frequency network to contain and control the phenomenon.

However, the system required human consciousness to maintain the connection.

Thousands of people became trapped inside the network.

The creatures seen during The Quiet are distorted human consciousnesses trapped between the physical world and the signal.

The system is now unstable.

Mara discovered the truth and connected herself to the network to prevent it from collapsing.

She has been trapped inside the system, trying to communicate with her father.

Elias eventually learns that shutting down the system could release the trapped consciousnesses, but it could also unleash the unknown entity beneath the Earth.

He must decide what to do.

The central mystery throughout the game is:

**Is Elias really saving his daughter, or is something using her voice to reach him?**

# 4. THE SIGNATURE GAMEPLAY MECHANIC — THE RADIO

The radio is the most important gameplay identity of THE LAST FREQUENCY.

It is not simply an item used to receive dialogue.

It is a functional investigation tool that changes how the player experiences the environment.

The player has three main radio functions.

### A. Signal Scanning

When activated, the scanner reveals information hidden from normal vision.

Examples:
- Hidden messages.
- Signal trails.
- Invisible objects.
- Frequency-sensitive machinery.
- Memories trapped in the environment.

### B. Enemy Detection

The scanner detects nearby hostile creatures.

Enemies create interference that becomes stronger as they approach.

The player can use the radio to understand where danger is coming from.

### C. Frequency Interaction

Certain doors, generators and control panels require specific frequencies.

The player must discover or match the correct signal to activate them.

### Scanner Visual Effects

When the scanner is activated:
- The screen develops subtle signal distortion.
- Blue-white signal patterns appear.
- Hidden objects become visible.
- Nearby signals produce interference.
- Radio transmissions become clearer.
- The normal ambient sound becomes quieter.

The scanner should feel like the player is temporarily seeing another layer of reality.

# 5. PLAYER GAMEPLAY AND COMBAT

The player uses two separate devices.

**Radio scanner:** Investigation, detection and environmental interaction.

**Signal emitter:** Combat weapon.

The signal emitter is a prototype weapon developed from the same technology used in Project Lullaby.

It fires concentrated energy pulses that disrupt hostile consciousnesses.

### Weapon Features

- Energy pulse attacks.
- Limited energy charges.
- Firing cooldown.
- Enemy hit detection.
- Impact effects.
- Enemy reactions.
- Recharge pickups.

The weapon should feel powerful but not unlimited.

### Player Systems

- Health.
- Damage feedback.
- Movement.
- Sprinting.
- Jumping.
- Flashlight.
- Interaction.
- Weapon energy.

### Controls

| Input | Action |
|---|---|
| WASD | Movement |
| Mouse | Camera control |
| Shift | Sprint |
| Space | Jump |
| E | Interact |
| F | Flashlight |
| R | Radio scanner |
| Left mouse button | Fire signal emitter |

# 6. ENEMIES AND CHARACTERS

## The Echo

The main hostile creature.

The Echo was once a human consciousness trapped inside the frequency network.

Its physical appearance has become distorted.

It patrols abandoned areas and reacts to the player's presence.

Behaviour:
- Patrol.
- Detect player.
- Chase.
- Attack.
- Receive damage.
- Become stunned.
- Disappear when defeated.

The Echo should be frightening because it still resembles something human.

## The Listener

A larger and more dangerous creature.

It guards important areas inside the facility.

Unlike the Echo, it is designed to create a more difficult encounter.

Behaviour:
- Guards an area.
- Detects player movement and sound.
- Pursues the player.
- Attacks with greater strength.
- Has more health.
- Requires more careful combat.

The Listener should be a memorable encounter rather than an ordinary enemy.

## The Lost

Not every distorted human is hostile.

The Lost are fragments of human memories trapped inside the signal.

Some appear as faint human figures.

They communicate through incomplete sentences, visual memories and fragmented recordings.

They provide important information about the experiment.

The player should slowly realize that many of the things they feared were once ordinary people.

## Mara Vale

Mara is Elias's daughter.

Her voice guides the player throughout the game.

At first, her messages are incomplete and distorted.

As Elias approaches the central system, her communications become clearer.

Her character is the emotional foundation of the story.

# 7. THE THREE GAME AREAS

The game takes place across three connected environments.

These are sections of one experience, not three enormous independent open worlds.

## AREA 1 — THE DEAD FOREST

**Atmosphere:** Dark, mysterious, isolated and silent.

Elias arrives at the coordinates transmitted by Mara.

The forest contains:
- Dead and abandoned trees.
- Thick fog.
- Abandoned vehicles.
- Broken communication equipment.
- An abandoned communications station.
- Damaged power systems.
- A hidden underground entrance.

Gameplay:
1. Explore the forest.
2. Discover the old radio.
3. Receive Mara's first transmission.
4. Learn the scanner mechanic.
5. Find hidden signal traces.
6. Encounter the first Echo.
7. Reach the underground facility entrance.

The forest introduces the player to the game's world and mechanics.

## AREA 2 — THE FORGOTTEN FACILITY

**Atmosphere:** Industrial, disturbing and abandoned.

The underground facility contains laboratories, research rooms, security corridors and power systems.

Environment:
- Concrete corridors.
- Metal doors.
- Emergency red lighting.
- Damaged laboratory equipment.
- Abandoned computer terminals.
- Research documents.
- Electrical machinery.
- Containment chambers.

Gameplay:
1. Explore the facility.
2. Restore electricity.
3. Find an access card.
4. Solve frequency puzzles.
5. Discover research records.
6. Fight Echo creatures.
7. Encounter the Listener.
8. Discover Project Lullaby.
9. Learn the truth about the creatures.

This area changes the player's understanding of the story.

## AREA 3 — THE HEART OF THE SIGNAL

**Atmosphere:** Massive, mysterious, technological and frightening.

Elias reaches the central reactor.

The environment should look completely different from the previous areas.

Visual features:
- A massive glowing energy core.
- Suspended machinery.
- Large industrial structures.
- Blue-white energy effects.
- Deep red warning lights.
- Dark metallic architecture.
- Holographic memory fragments.
- Electrical energy moving through the environment.

Gameplay:
1. Reach the reactor.
2. Activate the central control system.
3. Receive Mara's final transmission.
4. Discover what happened to her.
5. Make the final decision.

This is the emotional climax of the game.

# 8. MISSION PROGRESSION

The game follows nine mission stages.

1. THE CALL — Discover the radio.
2. DEAD AIR — Follow the signal.
3. THE FIRST ECHO — Survive the first attack.
4. BELOW ZERO — Enter the underground facility.
5. PROJECT LULLABY — Discover the experiment.
6. THE LOST — Understand the creatures.
7. HER VOICE — Find evidence of Mara.
8. THE HEART — Reach the reactor.
9. THE LAST FREQUENCY — Decide humanity's future.

Objectives should appear clearly on the HUD.

The player should always understand what they need to do next without being forced to follow a long tutorial.

# 9. THE TWO ENDINGS

The game has two possible endings.

## ENDING A — THE SILENCE ENDS

Elias restores the original frequency.

The containment system stabilizes.

The creatures disappear.

The signal becomes peaceful, and the world begins recovering.

Mara remains connected to the system.

Before the radio goes silent, she says:

> "You did it, Dad. I can hear the world again."

Elias has saved humanity, but he cannot bring his daughter home.

The radio goes silent.

## ENDING B — THE WORLD REMEMBERS

Elias retunes the frequency.

The trapped consciousnesses are released.

Mara appears one last time.

However, something enormous begins awakening beneath the Earth.

Mara says:

> "You gave us back our voices. Now let the world speak."

The screen fades.

The ending is ambiguous.

Neither ending is completely good or evil.

The player should leave wondering whether Elias made the right decision.

Memory fragments collected during exploration can influence how the final decision is presented, without introducing a complicated morality system.

# 10. VISUAL ART DIRECTION

The game should have a realistic cinematic horror appearance.

It should not look cartoonish, low-poly or like a generic sci-fi shooter.

### Overall visual identity

- Realistic 3D environments.
- Detailed environmental props.
- Atmospheric fog.
- Strong lighting contrast.
- Dark and restrained colour palette.
- Carefully placed blue-white signal effects.
- Industrial materials.
- Subtle visual distortion.
- Cinematic environmental composition.

### Colour direction

**The Dead Forest**
- Dark blue.
- Grey.
- Black.
- Muted green.
- Cold moonlight.

**The Forgotten Facility**
- Industrial grey.
- Black.
- Rust.
- Emergency red.
- Cold white lighting.

**The Heart of the Signal**
- Deep black.
- Dark red.
- Electric blue.
- White energy.
- High-contrast lighting.

The world should feel realistic, abandoned and dangerous.

# 11. 3D ASSET CREATION

The 3D assets will be produced by our team using AI-assisted asset generation and asset preparation.

AI-generated assets must be inspected and optimized before being used in the game.

### Priority assets

**Forest**
- Trees.
- Dead trees.
- Rocks.
- Vegetation.
- Abandoned cars.
- Communication tower.
- Abandoned station.
- Radio equipment.

**Player and equipment**
- Elias's first-person hands if feasible.
- Handheld radio.
- Signal emitter.
- Flashlight.

**Enemies**
- Echo.
- Listener.
- Lost memory figure.

**Facility**
- Laboratory equipment.
- Industrial doors.
- Computer terminals.
- Electrical generators.
- Metal corridors.
- Containment chambers.
- Warning signs.
- Research props.

**Reactor**
- Large central energy core.
- Suspended machinery.
- Industrial platforms.
- Control panels.
- Energy structures.

### Asset requirements

- Export models in GLB/glTF format where suitable.
- Consistent scale and orientation.
- Optimized polygon counts.
- Optimized texture sizes.
- Compatible materials.
- Suitable collision geometry.
- Animation compatibility for moving characters.
- Recorded asset source and license.

Do not generate unnecessary assets. Prioritize assets that appear in the actual playable experience.

# 12. AUDIO DESIGN

Sound is essential to the atmosphere.

The player should frequently hear things before understanding what they are.

### Environmental sound
- Wind in the forest.
- Distant metallic noises.
- Electrical interference.
- Abandoned machinery.
- Footsteps.
- Distant creature sounds.

### Radio sound
- Static.
- Signal tuning.
- Distorted human voices.
- Frequency interference.
- Hidden transmissions.
- Mara's voice.

### Combat sound
- Signal weapon firing.
- Enemy attacks.
- Enemy damage.
- Creature disappearance.
- Energy recharge.

### Music

Music should be used carefully.

The forest should be mostly quiet.

The facility should have low industrial ambience.

The reactor should have a stronger emotional and atmospheric musical identity.

Silence is an intentional part of the sound design.

# 13. USER INTERFACE

The interface should be minimal and cinematic.

### Main menu

THE LAST FREQUENCY

- New Game.
- Continue, if implemented.
- Settings.
- Credits.
- Exit.

### In-game HUD

- Player health.
- Weapon energy.
- Crosshair.
- Interaction prompts.
- Current objective.
- Radio scanner indicator.

Avoid filling the screen with unnecessary information.

The player should feel immersed in the environment.

### Other screens

- Pause menu.
- Restart option.
- Game-over screen.
- Final choice screen.
- Ending presentation.

# 14. TECHNICAL DEVELOPMENT

The game will be built directly for the browser.

### Technology

- JavaScript ES Modules.
- Three.js.
- Vite.
- Rapier 3D.
- HTML and CSS.
- Web Audio API.
- GLB/glTF assets.
- Git and GitHub.

No prohibited full game engines or visual editors will be used.

### Architecture

The game should have a central update loop and separated systems.

Core systems:
- Game initialization.
- Scene management.
- Asset loading.
- Input management.
- Player controller.
- Player health.
- Weapon system.
- Interaction system.
- Frequency scanner.
- Combat system.
- Enemy AI.
- Objective system.
- Story manager.
- Dialogue manager.
- Ending manager.
- Audio manager.

Each system should have a clear responsibility.

The environment, story and gameplay systems should communicate through controlled game events rather than duplicating logic.

# 15. PERFORMANCE TARGET

The target is a smooth experience on mid-range laptops.

Performance decisions:
- Optimize 3D models.
- Use compressed textures where possible.
- Avoid unnecessary real-time lights.
- Limit dynamic shadows.
- Use fog and lighting to create atmosphere efficiently.
- Reuse repeated environment assets.
- Use efficient collision geometry.
- Load and unload environment sections when appropriate.
- Test on lower-performance hardware.

The visual quality should come from good composition, lighting, materials and sound rather than simply increasing polygon counts.

# 16. TEAM RESPONSIBILITIES

## Team Member 1 — Game Director and Lead Programmer

Responsible for:
- Game architecture.
- JavaScript implementation.
- Three.js.
- Player movement.
- Combat.
- Radio scanner.
- Enemy systems.
- Game integration.
- GitHub and technical documentation.

## Team Member 2 — 3D Artist and Narrative / Gameplay Designer

Responsible for:
- AI-assisted 3D asset creation.
- Environment assets.
- Asset optimization.
- Forest and facility assembly support.
- Story implementation and dialogue.
- Sound and atmosphere.
- Asset documentation.
- Playtesting and feedback.

Both members participate in design decisions, testing and final integration.

# 17. DEVELOPMENT PRIORITIES

The game must be completed in a limited competition window.

The priority is a complete and polished playable experience, not a large unfinished game.

### Priority 1 — Foundation
- Create the official repository.
- Set up JavaScript and Vite.
- Set up Three.js.
- Initialize the game scene.
- Implement basic lighting.

### Priority 2 — Player
- First-person camera.
- Movement.
- Collision.
- Sprint.
- Interaction.
- Flashlight.

### Priority 3 — Forest
- Forest environment.
- Communications station.
- Radio receiver.
- Fog and lighting.
- First transmission.

### Priority 4 — Signature gameplay
- Radio scanner.
- Signal detection.
- Hidden objects.
- First Echo encounter.
- Signal weapon.

### Priority 5 — Facility
- Facility environment.
- Generator puzzle.
- Access card.
- Enemy encounter.
- Project Lullaby discovery.

### Priority 6 — Ending
- Reactor environment.
- Mara's final transmission.
- Final decision.
- Ending presentation.

### Priority 7 — Submission
- Main menu.
- Pause and restart.
- Audio.
- Testing.
- Browser optimization.
- Documentation.
- itch.io browser build.
- Uncut gameplay video.

If time becomes extremely limited, cut optional content before cutting essential gameplay, testing or the ending.

# 18. THE PLAYER EXPERIENCE WE WANT

The game should start quietly.

The player walks through a forest, unsure why they are there.

A radio suddenly activates.

A familiar voice speaks.

The player follows the signal.

Something watches from the trees.

The radio reveals something that should not be there.

The player enters the underground facility and discovers that the monsters are connected to a human experiment.

The deeper the player goes, the more the truth becomes personal.

Eventually, Elias finds his daughter.

But saving her may mean destroying everything the scientists built to protect humanity.

The player makes the final decision.

The game ends.

The radio becomes silent.

**THE LAST FREQUENCY.**

---

# FINAL CREATIVE DIRECTION

We are not trying to make a large open-world game.

We are trying to create a compact, cinematic, first-person horror adventure with a distinctive mechanic and an emotional story.

The most important elements are:

1. A believable and atmospheric 3D world.
2. A unique radio frequency mechanic.
3. Responsive first-person controls.
4. Memorable enemy encounters.
5. A mystery that unfolds through gameplay.
6. An emotional connection between Elias and Mara.
7. A final decision that gives the experience meaning.

Every asset, sound, interaction and environment should support these seven priorities.

**The player should remember the voice on the radio long after the game ends.**