import { CHAPTERS, chaptersEnabled } from '../data/chapters.js';
import * as THREE from 'three';
import { events } from './EventBus.js';
import { Input } from './Input.js';
import { Renderer } from './Renderer.js';
import { Environment } from './Environment.js';
import { AssetLoader } from './AssetLoader.js';
import { SceneManager } from './SceneManager.js';
import { Settings } from './Settings.js';
import { initPhysics, PhysicsWorld } from './Physics.js';
import { Player } from '../player/Player.js';
import { Flashlight } from '../player/Flashlight.js';
import { ViewModel } from '../player/ViewModel.js';
import { InteractionSystem } from '../systems/InteractionSystem.js';
import { ScannerSystem } from '../systems/ScannerSystem.js';
import { WeaponSystem } from '../systems/WeaponSystem.js';
import { ObjectiveSystem } from '../systems/ObjectiveSystem.js';
import { DialogueSystem } from '../systems/DialogueSystem.js';
import { EndingSystem } from '../systems/EndingSystem.js';
import { CutsceneSystem } from '../systems/Cutscene.js';
import { AudioManager } from '../audio/AudioManager.js';
import { SelfTalk } from '../systems/SelfTalk.js';
import { StoryDirector } from '../systems/StoryDirector.js';
import { HealthSystem } from '../systems/HealthSystem.js';
import { CheckpointSystem } from '../systems/CheckpointSystem.js';
import { Effects } from '../systems/Effects.js';
import { EnemySystem } from '../enemies/EnemySystem.js';
import { CombatFX } from '../systems/CombatFX.js';
import { WaveDirector } from '../systems/WaveDirector.js';
import { Pickups } from '../systems/Pickups.js';
import { NoiseSystem } from '../systems/NoiseSystem.js';
import { Hiding } from '../systems/Hiding.js';
import { QTE } from '../systems/QTE.js';
import { FreqPowers } from '../systems/FreqPowers.js';
import { Tutorial } from '../systems/Tutorial.js';
import { UI } from '../ui/UI.js';
import { DebugOverlay } from '../ui/DebugOverlay.js';
import { MainMenu } from '../ui/MainMenu.js';
import { HudExtras } from '../ui/HudExtras.js';
import { installCapture } from './Capture.js';
import { DrawBudget } from './DrawBudget.js';
import '../systems/SignalMemories.js'; // N4: optional collectibles, attaches itself on scene:loaded

const FIXED_DT = PhysicsWorld.FIXED_DT;
const MAX_STEPS = 5;
const BASE_SENSITIVITY = 0.0022;

/**
 * Composition root + main loop.
 * States: 'title' (main menu over the forest), 'playing', 'paused', 'dead' (SIGNAL LOST),
 * 'cinematic' (final choice + endings: no player control, pointer free, cameraOverride drives the view).
 * `?smoke` in the URL skips the title and pointer lock (automated tests).
 */
export class Game {
  constructor(container) {
    this.container = container;
    this.state = 'loading';
    this.transitioning = false;
    this.accumulator = 0;
    this.last = 0;
    const q = new URLSearchParams(location.search);
    this.capture = q.has('capture'); // debug: pitch clip recording (core/Capture.js)
    this.smoke = q.has('smoke') || (this.capture && q.get('capture') !== 'menu');
    this.playTime = 0; // seconds of actual play since New Game (pauses/fades excluded)
    this.metrics = {}; // first-time milestones in playTime seconds (read by tests)
    this.shakeAmount = 0;
    this.modal = null; // open terminal overlay (frequency puzzle, document): freezes play unless modal.live
    this.cameraOverride = null; // (dt, camera) => void, set by cinematics
    this.settings = new Settings();
  }

  async init() {
    await initPhysics();

    this.renderer = new Renderer(this.container);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.05, 600);
    this.scene.add(this.camera); // camera children (flashlight, view-model) must be in the scene
    this.renderer.setup(this.scene, this.camera);

    this.ui = new UI();
    this.hudx = new HudExtras(this); // N2: hitmarker, flash, crystal markers, noise meter, QTE, hiding
    this.menu = new MainMenu(this); // 12M title / pause / loading screens
    this.input = new Input(this.renderer.canvas);
    this.input.allowUnlocked = this.smoke; // tests click without pointer lock
    this.environment = new Environment(this.scene);
    this.loader = new AssetLoader(this.renderer.renderer);

    this.player = new Player(this);
    this.flashlight = new Flashlight(this.camera);
    this.viewModel = new ViewModel(this.camera, this.loader);

