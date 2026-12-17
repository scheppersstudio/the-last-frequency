import * as THREE from 'three';
import { events } from '../core/EventBus.js';
import { CUTSCENES } from '../data/cutscenes.js';
import { stageAnchor, enterStage, updateStage, leaveStages } from '../cinematics/stage.js';
import { ArchiveFeed } from '../cinematics/archive.js';

/**
 * Plays the in-engine cutscenes of src/data/cutscenes.js (docs/CUTSCENES.md).
 *   playCutscene('HEART')  or  game.cutscenes.play('HEART')  -> Promise<boolean>
 * true: it ended or was skipped (carry on with the story); false: it was aborted (main menu, death).
 * While it runs, Game treats play as frozen (no movement, combat or enemies; pointer lock stays).
 *
 * CAMERA RULES (enforced here, checked by scripts/cutscenes.mjs):
 *   every shot is a tripod: one anchor gives position + look target, resolved once when the shot
 *   starts. The orientation never changes (no pan, no roll, no orbit). The only movement allowed is
 *   a straight push-in along the view axis, `push` metres over the shot, at a constant ≤0.3 m/s.
 *   The only other offset is a centimetre of shake on an impact ('shake' fx).
 *
 * Hold Space / Esc to skip ('press' cutscenes: any skip key or click). In ?smoke test runs cutscenes
 * resolve at once unless ?cuts is set (def.instant === false always plays: the endings).
 * Anchors come from scene.cutsceneAnchor?.(id), else src/cinematics/stage.js.
 */
const SKIP_HOLD = 0.8;
const PRESS_KEYS = ['Space', 'Enter', 'KeyE', 'Escape'];
const SHAKE = 0.012; // metres at full strength

