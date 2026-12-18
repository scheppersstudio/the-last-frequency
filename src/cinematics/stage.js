import * as THREE from 'three';
import { buildLostFigure, loadLostFigure } from './lostFigure.js';
import { developPhoto } from './maraPhoto.js';

/**
 * Reactor camera anchors and shot-only effects for the cutscenes (the reactor scene itself is not
 * edited). Mara stands at the centre (0, 0, 0); +Z is the bridge / entrance side; the node consoles
 * stand at -60°, 60° and 180° on a 9.4 m ring.
 */
const v = (x, y, z) => new THREE.Vector3(x, y, z);
const polar = (deg, r, y = 0) => v(Math.sin((deg * Math.PI) / 180) * r, y, Math.cos((deg * Math.PI) / 180) * r);
const smooth = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);

const REACTOR = {
  'reactor.walk': () => [v(0, 1.65, 7), v(0, 1.35, 0)],
  'reactor.close': () => [v(0, 1.3, 2.1), v(0, 1.35, 0)],
  'reactor.medium': () => [v(0, 1.45, 3.4), v(0, 1.2, 0)],
  'reactor.choice': () => [v(0, 1.65, 13.4), v(0, 1.55, 0)],
  'reactor.tubes': () => [polar(130, 7.2, 1.65), polar(130, 12, 1.3)],
  'reactor.pit': () => [polar(-32, 6.0, 2.5), polar(-32, 4.3, -2.4)],
};

export function stageAnchor(game, id) {
  // C2 OPENING: close shots inside the wreck and the road behind it (src/scenes/forest/crash.js)
  if (id.startsWith('car.')) return game.scenes.current?.wreck?.view?.(id) ?? null;
  if (game.scenes.currentKey !== 'reactor' || !REACTOR[id]) return null;
  const [position, target] = REACTOR[id]();
  return { position, target };
}

let exposure = null;
let live = {}; // things built for the running cutscene, removed by leaveStages()

export function enterStage(game, id) {
  const s = game.scenes.current;
  if (id === 'wreck' || id === 'wreck_out') {
    exposure ??= game.renderer.renderer.toneMappingExposure;
    game.renderer.renderer.toneMappingExposure = exposure * 1.45; // night, but the damage has to read
    s.wreck?.setSeat(id === 'wreck');
  }
  if (id === 'radio_dash') s.wreck?.setSeat(true);
  // C2 OPENING: the photo is developed while the 2046 archive plays
  if (id === 'archive_2046' && s.wreck?.photoTexture) developPhoto(game, s.wreck.photoTexture);
  const focus = { car_photo: 'photo', car_map: 'map', car_radio: 'radio' }[id];
  if (focus || id === 'memory_flash') {
    exposure ??= game.renderer.renderer.toneMappingExposure;
    game.renderer.renderer.toneMappingExposure = exposure * ({ photo: 1.6, map: 0.9, radio: 1.55 }[focus] ?? 1.2);
    s.wreck?.setFocus(focus ?? null);
    if (!focus) live.road = s.wreck?.view('car.road');
  }
  if (id === 'tubes_open') live.tubes = buildTubes(game, s);
  if (id === 'eye_opens') {
    live.eye = buildEye(s);
    // C3: the room's cyan light strips read as a stray diagonal line across the grate shot
    const strips = [];
    s.root.traverse((o) => o.isMesh && o.visible && o.material?.emissive?.getHex() === 0x4fd8ff && strips.push(o));
    strips.forEach((o) => (o.visible = false));
    const done = live.eye.dispose;
    live.eye.dispose = () => (strips.forEach((o) => (o.visible = true)), done());
  }
  s?.stageEnter?.(id); // C3: a scene can stage its own shots (EpilogueScene)
}

