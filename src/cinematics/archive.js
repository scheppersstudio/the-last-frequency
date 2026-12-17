/**
 * "Archive footage": a quiet VHS overlay over fixed in-engine shots of the station (stills captured
 * from the real lab / hall / reactor scenes by scripts/archive-stills.mjs): soft scanlines, a slow
 * tracking band, a vignette, REC + timecode in thin type, and a line waveform that moves with the
 * narration. No frames or boxes (C3).
 * show({ image, cam, time, mode?, label? } | null); image null = no picture.
 *   mode 'tape': a recorded audio log — a circular signal ring that breathes with the voice
 *   mode 'lullaby': Project Lullaby's link schematic, animated (archiveViz.js)
 *   mode 'lost': no carrier — her beacon on a tracker map dies, the line goes flat and red
 */
import { lullaby, tracker } from './archiveViz.js';

const CSS = `
.arc { position: absolute; inset: 0; background: #040608; display: none; font-family: Rajdhani, sans-serif; color: rgba(222,232,226,.82); }
.arc img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover;
  filter: grayscale(.5) sepia(.22) contrast(1.06) brightness(1.08) saturate(.9) blur(.45px); animation: arc-breathe 7s ease-in-out infinite alternate; }
.arc canvas.viz { position: absolute; inset: 0; width: 100%; height: 100%; display: none; }
.arc.vizmode canvas.viz { display: block; }
.arc.vizmode img { visibility: hidden; }
.arc.vizmode .rec, .arc.vizmode .tc, .arc.vizmode .cam, .arc.vizmode canvas.wave { display: none; } /* the display draws its own header */
.arc.bare .rec, .arc.bare .tc, .arc.bare .cam, .arc.bare canvas.wave { display: none; } /* spec.bare: only the dial (cold open) */
.arc.vizmode .vig { background: radial-gradient(ellipse 90% 85% at 50% 50%, transparent 62%, rgba(2,4,6,.6) 100%); }
.arc .lines { position: absolute; inset: 0; background: repeating-linear-gradient(0deg, rgba(0,0,0,.2) 0 1px, transparent 1px 3px); }
.arc .vig { position: absolute; inset: 0; background: radial-gradient(ellipse 80% 75% at 50% 50%, transparent 50%, rgba(2,4,6,.78) 100%); }
.arc .roll { position: absolute; left: 0; right: 0; height: 7vh; background: linear-gradient(transparent, rgba(200,230,210,.05), transparent); animation: arc-roll 5.5s linear infinite; }
.arc .rec, .arc .tc, .arc .cam { position: absolute; font-size: 13px; font-weight: 600; letter-spacing: .32em; font-variant-numeric: tabular-nums;
  text-shadow: .6px 0 rgba(255,80,80,.35), -.6px 0 rgba(80,160,255,.35), 0 0 10px rgba(0,0,0,.8); }
.arc .rec { top: 14.5vh; left: 4.2vw; }
.arc .rec b { display: inline-block; width: 7px; height: 7px; margin: 0 12px 1px 0; border-radius: 50%; background: #ff4a3d; box-shadow: 0 0 8px rgba(255,74,61,.8); animation: arc-blink 1.2s steps(1) infinite; }
.arc .tc { top: 14.5vh; right: 4.2vw; }
.arc .cam { top: calc(14.5vh + 24px); left: 4.2vw; font-size: 11px; color: rgba(222,232,226,.55); }
.arc canvas.wave { position: absolute; right: 4.2vw; top: calc(14.5vh + 20px); width: 16vw; height: 4vh; }
.arc .ring { position: absolute; left: 50%; top: 50%; width: min(42vh, 380px); transform: translate(-50%, -54%); display: none; text-align: center; }
.arc .ring canvas { width: 100%; aspect-ratio: 1; display: block; }
.arc .ring p { margin: 1.4vh 0 0; font-size: 14px; font-weight: 300; letter-spacing: .5em; text-indent: .5em; color: rgba(226,236,230,.8); white-space: nowrap; }
.arc.tapemode img, .arc.lostmode img { visibility: hidden; }
.arc.tapemode .ring { display: block; }
.arc.tapemode .rec b, .arc.lostmode .rec b { display: none; }
.arc.lostmode { background: #030304; }
.arc.lostmode .cam, .arc.lostmode .rec, .arc.lostmode .ring p { color: rgba(255,120,104,.8); }
@keyframes arc-roll { from { top: -8vh; } to { top: 100vh; } }
@keyframes arc-blink { 50% { opacity: 0; } }
@keyframes arc-breathe { from { transform: scale(1); } to { transform: scale(1.025); } }
`;

const MINT = '159, 227, 190';
const RED = '255, 104, 88';

export class ArchiveFeed {
  constructor(parent) {
    if (!document.getElementById('arc-style')) {
      const s = document.createElement('style');
      s.id = 'arc-style';
      s.textContent = CSS;
      document.head.appendChild(s);
    }
    const el = document.createElement('div');
    el.className = 'arc';
    el.innerHTML = '<img alt=""><canvas class="viz" width="1280" height="720"></canvas><div class="lines"></div><div class="vig"></div><div class="roll"></div>' +
      '<div class="rec"><b></b><span>REC</span></div><div class="tc"></div><div class="cam"></div>' +
      '<canvas class="wave" width="400" height="80"></canvas>' +
      '<div class="ring"><canvas width="520" height="520"></canvas><p></p></div>';
    parent.appendChild(el);
    this.el = el;
    this.img = el.querySelector('img');
    this.tc = el.querySelector('.tc');
    this.cam = el.querySelector('.cam');
    this.wave = el.querySelector('canvas.wave').getContext('2d');
    this.viz = el.querySelector('canvas.viz').getContext('2d');
    this.ring = el.querySelector('.ring canvas').getContext('2d');
    this.rec = el.querySelector('.rec span');
    this.label = el.querySelector('.ring p');
    this.spec = null;
    this.level = 0;
  }

