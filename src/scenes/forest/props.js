import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Procedural forest props (fallbacks when no Tripo GLB exists) + GLB helpers. */

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);

/** Tapered cylinder from point a to b (radii ra at a, rb at b). */
function limb(a, b, ra, rb, radial = 5, rows = 1) {
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(rb, ra, len, radial, rows, true);
  g.translate(0, len / 2, 0);
  _q.setFromUnitVectors(_up, _b.subVectors(b, a).normalize());
  _m.compose(a, _q, new THREE.Vector3(1, 1, 1));
  g.applyMatrix4(_m);
  return g;
}

/**
 * Dead tree: gnarled tapered trunk + 5–8 bare branches (some forked). ~250 tris.
 * Base at y=0, height ~h.
 */
export function deadTreeGeometry(rng, h = 9) {
  const parts = [];
  const trunk = new THREE.CylinderGeometry(0.12, 0.34, h, 8, 6, true).translate(0, h / 2, 0);
  const p = trunk.attributes.position;
  const lean = (rng() - 0.5) * 0.08;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const k = 1 + (rng() - 0.5) * 0.25; // bark gnarl
    p.setXYZ(i, p.getX(i) * k + lean * y + Math.sin(y * 1.3) * 0.06, y, p.getZ(i) * k);
  }
  trunk.computeVertexNormals();
  parts.push(trunk);
  // root flare
  parts.push(new THREE.CylinderGeometry(0.34, 0.55, 0.5, 8, 1, true).translate(0, 0.25, 0));

  const branches = 5 + Math.floor(rng() * 4);
  for (let i = 0; i < branches; i++) {
    const t = 0.38 + (i / branches) * 0.55 + rng() * 0.05;
    const y = t * h;
    const r = 0.3 * (1 - t) + 0.05;
    const ang = rng() * Math.PI * 2;
    const out = 1.0 + rng() * 2.2 * (1 - t * 0.5);
    const rise = 0.4 + rng() * 1.6;
    const a = new THREE.Vector3(lean * y, y, 0);
    const b = new THREE.Vector3(a.x + Math.cos(ang) * out, y + rise, Math.sin(ang) * out);
    parts.push(limb(a, b, r * 0.8, 0.02));
    if (rng() < 0.6) {
      const mid = a.clone().lerp(b, 0.55);
      const ang2 = ang + (rng() - 0.5) * 1.6;
      const c = new THREE.Vector3(mid.x + Math.cos(ang2) * out * 0.5, mid.y + 0.5 + rng(), mid.z + Math.sin(ang2) * out * 0.5);
      parts.push(limb(mid, c, r * 0.4, 0.015, 4));
    }
  }
  // broken top snag
  parts.push(limb(new THREE.Vector3(lean * h, h - 0.05, 0), new THREE.Vector3(lean * h + 0.3, h + 1.2, 0.1), 0.1, 0.02, 5));
  const merged = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  return merged;
}

/** Lumpy low-poly rock, base around y=0. */
export function rockGeometry(rng, r = 1) {
  const g = new THREE.IcosahedronGeometry(r, 1);
  const p = g.attributes.position;
  const cache = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    if (!cache.has(key)) cache.set(key, 0.75 + rng() * 0.45);
    const k = cache.get(key);
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.65, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
}

