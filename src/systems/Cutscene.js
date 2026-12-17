import * as THREE from 'three';
import { events } from '../core/EventBus.js';
import { CUTSCENES } from '../data/cutscenes.js';

/**
 * Plays the in-engine cutscenes of src/data/cutscenes.js (docs/CUTSCENES.md).
 *   playCutscene('HEART')  or  game.cutscenes.play('HEART')  -> Promise<boolean>
 * true: it ended or was skipped (carry on with the story); false: it was aborted (main menu, death).
 * While it runs, Game treats play as frozen (no movement, combat or enemies; pointer lock stays).
 * Hold Space / Esc to skip. In ?smoke test runs cutscenes resolve at once unless ?cuts is set.
 * Anchors come from scene.cutsceneAnchor?.(id), else the fallbacks below.
 */
const SKIP_HOLD = 0.8;
const EASE = {
  in: (k) => k * k,
  out: (k) => 1 - (1 - k) * (1 - k),
  inOut: (k) => k * k * (3 - 2 * k),
  linear: (k) => k,
};

const CSS = `
#cs { position: fixed; inset: 0; z-index: 9; pointer-events: none; overflow: hidden; }
#cs i, #cs canvas { position: absolute; left: 0; width: 100%; }
#cs .bar { height: 11vh; background: #000; transition: transform .5s ease; }
#cs .top { top: 0; transform: translateY(-100%); }
#cs .bottom { bottom: 0; transform: translateY(100%); }
#cs.on .bar { transform: none; }
#cs .black, #cs canvas { top: 0; height: 100%; }
#cs .black { background: #000; opacity: 0; }
#cs .flash { top: 0; height: 100%; background: #cfe4ff; opacity: 0; }
#cs canvas { image-rendering: pixelated; mix-blend-mode: screen; opacity: 0; }
#cs-title, #cs-skip { position: fixed; z-index: 11; pointer-events: none; font-family: Rajdhani, sans-serif; color: #dfe9ff; }
#cs-title { left: 0; right: 0; top: 46%; text-align: center; font-size: 30px; letter-spacing: .34em; text-shadow: 0 0 6px #000, 0 0 14px #000, 0 0 26px #000; }
#cs-skip { right: 34px; bottom: 3.5vh; font-size: 14px; letter-spacing: .3em; opacity: .6; }
#cs-skip b { display: block; height: 2px; margin-top: 4px; background: currentColor; transform-origin: left; transform: scaleX(0); }
`;

let instance = null;
export const playCutscene = (id) => instance?.play(id) ?? Promise.resolve(true);

export class CutsceneSystem {
  constructor(game) {
    this.game = game;
    this.run = null;
    instance = this;
    const q = new URLSearchParams(location.search);
    this.instant = game.smoke && !q.has('cuts');
    events.on('game:title', () => this.#finish(false));
    events.on('player:died', () => this.#finish(false));
  }

  get active() {
    return !!this.run;
  }

  play(id) {
    const def = CUTSCENES[id];
    if (!def) console.warn(`[cutscene] unknown id ${id}`);
    if (!def || this.instant || this.run) return Promise.resolve(true);
    return new Promise((resolve) => this.#start(def, resolve));
  }

  #start(def, resolve) {
    const g = this.game;
    this.run = {
      def, resolve, shot: -1, t: 0, held: 0, black: 0, fade: null, matched: false,
      fov: g.camera.fov, hidden: g.viewModel.hidden, eye: null, look: null,
    };
    g.scanner.toggle(false);
    g.ui.setPrompt(null);
    g.ui.setHint(null);
    g.ui.setHudVisible(false);
    g.viewModel.setHidden(true);
    g.dialogue.clear();
    this.#buildDom(def);
    events.emit('cutscene:start', { id: def.id, music: def.music });
    if (!def.shots[0].sfx?.some((s) => s.ev === 'cutscene:whoosh')) events.emit('cutscene:whoosh', {});
  }

  /** Every frame, after the player camera. live = false while paused or loading (holds still). */
  update(dt, input, live) {
    const r = this.run;
    if (!r) return;
    const g = this.game;
    const cam = g.camera;
    // Where the player's eyes are, kept from the frame before we take the camera over.
    r.eye = cam.position.clone();
    r.look = cam.position.clone().add(cam.getWorldDirection(new THREE.Vector3()).multiplyScalar(6));
    if (g.scenes.currentKey === r.def.scene) r.matched = true;
    else if (r.matched) return this.#finish(false);
    if (!live) dt = 0;

    if (r.def.skippable) {
      const holding = live && (input.isDown('Space') || input.isDown('Escape'));
      r.held = holding ? r.held + dt : 0;
      this.skipBar.style.transform = `scaleX(${Math.min(1, r.held / SKIP_HOLD)})`;
      if (r.held >= SKIP_HOLD) {
        g.dialogue.clear();
        return this.#finish(true);
      }
    }

    r.t += dt;
    let shot = r.def.shots[r.shot];
    if (!shot || r.t >= shot.dur) {
      r.t = shot ? r.t - shot.dur : 0;
      shot = r.def.shots[++r.shot];
      if (!shot) return this.#finish(true);
      r.cues = [
        ...(shot.lines ?? []).map((l) => ({ at: l.at, fn: () => g.dialogue.play(l.id) })),
        ...(shot.sfx ?? []).map((s) => ({ at: s.at, fn: () => events.emit(s.ev, { ...(s.payload ?? {}) }) })),
        ...(shot.fx ?? []).filter((f) => f.kind === 'shake').map((f) => ({ at: f.at, fn: () => g.shake(f.value ?? 0.5) })),
      ];
      r.path = shot.camera === 'black' ? null : this.#path(shot.camera);
    }
    for (const cue of [...r.cues]) {
      if (r.t < cue.at) continue;
      r.cues.splice(r.cues.indexOf(cue), 1);
      cue.fn();
    }
    this.#fx(shot, dt);
    if (r.path) {
      const { from, to, target, fov, ease } = r.path;
      const k = (EASE[ease] ?? EASE.inOut)(Math.min(1, r.t / shot.dur));
      cam.position.lerpVectors(from, to, k);
      cam.lookAt(target);
      this.#fov(fov);
    }
  }

  #fx(shot, dt) {
    const r = this.run;
    let noise = 0;
    let flash = 0;
    let title = '';
    let black = null;
    for (const f of shot.fx ?? []) {
      const age = r.t - f.at;
      if (age < 0) continue;
      const dur = f.dur ?? 0.5;
      if (f.kind === 'fade-in' && age <= dur) black = 1 - age / dur;
      else if (f.kind === 'fade-out') black = Math.min(1, age / dur);
      else if (age > dur) {
        if (f.kind === 'fade-in') black = 0;
        continue;
      } else if (f.kind === 'static') noise = Math.max(noise, f.value ?? 0.5);
      else if (f.kind === 'flash') flash = 1 - age / dur;
      else if (f.kind === 'title') title = f.value ?? '';
    }
    // a later fade-in in the same shot wins over an earlier fade-out
    if (black !== null) r.black = black;
    else if (shot.camera !== 'black') r.black = Math.max(0, r.black - dt * 2);
    this.black.style.opacity = shot.camera === 'black' ? 1 : r.black;
    this.flash.style.opacity = flash;
    this.title.textContent = title;
    this.noise.style.opacity = noise * 0.6;
    if (noise > 0) this.#drawNoise();
  }

  #drawNoise() {
    const c = this.noise;
    const img = this.noiseImg;
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    c.getContext('2d').putImageData(img, 0, 0);
  }

