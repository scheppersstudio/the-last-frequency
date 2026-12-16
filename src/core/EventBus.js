/**
 * Tiny global pub/sub. Systems talk through events instead of importing each other.
 *
 * Event names used so far:
 *  scene:loading {key}  scene:loaded {key, scene}
 *  player:footstep {surface, sprint}  player:jump  player:land {speed}
 *  flashlight:toggle {on}  interact {target}  interact:focus {target|null}
 *  quality:changed {level, auto}  game:pause  game:resume
 *  objective:set {id, text, title}  objective:complete {id}  dialogue:line / dialogue:end {id, speaker, text}
 *  scanner:toggle {active}  scanner:signal {strength}  scanner:marking {id, label}
 *  echo_first_encounter {position}  (forest, near the comm tower)
 */
export class EventBus {
  constructor() {
    this.map = new Map();
  }

  on(type, fn) {
    if (!this.map.has(type)) this.map.set(type, new Set());
    this.map.get(type).add(fn);
    return () => this.off(type, fn);
  }

  once(type, fn) {
    const off = this.on(type, (p) => {
      off();
      fn(p);
    });
    return off;
  }

  off(type, fn) {
    this.map.get(type)?.delete(fn);
  }

  emit(type, payload) {
    const set = this.map.get(type);
    if (!set) return;
    for (const fn of [...set]) fn(payload);
  }
}

export const events = new EventBus();
