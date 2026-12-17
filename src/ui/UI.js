import { QUALITY_LEVELS, QUALITY_PRESETS } from '../core/Quality.js';
import { MODEL_CREDITS, TEAM_CREDITS } from '../data/credits.js';
import { events } from '../core/EventBus.js';

/** DOM overlay: crosshair, prompt, subtitles, objective, fades, title/pause screens. */
export class UI {
  constructor() {
    const root = document.getElementById('ui');
    root.classList.add('hud-off');
    // cutscenes and the cold open: no gameplay HUD at all (subtitles stay); style.css 'in-cutscene'
    events.on('cutscene:start', () => document.body.classList.add('in-cutscene'));
    events.on('cutscene:end', () => document.body.classList.remove('in-cutscene'));
    root.innerHTML = `
      <div id="crosshair" class="hidden"></div>
      <div id="prompt" class="hidden"></div>
      <div id="objective" class="hidden"><div class="label">CURRENT OBJECTIVE</div><div class="title"></div><div class="text"></div></div>
      <div id="hint" class="hidden"></div>
      <div id="toast" class="hidden"></div>
      <div id="scanner" class="hidden"><div class="head"><span>SIGNAL SCANNER</span><span class="val">--</span></div><canvas width="240" height="64"></canvas></div>
      <div id="health" class="hidden"><div class="label">VITALS</div><div class="bar"><i></i></div><span class="val">100</span></div>
      <div id="charges" class="hidden"><div id="weapons"><div class="w" data-w="emitter"><kbd>1</kbd><span>EMITTER</span><b>6/6</b></div><div class="w" data-w="cannon"><kbd>2</kbd><span>RESONANCE</span><b>5/8</b></div></div><div class="label">SIGNAL EMITTER</div><div class="row"><span class="num">6</span><span class="max">/ 6</span></div><div class="cells"></div><div class="chargebar"><i></i></div></div>
      <div id="bossbar" class="hidden"><div class="name">THE LISTENER</div><div class="bar"><i></i><s></s><s></s></div></div>
      <div id="damage"></div>
      <div id="subtitle" class="hidden"><span class="speaker"></span><span class="line"></span></div>`;
    this.el = {
      crosshair: root.querySelector('#crosshair'),
      prompt: root.querySelector('#prompt'),
      objective: root.querySelector('#objective'),
      subtitle: root.querySelector('#subtitle'),
      subSpeaker: root.querySelector('#subtitle .speaker'),
      subLine: root.querySelector('#subtitle .line'),
      hint: root.querySelector('#hint'),
      toast: root.querySelector('#toast'),
      scanner: root.querySelector('#scanner'),
      scanVal: root.querySelector('#scanner .val'),
      wave: root.querySelector('#scanner canvas'),
      fade: document.getElementById('fade'),
    };
    this.screen = null;
  }

  setHudVisible(v) {
    this.el.crosshair.classList.toggle('hidden', !v);
    if (!v) this.el.prompt.classList.add('hidden');
    document.getElementById('ui').classList.toggle('hud-off', !v);
    document.body.classList.toggle('hud-off', !v);
    this.hudVisible = v;
  }

  setPrompt(text) {
    this.el.crosshair.classList.toggle('focus', !!text);
    if (!text || !this.hudVisible) {
      this.el.prompt.classList.add('hidden');
      return;
    }
    this.el.prompt.innerHTML = `<kbd>E</kbd>${escapeHtml(text)}`;
    this.el.prompt.classList.remove('hidden');
  }

  /** Top-right objective box. title is the mission name (may be empty). */
  setObjective(text, title = '') {
    const o = this.el.objective;
    o.classList.toggle('hidden', !text);
    if (!text) return;
    o.querySelector('.title').textContent = title.toUpperCase();
    o.querySelector('.title').classList.toggle('hidden', !title);
    o.querySelector('.text').textContent = text;
    o.classList.remove('updated');
    void o.offsetWidth;
    o.classList.add('updated');
  }

