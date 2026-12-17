// Pitch deck: ← → / Space / click to move, F fullscreen, N speaker notes, Home/End. #3 in the URL opens slide 3.
const stage = document.getElementById('stage');
const slides = [...document.querySelectorAll('.slide')];
const num = document.getElementById('num');
const notes = document.getElementById('notes');
let cur = 0;

function fit() {
  const s = Math.min(innerWidth / 1920, innerHeight / 1080);
  stage.style.transform = `scale(${s}) translate(-50%, -50%)`;
}

function show(i) {
  cur = Math.max(0, Math.min(slides.length - 1, i));
  slides.forEach((s, k) => {
    s.classList.toggle('active', k === cur);
    for (const v of s.querySelectorAll('video')) {
      if (k === cur) { v.currentTime = 0; v.play().catch(() => {}); } // muted autoplay only while visible
      else v.pause();
    }
  });
  num.textContent = `${cur + 1} / ${slides.length}`;
  notes.innerHTML = `<div class="h">SPEAKER NOTES · ${cur + 1}</div>${slides[cur].dataset.notes ?? ''}`;
  history.replaceState(null, '', `#${cur + 1}`);
  const next = slides[cur + 1]; // warm the next slide's videos
  next?.querySelectorAll('video').forEach((v) => { if (v.preload !== 'auto') v.preload = 'auto'; });
}

addEventListener('keydown', (e) => {
  const k = e.key;
  if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(k)) show(cur + 1);
  else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(k)) show(cur - 1);
  else if (k === 'Home') show(0);
  else if (k === 'End') show(slides.length - 1);
  else if (k === 'f' || k === 'F') document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {});
  else if (k === 'n' || k === 'N') notes.hidden = !notes.hidden;
  else return;
  e.preventDefault();
});
addEventListener('click', (e) => { if (!e.target.closest('#notes')) show(cur + (e.clientX < innerWidth * 0.2 ? -1 : 1)); });
addEventListener('resize', fit);
fit();
show((parseInt(location.hash.slice(1), 10) || 1) - 1);