export function updateStage(game, id, t, dur, dt) {
  const s = game.scenes.current;
  if (id) s?.stageUpdate?.(id, t, dur, dt);
  if (game.scenes.currentKey === 'reactor' && s.maraGroup) {
    // she looks into the camera and holds still; her own update() ran just before this
    const m = s.maraGroup;
    const c = game.camera.position;
    m.position.y = 0.05;
    m.rotation.y = Math.atan2(c.x - m.position.x, c.z - m.position.z) * (s.maraHolo.faceFull ? 1 : 0.6);
  }
  if (id === 'hum_fades') {
    const k = 1 - smooth(0.3, dur, t) * 0.8;
    s.coreLight.intensity *= k;
    s.coreMat.uniforms.uPower.value *= k;
    s.columnMat.opacity = k;
    game.audio.ambience?.volume(game.audio.ambienceVolume * (k - 0.2) * 1.25);
  } else if (id === 'mara_dissolve') {
    const k = smooth(1.2, 5, t);
    s.coreLight.intensity *= 0.2 + k * 4;
    s.coreMat.uniforms.uPower.value *= 0.2 + k * 3;
    s.maraMat.uniforms.uFade.value *= 1 - k;
    s.maraMat.uniforms.uNear.value = 1;
    game.renderer.renderer.toneMappingExposure = 1.05 + k * k * 0.9;
    live.motes ??= buildMotes(s);
    live.motes.update(t, k, dt);
  } else if (id === 'tubes_open') live.tubes?.update(t);
  else if (id === 'eye_opens') {
    s.coreLight.intensity *= 1 - smooth(0, 2, t) * 0.6;
    live.eye?.update(t, dt);
  } else if (id === 'memory_flash' && live.road) {
    // the radio screams, the headlights stutter and die, then the impact (white flash in the data)
    const dying = t > 1.1 && t < 1.75 ? (Math.random() < 0.45 ? 1 : 0.05) : 1;
    const level = t < 1.75 ? dying : 0;
    const v = live.road;
    s.wreck.headlights(v.position.clone().add(new THREE.Vector3(0, -0.45, 0)), v.target, level);
  } else if (id === 'radio_dash') {
    if (t > 4.6 && !live.silent) {
      live.silent = true;
      s.radioOff?.();
      game.mark('radio_silent');
    }
  }
}

export function leaveStages(game) {
  for (const o of Object.values(live)) o?.dispose?.();
  live = {};
  if (exposure !== null) game.renderer.renderer.toneMappingExposure = exposure;
  exposure = null;
  const s = game.scenes.current;
  s?.wreck?.setSeat(false);
  s?.wreck?.headlights?.(null, null, 0);
}

// the sleepers are loaded ahead of ending B (EndingSystem, when the choice opens)
let sleeper = null;
export async function preloadEndings(game) {
  sleeper = await loadLostFigure(game);
}

/** Mara turning into light: motes rising off her. */
function buildMotes(scene) {
  const n = 260;
  const pos = new Float32Array(n * 3);
  const seed = Array.from({ length: n }, () => [(Math.random() - 0.5) * 0.55, Math.random() * 1.6, (Math.random() - 0.5) * 0.35, 0.25 + Math.random() * 0.8]);
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ color: new THREE.Color(1.6, 2.2, 3), size: 0.022, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.root.add(points);
  let age = 0;
  return {
    update(t, k, dt) {
      age += dt * k;
      seed.forEach(([x, y, z, speed], i) => pos.set([x * (1 + age * 0.5), y + age * speed * 0.6, z * (1 + age * 0.5)], i * 3));
      geo.attributes.position.needsUpdate = true;
      mat.opacity = Math.min(1, k * 1.6);
    },
    dispose() {
      points.removeFromParent();
      geo.dispose();
      mat.dispose();
    },
  };
}

