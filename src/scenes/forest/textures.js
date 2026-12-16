import * as THREE from 'three';

/**
 * Procedural canvas textures used when no CC0 texture set exists in assets/textures.
 * All are small (≤512 px) and tile.
 */

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function toTexture(c, { srgb = true, repeat = [1, 1] } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.anisotropy = 4;
  return t;
}

/** Tileable value noise (0..1) on a size×size grid, `octaves` layers. */
export function tileNoise(size, rng, cells = 8, octaves = 4) {
  const out = new Float32Array(size * size);
  let amp = 1;
  let total = 0;
  for (let o = 0; o < octaves; o++) {
    const n = cells << o;
    const grid = Float32Array.from({ length: n * n }, () => rng());
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * n;
        const fy = (y / size) * n;
        const x0 = Math.floor(fx);
        const y0 = Math.floor(fy);
        const tx = fx - x0;
        const ty = fy - y0;
        const sx = tx * tx * (3 - 2 * tx);
        const sy = ty * ty * (3 - 2 * ty);
        const g = (i, j) => grid[((j % n) * n) + (i % n)];
        const a = g(x0, y0) + (g(x0 + 1, y0) - g(x0, y0)) * sx;
        const b = g(x0, y0 + 1) + (g(x0 + 1, y0 + 1) - g(x0, y0 + 1)) * sx;
        out[y * size + x] += (a + (b - a) * sy) * amp;
      }
    }
    total += amp;
    amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

function fromField(size, field, colorFn) {
  const [c, g] = canvas(size, size);
  const img = g.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const [r, gg, b] = colorFn(field[i], i);
    img.data.set([r, gg, b, 255], i * 4);
  }
  g.putImageData(img, 0, 0);
  return c;
}

/** Forest floor: dark soil, moss patches, dead-leaf speckles. Returns {map, bumpMap}. */
export function groundTextures(rng, repeat) {
  const S = 256;
  const n = tileNoise(S, rng, 6, 4);
  const fine = tileNoise(S, rng, 32, 2);
  const map = fromField(S, n, (v, i) => {
    const f = fine[i];
    const moss = Math.max(0, v - 0.55) * 2.2;
    const leaf = f > 0.72 ? 0.5 : 0;
    return [24 + v * 22 + leaf * 30 - moss * 6, 22 + v * 18 + moss * 14 + leaf * 14, 16 + v * 12 + moss * 4];
  });
  const bump = fromField(S, n, (v, i) => {
    const b = (v * 0.6 + fine[i] * 0.4) * 255;
    return [b, b, b];
  });
  return { map: toTexture(map, { repeat }), bumpMap: toTexture(bump, { srgb: false, repeat }) };
}

/** Packed dirt path with ruts along v. */
export function pathTextures(rng, repeat) {
  const S = 256;
  const n = tileNoise(S, rng, 8, 4);
  const fine = tileNoise(S, rng, 48, 2);
  const rut = (i) => {
    const x = (i % S) / S;
    return Math.exp(-(((x - 0.3) * 14) ** 2)) + Math.exp(-(((x - 0.7) * 14) ** 2));
  };
  const map = fromField(S, n, (v, i) => {
    const r = rut(i) * 0.25;
    const pebble = fine[i] > 0.75 ? 12 : 0;
    return [40 + v * 22 - r * 30 + pebble, 34 + v * 18 - r * 26 + pebble, 27 + v * 14 - r * 20 + pebble];
  });
  const bump = fromField(S, n, (v, i) => {
    const b = Math.max(0, Math.min(255, (v * 0.5 + fine[i] * 0.5 - rut(i) * 0.3) * 255));
    return [b, b, b];
  });
  return { map: toTexture(map, { repeat }), bumpMap: toTexture(bump, { srgb: false, repeat }) };
}

