import * as THREE from 'three';
import { Howler } from 'howler';
import { MECHANICS } from '../systems/Tutorial.js';
import { QUALITY_LEVELS, QUALITY_PRESETS } from '../core/Quality.js';
import { MODEL_CREDITS, TEAM_CREDITS } from '../data/credits.js';
import { pathX, heightAt } from '../world/forest/layout.js';
import { events } from '../core/EventBus.js';
import './menu.css';

/** Cinematic loop length (s). */
const LOOP = 80;
/** Broadcast tower (same formula as ForestScene's TOWER_X / TOWER_Z). */
const TOWER = { x: pathX(-58) - 7.5, z: -58 };
/** Camera path over the forest road: [offset from the road centre, z, height above the ground]. */
const KEYS = [
  [-0.7, 11, 0.5], [-0.9, 5, 0.62], [-1.0, -1, 0.85], [-0.6, -7, 1.3], [-0.4, -12.5, 2.5],
  [0.2, -19, 1.7], [0.5, -26, 1.5], [0.1, -33, 1.7], [-0.3, -40.5, 2.7], [-0.6, -46, 2.2], [-1.2, -50, 2.0],
];
const FOV = 55;
const TIPS = [
  'Press R to scan — the radio shows what they hid.',
  'Crouch (C) to move silently past Sleepers.',
  'Hold left mouse to charge the Resonance Cannon.',
  'Follow the signal. The scanner points the way.',
  'Echoes are only static. Break the pattern and they dissolve.',
];
/** Matches the real bindings (Player, WeaponSystem, ScannerSystem, InteractionSystem, Game). */
const CONTROLS = [
  ['W A S D', 'Move'], ['Mouse', 'Look'], ['Arrow keys', 'Look (keyboard)'], ['Shift', 'Sprint'], ['Space', 'Jump'],
  ['C / Ctrl', 'Crouch (move silently)'], ['E', 'Interact · hide / leave a hiding spot'], ['Space (hidden)', 'Hold your breath'],
  ['F', 'Flashlight'], ['R', 'Radio scanner · hold on an Echo to tune'], ['V', 'Radio on / off · its static makes noise (Echoes hear it)'],
  ['Left mouse', 'Shoot · hold to charge the cannon'], ['Right mouse', 'Scanner up: throw a lure · down: stun the tuned frequency'],
  ['E (quick-time)', 'Mash: break free / force a door · timed: dodge when the ring hits the mark'], ['1 / 2 · Wheel', 'Switch weapon'], ['Esc', 'Pause'], ['?', 'Help (pause)'],
  ['Controller', 'L stick move · R stick look · RT shoot · LT lure / stun · A jump · B crouch · X interact / QTE · Y scanner · LB light · RB radio · L3 sprint · D-pad weapon · Start pause'],
];

const _v = new THREE.Vector3();
const _d = new THREE.Vector3();
const _look = new THREE.Vector3();
const smooth = (a, b, x) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const rand = (a, b) => a + Math.random() * (b - a);

/**
 * Title screen, pause menu and loading screen (12M). The real forest renders behind the title
 * with a slow camera path (cameraOverride), fog/grain/ripple/lightning overlays, a left-aligned
 * logo with a periodic signal glitch, a text menu (red focus bar, keyboard + mouse), a music
 * waveform and side panels (settings / controls / credits). Screens are mounted through
 * ui.mountScreen so ui.hideScreen() removes them like the built-in ones; buttons keep data-a.
 */
export class MainMenu {
  constructor(game) {
    this.game = game;
    this.t = 0;
    this.push = -1;
    this.bg = null;
    this.tex = makeTextures();
  }

  // --- cinematic background ----------------------------------------------------------------

