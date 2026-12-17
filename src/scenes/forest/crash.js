import * as THREE from 'three';
import { photoTexture } from '../../cinematics/maraPhoto.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GlowBatch } from './glows.js';

/**
 * C1: makes the car read as crashed, in the forest and in the ending-A epilogue. Everything is in
 * car space (nose at -Z, driver on -X, wheels on y = 0): crumpled front, cracked windshield, smoke
 * from the bent hood, broken glass, blinking hazards, and the dashboard radio for the in-car shots.
 */
const NOSE = -2.65;
const SEAT_EYE = [-0.36, 1.2, 0.22];
const SEAT_LOOK = [-0.22, 1.02, -3];
// side / roof dents: [side x (0 = roof), y, z, radius, depth] in car space
const DENTS = [
  [-1, 0.72, 0.15, 0.38, 0.07], // driver door
  [-1, 0.62, -1.55, 0.3, 0.06], // front left wing
  [1, 0.8, -1.25, 0.45, 0.11], // front right wing, where it slid along the tree
  [1, 0.6, 1.7, 0.32, 0.05], // rear quarter
  [0, 1.55, -0.2, 0.42, 0.06], // roof, a branch came down
];

/** Pushes the front of the car in and buckles the hood up. Call before anything raycasts onto it. */
export function crumple(car, model) {
  car.updateMatrixWorld(true);
  const toCar = car.matrixWorld.clone().invert();
  const v = new THREE.Vector3();
  model.traverse((o) => {
    if (!o.isMesh) return;
    const m = toCar.clone().multiply(o.matrixWorld);
    const back = m.clone().invert();
    const geo = o.geometry.clone();
    const p = geo.attributes.position;
    const out = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      const k = THREE.MathUtils.smoothstep(-v.z, 1.35, -NOSE);
      if (k > 0) {
        const side = v.x > 0 ? 1.25 : 0.75; // hit harder on the right, where the tree is
        const buckle = v.y > 0.6 ? k * (1 - k) * 0.95 : 0;
        // C2: sharp folds across the hood and wings (sheet metal creases, not soft waves)
        const fold = Math.abs(((v.z * 3.1 + v.x * 0.8) % 1 + 1) % 1 - 0.5) * 2;
        v.z += k * k * 0.5 * side + k * Math.sin(v.x * 9 + v.y * 7) * 0.07;
        v.y += buckle + k * Math.sin(v.x * 6.5 + v.z * 11) * 0.08 + (v.y > 0.6 ? k * (fold - 0.5) * 0.07 : 0);
        v.x += k * Math.sin(v.y * 13 + v.z * 5) * 0.07;
        // the tree: a deep vertical notch in the right of the nose
        const tree = Math.exp(-((v.x - 0.55) ** 2) / 0.05) * k;
        v.z += tree * 0.32;
      }
      // dents along the sides and roof (scraped trees on the way into the ditch)
      for (const [dx, dy, dz, r, depth] of DENTS) {
        if (dx && Math.sign(v.x) !== Math.sign(dx)) continue;
        const d2 = ((dx ? 0 : v.x) ** 2 + (v.y - dy) ** 2 + (v.z - dz) ** 2) / (r * r);
        if (d2 >= 1) continue;
        const f = (1 - d2) ** 2 * depth;
        if (dx) v.x -= Math.sign(dx) * f;
        else v.y -= f;
      }
      v.applyMatrix4(back).toArray(out, i * 3);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(out, 3));
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    o.geometry = geo;
  });
}

/**
 * ground(x, z): world ground height. radio: a prop to stand on the dashboard (shown in-car only).
 * glows: the forest's GlowBatch (hazard halos); without it the hazards are off (the epilogue).
 * C2: dents and creases (crumple), wet and dried mud, skid marks off the road, deployed airbags,
 * the smashed left headlight with a stuttering bare bulb, steam that leans with the wind, safety
 * glass, and the car interior for the OPENING (Mara's photo on the visor, the map, the radio).
 */
