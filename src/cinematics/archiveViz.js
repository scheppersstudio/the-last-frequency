/**
 * Animated archive displays for the OPENING (C3), drawn on one canvas inside the VHS overlay:
 *   lullaby(c, t)  Project Lullaby's link schematic: sleepers in their tubes, each mind's signal
 *                  running down through the rock into the thing below, the sync rising as it sleeps.
 *   tracker(c, t)  The night Mara's beacon died: a topographic map of Blackpine, a radar sweep, her
 *                  blip, the signal bars falling one by one, then the fix is gone.
 * Canvas space is 1280 × 720 under the letterbox: content stays between y≈95 and y≈545 (subtitles below);
 * colours match the game (mint signal, cold blue, red for loss).
 */
const W = 1280;
const H = 720;
const MINT = (a) => `rgba(159, 227, 190, ${a})`;
const BLUE = (a) => `rgba(140, 190, 255, ${a})`;
const RED = (a) => `rgba(255, 96, 80, ${a})`;
const DIM = (a) => `rgba(210, 222, 230, ${a})`;
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

function text(c, s, x, y, { size = 13, weight = 600, color = DIM(0.7), spacing = 4, align = 'left' } = {}) {
  c.font = `${weight} ${size}px Rajdhani, sans-serif`;
  c.letterSpacing = `${spacing}px`;
  c.textAlign = align;
  c.fillStyle = color;
  c.fillText(s, x, y);
  c.letterSpacing = '0px';
}

function grid(c, color, step = 40) {
  c.strokeStyle = color;
  c.lineWidth = 1;
  c.beginPath();
  for (let x = 0; x <= W; x += step) (c.moveTo(x + 0.5, 0), c.lineTo(x + 0.5, H));
  for (let y = 0; y <= H; y += step) (c.moveTo(0, y + 0.5), c.lineTo(W, y + 0.5));
  c.stroke();
}

// a few fixed sleepers: x across the hall, a small height jitter so they don't look stamped
const TUBES = Array.from({ length: 11 }, (_, i) => ({ x: 170 + i * 94, lit: 0.6 + i * 0.32, id: String(3 + i * 4).padStart(2, '0') }));
const CORE = { x: W / 2, y: 470 };

function capsule(c, x, y, w, h) {
  const r = w / 2;
  c.beginPath();
  c.moveTo(x - r, y - h / 2 + r);
  c.arc(x, y - h / 2 + r, r, Math.PI, 0);
  c.lineTo(x + r, y + h / 2 - r);
  c.arc(x, y + h / 2 - r, r, 0, Math.PI);
  c.closePath();
}

function sleeper(c, x, y, a) {
  c.fillStyle = BLUE(0.28 * a);
  c.beginPath();
  c.arc(x, y - 30, 7, 0, Math.PI * 2);
  c.fill();
  c.beginPath();
  c.moveTo(x - 9, y - 20);
  c.quadraticCurveTo(x, y - 24, x + 9, y - 20);
  c.lineTo(x + 6, y + 18);
  c.lineTo(x + 3, y + 36);
  c.lineTo(x - 3, y + 36);
  c.lineTo(x - 6, y + 18);
  c.closePath();
  c.fill();
}

/** Point + tangent on the cable from a tube down to the core (a cubic curve). */
function cable(x0, y0, k) {
  const p = [[x0, y0], [x0, y0 + 90], [CORE.x + (x0 - CORE.x) * 0.3, CORE.y - 110], [CORE.x + (x0 - CORE.x) * 0.06, CORE.y - 34]];
  const u = 1 - k;
  const x = u * u * u * p[0][0] + 3 * u * u * k * p[1][0] + 3 * u * k * k * p[2][0] + k * k * k * p[3][0];
  const y = u * u * u * p[0][1] + 3 * u * u * k * p[1][1] + 3 * u * k * k * p[2][1] + k * k * k * p[3][1];
  return [x, y];
}

