import * as THREE from 'three';
import './hud-extras.css';

const _v = new THREE.Vector3();

/**
 * N2 HUD pieces (mentor round: stealth, QTE, boss crystals). All DOM, inside #ui so they hide with the HUD.
 *   hitmarker('normal' | 'crystal')       crosshair X (crystal: bigger, white-blue, ring)
 *   flash(strength, ms)                    short white screen flash
 *   setMarkers([{x, y, z, hot}])           small diamonds on world points (exposed boss crystals)
 *   setNoise(level, alert)                 noise meter: a small live waveform (bottom left)
 *   qte({key, mode, progress, time})       key icon + timer ring + mash bar; qte(null) hides
 *   setHidden(kind, breath)                hiding overlay (locker slats, desk, crates, vent) + breath bar
 */
export class HudExtras {
  constructor(game) {
    this.game = game;
    const ui = document.getElementById('ui');
    const el = (cls, html = '') => {
      const d = document.createElement('div');
      d.className = cls;
      d.innerHTML = html;
      ui.appendChild(d);
      return d;
    };
    this.hit = el('n2-hit', '<i></i><i></i><i></i><i></i><b></b>');
    this.flashEl = el('n2-flash');
    this.markWrap = el('n2-marks');
    this.marks = [];
    this.noiseEl = el('n2-noise', '<span>NOISE</span><canvas width="120" height="26"></canvas>');
    this.noiseCtx = this.noiseEl.querySelector('canvas').getContext('2d');
    this.noiseLevel = 0;
    this.noiseT = 0;
    this.hist = new Float32Array(60);
    // QTE (polish pass): a round key icon; mash = the ring fills with your progress (drains if you stop),
    // a faint outer arc is the time left; timed = a ring closing in on the icon. Pulses on each press.
    this.qteEl = el('n2-qte hidden', `
      <div class="mark"></div><div class="closer"></div>
      <svg viewBox="0 0 100 100"><circle class="bg" cx="50" cy="50" r="40"/><circle class="p" cx="50" cy="50" r="40"/><circle class="t" cx="50" cy="50" r="47"/></svg>
      <kbd></kbd><div class="label"></div>`);
    this.edgeEl = el('n2-edge');
    this.hideEl = el('n2-hide hidden', '<div class="slats"></div><div class="breath"><span>HOLD BREATH</span><kbd>SPACE</kbd><div class="bar"><i></i></div></div><div class="tip"></div>');
    this.freqEl = el('n2-freq');
    this.tipEl = el('n2-tip hidden', '<div class="keys"></div><div class="text"></div><div class="skip"><kbd>ENTER</kbd> SKIP</div>');
    this.hitT = 0;
  }

  /** Screen blur (the boss's scream): px, fading out over ms. Only the 3D canvas, not the HUD. */
  blur(px, ms = 1500) {
    const c = this.game.renderer?.canvas ?? document.querySelector('canvas');
    if (!c) return;
    c.style.transition = 'none';
    c.style.filter = `blur(${px.toFixed(1)}px) saturate(0.6)`;
    void c.offsetWidth;
    c.style.transition = `filter ${ms}ms ease-out`;
    c.style.filter = 'blur(0px) saturate(1)';
    clearTimeout(this.blurT);
    this.blurT = setTimeout(() => (c.style.filter = ''), ms + 50);
  }

  /** First-time teaching card: {keys: ['C'], text} or null. */
  tip(t) {
    const e = this.tipEl;
    e.classList.toggle('hidden', !t);
    if (!t) return void (this.tipKey = null);
    const k = t.keys.join('|') + t.text;
    if (this.tipKey === k) return;
    this.tipKey = k;
    e.querySelector('.keys').innerHTML = t.keys.map((x) => `<kbd>${x}</kbd>`).join('<span>+</span>');
    e.querySelector('.text').textContent = t.text;
  }

  /** Lure charges / tuned frequency line under the noise meter ('' hides it). */
  setFreq(text) {
    if (this.freqText === text) return;
    this.freqText = text;
    this.freqEl.textContent = text;
  }

  hitmarker(kind = 'normal') {
    const h = this.hit;
    h.classList.remove('on', 'crystal');
    void h.offsetWidth; // restart the animation
    h.classList.add('on');
    if (kind === 'crystal') h.classList.add('crystal');
  }

  flash(strength = 0.35, ms = 110) {
    const f = this.flashEl;
    f.style.transition = 'none';
    f.style.opacity = String(strength);
    void f.offsetWidth;
    f.style.transition = `opacity ${ms}ms ease-out`;
    f.style.opacity = '0';
  }

