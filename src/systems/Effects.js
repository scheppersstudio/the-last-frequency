import * as THREE from 'three';

const MAX = 700;
const MAX_BOLTS = 6;
const BOLT_SPEED = 95; // m/s

/**
 * Shared VFX pool living in the root scene (survives scene loads):
 *  - burst(): blue-white static sparks (emitter impacts, Echo dissolve). No blood, ever.
 *  - bolt(): emitter energy pulse travelling from the muzzle to the impact point,
 *    bright core + trail (HDR colours so bloom picks them up). onArrive fires on impact.
 * CPU-updated ring buffer, one draw call for all sparks.
 */
export class Effects {
  constructor(scene) {
    this.pos = new Float32Array(MAX * 3);
    this.vel = new Float32Array(MAX * 3);
    this.life = new Float32Array(MAX); // remaining
    this.maxLife = new Float32Array(MAX).fill(1);
    this.size = new Float32Array(MAX);
    this.alpha = new Float32Array(MAX);
    this.next = 0;
    this.alive = 0;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(geo, new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute float size; attribute float alpha; varying float vA;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(size * 300.0 / -mv.z, 1.0, 14.0);
          vA = alpha;
        }`,
      fragmentShader: /* glsl */ `
        varying float vA;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float sq = step(max(abs(c.x), abs(c.y)), 0.42); // square "pixels" of static
          gl_FragColor = vec4(vec3(0.75, 1.1, 1.8) * vA * sq, vA * sq);
        }`,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);

    const boltMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 3.2, 6), toneMapped: false, fog: false });
    const trailMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.5, 1.3, 3.2), transparent: true, opacity: 0.85, depthWrite: false,
      blending: THREE.AdditiveBlending, fog: false,
    });
    const head = new THREE.SphereGeometry(0.05, 8, 6);
    const trail = new THREE.CylinderGeometry(0.018, 0.004, 1, 6, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
    this.bolts = Array.from({ length: MAX_BOLTS }, () => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(head, boltMat));
      const t = new THREE.Mesh(trail, trailMat);
      g.add(t);
      g.visible = false;
      g.userData = { trail: t, active: false };
      scene.add(g);
      return g;
    });
    this._v = new THREE.Vector3();
  }

  /** count sparks at `position`, flying outwards (optionally biased along `normal`). */
  burst(position, { count = 24, speed = 3, life = 0.6, size = 0.05, normal = null, spread = 1, rise = 0 } = {}) {
    for (let n = 0; n < count; n++) {
      const i = this.next;
      this.next = (this.next + 1) % MAX;
      const v = this._v.randomDirection();
      if (normal) v.addScaledVector(normal, 1.2).normalize();
      v.multiplyScalar(speed * (0.3 + Math.random() * 0.7));
      v.y += rise;
      this.pos.set([
        position.x + (Math.random() - 0.5) * spread * 0.2,
        position.y + (Math.random() - 0.5) * spread * 0.2,
        position.z + (Math.random() - 0.5) * spread * 0.2,
      ], i * 3);
      this.vel.set([v.x, v.y, v.z], i * 3);
      this.maxLife[i] = this.life[i] = life * (0.5 + Math.random() * 0.5);
      this.size[i] = size * (0.6 + Math.random() * 0.8);
    }
  }

  /** Sparks spread through a volume (Echo breaking apart). box = {min, max} Vector3s. */
  dissolve(box, count = 120) {
    for (let n = 0; n < count; n++) {
      const p = this._v.set(
        THREE.MathUtils.lerp(box.min.x, box.max.x, Math.random()),
        THREE.MathUtils.lerp(box.min.y, box.max.y, Math.random()),
        THREE.MathUtils.lerp(box.min.z, box.max.z, Math.random()),
      ).clone();
      this.burst(p, { count: 1, speed: 1.2, life: 1.4, size: 0.06, rise: 0.8, spread: 0 });
    }
  }

  bolt(from, to, onArrive) {
    const b = this.bolts.find((x) => !x.userData.active) ?? this.bolts[0];
    const d = to.clone().sub(from);
    const len = d.length();
    Object.assign(b.userData, { active: true, from: from.clone(), dir: d.divideScalar(len || 1), len, t: 0, onArrive });
    b.position.copy(from);
    b.lookAt(to);
    b.visible = true;
  }

  clear() {
    this.life.fill(0);
    this.alpha.fill(0);
    for (const b of this.bolts) {
      b.visible = false;
      b.userData.active = false;
    }
  }

  update(dt) {
    for (const b of this.bolts) {
      const u = b.userData;
      if (!u.active) continue;
      u.t += dt * BOLT_SPEED;
      const d = Math.min(u.t, u.len);
      b.position.copy(u.from).addScaledVector(u.dir, d);
      u.trail.scale.set(1, 1, Math.min(d, 3.5)); // trail points backwards (+z of lookAt = towards target, so flip)
      u.trail.rotation.y = Math.PI;
      if (u.t >= u.len) {
        u.active = false;
        b.visible = false;
        u.onArrive?.();
      }
    }
    let alive = 0;
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) {
        this.alpha[i] = 0;
        continue;
      }
      alive++;
      this.life[i] -= dt;
      const k = Math.max(0, this.life[i] / this.maxLife[i]);
      const j = i * 3;
      this.vel[j + 1] -= 2.5 * dt;
      this.vel[j] *= 0.97;
      this.vel[j + 2] *= 0.97;
      this.pos[j] += this.vel[j] * dt;
      this.pos[j + 1] += this.vel[j + 1] * dt;
      this.pos[j + 2] += this.vel[j + 2] * dt;
      this.alpha[i] = k * (Math.random() > 0.15 ? 1 : 0.2); // flicker like static
    }
    if (alive || this.alive) {
      const a = this.points.geometry.attributes;
      a.position.needsUpdate = a.alpha.needsUpdate = a.size.needsUpdate = true;
    }
    this.alive = alive;
  }
}
