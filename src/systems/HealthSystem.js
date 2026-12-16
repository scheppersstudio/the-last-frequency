import { events } from '../core/EventBus.js';

const MAX_HP = 100;
const REGEN_DELAY = 6; // s without damage
const REGEN_RATE = 7; // HP / s

/**
 * Player health. damage() pulses the red edge vignette, shakes the camera and muffles
 * audio; at 0 HP it emits 'player:died' (Game shows the SIGNAL LOST screen).
 */
export class HealthSystem {
  constructor(game) {
    this.game = game;
    this.max = MAX_HP;
    this.hp = MAX_HP;
    this.sinceDamage = 99;
    this.dead = false;
  }

  reset() {
    this.hp = this.max;
    this.dead = false;
    this.sinceDamage = 99;
    this.game.ui.setHealth(this.hp / this.max);
  }

  damage(amount, source = null) {
    if (this.dead || amount <= 0) return;
    this.hp = Math.max(0, this.hp - amount);
    this.sinceDamage = 0;
    const g = this.game;
    g.ui.damagePulse(Math.min(1, 0.45 + amount / 30));
    g.shake(0.35 + amount / 40);
    g.audio.muffle(0.9);
    g.ui.setHealth(this.hp / this.max);
    events.emit('player:damaged', { amount, hp: this.hp, source });
    if (this.hp <= 0) {
      this.dead = true;
      events.emit('player:died');
    }
  }

  /** Med canister pickups. */
  heal(amount) {
    if (this.dead) return;
    this.hp = Math.min(this.max, this.hp + amount);
    this.game.ui.setHealth(this.hp / this.max);
    events.emit('player:healed', { amount, hp: this.hp });
  }

  update(dt, playing) {
    if (!playing || this.dead) return;
    this.sinceDamage += dt;
    if (this.sinceDamage > REGEN_DELAY && this.hp < this.max) {
      this.hp = Math.min(this.max, this.hp + REGEN_RATE * dt);
      this.game.ui.setHealth(this.hp / this.max);
    }
  }
}