    this.audio = new AudioManager(this);
    this.effects = new Effects(this.scene);
    this.combatFx = new CombatFX(this.scene);
    this.interaction = new InteractionSystem(this);
    this.scanner = new ScannerSystem(this);
    this.weapon = new WeaponSystem(this);
    this.health = new HealthSystem(this);
    this.enemies = new EnemySystem(this);
    this.waves = new WaveDirector(this);
    this.pickups = new Pickups(this);
    this.noise = new NoiseSystem(this); // N2: blind Echoes hunt by sound
    this.hiding = new Hiding(this); // N2: lockers, desks, crates, ducts, bushes
    this.qte = new QTE(this); // N2: grabs, jammed door, rockfall, boss slam
    this.freq = new FreqPowers(this); // N2: lure beacon, tuned stun, boss jam
    this.tutorial = new Tutorial(this); // N2b: first-time teaching tips
    this.budget = new DrawBudget(this); // draw calls: faded + fogged-out props skipped
    // test-only damage multiplier (?smoke&dmg=4): lets the scripted boss fight finish quickly
    const dmg = Number(new URLSearchParams(location.search).get('dmg'));
    if (this.smoke && dmg > 0) this.weapon.damageScale = dmg;
    this.objectives = new ObjectiveSystem(this);
    this.dialogue = new DialogueSystem(this);
    this.endings = new EndingSystem(this);
    this.cutscenes = new CutsceneSystem(this);
    this.selfTalk = new SelfTalk(this);
    this.story = new StoryDirector(this); // story beats + objectives from story:* events (docs/STORY.md)
    this.debug = new DebugOverlay(this);
    this.scenes = new SceneManager(this);
    this.checkpoints = new CheckpointSystem(this);
    this.#applySettings();
    this.health.reset();
    if (this.capture) installCapture(this);

    this.input.onLockChange((locked) => {
      if (locked) this.#resume();
      else if (this.state === 'playing' && !this.smoke) {
        this.closeModal(); // Esc leaves pointer lock: close the overlay, then pause as usual
        this.#pause();
      }
    });
    events.on('player:died', () => this.#gameOver());

    await Promise.all([this.viewModel.loadModels(), this.environment.loadSky(this.renderer.renderer)]);
    await this.scenes.load('forest', { fade: false });

    if (this.smoke) this.#setPlaying();
    else {
      this.menu.startCinematic();
      this.menu.showStart(() => (this.audio.unlock(), this.#showTitle())); // gesture first: audio + pointer lock
    }
    this.ui.fadeIn(1.2);
    document.getElementById('boot')?.remove();

    this.last = performance.now();
    this.renderer.renderer.setAnimationLoop((t) => this.#tick(t));
  }

  /** Records the first time a milestone happens (playTime seconds). */
  mark(name) {
    if (this.metrics[name] === undefined) {
      this.metrics[name] = +this.playTime.toFixed(2);
      events.emit('mark', { name });
    }
  }

  /** Opens a terminal overlay ({open(), update(dt, input), close()}); play freezes until it closes. */
  openModal(modal) {
    this.closeModal();
    this.modal = modal;
    this.scanner.toggle(false);
    modal.open();
    modal.onClosed = () => {
      if (this.modal === modal) this.modal = null;
    };
  }

  closeModal() {
    const m = this.modal;
    this.modal = null;
    m?.close();
  }

  /** Camera shake impulse (decays quickly). */
  shake(amount) {
    this.shakeAmount = Math.min(1, this.shakeAmount + amount);
  }

  // --- flow ------------------------------------------------------------------------

  /** Enters play: pointer lock in the browser (resume follows the lock event), direct in tests. */
  #enterPlay() {
    if (this.smoke) this.#resume();
    else this.input.requestLock();
  }

  #setPlaying() {
    this.state = 'playing';
    this.player.enabled = true;
    this.ui.hideScreen();
    this.menu.stopCinematic();
    if (this.fadeInOnPlay) {
      this.fadeInOnPlay = false;
      this.ui.fadeIn(1.1);
    }
    this.ui.setHudVisible(true);
    this.renderer.quality.resetWindow(2);
  }

  #resume() {
    if (this.state === 'playing' || this.state === 'dead' || this.state === 'cinematic' || this.transitioning || this.menuBusy) return;
    if (this.state === 'title') this.#newGame();
    this.#setPlaying();
    events.emit('game:resume');
  }