/** Five stasis tubes on the walkway: the lights flicker on one by one, then the glass lifts. */
function buildTubes(game, scene) {
  const group = new THREE.Group();
  scene.root.add(group);
  const metal = new THREE.MeshStandardMaterial({ color: 0x2b3036, roughness: 0.45, metalness: 0.75 });
  const glass = new THREE.MeshBasicMaterial({ color: 0x6fb8ff, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide });
  const tubes = [-20, -10, 0, 10, 20].map((off, i) => {
    const angle = 130 + off;
    const g = new THREE.Group();
    g.position.copy(polar(angle, 11.8));
    g.rotation.y = ((angle + 180) * Math.PI) / 180; // faces the core
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.7, 0.24, 24), metal);
    base.position.y = 0.12;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.58, 0.22, 24), metal);
    cap.position.y = 2.42;
    const lamp = new THREE.MeshBasicMaterial({ color: 0x000000 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.035, 8, 32).rotateX(Math.PI / 2), lamp);
    ring.position.y = 0.26;
    const top = ring.clone();
    top.position.y = 2.3;
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 2.05, 32, 1, true), glass);
    shell.position.y = 1.28;
    g.add(base, cap, ring, top, shell);
    group.add(g);
    return { g, lamp, shell, at: 0.3 + [2, 0, 3, 1, 4][i] * 0.35, fig: null };
  });
  const fill = (gltf) => {
    if (!gltf || !group.parent) return;
    for (const tube of tubes) {
      tube.fig = buildLostFigure(gltf);
      tube.fig.object.position.y = 0.26;
      tube.g.add(tube.fig.object);
    }
  };
  if (sleeper) fill(sleeper);
  else loadLostFigure(game).then(fill);
  return {
    update(t) {
      for (const tube of tubes) {
        const age = t - tube.at;
        const on = age < 0 ? 0 : age < 0.7 ? (Math.random() > 0.5 ? 1 : 0.1) : 1;
        tube.lamp.color.setRGB(0.5 * on, 1.6 * on, 2.6 * on);
        tube.shell.position.y = 1.28 + smooth(2.6, 5.2, t) * 1.9;
        tube.fig?.update(t, on * 0.4, 0.12 + on * 0.88);
      }
    },
    dispose() {
      group.removeFromParent();
      group.traverse((o) => o.isMesh && !o.isSkinnedMesh && o.geometry.dispose());
    },
  };
}

/**
 * Something huge below the floor grate opens one eye (C3): dark grate bars in the foreground, under
 * them an almond of light that opens like a lid lifting, shafts of light rising through the bars,
 * and dust shaking loose with each rumble.
 */
