import * as THREE from 'three';
import { events } from '../core/EventBus.js';
import { CUTSCENES } from '../data/cutscenes.js';
import { stageAnchor, enterStage, updateStage, leaveStages } from '../cinematics/stage.js';
import { ArchiveFeed } from '../cinematics/archive.js';
import '@fontsource/rajdhani/300.css'; // C3: thin title type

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

// C3: thin type, hairlines, soft vignette: the same voice as the main menu (Rajdhani, cold white / pale blue)
const CSS = `
#cs { position: fixed; inset: 0; z-index: 9; pointer-events: none; overflow: hidden; }
#cs i, #cs > canvas { position: absolute; left: 0; width: 100%; }
#cs .bar { height: 10.5vh; background: #000; transition: transform .9s cubic-bezier(.2,.7,.2,1); z-index: 3; }
#cs .top { top: 0; transform: translateY(-100%); box-shadow: 0 1px 0 rgba(150,190,240,.06), 0 18px 46px rgba(0,0,0,.5); }
#cs .bottom { bottom: 0; transform: translateY(100%); box-shadow: 0 -1px 0 rgba(150,190,240,.06), 0 -18px 46px rgba(0,0,0,.5); }
#cs.on .bar { transform: none; }
#cs .vig { top: 0; height: 100%; background: radial-gradient(ellipse 75% 70% at 50% 50%, transparent 55%, rgba(0,0,0,.42) 100%); z-index: 1; }
#cs .black, #cs > canvas { top: 0; height: 100%; }
#cs .black { background: #000; opacity: 0; }
#cs .flash, #cs .white { top: 0; height: 100%; background: #cfe4ff; opacity: 0; }
#cs .white { background: #fff; z-index: 2; }
#cs > canvas { mix-blend-mode: screen; opacity: 0; z-index: 1; filter: blur(.5px) contrast(1.2); }
#cs .glitch { top: 0; height: 100%; opacity: 0; z-index: 1; mix-blend-mode: screen; }
#cs > canvas.xf { mix-blend-mode: normal; filter: none; z-index: 0; opacity: 0; } /* C3: the outgoing shot, dissolving */
#cs-title, #cs-skip { position: fixed; z-index: 11; pointer-events: none; font-family: Rajdhani, sans-serif; color: #e6edf5; }
#cs-title { --ls: .62em; left: 0; right: 0; top: 15.5vh; text-align: center; font-size: clamp(15px, 1.3vw, 21px); font-weight: 300;
  letter-spacing: var(--ls); text-indent: var(--ls); opacity: 0; text-shadow: 0 0 22px rgba(0,0,0,.95), 0 0 4px rgba(0,0,0,.8); white-space: nowrap; }
#cs-title::after { content: ''; display: block; width: 7em; height: 1px; margin: .9em auto 0; background: linear-gradient(90deg, transparent, rgba(159,210,255,.55), transparent); }
#cs-title:empty { display: none; }
#cs-title.big { top: 50%; transform: translateY(-50%); --ls: .42em; font-size: clamp(40px, 5.6vw, 92px); color: #eef3f8; }
#cs-title.big::after { width: 3.2em; margin-top: .35em; }
#cs-title.tear { text-shadow: -2px 0 rgba(255,60,80,.5), 2px 0 rgba(60,170,255,.5), 0 0 22px rgba(0,0,0,.95); translate: 3px 0; }
#cs-title.red { color: #ffb4ac; }
#cs-title.red::after { background: linear-gradient(90deg, transparent, rgba(255,110,96,.6), transparent); }
#cs-skip { right: 3.2vw; bottom: 3.8vh; font-size: 11px; font-weight: 600; letter-spacing: .34em; color: rgba(200,212,226,.42); }
#cs-skip b { display: block; height: 1px; margin-top: 6px; background: rgba(200,226,255,.8); transform-origin: left; transform: scaleX(0); }
/* the final choice (EndingSystem → UI.showChoice), restyled here without editing UI.js: no boxes,
   two thin typographic options split by a hairline, the letter in a fine ring, a signal line on hover */
.screen.choice-screen { background: radial-gradient(ellipse 75% 65% at 50% 50%, rgba(2,6,12,.7), rgba(0,0,0,.94)); backdrop-filter: blur(4px) saturate(.7); }
.screen.choice-screen .choice-title { font: 300 clamp(22px, 2.4vw, 38px) Rajdhani, sans-serif !important; letter-spacing: .6em !important; text-indent: .6em; color: #eef3f8 !important; }
.screen.choice-screen .choice-sub { font: 600 11px Rajdhani, sans-serif !important; letter-spacing: .5em !important; text-indent: .5em; color: rgba(159,210,255,.7) !important; }
.screen.choice-screen .choices { gap: 0; margin-top: 6vh; position: relative; width: min(1100px, 82vw); justify-content: space-between; }
.screen.choice-screen .choices::before { content: ''; position: absolute; left: 50%; top: 6%; bottom: 6%; width: 1px; background: linear-gradient(transparent, rgba(220,230,240,.3), transparent); }
.screen.choice-screen .choice { background: none !important; border: 0 !important; box-shadow: none !important; border-radius: 0; width: 32vw; max-width: 500px; min-height: 0;
  padding: 2vh 2.5vw 3vh; display: flex; flex-direction: column; align-items: center; gap: 12px; text-align: center; position: relative; transition: opacity .45s, filter .45s; transform: none !important; }
.screen.choice-screen .choice.a { color: #9fd8ff; }
.screen.choice-screen .choice.b { color: #ff8a7e; }
.screen.choice-screen .choice kbd { position: static; width: 62px; height: 62px; border-radius: 50%; display: grid; place-items: center; margin-bottom: 14px;
  font: 300 28px Rajdhani, sans-serif; border: 1px solid currentColor; color: inherit; text-shadow: none; opacity: .8; transition: box-shadow .45s, opacity .45s; }
.screen.choice-screen .choice b { font: 300 clamp(18px, 1.6vw, 26px) Rajdhani, sans-serif; letter-spacing: .32em; text-indent: .32em; color: inherit; text-shadow: 0 0 22px rgba(0,0,0,.9); }
.screen.choice-screen .choice span { font: 600 11px Rajdhani, sans-serif; letter-spacing: .42em; text-indent: .42em; text-transform: uppercase; color: rgba(210,220,232,.55); }
.screen.choice-screen .choice::after { content: ''; margin-top: 10px; width: 70%; height: 1px; background: linear-gradient(90deg, transparent, currentColor, transparent);
  transform: scaleX(.15); opacity: .35; transition: transform .6s cubic-bezier(.2,.7,.2,1), opacity .6s; }
.screen.choice-screen .choices:hover .choice:not(:hover) { opacity: .4; filter: blur(.4px); }
.screen.choice-screen .choice:hover { background: none !important; }
.screen.choice-screen .choice:hover::after { transform: scaleX(1); opacity: .9; }
.screen.choice-screen .choice:hover kbd { opacity: 1; box-shadow: 0 0 30px -4px currentColor, inset 0 0 18px -6px currentColor; }
/* the endings' credits roll (UI.showCredits roll mode), restyled here: thin type, rolls all the way
   through under soft black edges, MAIN MENU as a quiet link instead of a box over the list */
.screen.credits-roll { background: #000; }
.screen.credits-roll::before, .screen.credits-roll::after { content: ''; position: fixed; left: 0; right: 0; height: 22vh; z-index: 1; pointer-events: none; }
.screen.credits-roll::before { top: 0; background: linear-gradient(#000 30%, transparent); }
.screen.credits-roll::after { bottom: 0; background: linear-gradient(transparent, #000 70%); }
.screen.credits-roll .credits.roll { animation: c3-credits 17s linear forwards; gap: 12px; max-width: 980px; }
@keyframes c3-credits { from { transform: translateY(62vh); } to { transform: translateY(calc(-100% + 14vh)); } }
.screen.credits-roll .credits h2 { font: 300 clamp(22px, 2.2vw, 34px) Rajdhani, sans-serif; letter-spacing: .6em; text-indent: .6em; color: #eef3f8; margin: 0 0 18px; }
.screen.credits-roll .credits p { font: 400 15px Rajdhani, sans-serif; letter-spacing: .08em; color: rgba(214,224,236,.72); margin: 0; max-width: 820px; text-align: center; line-height: 1.5; }
.screen.credits-roll .credits h3 { font: 600 11px Rajdhani, sans-serif; letter-spacing: .44em; text-indent: .44em; color: rgba(159,210,255,.75); margin: 30px 0 10px; }
.screen.credits-roll .credits ul.models { gap: 6px 56px; font-size: 13px; }
.screen.credits-roll .credits ul.models b { font-weight: 600; color: rgba(232,238,245,.9); }
.screen.credits-roll .menu { right: 3.2vw; bottom: 3.8vh; z-index: 2; }
.screen.credits-roll .menu button { background: none !important; border: 0 !important; box-shadow: none !important; padding: 6px 0 !important; min-width: 0;
  font: 600 11px Rajdhani, sans-serif !important; letter-spacing: .34em; color: rgba(200,212,226,.5); position: relative; }
.screen.credits-roll .menu button::after { content: ''; position: absolute; left: 0; right: .34em; bottom: 0; height: 1px; background: currentColor; transform: scaleX(0); transform-origin: left; transition: transform .4s; }
.screen.credits-roll .menu button:hover { color: #eef3f8; }
.screen.credits-roll .menu button:hover::after { transform: scaleX(1); }
/* the endings' own skip hint (UI.setSkip): the same quiet type, no key box */
#skip { right: 3.2vw; bottom: 3.8vh; font: 600 11px Rajdhani, sans-serif; letter-spacing: .34em; color: rgba(200,212,226,.42); opacity: 1; }
#skip kbd { border: 0; padding: 0; margin-right: .9em; font-weight: 600; }
/* ending title cards (EndingSystem → UI.showCard) */
#card { background: #000; gap: 0; font-family: Rajdhani, sans-serif; animation: cs-card 2.4s cubic-bezier(.2,.7,.2,1) both; }
#card h1 { font-size: clamp(30px, 4.4vw, 70px); font-weight: 300; letter-spacing: .46em; text-indent: .46em; color: #eef3f8; text-shadow: none; }
#card h1::after { content: ''; display: block; width: 4em; height: 1px; margin: .55em auto .9em; background: linear-gradient(90deg, transparent, rgba(159,210,255,.6), transparent); }
#card p { font-size: clamp(12px, 1vw, 16px); font-weight: 600; letter-spacing: .5em; text-indent: .5em; color: rgba(159,210,255,.75); }
#card p:empty { display: none; }
#card:has(p:empty) h1 { font-size: clamp(24px, 2.8vw, 44px); letter-spacing: .3em; text-indent: .3em; color: #cfd8e2; }
#card:has(p:empty) h1::after { display: none; }
@keyframes cs-card { from { opacity: 0; filter: blur(8px); letter-spacing: .1em; } 40% { opacity: 1; filter: blur(0); } }
`;