  #newGame() {
    this.playTime = 0;
    this.metrics = {};
    events.emit('game:new');
  }

  #pause() {
    this.state = 'paused';
    this.player.enabled = false;
    this.ui.setHudVisible(false);
    this.#showPause();
    events.emit('game:pause');
  }

  #showTitle() {
    this.state = 'title';
    events.emit('game:title');
    this.ui.setHudVisible(false);
    this.menu.startCinematic();
    this.menu.showTitle({
      new: () => this.#menuStart(false),
      continue: this.continueCp ? () => this.#menuStart(true) : null,
      change: (k, v) => this.#changeSetting(k, v),
      chapters: chaptersEnabled(this) ? (i) => this.#menuChapter(CHAPTERS[i]) : null,
      chapterList: CHAPTERS.map((c) => [c.title, c.sub]),
    });
  }

  /** Presenter checkpoint (local only, data/chapters.js): like CONTINUE, from a chosen scene state. */
  async #menuChapter(ch) {
    if (!ch || this.menuBusy || this.scenes.busy) return;
    this.menuBusy = true;
    if (!this.smoke) this.input.requestLock();
    await this.menu.pushIn();
    const loading = this.menu.showLoading();
    try {
      this.resetRun();
      this.state = 'paused'; // resume without #newGame (no opening beats)
      await this.scenes.load(ch.scene, {
        fade: false,
        state: ch.state ? structuredClone(ch.state) : null,
        afterStart: () => {
          if (ch.armed) {
            this.weapon.unlocked = true;
            this.scanner.unlocked = true;
            this.viewModel.equip('emitter', true);
          }
          if (ch.objective && !this.objectives.current) this.objectives.set(...ch.objective);
        },
      });
      await loading.done();
    } finally {
      this.menuBusy = false;
    }
    this.fadeInOnPlay = true;
    if (this.smoke || document.pointerLockElement) this.#resume();
    else loading.ready(() => this.input.requestLock());
  }

  /**
   * NEW GAME / CONTINUE from the title (12M): camera push into the fog, loading screen with the
   * real load progress, then play. Pointer lock is requested on the click itself (the gesture);
   * play waits for the load (menuBusy). If the lock was lost meanwhile, the loading screen asks
   * for one more click.
   */
  async #menuStart(cont) {
    if (this.menuBusy || this.scenes.busy) return;
    this.menuBusy = true;
    if (!this.smoke) this.input.requestLock();
    await this.menu.pushIn();
    const loading = this.menu.showLoading();
    const cp = cont ? this.continueCp : null;
    this.continueCp = null;
    try {
      if (cp) {
        this.state = 'paused'; // resume without #newGame (no opening beats)
        this.checkpoints.data = cp;
        await this.checkpoints.restore();
      } else {
        this.resetRun();
        await this.scenes.load('forest', { fade: false });
      }
      await loading.done();
    } finally {
      this.menuBusy = false;
    }
    this.fadeInOnPlay = true;
    if (this.smoke || document.pointerLockElement) this.#resume();
    else loading.ready(() => this.input.requestLock());
  }

  #changeSetting(k, v) {
    this.settings.set(k, v);
    this.#applySettings();
  }

  #showPause() {
    this.menu.showPause({
      resume: () => this.#enterPlay(),
      restart: () => this.#restartFromCheckpoint(),
      menu: () => this.#toMainMenu(),
      change: (k, v) => this.#changeSetting(k, v),
    });
  }

  #applySettings() {
    this.audio.setMasterVolume(this.settings.volume);
    for (const k of ['musicVolume', 'sfxVolume', 'voiceVolume']) this.audio.setMix(k, this.settings[k]);
    this.player.cfg.lookSensitivity = BASE_SENSITIVITY * this.settings.sensitivity;
  }

  async #gameOver() {
    if (this.state === 'dead') return;
    this.state = 'dead';
    this.closeModal();
    this.player.enabled = false;
    this.scanner.toggle(false);
    this.dialogue.clear();
    this.mark('death');
    this.input.exitLock();
    await this.ui.fadeOut(1.1);
    this.ui.setHudVisible(false);
    this.ui.showGameOver({ retry: () => this.#retry(), menu: () => this.#toMainMenu() });
    this.ui.fadeIn(0.6);
    events.emit('game:over');
  }

  async #retry() {
    this.ui.hideScreen();
    this.state = 'paused';
    await this.checkpoints.restore();
    this.mark('retry');
    this.#enterPlay();
  }

  async #restartFromCheckpoint() {
    this.ui.hideScreen();
    await this.checkpoints.restore();
    this.#enterPlay();
  }

  /** Final choice / endings: player control off, HUD off, pointer free (Esc no longer pauses). */
  enterCinematic() {
    this.closeModal();
    this.state = 'cinematic';
    this.player.enabled = false;
    this.scanner.toggle(false);
    this.ui.setHudVisible(false);
    this.ui.setPrompt(null);
    this.input.exitLock();
  }

  /** Same as the pause menu's RESTART FROM CHECKPOINT (used by test:reactor). */
  restartFromCheckpoint() {
    return this.#restartFromCheckpoint();
  }

  /** Back to the main menu (after the ending credits). */
  toMainMenu() {
    this.cameraOverride = null;
    return this.#toMainMenu(false);
  }

  /** Back to the main menu: fresh forest behind the title. */
  async #toMainMenu(keepCheckpoint = true) {
    this.ui.hideScreen();
    this.closeModal();
    this.continueCp = keepCheckpoint ? this.checkpoints.data : null; // CONTINUE on the title
    this.state = 'title';
    this.resetRun();
    await this.scenes.load('forest', { afterStart: () => this.menu.startCinematic() });
    this.#showTitle();
  }

  /** Clears run state (main menu, after an ending). */
  resetRun() {
    this.objectives.reset();
    this.checkpoints.clear();
    this.health.reset();
    this.weapon.reset();
    this.freq.reset();
  }

  // --- loop ------------------------------------------------------------------------

  #tick(now) {
    const rawDt = (now - this.last) / 1000;
    this.last = now;
    const dt = Math.min(rawDt, 0.1) * (this.timeScale ?? 1); // timeScale: QTE slow-mo beats
    const input = this.input;
    const live = this.state === 'playing' && !this.transitioning;
    const cut = this.cutscenes.active; // cutscene: no control, no enemies
    const playing = live && !this.modal && !cut;
    const world = live && !cut && (!this.modal || !!this.modal.live); // live modals (reactor nodes): enemies keep coming

    if (input.wasPressed('F3')) this.debug.toggle();
    if (this.debug.visible && !this.transitioning) {
      if (input.wasPressed('PageDown')) this.scenes.next(1);
      if (input.wasPressed('PageUp')) this.scenes.next(-1);
    }
    // Tests have no pointer lock, so Escape pauses directly there.
    if (this.smoke && input.wasPressed('Escape') && playing) this.#pause();

    if (live && !this.cutscenes.holdsClock) this.playTime += dt;
    if (live && this.modal) this.modal.update(dt, input);
    this.player.enabled = playing;
    if (playing) {
      this.player.look(dt);
      if (input.wasPressed('KeyF')) this.flashlight.toggle();
    }

    // Fixed-step physics (player + enemies); camera interpolates between steps.
    let alpha = 1;
    if (this.physics && !this.transitioning && this.state !== 'paused') {
      this.accumulator += dt;
      let steps = 0;
      while (this.accumulator >= FIXED_DT && steps++ < MAX_STEPS) {
        this.player.fixedUpdate(FIXED_DT);
        if (world) this.enemies.fixedUpdate(FIXED_DT);
        this.physics.step();
        this.accumulator -= FIXED_DT;
      }
      if (steps >= MAX_STEPS) this.accumulator = 0;
      alpha = this.accumulator / FIXED_DT;
    }
    this.alpha = alpha; // enemies draw between their last two fixed steps
    this.player.updateCamera(alpha, this.state === 'paused' ? 0 : dt);
    this.#applyShake(dt);
    this.cameraOverride?.(dt, this.camera);
    this.cutscenes.update(dt, input, live || (this.state === 'cinematic' && !this.transitioning));

    this.flashlight.update(dt);
    this.viewModel.update(dt, this.player, input);
    this.interaction.update(this.physics, this.player, playing);
    this.weapon.update(dt, playing);
    this.health.update(dt, world);
    this.enemies.update(dt, world);
    this.noise.update(dt, playing);
    this.hiding.update(dt, playing);
    this.qte.update(dt, playing);
    this.freq.update(dt, playing);
    this.tutorial.update(dt, live && !cut);
    this.waves.update(dt, world);
    this.pickups.update(dt, playing);
    this.effects.update(this.state === 'paused' ? 0 : dt);
    this.combatFx.update(this.state === 'paused' ? 0 : dt);
    this.scanner.update(dt, playing);
    this.dialogue.update(dt);
    this.selfTalk.update(dt);
    this.objectives.update(); // scanner marker on the objective target
    this.audio.update(dt);
    this.endings.update(dt, input);
    this.scenes.update(dt);
    this.cutscenes.lateUpdate(dt);
    this.environment.update(this.player.position, this.camera);

    this.budget.update(dt);
    this.renderer.render(dt);
    this.renderer.quality.sample(rawDt, !this.transitioning && this.state !== 'paused');
    this.debug.update(rawDt);
    input.endFrame();
  }

  #applyShake(dt) {
    if (this.shakeAmount <= 0.001) return;
    const a = this.shakeAmount * this.shakeAmount;
    this.camera.position.x += (Math.random() - 0.5) * 0.08 * a;
    this.camera.position.y += (Math.random() - 0.5) * 0.08 * a;
    this.camera.rotation.z += (Math.random() - 0.5) * 0.03 * a;
    this.shakeAmount = Math.max(0, this.shakeAmount - dt * 2.5);
  }
}