export function dressWreck({ car, root, ground, radio, glows, smoke = true }) {
  car.updateMatrixWorld(true);
  const world = (x, y, z) => car.localToWorld(new THREE.Vector3(x, y, z));
  const fwd = new THREE.Vector3(0, 0, -1).transformDirection(car.matrixWorld);
  const owned = [];
  const add = (o, parent = root) => {
    parent.add(o);
    owned.push(o);
    return o;
  };

  // the smashed left headlight: where the lens was (raycast onto the crumpled nose)
  const rc = new THREE.Raycaster(world(-0.6, 0.74, -4.6), fwd.clone().negate(), 0, 3);
  const hit = rc.intersectObject(car, true).find((h) => h.object.isMesh && h.object.visible);
  const bulbAt = hit ? car.worldToLocal(hit.point.clone()).add(new THREE.Vector3(0, 0, 0.04)) : new THREE.Vector3(-0.6, 0.74, -2.2);

  const crack = new THREE.Mesh(
    new THREE.PlaneGeometry(1.42, 0.4),
    new THREE.MeshBasicMaterial({ map: crackTexture(), transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }),
  );
  crack.position.set(0, 1.27, -0.78);
  crack.rotation.x = 0.55;
  add(crack, car);

  // --- ground: skid marks off the road, churned mud where it went into the ditch ---------------
  const decal = (map, { color = 0xffffff, opacity = 1, rough = 0.9 } = {}) =>
    new THREE.MeshStandardMaterial({ map, color, transparent: true, opacity, roughness: rough, metalness: 0, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
  const skidMat = decal(skidTexture(), { color: 0x060505, opacity: 0.85, rough: 0.6 });
  const skids = [];
  for (const sx of [-0.78, 0.78]) {
    // straight on the road far back, then sliding right into the ditch (the rear wheels end here)
    const path = [];
    for (let i = 0; i <= 24; i++) {
      const u = i / 24;
      const z = 15 - u * 13.3;
      path.push([sx * (1 - u * 0.12) - 1.5 * (1 - u) ** 2, z]);
    }
    skids.push(ribbon(path, 0.21, world, ground));
  }
  add(new THREE.Mesh(mergeGeometries(skids), skidMat)); // one draw
  const mudMat = decal(mudTexture(), { color: 0xffffff, opacity: 0.95, rough: 0.42 });
  const dryMat = decal(mudTexture(true), { color: 0xffffff, opacity: 0.85, rough: 0.95 });
  const muds = [[], []];
  for (const [x, z, w, l, rot, dry] of [
    [-0.8, -1.7, 1.1, 1.6, 0.2, 0], [0.85, -1.6, 1.2, 1.7, -0.3, 0], // dug in round the front wheels
    [0.2, -3.6, 2.6, 1.6, 0.1, 0], // thrown ahead of the nose
    [1.6, -0.6, 1.4, 2.6, 0.5, 1], [-1.7, 0.4, 1.2, 2.2, -0.4, 1], // spray, dried at the edges
    [0.0, 1.6, 1.9, 1.3, 0.0, 1], // the rear wheels spun here
  ]) muds[dry].push(patch(x, z, w, l, rot, world, ground));
  muds.forEach((list, dry) => add(new THREE.Mesh(mergeGeometries(list), dry ? dryMat : mudMat)));

  // --- broken glass: windscreen shards, safety-glass cubes, headlight lens pieces --------------
  const shardGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.5, 0, -0.3), new THREE.Vector3(0.6, 0, -0.1), new THREE.Vector3(-0.1, 0, 0.6)]);
  shardGeo.computeVertexNormals();
  const shardMat = new THREE.MeshStandardMaterial({ color: 0xbfd6e6, roughness: 0.08, metalness: 0.6, emissive: 0x20303a, side: THREE.DoubleSide });
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3();
  const scatter = (geo, count, at, size) => {
    const mesh = new THREE.InstancedMesh(geo, shardMat, count);
    for (let i = 0; i < count; i++) {
      const [p, onGround] = at(i);
      if (onGround) p.y = ground(p.x, p.z) + 0.012;
      q.setFromEuler(e.set((Math.random() - 0.5) * 0.5, Math.random() * 6.3, (Math.random() - 0.5) * 0.5));
      mesh.setMatrixAt(i, m.compose(p, q, s.setScalar(size())));
    }
    return add(mesh);
  };
  scatter(shardGeo, 190, (i) => {
    if (i < 30) return [world((Math.random() - 0.5) * 1.2, 1.02, -1.0 - Math.random() * 0.4), false];
    if (i < 60) return [world(bulbAt.x + (Math.random() - 0.5) * 0.9, 0, bulbAt.z - 0.2 - Math.random() * 1.2), true]; // headlight lens
    return [world(-0.2 + Math.random() * 2.2, 0, -1.6 - Math.random() * 2), true];
  }, () => (Math.random() < 0.12 ? 0.06 + Math.random() * 0.03 : 0.02 + Math.random() * 0.04));
  scatter(new THREE.BoxGeometry(1, 0.6, 1), 260, () => {
    const a = Math.random() * 6.3;
    const r = Math.sqrt(Math.random());
    // most under the driver's window and in front of the windscreen
    return Math.random() < 0.55 ? [world(-1.05 - r * 0.9, 0, 0.2 + Math.cos(a) * 0.8), true] : [world(Math.sin(a) * r * 1.4, 0, -3.0 + Math.cos(a) * r * 1.2), true];
  }, () => 0.007 + Math.random() * 0.012);

  // --- airbags: driver's hanging off the wheel, passenger's draped over the dash ---------------
  const bagMat = new THREE.MeshStandardMaterial({ color: 0x7a766c, roughness: 1, side: THREE.DoubleSide });
  add(new THREE.Mesh(mergeGeometries([
    airbagGeometry(0.34, 0.3, 1).translate(-0.37, 0.95, -0.36), // hanging off the wheel hub
    airbagGeometry(0.38, 0.3, 2).translate(0.64, 0.99, -0.66), // draped from the dash top towards the seat
  ]), bagMat), car); // one draw

  // --- the smashed headlight: bare bulb on its wire, flickering ---------------------------------
  // (no mesh: the glow batch draws the bulb, so the flicker costs no extra draw call)
  const bulb = { position: bulbAt.clone().add(new THREE.Vector3(0.02, -0.05, 0)) };
  const bulbGlow = glows?.add(world(bulb.position.x, bulb.position.y, bulb.position.z - 0.05), new THREE.Color(1.0, 0.72, 0.42), 0.4, { opacity: 0, fog: 0.2 });
  const bulbHot = glows?.add(world(bulb.position.x, bulb.position.y, bulb.position.z - 0.04), new THREE.Color(2.4, 1.9, 1.3), 0.07, { opacity: 0, fog: 0.1 });

  // --- smoke and steam from the bent hood, leaning with the wind --------------------------------
  const puffs = [];
  let smokeBatch = null;
  if (smoke) {
    const tex = puffTexture();
    // draw budget: all 26 puffs are one instanced draw (were 26 sprites, each its own material)
    smokeBatch = new GlowBatch(26, { map: tex, blending: THREE.NormalBlending, alphaPow: 1, name: 'wreck-smoke' });
    smokeBatch.mesh.renderOrder = 4;
    root.add(smokeBatch.mesh);
    for (const [n, from, color, rise, op] of [
      [18, world(0.3, 1.0, -1.9), 0xb4bcc4, 1.9, 0.34], // steam through the hood crease
      [8, world(-0.2, 0.55, -2.35), 0x7d8288, 1.1, 0.24], // thinner, darker from the radiator
    ]) {
      for (let i = 0; i < n; i++) {
        const puff = smokeBatch.add(from, new THREE.Color(color), 0.22, { opacity: 0, fog: 1 });
        puffs.push({ puff, from, rise, op, phase: i / n, dx: Math.random() - 0.5, dz: Math.random() - 0.5 });
      }
    }
  }
  const wind = new THREE.Vector3(0.85, 0, 0.4).normalize();

  const hazards = glows
    ? [[-0.72, 0.72, -2.2], [0.72, 0.72, -2.2], [-0.8, 0.82, 2.55], [0.8, 0.82, 2.55]].map(([x, y, z]) => glows.add(world(x, y, z), new THREE.Color(2.4, 1.1, 0.12), 0.5, { opacity: 0, fog: 0.3 }))
    : [];

  // one light: amber hazard spill outside, the dashboard glow during the in-car shots
  const light = new THREE.PointLight(0xff9a2a, 0, 6, 2);
  car.add(light);
  const hazardAt = new THREE.Vector3(-1.7, 1.5, -3.0); // road side of the nose, so the damage reads
  // headlights for the OPENING's memory flash (always in the scene: switching never recompiles)
  const beams = new THREE.SpotLight(0xfff0d8, 0, 45, 0.55, 0.6, 1.1);
  add(beams);
  add(beams.target);

  // --- the interior for the OPENING: photo on the driver's visor, map on the passenger seat -----
  const visor = add(new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.15, 0.012), new THREE.MeshStandardMaterial({ color: 0x161411, roughness: 0.95 })), car);
  visor.position.set(-0.36, 1.37, -0.5);
  visor.rotation.x = -0.25;
  const photoTex = photoTexture();
  const photo = new THREE.Mesh(new THREE.PlaneGeometry(0.082, 0.1), new THREE.MeshStandardMaterial({ map: photoTex, roughness: 0.55 }));
  photo.position.set(0.03, -0.012, 0.008);
  photo.rotation.z = -0.06;
  visor.add(photo);
  const clip = new THREE.Mesh(paperclipGeometry(), new THREE.MeshStandardMaterial({ color: 0xb8bcc0, roughness: 0.25, metalness: 0.95 }));
  clip.position.set(0.034, 0.03, 0.0095);
  clip.rotation.z = -0.06;
  visor.add(clip);
  const map = add(new THREE.Mesh(mapGeometry(), new THREE.MeshStandardMaterial({ map: mapTexture(), roughness: 0.85, side: THREE.DoubleSide })), car);
  map.position.set(0.4, 0.66, 0.18);
  map.rotation.set(-Math.PI / 2 + 0.3, 0, 0.25);
  const tape = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.02), new THREE.MeshStandardMaterial({ map: tapeTexture(), roughness: 0.85, alphaTest: 0.5 }));

  if (radio) {
    radio.position.set(0.16, 0.94, -0.56);
    radio.rotation.set(-0.1, -0.35, 0.03);
    radio.visible = false;
    car.add(radio);
    // the tape lies on the dash just in front of the radio: drop it onto the real surface
    // search forward beside the radio for the dash top (the first surface at dash height)
    let dash = null;
    for (let z = -0.42; z > -0.95 && !dash; z -= 0.04) {
      const down = new THREE.Raycaster(world(0.05, 1.3, z), new THREE.Vector3(0, -1, 0).transformDirection(car.matrixWorld), 0, 0.6);
      const h = down.intersectObject(car, true).find((x) => x.object.isMesh && x.object !== radio && !radio.getObjectById(x.object.id));
      if (h && car.worldToLocal(h.point.clone()).y > 0.8) dash = h;
    }
    tape.position.copy(dash ? car.worldToLocal(dash.point.clone()) : new THREE.Vector3(0.05, 0.94, -0.6)).add(new THREE.Vector3(0, 0.004, 0));
    const n = dash?.face ? dash.face.normal.clone().transformDirection(dash.object.matrixWorld).transformDirection(car.matrixWorld.clone().invert()) : new THREE.Vector3(0, 1, 0);
    tape.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.15));
    tape.rotateX(-0.75); // the end has curled up off the dash, towards the driver
    tape.rotateY(Math.PI).rotateZ(Math.PI); // face the driver, upright: the arrow points at the radio
    tape.scale.setScalar(1.5);
    tape.material.side = THREE.DoubleSide;
    add(tape, car);
  }
  for (const o of [visor, map, tape]) o.visible = false;
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.006, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 2.6, 0.8), fog: false }));
  led.position.set(0.17, 1.02, -0.52);
  led.visible = false;
  car.add(led);

  const FOCUS = {
    // light offset from the subject (car space), colour, intensity
    photo: [[-0.1, -0.2, 0.25], 0xd8c8a8, 0.32],
    map: [[-0.3, 0.25, 0.1], 0xffc890, 0.09], // C3: a low warm glance across the paper, not a floodlight
    radio: [[-0.2, 0.25, 0.25], 0xffd2a0, 0.6], // C3: warm, so the tape reads as paper (was neon green)
  };
  let seat = false;
  let focus = null;
  let radioOn = true;
  let t = 0;
  let bulbLevel = 0;
  let stutter = 0;
  return {
    update(dt) {
      t += dt;
      const on = t % 1.1 < 0.55 ? 1 : 0;
      hazards.forEach((h) => h.set(on * 0.75));
      if (focus) {
        const [off, color, power] = FOCUS[focus.id];
        light.position.copy(focus.at).add(new THREE.Vector3(...off));
        light.color.setHex(color);
        light.intensity = power * (focus.id === 'radio' ? 0.75 + Math.random() * 0.5 : 1);
        led.visible = focus.id === 'radio' && Math.random() > 0.1;
      } else if (seat) {
        light.position.set(-0.1, 1.22, -0.35);
        light.color.setHex(radioOn ? 0x9fffc4 : 0xffb46a);
        light.intensity = radioOn ? 0.35 + Math.random() * 0.12 + on * 0.25 : 0.14;
        led.visible = radioOn && Math.random() > 0.08;
      } else {
        light.position.copy(hazardAt);
        light.color.setHex(0xff9a2a);
        light.intensity = glows ? 1.4 + on * 3.2 : 0;
      }
      // the bare bulb: mostly on, stutters, now and then dies for a moment and buzzes back
      stutter -= dt;
      if (stutter <= 0) stutter = Math.random() < 0.08 ? -(0.3 + Math.random() * 0.9) : 0.05 + Math.random() * 0.25;
      const target = stutter < 0 ? (Math.random() < 0.15 ? 0.6 : 0) : Math.random() < 0.18 ? 0.25 : 0.85 + Math.random() * 0.15;
      bulbLevel += (target - bulbLevel) * Math.min(1, dt * 30);
      bulbGlow?.set(bulbLevel * 0.55);
      bulbHot?.set(bulbLevel);
      const gust = 0.55 + Math.sin(t * 0.37) * 0.3 + Math.sin(t * 1.3 + 1) * 0.15;
      for (const p of puffs) {
        const k = (t / (p.rise > 1.5 ? 4.5 : 6) + p.phase) % 1;
        const drift = k ** 1.4 * (0.4 + gust * 1.6);
        const swirl = Math.sin(k * 9 + p.phase * 20) * 0.08;
        p.puff.position.set(
          p.from.x + p.dx * 0.25 + wind.x * drift + swirl,
          p.from.y + k * p.rise,
          p.from.z + p.dz * 0.25 + wind.z * drift + swirl * 0.5,
        );
        p.puff.set(p.op * Math.min(1, k * 6) * (1 - k), 0.22 + k * (p.rise > 1.5 ? 1.15 : 0.8));
      }
      smokeBatch?.update(root.parent?.fog?.density ?? 0.03);
    },
    setSeat(value) {
      seat = value;
      focus = null;
      for (const o of [visor, map, tape]) o.visible = value; // cutscene props: no draws in play
      if (radio) radio.visible = value;
      if (!value) led.visible = false;
    },
    /** Lights one prop for a close shot (photo | map | radio), or null. */
    setFocus(id) {
      this.setSeat(!!id);
      const v = id ? this.view(`car.${id}`) : null;
      focus = v ? { id, at: car.worldToLocal(v.target.clone()) } : null;
    },
    radioOff() {
      radioOn = false;
      led.visible = false;
    },
    /** The OPENING's memory flash: headlights from `from` towards `to`, level 0..1. */
    headlights(from, to, level) {
      beams.intensity = level * 80;
      if (from) beams.position.copy(from);
      if (to) beams.target.position.copy(to);
      beams.target.updateMatrixWorld();
    },
    photoTexture: photoTex,
    seatView: () => ({ position: world(...SEAT_EYE), target: world(...SEAT_LOOK) }),
    /** Close shots inside the car + the road behind it (C2 OPENING). */
    view(id) {
      const at = (o, dx, dy, dz) => {
        o.updateMatrixWorld(true);
        const target = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
        return { position: car.localToWorld(car.worldToLocal(target.clone()).add(new THREE.Vector3(dx, dy, dz))), target };
      };
      if (id === 'car.photo') return at(photo, 0.03, -0.06, 0.3);
      if (id === 'car.map') return at(map, -0.3, 0.3, 0.24); // C3: oblique, from the driver's seat
      if (id === 'car.radio' && radio) {
        // the radio and the "MARA →" tape on the dash in front of it, from just above
        const r = at(radio, 0, 0, 0).target;
        const target = r.clone().lerp(tape.getWorldPosition(new THREE.Vector3()), 0.42);
        return { position: car.localToWorld(car.worldToLocal(target.clone()).add(new THREE.Vector3(-0.1, 0.1, 0.36))), target };
      }
      if (id === 'car.road') {
        const position = world(-0.36, 0, 3.6);
        position.y = ground(position.x, position.z) + 1.15;
        const target = world(-0.9, 0, 40);
        target.y = ground(target.x, target.z) + 0.6;
        return { position, target };
      }
      return null;
    },
    dispose() {
      owned.forEach((o) => o.removeFromParent());
      light.removeFromParent();
    },
  };
}