/** The cutscene / ending-card styles (EndingSystem calls it before its title cards). */
export function ensureCinemaStyle() {
  if (document.getElementById('cs-style')) return;
  const style = document.createElement('style');
  style.id = 'cs-style';
  style.textContent = CSS;
  document.head.appendChild(style);
}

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
      const next = r.def.shots[r.shot + 1];
      if (next?.in && shot && r.path) this.#snapshot(shot, next.in);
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
    this.#dissolve(dt);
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
    this.#title(title, r.t);
    this.noise.style.opacity = noise * 0.55;
    if (noise > 0) this.#drawNoise();
    this.glitch.style.opacity = glitch && Math.random() < 0.55 ? glitch : 0;
    if (glitch && Math.random() < 0.3) this.#drawGlitch();
  }

  /** C3: shot.in = seconds of cross-dissolve from the last frame of the shot before (3D shots only). */
  #snapshot(shot, dur) {
    const g = this.game;
    const r = this.run;
    // the player camera has moved this frame: put the old shot's last frame back, render it, read it
    const t = r.t;
    r.t = shot.dur;
    this.#aim(shot, g.camera, 0);
    updateStage(g, shot.stage, shot.dur, shot.dur, 0);
    r.t = t;
    g.renderer.render(0);
    const src = g.renderer.renderer.domElement;
    const c = this.xf;
    c.width = src.width;
    c.height = src.height;
    c.getContext('2d').drawImage(src, 0, 0);
    r.xf = { t: 0, dur };
  }

  #dissolve(dt) {
    const x = this.run.xf;
    if (!x) return;
    x.t += dt;
    const k = Math.min(1, x.t / x.dur);
    const a = 1 - k * k * (3 - 2 * k);
    this.xf.style.opacity = a.toFixed(3);
    this.xf.style.filter = `blur(${((1 - a) * 5).toFixed(2)}px)`; // the old shot goes soft as it leaves
    if (k >= 1) this.run.xf = null;
  }

  /** Title cards: breathe in (blur + wide tracking), hold, fade; now and then the signal tears for a frame. */
  #title(f, t) {
    const el = this.title;
    const text = f?.value ?? '';
    if (el.textContent !== text) el.textContent = text;
    if (!f) return;
    const age = t - f.at;
    const dur = f.dur ?? 2;
    const a = Math.min(1, age / 0.7, Math.max(0, (dur - age) / 0.8));
    el.classList.toggle('big', !!f.big);
    el.classList.toggle('red', f.tone === 'red');
    el.style.opacity = a.toFixed(3);
    el.style.filter = a < 1 ? `blur(${((1 - a) * 6).toFixed(2)}px)` : '';
    el.style.setProperty('--ls', `${((f.big ? 0.42 : 0.62) + (1 - a) * 0.22).toFixed(3)}em`);
    el.classList.toggle('tear', a > 0.6 && Math.random() < (f.big ? 0.06 : 0.025));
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
      const c = i % 2 ? 'rgba(255,40,70,.32)' : 'rgba(40,130,255,.36)';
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
      this.skip.firstChild.textContent = next.skippable === 'press' ? 'SPACE  ·  SKIP' : next.skippable ? 'HOLD SPACE  ·  SKIP' : '';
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
    ensureCinemaStyle();
    const el = (tag, cls, parent) => {
      const e = document.createElement(tag);
      if (cls) e.className = cls;
      parent.appendChild(e);
      return e;
    };
    this.root = el('div', '', document.body);
    this.root.id = 'cs';
    this.xf = el('canvas', 'xf', this.root);
    this.black = el('i', 'black', this.root);
    el('i', 'vig', this.root);
    this.archive = new ArchiveFeed(this.root);
    this.noise = el('canvas', '', this.root);
    this.noise.width = 400;
    this.noise.height = 225;
    this.noiseImg = this.noise.getContext('2d').createImageData(400, 225);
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
    this.skip.textContent = def.skippable === 'press' ? 'SPACE  ·  SKIP' : def.skippable ? 'HOLD SPACE  ·  SKIP' : '';
    this.skipBar = el('b', '', this.skip);
  }
}