function buildEye(scene) {
  const group = new THREE.Group();
  scene.root.add(group);
  const ang = (-32 * Math.PI) / 180;
  const centre = polar(-32, 4.4, -2.4);
  // C4: not one lamp-like eye but something alive: a cluster of slit-pupil eyes in dark flesh with
  // pulsing red veins; the small ones snap open one after another, the great one last.
  const EYES = [[0, 0.02, 0.5], [-0.66, 0.3, 0.2], [0.64, 0.34, 0.19], [-0.42, -0.46, 0.16], [0.47, -0.43, 0.18], [-0.95, -0.08, 0.12], [0.95, -0.02, 0.13], [0.14, 0.6, 0.11]];
  const OPEN_AT = [2.7, 1.1, 1.5, 1.8, 2.05, 2.3, 2.45, 1.3];
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { uOpen: { value: new Array(8).fill(0) }, uEye: { value: EYES.map((e) => new THREE.Vector3(...e)) }, uTime: { value: 0 }, uWake: { value: 0 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uOpen[8]; uniform vec3 uEye[8]; uniform float uTime; uniform float uWake; varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y); }
      vec3 eye(vec2 q, float open, float t, float seed, out float mask) {
        float lid = (1.0 - q.x * q.x) * 0.5 * open;
        float edge = abs(q.y) - lid;
        mask = smoothstep(0.05, -0.03, edge) * step(abs(q.x), 1.0);
        vec2 look = vec2(sin(t * 1.3 + seed) * 0.14, cos(t * 0.9 + seed) * 0.05) * open;   // it looks around, then at you
        vec2 d = q - look;
        float r = length(d * vec2(1.0, 1.1));
        float a = atan(d.y, d.x);
        float iris = smoothstep(0.52, 0.44, r);
        float fib = 0.78 + 0.22 * sin(a * 38.0 + noise(vec2(a * 5.0, r * 9.0)) * 5.0);
        float slit = smoothstep(0.025, 0.08, abs(d.x) + max(0.0, abs(d.y) - 0.4) * 0.5);    // a thin black vertical slit
        vec3 sclera = vec3(0.32, 0.22, 0.06) * (0.25 + 0.5 * (1.0 - r)) * (0.7 + 0.3 * noise(q * 14.0));
        vec3 irisC = mix(vec3(1.7, 0.12, 0.03), vec3(2.4, 1.0, 0.1), smoothstep(0.44, 0.08, r)) * fib;
        vec3 c = mix(sclera, irisC, iris) * slit;
        float rim = exp(-abs(edge) * 26.0) * (1.0 - q.x * q.x);
        return c + vec3(1.6, 0.2, 0.04) * rim * (0.35 + 0.65 * smoothstep(0.0, 0.2, open));
      }
      void main() {
        vec2 p = (vUv * 2.0 - 1.0) * vec2(1.33, 1.0);
        float t = uTime;
        float n = noise(p * 4.0 + t * 0.07) * 0.6 + noise(p * 11.0 - t * 0.05) * 0.4;
        float v = pow(1.0 - abs(noise(p * 3.2 + vec2(t * 0.12, 0.0)) * 2.0 - 1.0), 9.0);
        float pulse = 0.45 + 0.55 * sin(t * 3.4 - length(p) * 6.0);                     // a heartbeat through the veins
        vec3 col = vec3(0.09, 0.02, 0.012) * n * uWake + vec3(1.1, 0.07, 0.02) * v * pulse * uWake * 0.6;
        for (int i = 0; i < 8; i++) {
          vec3 e = uEye[i];
          vec2 q = (p - e.xy) / e.z;
          if (abs(q.x) > 1.4 || abs(q.y) > 1.2) continue;
          float m;
          vec3 c = eye(q, uOpen[i], t, float(i) * 1.7, m);
          col = mix(col, c, m);
          col += vec3(1.3, 0.16, 0.04) * exp(-length(q) * 2.2) * uOpen[i] * 0.18;
        }
        float fade = smoothstep(1.4, 0.55, length(p * vec2(0.72, 1.0)));
        gl_FragColor = vec4(col * fade, 1.0);
      }`,
  });
  const eye = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 5.4).rotateX(-Math.PI / 2), mat);
  eye.position.copy(centre);
  eye.rotation.y = ang;
  group.add(eye);
  // the floor grate, between the camera and the pit: dark bars against the light
  const steel = new THREE.MeshStandardMaterial({ color: 0x0b0d10, roughness: 0.7, metalness: 0.6 });
  const grate = new THREE.Group();
  const bar = new THREE.BoxGeometry(0.035, 0.08, 4.6);
  const cross = new THREE.BoxGeometry(4.6, 0.05, 0.03);
  for (let i = -8; i <= 8; i++) {
    const b = new THREE.Mesh(bar, steel);
    b.position.x = i * 0.27;
    grate.add(b);
  }
  for (let i = -3; i <= 3; i++) {
    const c = new THREE.Mesh(cross, steel);
    c.position.z = i * 0.68;
    grate.add(c);
  }
  grate.position.copy(polar(-32, 4.8, -0.35));
  grate.rotation.y = ang;
  group.add(grate);
  // shafts of light rising through the bars
  const shaftMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { uOpen: { value: 0 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uOpen; varying vec2 vUv;
      void main() {
        float across = 1.0 - abs(vUv.x * 2.0 - 1.0);
        float bars = 0.55 + 0.45 * step(0.2, fract(vUv.x * 17.0));     // striped by the grate
        float a = pow(across, 2.5) * (1.0 - vUv.y) * bars * uOpen * 0.22;
        gl_FragColor = vec4(vec3(1.0, 0.32, 0.1) * a, 1.0);
      }`,
  });
  for (const k of [0, 1, 2]) {
    const shaft = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 6.5).translate(0, 3.25, 0), shaftMat);
    shaft.position.copy(centre).setY(-2.3);
    shaft.rotation.y = ang + (k * Math.PI) / 3;
    group.add(shaft);
  }
  // C4: long jointed legs reaching up under the grate, black against the glow, twitching and scraping
  const black = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const legs = [];
  for (let k = 0; k < 7; k++) {
    const a0 = (k / 7) * Math.PI * 2 + 0.3;
    const root = new THREE.Group();
    root.position.copy(centre).add(new THREE.Vector3(Math.cos(a0) * 2.6, -0.2, Math.sin(a0) * 2.0));
    root.rotation.y = -a0 + Math.PI / 2;
    group.add(root);
    let parent = root;
    const joints = [];
    for (const [len, r0, r1] of [[1.1, 0.09, 0.06], [1.0, 0.06, 0.035], [0.7, 0.035, 0.004]]) {
      const j = new THREE.Group();
      j.add(new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len, 5).translate(0, len / 2, 0), black));
      parent.add(j);
      joints.push(j);
      const next = new THREE.Group();
      next.position.y = len;
      j.add(next);
      parent = next;
    }
    legs.push({ joints, seed: k * 2.3 });
  }
  // dust: drifting down through the light, more of it shaken loose on each rumble
  const n = 520;
  const pos = new Float32Array(n * 3);
  const speed = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    polar(-32 + (Math.random() - 0.5) * 50, 2.8 + Math.random() * 4, -2 + Math.random() * 7).toArray(pos, i * 3);
    speed[i] = 0.25 + Math.random() * 0.6;
  }
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dustMat = new THREE.PointsMaterial({ color: new THREE.Color(1.8, 1.0, 0.7), size: 0.02, map: softDot(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const dust = new THREE.Points(geo, dustMat);
  dust.frustumCulled = false;
  group.add(dust);
  scene.pitGlow.visible = false; // the flat glow far below would read as a second disc behind the eye
  let shake = 0;
  return {
    update(t, dt) {
      const open = smooth(1.0, 4.6, t);
      mat.uniforms.uTime.value = t;
      mat.uniforms.uWake.value = smooth(0.2, 2.0, t);
      mat.uniforms.uOpen.value.forEach((_, i, arr) => {
        const o = smooth(OPEN_AT[i], OPEN_AT[i] + (i ? 0.25 : 1.6), t); // small ones snap, the great one rolls open
        const blink = i && Math.sin(t * 2.1 + i * 4.7) > 0.985 ? 0.1 : 1;
        arr[i] = o * blink;
      });
      for (const l of legs) {
        const w = smooth(0.4, 2.2, t);
        const tw = Math.sin(t * 9 + l.seed) * 0.06 + (shake > 0.3 ? Math.sin(t * 40 + l.seed) * 0.12 : 0);
        l.joints[0].rotation.z = -0.35 - w * 0.5 + Math.sin(t * 1.4 + l.seed) * 0.12;
        l.joints[1].rotation.z = 0.9 - w * 0.2 + tw;
        l.joints[2].rotation.z = 0.7 + Math.sin(t * 3 + l.seed) * 0.25 + tw;
      }
      shaftMat.uniforms.uOpen.value = open;
      if ((t > 0.6 && t - dt <= 0.6) || (t > 3.6 && t - dt <= 3.6)) shake = 1; // the rumbles (sfx in the data)
      shake = Math.max(0, shake - dt * 1.2);
      dustMat.opacity = Math.min(1, 0.25 + open * 0.8);
      for (let i = 0; i < n; i++) {
        pos[i * 3 + 1] -= dt * speed[i] * (1 + shake * 3);
        if (pos[i * 3 + 1] < -2.2) pos[i * 3 + 1] = 2 + Math.random() * 3;
      }
      geo.attributes.position.needsUpdate = true;
    },
    dispose() {
      scene.pitGlow.visible = true;
      group.removeFromParent();
      group.traverse((o) => o.geometry?.dispose());
      dustMat.map?.dispose();
      for (const m of [mat, steel, shaftMat, dustMat, black]) m.dispose();
    },
  };
}

/** A round, soft dot for dust points (square points look like pixels). */
function softDot() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,.5)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}
