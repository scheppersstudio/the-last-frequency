import * as THREE from 'three';
import { events } from '../../core/EventBus.js';

/**
 * N1 cold open (the 5-second hook), ≤10 s, skippable (Space / Enter / E / Esc / click).
 * black → violent radio static → MARA "DAD!" → headlights flash + car crash → an Echo silhouette
 * crosses the headlights → "2049" → wake at the car.
 * Runs with game.state = 'cinematic' so playTime (the 60-second rule clock) and the forest's
 * opening clock wait for it. Own DOM overlay above the HUD and the fade layer.
 */
const T = { scream: 1.3, crash: 2.5, flash: 2.75, echo: 4.1, black: 5.9, title: 6.3, wake: 8.6, end: 9.6 };
const SKIP_KEYS = ['Space', 'Enter', 'KeyE', 'Escape'];
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _up = new THREE.Vector3(0, 1, 0);

export class ColdOpen {
  /** headlight: world pos of the lens; nose: world dir the car faces; onDone(skipped) */
  constructor(game, { headlight, nose, camera, setHeadlight, onDone }) {
    this.game = game;
    this.t = 0;
    this.done = false;
    this.fired = new Set();
    this.setHeadlight = setHeadlight;
    this.onDone = onDone;
    // camera: a given point (on the road) or along the car's nose; looks into the headlight
    if (camera) this.camPos = camera.clone();
    else {
      const n = nose.clone().setY(0).normalize();
      this.camPos = headlight.clone().addScaledVector(n, 7.5).setY(headlight.y + 0.55);
    }
    this.camLook = headlight.clone().add(new THREE.Vector3(0, 0.25, 0));
    // the silhouette crosses the line camera → lens 40 % of the way from the lens, side to side
    const axis = this.camPos.clone().sub(headlight).setY(0);
    const side = new THREE.Vector3().crossVectors(axis.clone().normalize(), _up).normalize();
    const mid = headlight.clone().addScaledVector(axis, 0.4);
    this.echoFrom = mid.clone().addScaledVector(side, -3.5);
    this.echoTo = mid.clone().addScaledVector(side, 3.5);
    this.ground = Math.min(headlight.y - 0.7, this.camPos.y - 1.25);
    this.#buildSilhouette(game);
    this.#buildOverlay();
  }

  start() {
    const g = this.game;
    this.prevState = g.state;
    g.state = 'cinematic';
    g.closeModal?.();
    g.ui.setHudVisible(false);
    g.ui.setPrompt?.(null);
    this.lookYaw = g.player.yaw;
    this.torch = g.flashlight?.on;
    g.flashlight?.toggle?.(false); // only the car's headlight lights the cold open
    g.cameraOverride = (dt, cam) => this.#camera(cam);
    this.skipKey = (e) => {
      if (this.t > 0.4 && (e.type === 'pointerdown' || SKIP_KEYS.includes(e.code))) this.finish(true);
    };
    window.addEventListener('keydown', this.skipKey, true);
    window.addEventListener('pointerdown', this.skipKey, true);
    g.mark?.('cold_open');
  }

