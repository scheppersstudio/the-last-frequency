import * as THREE from 'three';
import { events } from '../core/EventBus.js';
import { objectiveText } from '../data/objectives.js';

const _p = new THREE.Vector3();
const _f = new THREE.Vector3();

/**
 * Current-objective tracker. One active objective at a time, shown top-right as
 * "CURRENT OBJECTIVE / <mission title> / <action>". Titles and action lines come from
 * src/data/objectives.js (set(id) is enough; a scene's own text is only a fallback for unknown ids).
 * A change slides the box in (CSS) and chimes (AudioManager on 'objective:set').
 * While the scanner is open, a diamond + distance marks the current target: the scene's
 * objectiveTarget(id) -> THREE.Vector3 | null (off-screen targets stick to the screen edge).
 */
export class ObjectiveSystem {
  constructor(game) {
    this.game = game;
    this.ui = game.ui;
    this.current = null;
    this.completed = new Set();
    this.marker = null;
    // steps whose wording follows a mark (HER VOICE: card taken, door open) refresh in place
    events.on('mark', () => this.current && this.#show(false));
  }

  /** set(id, text?, title?): text/title only matter for ids that are not in objectives.js. */
  set(id, text = '', title = '') {
    if (this.completed.has(id)) return;
    const same = this.current?.id === id ? this.current : null;
    this.current = { id, fallback: text, fallbackTitle: title };
    if (same) {
      // the same step set again (a scene re-asserting it): no chime, no slide-in
      const r = objectiveText(id, this.game.metrics ?? {}, text, title);
      if (r.text === same.text && r.title === same.title) return void Object.assign(this.current, r);
    }
    const r = this.#show(true);
    events.emit('objective:set', { id, text: r.text, title: r.title });
  }

  #show(animate) {
    const c = this.current;
    const r = objectiveText(c.id, this.game.metrics ?? {}, c.fallback, c.fallbackTitle);
    if (!animate && r.text === c.text && r.title === c.title) return r;
    c.text = r.text;
    c.title = r.title;
    this.ui.setObjective(r.text, r.title);
    return r;
  }

  complete(id) {
    if (this.completed.has(id)) return;
    this.completed.add(id);
    if (this.current?.id === id) {
      this.current = null;
      this.ui.setObjective(null);
    }
    events.emit('objective:complete', { id });
  }

  snapshot() {
    return { current: this.current ? { id: this.current.id, text: this.current.fallback, title: this.current.fallbackTitle } : null, completed: [...this.completed] };
  }

  /** Restores a snapshot silently (no events). */
  restore(snap) {
    this.completed = new Set(snap?.completed ?? []);
    const c = snap?.current;
    this.current = c ? { id: c.id, fallback: c.text ?? '', fallbackTitle: c.title ?? '' } : null;
    if (this.current) this.#show(true);
    else this.ui.setObjective(null);
  }

  /** New run (after an ending). */
  reset() {
    this.completed.clear();
    this.current = null;
    this.ui.setObjective(null);
  }

  isComplete(id) {
    return this.completed.has(id);
  }

  /** Scanner marker (called every frame by Game). */
  update() {
    const g = this.game;
    const target = g.state === 'playing' && g.scanner?.active && this.current ? g.scenes?.current?.objectiveTarget?.(this.current.id) : null;
    if (!target) {
      if (this.marker) this.marker.classList.add('hidden');
      return;
    }
    if (!this.marker) {
      this.marker = document.createElement('div');
      this.marker.id = 'objmarker';
      this.marker.innerHTML = '<i></i><span></span>';
      (document.getElementById('ui') ?? document.body).appendChild(this.marker);
    }
    const cam = g.camera;
    cam.getWorldPosition(_f);
    const dist = _f.distanceTo(target);
    _p.copy(target).project(cam);
    const behind = _p.z > 1;
    let x = _p.x;
    let y = _p.y;
    if (behind) {
      x = -x;
      y = -y;
    }
    const edge = behind || Math.abs(x) > 0.92 || Math.abs(y) > 0.86;
    if (edge) {
      const k = 1 / Math.max(Math.abs(x) / 0.92, Math.abs(y) / 0.86, 1e-3);
      x *= k;
      y *= k;
    }
    this.marker.classList.remove('hidden');
    this.marker.classList.toggle('edge', edge);
    this.marker.style.transform = `translate(${((x + 1) / 2) * window.innerWidth}px, ${((1 - y) / 2) * window.innerHeight}px)`;
    this.marker.lastChild.textContent = `${Math.round(dist)} m`;
  }
}
