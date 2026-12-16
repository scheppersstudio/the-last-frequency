import { events } from '../core/EventBus.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/**
 * Frequency-match terminal (used at the generator and again at the reactor).
 * The target waveform (white) vs the player's (blue). A/D or the mouse wheel tune the frequency,
 * W/S the gain; the readout shows MHz. Near the right frequency the two waves line up and the
 * noise clears. Inside tolerance for `hold` seconds -> "SIGNAL LOCK", success hook
 * ('puzzle:lock' event + signal_lock sound), then onSolve(). E or Esc exits.
 * Nothing on screen gives the answer away: the number comes from the world (forest markings).
 *
 * live: true keeps the world running while the terminal is open (reactor nodes: Echoes keep
 * coming). interrupt() -> truthy pauses the tuning ("ECHO CLOSE") and drops the player out after
 * a moment; onClose(solved, freq, gain) gets the dial position so a reopened node resumes there.
 */
export class FrequencyPuzzle {
  constructor(game, opts) {
    this.game = game;
    this.o = {
      id: 'freq', title: 'FREQUENCY CALIBRATION', subtitle: '', target: 147.3, targetGain: 0.72,
      start: 118.0, startGain: 0.3, min: 80, max: 180, tolerance: 0.2, gainTolerance: 0.07, hold: 1.5,
      onSolve: null, onClose: null, live: false, interrupt: null, ...opts,
    };
    this.live = this.o.live;
    this.pausedT = 0;
    this.freq = this.o.start;
    this.gain = this.o.startGain;
    this.holdT = 0;
    this.time = 0;
    this.age = 0;
    this.keyHeld = 0;
    this.wheelStreak = 0;
    this.wheelT = 0;
    this.solved = false;
    this.match = 0;
  }

  open() {
    const el = document.createElement('div');
    el.id = 'terminal';
    el.className = 'terminal freq';
    el.innerHTML = `
      <i class="corner tl"></i><i class="corner tr"></i><i class="corner bl"></i><i class="corner br"></i>
      <div class="t-head"><span>${this.o.title}</span><span class="sub">${this.o.subtitle}</span></div>
      <canvas width="900" height="260"></canvas>
      <canvas class="dial" width="900" height="34"></canvas>
      <div class="t-row">
        <div class="readout"><span class="mhz">000.0</span><small>MHz</small></div>
        <div class="meter gain"><label>GAIN <span class="gv">0.00</span></label><div class="bar"><i></i></div></div>
        <div class="meter match"><label>SIGNAL MATCH <span class="pct">0%</span></label><div class="bar"><i></i></div></div>
      </div>
      <div class="status">SEARCHING</div>
      <div class="keys"><kbd>A</kbd><kbd>D</kbd> / wheel&nbsp; tune &nbsp;·&nbsp; <kbd>W</kbd><kbd>S</kbd>&nbsp; gain &nbsp;·&nbsp; <kbd>E</kbd> / <kbd>Esc</kbd>&nbsp; exit</div>`;
    document.body.appendChild(el);
    this.el = el;
    this.wave = el.querySelector('canvas');
    this.dial = el.querySelector('canvas.dial');
    this.q = {
      mhz: el.querySelector('.mhz'), gv: el.querySelector('.gv'), gainBar: el.querySelector('.gain i'),
      pct: el.querySelector('.pct'), matchBar: el.querySelector('.match i'), status: el.querySelector('.status'),
    };
    document.body.classList.add('modal-open');
    this.game.audio.staticBurst(0.25, 0.12, 3200);
    this.#render();
  }

  close() {
    if (!this.el) return;
    this.el.remove();
    this.el = null;
    document.body.classList.remove('modal-open');
    this.onClosed?.();
    this.o.onClose?.(this.solved, this.freq, this.gain);
  }