  #buildSilhouette(game) {
    // A thin, too-tall figure: black against the glare (unlit, no fog: it reads as a cut-out)
    const mat = new THREE.MeshBasicMaterial({ color: 0x000000, fog: false });
    const fig = new THREE.Group();
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.75, 4, 8), mat);
    torso.position.y = 1.35;
    torso.rotation.z = 0.18; // hunched forward along its walk
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), mat);
    head.position.set(0.2, 1.98, 0);
    // limbs hang from pivots (hip / shoulder) so a swing reads as a stride, not a pair of scissors
    const limb = (len, r, x, y, z) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, y, z);
      const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 3, 6), mat);
      m.position.y = -len / 2 - r;
      pivot.add(m);
      return pivot;
    };
    const armA = limb(0.95, 0.05, 0.22, 1.72, 0.24); // too-long arms, hanging past the knees
    const armB = limb(0.95, 0.05, 0.22, 1.72, -0.24);
    const legA = limb(0.78, 0.075, 0, 0.92, 0.11);
    const legB = limb(0.78, 0.075, 0, 0.92, -0.11);
    fig.add(torso, head, armA, armB, legA, legB);
    fig.visible = false;
    fig.renderOrder = 5;
    this.limbs = { armA, armB, legA, legB };
    this.fig = fig;
    game.scenes?.current?.root?.add(fig);
  }

  #buildOverlay() {
    const el = document.createElement('div');
    el.id = 'n1-coldopen';
    el.style.cssText = 'position:fixed;inset:0;z-index:21;pointer-events:none;font-family:Rajdhani,sans-serif;';
    el.innerHTML = `
      <div data-k="black" style="position:absolute;inset:0;background:#000;opacity:1"></div>
      <canvas data-k="noise" width="320" height="180" style="position:absolute;inset:0;width:100%;height:100%;opacity:0;mix-blend-mode:screen;image-rendering:pixelated"></canvas>
      <div data-k="flash" style="position:absolute;inset:0;background:#fff6e0;opacity:0"></div>
      <div data-k="line" style="position:absolute;left:0;right:0;bottom:16%;text-align:center;color:#e8edf5;font-size:28px;letter-spacing:.06em;opacity:0;text-shadow:0 0 10px #000">
        <span style="color:#8fb6ff;font-weight:700">MARA:</span> DAD!</div>
      <div data-k="title" style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#d8e2f2;font-weight:700;font-size:clamp(64px,12vw,170px);letter-spacing:.32em;opacity:0;text-shadow:0 0 24px rgba(120,160,255,.35)">2049</div>
      <div data-k="skip" style="position:absolute;right:34px;bottom:30px;color:#9aa6b8;font-size:14px;letter-spacing:.3em;opacity:.7">SPACE · SKIP</div>`;
    document.body.appendChild(el);
    this.el = el;
    this.k = Object.fromEntries([...el.querySelectorAll('[data-k]')].map((n) => [n.dataset.k, n]));
    this.noiseCtx = this.k.noise.getContext('2d');
    this.noiseImg = this.noiseCtx.createImageData(320, 180);
  }

  #once(id, at, fn) {
    if (this.t >= at && !this.fired.has(id)) {
      this.fired.add(id);
      fn();
    }
  }

  #noise(level) {
    this.k.noise.style.opacity = String(level);
    if (level <= 0.01) return;
    const d = this.noiseImg.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = Math.random() < 0.5 ? Math.random() * 255 : 0;
      const band = Math.random() < 0.002 ? 255 : v; // rare bright scan streaks
      d[i] = d[i + 1] = d[i + 2] = band;
      d[i + 3] = 255;
    }
    this.noiseCtx.putImageData(this.noiseImg, 0, 0);
  }

  #camera(cam) {
    if (this.t < T.flash || this.t >= T.black) return; // black frames: the camera does not matter
    const s = Math.max(0, 1 - (this.t - T.flash) / 1.2);
    cam.position.copy(this.camPos);
    cam.position.x += (Math.random() - 0.5) * 0.09 * s;
    cam.position.y += (Math.random() - 0.5) * 0.09 * s;
    _m.lookAt(cam.position, this.camLook, _up);
    _q.setFromRotationMatrix(_m);
    cam.quaternion.copy(_q);
  }

  update(dt) {
    if (this.done) return;
    this.t += dt;
    const t = this.t;
    const k = this.k;
    const ev = (name, p) => events.emit(name, p);
    // static: violent at the start, a breath of it under everything after
    this.#once('static', 0.05, () => ev('cutscene:static', { level: 1 }));
    const noise = t < T.crash ? 0.55 + Math.random() * 0.35 : t < T.black ? Math.max(0, 0.35 - (t - T.flash) * 0.3) : t < T.wake ? 0.08 : 0;
    this.#noise(noise);
    this.#once('scream', T.scream, () => {
      this.game.dialogue?.play?.('n_hook_mara');
      k.line.style.opacity = '1';
    });
    if (t > T.scream + 1.4) k.line.style.opacity = '0';
    this.#once('crash', T.crash, () => {
      ev('cutscene:crash');
      this.game.shake?.(0.8);
    });
    // headlights: a white flash, then the scene through the glare
    this.#once('flash', T.flash, () => {
      k.black.style.opacity = '0';
      k.flash.style.opacity = '1';
    });
    if (t > T.flash) k.flash.style.opacity = String(Math.max(0, 1 - (t - T.flash) / 0.5));
    if (t > T.flash && t < T.black) this.setHeadlight?.(t < T.flash + 0.8 ? 1 : 0.6 + Math.random() * 0.4);
    // the Echo crosses the beam
    this.#once('echo', T.echo - 0.15, () => ev('cutscene:echo_pass'));
    const e = (t - T.echo) / 0.85;
    this.fig.visible = e > 0 && e < 1;
    if (this.fig.visible) {
      this.fig.position.lerpVectors(this.echoFrom, this.echoTo, e);
      this.fig.position.y = this.ground;
      this.fig.lookAt(this.echoTo.x, this.ground, this.echoTo.z);
      this.fig.rotateY(-Math.PI / 2);
      const sw = Math.sin(e * Math.PI * 4);
      this.limbs.legA.rotation.z = sw * 0.45;
      this.limbs.legB.rotation.z = -sw * 0.45;
      this.limbs.armA.rotation.z = -sw * 0.3 + 0.15;
      this.limbs.armB.rotation.z = sw * 0.3 + 0.15;
    }
    // black → 2049
    this.#once('black', T.black, () => {
      k.black.style.transition = 'opacity .15s';
      k.black.style.opacity = '1';
      this.setHeadlight?.(null);
    });
    this.#once('title', T.title, () => {
      ev('cutscene:sting');
      k.title.style.transition = 'opacity .5s, letter-spacing 2.4s ease-out';
      k.title.style.opacity = '1';
      k.title.style.letterSpacing = '.5em';
    });
    this.#once('titleOut', T.wake - 0.7, () => (k.title.style.opacity = '0'));
    if (t >= T.end) this.finish(false);
  }

  /** Hand-off: camera back to Elias at the car, fade in. Safe to call twice. */
  finish(skipped) {
    if (this.done) return;
    this.done = true;
    const g = this.game;
    window.removeEventListener('keydown', this.skipKey, true);
    window.removeEventListener('pointerdown', this.skipKey, true);
    this.fig.removeFromParent();
    this.fig.traverse((o) => o.geometry?.dispose());
    this.setHeadlight?.(null);
    if (skipped) {
      g.dialogue?.clear?.();
      events.emit('cutscene:whoosh');
    }
    g.cameraOverride = null;
    if (this.torch) g.flashlight?.toggle?.(true);
    // fade the overlay out over the scene (our own black layer, so the shared fade is untouched)
    const el = this.el;
    this.k.title.style.opacity = '0';
    this.k.line.style.opacity = '0';
    this.k.noise.style.opacity = '0';
    this.k.skip.style.opacity = '0';
    this.k.black.style.transition = 'opacity 1.6s ease';
    this.k.black.style.opacity = '1';
    void el.offsetWidth;
    this.k.black.style.opacity = '0';
    setTimeout(() => el.remove(), 1700);
    g.mark?.(skipped ? 'cold_open_skipped' : 'cold_open_done');
    this.onDone?.(skipped);
  }
}
