import * as THREE from 'three';

/**
 * N3 stealth clips, built from each creature's own Idle on its Tripo biped rig (Echo, Sleeper, Brute;
 * any GLB with Head / Spine01 / Spine02 / *_Upperarm / *_Forearm bones). Named exactly:
 *   Listen  (loop 6 s)   head tilted, cocked toward a sound, slow sway, leaning in
 *   Search  (loop 4 s)   hunched, head and chest sweeping left-right
 *   Alert   (once 1.2 s) snaps upright, head up, arms come up and out
 *   Grab    (loop 1.6 s) both arms reach forward and clutch, struggling (the QTE)
 * The idle keeps playing underneath (every track is the idle resampled; the poses are rotations
 * premultiplied in each bone's parent space), and loops close on themselves (the last 25 % blends
 * back to the first frame). Tripo bipeds face +X in GLB space: fwd +X, up +Y, the creature's right +Z.
 * No credits: procedural in code.
 */
const FPS = 15;
const AX = { pitch: new THREE.Vector3(0, 0, 1), yaw: new THREE.Vector3(0, 1, 0), roll: new THREE.Vector3(1, 0, 0) };
const TAU = Math.PI * 2;
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/**
 * name -> [duration, loop, (t) => { bone: {pitch, yaw, roll} }]
 * pitch > 0 swings a limb forward and tips the head/chest back; < 0 leans forward.
 * roll > 0 moves the left arm outward (and tilts the head to its left).
 */
const POSES = {
  Listen: [6, true, (t) => {
    const s = Math.sin((t / 6) * TAU);
    return {
      Head: { roll: 0.34 + 0.06 * s, pitch: -0.12, yaw: 0.18 * s },
      NeckTwist01: { roll: 0.1 },
      Spine02: { pitch: -0.12, roll: 0.05 },
      L_Upperarm: { pitch: 0.12 }, R_Upperarm: { pitch: 0.12 },
    };
  }],
  Search: [4, true, (t) => {
    const s = Math.sin((t / 4) * TAU);
    return {
      Head: { yaw: 0.6 * s, pitch: -0.15 },
      Spine02: { yaw: 0.28 * Math.sin((t / 4) * TAU - 0.5) },
      Spine01: { pitch: -0.22 },
      L_Upperarm: { pitch: 0.25 }, R_Upperarm: { pitch: 0.25 },
      L_Forearm: { pitch: 0.2 }, R_Forearm: { pitch: 0.2 },
    };
  }],
  Alert: [1.2, false, (t) => {
    const a = ease(t / 0.22) * (1 - 0.35 * ease((t - 0.5) / 0.7));
    const shake = t < 0.45 ? Math.sin(t * 70) * 0.06 : 0;
    return {
      Head: { pitch: 0.32 * a, yaw: 0.22 * a, roll: shake },
      Spine02: { pitch: 0.16 * a },
      L_Upperarm: { pitch: 0.55 * a, roll: 0.35 * a }, R_Upperarm: { pitch: 0.55 * a, roll: -0.35 * a },
      L_Forearm: { pitch: 0.45 * a }, R_Forearm: { pitch: 0.45 * a },
    };
  }],
  Grab: [1.6, true, (t) => {
    const j = Math.sin((t / 0.4) * TAU);
    const k = Math.sin((t / 0.2667) * TAU);
    return {
      Spine01: { pitch: -0.3 },
      Spine02: { pitch: -0.15, roll: 0.07 * j },
      Head: { pitch: -0.1, roll: -0.05 * j },
      L_Upperarm: { pitch: 1.25 + 0.08 * k, roll: -0.25 }, R_Upperarm: { pitch: 1.25 - 0.08 * k, roll: 0.25 },
      L_Forearm: { pitch: 0.5 }, R_Forearm: { pitch: 0.5 },
    };
  }],
};
export const STEALTH_CLIPS = Object.keys(POSES);

const _q = new THREE.Quaternion();
const _r = new THREE.Quaternion();
const _a = new THREE.Vector3();

