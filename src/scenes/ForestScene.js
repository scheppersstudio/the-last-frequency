import * as THREE from 'three';
import { BaseScene } from './BaseScene.js';
import { events } from '../core/EventBus.js';
import { addRim } from '../core/rim.js';
import { SIZES } from '../core/normalize.js';
import { Echo } from '../enemies/Echo.js';
import { FOREST_MARKINGS } from '../data/signals.js';
import { buildCar, buildCabin, buildMist, mergeStatic, fitGLB, buildCellarHatch, buildSupplyCase, buildRechargeCell } from './forest/props.js';
import { plankTextures, glowTexture, footprintTexture, markingTexture, mistTexture, barkTextures } from './forest/textures.js';
import { InstancedLOD } from './forest/lod.js';
import { HoodRadio } from './forest/hoodRadio.js';
import { buildRelayStation } from './forest/relay.js';
import { WIND, buildBranches, buildTowerFog, puffTexture } from './forest/dressing.js';
import { pathX, heightAt, roadDist, clearingMask, ROAD_HALF, CORRIDOR, CLEARING, Z_START, POI } from '../world/forest/layout.js';
import { ForestSky } from '../world/forest/sky.js';
import { buildTerrain, buildRoad } from '../world/forest/terrain.js';
import { ForestTrees, SHADOW_LAYER } from '../world/forest/trees.js';
import { placeTrees, sightline } from '../world/forest/scatter.js';
import { buildVegetation, dropOnTerrain } from '../world/forest/vegetation.js';
import { commTower, thinFog, bakeColors, buildRoadblock, buildBackpack, buildStumpRadio, buildRoadSign, buildFence, trimGround, mergeGLB } from '../world/forest/props.js';
import { ForestParticles } from '../world/forest/particles.js';
import { HatchLock } from './HatchLock.js';
import { GlowBatch } from './forest/glows.js';
import { mergeByMaterial } from '../core/DrawBudget.js';
import { buildMoonShafts, buildHazeWall } from './forest/moonShafts.js';
import { buildRocks } from './forest/rocks.js';
import { weatherCar, litWindowTexture } from './forest/weathering.js';
import { addSpill } from '../player/Flashlight.js';
import { ColdOpen } from './forest/coldOpen.js';
import { crumple, dressWreck } from './forest/crash.js';
import { playEyesOpen } from './forest/eyesOpen.js';
import { TrailRelay } from './forest/trailRelay.js';

// N1: the cutscene player (Dilshan laptop) may not exist yet: feature-detect it, never import it directly
const CUTSCENE_MODULE = import.meta.glob('../systems/Cutscene.js');
const FIRST_ECHO_DELAY = [2, 3]; // s after the emitter pickup (F1: gun → fight, no dead time)
const FIRST_ECHO_DIST = 7.5; // m: in view and in range the moment it claws out
const FIRST_ECHO_SPEED = 1.9; // m/s chase (normal Echo 3.5): a slow first approach

export { pathX };

const PATH_START = 10; // road runs from +z to -z
const DOOR_Z = -66; // cabin door (end of the road)
const CABIN_Z = DOOR_Z - 2.2; // cabin centre
const TOWER_Z = -58;
const TOWER_H = 35;
const ECHO_TRIGGER_Z = -42; // first Echo trigger (≈16 m before the tower)
const RADIO_DELAY = 3; // seconds after New Game before the radio switches on
const CABIN_X = pathX(DOOR_Z) - 0.9; // door (offset +0.9 in the cabin) lines up with the road
const TOWER_X = pathX(TOWER_Z) - 7.5;
const ECHO_POS = new THREE.Vector3(TOWER_X + 2.2, 0, TOWER_Z - 3);
const CASE_Z = POI.supplyCase.z; // ≈12 s of walking from the car
const CELLAR_POS = new THREE.Vector3(CABIN_X + 4.1, 0, CABIN_Z + 1.4); // beside the cabin
const MOON_ELEVATION = THREE.MathUtils.degToRad(19); // drawn moon: low, behind the tower from the spawn
const CAR_SPEC = { length: 5.3 }; // car_cadillac: 1953 sedan
const CABIN_SPEC = { width: 5 };
const WINDOW = { x: -0.92, y: 2.1, w: 0.95, h: 1.05 }; // cabin_wood front window (centre from the cabin origin)
const FAR_CULL2 = 46 * 46;
const CELL_SPOTS = [new THREE.Vector3(pathX(-37) + 0.5, 0, -37), new THREE.Vector3(pathX(-55) - 0.9, 0, -55)]; // small props past 46 m are fully fogged (exp2 0.03 → <3 %): not drawn

/**
 * Scene 1 — THE DEAD FOREST. A narrow old asphalt road from the crashed car to the cabin and
 * comm tower, walled in by dense conifers and fog. Opening beats (60-second rule):
 *  0 s fade in beside the crashed car · 3 s radio on the hood crackles (MARA) · E picks it
 *  up (ELIAS, MARA: "Press R") · R scanner reveals the trail + 2 markings (UNKNOWN whisper)
 *  · supply case (~12 s walk) holds the signal emitter (ELIAS) · comm tower trigger →
 *  'echo_first_encounter' spawns the first Echo · when it dissolves MARA points to the
 *  cellar hatch beside the cabin · E on the hatch → facility.
 * getState()/start(state) let checkpoints restore any point of this.
 */
export class ForestScene extends BaseScene {
  constructor(game) {
    super(game);
    // Blue-grey moonlit fog: near trees read black, the midground blue-grey, the distance glows.
    // The shared starfield/HDRI dome is off (sky: false); the forest draws its own cloud sky.
    // moonDir is the shadow light: higher than the drawn moon so trunk shadows run along the road.
    this.env = {
      fogColor: 0x1b2638, fogDensity: 0.03, moonIntensity: 0.5, moonColor: 0xa9bfff,
      hemiIntensity: 0.85, hemiSky: 0x40547c, hemiGround: 0x07090c,
      moonDir: [0.18, 0.78, -0.6],
      rimStrength: 0.22, rimColor: 0x8fa6d6, exposure: 1.3,
      sky: false, hdri: true, envIntensity: 0.12,
    };
    this.surface = 'dirt';
    this.ambience = 'forest_ambience';
    this.rng = mulberry32(1337);
    this.clock = 0;
    this.stage = 'wait'; // radio: wait → crackle → pickedUp
    this.echoFired = false;
    this.echoState = 'none'; // none → active → defeated
    this.emitterTaken = false;
    this.offs = [];
    this.lods = [];
    this.farCull = [];
    this.headlight = { level: 0.5, target: 0.5, timer: 0 };
    this.stumpCrackle = 4;
  }

  async load() {
    const loader = this.game.loader;
    await document.fonts?.load?.('700 64px Rajdhani').catch(() => {});
    const [groundMat, roadMat, models] = await Promise.all([
      loader.pbrMaterial('forest_floor', { color: 0x4a4236, roughness: 0.95, metalness: 0 }, [1, 1]),
      loader.pbrMaterial('asphalt', { color: 0x3a3a3c, roughness: 0.9, metalness: 0 }, [1.7, 1.7]),
      this.#loadModels(),
      Echo.preload(loader),
      InstancedLOD.ready,
    ]);
    this.models = models;
    this.barkMat = await loader.pbrMaterial('bark', { color: 0xffffff, roughness: 0.95, metalness: 0 }, [2, 3]);
    this.rockMat = await loader.pbrMaterial('tunnel_rock', { color: 0x8a867e, roughness: 0.92, metalness: 0 }, [1, 1]);
    this.glows = new GlowBatch();
    this.root.add(this.glows.mesh);
    if (!this.barkMat.map) Object.assign(this.barkMat, barkTextures(this.rng), { bumpScale: 3 });

    // Car + spawn first: the moon is drawn behind the tower as seen from the spawn.
    this.#buildCar();
    const d = new THREE.Vector3(TOWER_X - this.spawn.position.x, 0, TOWER_Z - this.spawn.position.z).normalize();
    const moonDir = d.multiplyScalar(Math.cos(MOON_ELEVATION)).setY(Math.sin(MOON_ELEVATION));
    this.sky = new ForestSky({ moonDir, fogColor: this.env.fogColor });
    this.root.add(this.sky.mesh);
    this.skyEnv = this.sky.bakeEnvironment(this.game.renderer.renderer);
    this.carMaterials.forEach((m) => Object.assign(m, { envMap: this.skyEnv, envMapIntensity: this.models.carExt ? 0.18 : 0.4 }));

    const terrain = buildTerrain(groundMat, this.skyEnv);
    this.root.add(terrain);
    this.physics.addTrimesh(terrain);
    this.wall([240, 1, 240], [0, -2.5, -30]); // safety floor
    this.root.add(buildRoad(roadMat, this.skyEnv, Z_START + 22, DOOR_Z + 0.6));

    this.#buildCabin();
    this.#buildTower();
    this.#buildTrailRelay(); // before the scatter passes: trees keep clear of the lamps
    this.#buildProps();
    this.#buildGroundDetail();
    await this.#buildTrees();
    this.#buildRocks();
    this.#buildMarkings();
    this.#buildTrail();
    this.#buildMist();
    this.#buildCase();
    this.#buildCells();
    this.#buildDressing();
    this.#trimShadows();
    this.#buildBounds();
  }