  update(dt, input) {
    this.time += dt;
    if (this.age++ === 0) return this.#render(); // ignore the key press that opened it
    if (this.solved) {
      this.doneT -= dt;
      if (this.doneT <= 0) {
        this.game.closeModal();
        this.o.onSolve?.();
      }
      return this.#render();
    }
    if (input.wasPressed('Escape') || input.wasPressed('KeyE')) {
      this.game.closeModal();
      return;
    }
    // something is too close: tuning pauses, then the player is dropped out to deal with it
    if (this.pausedT > 0 || this.o.interrupt?.()) {
      if (this.pausedT === 0) {
        this.pausedT = 0.9;
        this.holdT = 0;
        this.game.audio.staticBurst(0.4, 0.2, 1800);
      }
      this.pausedT -= dt;
      if (this.pausedT <= 0) {
        this.pausedT = 0;
        this.game.closeModal();
        return;
      }
      return this.#render();
    }
    const { min, max } = this.o;
    // Tune: a tap is 0.1 MHz, holding accelerates up to ~15 MHz/s.
    const dir = (input.isDown('KeyD') || input.isDown('ArrowRight') ? 1 : 0) - (input.isDown('KeyA') || input.isDown('ArrowLeft') ? 1 : 0);
    if (input.wasPressed('KeyD') || input.wasPressed('ArrowRight')) this.freq += 0.1;
    if (input.wasPressed('KeyA') || input.wasPressed('ArrowLeft')) this.freq -= 0.1;
    if (dir) {
      this.keyHeld += dt;
      if (this.keyHeld > 0.25) this.freq += dir * dt * (0.6 + Math.min(this.keyHeld - 0.25, 1.6) ** 2 * 5.5);
    } else this.keyHeld = 0;
    // Wheel: 0.1 MHz per notch, faster when spun.
    this.wheelT -= dt;
    if (input.wheel) {
      this.wheelStreak = this.wheelT > 0 ? Math.min(this.wheelStreak + Math.abs(input.wheel), 20) : 0;
      this.wheelT = 0.18;
      this.freq -= Math.sign(input.wheel) * Math.max(1, Math.abs(input.wheel)) * 0.1 * (1 + this.wheelStreak * 0.5);
    }
    this.freq = clamp(this.freq, min, max);
    const g = (input.isDown('KeyW') || input.isDown('ArrowUp') ? 1 : 0) - (input.isDown('KeyS') || input.isDown('ArrowDown') ? 1 : 0);
    this.gain = clamp(this.gain + g * dt * 0.45, 0, 1);

    const df = Math.abs(this.freq - this.o.target);
    const dg = Math.abs(this.gain - this.o.targetGain);
    this.match = clamp(1 - df / 4, 0, 1) ** 2 * clamp(1 - dg / 0.5, 0, 1);
    const inside = df <= this.o.tolerance && dg <= this.o.gainTolerance;
    this.holdT = inside ? this.holdT + dt : 0;
    if (inside && Math.floor((this.holdT - dt) * 4) !== Math.floor(this.holdT * 4)) this.game.audio.beep(900 + this.holdT * 500, 0.04, 0.06);
    if (this.holdT >= this.o.hold) this.#lock();
    this.#render();
  }

