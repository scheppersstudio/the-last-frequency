import { events } from '../core/EventBus.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (x) => x * x * (3 - 2 * x);

/** The three frequencies of the game, in the order they are found (forest tree, forest stone, reactor tag). */
const LOG = ['147.3', '88.6', '61.2'];
const HINTS = { '147.3': 'hint_1473', '88.6': 'hint_886', '61.2': 'hint_612' };
const known = new Set(); // frequencies the player has found this run
const hinted = new Set(); // puzzle ids Mara already helped with
events.on('scanner:marking', ({ label } = {}) => label && known.add(String(label)));
events.on('document:read', ({ id } = {}) => id === 'doc_05' && known.add('61.2'));
events.on('game:new', () => {
  known.clear();
  hinted.clear();
});

/**
 * Frequency-match terminal (forest hatch, generator, reactor nodes).
 * The target waveform (white) vs the player's (blue). A/D or the wheel tune in 1.0 MHz steps
 * (Shift: 0.1 fine), holding A/D sweeps; W/S set the gain, which only needs to be roughly right
 * (ignoreGain: true skips it, used by the first puzzle). Within 1.5 MHz a gentle pull draws the dial
 * in once the keys are released; within ±tolerance (0.8 MHz) for `hold` (1 s) -> "SIGNAL LOCK",
 * 'puzzle:lock' event + signal_lock sound, then onSolve(). SIGNAL MATCH rises smoothly from 14 MHz
 * out, the noise on the wave fades and a radio tone comes out of the static near the target.
 * A SCANNER LOG corner shows the numbers found so far; after 20 s Mara says the number. E/Esc exit.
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
      start: 118.0, startGain: 0.3, min: 80, max: 180, tolerance: 0.8, gainTolerance: 0.25, hold: 1.0,
      ignoreGain: opts?.id === 'hatch', // first puzzle (forest hatch): frequency only
      hintAfter: 20, onSolve: null, onClose: null, live: false, interrupt: null, ...opts,
    };
    this.live = this.o.live;
    this.pausedT = 0;
    this.freq = this.o.start;
    this.gain = this.o.ignoreGain ? this.o.targetGain : this.o.startGain;
    this.holdT = 0;
    this.time = 0;
    this.age = 0;
    this.keyHeld = 0;
    this.idleT = 1;
    this.wheelStreak = 0;
    this.wheelT = 0;
    this.solved = false;
    this.match = 0;
    this.shown = 0;
  }

  open() {
    const el = document.createElement('div');
    el.id = 'terminal';
    el.className = `terminal freq${this.o.ignoreGain ? ' nogain' : ''}`;
    el.innerHTML = `
      <i class="corner tl"></i><i class="corner tr"></i><i class="corner bl"></i><i class="corner br"></i>
      <div class="t-head"><span>${this.o.title}</span><span class="sub">${this.o.subtitle}</span></div>
      <canvas width="900" height="260"></canvas>
      <canvas class="dial" width="900" height="34"></canvas>
      <div class="t-row">
        <div class="readout"><span class="mhz">000.0</span><small>MHz</small></div>
        <div class="meter gain"${this.o.ignoreGain ? ' style="visibility:hidden"' : ''}><label>GAIN <span class="gv">0.00</span></label><div class="bar"><i></i></div></div>
        <div class="meter match"><label>SIGNAL MATCH <span class="pct">0%</span></label><div class="bar"><i></i></div></div>
      </div>
      <div class="status">SEARCHING</div>
      <div class="keys"><kbd>A</kbd><kbd>D</kbd> / wheel&nbsp; tune 1 MHz &nbsp;·&nbsp; <kbd>Shift</kbd>&nbsp; fine 0.1${this.o.ignoreGain ? '' : ' &nbsp;·&nbsp; <kbd>W</kbd><kbd>S</kbd>&nbsp; gain'} &nbsp;·&nbsp; <kbd>E</kbd> / <kbd>Esc</kbd>&nbsp; exit</div>
      <div class="scanlog">SCANNER LOG<b></b></div>`;
    document.body.appendChild(el);
    this.el = el;
    this.wave = el.querySelector('canvas');
    this.dial = el.querySelector('canvas.dial');
    this.q = {
      mhz: el.querySelector('.mhz'), gv: el.querySelector('.gv'), gainBar: el.querySelector('.gain i'),
      pct: el.querySelector('.pct'), matchBar: el.querySelector('.match i'), status: el.querySelector('.status'),
      log: el.querySelector('.scanlog b'),
    };
    // numbers restored from a checkpoint (forest markings found earlier) count as known too
    for (const m of this.game.scenes?.current?.markings ?? []) if (m.found && m.label) known.add(String(m.label));
    if (this.game.metrics?.read_doc_05 !== undefined) known.add('61.2');
    this.q.log.textContent = LOG.map((f) => (known.has(f) ? f : '---.-')).join(' · ');
    document.body.classList.add('modal-open');
    this.game.audio.staticBurst(0.25, 0.12, 3200);
    this.#startTone();
    this.#render();
  }

  close() {
    if (!this.el) return;
    this.#stopTone();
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
    const { min, max, target } = this.o;
    const fine = input.isDown('ShiftLeft') || input.isDown('ShiftRight');
    const step = fine ? 0.1 : 1.0;
    // Tune: a tap is one step; holding sweeps (fine: slow, coarse: accelerating to ~14 MHz/s).
    const dir = (input.isDown('KeyD') || input.isDown('ArrowRight') ? 1 : 0) - (input.isDown('KeyA') || input.isDown('ArrowLeft') ? 1 : 0);
    if (input.wasPressed('KeyD') || input.wasPressed('ArrowRight')) this.freq += step;
    if (input.wasPressed('KeyA') || input.wasPressed('ArrowLeft')) this.freq -= step;
    if (dir) {
      this.keyHeld += dt;
      if (this.keyHeld > 0.3) this.freq += dir * dt * (fine ? 0.8 : 3 + Math.min(this.keyHeld - 0.3, 1.5) * 7);
    } else this.keyHeld = 0;
    // Wheel: one step per notch, a little faster when spun.
    this.wheelT -= dt;
    if (input.wheel) {
      this.wheelStreak = this.wheelT > 0 ? Math.min(this.wheelStreak + 1, 6) : 0;
      this.wheelT = 0.18;
      this.freq -= Math.sign(input.wheel) * step * (fine ? 1 : 1 + this.wheelStreak * 0.25);
    }
    const g = (input.isDown('KeyW') || input.isDown('ArrowUp') ? 1 : 0) - (input.isDown('KeyS') || input.isDown('ArrowDown') ? 1 : 0);
    if (!this.o.ignoreGain) this.gain = clamp(this.gain + g * dt * 0.5, 0, 1);
    this.idleT = dir || input.wheel || input.wasPressed('KeyD') || input.wasPressed('KeyA') ? 0 : this.idleT + dt;
    // gentle magnet once the hands are off the keys
    const off = target - this.freq;
    if (this.idleT > 0.35 && Math.abs(off) < 1.5) this.freq += off * Math.min(1, dt * 1.8);
    this.freq = clamp(this.freq, min, max);

    const df = Math.abs(this.freq - target);
    const dg = this.o.ignoreGain ? 0 : Math.abs(this.gain - this.o.targetGain);
    const gainK = clamp(1 - Math.max(0, dg - this.o.gainTolerance * 0.5) / 0.6, 0.35, 1);
    this.match = smooth(clamp(1 - df / 14, 0, 1)) * gainK;
    const inside = df <= this.o.tolerance && dg <= this.o.gainTolerance;
    this.holdT = inside ? this.holdT + dt : 0;
    if (inside && Math.floor((this.holdT - dt) * 4) !== Math.floor(this.holdT * 4)) this.game.audio.beep(900 + this.holdT * 500, 0.04, 0.06);
    if (this.holdT >= this.o.hold) this.#lock();
    // stuck for a while: Mara reads the number out (once per puzzle per run)
    const key = target.toFixed(1);
    if (this.time > this.o.hintAfter && !hinted.has(this.o.id) && HINTS[key]) {
      hinted.add(this.o.id);
      known.add(key);
      if (this.q) this.q.log.textContent = LOG.map((f) => (known.has(f) ? f : '---.-')).join(' · ');
      this.game.dialogue?.play(HINTS[key]);
    }
    this.#updateTone(df);
    this.#render(dt);
  }

  #lock() {
    this.solved = true;
    this.doneT = 1.8;
    this.match = 1;
    this.freq = this.o.target;
    known.add(this.o.target.toFixed(1));
    const a = this.game.audio;
    if (a.play('signal_lock', { volume: 0.7 }) == null) {
      [880, 1320, 1760].forEach((f, i) => setTimeout(() => a.beep(f, 0.18, 0.1), i * 120));
    }
    this.#updateTone(0);
    events.emit('puzzle:lock', { id: this.o.id, frequency: this.o.target });
  }

  // --- radio tone: static near-silent far away, a clean carrier at the target ---------------------------
  #startTone() {
    const a = this.game.audio;
    const ctx = a.context?.();
    if (!ctx || !a.out || !a.noiseBuf) return;
    const t = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = a.noiseBuf;
    noise.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1700;
    bp.Q.value = 0.8;
    const gN = ctx.createGain();
    gN.gain.value = 0;
    noise.connect(bp).connect(gN).connect(a.out);
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = 660;
    const gT = ctx.createGain();
    gT.gain.value = 0;
    osc.connect(gT).connect(a.out);
    noise.start(t, Math.random());
    osc.start(t);
    this.tone = { ctx, noise, osc, gN, gT };
  }

  #updateTone(df) {
    const s = this.tone;
    if (!s) return;
    const t = s.ctx.currentTime;
    const m = this.solved ? 1 : this.match;
    s.gT.gain.setTargetAtTime(0.045 * m * m, t, 0.08);
    s.gN.gain.setTargetAtTime(this.solved ? 0.004 : 0.006 + 0.04 * (1 - m), t, 0.08);
    // off-target the carrier wobbles and is detuned; it settles to a steady tone as you close in
    const wob = Math.sin(this.time * 9) * Math.min(1, df / 3) * 60;
    s.osc.detune.setTargetAtTime(clamp((this.o.target - this.freq) * 35, -900, 900) + wob, t, 0.05);
  }

  #stopTone() {
    const s = this.tone;
    if (!s) return;
    const t = s.ctx.currentTime;
    for (const g of [s.gN, s.gT]) g.gain.setTargetAtTime(0, t, 0.05);
    s.noise.stop(t + 0.3);
    s.osc.stop(t + 0.3);
    this.tone = null;
  }

  #render(dt = 0) {
    if (!this.el) return;
    const q = this.q;
    const inside = this.holdT > 0;
    this.shown += (this.match - this.shown) * Math.min(1, dt * 8 || 1);
    q.mhz.textContent = this.freq.toFixed(1).padStart(5, '0');
    q.gv.textContent = this.gain.toFixed(2);
    q.gainBar.style.width = `${Math.round(this.gain * 100)}%`;
    q.pct.textContent = `${Math.round(this.shown * 100)}%`;
    q.matchBar.style.width = `${Math.round(this.shown * 100)}%`;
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
    const noise = this.solved ? 0 : clamp(Math.abs(df) / 10, 0.02, 1) * (1 - 0.6 * this.match);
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
