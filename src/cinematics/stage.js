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
  'reactor.pit': () => [polar(-32, 6.15, 2.35), polar(-32, 4.0, -2.4)],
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
    game.renderer.renderer.toneMappingExposure = exposure * (focus ? 1.6 : 1.2);
    s.wreck?.setFocus(focus ?? null);
    if (!focus) live.road = s.wreck?.view('car.road');
  }
  if (id === 'tubes_open') live.tubes = buildTubes(game, s);
  if (id === 'eye_opens') live.eye = buildEye(s);
}

export function updateStage(game, id, t, dur, dt) {
  const s = game.scenes.current;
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

/** Something huge below the grate opens one eye; dust shakes loose. */
function buildEye(scene) {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { uOpen: { value: 0 }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uOpen; uniform float uTime; varying vec2 vUv;
      void main() {
        float lid = (1.0 - vUv.x * vUv.x) * 0.55 * uOpen;            // almond opening
        float inside = smoothstep(0.02, -0.04, abs(vUv.y) - lid);
        float r = length(vec2(vUv.x, vUv.y * 1.05));
        float a = atan(vUv.y, vUv.x);
        float iris = smoothstep(0.42, 0.36, r) * (0.7 + 0.3 * sin(a * 36.0 + sin(r * 30.0 - uTime)));
        float pupil = smoothstep(0.05, 0.1, abs(vUv.x) * 2.2 + r * 0.25);
        vec3 sclera = vec3(0.45, 0.75, 1.0) * (0.35 + 0.25 * (1.0 - r));
        vec3 col = mix(sclera, vec3(2.4, 1.9, 1.1), iris) * mix(0.05, 1.0, pupil);
        float halo = exp(-abs(abs(vUv.y) - lid) * 9.0) * (1.0 - vUv.x * vUv.x) * uOpen;
        gl_FragColor = vec4(col * inside + vec3(0.3, 0.6, 1.0) * halo * 0.7, 1.0);
      }`,
  });
  const eye = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 3.6).rotateX(-Math.PI / 2), mat);
  eye.position.copy(polar(-32, 4.4, -2.4));
  eye.rotation.y = (-32 * Math.PI) / 180;
  scene.root.add(eye);
  const n = 420;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) polar(-32 + (Math.random() - 0.5) * 60, 2.5 + Math.random() * 6, Math.random() * 7).toArray(pos, i * 3);
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dustMat = new THREE.PointsMaterial({ color: 0x9a8f7e, size: 0.025, transparent: true, opacity: 0.8, depthWrite: false });
  const dust = new THREE.Points(geo, dustMat);
  dust.frustumCulled = false;
  scene.root.add(dust);
  scene.pitGlow.visible = false; // the flat glow far below would read as a second disc behind the eye
  return {
    update(t, dt) {
      mat.uniforms.uOpen.value = smooth(1.2, 4.2, t);
      mat.uniforms.uTime.value = t;
      for (let i = 1; i < pos.length; i += 3) {
        pos[i] -= dt * (0.5 + ((i * 7) % 11) / 9);
        if (pos[i] < -1) pos[i] = 5 + Math.random() * 2;
      }
      geo.attributes.position.needsUpdate = true;
    },
    dispose() {
      scene.pitGlow.visible = true;
      eye.removeFromParent();
      dust.removeFromParent();
      eye.geometry.dispose();
      geo.dispose();
      mat.dispose();
      dustMat.dispose();
    },
  };
}