  #lock() {
    this.solved = true;
    this.doneT = 1.8;
    this.match = 1;
    const a = this.game.audio;
    if (a.play('signal_lock', { volume: 0.7 }) == null) {
      [880, 1320, 1760].forEach((f, i) => setTimeout(() => a.beep(f, 0.18, 0.1), i * 120));
    }
    events.emit('puzzle:lock', { id: this.o.id, frequency: this.o.target });
  }

  #render() {
    if (!this.el) return;
    const q = this.q;
    const inside = this.holdT > 0;
    q.mhz.textContent = this.freq.toFixed(1).padStart(5, '0');
    q.gv.textContent = this.gain.toFixed(2);
    q.gainBar.style.width = `${Math.round(this.gain * 100)}%`;
    q.pct.textContent = `${Math.round(this.match * 100)}%`;
    q.matchBar.style.width = `${Math.round(this.match * 100)}%`;
    const status = this.solved ? 'SIGNAL LOCK' : this.pausedT > 0 ? 'ECHO CLOSE — TUNING PAUSED' : inside ? `HOLDING ${Math.min(this.holdT, this.o.hold).toFixed(1)} s` : this.match > 0.6 ? 'SIGNAL CLOSE' : 'SEARCHING';
    if (status !== this.lastStatus) {
      q.status.textContent = status;
      this.el.classList.toggle('locked', this.solved);
      this.el.classList.toggle('holding', inside && !this.solved);
      this.el.classList.toggle('paused', this.pausedT > 0);
      this.lastStatus = status;
    }
    this.#drawWaves();
    this.#drawDial();
  }

  #drawWaves() {
    const c = this.wave;
    const g = (this.ctx ??= c.getContext('2d'));
    const w = c.width;
    const h = c.height;
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(140, 200, 255, 0.12)';
    g.lineWidth = 1;
    g.beginPath();
    for (let x = 0; x <= w; x += 45) { g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, h); }
    for (let y = 0; y <= h; y += 26) { g.moveTo(0, y + 0.5); g.lineTo(w, y + 0.5); }
    g.stroke();
    g.strokeStyle = 'rgba(140, 200, 255, 0.3)';
    g.beginPath(); g.moveTo(0, h / 2 + 0.5); g.lineTo(w, h / 2 + 0.5); g.stroke();

    const t = this.time;
    const base = 7; // cycles across the screen at the target
    const df = this.freq - this.o.target;
    const cycles = base + clamp(df * 0.9, -22, 22);
    const noise = this.solved ? 0 : clamp(Math.abs(df) / 6, 0.03, 1);
    const amp = h * 0.42;
    const wave = (cyc, gn, jitter) => {
      g.beginPath();
      for (let x = 0; x <= w; x += 3) {
        const u = x / w;
        const env = 0.75 + 0.25 * Math.sin(u * Math.PI * 2 + t * 0.7);
        const y = h / 2 - Math.sin(u * Math.PI * 2 * cyc - t * 3.2) * gn * env * amp + (jitter ? (Math.random() - 0.5) * jitter * amp * 0.5 : 0);
        x === 0 ? g.moveTo(x, y) : g.lineTo(x, y);
      }
      g.stroke();
    };
    // target: thin white
    g.lineWidth = 1.5;
    g.strokeStyle = 'rgba(235, 242, 250, 0.55)';
    g.setLineDash([6, 5]);
    wave(base, this.o.targetGain, 0);
    g.setLineDash([]);
    // player: blue glow
    g.lineWidth = 2.2;
    g.strokeStyle = this.solved ? 'rgba(220, 245, 255, 1)' : 'rgba(120, 200, 255, 0.95)';
    g.shadowColor = '#6cc4ff';
    g.shadowBlur = this.solved ? 18 : 9;
    wave(cycles, this.gain, noise);
    g.shadowBlur = 0;
  }

  /** Band dial with a needle at the current frequency (no target marker). */
  #drawDial() {
    const c = this.dial;
    const g = (this.dctx ??= c.getContext('2d'));
    const w = c.width;
    const h = c.height;
    const { min, max } = this.o;
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(180, 215, 255, 0.55)';
    g.font = '600 11px Rajdhani, sans-serif';
    g.textAlign = 'center';
    for (let f = min; f <= max; f += 2) {
      const x = ((f - min) / (max - min)) * (w - 20) + 10;
      const major = f % 10 === 0;
      g.fillRect(Math.round(x), major ? 4 : 9, 1, major ? 12 : 6);
      if (major) g.fillText(String(f), x, h - 3);
    }
    const x = ((this.freq - min) / (max - min)) * (w - 20) + 10;
    g.fillStyle = this.solved ? '#ffffff' : '#7fd0ff';
    g.shadowColor = '#7fd0ff';
    g.shadowBlur = 8;
    g.fillRect(Math.round(x) - 1, 0, 3, 20);
    g.shadowBlur = 0;
  }
}