/** Adds the four clips to gltf.animations once (call after fixClipUnits). Returns the names added. */
export function addStealthClips(gltf) {
  if (gltf.userData.stealthClips) return gltf.userData.stealthClips;
  gltf.userData.stealthClips = [];
  const idle = gltf.animations.find((a) => /^idle/i.test(a.name));
  const head = gltf.scene.getObjectByName('Head');
  if (!idle || !head || !gltf.scene.getObjectByName('Spine02')) return [];
  gltf.scene.updateMatrixWorld(true);
  // world axes in each posed bone's parent space
  const local = {};
  for (const name of new Set(Object.values(POSES).flatMap(([, , f]) => Object.keys(f(0.3))))) {
    const bone = gltf.scene.getObjectByName(name);
    if (!bone?.parent) continue;
    const inv = bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
    local[name] = { bone, axes: Object.fromEntries(Object.entries(AX).map(([k, v]) => [k, v.clone().applyQuaternion(inv).normalize()])) };
  }
  const D0 = idle.duration;
  const sampled = idle.tracks.map((tr) => ({ tr, interp: tr.createInterpolant(), name: tr.name.slice(0, tr.name.lastIndexOf('.')), prop: tr.name.slice(tr.name.lastIndexOf('.') + 1) }));
  for (const [clipName, [D, loop, pose]] of Object.entries(POSES)) {
    const n = Math.round(D * FPS) + 1;
    const times = Float32Array.from({ length: n }, (_, i) => (i / (n - 1)) * D);
    const tracks = [];
    const posed = new Set();
    const rotate = (q, name, t) => {
      const p = pose(t)[name];
      if (!p || !local[name]) return q;
      for (const k of ['pitch', 'yaw', 'roll']) if (p[k]) q.premultiply(_r.setFromAxisAngle(local[name].axes[k], p[k]));
      return q;
    };
    const base = (interp, t, size) => {
      const v = interp.evaluate(((t % D0) + D0) % D0).slice(0, size);
      if (!loop || t < D * 0.75) return v;
      // close the loop: blend toward the idle at the clip start
      const w = ease((t - D * 0.75) / (D * 0.25));
      const v0 = interp.evaluate(((t - D) % D0 + D0) % D0).slice(0, size);
      if (size === 4) return _q.fromArray(v).slerp(_r.fromArray(v0), w).toArray();
      return v.map((x, i) => x + (v0[i] - x) * w);
    };
    for (const s of sampled) {
      const size = s.prop === 'quaternion' ? 4 : 3;
      const values = new Float32Array(n * size);
      for (let i = 0; i < n; i++) {
        const t = times[i];
        let v = base(s.interp, t, size);
        if (size === 4) {
          v = rotate(_q.fromArray(v), s.name, t).toArray();
          posed.add(s.name);
        }
        values.set(v, i * size);
      }
      const Track = size === 4 ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack;
      tracks.push(new Track(s.tr.name, times, values));
    }
    // posed bones the idle does not animate: rest pose + the offsets
    for (const [name, { bone }] of Object.entries(local)) {
      if (posed.has(name)) continue;
      const values = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) values.set(rotate(_q.copy(bone.quaternion), name, times[i]).toArray(), i * 4);
      tracks.push(new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, values));
    }
    gltf.animations.push(new THREE.AnimationClip(clipName, D, tracks));
    gltf.userData.stealthClips.push(clipName);
  }
  return gltf.userData.stealthClips;
}

/**
 * Ground speed (m/s at timeScale 1) of a locomotion clip on this enemy: the planted foot (the lower
 * one) sweeps backward at the speed the body should move. Sampled once at setup, in rig space.
 */
export function measureStride(enemy, clip) {
  const model = enemy.model;
  const feet = ['L_Foot', 'R_Foot'].map((n) => model.getObjectByName(n));
  if (feet.some((f) => !f) || clip.duration < 0.3) return null;
  const mixer = new THREE.AnimationMixer(model);
  const action = mixer.clipAction(clip);
  action.play();
  const N = 48;
  const dt = clip.duration / N;
  let prev = null;
  let sum = 0;
  let count = 0;
  for (let i = 0; i <= N; i++) {
    mixer.setTime(i * dt);
    enemy.object.updateMatrixWorld(true);
    const p = feet.map((f) => enemy.rig.worldToLocal(f.getWorldPosition(new THREE.Vector3())));
    if (prev) {
      const low = p[0].y < p[1].y ? 0 : 1;
      const back = -(p[low].z - prev[low].z) / dt; // forward is +Z in rig space
      if (back > 0) (sum += back), count++;
    }
    prev = p;
  }
  action.stop();
  mixer.uncacheRoot(model);
  return count > N * 0.25 ? sum / count : null;
}