  /** Free Sketchfab models first (CREDITS.md), the older Tripo GLBs / procedural props as fallback. */
  async #loadModels() {
    const l = this.game.loader;
    const pick = async (...files) => {
      for (const f of files) {
        const g = await l.tryGLB(`assets/models/${f}.glb`);
        if (g) return { gltf: g, file: f };
      }
      return null;
    };
    const [car, cabin, tower, stump, fallen, crate] = await Promise.all([
      pick('car_cadillac', 'car'), pick('cabin_wood', 'cabin'), pick('tower'), pick('stump_01'), pick('fallen_spruce'),
      pick('military_crate'),
    ]);
    return {
      car: car?.gltf, carExt: car?.file === 'car_cadillac', cabin: cabin?.gltf, cabinExt: cabin?.file === 'cabin_wood',
      tower: tower?.gltf, stump: stump?.gltf, fallen: fallen?.gltf,
      crate: crate?.gltf,
    };
  }

  /** state: null for a new game, or a checkpoint from getState(). */
  start(state) {
    const g = this.game;
    // Forest-only shadow look: soft, lighter moon shadows; shadow-only tree cards on their own layer.
    const sh = g.environment.moonLight.shadow;
    this.prevShadow = { radius: sh.radius, intensity: sh.intensity, normalBias: sh.normalBias };
    Object.assign(sh, { radius: 4, intensity: 0.58, normalBias: 0.05 });
    sh.camera.layers.enable(SHADOW_LAYER);

    g.viewModel.setHidden(true);
    g.scanner.unlocked = false;
    g.weapon.lock();
    g.viewModel.equip('radio', true);
    g.viewModel.holdRadio('call', false);
    g.scanner.setGuide(() => this.#guidePoint());
    // Auto-dim probe for the flashlight: physics ray that ignores the player capsule.
    g.flashlight.probe = (o, d, max) => (g.physics && g.player.collider ? g.physics.castRay(o, d, max, g.player.collider)?.distance ?? null : null);
    this.offs.push(
      events.on('dialogue:line', (l) => l.id === 'f_mara_01' && g.mark('radio_line')),
      events.on('scanner:toggle', ({ active }) => active && this.#onScannerUsed()),
      events.on('echo_first_encounter', ({ position }) => this.#spawnEcho(position)),
      events.on('enemy:dissolved', ({ enemy }) => enemy === this.echo && this.#afterEcho()),
      // N1 cold open: NEW GAME from the menu (tests: ?smoke&coldopen)
      events.on('game:new', () => this.#prepareColdOpen()),
      events.on('weapon:pulse', () => this.shootHint && this.#clearShootHint()),
    );
    if (!state) {
      g.objectives.set('the-call', 'Find the source of the signal', 'THE CALL');
      if (g.smoke && new URLSearchParams(location.search).has('coldopen')) this.#prepareColdOpen();
      else this.revealPending = true; // no cold open: reveal the emitter right away
      return;
    }
    // Restore from a checkpoint (objectives are restored by the CheckpointSystem).
    if (state.radio) this.#takeRadio(true);
    if (state.emitter) this.#takeEmitter(true);
    else this.revealPending = true;
    if (state.emitter && state.echo === 'none') this.echoAt = 3; // saved between pickup and the first Echo
    this.scannerUsed = !!state.scannerUsed;
    state.cells?.forEach((taken, i) => taken && this.#takeCell(this.cells[i], true));
    for (const m of this.markings) m.found = state.markings?.includes(m.id) ?? false;
    if (state.echo !== 'none') {
      this.echoFired = true;
      this.echoState = state.echo;
      if (state.echo === 'active') this.#spawnEcho(ECHO_POS);
    }
    if (state.echo === 'defeated') this.relay?.arm();
    if (state.relayOn) this.relay?.switchOn(true);
  }

  getState() {
    return {
      radio: this.stage === 'pickedUp',
      emitter: this.emitterTaken,
      scannerUsed: !!this.scannerUsed,
      cells: this.cells.map((c) => c.taken),
      markings: this.markings.filter((m) => m.found).map((m) => m.id),
      echo: this.echoState,
      relayOn: !!this.relay?.on,
    };
  }

  update(dt) {
    super.update(dt);
    const g = this.game;
    // N1 cold open: starts on the first playing frame after NEW GAME, owns the camera until done
    if (this.cold && !this.cold.started && g.state === 'playing' && !g.transitioning) {
      this.cold.started = true;
      this.cold.start();
    }
    this.wreck?.update(dt);
    this.relay?.update(dt);
    // the forest's own clock (radio at 3 s, first Echo timer) waits for the cold open and any cutscene
    const live = g.state === 'playing' && !g.transitioning && !g.cutscenes?.active;
    if (live) this.clock += dt;
    const t = this.time;
    if (this.revealPending && live) this.#revealEmitter();
    if (live && this.echoAt !== undefined && !this.echoFired && this.clock >= this.echoAt) this.#triggerEcho(this.#firstEchoPoint());

    // Opening: the radio switches on 3 s after New Game, crackles until picked up.
    // Before the pickup only static and a broken "...Dad?..." come from the hood (3D); her full
    // line plays through the held radio after E.
    if (this.stage === 'wait' && this.clock >= RADIO_DELAY) {
      this.stage = 'crackle';
      this.crackle = 1.2;
      this.nextCrackle = 4;
      this.nextFragment = 15;
      this.hoodAudio.startBed();
      this.hoodAudio.crackle(1.1, 0.4);
      this.#dadFragment(true);
    }
    if (this.stage === 'crackle') {
      this.nextCrackle -= live ? dt : 0;
      this.nextFragment -= live ? dt : 0;
      if (this.nextFragment <= 0) {
        this.nextFragment = 14 + Math.random() * 4;
        this.#dadFragment(false);
      } else if (this.nextCrackle <= 0) {
        this.nextCrackle = 3.5 + Math.random() * 3;
        this.crackle = 0.6;
        this.hoodAudio.crackle(0.5 + Math.random() * 0.4, 0.3);
      }
    }
    this.hoodAudio?.update(dt, live && this.stage === 'crackle');
    if (this.crackle > 0) this.crackle -= dt;
    const radioOn = this.stage === 'crackle';
    const flick = this.crackle > 0 ? (Math.random() > 0.45 ? 1 : 0.1) : 0.55 + Math.sin(t * 3) * 0.1;

    // Broken headlight: weak, stuttering, with short dropouts.
    const hl = this.headlight;
    hl.timer -= dt;
    if (hl.timer <= 0) {
      hl.timer = 0.04 + Math.random() * 0.22;
      hl.target = Math.random() < 0.16 ? 0.02 : 0.35 + Math.random() * 0.65;
    }
    hl.level += (hl.target - hl.level) * Math.min(1, dt * 30);
    if (this.headOverride != null) hl.level = this.headOverride; // N1 cold open: full beam
    this.headGlow.set(0.06 + hl.level * 0.3);
    this.headCore.set(0.15 + hl.level * 0.85);
    this.headBeam.material.uniforms.uLevel.value = hl.level;

    if (this.stage === 'pickedUp') {
      // The radio no longer needs its light: the same PointLight becomes the cabin lamp
      // (constant light count → no shader recompiles, no extra per-pixel cost).
      if (this.radioLight.parent !== this.root) {
        this.root.add(this.radioLight);
        this.radioLight.position.copy(this.windowLightPos);
        this.radioLight.color.set(0xffa860);
        this.radioLight.distance = 6;
      }
      const lamp = 0.92 + Math.sin(t * 7.3) * 0.04 + Math.sin(t * 17.1) * 0.03;
      this.radioLight.intensity = 2.2 * lamp;
      this.windowGlow.material.color.setScalar(1.5 * lamp);
    } else {
      // Headlight spill on the hood, tinted amber (the radio screen) while it crackles.
      const r = radioOn ? 1.25 * flick + 0.35 : 0.25; // F1: the screen lights the hood even between bursts
      this.radioLight.intensity = 0.3 * hl.level + r;
      this.radioLight.color.copy(_warm).lerp(_screen, r / (r + 0.55 * hl.level + 1e-3));
      // N1 cold open: the same light throws the headlight glare onto the road
      const glare = this.headOverride != null;
      this.radioLight.distance = glare ? 11 : 3.5;
      if (glare) this.radioLight.intensity = 3 + 5 * hl.level;
    }
    // amber screen: slow pulse, stutters while it crackles; a small glow so it reads from the spawn
    const scr = 0.75 + Math.sin(t * 2.6) * 0.25;
    this.radioScreen.emissiveIntensity = radioOn ? (this.crackle > 0 ? 0.6 + 2.4 * flick : 1.4 + 1.2 * scr) : this.stage === 'pickedUp' ? 0 : 0.5;
    if (this.stage !== 'pickedUp') {
      this.radioGlow.set(radioOn ? (this.crackle > 0 ? 0.3 + 0.45 * flick : 0.28 + 0.22 * scr) : 0.1);
      this.radioDial.set(radioOn ? 0.55 + 0.35 * scr : 0.25);
      // TX LED: blinks with each crackle, a slow heartbeat otherwise
      this.radioTx.set(radioOn ? (this.crackle > 0 ? flick : (t % 1.6 < 0.12 ? 1 : 0.08)) : 0);
      // F1: the dial's bloom + the pool on the hood: green at rest, warmer (amber) as the static bursts
      const lit = radioOn ? (this.crackle > 0 ? 0.55 + 0.45 * flick : 0.6 + 0.2 * scr) : 0.15;
      this.radioDialHalo.set(0.45 * lit);
      if (this.radioPool) {
        this.radioPool.material.opacity = 0.42 * lit;
        this.radioPool.material.color.setRGB(0.55 + 0.45 * (this.crackle > 0 ? 1 : 0), 1.0, 0.45);
      }
    } else if (this.radioPool?.visible) {
      this.radioPool.visible = false;
      this.radioDialHalo.set(0);
    }

    // The radio on the stump: faint crackle and LED blink when the player is near.
    const sd = g.player.position.distanceTo(this.stumpRadioPos);
    this.stumpCrackle -= live ? dt : 0;
    if (this.stumpCrackle <= 0) {
      this.stumpCrackle = 4 + Math.random() * 4;
      if (sd < 9 && !g.dialogue.busy) {
        g.audio.staticBurst(0.5, 0.14 * (1 - sd / 9), 1800);
        this.stumpBlink = 0.5;
      }
    }
    this.stumpBlink = Math.max(0, (this.stumpBlink ?? 0) - dt);
    if (this.stumpLed) this.stumpLed.emissiveIntensity = this.stumpBlink > 0 ? (Math.random() > 0.4 ? 2.4 : 0.2) : 0.15 + (Math.sin(t * 2.1) > 0.92 ? 1.2 : 0);

    if (!this.echoFired && live && g.player.position.z < ECHO_TRIGGER_Z) this.#triggerEcho();

    // Crate: soft cool highlight while the emitter is within reach.
    if (this.caseMats) {
      const near = !this.emitterTaken && g.player.position.distanceTo(this.casePos) < 3.2 ? 1 : 0;
      this.caseHi += (near - this.caseHi) * Math.min(1, dt * 4);
      const k = this.caseHi * (0.07 + Math.sin(t * 3) * 0.03);
      for (const m of this.caseMats) m.emissiveIntensity = k;
    }
    // N1: the emitter pulses cold blue (light, glow, its own emissive) and a label floats above it
    if (!this.emitterTaken && this.caseLight) {
      const beat = Math.pow(0.5 + 0.5 * Math.sin(t * 4.2), 3); // ~0.7 Hz heartbeat-like pulse
      this.caseLight.intensity = 0.7 + beat * 1.3;
      if (this.caseBeam) {
        const near = THREE.MathUtils.clamp((g.player.position.distanceTo(this.casePos) - 2) / 6, 0.15, 1); // thin out up close
        this.caseBeam.material.opacity = (0.05 + beat * 0.11) * near;
      }
      this.caseGlow?.set(0.55 + beat * 0.45);
      for (const m of this.caseEmitterMats ?? []) m.emissiveIntensity = 0.6 + beat * 1.6;
      if (this.caseLabel) {
        const d = g.player.position.distanceTo(this.casePos);
        // fades in from 26 m, out again inside 3 m (the HUD prompt takes over)
        const o = THREE.MathUtils.clamp((26 - d) / 6, 0, 1) * THREE.MathUtils.clamp((d - 2.2) / 1.2, 0, 1) * (g.state === 'playing' ? 1 : 0);
        this.caseLabel.material.opacity = o * (0.8 + beat * 0.2);
        this.caseLabel.visible = o > 0.01;
        this.caseLabel.position.y = this.caseLabelY + Math.sin(t * 1.6) * 0.04;
      }
    }

    // Recharge cells: bob, spin, auto-pickup when walked over.
    for (const c of this.cells) {
      if (c.taken) continue;
      c.mesh.position.y = c.base + 0.35 + Math.sin(t * 2 + c.phase) * 0.06;
      c.mesh.rotation.y = t * 1.2;
      c.glow.position.copy(c.mesh.position).setY(c.mesh.position.y + 0.15);
      c.glow.visible = c.mesh.visible;
      c.glow.write();
      if (live && g.weapon.unlocked && g.player.position.distanceTo(_v.copy(c.mesh.position).setY(g.player.position.y)) < 1.4) this.#takeCell(c);
    }

    // Aviation lights: a sharp on/off blink (fast rise, slow fade), the mid pair offset half a cycle;
    // the halo swells in the fog with each flash, a dim ember stays between flashes.
    let pulse = 0;
    this.towerLights.forEach((l, i) => {
      const ph = (t + (i >= 2 ? 0.75 : 0)) % 1.5;
      const on = ph < 0.06 ? ph / 0.06 : ph < 0.5 ? Math.exp(-(ph - 0.06) * 7) : 0;
      l.core.set(0.3 + on * 0.7);
      l.halo.set(0.06 + on * 0.5);
      pulse = Math.max(pulse, on);
    });
    this.towerGlow.set(0.02 + pulse * 0.06);
    if (this.relayTip) this.relayTip.set(0.15 + pulse * 0.8);
    this.glows.update(g.scene.fog?.density ?? 0.03);
    if (this.shafts) this.shafts.material.uniforms.uTime.value = t;
    if (this.haze) this.haze.material.uniforms.uTime.value = t;
    if (this.shafts) this.shafts.material.uniforms.uFog.value = g.scene.fog?.density ?? 0.03;
    WIND.uWind.value = t;

    // Scanner-revealed trail (points are a ShaderMaterial, driven here).
    const lvl = g.scanner.level;
    this.trail.material.uniforms.uLevel.value = lvl;
    this.trail.material.uniforms.uTime.value = t;
    this.trail.visible = lvl > 0.01;
    this.prints.visible = lvl > 0.01;
    for (const m of this.markings) m.mesh.visible = lvl > 0.01;
    if (lvl > 0.8) this.#checkMarkings();

    for (const l of this.lods) l.update(dt, g.camera);
    for (const o of this.farCull) o.visible = o.position.distanceToSquared(g.camera.position) < FAR_CULL2 && !o.userData.gone;
    this.trees.update(dt, g.camera, g.player.position);
    this.sky.update(g.camera, t);
    this.particles.update(g.camera, t);

    // Mist follows the camera (snapped so the noise does not swim).
    for (const m of this.mist) {
      m.position.x = Math.round(g.camera.position.x / 4) * 4;
      m.position.z = Math.round(g.camera.position.z / 4) * 4;
      m.material.uniforms.uTime.value = t;
    }
  }

  dispose() {
    this.offs.forEach((off) => off());
    const g = this.game;
    const sh = g.environment.moonLight.shadow;
    if (this.prevShadow) Object.assign(sh, this.prevShadow);
    sh.camera.layers.disable(SHADOW_LAYER);
    this.trees?.atlas.dispose();
    this.skyEnv?.dispose();
    g.viewModel.setHidden(false);
    g.viewModel.holdRadio('call', false);
    this.hoodAudio?.stop();
    g.scanner.unlocked = true;
    g.weapon.unlocked = true;
    g.ui.setHint(null);
    super.dispose();
  }

  // --- story beats -----------------------------------------------------------------

  #takeRadio(silent = false) {
    const g = this.game;
    this.stage = 'pickedUp';
    this.radioProp.visible = false;
    for (const gl of [this.radioGlow, this.radioDial, this.radioTx]) {
      gl.visible = false;
      gl.write();
    }
    this.hoodAudio?.stop();
    if (this.radioPick) g.interaction.unregister(this.radioPick);
    g.viewModel.setHidden(false);
    g.viewModel.equip('radio', true);
    g.scanner.unlocked = true;
    if (silent) return;
    g.mark('radio_pickup');
    g.mark('scanner_unlocked');
    g.objectives.complete('the-call');
    // The radio comes up in the left hand for her first full line, then goes back down.
    g.viewModel.holdRadio('call', true);
    g.radio?.beginContact(); // F1: first contact plays with the radio on, then it clicks off (V)
    g.dialogue.clear();
    g.dialogue.play('f_mara_01', { onEnd: () => g.viewModel.holdRadio('call', false) });
    g.dialogue.play('f_elias_01');
    // C2: the first live words in three years (the objective + scanner hint keep their old timing)
    g.dialogue.play('c2_mara_years', {
      onStart: () => {
        // N1: the emitter first (it is 18 m up the road), the signal after
        if (!this.emitterTaken && !this.echoFired) g.objectives.set('take-emitter');
        else g.objectives.set('dead-air', 'Follow the signal', 'DEAD AIR');
        if (!this.scannerUsed) g.ui.setHint('[R] SCANNER');
      },
    });
    g.dialogue.play('c2_mara_close');
    g.dialogue.play('f1_mara_radio');
    g.dialogue.play('f_mara_02');
    if (!this.emitterTaken) g.dialogue.play('n_gun_reveal');
  }

  /** Broken "...Dad?..." from the hood (3D); the first one counts as the radio speaking (≤10 s rule). */
  #dadFragment(first) {
    const g = this.game;
    this.crackle = 1.4;
    this.hoodAudio.fragment();
    if (!g.dialogue.busy || first) g.dialogue.say([{ speaker: 'MARA', text: '...Dad?... [static]' }]);
    if (!first) return;
    g.mark('radio_line');
    g.selfTalk?.say('st_radio_wait', 9, { unless: 'radio_pickup' });
  }

  #takeEmitter(silent = false) {
    const g = this.game;
    this.emitterTaken = true;
    this.caseEmitter.visible = false;
    if (this.caseGlow) {
      this.caseGlow.visible = false;
      this.caseGlow.write();
    }
    if (this.caseLid) this.caseLid.rotation.x = -1.9;
    if (this.casePick) g.interaction.unregister(this.casePick);
    g.viewModel.setHidden(false);
    g.weapon.unlock();
    if (this.caseLight) this.caseLight.intensity = 0; // the light stays in the scene (no shader recompile)
    if (this.caseLabel) this.caseLabel.visible = false;
    if (this.caseBeam) this.caseBeam.visible = false;
    if (silent) return;
    g.mark('emitter_pickup');
    events.emit('gun:pickup');
    g.audio.staticBurst(0.25, 0.1, 5000);
    g.ui.toast('SIGNAL EMITTER · [LMB] FIRE');
    g.dialogue.clear();
    g.dialogue.play('n_gun_pickup');
    g.dialogue.play('f_elias_02');
    if (g.objectives.current?.id === 'first-echo-weapon') g.objectives.set('first-echo');
    else if (g.objectives.current?.id === 'take-emitter') {
      g.objectives.complete('take-emitter');
      g.objectives.set('dead-air', 'Follow the signal', 'DEAD AIR');
    }
    // F1: the first fight comes to you 2–3 s later, in view and in range
    if (!this.echoFired) this.echoAt = this.clock + FIRST_ECHO_DELAY[0] + Math.random() * (FIRST_ECHO_DELAY[1] - FIRST_ECHO_DELAY[0]);
    g.checkpoints.save();
  }

  #takeCell(c, silent = false) {
    c.taken = true;
    c.mesh.visible = false;
    c.mesh.userData.gone = true;
    if (silent) return;
    const g = this.game;
    g.weapon.addCharges(3);
    g.effects.burst(c.mesh.position, { count: 20, speed: 1.8, life: 0.5 });
    g.audio.beep(1800, 0.12, 0.12);
    g.ui.toast('RECHARGE CELL · +3');
    g.mark(`cell_${this.cells.indexOf(c)}`);
  }

  #onScannerUsed() {
    const g = this.game;
    if (this.scannerUsed) return;
    this.scannerUsed = true;
    g.mark('scanner_used');
    g.ui.setHint(null);
    g.dialogue.play('f_unknown_01');
  }

  /** position: null = the tower spot (walked into the trigger); a point = N1 early Echo in front of the player. */
  #triggerEcho(position = null) {
    const g = this.game;
    this.echoFired = true;
    this.echoState = 'active';
    this.earlyEcho = !!position;
    g.mark('echo_trigger');
    g.flashlight.flicker = 1.2; // the light stutters as it arrives
    g.audio.staticBurst(0.9, 0.22, 600);
    events.emit('echo_first_encounter', { position: (position ?? ECHO_POS).clone() });
    g.objectives.complete('dead-air');
    g.objectives.complete('take-emitter');
    g.objectives.set(this.emitterTaken ? 'first-echo' : 'first-echo-weapon'); // no weapon yet: the crate first
    if (this.emitterTaken) this.#showShootHint();
  }

  #spawnEcho(position) {
    if (this.echo && !this.echo.dead) return;
    const p = this.game.player.position;
    const yaw = Math.atan2(p.x - position.x, p.z - position.z); // facing the player
    if (this.earlyEcho) {
      // N1: claws out of the road in front of Elias, knows where he is, walks in slowly
      this.echo = this.game.enemies.spawnEcho({ position, yaw, patrolRadius: 2, aware: true, emerge: { mode: 'ground' } });
      this.echo.cfg.chaseSpeed = FIRST_ECHO_SPEED;
      this.echo.cfg.ignoreLight = true; // the torch would halve an already slow walk
      events.emit('enemy:emerge', { position: position.clone() });
    } else this.echo = this.game.enemies.spawnEcho({ position, yaw, patrolRadius: 4 });
  }

  /**
   * F1: where the player is looking, ~7.5 m out, so the first shot can go off the moment it surfaces.
   * Tries the view heading first, then fans out (±15° … ±60°): inside the walkable corridor, clear of
   * props, with a clear line from the eye to its chest. Nothing fits (facing a tree wall): down the road.
   */
  #firstEchoPoint() {
    const g = this.game;
    const p = g.player.position;
    const look = g.camera.getWorldDirection(new THREE.Vector3()).setY(0);
    if (look.lengthSq() > 1e-4) {
      look.normalize();
      const eye = g.camera.getWorldPosition(new THREE.Vector3());
      const dir = new THREE.Vector3();
      for (const deg of [0, 15, -15, 30, -30, 45, -45, 60, -60]) {
        const a = THREE.MathUtils.degToRad(deg);
        const fx = look.x * Math.cos(a) - look.z * Math.sin(a), fz = look.x * Math.sin(a) + look.z * Math.cos(a);
        for (const d of [FIRST_ECHO_DIST, FIRST_ECHO_DIST - 1.5]) {
          const x = p.x + fx * d, z = p.z + fz * d;
          if (Math.abs(x - pathX(z)) > CORRIDOR - 1.2 || z > Z_START - 3 || z < TOWER_Z + 6) continue;
          if (p.z < POI.roadblock.z - 1 && z > POI.roadblock.z - 2.5) continue; // never behind the barriers
          if (!this.#free(x, z, 0.6)) continue;
          const chest = new THREE.Vector3(x, heightAt(x, z) + 1.2, z);
          dir.subVectors(chest, eye);
          const len = dir.length();
          if (g.physics?.castRay(eye, dir.normalize(), len - 0.4, g.player.collider)) continue; // a trunk / the crate in the way
          return chest.setY(heightAt(x, z));
        }
      }
    }
    return this.#roadEchoPoint();
  }

  /** In front of the player (camera heading if it looks down the road, else straight down the road), on the road. */
  #roadEchoPoint() {
    const g = this.game;
    const p = g.player.position;
    const f = g.camera.getWorldDirection(new THREE.Vector3()).setY(0);
    if (f.lengthSq() < 1e-4 || f.normalize().z > -0.8) f.set(0, 0, -1); // not looking down the road (trees, crate, back): straight down it
    let z = THREE.MathUtils.clamp(p.z + f.z * FIRST_ECHO_DIST, TOWER_Z + 6, Z_START - 4);
    if (p.z < POI.roadblock.z - 1 && z > POI.roadblock.z - 2.5) z = Math.min(p.z - 6, POI.roadblock.z - 2.5); // never behind the barriers
    const cx = pathX(z);
    const x = THREE.MathUtils.clamp(p.x + f.x * FIRST_ECHO_DIST, cx - ROAD_HALF + 0.4, cx + ROAD_HALF - 0.4);
    return new THREE.Vector3(x, heightAt(x, z), z);
  }

  #showShootHint() {
    if (this.shootHinted) return;
    this.shootHinted = this.shootHint = true;
    const g = this.game;
    g.ui.setHint('[LMB] FIRE · AIM AT THE STATIC');
    g.dialogue.play('n_gun_hint');
    setTimeout(() => this.shootHint && this.#clearShootHint(), 12000);
  }

  #clearShootHint() {
    this.shootHint = false;
    this.game.ui.setHint(null);
  }

  /** N1: the emitter crate announces itself (pulse sound, objective arrow target) once play starts. */
  #revealEmitter() {
    this.revealPending = false;
    if (this.emitterTaken || !this.casePos) return;
    events.emit('gun:reveal', { position: this.casePos.clone().setY(this.casePos.y + 1.3), state: 'start' });
  }

  // --- N1 cold open + OPENING cutscene -----------------------------------------------------
  #prepareColdOpen() {
    if (this.cold || !this.headLens) {
      this.revealPending = true;
      return;
    }
    const g = this.game;
    this.revealPending = false; // after the cold open (+ OPENING)
    this.cold = new ColdOpen(g, { onDone: () => this.#afterColdOpen() });
  }

  async #afterColdOpen() {
    const g = this.game;
    if (g.state === 'cinematic') g.state = 'playing';
    g.ui.setHudVisible(true);
    await this.#playCutscene('OPENING');
    // N4: control comes back through Elias opening his eyes (skipped in quick test runs)
    if (!g.smoke || new URLSearchParams(location.search).has('cuts')) {
      g.ui.setHudVisible(false);
      this.waking = true;
      await playEyesOpen(g);
      this.waking = false;
      if (g.state === 'playing') g.ui.setHudVisible(true);
    }
    this.revealPending = true;
  }

  /** Plays a cutscene from src/data/cutscenes.js if the player exists (feature-detected); never throws. */
  async #playCutscene(id) {
    const g = this.game;
    const load = CUTSCENE_MODULE['../systems/Cutscene.js'];
    const host = g.cutscenes ?? g.cutscene;
    if (!host?.play && !load) return false;
    try {
      let run;
      if (host?.play) run = host.play(id);
      else {
        const m = await load();
        if (typeof m.playCutscene === 'function') run = m.playCutscene(g, id);
        else if (typeof m.Cutscene === 'function') run = new m.Cutscene(g).play?.(id);
        else if (typeof m.default === 'function') run = new m.default(g).play?.(id);
      }
      await Promise.race([Promise.resolve(run), new Promise((r) => setTimeout(r, 45000))]);
      return true;
    } catch (e) {
      console.warn('[forest] cutscene', id, 'skipped:', e?.message);
      return false;
    } finally {
      if (g.state === 'cinematic' && !g.endings?.active) g.state = 'playing';
      g.cameraOverride = null;
      g.ui.setHudVisible(true);
    }
  }

  /** Camera anchors for src/data/cutscenes.js (docs/CUTSCENES.md). */
  cutsceneAnchor(id) {
    const sp = this.spawn.position;
    const tower = new THREE.Vector3(TOWER_X, 20, TOWER_Z);
    const toTower = tower.clone().sub(sp).setY(0).normalize();
    const eye = sp.clone().add(new THREE.Vector3(0, 1.6, 0));
    const radio = this.radioWorld ?? sp;
    switch (id) {
      case 'forest.sky': return { position: sp.clone().addScaledVector(toTower, -6).setY(sp.y + 14), target: tower };
      case 'forest.radio': return { position: radio.clone().add(sp.clone().sub(radio).setY(0).normalize().multiplyScalar(0.9)).setY(radio.y + 0.25), target: radio.clone() };
      case 'forest.car_wide': return { position: this.carPos.clone().addScaledVector(toTower, 7).setY(this.carPos.y + 1.8), target: this.carPos.clone().setY(this.carPos.y + 0.8) };
      case 'forest.car_door': return { position: sp.clone().add(new THREE.Vector3(0, 0.6, 0)), target: radio.clone() };
      case 'forest.seat': return this.wreck.seatView();
      case 'forest.exit': return { position: this.carLocal(-3.7, 1.55, -4.3), target: this.carLocal(0, 0.9, -1.5) };
      case 'forest.eye': return { position: eye, target: eye.clone().add(new THREE.Vector3(-Math.sin(this.spawn.yaw), Math.tan(this.spawn.pitch ?? 0), -Math.cos(this.spawn.yaw))) };
      case 'forest.tower': return { position: tower, target: tower };
      default: return null;
    }
  }

  #afterEcho() {
    const g = this.game;
    this.echoState = 'defeated';
    g.mark('echo_defeated');
    this.relay?.arm(); // N4: the tower relay can be tuned now
    g.objectives.complete('first-echo');
    g.dialogue.play('f_mara_03', {
      onEnd: () => g.objectives.set('below-zero', 'Find a way underground', 'BELOW ZERO'),
    });
  }

  /** Where the scanner's objective diamond points (ObjectiveSystem.update), or null. */
  objectiveTarget(id) {
    const g = this.game;
    const p = g.player.position;
    switch (id) {
      case 'the-call':
        return this.radioProp?.visible ? this.radioProp.getWorldPosition(_objT) : null;
      case 'dead-air':
        return this.#guidePoint();
      case 'take-emitter':
      case 'first-echo-weapon': {
        const x = pathX(CASE_Z) + POI.supplyCase.off;
        return _objT.set(x, heightAt(x, CASE_Z) + 1.4, CASE_Z);
      }
      case 'first-echo':
      case 'below-zero': {
        const e = g.enemies.near(p, 70).sort((a, b) => a.feet.distanceTo(p) - b.feet.distanceTo(p))[0];
        if (e) return _objT.copy(e.feet).setY(e.feet.y + 1.2);
        return id === 'below-zero' && this.hatchPos ? _objT.copy(this.hatchPos).setY(this.hatchPos.y + 0.6) : null;
      }
      default:
        return null;
    }
  }

  /** Flashlight spill on the Lambert materials of a group (near-range only; impostor cards skipped). */
  #spill(group) {
    group.traverse((o) => {
      if (!o.material || o.name === 'tree-impostors' || o.name === 'tree-shadows') return;
      for (const m of [].concat(o.material)) addSpill(m);
    });
  }

  /** Point on the trail ~8 m ahead of the player: what the scanner beeps towards. */
  #guidePoint() {
    if (this.game.player.position.z < DOOR_Z + 6) return _guide.copy(this.hatchPos).setY(1);
    const z = Math.max(DOOR_Z, Math.min(PATH_START, this.game.player.position.z - 8));
    return _guide.set(pathX(z), 1, z);
  }

  #checkMarkings() {
    const cam = this.game.camera;
    const fwd = cam.getWorldDirection(_w);
    for (const m of this.markings) {
      if (m.found) continue;
      _v.copy(m.position).sub(cam.position);
      const d = _v.length();
      if (d < 10 && _v.normalize().dot(fwd) > 0.85) {
        m.found = true;
        this.game.mark(`marking_${m.id}`);
        this.game.ui.toast(`FREQUENCY LOGGED · ${m.label}`);
        events.emit('scanner:marking', { id: m.id, label: m.label });
      }
    }
  }

  // --- builders --------------------------------------------------------------------

  /** Is (x, z) clear of landmarks/props by r metres? (used by every scatter pass) */
  #free(x, z, r = 0) {
    return !this.keepOut.some((k) => (k.x - x) ** 2 + (k.z - z) ** 2 < (k.r + r) ** 2);
  }

  /**
   * The crashed car: half off the road, nose down in the right-hand ditch, dark wet rust, one
   * flickering headlight. The radio sits on the hood exactly between the spawn and the tower,
   * so the opening frame looks over the radio, down the road, at the tower and the moon.
   */
  #buildCar() {
    const { z, off, rot } = POI.car;
    const cx = pathX(z) + off;
    const carPos = new THREE.Vector3(cx, 0, z);
    const wheel = (lx, lz) => {
      const v = new THREE.Vector3(lx, 0, lz).applyAxisAngle(_up, rot).add(carPos);
      return heightAt(v.x, v.z);
    };
    const ext = this.models.carExt;
    const wb = ext ? 1.65 : 1.35; // half wheelbase
    const fl = wheel(-0.78, -wb), fr = wheel(0.78, -wb), rl = wheel(-0.78, wb), rr = wheel(0.78, wb);
    // C1: nosed into the ditch and leaning, not parked
    const pitch = Math.atan2((fl + fr - rl - rr) / 2, wb * 2) - 0.085;
    const roll = Math.atan2((fr + rr - fl - rl) / 2, 1.56) + 0.07;
    carPos.y = (fl + fr + rl + rr) / 4 - 0.04;
    const car = new THREE.Group();
    car.position.copy(carPos);
    car.rotation.set(pitch, rot, roll, 'YXZ');
    this.carMaterials = [];
    let model;
    if (this.models.car) {
      model = ext ? fitGLB(mergeGLB(this.models.car), CAR_SPEC) : fitGLB(this.models.car, SIZES.car);
      // Cadillac nose is +Z, the Tripo car is modelled along X; the scene expects the nose at -Z
      model.rotation.y = ext ? Math.PI : Math.PI / 2;
      model.traverse((o) => {
        if (!o.isMesh) return;
        const m = o.material;
        if (ext) {
          // one BLEND material for body + glass: alpha-test instead (no sorting, broken windows)
          Object.assign(m, { transparent: false, depthWrite: true, alphaTest: 0.45, side: THREE.DoubleSide });
          // already dirty: darker, a touch rusty; no roughness/metal maps (the chrome read showroom-glossy)
          m.color?.setRGB(0.5, 0.45, 0.4);
          Object.assign(m, { roughnessMap: null, metalnessMap: null, roughness: 0.62, metalness: 0.3 });
          // rust blooms, mud on the sills, tarnished chrome, wet tops (forest/weathering.js)
          o.geometry.computeBoundingBox();
          weatherCar(m, o.geometry.boundingBox);
          o.castShadow = o.receiveShadow = true;
        } else {
          m.color?.setRGB(0.13, 0.105, 0.09); // dark, rusted, wet
          m.roughness = 0.55;
        }
        this.carMaterials.push(m);
      });
      car.add(model);
    } else {
      const c = buildCar();
      model = c.group;
      car.add(model);
    }
    this.root.add(car);
    car.updateMatrixWorld(true);
    crumple(car, model);
    this.carLocal = (x, y, z) => car.localToWorld(new THREE.Vector3(x, y, z));
    const q = new THREE.Quaternion().setFromEuler(car.rotation);
    const len = ext ? CAR_SPEC.length : 4.5;
    // Cadillac: yaw-only colliders, the lower body as two halves whose outer faces lean out ~10°.
    // The ground slopes into the car beside the spawn; with an upright (or rolled-in) side the wall
    // and ground met at <90° and the character controller jammed instead of sliding round the nose.
    const qc = ext ? new THREE.Quaternion().setFromAxisAngle(_up, rot) : q;
    if (ext) {
      for (const sx of [-1, 1]) {
        const qs = qc.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), sx * 0.18));
        this.physics.addBox(car.localToWorld(new THREE.Vector3(sx * 0.42, 0.6, 0)), new THREE.Vector3(0.92, 0.75, len), qs);
      }
    } else this.physics.addBox(car.localToWorld(new THREE.Vector3(0, 0.45, 0)), new THREE.Vector3(1.8, 0.9, len), qc);
    this.physics.addBox(car.localToWorld(new THREE.Vector3(0, 1.2, ext ? 0.3 : 0.5)), new THREE.Vector3(1.7, 0.6, ext ? 2.4 : 2.2), qc);
    // no rim light on the car: the fresnel edge made the crumpled hood read frosted

    // Spawn: beside the passenger door, looking at the tower; the radio goes on the hood on that line.
    const spawn = car.localToWorld(ext ? new THREE.Vector3(1.58, 0, -0.9) : new THREE.Vector3(1.38, 0, -0.1));
    spawn.y = heightAt(spawn.x, spawn.z);
    const dir = new THREE.Vector3(TOWER_X - spawn.x, 0, TOWER_Z - spawn.z).normalize();
    const radioLocal = car.worldToLocal(spawn.clone().addScaledVector(dir, 0.9).setY(carPos.y + 2)); // the hood corner nearest the spawn
    radioLocal.x = THREE.MathUtils.clamp(radioLocal.x, -0.55, 0.55);
    radioLocal.z = THREE.MathUtils.clamp(radioLocal.z, ext ? -2.2 : -2.0, ext ? -1.2 : -1.0);
    const rc = new THREE.Raycaster(car.localToWorld(radioLocal.clone().setY(4)), new THREE.Vector3(0, -1, 0));
    const hit = rc.intersectObject(model, true)[0];
    const hood = hit ? car.worldToLocal(hit.point.clone()) : radioLocal.clone().setY(0.95);

    const radio = this.game.viewModel.items.radio.clone(true);
    radio.visible = true;
    radio.children.filter((o) => o.name === 'vm-halo').forEach((o) => o.removeFromParent()); // the hood has its own glows
    radio.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      if (o.material.userData.screen || (o.material.emissive && o.material.emissive.g > 0.5)) this.radioScreen = o.material = o.material.clone();
    });
    this.radioScreen ??= new THREE.MeshStandardMaterial();
    // Real size (~0.27 m tall with the antenna), standing on the hood, screen turned to the spawn.
    radio.scale.multiplyScalar(1.55); // over real size: it has to read from the spawn at night (F1: 1.3 → 1.55)
    radio.position.copy(hood).add(new THREE.Vector3(0, this.game.viewModel.items.radio.userData.hand ? 0.14 : 0.09, 0));
    const toSpawn = car.worldToLocal(spawn.clone()).sub(hood);
    radio.rotation.set(-0.14, Math.atan2(toSpawn.x, toSpawn.z) + 0.2, 0.04, 'YXZ'); // screen (+z) to the spawn
    car.add(radio);
    bakeColors(radio, (m) => m === this.radioScreen); // one draw + the screen
    this.radioScreen.emissive?.set(0xff8a3c);
    this.radioProp = radio;
    // Pickup volume hugs the radio (+ a little above it): the prompt only shows while it is in view.
    const pick = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.44, 0.34), new THREE.MeshBasicMaterial({ visible: false }));
    pick.position.copy(radio.position).add(new THREE.Vector3(0, 0.02, 0));
    car.add(pick);
    // F1: a roomier volume + reach, so the prompt is up from the first frame where Elias wakes
    pick.scale.set(1.7, 1.5, 1.7);
    this.radioPick = this.interactable(pick, { prompt: 'Pick up the radio', once: true, distance: 3.0, onInteract: () => this.#takeRadio() });
    // F1: the dial lights the hood around it: a soft green/amber pool lying on the metal (hood normal)
    {
      const n = hit?.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).applyQuaternion(car.quaternion.clone().invert()) : new THREE.Vector3(0, 1, 0);
      const pool = new THREE.Mesh(new THREE.CircleGeometry(0.36, 32), new THREE.MeshBasicMaterial({
        map: poolTexture(), color: new THREE.Color(1, 1, 1), transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
        depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: true, toneMapped: false,
      }));
      pool.position.copy(hood).addScaledVector(n, 0.012).addScaledVector(toSpawn.clone().setY(0).normalize(), 0.05);
      pool.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
      pool.raycast = () => {};
      pool.renderOrder = 2;
      car.add(pool);
      this.radioPool = pool;
    }

    // Broken front-right headlight (next to the radio): lens, glow, a weak stuttering beam.
    const hlLocal = ext ? new THREE.Vector3(0.6, 0.78, -len / 2 - 0.6) : new THREE.Vector3(0.62, 0.68, -2.6);
    const hrc = new THREE.Raycaster(car.localToWorld(hlLocal.clone()), new THREE.Vector3(0, 0, 1).applyQuaternion(q));
    const hHit = hrc.intersectObject(model, true)[0];
    const lensPos = hHit ? car.worldToLocal(hHit.point.clone()).add(new THREE.Vector3(0, 0, -0.03)) : new THREE.Vector3(0.62, 0.68, -2.25);
    this.headBeam = headlightBeam();
    this.headBeam.position.copy(lensPos);
    this.headBeam.rotation.set(-Math.PI / 2 - 0.12, 0, 0.08); // cone axis (+y) → forward (-z), dipped
    car.add(this.headBeam);
    // Pre-allocated light (always in the scene so switching it never recompiles shaders): the
    // headlight's spill onto the radio, later the cabin lamp.
    this.radioLight = new THREE.PointLight(0xffe2b0, 0, 3.5, 2);
    // in front of the radio's screen (towards the spawn): its amber spill makes the radio read on the dark hood
    this.radioLight.position.copy(radio.position).addScaledVector(toSpawn.clone().setY(0).normalize(), 0.32).add(new THREE.Vector3(0, 0.18, 0));
    car.add(this.radioLight);

    car.updateMatrixWorld(true);
    const radioWorld = radio.getWorldPosition(new THREE.Vector3());
    // Glows (one instanced draw, forest/glows.js): a tight amber bloom on the screen, a green
    // dial LED and a red TX LED on the antenna; the headlight as a hot core in a soft halo.
    const rb = new THREE.Box3().setFromObject(radio);
    const face = spawn.clone().sub(radioWorld).setY(0).normalize();
    const rh = rb.max.y - rb.min.y;
    const onFace = (k, out = 0.0) => new THREE.Vector3((rb.min.x + rb.max.x) / 2, rb.min.y + rh * k, (rb.min.z + rb.max.z) / 2).addScaledVector(face, 0.035 + out);
    this.radioGlow = this.glows.add(onFace(0.3, 0.02), new THREE.Color(1.0, 0.5, 0.16), 0.24, { opacity: 0.4 });
    this.radioDial = this.glows.add(onFace(0.4, 0.01), new THREE.Color(0.35, 1.6, 0.6), 0.075, { opacity: 0.9, fog: 0.2 });
    this.radioDialHalo = this.glows.add(onFace(0.38, 0.03), new THREE.Color(0.25, 0.9, 0.45), 0.36, { opacity: 0, fog: 0.25 }); // F1: soft green bloom off the dial
    this.radioTx = this.glows.add(new THREE.Vector3((rb.min.x + rb.max.x) / 2, rb.max.y - 0.01, (rb.min.z + rb.max.z) / 2), new THREE.Color(2.6, 0.15, 0.08), 0.09, { opacity: 0, fog: 0.15 });
    const lensW = car.localToWorld(lensPos.clone().add(new THREE.Vector3(0, 0, -0.05)));
    this.headGlow = this.glows.add(lensW, new THREE.Color(1.0, 0.78, 0.5), 0.75, { opacity: 0.3 });
    this.headCore = this.glows.add(lensW, new THREE.Color(2.2, 1.8, 1.3), 0.16, { opacity: 0.8, fog: 0.15 });
    this.headLens = lensW.clone(); // N1 cold open: camera looks into this headlight
    this.carNose = new THREE.Vector3(0, 0, -1).applyQuaternion(car.quaternion);
    this.radioWorld = radioWorld.clone();
    const dx = radioWorld.x - spawn.x, dz = radioWorld.z - spawn.z;
    // Crosshair just under the radio: it sits above the [E] prompt, the tower further up.
    const lookPitch = Math.atan2(radioWorld.y - 0.07 - (spawn.y + 1.6), Math.hypot(dx, dz));
    this.spawn = { position: spawn, yaw: Math.atan2(-dx, -dz), pitch: lookPitch };
    this.hoodAudio = new HoodRadio(this.game.audio, radioWorld);
    // the tree the car hit: right of the nose, clear of the walk from the spawn round the front
    this.crashTree = car.localToWorld(new THREE.Vector3(0.62, 0, -2.75)); // the nose is wrapped round it
    const dash = this.game.viewModel.items.radio.clone(true);
    dash.visible = true;
    dash.children.filter((o) => o.name === 'vm-halo').forEach((o) => o.removeFromParent());
    dash.scale.multiplyScalar(0.9);
    this.wreck = dressWreck({ car, root: this.root, ground: heightAt, radio: dash, glows: this.glows });
    this.carPos = carPos;
    this.keepOut = [
      { x: carPos.x, z: carPos.z, r: ext ? 3.7 : 3.2 },
      { x: spawn.x, z: spawn.z, r: 1.8 },
      { x: spawn.x + 0.4, z: spawn.z + 2.2, r: 1.6 }, // room to step back
    ];
  }

  #buildCabin() {
    const metal = addRim(new THREE.MeshStandardMaterial({ color: 0x2d3034, roughness: 0.5, metalness: 0.75 }));
    const y = heightAt(CABIN_X, CABIN_Z);
    if (this.models.cabin) {
      // GLB: solid exterior only, one box collider from its bounds (no interior).
      const ext = this.models.cabinExt;
      const cabin = ext ? fitGLB(mergeGLB(this.models.cabin), CABIN_SPEC) : fitGLB(this.models.cabin, SIZES.cabin);
      cabin.position.set(CABIN_X, y - (ext ? 0.08 : 0), CABIN_Z);
      cabin.traverse((o) => {
        if (!o.isMesh || !o.material?.isMeshStandardMaterial) return;
        if (ext) {
          o.material.color.setRGB(0.62, 0.58, 0.54); // weathered planks, a little darker at night
          o.castShadow = o.receiveShadow = true;
        }
        addRim(o.material);
      });
      this.root.add(cabin);
      cabin.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(cabin);
      this.cabinBox = box;
      this.cabinModel = cabin;
      this.physics.addBox(box.getCenter(new THREE.Vector3()), box.getSize(new THREE.Vector3()).multiplyScalar(ext ? 0.94 : 1));
      if (ext) {
        // road-facing window (left of the door): find the wall surface for the warm glow
        const wx = CABIN_X + WINDOW.x, wy = y + WINDOW.y;
        const hit = new THREE.Raycaster(new THREE.Vector3(wx, wy, box.max.z + 2), new THREE.Vector3(0, 0, -1)).intersectObject(cabin, true)[0];
        this.cabinWindow = new THREE.Vector3(wx, wy, (hit?.point.z ?? box.max.z - 0.3) + 0.02);
      }
    } else {
      const wood = addRim(new THREE.MeshStandardMaterial({ color: 0xa89a8a, roughness: 0.92, metalness: 0 }));
      Object.assign(wood, plankTextures(this.rng, [1.5, 1]), { bumpScale: 1.5 });
      const c = buildCabin(wood, metal);
      c.group.position.set(CABIN_X, y, CABIN_Z);
      this.root.add(c.group);
      c.group.updateMatrixWorld(true);
      c.colliders.forEach((m) => this.physics.addBoxFromMesh(m));
    }
    this.keepOut.push({ x: CABIN_X, z: CABIN_Z, r: 6.5 }, { x: CELLAR_POS.x, z: CELLAR_POS.z, r: 2.5 });

    // The way down: metal cellar hatch in the ground beside the cabin.
    const hatch = buildCellarHatch(metal);
    CELLAR_POS.y = heightAt(CELLAR_POS.x, CELLAR_POS.z);
    hatch.position.copy(CELLAR_POS);
    hatch.rotation.y = 0.15;
    mergeStatic(hatch);
    this.root.add(hatch);
    this.farCull.push(hatch);
    this.hatchPos = CELLAR_POS.clone();
    // Session 09 hook: the hatch is sealed by a signal lock guarded by Echo waves (scenes/HatchLock.js)
    this.hatchLock = new HatchLock(this, CELLAR_POS, () => {
      const g = this.game;
      g.interaction.unregister(this.hatchLock.entry);
      g.mark('hatch');
      g.objectives.complete('below-zero');
      g.audio.staticBurst(0.4, 0.15, 400);
      g.scenes.load('facility');
    });
    this.hatchLock.entry = this.interactable(hatch, { prompt: 'Open the cellar hatch', distance: 2.8, onInteract: () => this.hatchLock.interact() });
  }

  /** N4: relay box at the tower's foot + trail lamps from the tower to the cabin hatch (forest/trailRelay.js). */
  #buildTrailRelay() {
    const at = (x, z) => new THREE.Vector3(x, heightAt(x, z), z);
    const bx = TOWER_X + 4.2;
    const bz = TOWER_Z + 0.8;
    const lamps = [[-47, -2.7], [-51, 2.7], [-55, -2.7], [-59, 2.7], [-63, -2.7]].map(([z, off]) => at(pathX(z) + off, z));
    lamps.push(at(CELLAR_POS.x + 1.3, CELLAR_POS.z + 1.9)); // by the hatch
    for (const l of lamps) this.keepOut.push({ x: l.x, z: l.z, r: 1.2 });
    this.keepOut.push({ x: bx, z: bz, r: 1.2 });
    this.relay = new TrailRelay(this, {
      tower: at(TOWER_X, TOWER_Z),
      box: at(bx, bz),
      face: at(pathX(bz), bz),
      lamps,
      roadX: pathX,
    });
  }

  #buildTower() {
    if (this.models.tower) return this.#buildTowerGLB();
    const steel = addRim(new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.6, metalness: 0.7 }));
    thinFog(steel, 0.42); // the lattice stays readable against the sky from the car
    const { geometry, lights, beacon } = commTower(TOWER_H);
    const tower = new THREE.Mesh(geometry, steel);
    tower.position.set(TOWER_X, heightAt(TOWER_X, TOWER_Z) - 0.1, TOWER_Z);
    tower.rotation.y = 0.3;
    tower.castShadow = true;
    tower.receiveShadow = true;
    tower.name = 'tower';
    this.root.add(tower);
    const legs = [[-2.5, -2.5], [2.5, -2.5], [2.5, 2.5], [-2.5, 2.5]];
    const conc = new THREE.MeshStandardMaterial({ color: 0x3c3b38, roughness: 0.95 });
    const feet = new THREE.Group();
    for (const [x, z] of legs) {
      const p = new THREE.Vector3(x, 1.5, z).applyAxisAngle(_up, 0.3).add(tower.position);
      this.physics.addCylinder(p, 0.18, 3);
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.4, 0.7), conc);
      f.position.set(x, 0.1, z);
      feet.add(f);
    }
    tower.add(feet);
    mergeStatic(feet);
    this.keepOut.push({ x: TOWER_X, z: TOWER_Z, r: 4.5 }, { x: ECHO_POS.x, z: ECHO_POS.z, r: 2 });
    // 4 red aviation lights: emissive sprites (bloom), no real lights; they ignore fog so they
    // read from the car like distant warning beacons.
    this.#towerGlows(tower, lights);
    void beacon;
  }

  /**
   * Broadcast tower GLB (PT34, CC BY 4.0) scaled to TOWER_H: alpha-tested lattice, thin fog so it
   * reads against the sky from the car, colliders on its four legs, 4 red aviation lights.
   */
  #buildTowerGLB() {
    const tower = fitGLB(this.models.tower, { height: TOWER_H });
    tower.position.set(TOWER_X, heightAt(TOWER_X, TOWER_Z) - 0.15, TOWER_Z);
    tower.rotation.y = 0.3;
    tower.name = 'tower';
    tower.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material;
      // low alpha cut: the lattice's mipmapped alpha fades with distance and would vanish at 60 m
      if (m.transparent) Object.assign(m, { transparent: false, depthWrite: true, alphaTest: 0.2, side: THREE.DoubleSide });
      m.color.multiplyScalar(0.55);
      thinFog(m, 0.42);
      o.castShadow = true;
      o.receiveShadow = true;
    });
    this.root.add(tower);
    tower.updateMatrixWorld(true);
    // Leg footprint (tower-local): the half-width of the lattice near the ground and near the top.
    const inv = tower.matrixWorld.clone().invert();
    const v = new THREE.Vector3();
    const half = (y0, y1) => {
      let h = 0;
      tower.traverse((o) => {
        if (!o.isMesh) return;
        const p = o.geometry.attributes.position;
        for (let i = 0; i < p.count; i += 3) {
          v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv);
          if (v.y > y0 && v.y < y1) h = Math.max(h, Math.abs(v.x), Math.abs(v.z));
        }
      });
      return h;
    };
    const base = half(0.05, 1.2) || 2.5;
    const top = half(TOWER_H * 0.93, TOWER_H * 0.995) || 1;
    const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (const [x, z] of legs) {
      const p = new THREE.Vector3(x * (base - 0.2), 1.5, z * (base - 0.2)).applyAxisAngle(_up, 0.3).add(tower.position);
      this.physics.addCylinder(p, 0.22, 3);
    }
    this.keepOut.push({ x: TOWER_X, z: TOWER_Z, r: base * 1.42 + 1.5 }, { x: ECHO_POS.x, z: ECHO_POS.z, r: 2 });
    const midY = TOWER_H * 0.6, mid = THREE.MathUtils.lerp(base, top, 0.6) + 0.1;
    const lights = [
      new THREE.Vector3(top, TOWER_H + 0.15, -top), new THREE.Vector3(-top, TOWER_H + 0.15, top),
      new THREE.Vector3(-mid, midY, -mid), new THREE.Vector3(mid, midY, mid),
    ];
    // (fitGLB wraps the scaled model, so `tower` space is metres)
    this.#towerGlows(tower, lights);
  }

  /** Aviation lights: a hot red core + a wide fog halo each (in the glow batch). */
  #towerGlows(tower, lights) {
    tower.updateMatrixWorld(true);
    this.towerLights = lights.map((p) => {
      const w = tower.localToWorld(p.clone());
      return {
        halo: this.glows.add(w, new THREE.Color(1.8, 0.1, 0.05), 5.5, { opacity: 0, fog: 0.08 }),
        core: this.glows.add(w, new THREE.Color(3.4, 0.4, 0.22), 0.9, { opacity: 0, fog: 0.05 }),
      };
    });
  }

  /**
   * Ground detail from the free models: big broken stumps (stump_01) beside the road and fallen
   * spruce logs (fallen_spruce, its scanned ground patch trimmed off) just past the corridor walls.
   * Both are instanced with distance LOD.
   */
  #buildGroundDetail() {
    const rng = mulberry32(2207); // own seed: the shared rng keeps the tree/rock layout stable
    // story props built later: keep the scatter passes (this one, trees, rocks) off them
    this.keepOut.push({ x: pathX(CASE_Z) + POI.supplyCase.off, z: CASE_Z, r: 2.4 });
    for (const c of CELL_SPOTS) this.keepOut.push({ x: c.x, z: c.z, r: 1.2 });
    const spot = (minD, maxD, r) => {
      for (let k = 0; k < 30; k++) {
        const z = PATH_START + 6 - rng() * (PATH_START - DOOR_Z + 10);
        const side = rng() > 0.5 ? 1 : -1;
        const x = pathX(z) + side * (minD + rng() * (maxD - minD));
        const sp = this.spawn.position;
        if (Math.hypot(x - sp.x, z - sp.z) < 9) continue; // the walk from the car to the road stays clear
        if (clearingMask(x, z) > 0.2 || !this.#free(x, z, r)) continue;
        return new THREE.Vector3(x, heightAt(x, z), z);
      }
      return null;
    };
    const tint = (lod, k) => {
      const mats = new Set();
      lod.group.traverse((o) => o.isMesh && [o.material].flat().forEach((m) => mats.add(m)));
      for (const m of mats) {
        m.color?.multiplyScalar(k);
        if (m.roughness !== undefined) m.roughness = Math.max(m.roughness, 0.8);
      }
    };
    if (this.models.stump) {
      const list = [];
      for (let i = 0; i < 12; i++) {
        const p = spot(ROAD_HALF + 1.2, CORRIDOR + 6, 1.2);
        if (!p) continue;
        list.push({ position: p.setY(p.y - 0.12), rotY: rng() * 6.28, scale: 0.7 + rng() * 0.6 });
        this.keepOut.push({ x: p.x, z: p.z, r: 1.3 });
      }
      const spec = { height: 1.7 };
      // far LOD at 0.5: at 0.3 the broken top collapsed into a smooth dark lump
      const lod = new InstancedLOD(trimGround(this.models.stump, -Infinity), list, spec, undefined, 1, 0.5);
      tint(lod, 0.8);
      for (const pr of lod.pairs) pr.far.castShadow = false; // far stumps: no shadow-pass draw
      this.lods.push(lod);
      this.root.add(lod.group);
      for (const t of list) {
        if (roadDist(t.position.x, t.position.z) < CORRIDOR + 1) this.physics.addCylinder(t.position.clone().setY(t.position.y + 0.8), 0.5 * t.scale, 1.6);
      }
    }
    if (this.models.fallen) {
      const list = [];
      for (let i = 0; i < 7; i++) {
        const p = spot(CORRIDOR + 1.2, CORRIDOR + 9, 3.2);
        if (!p) continue;
        list.push({ position: p.setY(p.y - 0.06), rotY: rng() * 6.28, scale: 0.85 + rng() * 0.3 });
        this.keepOut.push({ x: p.x, z: p.z, r: 3.4 });
      }
      const lod = new InstancedLOD(trimGround(this.models.fallen, 0.1), list, { length: 6.5 }, undefined, 1, 0.2);
      tint(lod, 0.6);
      lod.group.traverse((o) => o.isMesh && (o.castShadow = false)); // low on the ground: not worth a shadow draw
      this.lods.push(lod);
      this.root.add(lod.group);
    }
  }

  /** Something to look at every 10–15 m of road. */
  #buildProps() {
    const rng = this.rng;
    // road sign (interactable)
    const sz = POI.sign.z, sx = pathX(sz) + POI.sign.off;
    const sign = buildRoadSign(rng, sx, sz, 0.35);
    this.root.add(sign);
    mergeByMaterial(sign); // draw budget
    this.physics.addBox(sign.position.clone().setY(sign.position.y + 1), new THREE.Vector3(0.25, 2, 0.25));
    this.interactable(sign, {
      prompt: 'Read sign',
      onInteract: () => this.game.dialogue.say([
        { speaker: 'SIGN', text: 'RELAY STATION 7 — RESTRICTED AREA' },
        { speaker: 'SIGN', text: 'Do not leave the road after dark. Report any unusual radio signals.' },
      ]),
    });
    this.keepOut.push({ x: sx, z: sz, r: 1.2 });

    // police roadblock
    const rb = buildRoadblock(rng, POI.roadblock.z);
    this.root.add(rb.group);
    mergeByMaterial(rb.group); // draw budget
    this.farCull.push(rb.group);
    rb.colliders.forEach((c) => this.physics.addBox(c.position, c.size, c.quaternion));
    this.keepOut.push({ x: pathX(POI.roadblock.z), z: POI.roadblock.z, r: 3.2 });

    // abandoned backpack
    const bz = POI.backpack.z, bx = pathX(bz) + POI.backpack.off;
    const pack = buildBackpack(bx, bz);
    this.root.add(pack);
    this.farCull.push(pack);
    this.interactable(pack, {
      prompt: 'Search backpack',
      distance: 2.2,
      onInteract: () => this.game.dialogue.play('f_elias_pack'),
    });
    this.keepOut.push({ x: bx, z: bz, r: 1 });

    // crackling radio on a stump
    const rz = POI.stumpRadio.z, rx = pathX(rz) + POI.stumpRadio.off;
    const sr = buildStumpRadio(this.game.viewModel.items.radio, rx, rz);
    this.fixedStumps = [{ x: rx, z: rz, scale: 1.25, rotY: 0.4 }];
    this.root.add(sr.group);
    // draw budget: the radio's two halo sprites become glow-batch entries (−2 draws)
    sr.group.updateMatrixWorld(true);
    sr.group.traverse((o) => o.name === 'vm-halo' && o.isSprite && this.glows.add(o.getWorldPosition(new THREE.Vector3()), o.material.color.clone(), o.getWorldScale(new THREE.Vector3()).x, { opacity: o.material.opacity, fog: 0.4 }));
    sr.group.traverse((o) => o.name === 'vm-halo' && o.isSprite && (o.visible = false));
    this.farCull.push(sr.group);
    this.stumpLed = sr.led;
    this.stumpRadioPos = sr.group.position.clone();
    this.physics.addCylinder(sr.group.position.clone().setY(sr.group.position.y + 0.35), 0.4, 0.7);
    this.keepOut.push({ x: rx, z: rz, r: 1.5 });

    // broken fence line towards the clearing
    const f = buildFence(rng, POI.fence.zFrom, POI.fence.zTo, POI.fence.off);
    this.root.add(f.posts, f.wire);
    f.colliders.forEach((c) => this.physics.addCylinder(c.position, c.radius, c.height));
    for (let zz = POI.fence.zFrom; zz > POI.fence.zTo; zz -= 2) this.keepOut.push({ x: pathX(zz) + POI.fence.off, z: zz, r: 0.6 });
  }

  async #buildTrees() {
    const trees = new ForestTrees({ renderer: this.game.renderer.renderer, barkMat: this.barkMat, loader: this.game.loader });
    await trees.init();
    this.trees = trees;
    this.root.add(trees.group);
    // the tree the car hit + the marked tree (bare-trunk pine so the marking has a surface)
    this.markTree = new THREE.Vector3(pathX(POI.markTree.z) + POI.markTree.off, 0, POI.markTree.z);
    this.markTree.y = heightAt(this.markTree.x, this.markTree.z);
    const fixed = [
      { x: this.crashTree.x, z: this.crashTree.z, variant: 4, height: 12 }, // bare snag: the view past it stays open
      { x: this.markTree.x, z: this.markTree.z, variant: 2, height: 17, rotY: 1.2 },
    ];
    this.markTreeRadius = trees.variants[2].radius * 17;
    const s = this.spawn.position;
    const list = placeTrees(this.rng, {
      free: (x, z, r) => this.#free(x, z, r),
      blocked: [
        // tower + moon from the car: wide near the car (low crowns), narrower further out
        sightline(s, { x: TOWER_X, z: TOWER_Z }, (t) => Math.max(2.2, 4.2 - t * 0.05), 4),
        sightline(s, { x: CABIN_X + (this.cabinWindow ? WINDOW.x : -0.3), z: CABIN_Z + 2 }, 1.1, 6), // warm cabin window
      ],
      fixed,
    });
    trees.place(list);
    this.#spill(trees.group); // flashlight spill on near trunks / needles (no flat black shapes beside the road)
    // colliders for every trunk the player can reach
    for (const t of list) {
      const inside = roadDist(t.x, t.z) < CORRIDOR + 1.2 || clearingMask(t.x, t.z) > 0.05;
      if (inside) this.physics.addCylinder(new THREE.Vector3(t.x, t.y + 3, t.z), Math.max(0.14, trees.variants[t.variant].radius * t.height * 0.9), 6);
    }
    // fallen dead tree across the left lane (centre of the road stays clear)
    // (base on the mound, trunk sloping down so it rests on the road shoulder)
    const fz = POI.fallenTree.z, yaw = 0.12, H = 10.5;
    const dir = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const base = new THREE.Vector3(pathX(fz) - 10.2, 0, fz - 1.2);
    base.y = heightAt(base.x, base.z) + 0.25;
    const tip = base.clone().addScaledVector(dir, H * 0.95);
    const tilt = Math.atan2(base.y - (heightAt(tip.x, tip.z) + 0.12), H * 0.95);
    this.root.add(trees.fallen(4, base, yaw, H, tilt));
    const len = 9.0; // collider stops ~1.1 m short of the road centre
    const mid = base.clone().addScaledVector(dir, (len / 2) * Math.cos(tilt));
    mid.y = base.y - Math.sin(tilt) * (len / 2);
    const q = new THREE.Quaternion().setFromAxisAngle(_up, yaw).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -tilt));
    this.physics.addBox(mid, new THREE.Vector3(len, 0.5, 0.45), q);
    this.keepOut.push({ x: pathX(fz) - 3, z: fz, r: 2.2 });
  }

  #buildRocks() {
    const list = [];
    for (let i = 0; i < 34; i++) {
      for (let k = 0; k < 8; k++) {
        const z = PATH_START + 4 - this.rng() * (PATH_START - DOOR_Z + 12);
        const side = this.rng() > 0.5 ? 1 : -1;
        const x = pathX(z) + side * (ROAD_HALF + 0.7 + this.rng() * 9);
        if (!this.#free(x, z, 0.8)) continue;
        list.push({ position: new THREE.Vector3(x, heightAt(x, z) - 0.06, z), rotY: this.rng() * 6.28, scale: 0.3 + this.rng() * 0.6 });
        break;
      }
    }
    // marked boulder beside the road
    this.markRock = new THREE.Vector3(pathX(POI.markRock.z) + POI.markRock.off, 0, POI.markRock.z);
    this.markRock.y = heightAt(this.markRock.x, this.markRock.z);
    list.push({ position: this.markRock.clone(), rotY: 0.4, scale: 1.05 });

    // procedural split stone with moss on top (forest/rocks.js): two instanced draws
    for (const t of list) t.radius = THREE.MathUtils.clamp(t.scale / 0.6, 0.6, 1.7) * 0.42;
    this.root.add(buildRocks(this.rockMat, list, this.rng));
    for (const t of list) this.physics.addBall(t.position.clone().setY(t.position.y + t.radius * 0.25), t.radius * 0.8);
  }

  /** Two frequency numbers only the scanner shows (reused by the puzzles later). */
  #buildMarkings() {
    const r = (this.markTreeRadius ?? 0.25) * 0.85 + 0.05;
    const toRoad = Math.sign(pathX(this.markTree.z) - this.markTree.x);
    const spots = {
      tree: { pos: this.markTree.clone().add(new THREE.Vector3(toRoad * r, 1.7, 0.05)) },
      rock: { pos: this.markRock.clone().add(new THREE.Vector3(-1.12, 0.5, 0.15)) },
    };
    this.markings = FOREST_MARKINGS.map((def) => {
      const s = spots[def.where];
      const mat = new THREE.MeshBasicMaterial({
        map: markingTexture(def.label), color: new THREE.Color(1.6, 2.6, 3.2), transparent: true,
        depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2,
      });
      this.game.scanner.reveal(mat, 1);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.35), mat);
      mesh.position.copy(s.pos);
      // face the road
      mesh.lookAt(pathX(s.pos.z), s.pos.y, s.pos.z + 1.5);
      mesh.visible = false;
      this.root.add(mesh);
      return { ...def, mesh, position: s.pos, found: false };
    });
  }

  /** Glowing particles + footprints from the car to the cabin door; visible in scanner mode. */
  #buildTrail() {
    const z0 = -1;
    const pts = [];
    const seeds = [];
    for (let z = z0; z > DOOR_Z; z -= 0.28) {
      const x = pathX(z) + Math.sin(z * 0.6) * 0.25 + (this.rng() - 0.5) * 0.5;
      pts.push(x, heightAt(x, z) + 0.15 + this.rng() * 1.2, z);
      seeds.push(this.rng() * 10);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    geo.setAttribute('seed', new THREE.Float32BufferAttribute(seeds, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uLevel: { value: 0 }, uTime: { value: 0 }, uTex: { value: glowTexture() } },
      vertexShader: /* glsl */ `
        attribute float seed; uniform float uTime; varying float vA;
        void main() {
          vec3 p = position;
          p.y += sin(uTime * 0.8 + seed) * 0.15;
          p.x += sin(uTime * 0.5 + seed * 2.0) * 0.08;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(55.0 / -mv.z, 1.5, 9.0);
          vA = (0.55 + 0.45 * sin(uTime * 2.0 + seed * 3.0)) * (1.0 - smoothstep(18.0, 40.0, -mv.z));
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uTex; uniform float uLevel; varying float vA;
        void main() {
          float a = texture2D(uTex, gl_PointCoord).r * vA * uLevel;
          gl_FragColor = vec4(vec3(0.55, 0.85, 1.6) * a, a);
        }`,
    });
    this.trail = new THREE.Points(geo, mat);
    this.trail.visible = false;
    this.trail.frustumCulled = false;
    this.root.add(this.trail);

    // Footprints (instanced quads on the road)
    const steps = [];
    let left = true;
    for (let z = z0; z > DOOR_Z + 0.5; z -= 0.72) {
      const dx = pathX(z - 0.1) - pathX(z + 0.1);
      const ang = Math.atan2(-dx, 0.2);
      steps.push({ x: pathX(z) + Math.sin(z * 0.6) * 0.25 + (left ? -0.14 : 0.14), z, ang });
      left = !left;
    }
    const pmat = new THREE.MeshBasicMaterial({
      map: footprintTexture(), color: new THREE.Color(0.9, 1.7, 2.6), transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4,
    });
    this.game.scanner.reveal(pmat, 0.85);
    const prints = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.13, 0.28).rotateX(-Math.PI / 2), pmat, steps.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    steps.forEach((s, i) => {
      q.setFromAxisAngle(_up, s.ang);
      m.compose(_v.set(s.x, heightAt(s.x, s.z) + 0.05, s.z), q, _w.set(1, 1, 1));
      prints.setMatrixAt(i, m);
    });
    prints.computeBoundingSphere();
    prints.visible = false;
    this.prints = prints;
    this.root.add(prints);
  }

  /** Thick, slow ground mist (three layers that follow the camera). */
  #buildMist() {
    const tex = mistTexture(this.rng);
    this.mist = [
      buildMist(tex, { y: 0.4, opacity: 0.3, scale: 0.026, speed: 0.006, color: 0x4a5870 }),
      buildMist(tex, { y: 1.3, opacity: 0.1, scale: 0.016, speed: 0.01, color: 0x3e4b62 }),
    ];
    this.mist.forEach((m) => this.root.add(m));
  }

  /** Ground cover, branches, particles, fog banks, tower fog + red scatter, cabin window glow. */
  #buildDressing() {
    const zFrom = PATH_START + 14;
    const zTo = CLEARING.zEnd - 2;
    const veg = buildVegetation(this.rng, {
      barkMat: this.barkMat, free: (x, z, r) => this.#free(x, z, r), zFrom, zTo, corridor: CORRIDOR, stumps: this.fixedStumps, logs: !this.models.fallen,
    });
    this.root.add(veg.group);
    this.#spill(veg.group);
    for (const c of veg.colliders) {
      if (c.type === 'box') this.physics.addBox(c.position, c.size, c.quaternion);
      else this.physics.addCylinder(c.position, c.radius, c.height);
    }
    const branchMat = this.barkMat.clone();
    branchMat.color.set(0x3a342e);
    const branches = buildBranches(this.rng, pathX, zFrom, zTo, branchMat, 90);
    dropOnTerrain(branches, 0.025);
    this.root.add(branches);

    this.particles = new ForestParticles(this.rng, veg.leafTexture);
    this.root.add(this.particles.group);
    this.root.add(fogBanks(this.rng));

    const tf = buildTowerFog(this.rng, new THREE.Vector3(TOWER_X, 0, TOWER_Z), TOWER_H);
    this.towerGlow = this.glows.add(tf.glow.position, new THREE.Color(1.0, 0.16, 0.08), 13, { opacity: 0, fog: 0.05 });
    this.root.add(tf.fog);
    // Window on the road-facing wall, left of the door: a lit pane (glazing bars, curtains) on the
    // outside of the glass, so it glows up close too, and a warm halo that reads from the car.
    const pane = new THREE.Mesh(
      new THREE.PlaneGeometry(this.cabinWindow ? WINDOW.w * 0.86 : 1.05, this.cabinWindow ? WINDOW.h * 0.86 : 0.8),
      new THREE.MeshBasicMaterial({ map: litWindowTexture(), color: new THREE.Color(1.5, 1.5, 1.5), fog: false }),
    );
    this.windowGlow = pane;
    const front = this.cabinBox ? this.cabinBox.max.z - 0.32 : DOOR_Z + 0.05;
    if (this.cabinWindow) pane.position.set(this.cabinWindow.x, this.cabinWindow.y, this.#wallZ(this.cabinWindow) + 0.012);
    else pane.position.set(CABIN_X - 0.3, heightAt(CABIN_X, CABIN_Z) + 3.45, front - 0.04);
    this.root.add(pane);
    this.windowHalo = this.glows.add(pane.position.clone().add(new THREE.Vector3(0, 0, 0.2)), new THREE.Color(1.0, 0.5, 0.18), 2.4, { opacity: 0.32, fog: 0.25 });
    this.windowLightPos = pane.position.clone().add(new THREE.Vector3(0, 0, 0.9));
    if (this.cabinBox) this.#buildRelay();
    this.#buildShafts();
  }

  /**
   * Moonlight shafts (one draw): along the shadow light, through gaps over the road edges, a few
   * deep in the trees (so off-road is never a flat black) and three wide ones in the clearing.
   */
  #buildShafts() {
    const rng = mulberry32(911);
    const dir = new THREE.Vector3(...this.env.moonDir).normalize();
    const spots = [];
    const add = (x, z, len, width) => spots.push({ x, z, y: heightAt(x, z) - 0.2, len, width });
    for (let z = PATH_START - 6; z > CLEARING.zTop + 2; z -= 5 + rng() * 4) {
      const side = rng() > 0.5 ? 1 : -1;
      add(pathX(z) + side * (ROAD_HALF + 0.5 + rng() * 3.5), z, 10 + rng() * 6, 0.8 + rng() * 1.2);
      add(pathX(z) - side * (CORRIDOR + 1 + rng() * 10), z - rng() * 3, 11 + rng() * 6, 1.4 + rng() * 1.8);
      if (rng() < 0.5) add(pathX(z) + side * (CORRIDOR + 3 + rng() * 10), z - rng() * 3, 12 + rng() * 6, 1.6 + rng() * 1.8);
    }
    add(TOWER_X + 4, TOWER_Z + 6, 18, 3.2);
    add(CABIN_X - 5, CABIN_Z + 7, 16, 2.6);
    add(pathX(-52) + 2, -52, 15, 2.2);
    this.shafts = buildMoonShafts(rng, dir, spots);
    this.haze = buildHazeWall(pathX);
    this.root.add(this.shafts, this.haze);
  }

  /** z of the cabin's outer wall planks just beside a window (the glass itself is see-through). */
  #wallZ(win) {
    if (!this.cabinModel) return win.z;
    let z = -Infinity;
    for (const [dx, dy] of [[-WINDOW.w / 2 - 0.14, 0], [0, WINDOW.h / 2 + 0.16], [0, -WINDOW.h / 2 - 0.16]]) {
      const hit = new THREE.Raycaster(new THREE.Vector3(win.x + dx, win.y + dy, this.cabinBox.max.z + 2), new THREE.Vector3(0, 0, -1)).intersectObject(this.cabinModel, true)[0];
      if (hit) z = Math.max(z, hit.point.z);
    }
    return Number.isFinite(z) ? z : win.z;
  }

  /** The cabin reads as Relay Station 7: mast + dish, generator, cables, lamp, fence, signs. */
  #buildRelay() {
    // front wall surface: solid planks between the door and the corner (the window ray sees through the glass)
    const box = this.cabinBox;
    const wx = CABIN_X + 1.85, wy = heightAt(CABIN_X, CABIN_Z) + 1.6;
    const wall = this.cabinModel && new THREE.Raycaster(new THREE.Vector3(wx, wy, box.max.z + 2), new THREE.Vector3(0, 0, -1)).intersectObject(this.cabinModel, true)[0];
    const rs = buildRelayStation({
      box,
      frontZ: wall ? wall.point.z : box.max.z - 0.4,
      doorX: CABIN_X + 0.9,
      ground: heightAt,
      towardTower: new THREE.Vector3(TOWER_X - CABIN_X, 0, TOWER_Z - CABIN_Z),
      rng: this.rng,
    });
    this.root.add(rs.group);
    this.farCull.push(rs.group);
    rs.colliders.forEach((c) => this.physics.addBox(c.position, c.size));
    this.windowLightPos = rs.lampPos; // after the pickup the pooled light hangs under the door lamp
    // tip + lamp halo into the glow batch (no separate sprite draws)
    rs.group.updateMatrixWorld(true);
    const tipW = rs.tip.getWorldPosition(new THREE.Vector3());
    const lampW = rs.halo.getWorldPosition(new THREE.Vector3());
    rs.tip.removeFromParent();
    rs.halo.removeFromParent();
    this.relayTip = this.glows.add(tipW, new THREE.Color(2.0, 0.15, 0.08), 0.55, { opacity: 0.8, fog: 0.08 });
    this.glows.add(lampW, new THREE.Color(1.0, 0.6, 0.25), 1.0, { opacity: 0.55, fog: 0.3 });
    events.emit('audio:anchors', { generator: rs.genPos, lamp: rs.lampPos, tower: new THREE.Vector3(TOWER_X, heightAt(TOWER_X, TOWER_Z) + 24, TOWER_Z) });
  }

  /** Small props don't cast shadows (each caster is an extra draw in the shadow pass). */
  #trimShadows() {
    const sphere = new THREE.Sphere();
    this.root.updateMatrixWorld(true);
    this.root.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || !o.castShadow || !o.geometry) return;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      sphere.copy(o.geometry.boundingSphere).applyMatrix4(o.matrixWorld);
      if (sphere.radius < 0.6) o.castShadow = false;
    });
  }

  /** Invisible walls that follow the road (corridor), then box in the tower/cabin clearing. */
  #buildBounds() {
    const zTop = CLEARING.zTop + 1;
    const seg = 4;
    for (let z = Z_START; z > zTop; z -= seg) {
      const zc = z - seg / 2;
      const ang = Math.atan2(pathX(z - seg) - pathX(z), seg); // tangent vs -z
      const q = new THREE.Quaternion().setFromAxisAngle(_up, ang);
      for (const s of [-1, 1]) {
        const x = pathX(zc) + s * (CORRIDOR + 0.5);
        this.physics.addBox(new THREE.Vector3(x, heightAt(x, zc) + 3, zc), new THREE.Vector3(1, 8, seg + 0.4), q);
      }
    }
    this.physics.addBox(new THREE.Vector3(pathX(Z_START), 3, Z_START + 0.5), new THREE.Vector3(CORRIDOR * 2 + 2, 10, 1));
    const c = CLEARING;
    const lx = pathX(zTop) - CORRIDOR - 0.5, rx = pathX(zTop) + CORRIDOR + 0.5;
    const len = zTop - c.zEnd;
    this.physics.addBox(new THREE.Vector3(c.xMin, 3, (zTop + c.zEnd) / 2), new THREE.Vector3(1, 10, len));
    this.physics.addBox(new THREE.Vector3(c.xMax, 3, (zTop + c.zEnd) / 2), new THREE.Vector3(1, 10, len));
    this.physics.addBox(new THREE.Vector3((c.xMin + c.xMax) / 2, 3, c.zEnd), new THREE.Vector3(c.xMax - c.xMin, 10, 1));
    this.physics.addBox(new THREE.Vector3((c.xMin + lx) / 2, 3, zTop), new THREE.Vector3(lx - c.xMin + 1, 10, 1));
    this.physics.addBox(new THREE.Vector3((rx + c.xMax) / 2, 3, zTop), new THREE.Vector3(c.xMax - rx + 1, 10, 1));
  }

  /**
   * N1: the emitter at eye height beside the road, 18 m from the car: two military crates stacked
   * with the open supply case on top, the emitter in its foam slot, a cold blue pulsing light,
   * a glow and a floating "E — Take the Emitter" label (procedural stand if the crate GLB is missing).
   */
  #buildCase() {
    const z = CASE_Z;
    const x = pathX(z) + POI.supplyCase.off;
    const group = new THREE.Group();
    group.position.set(x, heightAt(x, z) + 0.01, z);
    group.rotation.set(0, Math.PI / 2 - 0.45, 0); // the open side to the road and a little toward the car
    this.root.add(group);
    this.farCull.push(group);
    const mats = [];
    let top = 0;
    const tune = (o) => {
      if (!o.isMesh) return;
      o.material = o.material.clone();
      Object.assign(o.material, { emissiveMap: o.material.map ?? null, emissiveIntensity: 0 });
      o.material.color.multiplyScalar(0.62);
      o.material.roughness = Math.max(o.material.roughness ?? 1, 0.85);
      o.material.emissive?.setRGB(0.55, 0.75, 1.0);
      addRim(o.material);
      o.castShadow = o.receiveShadow = true;
      mats.push(o.material);
    };
    if (this.models.crate) {
      // Military crates (Poly Haven "Old Military Crate", CC0) as the stand: big one, a smaller one turned on it
      const stack = new THREE.Group();
      group.add(stack);
      for (const [scale, ry, dx] of [[1.75, 0, 0], [1.45, 0.22, 0.04]]) {
        const crate = mergeGLB(this.models.crate).scene;
        crate.scale.setScalar(scale);
        crate.rotation.y = ry;
        crate.position.set(dx, top, 0);
        crate.traverse(tune);
        stack.add(crate);
        crate.updateMatrixWorld(true);
        top = new THREE.Box3().setFromObject(crate).max.y - group.position.y;
      }
      mergeByMaterial(stack); // draw budget: the two crates are one mesh per material
    } else {
      const stand = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.95, 0.75), new THREE.MeshStandardMaterial({ color: 0x3d4133, roughness: 0.9 }));
      stand.position.y = 0.475;
      tune(stand);
      group.add(stand);
      top = 0.95;
    }
    // the open supply case on top, lid thrown back, emitter in the foam slot (barrel toward the road)
    const c = buildSupplyCase(this.rng);
    c.group.remove(c.lid);
    bakeColors(c.group, (m) => m.map);
    bakeColors(c.lid, (m) => m.map);
    c.group.add(c.lid);
    c.lid.rotation.x = -1.95;
    c.materials.forEach((m) => {
      m.color?.multiplyScalar(0.5); // dark case: the blue emitter is the brightest thing on the stand
      m.roughness = Math.max(m.roughness ?? 1, 0.7);
      addRim(m);
    });
    c.group.position.set(0, top + 0.005, 0);
    group.add(c.group);
    const emitter = this.#caseEmitterModel();
    emitter.scale.multiplyScalar(1.6); // reads from the road (the held one is closer to the eye)
    emitter.position.copy(c.slot).add(new THREE.Vector3(0, 0.05, 0.02));
    emitter.rotation.set(-Math.PI / 2 + 0.25, 0, Math.PI / 2); // in the slot, tipped up toward the player
    c.group.add(emitter);
    this.caseEmitterMats = [];
    emitter.traverse((o) => {
      if (!o.isMesh || !o.material.emissive) return;
      o.material.emissive.setRGB(0.25, 0.55, 1.0);
      this.caseEmitterMats.push(o.material);
    });
    group.updateMatrixWorld(true);
    this.caseEmitter = emitter;
    this.caseLid = c.lid;
    this.caseMats = mats;
    this.caseHi = 0;
    this.casePos = group.position.clone();
    const caseTop = top + 0.36; // ≈1.35 m: eye height for a 1.7 m Elias
    this.physics.addBox(group.position.clone().setY(group.position.y + top / 2), new THREE.Vector3(1.4, top, 0.95), group.quaternion);
    this.physics.addBox(group.localToWorld(new THREE.Vector3(0, top + 0.2, 0)), new THREE.Vector3(0.6, 0.4, 0.95), group.quaternion);
    // cold blue light (always in the scene: switching it off never recompiles shaders)
    this.caseLight = new THREE.PointLight(0x6fa8ff, 1.2, 8, 2);
    this.caseLight.position.set(0, caseTop + 0.9, 0.6);
    group.add(this.caseLight);
    // signal beacon: a thin pulsing shaft of cold light above the case, visible over the roadblock
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.03, 5, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x5f9dff, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    );
    beam.position.set(group.position.x, group.position.y + caseTop + 2.55, group.position.z);
    this.root.add(beam);
    this.caseBeam = beam;
    // floating label, readable from ~20 m, fades in as you come up the road
    this.caseLabel = this.#label('E — Take the Emitter');
    this.caseLabelY = group.position.y + caseTop + 1.15; // over the roadblock sign from the car
    this.caseLabel.position.set(group.position.x + 0.3, this.caseLabelY, group.position.z);
    this.root.add(this.caseLabel);
    this.#casePickup(group, caseTop, 1.6);
  }

  /** World-space text label (canvas sprite, no fog, drawn over the scene's haze). */
  #label(text) {
    const cv = document.createElement('canvas');
    cv.width = 512;
    cv.height = 96;
    const ctx = cv.getContext('2d');
    ctx.font = '700 54px Rajdhani, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(90,150,255,0.9)';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#e6f0ff';
    ctx.fillText(text, 256, 50);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, opacity: 0 }));
    sp.scale.set(2.2, 0.41, 1);
    sp.renderOrder = 10;
    sp.visible = false;
    return sp;
  }

  #caseEmitterModel() {
    const emitter = this.game.viewModel.items.emitter.clone(true);
    emitter.visible = true;
    emitter.children.filter((o) => o.name === 'vm-halo').forEach((o) => o.removeFromParent()); // case has its own glow
    emitter.traverse((o) => {
      if (o.isMesh) o.material = o.material.clone();
    });
    return emitter;
  }

  /** Faint blue glow above the emitter + the pickup volume. */
  #casePickup(group, glowY, glowSize) {
    group.updateMatrixWorld(true);
    this.caseGlow = this.glows.add(group.localToWorld(new THREE.Vector3(0, glowY - 0.06, 0)), new THREE.Color(0.25, 0.55, 1.2), glowSize * 0.75, { opacity: 0.5, fog: 0.4 });
    const pick = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.7, 0.8), new THREE.MeshBasicMaterial({ visible: false }));
    pick.position.y = glowY - 0.25; // around the open case on top of the stand
    group.add(pick);
    this.casePick = this.interactable(pick, {
      prompt: 'Take the signal emitter', distance: 2.9, once: true,
      onInteract: () => {
        this.caseGlow.visible = false;
        this.caseGlow.write();
        this.#takeEmitter();
      },
    });
  }

  /** Two blue recharge cells: one past the case, one on the way to the cabin. */
  #buildCells() {
    const spots = CELL_SPOTS.map((v) => v.clone());
    this.cells = spots.map((p, i) => {
      const mesh = buildRechargeCell();
      const base = heightAt(p.x, p.z);
      mesh.position.copy(p).setY(base + 0.35);
      const glow = this.glows.add(mesh.position, new THREE.Color(0.3, 0.7, 1.6), 0.55, { opacity: 0.55 });
      this.root.add(mesh);
      this.farCull.push(mesh);
      return { mesh, base, glow, taken: false, phase: i * 2 };
    });
  }
}

