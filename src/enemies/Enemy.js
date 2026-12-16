import { events } from '../core/EventBus.js';

/**
 * Base class for enemies: a tiny state machine (state + time in state).
 * Subclasses implement fixedUpdate(dt) (AI + movement, 60 Hz), update(dt) (visuals),
 * hit(), dispose(). Design rule: no blood or gore; enemies glitch and dissolve into static.
 */
export class Enemy {
  constructor() {
    this.state = 'idle';
    this.stateTime = 0;
    this.dead = false;
  }

  setState(state) {
    if (state === this.state) return;
    const prev = this.state;
    this.state = state;
    this.stateTime = 0;
    this.onStateChange?.(state, prev);
    events.emit('enemy:state', { enemy: this, state, prev });
  }
}
