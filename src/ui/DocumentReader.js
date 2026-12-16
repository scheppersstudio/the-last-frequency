import { DOCUMENTS } from '../data/documents.js';
import { events } from '../core/EventBus.js';

/**
 * Readable note overlay: the author line on top (like a speaker label), then the text.
 * E or Esc closes. Emits 'document:read' {id} when opened.
 */
export class DocumentReader {
  constructor(game, id, { onClose = null } = {}) {
    this.game = game;
    this.id = id;
    this.doc = DOCUMENTS[id];
    if (!this.doc) throw new Error(`[documents] unknown document ${id}`);
    this.onClose = onClose;
    this.age = 0;
  }

  open() {
    const el = document.createElement('div');
    el.id = 'terminal';
    el.className = `terminal doc${this.doc.hand ? ' hand' : ''}`;
    el.innerHTML = `
      <i class="corner tl"></i><i class="corner tr"></i><i class="corner bl"></i><i class="corner br"></i>
      <div class="doc-author"></div>
      <div class="doc-body"></div>
      <div class="keys"><kbd>E</kbd> / <kbd>Esc</kbd>&nbsp; close</div>`;
    el.querySelector('.doc-author').textContent = `${this.doc.author}:`;
    el.querySelector('.doc-body').textContent = this.doc.text;
    document.body.appendChild(el);
    document.body.classList.add('modal-open');
    this.el = el;
    this.game.audio.play('paper', { volume: 0.6 });
    events.emit('document:read', { id: this.id });
  }

  update(dt, input) {
    if (this.age++ === 0) return; // ignore the E press that opened it
    if (input.wasPressed('KeyE') || input.wasPressed('Escape')) this.game.closeModal();
  }

  close() {
    if (!this.el) return;
    this.el.remove();
    this.el = null;
    document.body.classList.remove('modal-open');
    this.onClosed?.();
    this.onClose?.();
  }
}