/** Steel lattice comm tower (~25 m), merged into one geometry. */
export function towerGeometry(height = 25) {
  const parts = [];
  const sections = 10;
  const half = (y) => THREE.MathUtils.lerp(1.6, 0.45, y / height);
  const corners = (y) => {
    const s = half(y);
    return [new THREE.Vector3(-s, y, -s), new THREE.Vector3(s, y, -s), new THREE.Vector3(s, y, s), new THREE.Vector3(-s, y, s)];
  };
  const beam = (a, b, t) => {
    const len = a.distanceTo(b);
    const g = new THREE.BoxGeometry(t, len, t).translate(0, len / 2, 0);
    _q.setFromUnitVectors(_up, _b.subVectors(b, a).normalize());
    _m.compose(a, _q, new THREE.Vector3(1, 1, 1));
    parts.push(g.applyMatrix4(_m));
  };
  for (let s = 0; s < sections; s++) {
    const y0 = (s / sections) * height;
    const y1 = ((s + 1) / sections) * height;
    const lo = corners(y0);
    const hi = corners(y1);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      beam(lo[i], hi[i], 0.12); // leg
      beam(hi[i], hi[j], 0.06); // ring
      beam(lo[i], hi[j], 0.04); // X bracing
      beam(lo[j], hi[i], 0.04);
    }
  }
  // platform + mast + dish
  parts.push(new THREE.BoxGeometry(1.3, 0.06, 1.3).translate(0, height, 0));
  parts.push(new THREE.CylinderGeometry(0.05, 0.08, 4.5, 6).translate(0, height + 2.25, 0));
  parts.push(new THREE.CylinderGeometry(0.55, 0.15, 0.25, 10, 1, true).rotateZ(Math.PI / 2).translate(0.55, height - 2, 0));
  parts.push(new THREE.BoxGeometry(0.3, 0.6, 0.15).translate(-0.55, height - 3.5, 0.3)); // equipment box
  const merged = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
  parts.forEach((g) => g.dispose());
  return merged;
}

/** Positions of the 4 aviation lights relative to the tower base. */
export function towerLightPositions(height = 25) {
  const top = 0.45 + 0.05;
  const mid = THREE.MathUtils.lerp(1.6, 0.45, 0.55) + 0.05;
  return [
    new THREE.Vector3(0, height + 4.6, 0),
    new THREE.Vector3(top, height + 0.1, -top),
    new THREE.Vector3(-mid, height * 0.55, mid),
    new THREE.Vector3(mid, height * 0.55, -mid),
  ];
}

/**
 * Crashed sedan (nose along local -z). Returns {group, colliderMeshes, hood} where hood
 * is the local point on the hood where the radio sits.
 */
export function buildCar() {
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: 0x24303a, roughness: 0.55, metalness: 0.6 });
  const rust = new THREE.MeshStandardMaterial({ color: 0x2a1c14, roughness: 0.9, metalness: 0.2 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: 0.08, metalness: 0.9 });
  const tyre = new THREE.MeshStandardMaterial({ color: 0x0b0b0b, roughness: 0.95 });
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    return m;
  };
  const body = add(new THREE.BoxGeometry(1.8, 0.62, 4.3), paint, 0, 0.62, 0);
  add(new THREE.BoxGeometry(1.62, 0.55, 2.1), paint, 0, 1.2, 0.35); // cabin
  add(new THREE.BoxGeometry(1.5, 0.45, 0.06), glass, 0, 1.2, -0.72, -0.5); // windscreen
  add(new THREE.BoxGeometry(1.5, 0.42, 0.06), glass, 0, 1.2, 1.42, 0.45);
  add(new THREE.BoxGeometry(0.06, 0.4, 1.7), glass, -0.82, 1.22, 0.35);
  add(new THREE.BoxGeometry(0.06, 0.4, 1.7), glass, 0.82, 1.22, 0.35);
  add(new THREE.BoxGeometry(1.7, 0.12, 1.3), rust, 0, 0.97, -1.45, 0.12); // buckled hood
  add(new THREE.BoxGeometry(1.84, 0.22, 0.12), rust, 0, 0.42, -2.17); // bumper
  const wheel = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 14).rotateZ(Math.PI / 2);
  for (const [x, z] of [[-0.85, -1.35], [0.85, -1.35], [-0.85, 1.35], [0.85, 1.4]]) add(wheel, tyre, x, 0.32, z);
  // one dim surviving headlight
  const lamp = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xffe6b0, emissiveIntensity: 0.25 });
  add(new THREE.BoxGeometry(0.32, 0.12, 0.04), lamp, -0.6, 0.68, -2.16);
  return { group: g, colliderMeshes: [body], hood: new THREE.Vector3(-0.42, 1.06, -1.3) };
}