export function lullaby(c, t) {
  c.clearRect(0, 0, W, H);
  c.fillStyle = '#05090b';
  c.fillRect(0, 0, W, H);
  grid(c, 'rgba(120, 200, 180, 0.045)');
  // ground: the station floor, then rock strata down to the thing
  c.strokeStyle = DIM(0.18);
  c.beginPath();
  c.moveTo(60, 312.5);
  c.lineTo(W - 60, 312.5);
  c.stroke();
  for (let i = 0; i < 6; i++) {
    const y = 336 + i * 28;
    c.strokeStyle = `rgba(160, 150, 130, ${0.05 + (i % 3 === 0 ? 0.04 : 0)})`;
    c.beginPath();
    for (let x = 60; x <= W - 60; x += 20) c.lineTo(x, y + Math.sin(x * 0.012 + i) * 6);
    c.stroke();
  }
  text(c, 'STATION LEVEL  ·  −40 M', 62, 304, { size: 11, color: DIM(0.45) });
  text(c, 'BEDROCK  ·  −310 M', 62, 500, { size: 11, color: DIM(0.4) });
  // the sleepers and their links: one after another, each mind's signal runs down to the core
  let linked = 0;
  for (const tube of TUBES) {
    const on = ease((t - tube.lit) / 0.5);
    if (on > 0.5) linked++;
    const y = 236;
    capsule(c, tube.x, y, 42, 100);
    c.fillStyle = BLUE(0.04 + on * 0.06);
    c.fill();
    c.strokeStyle = BLUE(0.25 + on * 0.45);
    c.lineWidth = 1.5;
    c.stroke();
    sleeper(c, tube.x, y + 4, 0.5 + on);
    text(c, `S-${tube.id}`, tube.x, 176, { size: 10, color: DIM(0.35 + on * 0.3), spacing: 2, align: 'center' });
    if (on <= 0) continue;
    // the cable, drawn as far as the signal has reached, with a travelling ripple
    c.strokeStyle = MINT(0.12 + on * 0.18);
    c.lineWidth = 1;
    c.beginPath();
    for (let k = 0; k <= on; k += 0.02) c.lineTo(...cable(tube.x, y + 50, k));
    c.stroke();
    c.strokeStyle = MINT(0.75 * on);
    c.lineWidth = 1.6;
    c.shadowColor = MINT(0.9);
    c.shadowBlur = 8;
    c.beginPath();
    for (let k = 0; k <= on; k += 0.01) {
      const [x, yy] = cable(tube.x, y + 50, k);
      const wob = Math.sin(k * 60 - t * 9 + tube.x) * 3 * Math.sin(k * Math.PI);
      c.lineTo(x + wob, yy);
    }
    c.stroke();
    c.shadowBlur = 0;
    // a pulse riding down the cable
    const k = (t * 0.55 + tube.x * 0.001) % 1;
    if (k < on) {
      const [px, py] = cable(tube.x, y + 50, k);
      c.fillStyle = MINT(0.9);
      c.beginPath();
      c.arc(px, py, 2.4, 0, Math.PI * 2);
      c.fill();
    }
  }
  // the thing below: a dark mass that breathes slower and slower as the minds sync
  const sync = Math.min(98.6, (linked / TUBES.length) * 98.6);
  const calm = sync / 98.6;
  const rate = 2.6 - calm * 1.9;
  const breath = 0.5 + 0.5 * Math.sin(t * rate);
  c.save();
  c.translate(CORE.x, CORE.y);
  c.beginPath();
  for (let i = 0; i <= 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    const r = 70 + 8 * Math.sin(a * 5 + t * 0.7) + 6 * Math.sin(a * 9 - t * 1.1) + breath * 5;
    c.lineTo(Math.cos(a) * r * 1.6, Math.sin(a) * r * 0.55);
  }
  c.closePath();
  const g = c.createRadialGradient(0, 0, 10, 0, 0, 120);
  g.addColorStop(0, '#000');
  g.addColorStop(1, '#0a0d10');
  c.fillStyle = g;
  c.fill();
  c.strokeStyle = BLUE(0.25 + breath * 0.25 * (1 - calm * 0.6));
  c.lineWidth = 1.5;
  c.shadowColor = BLUE(0.8);
  c.shadowBlur = 18;
  c.stroke();
  c.shadowBlur = 0;
  // its eye: closed, a thin seam that glows less as it sleeps
  c.strokeStyle = `rgba(255, 200, 140, ${0.5 - calm * 0.35})`;
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(-46, 0);
  c.quadraticCurveTo(0, 7 - calm * 5, 46, 0);
  c.stroke();
  c.restore();
  text(c, 'SUBJECT 0', CORE.x + 160, CORE.y - 6, { size: 14, color: DIM(0.8) });
  text(c, calm > 0.95 ? 'DORMANT' : 'ACTIVE', CORE.x + 160, CORE.y + 14, { size: 12, color: calm > 0.95 ? MINT(0.8) : RED(0.8) });
  // header + readout (no boxes: hairlines and aligned type)
  text(c, 'PROJECT LULLABY', 62, 122, { size: 22, weight: 300, color: DIM(0.92), spacing: 9 });
  text(c, 'ONE SIGNAL FROM MANY MINDS', 62, 146, { size: 11, color: MINT(0.7) });
  text(c, 'LINKED', W - 380, 112, { size: 11, color: DIM(0.55) });
  text(c, `${String(Math.min(112, linked * 10 + 2)).padStart(3, '0')} / 112`, W - 62, 112, { size: 16, color: DIM(0.9), align: 'right' });
  text(c, 'SYNC', W - 380, 140, { size: 11, color: DIM(0.55) });
  text(c, `${sync.toFixed(1)} %`, W - 62, 140, { size: 16, color: MINT(0.95), align: 'right' });
  c.fillStyle = MINT(0.15);
  c.fillRect(W - 380, 150, 318, 2);
  c.fillStyle = MINT(0.85);
  c.fillRect(W - 380, 150, 318 * (sync / 100), 2);
}