  /**
   * Bottom-centre subtitle. The speaker is always shown in caps ("MARA:").
   * radio: static/glitch styling + characters resolving out of noise; whisper: faint italic;
   * clear: a radio line that resolves fast and stays clean (the signal getting stronger).
   */
  setSubtitle(text, speaker, { radio = false, whisper = false, clear = false } = {}) {
    const el = this.el.subtitle;
    clearInterval(this.glitchTimer);
    el.classList.toggle('hidden', !text);
    if (!text) return;
    el.classList.toggle('radio', radio);
    el.classList.toggle('whisper', whisper);
    el.classList.toggle('clear', clear);
    this.el.subSpeaker.textContent = speaker ? `${String(speaker).toUpperCase()}:` : '';
    const line = this.el.subLine;
    if (!radio) {
      line.textContent = text;
      return;
    }
    // Resolve the line out of static over ~0.45 s, then glitch a character now and then.
    const glyphs = '▒░▓#/\\|=-_~';
    const start = performance.now();
    const render = () => {
      const k = Math.min(1, (performance.now() - start) / (clear ? 220 : 450));
      let out = '';
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        const settled = i / text.length < k;
        const flick = !clear && settled && k >= 1 && ch !== ' ' && Math.random() < 0.012;
        out += !settled || flick ? (ch === ' ' ? ' ' : glyphs[(Math.random() * glyphs.length) | 0]) : ch;
      }
      line.textContent = out;
    };
    render();
    this.glitchTimer = setInterval(render, 55);
  }

  /** Centre hint, e.g. "[R] SCANNER". Keys in [brackets] are drawn as key caps. */
  setHint(text) {
    this.el.hint.classList.toggle('hidden', !text);
    if (text) this.el.hint.innerHTML = escapeHtml(text).replace(/\[([^\]]+)\]/g, '<kbd>$1</kbd>');
  }

  /** Short notification below the objective box. */
  toast(text, seconds = 3) {
    const t = this.el.toast;
    t.textContent = text;
    t.classList.remove('hidden');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => t.classList.add('hidden'), seconds * 1000);
  }

  setScanner(active) {
    this.el.scanner.classList.toggle('hidden', !active);
  }

  /** Scanner waveform panel (bottom-left). strength 0..1. */
  drawWave(strength, t, interference = 0) {
    const c = this.el.wave;
    const g = (this.waveCtx ??= c.getContext('2d'));
    const w = c.width;
    const h = c.height;
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(140, 200, 255, 0.18)';
    g.lineWidth = 1;
    g.beginPath();
    for (let x = 0; x <= w; x += 30) { g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, h); }
    g.moveTo(0, h / 2 + 0.5); g.lineTo(w, h / 2 + 0.5);
    g.stroke();
    g.strokeStyle = `rgba(190, 230, 255, ${0.55 + strength * 0.45})`;
    g.lineWidth = 1.6;
    g.shadowColor = '#7cc8ff';
    g.shadowBlur = 6;
    g.beginPath();
    const amp = h * (0.08 + strength * 0.34);
    for (let x = 0; x <= w; x += 2) {
      const u = x / w;
      const clean = Math.sin(u * 18 + t * 7) * (0.6 + 0.4 * Math.sin(u * 3 - t * 1.3));
      const noise = (Math.random() - 0.5) * ((1 - strength) * 0.9 + interference * 2.2);
      const y = h / 2 + (clean * strength + noise * 0.7 + clean * 0.25) * amp;
      x === 0 ? g.moveTo(x, y) : g.lineTo(x, y);
    }
    g.stroke();
    g.shadowBlur = 0;
    const v = Math.round(strength * 100);
    if (v !== this.lastScanVal) this.el.scanVal.textContent = `SIG ${String(v).padStart(3, '0')}%`;
    this.lastScanVal = v;
  }

  /** Top-left health bar, 0..1. */
  setHealth(k) {
    const el = (this.healthEl ??= document.getElementById('health'));
    el.classList.remove('hidden');
    el.querySelector('i').style.width = `${Math.round(k * 100)}%`;
    el.querySelector('.val').textContent = Math.ceil(k * 100);
    el.classList.toggle('low', k < 0.35);
    document.getElementById('damage').style.setProperty('--low', k < 0.35 ? String((0.35 - k) * 1.6) : '0');
  }

  /** Bottom-right emitter charges. progress = recharge of the next cell (0..1). */
  setCharges(visible, n, max, progress) {
    const el = (this.chargeEl ??= document.getElementById('charges'));
    el.classList.toggle('hidden', !visible);
    if (!visible) return;
    const key = `${n}/${max}/${Math.round(progress * 20)}`;
    if (key === this.chargeKey) return;
    this.chargeKey = key;
    el.querySelector('.num').textContent = n;
    el.querySelector('.max').textContent = `/ ${max}`;
    const cells = el.querySelector('.cells');
    if (cells.children.length !== max) cells.innerHTML = '<b><i></i></b>'.repeat(max);
    [...cells.children].forEach((c, i) => {
      c.className = i < n ? 'full' : '';
      c.firstChild.style.width = i === n ? `${Math.round(progress * 100)}%` : '';
    });
    el.classList.toggle('empty', n === 0);
  }

  /**
   * Weapon panel (bottom right, like the mockup): both slots with their ammo, the active one large.
   * w = {visible, slot, emitter: {n, max, progress}, cannon: {owned, ammo, max, charge, charging}}
   */
  setWeapons(w) {
    const el = (this.chargeEl ??= document.getElementById('charges'));
    el.classList.toggle('hidden', !w.visible);
    if (!w.visible) return;
    const e = w.emitter;
    const c = w.cannon;
    const cannon = w.slot === 'cannon' && c.owned;
    const key = `${w.slot}/${e.n}/${e.max}/${Math.round(e.progress * 20)}/${c.owned}/${c.ammo}/${Math.round(c.charge * 20)}`;
    if (key === this.chargeKey) return;
    this.chargeKey = key;
    el.classList.toggle('cannon', cannon);
    el.querySelector('.label').textContent = cannon ? 'RESONANCE CANNON' : 'SIGNAL EMITTER';
    const n = cannon ? c.ammo : e.n;
    const max = cannon ? c.max : e.max;
    el.querySelector('.num').textContent = n;
    el.querySelector('.max').textContent = `/ ${max}`;
    const cells = el.querySelector('.cells');
    if (cells.children.length !== max) cells.innerHTML = '<b><i></i></b>'.repeat(max);
    [...cells.children].forEach((b, i) => {
      b.className = i < n ? 'full' : '';
      b.firstChild.style.width = !cannon && i === n ? `${Math.round(e.progress * 100)}%` : '';
    });
    el.classList.toggle('empty', n === 0);
    el.querySelector('.chargebar').classList.toggle('on', cannon && c.charge > 0);
    el.querySelector('.chargebar i').style.width = `${Math.round(c.charge * 100)}%`;
    el.querySelector('.chargebar').classList.toggle('full', c.charge >= 1);
    const rows = el.querySelectorAll('#weapons .w');
    rows[0].classList.toggle('on', !cannon);
    rows[0].querySelector('b').textContent = `${e.n}/${e.max}`;
    rows[1].classList.toggle('hidden', !c.owned);
    rows[1].classList.toggle('on', cannon);
    rows[1].querySelector('b').textContent = `${c.ammo}/${c.max}`;
    el.querySelector('#weapons').classList.toggle('hidden', !c.owned);
  }

  /** Boss health bar, top centre. k: 0..1 or null to hide; marks at the phase thresholds. */
  setBoss(k, name = 'THE LISTENER') {
    const el = (this.bossEl ??= document.getElementById('bossbar'));
    el.classList.toggle('hidden', k === null);
    if (k === null) return;
    el.querySelector('.name').textContent = name;
    el.querySelector('.bar i').style.width = `${Math.max(0, Math.min(1, k)) * 100}%`;
  }

  /** Red edge vignette pulse (0..1). */
  damagePulse(k) {
    const el = document.getElementById('damage');
    el.style.setProperty('--hit', String(k));
    el.classList.remove('pulse');
    void el.offsetWidth;
    el.classList.add('pulse');
  }

  /** Fade to black (resolves when fully black). color: 'white' for the endings' flashes. */
  fadeOut(seconds = 0.8, color = 'black') {
    this.el.fade.classList.toggle('white', color === 'white');
    return this.#fade(1, seconds);
  }

  fadeIn(seconds = 0.8) {
    return this.#fade(0, seconds);
  }

  #fade(opacity, seconds) {
    const el = this.el.fade;
    el.style.transition = `opacity ${seconds}s ease`;
    // force style flush so the transition always runs
    void el.offsetWidth;
    el.style.opacity = String(opacity);
    return new Promise((r) => setTimeout(r, seconds * 1000 + 30));
  }

  /** Full-screen title card (endings, chapter cards). wait: optional (seconds) => Promise. */
  async showCard(title, text, seconds = 4, wait = null) {
    const card = document.createElement('div');
    card.id = 'card';
    card.innerHTML = `<h1>${escapeHtml(title)}</h1><p>${escapeHtml(text)}</p>`;
    document.body.appendChild(card);
    await (wait ? wait(seconds) : new Promise((r) => setTimeout(r, seconds * 1000)));
    card.remove();
  }

  // --- menus (buttons with data-a="<action>", handlers passed in) -----------------

  /** CLICK TO START gate before the main menu: the browser needs a gesture before audio (and pointer lock). */
  showStart(onStart) {
    this.#showScreen(`
      <h1>THE LAST FREQUENCY</h1>
      <p class="cta">CLICK TO START</p>
      <p style="font-size:14px">Headphones recommended.</p>`, {}, 'start');
    const go = (e) => {
      if (e.type === 'keydown' && (e.repeat || /^F\d+$/.test(e.key))) return;
      e.preventDefault();
      e.stopPropagation();
      cleanup();
      onStart();
    };
    const cleanup = () => {
      this.screen?.removeEventListener('click', go);
      window.removeEventListener('keydown', go);
    };
    this.screen.addEventListener('click', go);
    window.addEventListener('keydown', go);
    this.screenCleanup = cleanup;
  }

  /** Main menu: New Game / Settings / Credits. */
  showTitle(h) {
    this.#showScreen(`
      <h1>THE LAST FREQUENCY</h1>
      <div class="menu">
        <button data-a="new">NEW GAME</button>
        <button data-a="settings">SETTINGS</button>
        <button data-a="credits">CREDITS</button>
      </div>`, h);
  }

  showPause(h) {
    this.#showScreen(`
      <h2>PAUSED</h2>
      <div class="menu">
        <button data-a="resume">RESUME</button>
        <button data-a="restart">RESTART FROM CHECKPOINT</button>
        <button data-a="settings">SETTINGS</button>
        <button data-a="menu">MAIN MENU</button>
      </div>
      ${controlsHtml()}`, h);
  }

  showGameOver(h) {
    this.#showScreen(`
      <h1 class="lost">SIGNAL LOST</h1>
      <p>ELIAS: ...Mara...</p>
      <div class="menu">
        <button data-a="retry">RETRY</button>
        <button data-a="menu">MAIN MENU</button>
      </div>`, h, 'gameover');
  }

  /** Credits (main menu, and after an ending with roll = true: slow scroll, then h.back()). */
  showCredits(h, { roll = false, label = 'BACK' } = {}) {
    const models = MODEL_CREDITS.map((m) => `<li><b>${escapeHtml(m.title)}</b> by ${escapeHtml(m.author)} · ${escapeHtml(m.licence)} <span>(${escapeHtml(m.use)})</span></li>`).join('');
    this.#showScreen(`
      <div class="credits${roll ? ' roll' : ''}">
        <h2>CREDITS</h2>
        ${TEAM_CREDITS.map((t) => `<p>${escapeHtml(t)}</p>`).join('')}
        <h3>3D MODELS (CC BY 4.0, Sketchfab)</h3>
        <ul class="models">${models}</ul>
        <p>Full list: CREDITS.md</p>
      </div>
      <div class="menu"><button data-a="back">${label}</button></div>`, h, roll ? 'credits-roll' : '');
  }

  /**
   * Final choice (mockup: two cards, blue A / red B). Mouse or the A / B keys.
   * h: { a(), b() }. Returns a function that removes the key handler.
   */
  showChoice(h) {
    this.#showScreen(`
      <h2 class="choice-title">THE LAST FREQUENCY</h2>
      <p class="choice-sub">MAKE YOUR CHOICE</p>
      <div class="choices">
        <button class="choice a" data-a="a"><kbd>A</kbd><b>THE SILENCE ENDS</b><span>Restore the world.</span></button>
        <button class="choice b" data-a="b"><kbd>B</kbd><b>THE WORLD REMEMBERS</b><span>Release the truth.</span></button>
      </div>`, h, 'choice-screen');
    const onKey = (e) => {
      if (e.code === 'KeyA') h.a?.();
      else if (e.code === 'KeyB') h.b?.();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    this.screenCleanup = () => window.removeEventListener('keydown', onKey);
  }

  /** Full-screen white noise (0..1), for ending B. */
  setNoise(level) {
    let el = document.getElementById('noise');
    if (!el && level > 0) {
      el = document.createElement('div');
      el.id = 'noise';
      const c = document.createElement('canvas');
      c.width = c.height = 192;
      const g = c.getContext('2d');
      const img = g.createImageData(192, 192);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.random() * 255;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
      g.putImageData(img, 0, 0);
      el.style.backgroundImage = `url(${c.toDataURL()})`;
      document.body.appendChild(el);
    }
    if (!el) return;
    el.style.opacity = String(level);
    if (level <= 0) el.remove();
  }

  /** Small "[SPACE] SKIP" tag during the endings. */
  setSkip(visible) {
    let el = document.getElementById('skip');
    if (visible && !el) {
      el = document.createElement('div');
      el.id = 'skip';
      el.innerHTML = '<kbd>SPACE</kbd> SKIP';
      document.body.appendChild(el);
    }
    if (!visible) el?.remove();
  }

  /** settings: {volume, sensitivity}; onChange(key, value). */
  showSettings(settings, quality, h) {
    this.#showScreen(`
      <h2>SETTINGS</h2>
      <div class="settings">
        <label>MASTER VOLUME <input type="range" data-s="volume" min="0" max="1" step="0.05" value="${settings.volume}"></label>
        <label>MUSIC <input type="range" data-s="musicVolume" min="0" max="1" step="0.05" value="${settings.musicVolume}"></label>
        <label>SOUND EFFECTS <input type="range" data-s="sfxVolume" min="0" max="1" step="0.05" value="${settings.sfxVolume}"></label>
        <label>VOICE <input type="range" data-s="voiceVolume" min="0" max="1" step="0.05" value="${settings.voiceVolume}"></label>
        <label>MOUSE SENSITIVITY <input type="range" data-s="sensitivity" min="0.3" max="2.5" step="0.05" value="${settings.sensitivity}"></label>
        <div class="quality">QUALITY ${QUALITY_LEVELS.map((l) =>
          `<button data-q="${l}" class="${l === quality.level ? 'active' : ''}">${QUALITY_PRESETS[l].label}</button>`).join('')}</div>
      </div>
      <div class="menu"><button data-a="back">BACK</button></div>`, h);
    this.screen.querySelectorAll('[data-s]').forEach((el) => {
      el.addEventListener('input', () => h.change?.(el.dataset.s, Number(el.value)));
    });
    this.screen.querySelectorAll('[data-q]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        quality.set(b.dataset.q);
        this.screen.querySelectorAll('[data-q]').forEach((x) => x.classList.toggle('active', x === b));
      });
    });
  }

  /** Mounts a screen built elsewhere (MainMenu, 12M); hideScreen() removes it like the built-in ones. */
  mountScreen(el, cleanup = null) {
    this.hideScreen();
    document.body.appendChild(el);
    this.screen = el;
    this.screenCleanup = cleanup;
  }

  hideScreen() {
    this.screenCleanup?.();
    this.screenCleanup = null;
    this.screen?.remove();
    this.screen = null;
  }

  #showScreen(html, handlers = {}, cls = '') {
    this.hideScreen();
    const s = document.createElement('div');
    s.className = `screen ${cls}`;
    s.innerHTML = html;
    s.querySelectorAll('[data-a]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        handlers[b.dataset.a]?.();
      });
    });
    document.body.appendChild(s);
    this.screen = s;
  }
}

function controlsHtml() {
  return `<div class="controls">
    <b>WASD</b><span>move</span><b>Mouse</b><span>look</span><b>Shift</b><span>sprint</span>
    <b>Space</b><span>jump</span><b>C / Ctrl</b><span>crouch (quiet)</span><b>E</b><span>interact</span><b>F</b><span>flashlight</span>
    <b>Left mouse</b><span>signal emitter</span><b>R</b><span>radio scanner</span><b>Arrows</b><span>look (keyboard)</span>
    <b>1 / 2</b><span>radio / emitter</span><b>Esc</b><span>pause</span></div>`;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

