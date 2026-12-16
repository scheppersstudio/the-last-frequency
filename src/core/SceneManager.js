import { PhysicsWorld } from './Physics.js';
import { events } from './EventBus.js';

/** Scenes are code-split: each is only downloaded when first loaded. */
const REGISTRY = {
  forest: () => import('../scenes/ForestScene.js').then((m) => m.ForestScene),
  facility: () => import('../scenes/FacilityScene.js').then((m) => m.FacilityScene),
  tunnel: () => import('../scenes/TunnelScene.js').then((m) => m.TunnelScene),
  reactor: () => import('../scenes/ReactorScene.js').then((m) => m.ReactorScene),
  epilogue: () => import('../scenes/EpilogueScene.js').then((m) => m.EpilogueScene), // ending A only
};
export const SCENE_ORDER = ['forest', 'facility', 'tunnel', 'reactor'];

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

  /** opts: fade, state (checkpoint scene state), spawn (override), afterStart() */
  async load(key, { fade = true, state = null, spawn = null, afterStart = null } = {}) {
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
    await scene.load(state);
    if (spawn) scene.spawn = spawn;
    g.scene.add(scene.root);

    g.environment.configure(scene.env);
    g.renderer.renderer.toneMappingExposure = scene.env.exposure ?? 1;
    g.player.attach(g.physics, scene.spawn);
    g.player.surface = scene.surface;
    g.audio.setAmbience(scene.ambience ?? null);
    g.environment.update(g.player.position, g.camera);
    await g.renderer.warmup();

    this.current = scene;
    this.currentKey = key;
    g.renderer.quality.resetWindow(3);
    events.emit('scene:loaded', { key, scene });
    scene.start?.(state);
    afterStart?.();

    g.transitioning = false;
    this.busy = false;
    g.checkpoints.save();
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
    g.enemies.clear();
    g.effects.clear();
    if (this.current) {
      this.current.dispose();
      this.current = null;
    }
    g.physics?.dispose();
    g.physics = null;
  }
}