/**
 * Station cabin: 5 × 4.4 m, door gap in the +z wall, hatch in the floor.
 * Returns {group, colliders: [[size, pos]], hatchPos (local), floorY}.
 */
export function buildCabin(wood, metal) {
  const g = new THREE.Group();
  const W = 5;
  const D = 4.4;
  const H = 2.6;
  const T = 0.14;
  const doorW = 1.2;
  const doorX = 0.9;
  const colliders = [];
  const box = (size, pos, mat, collide = true, rot = null) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(...size), mat);
    m.position.set(...pos);
    if (rot) m.rotation.set(...rot);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    if (collide) colliders.push(m);
    return m;
  };
  box([W, 0.14, D], [0, 0.07, 0], wood); // floor
  box([W, H, T], [0, H / 2, -D / 2], wood); // back
  box([T, H, D], [-W / 2, H / 2, 0], wood);
  box([T, H, D], [W / 2, H / 2, 0], wood);
  // front wall with door gap
  const leftW = W / 2 + doorX - doorW / 2;
  const rightW = W / 2 - doorX - doorW / 2;
  box([leftW, H, T], [-W / 2 + leftW / 2, H / 2, D / 2], wood);
  box([rightW, H, T], [W / 2 - rightW / 2, H / 2, D / 2], wood);
  box([doorW, H - 2.1, T], [doorX, 2.1 + (H - 2.1) / 2, D / 2], wood);
  // roof
  const pitch = 0.42;
  const rl = (W / 2 + 0.35) / Math.cos(pitch);
  box([rl, 0.1, D + 0.6], [-W / 4 - 0.1, H + 0.5, 0], wood, false, [0, 0, pitch]);
  box([rl, 0.1, D + 0.6], [W / 4 + 0.1, H + 0.5, 0], wood, false, [0, 0, -pitch]);
  // triangular gables
  const tri = new THREE.Shape([new THREE.Vector2(-W / 2, 0), new THREE.Vector2(W / 2, 0), new THREE.Vector2(0, 1.1)]);
  const gable = new THREE.ExtrudeGeometry(tri, { depth: T, bevelEnabled: false });
  for (const z of [D / 2 - T / 2, -D / 2 - T / 2]) {
    const m = new THREE.Mesh(gable, wood);
    m.position.set(0, H, z);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  }
  // open door, swung outwards
  const door = box([doorW - 0.05, 2.05, 0.06], [doorX + doorW / 2 + 0.05, 1.05, D / 2 + doorW / 2 - 0.05], wood, false, [0, -1.35, 0]);
  door.position.x = doorX + doorW / 2 + 0.02;
  // broken comms desk at the back wall
  box([1.6, 0.08, 0.7], [-1.4, 0.86, -D / 2 + 0.45], wood);
  box([0.7, 0.4, 0.4], [-1.6, 1.1, -D / 2 + 0.4], metal, false);
  const led = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.02, 0.01), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.2, 0.1) }));
  led.position.set(-1.45, 1.2, -D / 2 + 0.6);
  g.add(led);

  // floor hatch
  const hatch = new THREE.Group();
  hatch.position.set(-0.7, 0.145, 0.2);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.03, 1.1), metal);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.04, 0.95), new THREE.MeshStandardMaterial({ color: 0x3b3a35, roughness: 0.6, metalness: 0.7 }));
  plate.position.y = 0.01;
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.015, 6, 12, Math.PI), metal);
  handle.rotation.x = -Math.PI / 2;
  handle.position.set(0.3, 0.035, 0);
  hatch.add(frame, plate, handle);
  for (const m of [frame, plate]) m.receiveShadow = true;
  g.add(hatch);
  return { group: g, colliders, hatch, size: [W, H, D], doorX };
}