  /** World points -> screen diamonds (hidden when behind the camera / off screen). */
  setMarkers(points) {
    const cam = this.game.camera;
    while (this.marks.length < points.length) {
      const m = document.createElement('div');
      m.className = 'n2-mark';
      this.markWrap.appendChild(m);
      this.marks.push(m);
    }
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.marks.forEach((m, i) => {
      const p = points[i];
      if (!p) return void (m.style.display = 'none');
      _v.set(p.x, p.y, p.z).project(cam);
      if (_v.z > 1 || Math.abs(_v.x) > 1.05 || Math.abs(_v.y) > 1.05) return void (m.style.display = 'none');
      m.style.display = 'block';
      m.style.transform = `translate(${((_v.x + 1) / 2) * w}px, ${((1 - _v.y) / 2) * h}px) rotate(45deg) scale(${p.hot ? 1.25 : 1})`;
      m.classList.toggle('hot', !!p.hot);
    });
  }

  /** level 0..1 (how far the player's noise carries), alert: an Echo is homing in. */
  setNoise(level, alert = false, dt = 1 / 60) {
    this.noiseLevel += (level - this.noiseLevel) * Math.min(1, dt * 10);
    this.noiseT += dt;
    if ((this.noiseAcc = (this.noiseAcc ?? 0) + dt) < 1 / 30) return;
    this.noiseAcc = 0;
    this.hist.copyWithin(0, 1);
    this.hist[this.hist.length - 1] = this.noiseLevel;
    const g = this.noiseCtx;
    const W = 120;
    const H = 26;
    g.clearRect(0, 0, W, H);
    g.strokeStyle = alert ? 'rgba(255,110,90,0.95)' : this.noiseLevel > 0.45 ? 'rgba(255,200,120,0.9)' : 'rgba(143,211,255,0.85)';
    g.lineWidth = 1.5;
    g.beginPath();
    for (let i = 0; i < this.hist.length; i++) {
      const x = (i / (this.hist.length - 1)) * W;
      const a = this.hist[i] * (H / 2 - 2);
      const y = H / 2 + Math.sin(i * 1.7 + this.noiseT * 18) * a * (0.6 + 0.4 * Math.sin(i * 0.37 + this.noiseT * 5));
      i ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.stroke();
    this.noiseEl.classList.toggle('alert', alert);
  }

  /** q: {key: 'E', mode: 'mash' | 'timed', progress 0..1, time 0..1 (left), label} or null. */
  qte(q) {
    const e = this.qteEl;
    e.classList.toggle('hidden', !q);
    if (!q) return;
    e.querySelector('kbd').textContent = q.key;
    e.querySelector('.label').textContent = q.label ?? (q.mode === 'mash' ? 'MASH' : 'NOW');
    e.classList.toggle('timed', q.mode !== 'mash');
    const prog = Math.max(0, Math.min(1, q.progress ?? 0));
    e.querySelector('.p').style.strokeDashoffset = String(251.3 * (1 - (q.mode === 'mash' ? prog : 0)));
    e.querySelector('.t').style.strokeDashoffset = String(295.3 * (1 - Math.max(0, q.time)));
    // timed: a ring closing in on the key (press when it meets the icon)
    e.querySelector('.closer').style.transform = `scale(${(1 + 1.6 * Math.max(0, q.time)).toFixed(3)})`;
    e.querySelector('.mark').style.transform = `scale(${(1 + 1.6 * (q.mark ?? 0.6)).toFixed(3)})`;
    e.classList.toggle('hot', q.mode !== 'mash' && q.time < (q.mark ?? 0.6));
    e.classList.toggle('winning', q.mode === 'mash' && prog > 0.6);
  }

  /** One press landed: the icon punches. */
  qtePulse() {
    const e = this.qteEl;
    e.classList.remove('pulse');
    void e.offsetWidth;
    e.classList.add('pulse');
  }

  /** Red edge vignette (0..1): grabs, hits. */
  edge(k) {
    this.edgeEl.style.opacity = String(Math.max(0, Math.min(1, k)).toFixed(3));
  }

  /** kind: null | 'locker' | 'desk' | 'crate' | 'vent' | 'bush'; breath: null (no prompt) or 0..1 left. */
  setHidden(kind, breath = null, holding = false, tip = '') {
    const e = this.hideEl;
    e.classList.toggle('hidden', !kind);
    if (!kind) return;
    if (e.dataset.kind !== kind) e.dataset.kind = kind;
    const b = e.querySelector('.breath');
    b.classList.toggle('hidden', breath === null);
    b.classList.toggle('holding', holding);
    if (breath !== null) b.querySelector('i').style.width = `${Math.round(breath * 100)}%`;
    e.querySelector('.tip').textContent = tip;
  }
}
