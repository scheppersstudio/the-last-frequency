import { QUALITY_LEVELS, QUALITY_PRESETS } from '../core/Quality.js';

/** DOM overlay: crosshair, prompt, subtitles, objective, fades, title/pause screens. */
export class UI {
  constructor() {
    const root = document.getElementById('ui');
    root.innerHTML = `
      <div id="crosshair" class="hidden"></div>
      <div id="prompt" class="hidden"></div>
      <div id="objective" class="hidden"></div>
      <div id="subtitle" class="hidden"></div>`;
    this.el = {
      crosshair: root.querySelector('#crosshair'),
      prompt: root.querySelector('#prompt'),
      objective: root.querySelector('#objective'),
      subtitle: root.querySelector('#subtitle'),
      fade: document.getElementById('fade'),
    };
    this.screen = null;
  }

  setHudVisible(v) {
    this.el.crosshair.classList.toggle('hidden', !v);
    if (!v) this.el.prompt.classList.add('hidden');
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

  setObjective(text) {
    this.el.objective.classList.toggle('hidden', !text);
    if (text) this.el.objective.textContent = text;
  }

  setSubtitle(text, speaker) {
    this.el.subtitle.classList.toggle('hidden', !text);
    if (!text) return;
    this.el.subtitle.innerHTML = (speaker ? `<span class="speaker">${escapeHtml(speaker)}</span>` : '') + escapeHtml(text);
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
    <b>1 / 2</b><span>radio / emitter</span><b>Esc</b><span>pause</span></div>`;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

