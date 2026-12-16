import * as THREE from 'three';

/**
 * Clean procedural sci-fi pieces (13G graphics pass) that replace the melted Tripo props:
 * the generator, the security door, framed holo screens, recessed light strips, ceiling light
 * fixtures and a soft additive light cone. Everything is boxes/cylinders on our PBR metals,
 * built in a local Group so callers can mergeStatic() it (one draw per material).
 */

/** Scales a geometry's UVs (cylinders: u = around, v = along). */
export function scaleUV(geo, su, sv) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  return geo;
}

/** Shifts a geometry's UVs (breaks up tiling on repeated wall pieces). */
export function offsetUV(geo, du, dv) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + du, uv.getY(i) + dv);
  return geo;
}

/** Box with world-scale UVs (tile metres per texture repeat), like BaseScene.box. */
export function boxGeo([sx, sy, sz], tile = 1) {
  const geo = new THREE.BoxGeometry(sx, sy, sz);
  const uv = geo.attributes.uv;
  const dims = [[sz, sy], [sz, sy], [sx, sz], [sx, sz], [sx, sy], [sx, sy]];
  for (let f = 0; f < 6; f++) for (let i = f * 4; i < f * 4 + 4; i++) uv.setXY(i, (uv.getX(i) * dims[f][0]) / tile, (uv.getY(i) * dims[f][1]) / tile);
  return geo;
}

/** Adds a mesh to parent. rot: [x, y, z] Euler. */
export function part(parent, geo, mat, pos, rot = null) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...pos);
  if (rot) m.rotation.set(...rot);
  m.castShadow = m.receiveShadow = false;
  parent.add(m);
  return m;
}

/** Cylinder along an axis ('x' | 'y' | 'z'), UVs scaled to ~1 m tiles. */
export function cyl(r, len, axis = 'y', seg = 12, tile = 1) {
  const g = scaleUV(new THREE.CylinderGeometry(r, r, len, seg, 1), Math.max(1, Math.round((2 * Math.PI * r) / tile)), len / tile);
  if (axis === 'x') g.rotateZ(Math.PI / 2);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  return g;
}