  startCinematic() {
    const g = this.game;
    if (this.bg) return;
    this.curve ??= new THREE.CatmullRomCurve3(
      KEYS.map(([o, z, h]) => new THREE.Vector3(pathX(z) + o, heightAt(pathX(z) + o, z) + h, z)), false, 'centripetal');
    this.towerTop = new THREE.Vector3(TOWER.x, heightAt(TOWER.x, TOWER.z) + 31, TOWER.z);
    this.t = rand(0, LOOP * 0.15);
    this.push = -1;
    this.nextFlash = rand(14, 26);
    this.nextRipple = rand(4, 8);
    this.flashT = -1;
    const env = g.environment;
    this.light = { moon: env.moonLight.intensity, hemi: env.hemi?.intensity ?? 0 };
    this.saved = { fov: g.camera.fov, flash: g.flashlight.on };
    g.flashlight.on = false; // no camera-mounted torch on the drone shot
    g.viewModel.anchor.visible = false;
    const q = g.renderer.quality;
    this.restoreLevel = q.level === 'high' ? 'high' : null; // the menu runs at Medium at most
    if (this.restoreLevel) q.set('medium', { auto: true });

    const bg = document.createElement('div');
    bg.id = 'mm-bg';
    bg.style.setProperty('--fog', `url(${this.tex.fog})`);
    bg.style.setProperty('--fog2', `url(${this.tex.fog2})`);
    bg.innerHTML = '<div class="mm-fog a"></div><div class="mm-fog b"></div><div class="mm-sky"><i class="mm-ripple"></i></div>'
      + '<div class="mm-flash"></div><div class="mm-shade"></div><div class="mm-black"></div>';
    document.body.appendChild(bg);
    this.bg = bg;
    this.bgEl = { sky: bg.querySelector('.mm-sky'), ripple: bg.querySelector('.mm-ripple'), flash: bg.querySelector('.mm-flash'), black: bg.querySelector('.mm-black') };
    this.override = (dt, cam) => this.#updateCamera(dt, cam);
    g.cameraOverride = this.override;
  }

  stopCinematic() {
    if (!this.bg) return;
    const g = this.game;
    if (g.cameraOverride === this.override) g.cameraOverride = null;
    g.camera.fov = this.saved.fov;
    g.camera.updateProjectionMatrix();
    g.flashlight.on = this.saved.flash;
    g.viewModel.anchor.visible = !g.viewModel.hidden;
    this.#endFlash(); // lights are only touched while a flash runs (the next scene may be lit differently)
    if (this.restoreLevel) g.renderer.quality.set(this.restoreLevel, { auto: true });
    this.restoreLevel = null;
    this.bg.remove();
    this.bg = null;
    this.push = -1;
  }

  #updateCamera(dt, cam) {
    this.t += dt;
    const u = (this.t % LOOP) / LOOP;
    const s = u * 0.88 + smooth(0, 1, u) * 0.12;
    const pos = this.curve.getPointAt(s, _v);
    const t = this.t;
    pos.x += Math.sin(t * 0.37) * 0.06 + Math.sin(t * 1.3) * 0.01;
    pos.y += Math.sin(t * 0.53) * 0.05;
    // look down the road early, then lift towards the tower's lights and the relay station beyond
    this.curve.getPointAt(Math.min(1, s + 0.14), _look);
    _look.y += 0.9;
    _look.lerp(this.towerTop, 0.18 + smooth(0.05, 0.95, s) * 0.6);
    _look.y -= smooth(0.7, 1, s) * 8;
    let fov = FOV;
    if (this.push >= 0) {
      this.push = Math.min(1, this.push + dt / 1.8);
      const k = this.push * this.push;
      _d.subVectors(_look, pos).normalize();
      pos.addScaledVector(_d, k * 9);
      fov -= k * 12;
    }
    cam.position.copy(pos);
    cam.lookAt(_look);
    cam.rotateZ(Math.sin(t * 0.21) * 0.008);
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    // loop seam: a short dip to black
    const black = Math.max(smooth(0.972, 0.995, u), 1 - smooth(0.004, 0.03, u));
    this.bgEl.black.style.opacity = black.toFixed(3);
    this.bgEl.black.style.visibility = black > 0.002 ? 'visible' : 'hidden';