/** Weak broken-headlight beam: additive open cone, brighter at the lens, soft edges. */
function headlightBeam() {
  const len = 5.5;
  const geo = new THREE.CylinderGeometry(1.2, 0.06, len, 16, 1, true).translate(0, len / 2, 0);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uLevel: { value: 0.5 } },
    vertexShader: /* glsl */ `
      varying float vT; varying vec3 vN; varying vec3 vV;
      void main() {
        vT = position.y / ${len.toFixed(1)};
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uLevel; varying float vT; varying vec3 vN; varying vec3 vV;
      void main() {
        float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.5);
        float a = (1.0 - vT) * (1.0 - vT) * edge * uLevel * 0.09;
        gl_FragColor = vec4(vec3(1.0, 0.86, 0.62) * a, a);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 4;
  return mesh;
}

/** Big soft fog puffs deep in the tree walls and down the road: the blue-grey midground. */
function fogBanks(rng) {
  const n = 78;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const z = 18 - rng() * 100;
    const side = rng() > 0.5 ? 1 : -1;
    const x = pathX(z) + side * (5 + rng() * 30);
    pos.set([x, heightAt(x, z) + 1 + rng() * 2.5, z], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({
    map: puffTexture(), size: 12, sizeAttenuation: true, color: 0x485c80, transparent: true, opacity: 0.22, depthWrite: false,
  }));
  pts.name = 'fog-banks';
  pts.renderOrder = 2;
  return pts;
}

const _up = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _guide = new THREE.Vector3();
const _objT = new THREE.Vector3();
const _warm = new THREE.Color(0xffe2b0);
const _screen = new THREE.Color(0xffb27a); // PRC-152 screen: amber

function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** F1: soft round falloff for the radio's light pool on the hood (white: tinted by the material). */
function poolTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.38)');
  g.addColorStop(0.7, 'rgba(255,255,255,0.08)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
