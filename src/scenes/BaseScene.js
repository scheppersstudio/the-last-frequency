import * as THREE from 'three';

/** Rescales box UVs so a texture tiles every `tile` metres regardless of box size. */
function worldUV(geo, [sx, sy, sz], tile) {
  const uv = geo.attributes.uv;
  // BoxGeometry face order: +x, -x, +y, -y, +z, -z (4 vertices each)
  const dims = [[sz, sy], [sz, sy], [sx, sz], [sx, sz], [sx, sy], [sx, sy]];
  for (let f = 0; f < 6; f++) {
    for (let i = f * 4; i < f * 4 + 4; i++) uv.setXY(i, (uv.getX(i) * dims[f][0]) / tile, (uv.getY(i) * dims[f][1]) / tile);
  }
}

/**
 * Base for all scenes. Subclasses fill `this.root` in load(), set spawn/env, and
 * may override update(dt) / start(). Geometry and materials created through the
 * helpers are disposed automatically.
 */
export class BaseScene {
  constructor(game) {
    this.game = game;
    this.physics = game.physics;
    this.root = new THREE.Group();
    this.root.name = this.constructor.name;
    this.spawn = { position: new THREE.Vector3(0, 0, 0), yaw: 0 };
    this.env = {}; // see Environment.configure
    this.surface = 'dirt'; // footstep surface
    this.ambience = null; // audio base name in assets/audio
    this.time = 0;
  }

  async load() {}

  start() {}

  update(dt) {
    this.time += dt;
  }

  /** Static box mesh + matching collider. size/pos: [x, y, z]; pos is the box centre. */
  box(size, pos, material, { collider = true, cast = true, receive = true, rotY = 0, parent = this.root } = {}) {
    const geo = new THREE.BoxGeometry(...size);
    if (material.map) worldUV(geo, size, material.userData.tileM ?? 2);
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(...pos);
    mesh.rotation.y = rotY;
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    parent.add(mesh);
    if (collider) this.physics.addBoxFromMesh(mesh);
    return mesh;
  }

  /** Invisible collider-only wall. */
  wall(size, pos) {
    return this.physics.addBox(new THREE.Vector3(...pos), new THREE.Vector3(...size));
  }

  interactable(object, opts) {
    return this.game.interaction.register(object, opts);
  }

  dispose() {
    const geos = new Set();
    const mats = new Set();
    this.root.traverse((o) => {
      if (o.geometry) geos.add(o.geometry);
      if (o.material) [o.material].flat().forEach((m) => mats.add(m));
    });
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => {
      for (const v of Object.values(m)) if (v?.isTexture) v.dispose();
      m.dispose();
    });
    this.root.removeFromParent();
  }
}
