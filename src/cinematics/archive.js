/**
 * "Archive footage": a CRT / VHS overlay over fixed in-engine shots of the station (stills captured
 * from the real lab / hall / reactor scenes by scripts/archive-stills.mjs), with scanlines, REC,
 * a running timecode and a waveform that moves with the narration.
 * show({ image, cam, time } | null); image null = no signal, waveform only.
 */
const CSS = `
.arc { position: absolute; inset: 0; background: #05070a; display: none; font-family: ui-monospace, Consolas, monospace; color: #d9e6dc; }
.arc img { position: absolute; inset: 11vh 0; width: 100%; height: 78vh; object-fit: cover; filter: grayscale(.65) sepia(.25) contrast(1.15) brightness(1.15) blur(.6px); }
.arc .lines { position: absolute; inset: 0; background: repeating-linear-gradient(0deg, rgba(0,0,0,.34) 0 1px, transparent 1px 3px); }
.arc .vig { position: absolute; inset: 0; background: radial-gradient(ellipse at center, transparent 48%, rgba(0,0,0,.85) 100%); }
.arc .roll { position: absolute; left: 0; right: 0; height: 9vh; background: linear-gradient(transparent, rgba(190,220,200,.09), transparent); animation: arc-roll 3.2s linear infinite; }
.arc .rec, .arc .tc, .arc .cam { position: absolute; font-size: 20px; letter-spacing: .16em; text-shadow: 2px 0 rgba(255,60,60,.45), -2px 0 rgba(60,140,255,.45); }
.arc .rec { top: 14vh; left: 4vw; }
.arc .rec b { display: inline-block; width: 13px; height: 13px; margin-right: 10px; border-radius: 50%; background: #ff3b30; animation: arc-blink 1.1s steps(1) infinite; }
.arc .tc { top: 14vh; right: 4vw; }
.arc .cam { bottom: 22vh; left: 4vw; font-size: 16px; }
.arc canvas { position: absolute; right: 4vw; bottom: 20vh; width: 22vw; height: 7vh; }
.arc .tape { position: absolute; left: 50%; top: 64%; width: 420px; height: 250px; margin: -125px 0 0 -210px; transform: scale(.8); display: none; border-radius: 14px;
  background: linear-gradient(#3a3631, #221f1c); box-shadow: 0 0 0 3px #110f0d, 0 20px 60px #000; filter: sepia(.5) contrast(1.05); }
.arc .tape .label { position: absolute; left: 28px; right: 28px; top: 22px; height: 62px; background: #d9cfae; color: #2a2a3a; font: italic 22px "Segoe Script", cursive; padding: 14px 18px; box-sizing: border-box; }
.arc .tape .win { position: absolute; left: 92px; right: 92px; top: 108px; height: 76px; border-radius: 38px; background: #0f0d0b; box-shadow: inset 0 0 0 3px #4a4540; }
.arc .tape .reel { position: absolute; top: 116px; width: 60px; height: 60px; border-radius: 50%; background: repeating-conic-gradient(#d8d2c4 0 20deg, #6a645a 20deg 60deg); animation: arc-spin 1.6s linear infinite; }
.arc .tape .reel.l { left: 104px; } .arc .tape .reel.r { right: 104px; }
.arc .tape .reel::after { content: ''; position: absolute; inset: 22px; border-radius: 50%; background: #0f0d0b; }
.arc.stopped .tape .reel { animation-play-state: paused; }
.arc.tapemode img, .arc.lostmode img { visibility: hidden; }
.arc.tapemode .tape { display: block; }
.arc.tapemode .rec b, .arc.lostmode .rec b { display: none; }
.arc.lostmode { background: #020303; }
.arc.lostmode .cam, .arc.lostmode .rec { color: #ff5a4a; }
@keyframes arc-spin { to { transform: rotate(360deg); } }
@keyframes arc-roll { from { top: -10vh; } to { top: 100vh; } }
@keyframes arc-blink { 50% { opacity: 0; } }
`;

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
    el.innerHTML = '<img alt=""><div class="lines"></div><div class="vig"></div><div class="roll"></div>' +
      '<div class="rec"><b></b>REC</div><div class="tc"></div><div class="cam"></div><canvas width="320" height="60"></canvas>' +
      '<div class="tape"><div class="label"></div><div class="win"></div><span class="reel l"></span><span class="reel r"></span></div>';
    parent.appendChild(el);
    this.el = el;
    this.img = el.querySelector('img');
    this.tc = el.querySelector('.tc');
    this.cam = el.querySelector('.cam');
    this.ctx = el.querySelector('canvas').getContext('2d');
    this.rec = el.querySelector('.rec');
    this.label = el.querySelector('.tape .label');
    this.spec = null;
  }

  show(spec) {
    this.spec = spec ?? null;
    this.el.style.display = spec ? 'block' : 'none';
    if (!spec) return;
    this.img.style.visibility = spec.image ? 'visible' : 'hidden';
    if (spec.image) this.img.src = `assets/textures/archive/${spec.image}.jpg`;
    this.cam.textContent = spec.cam ?? '';
    // C2: 'tape' = a recorded audio log (cassette, PLAY), 'lost' = no carrier, flat line
    this.el.classList.toggle('tapemode', spec.mode === 'tape');
    this.el.classList.toggle('lostmode', spec.mode === 'lost');
    this.el.classList.remove('stopped');
    this.label.textContent = spec.label ?? '';
    this.rec.lastChild.textContent = spec.mode === 'tape' ? '▶ PLAY' : spec.mode === 'lost' ? '■ NO CARRIER' : 'REC';
  }

  update(t, speaking) {
    if (!this.spec) return;
    const total = (this.spec.time ?? 0) + t;
    const p = (n) => String(Math.floor(n)).padStart(2, '0');
    this.tc.textContent = `${p(total / 3600)}:${p((total / 60) % 60)}:${p(total % 60)}:${p((total % 1) * 25)}`;
    const c = this.ctx;
    c.clearRect(0, 0, 320, 60);
    c.fillStyle = this.spec.mode === 'lost' ? '#ff5a4a' : '#9fe3b4';
    if (this.spec.mode === 'tape') this.el.classList.toggle('stopped', !speaking && t > 1);
    for (let i = 0; i < 64; i++) {
      const env = speaking && this.spec.mode !== 'lost' ? Math.abs(Math.sin(i * 0.37 + t * 9) * Math.sin(i * 0.11 - t * 5)) : 0.04;
      const h = 2 + env * 54 * (0.55 + Math.random() * 0.45);
      c.fillRect(i * 5, 30 - h / 2, 3, h);
    }
    // the picture jumps now and then, like worn tape
    this.img.style.transform = Math.random() < 0.03 ? `translateX(${(Math.random() - 0.5) * 14}px)` : 'none';
  }

  dispose() {
    this.el.remove();
  }
}
