import * as THREE from 'three';

/**
 * C1: makes the car read as crashed, in the forest and in the ending-A epilogue. Everything is in
 * car space (nose at -Z, driver on -X, wheels on y = 0): crumpled front, cracked windshield, smoke
 * from the bent hood, broken glass, blinking hazards, and the dashboard radio for the in-car shots.
 */
const NOSE = -2.65;
const SEAT_EYE = [-0.36, 1.2, 0.22];
const SEAT_LOOK = [-0.22, 1.02, -3];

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
        v.z += k * k * 0.5 * side + k * Math.sin(v.x * 9 + v.y * 7) * 0.07;
        v.y += buckle + k * Math.sin(v.x * 6.5 + v.z * 11) * 0.08;
        v.x += k * Math.sin(v.y * 13 + v.z * 5) * 0.07;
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
 */
export function dressWreck({ car, root, ground, radio, glows, smoke = true }) {
  car.updateMatrixWorld(true);
  const world = (x, y, z) => car.localToWorld(new THREE.Vector3(x, y, z));
  const owned = [];

  const crack = new THREE.Mesh(
    new THREE.PlaneGeometry(1.42, 0.4),
    new THREE.MeshBasicMaterial({ map: crackTexture(), transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }),
  );
  crack.position.set(0, 1.27, -0.78);
  crack.rotation.x = 0.55;
  car.add(crack);

  // broken glass on the ground round the nose and a few pieces on the hood
  const shardGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.5, 0, -0.3), new THREE.Vector3(0.6, 0, -0.1), new THREE.Vector3(-0.1, 0, 0.6)]);
  shardGeo.computeVertexNormals();
  const shardMat = new THREE.MeshStandardMaterial({ color: 0xbfd6e6, roughness: 0.08, metalness: 0.6, emissive: 0x20303a, side: THREE.DoubleSide });
  const shards = new THREE.InstancedMesh(shardGeo, shardMat, 170);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3();
  for (let i = 0; i < 170; i++) {
    const onHood = i < 30;
    const p = onHood ? world((Math.random() - 0.5) * 1.2, 1.02, -1.0 - Math.random() * 0.4) : world(-0.2 + Math.random() * 2.2, 0, -1.6 - Math.random() * 2);
    if (!onHood) p.y = ground(p.x, p.z) + 0.02;
    q.setFromEuler(e.set((Math.random() - 0.5) * 0.5, Math.random() * 6.3, (Math.random() - 0.5) * 0.5));
    shards.setMatrixAt(i, m.compose(p, q, s.setScalar(0.02 + Math.random() * 0.055)));
  }
  root.add(shards);
  owned.push(shards);

  // smoke and steam from the bent hood
  const puffs = [];
  if (smoke) {
    const tex = puffTexture();
    const from = world(0.3, 1.0, -1.9);
    for (let i = 0; i < 26; i++) {
      const mat = new THREE.SpriteMaterial({ map: tex, color: 0x9aa3ad, transparent: true, opacity: 0, depthWrite: false });
      const sprite = new THREE.Sprite(mat);
      root.add(sprite);
      owned.push(sprite);
      puffs.push({ sprite, mat, from, phase: i / 26, dx: Math.random() - 0.5, dz: Math.random() - 0.5 });
    }
  }

  const hazards = glows
    ? [[-0.72, 0.72, -2.2], [0.72, 0.72, -2.2], [-0.8, 0.82, 2.55], [0.8, 0.82, 2.55]].map(([x, y, z]) => glows.add(world(x, y, z), new THREE.Color(2.4, 1.1, 0.12), 0.5, { opacity: 0, fog: 0.3 }))
    : [];

  // one light: amber hazard spill outside, the dashboard glow during the in-car shots
  const light = new THREE.PointLight(0xff9a2a, 0, 6, 2);
  car.add(light);
  const hazardAt = new THREE.Vector3(-1.7, 1.5, -3.0); // road side of the nose, so the damage reads

  if (radio) {
    radio.position.set(0.16, 0.94, -0.56);
    radio.rotation.set(-0.1, -0.35, 0.03);
    radio.visible = false;
    car.add(radio);
  }
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.006, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 2.6, 0.8), fog: false }));
  led.position.set(0.17, 1.02, -0.52);
  led.visible = false;
  car.add(led);

  let seat = false;
  let radioOn = true;
  let t = 0;
  return {
    update(dt) {
      t += dt;
      const on = t % 1.1 < 0.55 ? 1 : 0;
      hazards.forEach((h) => h.set(on * 0.75));
      if (seat) {
        light.position.set(-0.1, 1.22, -0.35);
        light.color.setHex(radioOn ? 0x9fffc4 : 0xffb46a);
        light.intensity = radioOn ? 0.35 + Math.random() * 0.12 + on * 0.25 : 0.14;
        led.visible = radioOn && Math.random() > 0.08;
      } else {
        light.position.copy(hazardAt);
        light.color.setHex(0xff9a2a);
        light.intensity = glows ? 1.4 + on * 3.2 : 0;
      }
      for (const p of puffs) {
        const k = (t / 4.5 + p.phase) % 1;
        p.sprite.position.set(p.from.x + p.dx * 0.25 + k * k * 0.55 + Math.sin(k * 9 + p.phase * 20) * 0.08, p.from.y + k * 1.9, p.from.z + p.dz * 0.25);
        p.sprite.scale.setScalar(0.22 + k * 1.15);
        p.mat.opacity = 0.34 * Math.min(1, k * 6) * (1 - k);
        p.mat.rotation = p.phase * 6 + k;
      }
    },
    setSeat(value) {
      seat = value;
      if (radio) radio.visible = value;
      if (!value) led.visible = false;
    },
    radioOff() {
      radioOn = false;
      led.visible = false;
    },
    seatView: () => ({ position: world(...SEAT_EYE), target: world(...SEAT_LOOK) }),
    dispose() {
      owned.forEach((o) => o.removeFromParent());
    },
  };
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