  show(spec) {
    this.spec = spec ?? null;
    this.el.style.display = spec ? 'block' : 'none';
    if (!spec) return;
    this.img.style.visibility = spec.image ? 'visible' : 'hidden';
    if (spec.image) this.img.src = `assets/textures/archive/${spec.image}.jpg`;
    this.cam.textContent = spec.cam ?? '';
    this.el.classList.toggle('tapemode', spec.mode === 'tape');
    this.el.classList.toggle('lostmode', spec.mode === 'lost');
    this.el.classList.toggle('vizmode', spec.mode === 'lost' || spec.mode === 'lullaby');
    this.el.classList.toggle('bare', !!spec.bare);
    this.label.textContent = spec.mode === 'lost' ? 'NO CARRIER' : spec.label ?? '';
    this.rec.textContent = spec.mode === 'tape' ? 'PLAY' : spec.mode === 'lost' ? 'SIGNAL' : 'REC';
    this.level = 0;
  }

  update(t, speaking) {
    if (!this.spec) return;
    const total = (this.spec.time ?? 0) + t;
    const p = (n) => String(Math.floor(n)).padStart(2, '0');
    this.tc.textContent = `${p(total / 3600)}:${p((total / 60) % 60)}:${p(total % 60)}  ${p((total % 1) * 25)}`;
    const lost = this.spec.mode === 'lost';
    // a smoothed voice level: the line and the ring swell with the words, settle in the pauses
    const target = speaking && !lost ? 0.55 + 0.45 * Math.abs(Math.sin(t * 7.3) * Math.sin(t * 2.9 + 1)) : 0;
    this.level += (target - this.level) * 0.18;
    this.#line(t, lost);
    if (this.spec.mode === 'tape') this.#ring(t, false);
    else if (this.spec.mode === 'lullaby') lullaby(this.viz, t);
    else if (lost) tracker(this.viz, t);
    // the picture jumps now and then, like worn tape
    this.img.style.translate = Math.random() < 0.02 ? `${((Math.random() - 0.5) * 10).toFixed(1)}px 0` : '0 0';
  }

  /** Oscilloscope line, bottom right. */
  #line(t, lost) {
    const c = this.wave;
    const W = 400;
    const H = 80;
    c.clearRect(0, 0, W, H);
    c.lineWidth = 2;
    c.strokeStyle = `rgba(${lost ? RED : MINT}, .85)`;
    c.shadowColor = `rgba(${lost ? RED : MINT}, .7)`;
    c.shadowBlur = 8;
    c.beginPath();
    for (let x = 0; x <= W; x += 4) {
      const u = x / W;
      const env = Math.sin(u * Math.PI); // quiet at both ends
      const y = H / 2 + env * (this.level * 26 * Math.sin(u * 38 + t * 11) * Math.sin(u * 9 - t * 4) + 1.2 * Math.sin(u * 80 + t * 30));
      if (x === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.stroke();
  }

  /** Circular signal ring (tape / lost): dial ticks + a radial waveform that breathes with the voice. */
  #ring(t, lost) {
    const c = this.ring;
    const S = 520;
    const R = 150;
    c.clearRect(0, 0, S, S);
    c.save();
    c.translate(S / 2, S / 2);
    const col = lost ? RED : MINT;
    c.lineWidth = 1;
    c.shadowBlur = 0;
    if (lost) {
      // the carrier dies: the ring collapses to nothing before CONTACT LOST comes up
      const k = Math.max(0, 1 - t / 0.9);
      if (k <= 0) return c.restore();
      c.scale(k, k);
      c.globalAlpha = k;
    }
    for (const [r, a] of [[R + 62, 0.1], [R + 34, 0.14], [R - 36, 0.1]]) {
      c.strokeStyle = `rgba(${col}, ${a})`;
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.stroke();
    }
    c.strokeStyle = `rgba(${col}, .32)`;
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      const r0 = R + 62;
      const r1 = r0 + (i % 6 ? 5 : 11);
      c.beginPath();
      c.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      c.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
      c.stroke();
    }
    const flat = lost ? 0.15 : 1;
    for (const [w, alpha, blur, k] of [[2.4, 0.9, 14, 1], [1, 0.35, 0, 0.6]]) {
      c.lineWidth = w;
      c.strokeStyle = `rgba(${col}, ${alpha})`;
      c.shadowColor = `rgba(${col}, .8)`;
      c.shadowBlur = blur;
      c.beginPath();
      for (let i = 0; i <= 180; i++) {
        const a = (i / 180) * Math.PI * 2;
        const d = flat * (this.level * 26 * k * Math.sin(a * 9 + t * 6) * Math.sin(a * 4 - t * 3.1) + 2.2 * Math.sin(a * 23 + t * 14));
        const r = R + d;
        if (i === 0) c.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      c.closePath();
      c.stroke();
    }
    if (!lost) {
      // a slow sweep, like a scope beam
      const a = t * 0.9;
      const g = c.createLinearGradient(0, 0, Math.cos(a) * (R + 60), Math.sin(a) * (R + 60));
      g.addColorStop(0, `rgba(${col}, 0)`);
      g.addColorStop(1, `rgba(${col}, .35)`);
      c.strokeStyle = g;
      c.lineWidth = 1;
      c.shadowBlur = 0;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(Math.cos(a) * (R + 60), Math.sin(a) * (R + 60));
      c.stroke();
    }
    c.restore();
  }

  dispose() {
    this.el.remove();
  }
}