/** Yellow/black diagonal hazard stripes (tiles every 0.5 m via userData.tileM). */
export function hazardMaterial() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#16140f';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#b8901c';
  for (let i = -2; i < 4; i++) {
    g.beginPath();
    g.moveTo(i * 64, 128);
    g.lineTo(i * 64 + 32, 128);
    g.lineTo(i * 64 + 160, 0);
    g.lineTo(i * 64 + 128, 0);
    g.fill();
  }
  // wear: dark scuffs
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(20,18,14,${Math.random() * 0.35})`;
    g.fillRect(Math.random() * 128, Math.random() * 128, 1 + Math.random() * 5, 1 + Math.random() * 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  const m = new THREE.MeshStandardMaterial({ map: t, color: 0xa8a8a8, roughness: 0.75, metalness: 0.3 });
  m.userData.tileM = 0.5;
  return m;
}

/**
 * Holographic UI atlas (2 x 2 cells): waveforms, bar meters, a radar ring, text rows. Cyan on
 * near-black so it reads as a lit screen, not a flat colour card.
 */
export function uiAtlasTexture(seed = 1) {
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#020609';
  g.fillRect(0, 0, 512, 512);
  const cyan = (a) => `rgba(90,200,255,${a})`;
  for (let cell = 0; cell < 4; cell++) {
    const ox = (cell % 2) * 256;
    const oy = Math.floor(cell / 2) * 256;
    g.save();
    g.translate(ox, oy);
    // bezel + header bar
    g.strokeStyle = cyan(0.55);
    g.lineWidth = 3;
    g.strokeRect(8, 8, 240, 240);
    g.fillStyle = cyan(0.25);
    g.fillRect(14, 14, 228, 18);
    g.fillStyle = cyan(0.9);
    g.font = 'bold 13px monospace';
    g.fillText(['SIGNAL MONITOR', 'CORE FLUX', 'RELAY GRID', 'CONTAINMENT'][cell], 20, 28);
    // faint grid
    g.strokeStyle = cyan(0.08);
    g.lineWidth = 1;
    for (let x = 14; x < 244; x += 16) { g.beginPath(); g.moveTo(x, 38); g.lineTo(x, 242); g.stroke(); }
    for (let y = 38; y < 244; y += 16) { g.beginPath(); g.moveTo(14, y); g.lineTo(242, y); g.stroke(); }
    if (cell === 0 || cell === 3) {
      // waveform
      g.strokeStyle = cyan(0.95);
      g.lineWidth = 2;
      g.beginPath();
      for (let x = 0; x <= 220; x += 2) {
        const y = 110 + Math.sin(x * 0.09 + cell) * 28 * Math.sin(x * 0.013 + 1) + (rand() - 0.5) * 10;
        x ? g.lineTo(18 + x, y) : g.moveTo(18, y);
      }
      g.stroke();
    }
    if (cell === 1) {
      // radar ring
      g.strokeStyle = cyan(0.7);
      g.lineWidth = 2;
      for (const r of [30, 55, 80]) { g.beginPath(); g.arc(128, 140, r, 0, Math.PI * 2); g.stroke(); }
      g.fillStyle = cyan(0.35);
      g.beginPath(); g.moveTo(128, 140); g.arc(128, 140, 80, -0.6, 0.1); g.fill();
      g.fillStyle = 'rgba(255,90,60,0.95)';
      g.fillRect(150, 110, 6, 6);
    }
    // bar meters
    const bars = cell === 2 ? 12 : 6;
    for (let i = 0; i < bars; i++) {
      const h = 20 + rand() * (cell === 2 ? 150 : 50);
      g.fillStyle = cyan(0.35 + rand() * 0.5);
      if (cell === 2) g.fillRect(22 + i * 18, 236 - h, 12, h);
      else g.fillRect(22 + i * 36, 236 - h, 26, h);
    }
    // text rows
    g.fillStyle = cyan(0.6);
    g.font = '10px monospace';
    for (let r = 0; r < (cell === 2 ? 2 : 3); r++) g.fillText(`${(rand() * 999).toFixed(1).padStart(6, '0')} MHz  ${rand() > 0.3 ? 'OK' : 'ERR'}`, 20, 52 + r * 13);
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Screen plane showing one atlas cell (0..3). */
export function screenGeo(w, h, cell) {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  const u0 = (cell % 2) * 0.5;
  const v0 = 0.5 - Math.floor(cell / 2) * 0.5;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * 0.5, v0 + uv.getY(i) * 0.5);
  return g;
}

/**
 * Wall-mounted holo screen facing local +z: dark bezel with a lip, glass with the UI cell, a
 * small status LED. Adds to parent at pos / rotY.
 */
export function framedScreen(parent, { frame, glass, led }, w, h, pos, rotY, cell) {
  const g = new THREE.Group();
  g.position.set(...pos);
  g.rotation.y = rotY;
  part(g, boxGeo([w + 0.12, h + 0.12, 0.08], 0.5), frame, [0, 0, 0.04]);
  part(g, boxGeo([w + 0.16, 0.035, 0.12], 0.5), frame, [0, h / 2 + 0.07, 0.06]); // top lip
  part(g, screenGeo(w, h, cell), glass, [0, 0, 0.085]);
  if (led) part(g, new THREE.BoxGeometry(0.035, 0.035, 0.02), led, [w / 2 - 0.02, -h / 2 - 0.035, 0.09]);
  parent.add(g);
  return g;
}

/**
 * Ceiling light fixture facing down (local), length along x: dark housing, a lip and a thin
 * emissive diffuser. Returns the group (add to a static group for merging).
 */
export function lightFixture(parent, { housing, diffuser }, len, pos, rotY = 0) {
  const g = new THREE.Group();
  g.position.set(...pos);
  g.rotation.y = rotY;
  part(g, boxGeo([len + 0.12, 0.08, 0.3], 0.5), housing, [0, 0, 0]);
  for (const s of [-1, 1]) part(g, boxGeo([len + 0.12, 0.05, 0.03], 0.5), housing, [0, -0.06, s * 0.135]);
  part(g, new THREE.BoxGeometry(len, 0.02, 0.18), diffuser, [0, -0.05, 0]);
  parent.add(g);
  return g;
}

/**
 * Recessed light strip along local x: a dark channel (two lips + back) with a thin emissive core
 * set back inside it, so it reads as a lit groove, not painted tape. normal = local +z.
 */
export function recessedStrip(parent, { channel, light }, len, pos, rotY = 0, { h = 0.09, depth = 0.07, core = 0.022 } = {}) {
  const g = new THREE.Group();
  g.position.set(...pos);
  g.rotation.y = rotY;
  part(g, boxGeo([len, 0.02, depth], 0.5), channel, [0, h / 2, depth / 2]);
  part(g, boxGeo([len, 0.02, depth], 0.5), channel, [0, -h / 2, depth / 2]);
  part(g, new THREE.BoxGeometry(len - 0.02, core, 0.015), light, [0, 0, 0.012]);
  parent.add(g);
  return g;
}

/**
 * Floor groove light along local x (top face up): two dark lips with a thin emissive strip
 * sunk between them.
 */
export function floorGroove(parent, { channel, light }, len, pos, rotY = 0) {
  const g = new THREE.Group();
  g.position.set(...pos);
  g.rotation.y = rotY;
  for (const s of [-1, 1]) part(g, boxGeo([len, 0.03, 0.035], 0.5), channel, [0, 0.015, s * 0.04]);
  part(g, new THREE.BoxGeometry(len - 0.04, 0.012, 0.035), light, [0, 0.008, 0]);
  parent.add(g);
  return g;
}

/**
 * Diesel generator, ~3.3 x 1.9 x 1.5 m, long axis local x, control side facing local +z.
 * mats: { paint, dark, pipe, hazard, screen, led }. Returns { group, ledAnchor } (group not
 * yet added anywhere; local origin on the floor at the centre).
 */
export function buildGenerator(mats) {
  const { paint, dark, pipe, hazard, screen, led } = mats;
  const g = new THREE.Group();
  g.name = 'generator';
  // skid + rails + hazard edge
  part(g, boxGeo([3.2, 0.14, 1.5], 1), dark, [0, 0.07, 0]);
  for (const s of [-1, 1]) part(g, boxGeo([3.3, 0.1, 0.12], 1), dark, [0, 0.05, s * 0.72]);
  part(g, boxGeo([3.2, 0.06, 0.02], 0.5), hazard, [0, 0.09, 0.755]);
  // engine block with a bevelled top and corner trims
  const bx = -0.55;
  part(g, boxGeo([1.7, 1.12, 1.15], 1.2), paint, [bx, 0.14 + 0.56, 0]);
  part(g, boxGeo([1.62, 0.07, 1.07], 1.2), paint, [bx, 1.295, 0]);
  part(g, boxGeo([1.5, 0.05, 0.95], 1.2), dark, [bx, 1.35, 0]);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) part(g, boxGeo([0.06, 1.12, 0.06], 1), dark, [bx + sx * 0.85, 0.7, sz * 0.575]);
  // front intake grille: recessed dark panel + horizontal slats
  part(g, boxGeo([0.72, 0.62, 0.02], 1), dark, [bx - 0.42, 0.62, 0.58]);
  for (let i = 0; i < 8; i++) part(g, boxGeo([0.68, 0.025, 0.04], 1), paint, [bx - 0.42, 0.36 + i * 0.075, 0.6]);
  // radiator on the far end: frame + vertical fins
  part(g, boxGeo([0.26, 1.25, 1.2], 1), dark, [-1.52, 0.77, 0]);
  for (let i = 0; i < 11; i++) part(g, boxGeo([0.04, 1.12, 0.025], 1), paint, [-1.665, 0.77, -0.5 + i * 0.1]);
  // alternator: ribbed drum on the other end, coupling to the block, end cap
  part(g, cyl(0.47, 0.95, 'x', 24, 1.2), paint, [0.86, 0.72, 0]);
  for (let i = 0; i < 4; i++) part(g, cyl(0.5, 0.04, 'x', 24), dark, [0.48 + i * 0.25, 0.72, 0]);
  part(g, cyl(0.27, 0.26, 'x', 16), dark, [0.27, 0.72, 0]);
  part(g, cyl(0.3, 0.08, 'x', 20), dark, [1.37, 0.72, 0]);
  part(g, cyl(0.1, 0.06, 'x', 12), pipe, [1.43, 0.72, 0]);
  part(g, boxGeo([0.7, 0.24, 0.7], 1), dark, [0.86, 0.24, 0]); // drum cradle
  // control box on the block's front: screen + three status LEDs + a key switch
  part(g, boxGeo([0.56, 0.42, 0.14], 0.5), dark, [bx + 0.35, 1.0, 0.64]);
  part(g, boxGeo([0.6, 0.03, 0.18], 0.5), paint, [bx + 0.35, 1.225, 0.65]);
  const scr = part(g, new THREE.PlaneGeometry(0.3, 0.14), screen, [bx + 0.27, 1.06, 0.712]);
  for (let i = 0; i < 3; i++) part(g, new THREE.BoxGeometry(0.035, 0.035, 0.02), led, [bx + 0.5, 1.12 - i * 0.065, 0.715]);
  part(g, cyl(0.025, 0.04, 'z', 8), pipe, [bx + 0.27, 0.88, 0.72]);
  // exhaust: muffler + stack to the ceiling
  part(g, cyl(0.17, 0.6, 'y', 16), dark, [bx - 0.4, 1.7, -0.3]);
  part(g, cyl(0.085, 1.5, 'y', 12), pipe, [bx - 0.4, 2.25, -0.3]);
  part(g, cyl(0.11, 0.05, 'y', 12), dark, [bx - 0.4, 2.02, -0.3]);
  part(g, cyl(0.11, 0.05, 'y', 12), dark, [bx - 0.4, 2.98, -0.3]);
  // coolant lines along the back, conduit from the drum to the ceiling
  for (const y of [0.45, 0.95]) part(g, cyl(0.045, 2.2, 'x', 10), pipe, [-0.4, y, -0.64]);
  for (const x of [-1.3, 0.45]) part(g, cyl(0.06, 0.06, 'x', 10), dark, [x, 0.45, -0.64]);
  part(g, cyl(0.06, 1.95, 'y', 10), pipe, [0.86, 2.02, -0.25]);
  part(g, boxGeo([0.22, 0.16, 0.22], 0.5), dark, [0.86, 1.18, -0.25]);
  // lifting eyes
  for (const x of [-1.2, 0.1]) part(g, new THREE.TorusGeometry(0.06, 0.015, 6, 12), pipe, [x, 1.42, 0]);
  return { group: g, screen: scr };
}

/**
 * Heavy sliding security door for an opening w x h (bottom centre at local origin, wall face at
 * local z = 0, the corridor on +z). Thick steel frame proud of the wall, hazard bands, status
 * lamp, two panels with a seam. Returns { frame, left, right } groups (panels slide on x).
 */
export function buildSecurityDoor(mats, w, h) {
  const { steel, frameMat, dark, hazard, lamp } = mats;
  const frame = new THREE.Group();
  const J = 0.24; // jamb width
  const D = 0.42; // frame depth (half sunk into the wall)
  // jambs + header + threshold
  for (const s of [-1, 1]) {
    part(frame, boxGeo([J, h + J, D], 0.8), frameMat, [s * (w / 2 + J / 2), (h + J) / 2, 0.06]);
    part(frame, boxGeo([0.05, h, 0.06], 0.5), dark, [s * (w / 2 + 0.025), h / 2, 0.24]); // inner lip
    for (let i = 0; i < 4; i++) part(frame, new THREE.CylinderGeometry(0.02, 0.02, 0.02, 8).rotateX(Math.PI / 2), steel, [s * (w / 2 + J / 2), 0.3 + i * (h - 0.4) / 3, 0.275]); // bolts
  }
  part(frame, boxGeo([w + 2 * J, 0.34, D], 0.8), frameMat, [0, h + 0.17, 0.06]);
  part(frame, boxGeo([w, 0.16, 0.02], 0.5), hazard, [0, h + 0.15, 0.275]);
  part(frame, boxGeo([w + 2 * J, 0.025, 0.5], 0.5), hazard, [0, 0.012, 0.1]); // threshold plate
  // status lamp housing on the header
  part(frame, boxGeo([0.22, 0.1, 0.08], 0.5), dark, [0, h + 0.3, 0.3]);
  part(frame, new THREE.BoxGeometry(0.16, 0.05, 0.02), lamp, [0, h + 0.3, 0.345]);
  // panels: slab, two horizontal ribs, hazard bands top + bottom, seam lip on the inner edge
  const panel = (side) => {
    const g = new THREE.Group();
    const pw = w / 2 + 0.02;
    const cx = (side * pw) / 2;
    const T = 0.14;
    part(g, boxGeo([pw, h, T], 0.9), steel, [cx, h / 2, -0.13]);
    for (const y of [h * 0.36, h * 0.64]) part(g, boxGeo([pw - 0.12, 0.09, 0.04], 0.9), frameMat, [cx, y, -0.05]);
    part(g, boxGeo([pw - 0.12, 0.5, 0.025], 0.9), frameMat, [cx, h * 0.5, -0.055]); // centre plate
    for (const y of [0.11, h - 0.11]) part(g, boxGeo([pw, 0.16, 0.02], 0.5), hazard, [cx, y, -0.05]);
    part(g, boxGeo([0.035, h - 0.02, 0.03], 0.5), dark, [side * 0.0175, h / 2, -0.055]); // seam
    for (const y of [h * 0.36, h * 0.64]) part(g, boxGeo([0.08, 0.2, 0.05], 0.5), dark, [side * 0.12, y, -0.04]); // locking bolts
    return g;
  };
  return { frame, left: panel(-1), right: panel(1) };
}

/**
 * Soft additive light cone along local +z (apex at the origin): fades to 0 at the rim (view
 * fresnel) and at the far end, never writes depth. For beacons / volumetric fakes.
 */
export function lightConeMaterial(color = new THREE.Color(1, 0.12, 0.05), strength = 0.5) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { uColor: { value: color }, uStrength: { value: strength } },
    vertexShader: /* glsl */ `
      varying float vAlong; varying vec3 vN; varying vec3 vV;
      void main() {
        vAlong = uv.y;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uStrength;
      varying float vAlong; varying vec3 vN; varying vec3 vV;
      void main() {
        float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);  // 0 at the silhouette
        float len = smoothstep(0.0, 0.85, vAlong);                       // 0 at the far end (uv.y = 0)
        float a = edge * len * len * uStrength;
        gl_FragColor = vec4(uColor * a, 1.0);
      }`,
  });
}
