import { QUALITY_LEVELS, QUALITY_PRESETS } from '../core/Quality.js';

/** DOM overlay: crosshair, prompt, subtitles, objective, fades, title/pause screens. */
export class UI {
  constructor() {
    const root = document.getElementById('ui');
    root.classList.add('hud-off');
    root.innerHTML = `
      <div id="crosshair" class="hidden"></div>
      <div id="prompt" class="hidden"></div>
      <div id="objective" class="hidden"><div class="label">CURRENT OBJECTIVE</div><div class="title"></div><div class="text"></div></div>
      <div id="hint" class="hidden"></div>
      <div id="toast" class="hidden"></div>
      <div id="scanner" class="hidden"><div class="head"><span>SIGNAL SCANNER</span><span class="val">--</span></div><canvas width="240" height="64"></canvas></div>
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
   * radio: static/glitch styling + characters resolving out of noise; whisper: faint italic.
   */
  setSubtitle(text, speaker, { radio = false, whisper = false } = {}) {
    const el = this.el.subtitle;
    clearInterval(this.glitchTimer);
    el.classList.toggle('hidden', !text);
    if (!text) return;
    el.classList.toggle('radio', radio);
    el.classList.toggle('whisper', whisper);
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
      const k = Math.min(1, (performance.now() - start) / 450);
      let out = '';
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        const settled = i / text.length < k;
        const flick = settled && k >= 1 && ch !== ' ' && Math.random() < 0.012;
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
  drawWave(strength, t) {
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
      const noise = (Math.random() - 0.5) * (1 - strength) * 0.9;
      const y = h / 2 + (clean * strength + noise * 0.7 + clean * 0.25) * amp;
      x === 0 ? g.moveTo(x, y) : g.lineTo(x, y);
    }
    g.stroke();
    g.shadowBlur = 0;
    const v = Math.round(strength * 100);
    if (v !== this.lastScanVal) this.el.scanVal.textContent = `SIG ${String(v).padStart(3, '0')}%`;
    this.lastScanVal = v;
  }

  /** Fade to black (resolves when fully black). */
  fadeOut(seconds = 0.8) {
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

  /** Full-screen title card (endings, chapter cards). */
  async showCard(title, text, seconds = 4) {
    const card = document.createElement('div');
    card.id = 'card';
    card.innerHTML = `<h1>${escapeHtml(title)}</h1><p>${escapeHtml(text)}</p>`;
    document.body.appendChild(card);
    await new Promise((r) => setTimeout(r, seconds * 1000));
    card.remove();
  }

  /** Title screen; resolves on click. */
  showTitle(onClick) {
    this.#showScreen(`
      <h1>THE LAST FREQUENCY</h1>
      <p class="cta">CLICK TO BEGIN</p>
      ${controlsHtml()}
      <p style="font-size:14px">Headphones recommended.</p>`, onClick);
  }

  showPause(quality, onResume) {
    this.#showScreen(`
      <h2>PAUSED</h2>
      <p class="cta">CLICK TO RESUME</p>
      ${controlsHtml()}
      <div class="quality">QUALITY ${QUALITY_LEVELS.map((l) =>
        `<button data-q="${l}" class="${l === quality.level ? 'active' : ''}">${QUALITY_PRESETS[l].label}</button>`).join('')}
      </div>`, onResume);
    this.screen.querySelectorAll('[data-q]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        quality.set(b.dataset.q);
        this.screen.querySelectorAll('[data-q]').forEach((x) => x.classList.toggle('active', x === b));
      });
    });
  }

  hideScreen() {
    this.screen?.remove();
    this.screen = null;
  }

  #showScreen(html, onClick) {
    this.hideScreen();
    const s = document.createElement('div');
    s.className = 'screen';
    s.innerHTML = html;
    s.addEventListener('click', () => onClick?.());
    document.body.appendChild(s);
    this.screen = s;
  }
}

function controlsHtml() {
  return `<div class="controls">
    <b>WASD</b><span>move</span><b>Mouse</b><span>look</span><b>Shift</b><span>sprint</span>
    <b>Space</b><span>jump</span><b>E</b><span>interact</span><b>F</b><span>flashlight</span>
    <b>R</b><span>radio scanner</span><b>Arrows</b><span>look (keyboard)</span>
    <b>1 / 2</b><span>radio / emitter</span><b>Esc</b><span>pause</span></div>`;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