  #path({ from, to, target, fov, ease }) {
    const a = this.#anchor(from).position;
    return { from: a, to: to ? this.#anchor(to).position : a, target: this.#anchor(target, true), fov: fov ?? this.run.fov, ease };
  }

  /** Anchor id -> {position}, or the look-at point when `asTarget`. */
  #anchor(id, asTarget = false) {
    const g = this.game;
    const s = g.scenes.current;
    const own = s?.cutsceneAnchor?.(id);
    if (own) return asTarget ? own.position : own;
    const r = this.run;
    const p = g.player.position;
    const v = (x, y, z) => new THREE.Vector3(x, y, z);
    const mara = s?.maraGroup?.position ?? v(0, 0, 0);
    const tower = s?.towerPos?.clone?.() ?? v(p.x, p.y + 18, p.z - 80);
    const at = {
      'forest.sky': () => v(p.x, p.y + 22, p.z + 14),
      'forest.radio': () => v(p.x, p.y + 1.3, p.z - 1.2),
      'forest.car_wide': () => v(p.x + 4, p.y + 2, p.z + 6),
      'forest.car_door': () => v(p.x + 0.6, p.y + 0.6, p.z + 0.8),
      'forest.tower': () => tower,
      'reactor.mara_wide': () => v(mara.x, mara.y + 2.5, mara.z + 7),
      'reactor.mara_close': () => v(mara.x + 0.35, mara.y + 1.35, mara.z + 1.8),
      'reactor.mara': () => v(mara.x, mara.y + 1.45, mara.z),
      'reactor.core': () => s?.sphere?.getWorldPosition(v(0, 0, 0)) ?? v(0, 4, 0),
    }[id];
    // forest.eye / reactor.entry / reactor.eye: the player's own view
    const position = at ? at() : (asTarget ? r.look : r.eye).clone();
    return asTarget ? position : { position };
  }

  #fov(fov) {
    const cam = this.game.camera;
    if (cam.fov === fov) return;
    cam.fov = fov;
    cam.updateProjectionMatrix();
  }

  #finish(completed) {
    const r = this.run;
    if (!r) return;
    const g = this.game;
    this.run = null;
    this.#fov(r.fov);
    g.viewModel.setHidden(r.hidden);
    if (g.state === 'playing') g.ui.setHudVisible(true);
    this.root.remove();
    this.title.remove();
    this.skip.remove();
    events.emit('heartbeat:near', { level: 0 });
    events.emit('cutscene:end', { id: r.def.id, completed });
    r.resolve(completed);
  }

  #buildDom(def) {
    if (!document.getElementById('cs-style')) {
      const style = document.createElement('style');
      style.id = 'cs-style';
      style.textContent = CSS;
      document.head.appendChild(style);
    }
    const el = (tag, cls, parent) => {
      const e = document.createElement(tag);
      if (cls) e.className = cls;
      parent.appendChild(e);
      return e;
    };
    this.root = el('div', '', document.body);
    this.root.id = 'cs';
    this.black = el('i', 'black', this.root);
    this.noise = el('canvas', '', this.root);
    this.noise.width = 240;
    this.noise.height = 135;
    this.noiseImg = this.noise.getContext('2d').createImageData(240, 135);
    this.flash = el('i', 'flash', this.root);
    if (def.letterbox) {
      el('i', 'bar top', this.root);
      el('i', 'bar bottom', this.root);
      void this.root.offsetHeight; // let the bars slide in
      this.root.classList.add('on');
    }
    this.title = el('div', '', document.body);
    this.title.id = 'cs-title';
    this.skip = el('div', '', document.body);
    this.skip.id = 'cs-skip';
    this.skip.textContent = def.skippable ? 'HOLD SPACE TO SKIP' : '';
    this.skipBar = el('b', '', this.skip);
  }
}
