import { events } from '../core/EventBus.js';

/**
 * Checkpoints: saved at every scene start (SceneManager calls save()) and whenever a new
 * objective is set. A checkpoint holds the scene key + the scene's own state
 * (scene.getState()), objectives, player position/yaw and emitter state.
 * restore() reloads the scene from it (Retry / Restart from checkpoint).
 */
export class CheckpointSystem {
  constructor(game) {
    this.game = game;
    this.data = null;
    events.on('objective:set', () => this.save());
  }

  save() {
    const g = this.game;
    const scene = g.scenes.current;
    if (!scene || scene.noCheckpoint || g.scenes.busy || this.restoring || g.health.dead) return;
    const p = g.player;
    this.data = {
      scene: g.scenes.currentKey,
      sceneState: scene.getState?.() ?? null,
      objectives: g.objectives.snapshot(),
      player: { position: p.position.clone(), yaw: p.yaw, pitch: 0 },
      weapon: {
        unlocked: g.weapon.unlocked, charges: g.weapon.charges, held: g.viewModel.current, slot: g.weapon.slot,
        cannon: g.weapon.cannon.owned, ammo: g.weapon.cannon.ammo,
      },
    };
    events.emit('checkpoint:saved', { scene: this.data.scene });
  }

  clear() {
    this.data = null;
  }

  async restore() {
    const g = this.game;
    const cp = this.data;
    if (!cp) return g.scenes.load('forest');
    this.restoring = true;
    try {
      g.health.reset();
      g.weapon.reset();
      await g.scenes.load(cp.scene, {
        state: cp.sceneState,
        spawn: { position: cp.player.position.clone(), yaw: cp.player.yaw, pitch: 0 },
        afterStart: () => {
          g.objectives.restore(cp.objectives);
          g.weapon.charges = cp.weapon.charges;
          if (cp.weapon.unlocked) g.weapon.unlocked = true;
          // the scene may hand out the cannon itself (reactor); a restore never takes it away
          if (cp.weapon.cannon) g.weapon.grantCannon({ silent: true, ammo: Math.max(cp.weapon.ammo, g.weapon.cannon.ammo) });
          if (cp.weapon.slot) g.weapon.slot = cp.weapon.slot === 'cannon' && !g.weapon.cannon.owned ? 'emitter' : cp.weapon.slot;
          if (cp.weapon.held) g.viewModel.equip(cp.weapon.held === 'cannon' && !g.weapon.cannon.owned ? 'emitter' : cp.weapon.held, true);
        },
      });
    } finally {
      this.restoring = false;
    }
    this.save();
    return true;
  }
}