const CSS = `
#cs { position: fixed; inset: 0; z-index: 9; pointer-events: none; overflow: hidden; }
#cs i, #cs > canvas { position: absolute; left: 0; width: 100%; }
#cs .bar { height: 11vh; background: #000; transition: transform .5s ease; z-index: 3; }
#cs .top { top: 0; transform: translateY(-100%); }
#cs .bottom { bottom: 0; transform: translateY(100%); }
#cs.on .bar { transform: none; }
#cs .black, #cs > canvas { top: 0; height: 100%; }
#cs .black { background: #000; opacity: 0; }
#cs .flash, #cs .white { top: 0; height: 100%; background: #cfe4ff; opacity: 0; }
#cs .white { background: #fff; z-index: 2; }
#cs > canvas { image-rendering: pixelated; mix-blend-mode: screen; opacity: 0; z-index: 1; }
#cs .glitch { top: 0; height: 100%; opacity: 0; z-index: 1; mix-blend-mode: screen; }
#cs-title, #cs-skip { position: fixed; z-index: 11; pointer-events: none; font-family: Rajdhani, sans-serif; color: #dfe9ff; }
#cs-title { left: 0; right: 0; top: 44%; text-align: center; font-size: 30px; letter-spacing: .34em; text-shadow: 0 0 6px #000, 0 0 14px #000, 0 0 26px #000; }
#cs-title.big { top: 38%; font-size: clamp(64px, 12vw, 170px); font-weight: 700; letter-spacing: .4em; text-indent: .4em; }
#cs-title.glitched { text-shadow: -6px 0 rgba(255,40,60,.8), 6px 0 rgba(40,140,255,.8), 0 0 24px #000; }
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
    this.record = game.smoke || import.meta.env.DEV;
    events.on('game:title', () => this.#finish(false));
    events.on('player:died', () => this.#finish(false));
    addEventListener('pointerdown', () => this.#press());
    addEventListener('keydown', (e) => PRESS_KEYS.includes(e.code) && !e.repeat && this.#press());
  }

  get active() {
    return !!this.run;
  }

  /** The play clock (the 60-second rule) waits for this cutscene (the cold open). */
  get holdsClock() {
    return !!this.run?.def.holdClock;
  }

  play(id) {
    const def = CUTSCENES[id];
    if (!def) console.warn(`[cutscene] unknown id ${id}`);
    if (!def || (this.instant && def.instant !== false) || this.run) return Promise.resolve(true);
    return new Promise((resolve) => this.#start(def, resolve));
  }

  /** Skip from outside (EndingSystem). */
  stop() {
    if (this.run) this.run.skipped = true; // a skip ends a chain (def.next) too
    this.game.dialogue.clear();
    this.#finish(true);
  }

  #press() {
    const r = this.run;
    if (r?.def.skippable === 'press' && r.age > 0.4 && this.game.state === 'playing') this.stop();
  }

  #start(def, resolve) {
    const g = this.game;
    this.run = {
      def, resolve, shot: -1, t: 0, age: 0, held: 0, black: 0, jolt: 0, path: null, matched: false,
      fov: g.camera.fov, hidden: g.viewModel.hidden, torch: g.flashlight.on,
    };
    g.scanner.toggle(false);
    g.ui.setPrompt(null);
    g.ui.setHint(null);
    g.ui.setHudVisible(false);
    g.viewModel.setHidden(true);
    g.flashlight.on = false;
    g.dialogue.clear();
    this.#buildDom(def);
    events.emit('cutscene:start', { id: def.id, music: def.music });
  }

  /** Every frame, after the player camera. live = false while paused or loading (holds still). */
  update(dt, input, live) {
    const r = this.run;
    if (!r) return;
    const g = this.game;
    const cam = g.camera;
    if (g.scenes.currentKey === r.def.scene) r.matched = true;
    else if (r.matched) return this.#finish(false);
    if (!live) dt = 0;
    r.age += dt;

    if (r.def.skippable === true) {
      const holding = live && (input.isDown('Space') || input.isDown('Escape'));
      r.held = holding ? r.held + dt : 0;
      this.skipBar.style.transform = `scaleX(${Math.min(1, r.held / SKIP_HOLD)})`;
      if (r.held >= SKIP_HOLD) return this.stop();
    }

    r.t += dt;
    let shot = r.def.shots[r.shot];
    if (!shot || r.t >= shot.dur) {
      r.t = shot ? r.t - shot.dur : 0;
      shot = r.def.shots[++r.shot];
      if (!shot) return this.#finish(true);
      this.#enterShot(shot);
    }
    for (const cue of [...r.cues]) {
      if (r.t < cue.at) continue;
      r.cues.splice(r.cues.indexOf(cue), 1);
      cue.fn();
    }
    this.#fx(shot, dt);
    this.archive.update(r.t, g.dialogue.busy);
    if (r.path) this.#aim(shot, cam, dt);
  }

  /** After the scene's own update: cutscene-only effects win over the scene's per-frame animation. */
  lateUpdate(dt) {
    const r = this.run;
    const shot = r?.def.shots[r.shot];
    if (shot) updateStage(this.game, shot.stage, r.t, shot.dur, dt);
  }

  #enterShot(shot) {
    const r = this.run;
    const g = this.game;
    r.cues = [
      ...(shot.lines ?? []).map((l) => ({ at: l.at, fn: () => (l.cut && g.dialogue.clear(), g.dialogue.play(l.id)) })), // cut: ends the line still running
      ...(shot.sfx ?? []).map((s) => ({ at: s.at, fn: () => events.emit(s.ev, { ...(s.payload ?? {}) }) })),
      ...(shot.fx ?? []).filter((f) => f.kind === 'shake').map((f) => ({ at: f.at, fn: () => (r.jolt = f.value ?? 0.5) })),
    ];
    r.jolt = 0;
    r.path = null;
    if (shot.stage) enterStage(g, shot.stage);
    this.archive.show(typeof shot.camera === 'object' ? null : shot.archive);
    if (typeof shot.camera !== 'object') return;
    const { at, push = 0, fov } = shot.camera;
    const a = g.scenes.current?.cutsceneAnchor?.(at) ?? stageAnchor(g, at);
    if (!a) return console.warn(`[cutscene] no anchor ${at}`);
    const from = a.position.clone();
    const look = new THREE.Matrix4().lookAt(from, a.target, THREE.Object3D.DEFAULT_UP);
    r.path = {
      from, push, fov: fov ?? r.fov,
      dir: a.target.clone().sub(from).normalize(),
      quat: new THREE.Quaternion().setFromRotationMatrix(look),
    };
  }

  #aim(shot, cam, dt) {
    const r = this.run;
    const { from, dir, push, quat, fov } = r.path;
    const moved = push * Math.min(1, r.t / shot.dur);
    cam.position.copy(from).addScaledVector(dir, moved);
    cam.quaternion.copy(quat);
    const shaking = r.jolt > 0.01;
    if (shaking) {
      cam.position.x += (Math.random() - 0.5) * SHAKE * r.jolt;
      cam.position.y += (Math.random() - 0.5) * SHAKE * r.jolt;
      r.jolt = Math.max(0, r.jolt - dt * 1.6);
    }
    this.#fov(fov);
    if (this.record) {
      (window.__camLog ??= []).push({
        cs: r.def.id, shot: shot.id, t: r.t, dur: shot.dur, push, shake: shaking,
        p: cam.position.toArray(), q: cam.quaternion.toArray(),
      });
    }
  }

  #fx(shot, dt) {
    const r = this.run;
    let noise = 0;
    let flash = 0;
    let white = 0;
    let glitch = 0;
    let title = null;
    let black = null;
    for (const f of shot.fx ?? []) {
      const age = r.t - f.at;
      if (age < 0) continue;
      const dur = f.dur ?? 0.5;
      if (f.kind === 'fade-in' && age <= dur) black = 1 - age / dur;
      else if (f.kind === 'fade-out') black = Math.min(1, age / dur);
      else if (f.kind === 'white-out') white = Math.min(1, age / dur);
      else if (f.kind === 'white-in') white = Math.max(0, 1 - age / dur);
      else if (age > dur) {
        if (f.kind === 'fade-in') black = 0;
        continue;
      } else if (f.kind === 'static') noise = Math.max(noise, f.value ?? 0.5);
      else if (f.kind === 'flash') flash = 1 - age / dur;
      else if (f.kind === 'glitch') glitch = f.value ?? 1;
      else if (f.kind === 'title') title = f;
    }
    // a later fade-in in the same shot wins over an earlier fade-out
    if (black !== null) r.black = black;
    else if (typeof shot.camera === 'object') r.black = Math.max(0, r.black - dt * 2);
    this.black.style.opacity = shot.camera === 'black' ? 1 : r.black;
    this.white.style.opacity = white;
    this.flash.style.opacity = flash;
    this.title.textContent = title?.value ?? '';
    this.title.classList.toggle('big', !!title?.big);
    this.title.classList.toggle('glitched', !!title?.big && Math.random() < 0.25);
    this.noise.style.opacity = noise * 0.6;
    if (noise > 0) this.#drawNoise();
    this.glitch.style.opacity = glitch && Math.random() < 0.55 ? glitch : 0;
    if (glitch && Math.random() < 0.3) this.#drawGlitch();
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

  /** Red / blue signal bars (the cold open). */
  #drawGlitch() {
    let bars = '';
    for (let i = 0; i < 7; i++) {
      const y = Math.random() * 100;
      const h = 0.3 + Math.random() * 3;
      const c = i % 2 ? 'rgba(255,30,60,.55)' : 'rgba(30,120,255,.6)';
      bars += `linear-gradient(transparent ${y}%, ${c} ${y}%, ${c} ${y + h}%, transparent ${y + h}%),`;
    }
    this.glitch.style.backgroundImage = bars.slice(0, -1);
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
    // C2: def.next plays straight on in the same letterbox; play() resolves at the end of the chain
    const next = completed && !r.skipped && CUTSCENES[r.def.next];
    if (next) {
      leaveStages(g);
      this.archive.show(null);
      events.emit('cutscene:end', { id: r.def.id, completed: true });
      Object.assign(r, { def: next, shot: -1, t: 0, held: 0, jolt: 0, path: null, cues: [] });
      this.skip.firstChild.textContent = next.skippable === 'press' ? 'SPACE · SKIP' : next.skippable ? 'HOLD SPACE TO SKIP' : '';
      events.emit('cutscene:start', { id: next.id, music: next.music });
      return;
    }
    this.run = null;
    this.#fov(r.fov);
    leaveStages(g);
    g.viewModel.setHidden(r.hidden);
    g.flashlight.on = r.torch;
    if (g.state === 'playing') g.ui.setHudVisible(true);
    this.archive.dispose();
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
    this.archive = new ArchiveFeed(this.root);
    this.noise = el('canvas', '', this.root);
    this.noise.width = 240;
    this.noise.height = 135;
    this.noiseImg = this.noise.getContext('2d').createImageData(240, 135);
    this.glitch = el('i', 'glitch', this.root);
    this.flash = el('i', 'flash', this.root);
    this.white = el('i', 'white', this.root);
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
    this.skip.textContent = def.skippable === 'press' ? 'SPACE · SKIP' : def.skippable ? 'HOLD SPACE TO SKIP' : '';
    this.skipBar = el('b', '', this.skip);
  }
}