/** A strip draped over the ground along a car-space path [[x, z]...]. */
function ribbon(path, width, world, ground) {
  const pos = [];
  const uv = [];
  const idx = [];
  const pts = path.map(([x, z]) => world(x, 0, z));
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const side = new THREE.Vector3(b.z - a.z, 0, a.x - b.x).normalize().multiplyScalar(width / 2);
    for (const sgn of [-1, 1]) {
      const x = p.x + side.x * sgn;
      const z = p.z + side.z * sgn;
      pos.push(x, ground(x, z) + 0.05, z); // the road mesh sits over the terrain (coarser, 1.8 cm+)
      uv.push((sgn + 1) / 2, i / (pts.length - 1));
    }
    if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A w × l patch at car-space (x, z), turned by rot, draped over the ground. */
function patch(x, z, w, l, rot, world, ground) {
  const g = new THREE.PlaneGeometry(w, l, 6, 6).rotateX(-Math.PI / 2).rotateY(rot);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const wp = world(x + v.x, 0, z + v.z);
    p.setXYZ(i, wp.x, ground(wp.x, wp.z) + 0.035, wp.z);
  }
  g.computeVertexNormals();
  return g;
}

/** A deflated airbag: a sheet of fabric hanging from its top edge (y = 0), folded, sagging towards +z. */
function airbagGeometry(w, h, seed) {
  const g = new THREE.PlaneGeometry(w, h, 14, 12).translate(0, -h / 2, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const k = -y / h; // 0 at the top, 1 at the bottom
    const folds = Math.sin(x * 38 + seed * 2 + k * 3) * 0.014 * (0.4 + k) + Math.sin(x * 71 - k * 9 + seed) * 0.005;
    p.setXYZ(i, x * (1 - k * 0.15) + Math.sin(k * 5 + seed) * 0.01, y, k * k * 0.16 + folds + Math.sin(k * 7 + x * 9) * 0.008);
  }
  g.computeVertexNormals();
  return g;
}

