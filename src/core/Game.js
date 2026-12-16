import * as THREE from 'three';
import { events } from './EventBus.js';
import { Input } from './Input.js';
import { Renderer } from './Renderer.js';
import { Environment } from './Environment.js';
import { AssetLoader } from './AssetLoader.js';
import { SceneManager } from './SceneManager.js';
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
import { AudioSystem } from '../systems/AudioSystem.js';
import { UI } from '../ui/UI.js';
import { DebugOverlay } from '../ui/DebugOverlay.js';

const FIXED_DT = PhysicsWorld.FIXED_DT;
const MAX_STEPS = 5;

/**
 * Composition root + main loop.
 * States: 'title' (scene renders behind the title screen), 'playing', 'paused'.
 * `?smoke` in the URL skips the title and pointer lock (automated tests).
 */
export class Game {
  constructor(container) {
    this.container = container;
    this.state = 'loading';
    this.transitioning = false;
    this.accumulator = 0;
    this.last = 0;
    this.smoke = new URLSearchParams(location.search).has('smoke');
    this.playTime = 0; // seconds of actual play since New Game (pauses/fades excluded)
    this.metrics = {}; // first-time milestones in playTime seconds (read by tests)
  }

  async init() {
    await initPhysics();

    this.renderer = new Renderer(this.container);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.05, 600);
    this.scene.add(this.camera); // camera children (flashlight, view-model) must be in the scene
    this.renderer.setup(this.scene, this.camera);

    this.ui = new UI();
    this.input = new Input(this.renderer.canvas);
    this.environment = new Environment(this.scene);
    this.loader = new AssetLoader(this.renderer.renderer);

    this.player = new Player(this);
    this.flashlight = new Flashlight(this.camera);
    this.viewModel = new ViewModel(this.camera, this.loader);

    this.audio = new AudioSystem();
    this.interaction = new InteractionSystem(this);
    this.scanner = new ScannerSystem(this);
    this.weapon = new WeaponSystem(this);
    this.objectives = new ObjectiveSystem(this);
    this.dialogue = new DialogueSystem(this);
    this.endings = new EndingSystem(this);
    this.debug = new DebugOverlay(this);
    this.scenes = new SceneManager(this);

    this.input.onLockChange((locked) => {
      if (locked) this.#resume();
      else if (this.state === 'playing' && !this.smoke) this.#pause();
    });

    await Promise.all([this.scenes.load('forest', { fade: false }), this.viewModel.loadModels()]);

    if (this.smoke) {
      this.#setPlaying();
    } else {
      this.state = 'title';
      this.ui.showTitle(() => this.input.requestLock());
    }
    this.ui.fadeIn(1.2);
    document.getElementById('boot')?.remove();

    this.last = performance.now();
    this.renderer.renderer.setAnimationLoop((t) => this.#tick(t));
  }

  /** Records the first time a milestone happens (playTime seconds). */
  mark(name) {
    if (this.metrics[name] === undefined) this.metrics[name] = +this.playTime.toFixed(2);
  }

  #setPlaying() {
    this.state = 'playing';
    this.player.enabled = true;
    this.ui.hideScreen();
    this.ui.setHudVisible(true);
    this.renderer.quality.resetWindow(2);
  }

  #resume() {
    if (this.state === 'playing') return;
    this.#setPlaying();
    events.emit('game:resume');
  }

  #pause() {
    this.state = 'paused';
    this.player.enabled = false;
    this.ui.setHudVisible(false);
    this.ui.showPause(this.renderer.quality, () => this.input.requestLock());
    events.emit('game:pause');
  }

  #tick(now) {
    const rawDt = (now - this.last) / 1000;
    this.last = now;
    const dt = Math.min(rawDt, 0.1);
    const input = this.input;
    const playing = this.state === 'playing' && !this.transitioning;

    if (input.wasPressed('F3')) this.debug.toggle();
    if (this.debug.visible && !this.transitioning) {
      if (input.wasPressed('PageDown')) this.scenes.next(1);
      if (input.wasPressed('PageUp')) this.scenes.next(-1);
    }

    this.player.enabled = playing;
    if (playing) {
      this.player.look(dt);
      this.playTime += dt;
      if (input.wasPressed('KeyF')) this.flashlight.toggle();
    }

    // Fixed-step physics (player movement); camera interpolates between steps.
    let alpha = 1;
    if (this.physics && !this.transitioning && this.state !== 'paused') {
      this.accumulator += dt;
      let steps = 0;
      while (this.accumulator >= FIXED_DT && steps++ < MAX_STEPS) {
        this.player.fixedUpdate(FIXED_DT);
        this.physics.step();
        this.accumulator -= FIXED_DT;
      }
      if (steps >= MAX_STEPS) this.accumulator = 0;
      alpha = this.accumulator / FIXED_DT;
    }
    this.player.updateCamera(alpha, this.state === 'paused' ? 0 : dt);

    this.flashlight.update(dt);
    this.viewModel.update(dt, this.player, input);
    this.interaction.update(this.physics, this.player, playing);
    this.weapon.update(dt, playing);
    this.scanner.update(dt, playing);
    this.dialogue.update(dt);
    this.scenes.update(dt);
    this.environment.update(this.player.position, this.camera);

    this.renderer.render(dt);
    this.renderer.quality.sample(rawDt, !this.transitioning && this.state !== 'paused');
    this.debug.update(rawDt);
    input.endFrame();
  }
}
