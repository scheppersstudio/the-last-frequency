/**
 * Keyboard + mouse state with pointer lock.
 * Keys are tracked by KeyboardEvent.code (layout independent: 'KeyW', 'ShiftLeft', ...).
 */
import { startGamepad } from './Gamepad.js';

const MAX_MOUSE_DELTA = 250; // Chrome occasionally reports huge spikes under pointer lock

export class Input {
  constructor(element) {
    this.element = element;
    this.down = new Set();
    this.pressed = new Set(); // went down this frame
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0; // accumulated wheel notches this frame (+ = down/towards the user)
    this.locked = false;
    this.lockListeners = new Set();

    window.addEventListener('keydown', (e) => {
      // Keep browser shortcuts from stealing game keys (F3 = find, Space = scroll).
      if (['F3', 'Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      // Crouch is Ctrl/C: keep Ctrl+S/D/A/F from opening browser dialogs (Ctrl+W cannot be blocked).
      if (e.ctrlKey && ['KeyS', 'KeyD', 'KeyA', 'KeyF', 'KeyE', 'KeyR'].includes(e.code)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.down.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.down.delete(e.code));
    window.addEventListener('blur', () => this.down.clear());

    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      const clamp = (v) => Math.max(-MAX_MOUSE_DELTA, Math.min(MAX_MOUSE_DELTA, v));
      this.mouseDX += clamp(e.movementX);
      this.mouseDY += clamp(e.movementY);
    });
    document.addEventListener('mousedown', (e) => {
      if (!this.locked && !this.allowUnlocked) return;
      this.pressed.add('Mouse' + e.button);
      this.down.add('Mouse' + e.button); // held buttons (Resonance Cannon charge)
    });
    document.addEventListener('mouseup', (e) => this.down.delete('Mouse' + e.button));

    window.addEventListener('wheel', (e) => {
      const unit = e.deltaMode === 1 ? 3 : e.deltaMode === 2 ? 30 : 100; // lines / pages / pixels per notch
      this.wheel += e.deltaY / unit;
    }, { passive: true });

    document.addEventListener('pointerlockchange', () => {
      this.padLocked = false;
      this.locked = document.pointerLockElement === this.element;
      for (const fn of this.lockListeners) fn(this.locked);
    });
    document.addEventListener('pointerlockerror', () => {
      if (this.padActive) return this.#padLock(); // a pad press is no gesture: play without the lock
      for (const fn of this.lockListeners) fn(false);
    });
    // the first real key / click hands control back to keyboard + mouse
    const kbm = (e) => e.isTrusted && (this.padActive = false);
    window.addEventListener('keydown', kbm);
    window.addEventListener('mousedown', kbm);
    startGamepad(this); // controller support: the pad feeds the same key / mouse state
  }

  /** Controller play: no pointer lock is possible without a click, so the game runs as if locked. */
  #padLock() {
    if (this.locked) return;
    this.locked = true;
    this.padLocked = true;
    for (const fn of this.lockListeners) fn(true);
  }

  requestLock() {
    if (this.padActive && !navigator.userActivation?.isActive) return void setTimeout(() => this.#padLock(), 0);
    try {
      const p = this.element.requestPointerLock({ unadjustedMovement: true });
      // Some platforms reject unadjustedMovement; retry without it.
      if (p && p.catch) p.catch(() => this.element.requestPointerLock()?.catch?.(() => {}));
    } catch {
      /* pointer lock unavailable (e.g. headless) */
    }
  }

  exitLock() {
    if (this.padLocked && !document.pointerLockElement) {
      this.padLocked = false;
      this.locked = false;
      for (const fn of this.lockListeners) fn(false);
      return;
    }
    if (document.pointerLockElement) document.exitPointerLock();
  }

  onLockChange(fn) {
    this.lockListeners.add(fn);
  }

  isDown(code) {
    return this.down.has(code);
  }

  wasPressed(code) {
    return this.pressed.has(code);
  }

  /** Call once at the end of every frame. */
  endFrame() {
    this.pressed.clear();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
  }
}