// --- the tracker -------------------------------------------------------------------------------------
const BLIP = { x: 660, y: 330 };
const CONTOURS = Array.from({ length: 18 }, (_, i) => ({ cx: 600 + Math.sin(i * 1.7) * 80, cy: 320 + Math.cos(i * 1.3) * 40, r: 30 + i * 30, s: i * 0.7 }));

export function tracker(c, t) {
  c.clearRect(0, 0, W, H);
  c.fillStyle = '#0d0909';
  c.fillRect(0, 0, W, H);
  grid(c, 'rgba(255, 120, 100, 0.07)', 64);
  // topographic lines of Blackpine
  c.lineWidth = 1;
  for (const k of CONTOURS) {
    c.strokeStyle = `rgba(230, 180, 160, ${k.r % 90 === 0 ? 0.3 : 0.15})`;
    c.beginPath();
    for (let i = 0; i <= 90; i++) {
      const a = (i / 90) * Math.PI * 2;
      const r = k.r * (1 + 0.12 * Math.sin(a * 3 + k.s) + 0.06 * Math.sin(a * 7 - k.s));
      c.lineTo(k.cx + Math.cos(a) * r * 1.4, k.cy + Math.sin(a) * r * 0.62);
    }
    c.stroke();
  }
  text(c, 'BLACKPINE STATE FOREST', 62, 122, { size: 22, weight: 300, color: DIM(0.92), spacing: 9 });
  text(c, 'PERSONAL BEACON  ·  M. VALE  ·  2046', 62, 146, { size: 11, color: RED(0.85) });
  // the road and the station on the map, so it reads as a place
  c.strokeStyle = DIM(0.35);
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(0, 470);
  c.bezierCurveTo(260, 440, 380, 380, 520, 360);
  c.bezierCurveTo(600, 350, 620, 300, 760, 250);
  c.stroke();
  text(c, 'HWY 17', 150, 450, { size: 10, color: DIM(0.45) });
  c.strokeStyle = DIM(0.5);
  c.lineWidth = 1;
  c.strokeRect(842.5, 402.5, 18, 18);
  text(c, 'RESEARCH STATION 4', 870, 416, { size: 10, color: DIM(0.5) });
  // the radar sweep round her last fix
  const sweep = t * 2.2;
  const grad = c.createConicGradient(sweep, BLIP.x, BLIP.y);
  grad.addColorStop(0, RED(0.4));
  grad.addColorStop(0.12, RED(0));
  grad.addColorStop(1, RED(0));
  c.fillStyle = grad;
  c.beginPath();
  c.arc(BLIP.x, BLIP.y, 205, 0, Math.PI * 2);
  c.fill();
  for (const r of [70, 138, 205]) {
    c.strokeStyle = RED(0.28);
    c.beginPath();
    c.arc(BLIP.x, BLIP.y, r, 0, Math.PI * 2);
    c.stroke();
  }
  // signal strength: five bars falling one by one, then the fix is gone
  const fall = (i) => ease((t - 0.25 - (4 - i) * 0.22) / 0.25);
  const lostAt = 1.55;
  const alive = t < lostAt;
  const flicker = alive && t > 1.15 ? (Math.random() < 0.5 ? 1 : 0.2) : 1;
  if (alive) {
    const p = 0.5 + 0.5 * Math.sin(t * 9);
    c.fillStyle = RED(0.9 * flicker);
    c.shadowColor = RED(1);
    c.shadowBlur = 16;
    c.beginPath();
    c.arc(BLIP.x, BLIP.y, 5, 0, Math.PI * 2);
    c.fill();
    c.shadowBlur = 0;
    c.strokeStyle = RED(0.6 * (1 - p) * flicker);
    c.beginPath();
    c.arc(BLIP.x, BLIP.y, 6 + p * 24, 0, Math.PI * 2);
    c.stroke();
    text(c, 'M. VALE', BLIP.x + 22, BLIP.y - 8, { size: 13, color: DIM(0.85 * flicker) });
  } else {
    // where she was: a crosshair over nothing
    const a = Math.min(1, (t - lostAt) / 0.4);
    c.strokeStyle = RED(0.55 * a);
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(BLIP.x - 26, BLIP.y + 0.5);
    c.lineTo(BLIP.x - 8, BLIP.y + 0.5);
    c.moveTo(BLIP.x + 8, BLIP.y + 0.5);
    c.lineTo(BLIP.x + 26, BLIP.y + 0.5);
    c.moveTo(BLIP.x + 0.5, BLIP.y - 26);
    c.lineTo(BLIP.x + 0.5, BLIP.y - 8);
    c.moveTo(BLIP.x + 0.5, BLIP.y + 8);
    c.lineTo(BLIP.x + 0.5, BLIP.y + 26);
    c.stroke();
    // the blip's last trace fading where she was
    c.fillStyle = RED(0.35 * (1 - a));
    c.beginPath();
    c.arc(BLIP.x, BLIP.y, 5, 0, Math.PI * 2);
    c.fill();
    text(c, 'CONTACT LOST', BLIP.x + 40, BLIP.y + 6, { size: 20, weight: 600, color: RED(a), spacing: 7 });
    text(c, 'LAST FIX  03:12:44  ·  NO CARRIER', BLIP.x + 40, BLIP.y + 28, { size: 11, color: DIM(0.7 * a) });
  }
  // readout, right
  const X = W - 300;
  text(c, 'SIGNAL', X, 178, { size: 11, color: DIM(0.6) });
  for (let i = 0; i < 5; i++) {
    const h = 14 + i * 9;
    const k = 1 - fall(i);
    c.fillStyle = RED(0.18);
    c.fillRect(X + i * 16, 232 - h, 9, h);
    c.fillStyle = RED(0.9 * k);
    c.fillRect(X + i * 16, 232 - h * k, 9, h * k);
  }
  const db = alive ? -48 - t * 22 : null;
  text(c, db === null ? '— ∞ dB' : `${db.toFixed(0)} dB`, X + 100, 230, { size: 16, color: alive ? DIM(0.85) : RED(0.9) });
  c.strokeStyle = DIM(0.15);
  c.beginPath();
  c.moveTo(X, 248.5);
  c.lineTo(W - 62, 248.5);
  c.stroke();
  // the carrier, bottom: a line that goes flat
  const amp = alive ? 18 * (1 - t / lostAt) : 0;
  c.strokeStyle = RED(0.8);
  c.lineWidth = 1.6;
  c.shadowColor = RED(0.8);
  c.shadowBlur = 8;
  c.beginPath();
  for (let x = 62; x <= W - 62; x += 4) c.lineTo(x, 530 + Math.sin(x * 0.07 + t * 14) * amp * Math.sin(((x - 62) / (W - 124)) * Math.PI));
  c.stroke();
  c.shadowBlur = 0;
}