/** Dead bark: vertical fibres and cracks. */
export function barkTextures(rng, repeat = [2, 3]) {
  const W = 128;
  const H = 256;
  const [c, g] = canvas(W, H);
  const [bc, bg] = canvas(W, H);
  g.fillStyle = '#1f1a16';
  g.fillRect(0, 0, W, H);
  bg.fillStyle = '#808080';
  bg.fillRect(0, 0, W, H);
  for (let i = 0; i < 260; i++) {
    const x = rng() * W;
    const w = 1 + rng() * 3;
    const l = 14 + rng() * 26;
    const shade = rng();
    g.fillStyle = `rgba(${40 + shade * 30},${34 + shade * 24},${28 + shade * 18},0.55)`;
    g.fillRect(x, 0, w, H);
    bg.fillStyle = `rgba(${150 + shade * 100},${150 + shade * 100},${150 + shade * 100},0.5)`;
    bg.fillRect(x, 0, w, H);
    // wrap seam
    if (x + w > W) { g.fillRect(x - W, 0, w, H); bg.fillRect(x - W, 0, w, H); }
    if (rng() < 0.5) {
      const y = rng() * H;
      g.fillStyle = `rgba(8,6,5,0.8)`;
      g.fillRect(x, y, 1.5, l);
      bg.fillStyle = 'rgba(0,0,0,0.9)';
      bg.fillRect(x, y, 1.5, l);
    }
  }
  return { map: toTexture(c, { repeat }), bumpMap: toTexture(bc, { srgb: false, repeat }) };
}

/** Weathered horizontal planks (cabin). */
export function plankTextures(rng, repeat = [1, 1]) {
  const S = 256;
  const [c, g] = canvas(S, S);
  const [bc, bg] = canvas(S, S);
  const rows = 8;
  for (let r = 0; r < rows; r++) {
    const y = (r / rows) * S;
    const h = S / rows;
    const shade = 0.75 + rng() * 0.5;
    g.fillStyle = `rgb(${46 * shade},${37 * shade},${29 * shade})`;
    g.fillRect(0, y, S, h);
    bg.fillStyle = '#a0a0a0';
    bg.fillRect(0, y, S, h);
    for (let i = 0; i < 40; i++) {
      const gy = y + rng() * h;
      g.fillStyle = `rgba(20,15,12,${0.15 + rng() * 0.3})`;
      g.fillRect(rng() * S, gy, 20 + rng() * 80, 1);
    }
    g.fillStyle = '#0b0807';
    g.fillRect(0, y, S, 2);
    bg.fillStyle = '#101010';
    bg.fillRect(0, y, S, 3);
  }
  return { map: toTexture(c, { repeat }), bumpMap: toTexture(bc, { srgb: false, repeat }) };
}

/** Soft round glow (sprites, particles). */
export function glowTexture(size = 64) {
  const [c, g] = canvas(size, size);
  const h = size / 2;
  const grd = g.createRadialGradient(h, h, 0, h, h, h);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.2, 'rgba(255,255,255,0.6)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  return toTexture(c);
}

/** Boot print (glowing scanner trail). */
export function footprintTexture() {
  const [c, g] = canvas(32, 64);
  g.fillStyle = '#fff';
  g.shadowColor = '#fff';
  g.shadowBlur = 5;
  g.beginPath();
  g.ellipse(16, 20, 9, 14, 0, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.ellipse(16, 50, 7, 9, 0, 0, Math.PI * 2);
  g.fill();
  const t = toTexture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Scratched frequency marking ("147.3") on a dark transparent background. */
export function markingTexture(label) {
  const [c, g] = canvas(256, 128);
  g.strokeStyle = '#fff';
  g.fillStyle = '#fff';
  g.shadowColor = '#bfe6ff';
  g.shadowBlur = 10;
  g.font = '700 64px Rajdhani, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(label, 128, 58);
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(40, 100);
  g.lineTo(216, 100); // underline + tick marks like a tuning scale
  for (let x = 48; x <= 208; x += 20) {
    g.moveTo(x, 100);
    g.lineTo(x, x % 40 === 8 ? 88 : 94);
  }
  g.stroke();
  const t = toTexture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Tileable soft noise for the ground mist (greyscale in all channels). */
export function mistTexture(rng) {
  const S = 128;
  const n = tileNoise(S, rng, 4, 3);
  const c = fromField(S, n, (v) => {
    const b = Math.max(0, Math.min(255, (v - 0.3) * 1.8 * 255));
    return [b, b, b];
  });
  return toTexture(c, { srgb: false });
}
