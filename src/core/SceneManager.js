import { PhysicsWorld } from './Physics.js';
import { events } from './EventBus.js';

/** Scenes are code-split: each is only downloaded when first loaded. */
const REGISTRY = {
  forest: () => import('../scenes/ForestScene.js').then((m) => m.ForestScene),
  facility: () => import('../scenes/FacilityScene.js').then((m) => m.FacilityScene),
  reactor: () => import('../scenes/ReactorScene.js').then((m) => m.ReactorScene),
};
export const SCENE_ORDER = Object.keys(REGISTRY);

/**
 * Loads one scene at a time behind a fade to black. Each load gets a fresh Rapier world;
 * the previous scene's meshes, colliders, interactables and signals are disposed.
 */
export class SceneManager {
  constructor(game) {
    this.game = game;
    this.current = null;
    this.currentKey = null;
    this.busy = false;
  }

  async load(key, { fade = true } = {}) {
    if (this.busy || !REGISTRY[key]) return false;
    const g = this.game;
    this.busy = true;
    g.transitioning = true;
    events.emit('scene:loading', { key });

    if (fade) await g.ui.fadeOut(0.8);
    this.#unload();

    const SceneClass = await REGISTRY[key]();
    g.physics = new PhysicsWorld();
    const scene = new SceneClass(g);
    await scene.load();
    g.scene.add(scene.root);

    g.environment.configure(scene.env);
    g.player.attach(g.physics, scene.spawn);
    g.player.surface = scene.surface;
    g.audio.setAmbience(scene.ambience ?? null);
    g.environment.update(g.player.position, g.camera);
    await g.renderer.warmup();

    this.current = scene;
    this.currentKey = key;
    g.renderer.quality.resetWindow(3);
    events.emit('scene:loaded', { key, scene });
    scene.start?.();

    g.transitioning = false;
    this.busy = false;
    if (fade) await g.ui.fadeIn(0.9);
    return true;
  }

  next(dir = 1) {
    const i = SCENE_ORDER.indexOf(this.currentKey);
    const k = SCENE_ORDER[(i + dir + SCENE_ORDER.length) % SCENE_ORDER.length];
    return this.load(k);
  }

  update(dt) {
    if (!this.busy) this.current?.update(dt);
  }

  #unload() {
    const g = this.game;
    g.interaction.clear();
    g.scanner.clear();
    g.dialogue.clear();
    if (this.current) {
      this.current.dispose();
      this.current = null;
    }
    g.physics?.dispose();
    g.physics = null;
  }
}