    // lightning: rare double flash, thunder a moment later
    this.nextFlash -= dt;
    if (this.nextFlash <= 0 && black < 0.1 && this.push < 0) {
      this.nextFlash = rand(22, 48);
      this.flashT = 0;
      const a = this.game.audio;
      if (a.unlocked) setTimeout(() => this.bg && a.play('amb_thunder_far', { volume: 0.45 }), rand(900, 1800));
    }
    if (this.flashT >= 0) {
      this.flashT += dt;
      const f = this.flashT;
      const k = f < 0.07 ? 1 : f < 0.16 ? 0.15 : f < 0.24 ? 0.75 : Math.max(0, 0.75 - (f - 0.24) * 2.2);
      this.#setLightning(k);
      if (f > 0.6) this.#endFlash();
    }
    // faint blue signal ripple out of the tower top across the sky
    this.nextRipple -= dt;
    if (this.nextRipple <= 0) {
      this.nextRipple = rand(11, 19);
      _v.copy(this.towerTop).project(cam);
      const r = this.bgEl.ripple;
      const inView = _v.z < 1 && Math.abs(_v.x) < 1.3;
      r.style.left = `${((inView ? _v.x : rand(-0.2, 0.6)) + 1) * 50}%`;
      r.style.top = `${(1 - (inView ? _v.y : 0.6)) * 50}%`;
      r.classList.remove('go');
      this.bgEl.sky.classList.add('on');
      void r.offsetWidth;
      r.classList.add('go');
      clearTimeout(this.rippleOff);
      this.rippleOff = setTimeout(() => this.bgEl?.sky.classList.remove('on'), 5600);
    }
  }

  #endFlash() {
    if (this.flashT >= 0) this.#setLightning(0);
    this.flashT = -1;
  }

  #setLightning(k) {
    const env = this.game.environment;
    if (!this.light) return;
    env.moonLight.intensity = this.light.moon * (1 + k * 7);
    if (env.hemi) env.hemi.intensity = this.light.hemi * (1 + k * 2.5);
    if (!this.bgEl) return;
    this.bgEl.flash.style.opacity = (k * 0.4).toFixed(3);
    this.bgEl.flash.style.visibility = k > 0.002 ? 'visible' : 'hidden';
  }

  /** NEW GAME / CONTINUE: camera pushes into the fog while the screen fades to black. */
  async pushIn() {
    this.#sound('start');
    this.#endFlash();
    this.root?.classList.add('leaving');
    this.bg?.classList.add('push');
    if (this.bg) this.push = 0;
    await this.game.ui.fadeOut(1.7);
  }

  // --- screens ---------------------------------------------------------------------------

  /** CLICK TO START gate (the browser needs a gesture before audio and pointer lock). */
  showStart(onStart) {
    const root = this.#root('start', `${this.#logo()}<p class="mm-cta">CLICK TO START</p>`);
    let done = false;
    const go = (e) => {
      if (done || (e.type === 'keydown' && (e.repeat || /^F\d+$/.test(e.key)))) return;
      done = true;
      e.preventDefault();
      e.stopPropagation();
      onStart();
    };
    root.addEventListener('click', go);
    window.addEventListener('keydown', go);
    this.#mount(root, () => window.removeEventListener('keydown', go));
  }

  /** Main menu. h: {new, continue (null = no checkpoint), change(key, value)}. */
  showTitle(h) {
    const items = [['new', 'NEW GAME'], h.continue ? ['continue', 'CONTINUE'] : null, h.chapters ? ['chapters', 'CHAPTERS'] : null, ['settings', 'SETTINGS'], ['controls', 'CONTROLS'], ['credits', 'CREDITS']].filter(Boolean);
    const root = this.#root('title', `${this.#logo()}${this.#menu(items)}<canvas class="mm-wave"></canvas>`,
      '<div class="mm-foot l">Team Scheppers · AI Game Making 2026</div><div class="mm-foot r">v0.9 · Headphones recommended</div>');
    this.#mount(root, () => {}); // mount first: the old screen's cleanup clears keyOff, then wire this one's keys
    this.#wireMenu(root, h);
    this.#startWave(root.querySelector('.mm-wave'));
  }

  /** Pause menu. h: {resume, restart, menu, change(key, value)}. */
  showPause(h) {
    const items = [['resume', 'RESUME'], ['restart', 'RESTART FROM CHECKPOINT'], ['help', '? HELP'], ['settings', 'SETTINGS'], ['controls', 'CONTROLS'], ['menu', 'MAIN MENU']];
    const root = this.#root('pause', `<div class="mm-paused"><i></i>PAUSED</div>${this.#menu(items)}`);
    this.#mount(root, () => {}); // mount first: the old screen's cleanup clears keyOff, then wire this one's keys
    this.#wireMenu(root, h);
  }

  /**
   * Loading screen with rotating tips. Returns {set(k 0..1), done(), ready(onClick)}.
   * Progress: the asset loader's item count plus the scene load stages; the bar eases towards it.
   */
  showLoading() {
    const g = this.game;
    const root = document.createElement('div');
    root.id = 'loading';
    root.className = 'screen mm mm-loading';
    root.innerHTML = `<div class="mm-ltitle">THE LAST FREQUENCY</div>
      <div class="mm-tip"><b>TIP</b><span></span></div>
      <div class="mm-bar"><i></i></div>
      <div class="mm-lrow"><span class="mm-lstate"><s></s>TUNING SIGNAL</span><span class="mm-pct">0%</span></div>`;
    const tipEl = root.querySelector('.mm-tip span');
    const bar = root.querySelector('.mm-bar i');
    const pct = root.querySelector('.mm-pct');
    let tip = (Math.random() * TIPS.length) | 0;
    const showTip = () => {
      tipEl.classList.remove('in');
      void tipEl.offsetWidth;
      tipEl.textContent = TIPS[tip++ % TIPS.length];
      tipEl.classList.add('in');
    };
    showTip();
    let target = 0.04;
    let shown = 0;
    let stage = 0.04;
    const mgr = g.loader?.manager;
    const prevProgress = mgr?.onProgress;
    if (mgr) mgr.onProgress = (url, n, total) => {
      prevProgress?.(url, n, total);
      target = Math.max(target, stage + (n / Math.max(1, total)) * 0.45);
    };
    const offs = [
      events.on('scene:loading', () => (stage = Math.max(stage, 0.1), target = Math.max(target, 0.1))),
      events.on('scene:loaded', () => (stage = Math.max(stage, 0.92), target = Math.max(target, 0.92))),
    ];
    const startT = performance.now();
    let raf = 0;
    const frame = () => {
      // time creep keeps the bar alive while the scene builds (never past the next real stage)
      const creep = Math.min(0.85, stage + (1 - Math.exp(-(performance.now() - startT) / 4000)) * 0.5);
      const want = Math.max(target, Math.min(creep, target + 0.3));
      shown += (want - shown) * 0.08;
      bar.style.transform = `scaleX(${shown.toFixed(4)})`;
      pct.textContent = `${Math.round(shown * 100)}%`;
      raf = requestAnimationFrame(frame);
    };
    frame();
    const tipTimer = setInterval(showTip, 3800);
    this.#mount(root, () => {
      cancelAnimationFrame(raf);
      clearInterval(tipTimer);
      if (mgr) mgr.onProgress = prevProgress;
      offs.forEach((off) => off());
    });
    return {
      set: (k) => {
        stage = Math.max(stage, k);
        target = Math.max(target, k);
      },
      /** Load finished: fill the bar; the screen stays at least 2.2 s so a tip can be read. */
      done: () => {
        target = 1;
        stage = 1;
        root.querySelector('.mm-lstate').lastChild.textContent = 'SIGNAL LOCKED';
        const left = Math.max(650, 2200 - (performance.now() - startT));
        return new Promise((r) => setTimeout(r, left));
      },
      ready: (onClick) => {
        root.classList.add('ready');
        root.querySelector('.mm-lstate').lastChild.textContent = 'CLICK TO CONTINUE';
        root.addEventListener('click', (e) => (e.stopPropagation(), onClick()));
      },
    };
  }

  // --- building blocks -------------------------------------------------------------------

  #logo() {
    return `<div class="mm-logo"><h1><span data-t="THE LAST">THE LAST</span><span data-t="FREQUENCY">FREQUENCY</span></h1>
      <p class="mm-tag">The world is going silent. Something is calling.</p></div>`;
  }

  #menu(items) {
    return `<div class="menu mm-menu">${items.map(([a, label], i) =>
      `<button data-a="${a}" style="--i:${i}"><span>${label}</span></button>`).join('')}</div>`;
  }

  /** Screen root: .screen.mm.<kind> with the left column, the side panel and the glitch timer. */
  #root(kind, inner, outer = '') {
    const root = document.createElement('div');
    root.className = `screen mm ${kind}`;
    root.style.setProperty('--grunge', `url(${this.tex.grunge})`);
    root.innerHTML = `<div class="mm-col">${inner}</div>${outer}<div class="mm-panel hidden"></div>`;
    // AudioManager ticks every button on the document: the menu plays its own sounds instead
    root.addEventListener('pointerover', (e) => {
      e.stopPropagation();
      const b = e.target.closest?.('.mm-panel button');
      if (b && !b.contains(e.relatedTarget)) this.#sound('tick', 0.5);
    });
    return root;
  }

  #mount(root, cleanup) {
    const logo = root.querySelector('.mm-logo h1');
    let timer = 0;
    const glitch = () => {
      logo.classList.remove('glitch');
      void logo.offsetWidth;
      logo.classList.add('glitch');
      timer = setTimeout(glitch, rand(6000, 10000));
    };
    if (logo) timer = setTimeout(glitch, rand(2500, 4500));
    this.root = root;
    this.game.ui.mountScreen(root, () => {
      clearTimeout(timer);
      cleanup();
      this.keyOff?.();
      this.keyOff = null;
      if (this.root === root) this.root = null;
    });
  }

  #wireMenu(root, h) {
    const buttons = [...root.querySelectorAll('.mm-menu button')];
    let focus = 0;
    const setFocus = (i, sound = true) => {
      i = (i + buttons.length) % buttons.length;
      if (i === focus && buttons[i].classList.contains('on')) return;
      focus = i;
      buttons.forEach((b, j) => b.classList.toggle('on', j === i));
      if (sound) this.#sound('tick');
    };
    setFocus(0, false);
    const run = (a) => {
      if (a === 'settings' || a === 'controls' || a === 'credits' || a === 'help' || a === 'chapters') {
        this.#sound('click');
        return this.#panel(root, a, h);
      }
      if (a === 'close') {
        this.#sound('click');
        return this.#panel(root, null, h);
      }
      if (a !== 'new' && a !== 'continue') this.#sound('click');
      h[a]?.();
    };
    buttons.forEach((b, i) => b.addEventListener('pointerenter', () => setFocus(i)));
    root.addEventListener('click', (e) => {
      e.stopPropagation();
      const b = e.target.closest?.('button[data-a]');
      if (b) run(b.dataset.a);
    });
    const onKey = (e) => {
      if (e.repeat && (e.code === 'Enter' || e.code === 'Space')) return;
      const list = root.querySelector('.mm-panel:not(.hidden) .mm-chapters');
      if (list && /^(KeyW|KeyS|ArrowUp|ArrowDown|Enter|NumpadEnter|Space)$/.test(e.code)) {
        const items = [...list.querySelectorAll('button')];
        const at = Math.max(0, items.findIndex((b) => b.classList.contains('on')));
        if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') items[at].click();
        else {
          const n = (at + (e.code === 'KeyW' || e.code === 'ArrowUp' ? -1 : 1) + items.length) % items.length;
          items.forEach((b, j) => b.classList.toggle('on', j === n));
          this.#sound('tick');
        }
        return e.preventDefault();
      }
      if (e.code === 'KeyW' || e.code === 'ArrowUp') setFocus(focus - 1);
      else if (e.code === 'KeyS' || e.code === 'ArrowDown') setFocus(focus + 1);
      else if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') run(buttons[focus].dataset.a);
      else if (e.key === '?' && root.querySelector('button[data-a="help"]')) run('help');
      else if (e.code === 'Escape' || e.code === 'Backspace') {
        if (root.querySelector('.mm-panel:not(.hidden)')) run('close');
        else return;
      } else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    this.keyOff = () => window.removeEventListener('keydown', onKey);
  }

  /** Right-hand glass panel: settings / controls / credits (null closes it). */
  #panel(root, kind, h) {
    const p = root.querySelector('.mm-panel');
    root.querySelectorAll('.mm-menu button').forEach((b) => b.classList.toggle('open', b.dataset.a === kind));
    if (!kind || p.dataset.kind === kind) {
      p.classList.add('hidden');
      p.dataset.kind = '';
      return;
    }
    const g = this.game;
    p.dataset.kind = kind;
    let body = '';
    if (kind === 'settings') {
      const s = g.settings;
      const level = this.restoreLevel ?? g.renderer.quality.level;
      const slider = (k, label, min = 0, max = 1) =>
        `<label><span>${label}<em>${fmt(k, s[k])}</em></span><input type="range" data-s="${k}" min="${min}" max="${max}" step="0.05" value="${s[k]}"></label>`;
      body = `<div class="settings">${slider('volume', 'MASTER VOLUME')}${slider('musicVolume', 'MUSIC')}${slider('sfxVolume', 'SOUND EFFECTS')}
        ${slider('voiceVolume', 'VOICE')}${slider('sensitivity', 'MOUSE SENSITIVITY', 0.3, 2.5)}
        <div class="quality"><span>QUALITY</span>${QUALITY_LEVELS.map((l) =>
          `<button data-q="${l}" class="${l === level ? 'active' : ''}">${QUALITY_PRESETS[l].label.toUpperCase()}</button>`).join('')}</div></div>`;
    } else if (kind === 'chapters') {
      // presenter checkpoints (local only, data/chapters.js)
      body = `<div class="mm-chapters">${(h.chapterList ?? []).map(([t, d], i) =>
        `<button data-ch="${i}" class="${i === 0 ? 'on' : ''}"><b>${esc(t)}</b><span>${esc(d)}</span></button>`).join('')}</div>`;
    } else if (kind === 'controls') {
      body = `<div class="mm-keys">${CONTROLS.map(([k, d]) => `<kbd>${k}</kbd><span>${d}</span>`).join('')}</div>`;
    } else if (kind === 'help') {
      // N2b: every control + how the new mechanics work
      body = `<div class="mm-help"><div class="mm-keys">${CONTROLS.map(([k, d]) => `<kbd>${k}</kbd><span>${d}</span>`).join('')}</div>
        <h3>HOW TO SURVIVE</h3><dl>${MECHANICS.map(([t, d]) => `<dt>${esc(t)}</dt><dd>${esc(d)}</dd>`).join('')}</dl></div>`;
    } else {
      body = `<div class="mm-credits">${TEAM_CREDITS.map((t) => `<p>${esc(t)}</p>`).join('')}
        <h3>3D MODELS</h3><ul>${MODEL_CREDITS.map((m) => `<li><b>${esc(m.title)}</b> · ${esc(m.author)} · ${esc(m.licence)}</li>`).join('')}</ul>
        <p class="dim">Full list: CREDITS.md</p></div>`;
    }
    p.innerHTML = `<h2><i></i>${kind === 'help' ? 'HELP' : kind.toUpperCase()}</h2>${body}<button class="mm-close" data-a="close">BACK <kbd>ESC</kbd></button>`;
    p.classList.remove('hidden');
    p.classList.remove('in');
    void p.offsetWidth;
    p.classList.add('in');
    p.querySelectorAll('[data-ch]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      this.#sound('click');
      h.chapters?.(Number(b.dataset.ch));
    }));
    p.querySelectorAll('[data-s]').forEach((el) => el.addEventListener('input', () => {
      h.change?.(el.dataset.s, Number(el.value));
      el.parentElement.querySelector('em').textContent = fmt(el.dataset.s, Number(el.value));
    }));
    p.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      this.#sound('click');
      const q = g.renderer.quality;
      q.set(b.dataset.q);
      if (this.bg && b.dataset.q === 'high') {
        this.restoreLevel = 'high';
        q.set('medium', { auto: true });
      } else if (this.bg) this.restoreLevel = null;
      p.querySelectorAll('[data-q]').forEach((x) => x.classList.toggle('active', x === b));
    }));
  }

  // --- waveform + sounds -----------------------------------------------------------------

  #startWave(canvas) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = 300 * dpr;
    canvas.height = 40 * dpr;
    const g = canvas.getContext('2d');
    let last = 0;
    const loop = (now) => {
      if (!canvas.isConnected) return;
      if (now - last > 30) { // ~30 Hz is plenty for a thin line
        last = now;
        this.#drawWave(g, canvas.width, canvas.height, now / 1000, dpr);
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  #drawWave(g, w, h, t, dpr) {
    const an = this.#analyser();
    if (an) an.getByteTimeDomainData(this.waveBuf);
    g.clearRect(0, 0, w, h);
    g.lineJoin = 'round';
    g.beginPath();
    const n = this.waveBuf?.length ?? 0;
    for (let x = 0; x <= w; x += 2 * dpr) {
      const u = x / w;
      let v = an ? ((this.waveBuf[(u * n * 0.6) | 0] - 128) / 128) * 3.2 : 0;
      v += Math.sin(u * 40 + t * 4) * 0.05 + (Math.random() - 0.5) * 0.05;
      v = Math.max(-1, Math.min(1, v)) * Math.sin(Math.PI * u);
      const y = h / 2 + v * h * 0.45;
      x === 0 ? g.moveTo(x, y) : g.lineTo(x, y);
    }
    g.lineWidth = 4 * dpr; // soft glow pass, then the bright core
    g.strokeStyle = 'rgba(80, 160, 255, 0.22)';
    g.stroke();
    g.lineWidth = 1.3 * dpr;
    g.strokeStyle = 'rgba(190, 225, 255, 0.9)';
    g.stroke();
  }

  /** Analyser tapped off Howler's master bus (menu music + ambience), once audio is unlocked. */
  #analyser() {
    if (this.an) return this.an;
    const a = this.game.audio;
    if (!a.unlocked) return null;
    const ctx = a.context();
    if (!ctx || Howler.ctx !== ctx || !Howler.masterGain) return null;
    const an = ctx.createAnalyser();
    an.fftSize = 1024;
    an.smoothingTimeConstant = 0.5;
    Howler.masterGain.connect(an);
    const sink = ctx.createGain();
    sink.gain.value = 0;
    an.connect(sink).connect(ctx.destination);
    this.an = an;
    this.waveBuf = new Uint8Array(an.fftSize);
    return an;
  }

  /** 'tick' soft static (focus), 'click' deeper thump (select), 'start' (New Game). */
  #sound(kind, vol = 1) {
    const a = this.game.audio;
    if (!a.unlocked) return;
    if (kind === 'start' && a.has?.('ui_start_game')) {
      a.play('ui_start_game', { volume: 0.8 });
      return;
    }
    const ctx = a.context();
    if (!ctx || !a.out || !a.noiseBuf) return;
    const t = ctx.currentTime;
    const env = (gain, peak, len) => {
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + len);
    };
    const noise = (freq, type, q, peak, len) => {
      const src = ctx.createBufferSource();
      src.buffer = a.noiseBuf;
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      const gn = ctx.createGain();
      env(gn, peak, len);
      src.connect(f).connect(gn).connect(a.out);
      src.start(t, Math.random() * 1.5, len + 0.02);
    };
    if (kind === 'tick') noise(rand(3200, 4400), 'bandpass', 1.4, 0.07 * vol, 0.045);
    else {
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(150, t);
      o.frequency.exponentialRampToValueAtTime(52, t + 0.13);
      const gn = ctx.createGain();
      env(gn, 0.22 * vol, 0.16);
      o.connect(gn).connect(a.out);
      o.start(t);
      o.stop(t + 0.2);
      noise(900, 'lowpass', 0.7, 0.12 * vol, 0.05);
    }
  }
}