/** A wire paperclip holding the photo to the visor (C3: was a grey box). */
function paperclipGeometry() {
  const pts = [];
  const loop = (cx, cy, r, a0, a1) => {
    for (let i = 0; i <= 10; i++) {
      const a = a0 + ((a1 - a0) * i) / 10;
      pts.push(new THREE.Vector3(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 0));
    }
  };
  pts.push(new THREE.Vector3(0.003, -0.018, 0));
  loop(0, 0.012, 0.003, 0, Math.PI); // inner top bend
  pts.push(new THREE.Vector3(-0.003, -0.012, 0));
  loop(0, -0.012, 0.0045, Math.PI, Math.PI * 2); // bottom bend
  pts.push(new THREE.Vector3(0.0045, 0.014, 0));
  loop(0, 0.014, 0.0045, 0, Math.PI); // outer top bend
  pts.push(new THREE.Vector3(-0.0045, -0.006, 0));
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, 80, 0.0007, 6, false);
}

/** A folded road map: a 4 × 3 grid with alternating fold ridges. */
function mapGeometry() {
  const g = new THREE.PlaneGeometry(0.46, 0.34, 8, 6);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const ix = Math.round((p.getX(i) / 0.46 + 0.5) * 8);
    const iy = Math.round((p.getY(i) / 0.34 + 0.5) * 6);
    p.setZ(i, (ix % 2 ? 0.012 : 0) + (iy % 2 ? 0.006 : 0) + (ix === 8 ? 0.02 : 0));
  }
  g.computeVertexNormals();
  return g;
}

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Two impact stars with rings, on a clear pane. */
function crackTexture() {
  return canvasTexture(1024, 288, (g) => {
    for (const [cx, cy, rays, len] of [[330, 130, 19, 420], [760, 190, 11, 190]]) {
      const ends = [];
      for (let i = 0; i < rays; i++) {
        let a = (i / rays) * Math.PI * 2 + Math.random() * 0.25;
        let x = cx;
        let y = cy;
        const path = [[x, y]];
        for (let d = 0; d < len * (0.4 + Math.random() * 0.6); d += 34) {
          a += (Math.random() - 0.5) * 0.35;
          x += Math.cos(a) * 34;
          y += Math.sin(a) * 34;
          path.push([x, y]);
        }
        ends.push(path);
        g.strokeStyle = 'rgba(225,240,255,0.95)';
        g.lineWidth = 1.8;
        g.beginPath();
        path.forEach(([px, py], j) => (j ? g.lineTo(px, py) : g.moveTo(px, py)));
        g.stroke();
      }
      g.lineWidth = 1.4;
      for (const ring of [1]) {
        g.beginPath();
        ends.forEach((path, i) => {
          const [px, py] = path[Math.min(ring, path.length - 1)];
          if (i) g.lineTo(px, py);
          else g.moveTo(px, py);
        });
        g.closePath();
        g.stroke();
      }
    }
  });
}

