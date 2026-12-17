/**
 * N4: Elias comes to beside the car. Played once, when control is handed to the player after the
 * cold open + OPENING cutscene (which ends on his view): his eyes fall shut → the lids part a little
 * (blurred, dim) → a slow blink → they open fully while the blur clears. ~3.4 s. DOM only (two curved lids over the canvas + a
 * CSS blur on the canvas), never blocks input; any key / click finishes it early.
 * Returns a promise that resolves when the eyes are fully open.
 */
const DUR = 3.4;
/** openness 0 (shut) .. 1 (open) over time, and blur in px. Starts open: the OPENING cutscene ends on his view. */
const KEYS = [
  [0, 1, 0],
  [0.25, 0, 8], // heavy lids drop
  [0.55, 0, 12],
  [1.15, 0.5, 10],
  [1.45, 0.55, 9],
  [1.7, 0.05, 9], // blink
  [1.9, 0.03, 8],
  [2.7, 0.8, 4],
  [DUR, 1, 0],
];
const ease = (x) => x * x * (3 - 2 * x);

function sample(t) {
  for (let i = 1; i < KEYS.length; i++) {
    const [t1, o1, b1] = KEYS[i];
    const [t0, o0, b0] = KEYS[i - 1];
    if (t <= t1) {
      const k = ease((t - t0) / (t1 - t0 || 1));
      return [o0 + (o1 - o0) * k, b0 + (b1 - b0) * k];
    }
  }
  return [1, 0];
}

export function playEyesOpen(game) {
  return new Promise((resolve) => {
    const canvas = game.renderer?.canvas ?? game.renderer?.renderer?.domElement;
    const el = document.createElement('div');
    el.className = 'eyes-open';
    el.innerHTML = '<i class="lid top"></i><i class="lid bottom"></i><i class="veil"></i>';
    if (!document.getElementById('eyes-open-css')) {
      const st = document.createElement('style');
      st.id = 'eyes-open-css';
      st.textContent = `
.eyes-open{position:fixed;inset:0;z-index:20;pointer-events:none;overflow:hidden}
.eyes-open .lid{position:absolute;left:-15vw;width:130vw;height:62vh;background:#000;will-change:transform}
.eyes-open .lid.top{top:0;border-radius:0 0 50% 50%/0 0 34% 34%;box-shadow:0 10px 26px 10px #000}
.eyes-open .lid.bottom{bottom:0;border-radius:50% 50% 0 0/34% 34% 0 0;box-shadow:0 -10px 26px 10px #000}
.eyes-open .veil{position:absolute;inset:0;background:radial-gradient(ellipse at center,rgba(0,0,0,0) 35%,rgba(0,0,0,.85) 100%);}`;
      document.head.appendChild(st);
    }
    document.body.appendChild(el);
    const top = el.querySelector('.top');
    const bottom = el.querySelector('.bottom');
    const veil = el.querySelector('.veil');
    const t0 = performance.now();
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      removeEventListener('keydown', skip, true);
      removeEventListener('pointerdown', skip, true);
      if (canvas) canvas.style.filter = '';
      el.remove();
      resolve();
    };
    const skip = () => (performance.now() - t0 > 400 ? finish() : null);
    addEventListener('keydown', skip, true);
    addEventListener('pointerdown', skip, true);
    game.audio?.play?.('hide_breath_1', { volume: 0.35 }); // a slow breath in as he comes round
    const frame = () => {
      if (done) return;
      const t = (performance.now() - t0) / 1000;
      if (t >= DUR) return finish();
      const [o, blur] = sample(t);
      // lids slide off-screen as the eye opens (at o = 1 they are fully out of view)
      top.style.transform = `translateY(${-o * 104}%)`;
      bottom.style.transform = `translateY(${o * 104}%)`;
      veil.style.opacity = String(0.6 * (1 - o));
      if (canvas) canvas.style.filter = blur > 0.2 ? `blur(${blur.toFixed(1)}px) brightness(${(0.8 + o * 0.2).toFixed(2)})` : '';
      requestAnimationFrame(frame);
    };
    frame();
  });
}
