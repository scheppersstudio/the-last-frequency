import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { signTexture } from '../../world/forest/props.js';
import { glowTexture } from './textures.js';

/**
 * Dresses the cabin as "Relay Station 7": a lattice mast with a dish (aimed at the comm tower)
 * and a red tip light on the roof, a generator on skids with cables to the wall, a hanging lamp
 * over the door, a short chain-link fence round the generator with a warning sign, and a station
 * plate by the door. Everything is merged per material (~7 draws for the whole set).
 *
 * @param {{ box: THREE.Box3, frontZ: number, doorX: number, ground: (x:number,z:number)=>number,
 *           towardTower: THREE.Vector3, rng: () => number }} o
 * @returns {{ group: THREE.Group, colliders: {position: THREE.Vector3, size: THREE.Vector3}[], lampPos: THREE.Vector3 }}
 */
export function buildRelayStation({ box, frontZ, doorX, ground, towardTower, rng }) {
  const centre = box.getCenter(new THREE.Vector3());
  const group = new THREE.Group();
  group.name = 'relay-station';
  group.position.set(centre.x, 0, centre.z);
  const L = (x, y, z) => new THREE.Vector3(x - centre.x, y, z - centre.z); // world → group-local
  const parts = { metal: [], paint: [], rubber: [], glow: [], fence: [], sign: [], plate: [] };
  const add = (key, geo, pos, rot = null, scale = null) => {
    const m = new THREE.Matrix4().compose(pos, rot ? new THREE.Quaternion().setFromEuler(rot) : new THREE.Quaternion(), scale ?? new THREE.Vector3(1, 1, 1));
    parts[key].push(geo.clone().applyMatrix4(m));
  };
  const bar = (key, a, b, r) => {
    const d = b.clone().sub(a);
    const geo = new THREE.CylinderGeometry(r, r, d.length(), 6, 1);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
    parts[key].push(geo.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1))));
  };
  const colliders = [];

  // --- roof mast + dish -------------------------------------------------------------------
  const ridgeY = box.max.y - 0.12;
  const mastBase = L(centre.x, ridgeY, box.min.z + (box.max.z - box.min.z) * 0.3);
  const mastH = 4.6;
  const legs = [[-0.14, -0.14], [0.14, -0.14], [0.14, 0.14], [-0.14, 0.14]];
  for (const [x, z] of legs) bar('metal', mastBase.clone().add(new THREE.Vector3(x, 0, z)), mastBase.clone().add(new THREE.Vector3(x * 0.35, mastH, z * 0.35)), 0.018);
  for (let h = 0.4; h < mastH - 0.3; h += 0.55) { // zig-zag lattice
    const k0 = 1 - (h / mastH) * 0.65, k1 = 1 - ((h + 0.55) / mastH) * 0.65;
    for (let i = 0; i < 4; i++) {
      const [x0, z0] = legs[i], [x1, z1] = legs[(i + 1) % 4];
      bar('metal', mastBase.clone().add(new THREE.Vector3(x0 * k0, h, z0 * k0)), mastBase.clone().add(new THREE.Vector3(x1 * k1, h + 0.55, z1 * k1)), 0.008);
    }
  }
  bar('metal', mastBase.clone().add(new THREE.Vector3(0, mastH, 0)), mastBase.clone().add(new THREE.Vector3(0, mastH + 1.3, 0)), 0.012); // whip antenna
  for (const s of [-1, 1]) bar('metal', mastBase.clone().add(new THREE.Vector3(s * 0.5, mastH - 0.6, 0)), mastBase.clone().add(new THREE.Vector3(-s * 0.5, mastH - 0.6, 0)), 0.012); // cross-arm
  for (const s of [-1, 1]) bar('metal', mastBase.clone().add(new THREE.Vector3(s * 0.5, mastH - 0.6, 0)), mastBase.clone().add(new THREE.Vector3(s * 0.5, mastH - 1.3, 0)), 0.01); // dipoles
  // guy wires to the eaves
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const eave = L(x < 0 ? box.min.x + 0.15 : box.max.x - 0.15, box.max.y - 1.2, z < 0 ? box.min.z + 0.3 : mastBase.z + centre.z + 1.8);
    bar('metal', mastBase.clone().add(new THREE.Vector3(0, mastH * 0.75, 0)), eave, 0.006);
  }
  add('glow', new THREE.SphereGeometry(0.05, 8, 6), mastBase.clone().add(new THREE.Vector3(0, mastH + 1.32, 0)));
  // parabolic dish on an arm, aimed at the tower (and tipped up a little)
  const dishR = 0.5;
  const prof = [];
  for (let i = 0; i <= 8; i++) {
    const r = (i / 8) * dishR;
    prof.push(new THREE.Vector2(r, (r * r) / (4 * 0.32)));
  }
  const dishGeo = new THREE.LatheGeometry(prof, 18).rotateX(Math.PI / 2); // opens towards +z
  const aim = towardTower.clone().setY(0).normalize();
  const yaw = Math.atan2(aim.x, aim.z);
  const dishPos = mastBase.clone().add(new THREE.Vector3(0, mastH * 0.62, 0)).addScaledVector(aim, 0.45);
  add('paint', dishGeo, dishPos, new THREE.Euler(-0.18, yaw, 0, 'YXZ'));
  bar('metal', mastBase.clone().add(new THREE.Vector3(0, mastH * 0.62, 0)), dishPos, 0.03);
  bar('metal', dishPos, dishPos.clone().addScaledVector(aim, 0.33).add(new THREE.Vector3(0, 0.06, 0)), 0.008); // feed horn
  add('metal', new THREE.BoxGeometry(0.06, 0.06, 0.1), dishPos.clone().addScaledVector(aim, 0.35).add(new THREE.Vector3(0, 0.06, 0)), new THREE.Euler(0, yaw, 0));

  // --- generator on skids + cables ---------------------------------------------------------
  const gx = box.min.x - 1.25, gz = centre.z + 0.4;
  const gy = ground(gx, gz);
  const gen = L(gx, gy, gz);
  add('paint', new THREE.BoxGeometry(1.15, 0.62, 0.66), gen.clone().add(new THREE.Vector3(0, 0.43, 0)));
  add('metal', new THREE.BoxGeometry(1.3, 0.08, 0.08), gen.clone().add(new THREE.Vector3(0, 0.06, -0.26)));
  add('metal', new THREE.BoxGeometry(1.3, 0.08, 0.08), gen.clone().add(new THREE.Vector3(0, 0.06, 0.26)));
  add('metal', new THREE.BoxGeometry(1.0, 0.05, 0.56), gen.clone().add(new THREE.Vector3(0, 0.765, 0))); // lid
  bar('metal', gen.clone().add(new THREE.Vector3(-0.38, 0.78, -0.18)), gen.clone().add(new THREE.Vector3(-0.38, 1.25, -0.18)), 0.035); // exhaust
  bar('metal', gen.clone().add(new THREE.Vector3(-0.38, 1.25, -0.18)), gen.clone().add(new THREE.Vector3(-0.5, 1.33, -0.18)), 0.035);
  add('rubber', new THREE.BoxGeometry(0.32, 0.22, 0.02), gen.clone().add(new THREE.Vector3(0.25, 0.5, 0.335))); // control panel
  add('glow', new THREE.SphereGeometry(0.014, 6, 4), gen.clone().add(new THREE.Vector3(0.17, 0.56, 0.35)));
  add('glow', new THREE.SphereGeometry(0.014, 6, 4), gen.clone().add(new THREE.Vector3(0.23, 0.56, 0.35)));
  colliders.push({ position: new THREE.Vector3(gx, gy + 0.45, gz), size: new THREE.Vector3(1.3, 0.9, 0.7) });
  const cable = (pts, r) => {
    const curve = new THREE.CatmullRomCurve3(pts);
    parts.rubber.push(new THREE.TubeGeometry(curve, 24, r, 5, false));
  };
  const wallX = box.min.x + 0.05;
  cable([
    gen.clone().add(new THREE.Vector3(0.58, 0.4, 0.1)), gen.clone().add(new THREE.Vector3(0.75, 0.03, 0.2)),
    L(wallX - 0.25, ground(wallX - 0.25, gz + 0.3) + 0.03, gz + 0.3), L(wallX - 0.02, gy + 0.3, gz + 0.35), L(wallX - 0.02, gy + 1.45, gz + 0.4),
  ], 0.022);
  cable([
    gen.clone().add(new THREE.Vector3(0.58, 0.32, -0.15)), gen.clone().add(new THREE.Vector3(0.8, 0.03, -0.35)),
    L(wallX - 0.3, ground(wallX - 0.3, gz - 0.9) + 0.03, gz - 0.9), L(wallX - 0.02, gy + 0.9, gz - 1.0),
  ], 0.016);
  // coax from the mast down the side wall
  cable([
    mastBase.clone().add(new THREE.Vector3(0, 0.3, 0)), L(centre.x - 0.9, ridgeY - 0.5, mastBase.z + centre.z),
    L(box.min.x + 0.12, box.max.y - 1.25, mastBase.z + centre.z + 0.2), L(wallX - 0.03, gy + 1.6, gz - 0.2),
  ], 0.014);

  // --- hanging lamp over the door --------------------------------------------------------
  const lampX = doorX, lampZ = frontZ + 0.42;
  const lampTop = ground(doorX, frontZ) + 2.72;
  bar('metal', L(lampX, lampTop + 0.05, frontZ), L(lampX, lampTop + 0.05, lampZ), 0.018); // wall arm
  bar('metal', L(lampX, lampTop + 0.05, frontZ + 0.05), L(lampX, lampTop - 0.25, frontZ + 0.01), 0.012); // brace
  bar('metal', L(lampX, lampTop + 0.05, lampZ), L(lampX, lampTop - 0.22, lampZ), 0.006); // chain
  add('paint', new THREE.ConeGeometry(0.17, 0.12, 14, 1, true), L(lampX, lampTop - 0.27, lampZ));
  add('glow', new THREE.SphereGeometry(0.045, 10, 8), L(lampX, lampTop - 0.33, lampZ));
  const lampPos = new THREE.Vector3(lampX, lampTop - 0.45, lampZ);

  // --- chain-link fence round the generator, warning sign on it ------------------------------
  const fz0 = gz + 1.25, fz1 = gz - 1.6, fx1 = gx - 1.05;
  const runs = [[[wallX - 0.05, fz0], [fx1, fz0]], [[fx1, fz0], [fx1, fz1]], [[fx1, fz1], [wallX - 0.05, fz1]]];
  const fenceH = 1.75;
  for (const [[x0, z0], [x1, z1]] of runs) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.max(1, Math.round(len / 1.4));
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n, z = z0 + ((z1 - z0) * i) / n, y = ground(x, z);
      bar('metal', L(x, y - 0.1, z), L(x, y + fenceH + 0.05, z), 0.028);
      colliders.push({ position: new THREE.Vector3(x, y + 0.9, z), size: new THREE.Vector3(0.12, 1.8, 0.12) });
    }
    const y0 = ground((x0 + x1) / 2, (z0 + z1) / 2);
    bar('metal', L(x0, y0 + fenceH, z0), L(x1, y0 + fenceH, z1), 0.016); // top rail
    const mesh = new THREE.PlaneGeometry(len, fenceH - 0.08);
    const uv = mesh.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * len * 6, uv.getY(i) * (fenceH - 0.08) * 6);
    add('fence', mesh, L((x0 + x1) / 2, y0 + fenceH / 2 + 0.02, (z0 + z1) / 2), new THREE.Euler(0, Math.atan2(-(z1 - z0), x1 - x0), 0));
    // fence colliders between the posts
    const c = new THREE.Vector3((x0 + x1) / 2, y0 + 0.9, (z0 + z1) / 2);
    colliders.push({ position: c, size: Math.abs(x1 - x0) > Math.abs(z1 - z0) ? new THREE.Vector3(len, 1.8, 0.08) : new THREE.Vector3(0.08, 1.8, len) });
  }
  // warning sign on the road-facing fence run
  const sx = (wallX + fx1) / 2, sy = ground(sx, fz0) + 1.15;
  add('sign', new THREE.PlaneGeometry(0.78, 0.52), L(sx, sy, fz0 + 0.03));
  add('metal', new THREE.BoxGeometry(0.8, 0.54, 0.015), L(sx, sy, fz0 + 0.018));
  // station plate beside the door
  add('plate', new THREE.PlaneGeometry(0.56, 0.21), L(doorX + 0.78, ground(doorX, frontZ) + 1.62, frontZ + 0.03));

  // --- materials + merge ---------------------------------------------------------------------
  const mats = {
    metal: new THREE.MeshStandardMaterial({ color: 0x5a5f63, roughness: 0.55, metalness: 0.7 }),
    paint: new THREE.MeshStandardMaterial({ color: 0x4b5340, roughness: 0.7, metalness: 0.35, side: THREE.DoubleSide }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.8, metalness: 0 }),
    glow: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.25, 0.55) }),
    fence: new THREE.MeshStandardMaterial({ color: 0x8a8f94, roughness: 0.5, metalness: 0.7, map: chainLink(), alphaTest: 0.5, side: THREE.DoubleSide }),
    sign: new THREE.MeshStandardMaterial({ roughness: 0.7, map: warningTexture() }),
    plate: new THREE.MeshStandardMaterial({ roughness: 0.75, map: signTexture(['RELAY STATION 7', 'FOREST SERVICE · RADIO RELAY'], { bg: '#2f3a2e', fg: '#d6d2bc', w: 512, h: 192, size: 58, rng }) }),
  };
  for (const [key, geos] of Object.entries(parts)) {
    if (!geos.length) continue;
    const geo = mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g)).map((g) => {
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      return g;
    }));
    const mesh = new THREE.Mesh(geo, mats[key]);
    mesh.castShadow = key === 'metal' || key === 'paint';
    mesh.receiveShadow = key !== 'glow';
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
  // red tip light + lamp halo (sprites, no fog dimming on the lamp)
  const tip = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color(1.4, 0.12, 0.08), transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
  tip.position.copy(mastBase).add(new THREE.Vector3(0, mastH + 1.32, 0));
  tip.scale.setScalar(0.5);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color(1.0, 0.6, 0.25), transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.position.copy(L(lampX, lampTop - 0.33, lampZ));
  halo.scale.setScalar(0.9);
  group.add(tip, halo);
  mats.glow.color.setRGB(2.2, 1.25, 0.55);
  group.updateMatrixWorld(true);
  return { group, colliders, lampPos, tip, halo, genPos: new THREE.Vector3(gx, gy + 0.5, gz) };
}

/** Diamond chain-link mesh (alpha-tested). */
function chainLink() {
  const s = 64;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  g.strokeStyle = '#fff';
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(0, s / 2); g.lineTo(s / 2, 0); g.lineTo(s, s / 2); g.lineTo(s / 2, s); g.closePath();
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** Yellow/black high-voltage warning plate. */
function warningTexture() {
  const w = 384, h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = '#d8b21c';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#141414';
  for (let x = -h; x < w; x += 40) { // hazard stripes top + bottom
    for (const y0 of [0, h - 34]) {
      g.beginPath();
      g.moveTo(x, y0 + 34); g.lineTo(x + 20, y0 + 34); g.lineTo(x + 54, y0); g.lineTo(x + 34, y0);
      g.fill();
    }
  }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '700 58px Rajdhani, sans-serif';
  g.fillText('DANGER', w / 2, 84);
  g.font = '700 36px Rajdhani, sans-serif';
  g.fillText('HIGH VOLTAGE', w / 2, 136);
  g.font = '600 25px Rajdhani, sans-serif';
  g.fillText('AUTHORISED PERSONNEL ONLY', w / 2, 182);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