/** Echo silhouette: tall, thin, too-long arms. Pure black, no detail. */
export function buildSilhouette() {
  const mat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.96, fog: false });
  const g = new THREE.Group();
  const add = (geo, x, y, z, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.z = rz;
    g.add(m);
  };
  add(new THREE.CapsuleGeometry(0.2, 0.75, 3, 8), 0, 1.45, 0); // torso
  add(new THREE.SphereGeometry(0.15, 8, 6), 0.03, 2.08, 0); // head, slightly tilted
  add(new THREE.CapsuleGeometry(0.05, 1.05, 2, 6), -0.3, 1.25, 0, 0.12);
  add(new THREE.CapsuleGeometry(0.05, 1.1, 2, 6), 0.31, 1.22, 0, -0.08);
  add(new THREE.CapsuleGeometry(0.07, 0.8, 2, 6), -0.11, 0.48, 0);
  add(new THREE.CapsuleGeometry(0.07, 0.8, 2, 6), 0.11, 0.48, 0);
  g.userData.material = mat;
  return g;
}

/**
 * Ground mist: horizontal noise layer that follows the camera. Fades out near the camera
 * and into the distance so the layer edge is never visible.
 */
export function buildMist(texture, { y = 0.4, size = 90, color = 0x8a9ab5, opacity = 0.16, scale = 0.035, speed = 0.012 } = {}) {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTex: { value: texture },
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: opacity },
      uScale: { value: scale },
      uSpeed: { value: speed },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uTex; uniform float uTime, uOpacity, uScale, uSpeed; uniform vec3 uColor;
      varying vec3 vWorld;
      void main() {
        vec2 p = vWorld.xz * uScale;
        float a = texture2D(uTex, p + vec2(uTime * uSpeed, uTime * uSpeed * 0.4)).r;
        float b = texture2D(uTex, p * 2.3 - vec2(uTime * uSpeed * 0.7, -uTime * uSpeed * 0.2)).r;
        float d = distance(vWorld.xz, cameraPosition.xz);
        float fade = smoothstep(1.5, 7.0, d) * (1.0 - smoothstep(26.0, 42.0, d));
        float alpha = clamp(a * 0.7 + b * 0.5 - 0.15, 0.0, 1.0) * uOpacity * fade;
        gl_FragColor = vec4(uColor, alpha);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), mat);
  mesh.position.y = y;
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  return mesh;
}

/**
 * Instanced copies of a GLB, normalised so the model's height = targetHeight and its base
 * sits at y=0. transforms: [{position, rotY, scale}]. Returns a Group of InstancedMeshes.
 */
export function instancedFromGLB(gltf, transforms, targetHeight) {
  const src = gltf.scene;
  src.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(src);
  const size = box.getSize(new THREE.Vector3());
  const k = targetHeight / Math.max(size.y, 1e-4);
  const centre = box.getCenter(new THREE.Vector3());
  const norm = new THREE.Matrix4().makeScale(k, k, k).multiply(new THREE.Matrix4().makeTranslation(-centre.x, -box.min.y, -centre.z));
  const group = new THREE.Group();
  const inst = new THREE.Matrix4();
  src.traverse((o) => {
    if (!o.isMesh) return;
    const geo = o.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(norm, o.matrixWorld));
    const mat = [o.material].flat().map((m) => m.clone());
    const im = new THREE.InstancedMesh(geo, mat.length === 1 ? mat[0] : mat, transforms.length);
    transforms.forEach((t, i) => {
      _q.setFromAxisAngle(_up, t.rotY ?? 0);
      inst.compose(t.position, _q, _a.setScalar(t.scale ?? 1));
      im.setMatrixAt(i, inst);
    });
    im.castShadow = im.receiveShadow = true;
    im.computeBoundingSphere();
    group.add(im);
  });
  return group;
}

/** A single clone of a GLB normalised to fit `maxDim` metres (largest axis), base at y=0. */
export function fitGLB(gltf, maxDim) {
  const model = gltf.scene.clone(true);
  model.traverse((o) => {
    if (o.isMesh) o.material = [o.material].flat().map((m) => m.clone()).at(0);
  });
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const k = maxDim / Math.max(size.x, size.y, size.z, 1e-4);
  const centre = box.getCenter(new THREE.Vector3());
  model.scale.setScalar(k);
  model.position.set(-centre.x * k, -box.min.y * k, -centre.z * k);
  const wrap = new THREE.Group();
  wrap.add(model);
  return wrap;
}
