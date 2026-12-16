import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

let ready = null;

/** Rapier's WASM must be initialised once before any world is created. */
export function initPhysics() {
  ready ??= RAPIER.init();
  return ready;
}

export { RAPIER };

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();

/**
 * One Rapier world per loaded scene (the SceneManager creates a fresh one on every load),
 * with helpers to add static colliders.
 */
export class PhysicsWorld {
  static FIXED_DT = 1 / 60;

  constructor() {
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = PhysicsWorld.FIXED_DT;
  }

  step() {
    this.world.step();
  }

  #fixed(x, y, z, rotation) {
    const desc = RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z);
    if (rotation) desc.setRotation(rotation);
    return this.world.createRigidBody(desc);
  }

  /** Axis-aligned or rotated static box. size = full extents. */
  addBox(position, size, quaternion = null) {
    const body = this.#fixed(position.x, position.y, position.z, quaternion);
    return this.world.createCollider(RAPIER.ColliderDesc.cuboid(size.x / 2, size.y / 2, size.z / 2), body);
  }

  addCylinder(position, radius, height) {
    const body = this.#fixed(position.x, position.y, position.z);
    return this.world.createCollider(RAPIER.ColliderDesc.cylinder(height / 2, radius), body);
  }

  addBall(position, radius) {
    const body = this.#fixed(position.x, position.y, position.z);
    return this.world.createCollider(RAPIER.ColliderDesc.ball(radius), body);
  }

  /** Static box collider matching a mesh's world-space bounding box (cheap stand-in for props). */
  addBoxFromMesh(mesh) {
    mesh.updateWorldMatrix(true, false);
    mesh.geometry.computeBoundingBox();
    mesh.matrixWorld.decompose(_v, _q, _s);
    const bb = mesh.geometry.boundingBox;
    const size = bb.getSize(new THREE.Vector3()).multiply(_s);
    const center = bb.getCenter(new THREE.Vector3()).applyMatrix4(mesh.matrixWorld);
    return this.addBox(center, size, { x: _q.x, y: _q.y, z: _q.z, w: _q.w });
  }

  /** Exact triangle-mesh collider for level geometry (GLB environments). */
  addTrimesh(mesh) {
    mesh.updateWorldMatrix(true, false);
    const geo = mesh.geometry;
    const pos = geo.attributes.position;
    const vertices = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      _v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      vertices.set([_v.x, _v.y, _v.z], i * 3);
    }
    const indices = geo.index
      ? new Uint32Array(geo.index.array)
      : Uint32Array.from({ length: pos.count }, (_, i) => i);
    const body = this.#fixed(0, 0, 0);
    return this.world.createCollider(RAPIER.ColliderDesc.trimesh(vertices, indices), body);
  }

  /** Ray cast; returns {distance, collider} or null. */
  castRay(origin, dir, maxDist, excludeCollider = null, predicate = undefined) {
    const ray = new RAPIER.Ray(origin, dir);
    const hit = this.world.castRay(ray, maxDist, true, undefined, undefined, excludeCollider ?? undefined, undefined, predicate);
    return hit ? { distance: hit.timeOfImpact, collider: hit.collider } : null;
  }

  dispose() {
    this.world.free();
  }
}