function puffTexture() {
  return canvasTexture(128, 128, (g) => {
    for (let i = 0; i < 14; i++) {
      const x = 64 + (Math.random() - 0.5) * 56;
      const y = 64 + (Math.random() - 0.5) * 56;
      const grad = g.createRadialGradient(x, y, 0, x, y, 30);
      grad.addColorStop(0, 'rgba(255,255,255,0.3)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 128, 128);
    }
  });
}

/** Rubber streaks along the strip (v = along), feathered at the edges and both ends. */
function skidTexture() {
  const tex = canvasTexture(64, 512, (g) => {
    g.fillStyle = 'rgba(255,255,255,0.35)'; // the tyre band itself
    g.fillRect(4, 0, 56, 512);
    for (let i = 0; i < 46; i++) {
      const x = 6 + Math.random() * 52;
      g.strokeStyle = `rgba(255,255,255,${0.4 + Math.random() * 0.5})`;
      g.lineWidth = 1 + Math.random() * 3;
      g.beginPath();
      const y0 = Math.random() * 120;
      g.moveTo(x, y0);
      g.lineTo(x + (Math.random() - 0.5) * 4, 400 + Math.random() * 112);
      g.stroke();
    }
    g.globalCompositeOperation = 'destination-in';
    const fade = g.createLinearGradient(0, 0, 0, 512);
    fade.addColorStop(0, 'rgba(0,0,0,0)');
    fade.addColorStop(0.3, 'rgba(0,0,0,1)');
    fade.addColorStop(1, 'rgba(0,0,0,1)');
    g.fillStyle = fade;
    g.fillRect(0, 0, 64, 512);
  });
  return tex;
}

/** Mud splat: wet (dark, glossy via low roughness) or dried (paler, cracked edges). */
function mudTexture(dry = false) {
  return canvasTexture(256, 256, (g) => {
    const base = dry ? [92, 74, 52] : [34, 26, 18];
    for (let i = 0; i < 70; i++) {
      const r = 6 + Math.random() * 46 * (i < 12 ? 1.4 : 0.6);
      const a = Math.random() * 6.3;
      const d = Math.random() ** 1.6 * 92;
      const x = 128 + Math.cos(a) * d;
      const y = 128 + Math.sin(a) * d * 1.25;
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      const k = 0.7 + Math.random() * 0.5;
      grad.addColorStop(0, `rgba(${base[0] * k | 0},${base[1] * k | 0},${base[2] * k | 0},${dry ? 0.55 : 0.85})`);
      grad.addColorStop(1, `rgba(${base[0]},${base[1]},${base[2]},0)`);
      g.fillStyle = grad;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // flecks thrown outwards
    for (let i = 0; i < 160; i++) {
      const a = Math.random() * 6.3;
      const d = 60 + Math.random() * 66;
      g.fillStyle = `rgba(${base[0]},${base[1]},${base[2]},${0.4 + Math.random() * 0.5})`;
      g.beginPath();
      g.arc(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 0.8 + Math.random() * 2.4, 0, 6.3);
      g.fill();
    }
  });
}

/** Elias's road map (C3): aged, folded paper; contour lines, roads, a river; three years of his
 *  search circled and crossed out in red, dates in his hand, tonight's zone ringed hard. */
function mapTexture() {
  return canvasTexture(1024, 768, (g) => {
    const rnd = (() => {
      let s = 7;
      return () => ((s = (s * 16807) % 2147483647) / 2147483647);
    })();
    // paper: warm, uneven, darker towards the worn edges
    g.fillStyle = '#cfc4a4';
    g.fillRect(0, 0, 1024, 768);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = `rgba(${rnd() < 0.5 ? '90,70,40' : '255,250,230'},${0.025 + rnd() * 0.04})`;
      g.fillRect(rnd() * 1024, rnd() * 768, 1 + rnd() * 3, 1 + rnd() * 3);
    }
    const edge = g.createRadialGradient(512, 384, 260, 512, 384, 700);
    edge.addColorStop(0, 'rgba(0,0,0,0)');
    edge.addColorStop(1, 'rgba(80,55,25,0.35)');
    g.fillStyle = edge;
    g.fillRect(0, 0, 1024, 768);
    // a coffee ring
    g.strokeStyle = 'rgba(110,70,30,0.16)';
    g.lineWidth = 7;
    g.beginPath();
    g.arc(840, 610, 62, 0.3, 5.9);
    g.stroke();
    // forest tint + contours
    g.fillStyle = 'rgba(70,105,60,0.13)';
    g.beginPath();
    g.ellipse(560, 400, 390, 300, -0.2, 0, 6.3);
    g.fill();
    g.lineWidth = 1.2;
    for (let i = 0; i < 22; i++) {
      g.strokeStyle = `rgba(120,95,60,${i % 5 === 0 ? 0.45 : 0.22})`;
      g.beginPath();
      for (let k = 0; k <= 72; k++) {
        const an = (k / 72) * Math.PI * 2;
        const r = (30 + i * 24) * (1 + 0.14 * Math.sin(an * 3 + i * 0.5) + 0.07 * Math.sin(an * 5 - i));
        g.lineTo(600 + Math.sin(i * 0.4) * 30 + Math.cos(an) * r * 1.3, 380 + Math.sin(an) * r * 0.85);
      }
      g.stroke();
    }
    // river
    g.strokeStyle = 'rgba(70,110,160,0.55)';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(0, 520);
    g.bezierCurveTo(200, 470, 260, 640, 470, 600);
    g.bezierCurveTo(640, 570, 700, 700, 1024, 690);
    g.stroke();
    // roads: the highway, the forest road he drove tonight, tracks
    const road = (pts, w, col, dash) => {
      g.strokeStyle = col;
      g.lineWidth = w;
      g.setLineDash(dash ?? []);
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.stroke();
      g.setLineDash([]);
    };
    road([[0, 150], [300, 190], [620, 120], [1024, 160]], 7, 'rgba(150,60,40,0.7)');
    road([[300, 190], [360, 330], [520, 420], [600, 560], [640, 768]], 4, 'rgba(60,50,40,0.75)');
    road([[520, 420], [720, 360], [880, 420]], 2, 'rgba(60,50,40,0.55)', [8, 6]);
    // grid + labels
    g.strokeStyle = 'rgba(60,50,40,0.12)';
    g.lineWidth = 1;
    for (let x = 0; x < 1024; x += 128) (g.beginPath(), g.moveTo(x, 0), g.lineTo(x, 768), g.stroke());
    for (let y = 0; y < 768; y += 128) (g.beginPath(), g.moveTo(0, y), g.lineTo(1024, y), g.stroke());
    g.fillStyle = 'rgba(50,42,32,0.85)';
    g.font = '600 30px Georgia, serif';
    g.letterSpacing = '6px';
    g.fillText('BLACKPINE STATE FOREST', 250, 60);
    g.letterSpacing = '0px';
    g.font = 'italic 18px Georgia, serif';
    g.fillText('Restricted Area — No Entry 2041', 360, 90);
    g.font = '15px Georgia, serif';
    g.fillText('Ranger Tower 9', 160, 320);
    g.fillText('Hwy 17', 640, 112);
    g.fillText('Cold Creek', 120, 505);
    // his search: three years of circles, crossed out, dated
    const hand = (txt, x, y, size = 22, col = 'rgba(170,25,25,0.85)') => {
      g.fillStyle = col;
      g.font = `${size}px "Segoe Script", "Bradley Hand", cursive`;
      g.fillText(txt, x, y);
    };
    for (const [x, y, r, d] of [[170, 560, 46, 'MAR 47'], [330, 240, 40, 'JUL 47'], [840, 250, 52, 'OCT 47'], [700, 640, 42, 'FEB 48'], [880, 470, 38, 'NOV 48']]) {
      g.strokeStyle = 'rgba(175,30,30,0.6)';
      g.lineWidth = 3;
      g.beginPath();
      g.ellipse(x, y, r, r * 0.85, 0.3, 0, 6.3);
      g.stroke();
      g.beginPath();
      g.moveTo(x - r * 0.65, y - r * 0.6);
      g.lineTo(x + r * 0.65, y + r * 0.6);
      g.stroke();
      hand(`${d} — nothing`, x - r, y + r + 26, 17, 'rgba(160,30,30,0.7)');
    }
    // tonight: hard red rings, a question mark, a note
    g.strokeStyle = 'rgba(205,18,18,0.95)';
    for (const w of [6, 3]) {
      g.lineWidth = w;
      g.beginPath();
      g.ellipse(560, 440, 70 + (6 - w) * 5, 58 + (6 - w) * 4, 0.25, 0, 6.3);
      g.stroke();
    }
    hand('?', 630, 380, 64, 'rgba(205,18,18,0.95)');
    hand('her voice? static here', 430, 560, 24, 'rgba(195,22,22,0.92)');
    hand('3 yrs', 660, 470, 22, 'rgba(195,22,22,0.9)');
    // fold creases: light + dark pairs
    for (let i = 1; i < 4; i++) {
      const x = (1024 / 4) * i;
      g.fillStyle = 'rgba(0,0,0,0.1)';
      g.fillRect(x, 0, 2, 768);
      g.fillStyle = 'rgba(255,255,240,0.12)';
      g.fillRect(x + 2, 0, 2, 768);
    }
    g.fillStyle = 'rgba(0,0,0,0.1)';
    g.fillRect(0, 384, 1024, 2);
  });
}

/** A strip of masking tape on the dashboard (C3): torn ends, crinkles, "MARA" in black marker, an arrow to the dial. */
export function tapeTexture() {
  const tex = canvasTexture(512, 144, (g) => {
    g.clearRect(0, 0, 512, 144);
    g.beginPath();
    g.moveTo(14, 10);
    for (let x = 14; x <= 498; x += 12) g.lineTo(x, 8 + Math.sin(x * 0.7) * 3);
    for (let y = 8; y <= 136; y += 8) g.lineTo(498 + ((y * 37) % 11) - 5, y); // torn end
    for (let x = 498; x >= 14; x -= 12) g.lineTo(x, 136 + Math.sin(x * 0.5) * 3);
    for (let y = 136; y >= 8; y -= 8) g.lineTo(14 + ((y * 53) % 13) - 6, y);
    g.closePath();
    g.fillStyle = '#d9caa0';
    g.fill();
    g.save();
    g.clip();
    for (let i = 0; i < 40; i++) {
      g.strokeStyle = `rgba(${i % 2 ? '120,100,60' : '255,250,230'},0.12)`;
      g.beginPath();
      const x = 20 + ((i * 97) % 470);
      g.moveTo(x, 0);
      g.lineTo(x + 18, 144);
      g.stroke();
    }
    g.fillStyle = '#121418';
    g.font = 'bold 74px "Segoe Script", "Bradley Hand", cursive';
    g.fillText('MARA', 44, 102);
    g.lineWidth = 9;
    g.lineCap = 'round';
    g.strokeStyle = '#121418';
    g.beginPath();
    g.moveTo(330, 74);
    g.lineTo(468, 70);
    g.moveTo(438, 46);
    g.lineTo(470, 70);
    g.lineTo(440, 96);
    g.stroke();
    g.restore();
  });
  return tex;
}
