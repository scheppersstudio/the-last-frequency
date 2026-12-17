import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { assets } from '../core/assets.js';
import { normalizeObject } from '../core/normalize.js';
import { fixClipUnits } from '../enemies/Echo.js';
import { characterHologramMaterials } from '../scenes/facility/dressing.js';

/**
 * The Lost / the sleepers as a real person (lost_sleeper.glb: scientist in a torn lab coat, eyes
 * closed, Idle) under the same hologram look as Mara. 1.75 m, feet at y = 0, faces +Z.
 * The capsule placeholder stays only when the GLB is missing.
 */
const PATH = 'assets/models/lost_sleeper.glb';
const HEIGHT = 1.75;

export async function loadLostFigure(game) {
  return assets.has(PATH) ? game.loader.tryGLB(PATH) : null;
}

/** { object, update(t, near, fade) } from a loaded gltf. */
export function buildLostFigure(gltf) {
  fixClipUnits(gltf);
  const model = cloneSkinned(gltf.scene);
  const meshes = [];
  model.traverse((o) => o.isSkinnedMesh && meshes.push(o));
  model.updateMatrixWorld(true);
  for (const m of meshes) m.skeleton.update();
  const visual = normalizeObject(model, { height: 1 }, HEIGHT);
  visual.rotation.y = -Math.PI / 2; // Tripo bipeds face +X
  const object = new THREE.Group();
  object.add(visual);
  const { solid, depth } = characterHologramMaterials(meshes[0]?.material.map ?? null);
  for (const m of meshes) {
    const front = m.clone(); // shares geometry and skeleton
    front.material = depth;
    m.material = solid;
    m.add(front);
    front.position.set(0, 0, 0);
    front.quaternion.identity();
    front.scale.set(1, 1, 1);
    for (const [o, order] of [[front, 1], [m, 2]]) {
      o.renderOrder = order;
      o.frustumCulled = false;
      o.castShadow = o.receiveShadow = false;
    }
  }
  const mixer = new THREE.AnimationMixer(model);
  const idle = gltf.animations.find((c) => /idle/i.test(c.name)) ?? gltf.animations[0];
  if (idle) mixer.clipAction(idle).play();
  mixer.timeScale = 0.4; // asleep
  let last = null;
  return {
    object,
    update(t, near = 0, fade = 1) {
      mixer.update(last === null ? 0 : Math.min(0.1, t - last));
      last = t;
      solid.uniforms.uTime.value = t;
      solid.uniforms.uNear.value = near;
      solid.uniforms.uFade.value = fade;
    },
  };
}

/** Facility lab: swaps the placeholder inside an existing buildHologram() result for the person. */
export async function swapLostFigure(game, holo) {
  const gltf = await loadLostFigure(game);
  if (!gltf || !holo.mesh.parent) return;
  const fig = buildLostFigure(gltf);
  const flicker = holo.update;
  holo.mesh.material.visible = false; // the scene still drives the mesh (place, scale, visibility)
  holo.mesh.add(fig.object);
  holo.update = (t, near) => {
    flicker(t, near);
    fig.update(t, near, holo.mesh.material.uniforms.uFade.value);
  };
}