function fmt(k, v) {
  return k === 'sensitivity' ? `${v.toFixed(2)}×` : `${Math.round(v * 100)}`;
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/** Tiny generated textures (data URLs): soft fog blobs, film grain, worn-paint mask for the logo. */
function makeTextures() {
  const make = (w, h, px) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const [v, a] = px(x, y);
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = a;
    }
    g.putImageData(img, 0, 0);
    return { c, g };
  };
  const fogPx = (w, h) => (x, y) => {
    // tileable horizontally: blend with the wrapped copy
    const r = Math.random();
    const edge = Math.sin((y / h) * Math.PI);
    return [255, Math.round(r * r * 255 * edge)];
  };
  const fog = make(48, 14, fogPx(48, 14)).c.toDataURL();
  const fog2 = make(28, 10, fogPx(28, 10)).c.toDataURL();
    const { c, g } = make(256, 96, () => [255, 255]);
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 1700; i++) {
    g.fillStyle = `rgba(0,0,0,${rand(0.15, 0.7).toFixed(2)})`;
    g.fillRect(Math.random() * 256, Math.random() * 96, rand(0.6, 2.2), rand(0.6, 2.2));
  }
  for (let i = 0; i < 26; i++) {
    g.fillStyle = `rgba(0,0,0,${rand(0.25, 0.55).toFixed(2)})`;
    g.fillRect(Math.random() * 256, Math.random() * 96, rand(6, 34), rand(0.5, 1.2));
  }
  return { fog, fog2, grunge: c.toDataURL() };
}
