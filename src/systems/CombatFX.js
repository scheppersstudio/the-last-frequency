import * as THREE from 'three';
import { events } from '../core/EventBus.js';

const DIRT = 260;
const DECALS = 8;
const RINGS = 4;

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _z = new THREE.Vector3(0, 0, 1);

/**
 * Combat VFX that Effects (blue static sparks) does not cover, pooled in the root scene:
 *  - dirt(): dark soil/rock chips thrown up when an Echo claws out of the ground or a wall
 *  - crack(): a glowing blue crack decal on the floor/wall where it came through (fades out)
 *  - ring(): the boss shockwave (expanding arc on the floor, hurts on contact unless you jump)
 *  - beam(): the Resonance Cannon's heavy beam (thick, short-lived)
 * One draw call per visible decal/ring/beam, one for all dirt. Cleared on every scene load.
 */
export class CombatFX {
  constructor(scene) {
    this.scene = scene;
    // --- dirt chips (normal blending, dark) --------------------------------------------
    this.pos = new Float32Array(DIRT * 3);
    this.vel = new Float32Array(DIRT * 3);
    this.life = new Float32Array(DIRT);
    this.size = new Float32Array(DIRT);
    this.next = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.dirtPts = new THREE.Points(geo, new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uColor: { value: new THREE.Color(0.16, 0.13, 0.1) } },
      vertexShader: /* glsl */ `
        attribute float size;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(size * 300.0 / -mv.z, 0.0, 18.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          if (abs(c.x) + abs(c.y) > 0.5) discard; // little chips
          gl_FragColor = vec4(uColor, 0.95);
        }`,
    }));
    this.dirtPts.frustumCulled = false;
    this.dirtPts.visible = false;
    scene.add(this.dirtPts);

    // --- crack decals ------------------------------------------------------------------
    const crackMat = new THREE.MeshBasicMaterial({
      map: crackTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4,
      color: new THREE.Color(1, 1, 1), blending: THREE.NormalBlending, fog: true,
    });
    const crackGeo = new THREE.PlaneGeometry(1, 1);
    this.decals = Array.from({ length: DECALS }, () => {
      const m = new THREE.Mesh(crackGeo, crackMat.clone());
      m.visible = false;
      m.renderOrder = 2;
      m.userData = { t: 0, life: 0 };
      scene.add(m);
      return m;
    });

    // --- shockwave rings (arc on the floor) --------------------------------------------
    this.rings = Array.from({ length: RINGS }, () => {
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { uR: { value: 1 }, uW: { value: 0.5 }, uA: { value: 1 }, uArc: { value: Math.PI }, uTime: { value: 0 } },
        vertexShader: /* glsl */ `varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform float uR; uniform float uW; uniform float uA; uniform float uArc; uniform float uTime; varying vec2 vP;
          void main() {
            float d = length(vP);
            float a = abs(atan(vP.x, vP.y));
            float band = 1.0 - smoothstep(0.0, uW, abs(d - uR));
            float edge = 1.0 - smoothstep(uArc - 0.12, uArc, a);
            float n = 0.75 + 0.25 * sin(a * 40.0 + uTime * 30.0);
            float k = band * edge * uA * n;
            if (k < 0.01) discard;
            gl_FragColor = vec4(vec3(0.6, 1.2, 2.6) * k, k);
          }`,
      });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      m.renderOrder = 4;
      m.userData = { active: false };
      scene.add(m);
      return m;
    });

    // --- heavy beam ---------------------------------------------------------------------
    this.beamMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.2, 4.2, 8), transparent: true, opacity: 1, depthWrite: false,
      blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
    });
    const bg = new THREE.CylinderGeometry(0.11, 0.06, 1, 10, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
    this.beam = new THREE.Mesh(bg, this.beamMat);
    this.beamCore = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.025, 1, 6, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5), this.beamMat);
    this.beam.add(this.beamCore);
    this.beam.visible = false;
    this.beam.renderOrder = 5;
    this.beamT = 0;
    scene.add(this.beam);
    this.time = 0;

    events.on('scene:loading', () => this.clear());
  }

  /** count dirt chips at `position`, thrown along `normal` (default up). */
  dirt(position, { count = 30, speed = 3.2, normal = null, spread = 0.5, size = 0.05 } = {}) {
    const nrm = normal ?? _n.set(0, 1, 0);
    for (let k = 0; k < count; k++) {
      const i = this.next;
      this.next = (this.next + 1) % DIRT;
      _v.randomDirection().multiplyScalar(0.6).add(nrm).normalize().multiplyScalar(speed * (0.35 + Math.random() * 0.65));
      this.pos.set([position.x + (Math.random() - 0.5) * spread, position.y + Math.random() * 0.1, position.z + (Math.random() - 0.5) * spread], i * 3);
      this.vel.set([_v.x, _v.y, _v.z], i * 3);
      this.life[i] = 0.7 + Math.random() * 0.8;
      this.size[i] = size * (0.5 + Math.random());
    }
    this.dirtPts.visible = true;
  }

  /** Glowing crack decal at `position` facing along `normal` (floor: up). */
  crack(position, normal = null, { size = 2.2, life = 9 } = {}) {
    const d = this.decals.reduce((a, b) => (b.userData.life - b.userData.t < a.userData.life - a.userData.t ? b : a));
    const nrm = normal ? _n.copy(normal).normalize() : _n.set(0, 1, 0);
    d.position.copy(position).addScaledVector(nrm, 0.02);
    d.quaternion.copy(_q.setFromUnitVectors(_z, nrm));
    d.rotateZ(Math.random() * Math.PI * 2);
    d.scale.setScalar(size * (0.85 + Math.random() * 0.3));
    d.userData.t = 0;
    d.userData.life = life;
    d.material.opacity = 1;
    d.visible = true;
  }

  /**
   * Shockwave: an arc of `arc` radians each side of `dir` expanding from `origin` at `speed`
   * up to `maxR`. Returns the ring state (r, origin, dir, arc) for the hit test.
   */
  ring(origin, dir, { speed = 9, maxR = 13, arc = 1.4, width = 0.55 } = {}) {
    const m = this.rings.find((x) => !x.userData.active) ?? this.rings[0];
    m.position.set(origin.x, origin.y + 0.06, origin.z);
    m.rotation.set(-Math.PI / 2, 0, Math.atan2(dir.x, dir.z) + Math.PI);
    m.scale.setScalar((maxR + 1) * 2);
    const u = m.material.uniforms;
    u.uArc.value = arc;
    u.uW.value = width / ((maxR + 1) * 2);
    Object.assign(m.userData, { active: true, r: 0.6, speed, maxR, arc, width, origin: origin.clone(), dir: dir.clone().setY(0).normalize(), hit: false });
    m.visible = true;
    return m.userData;
  }

  get activeRings() {
    return this.rings.filter((r) => r.userData.active).map((r) => r.userData);
  }

  /** Heavy cannon beam from `from` to `to`, fading over 0.25 s. */
  beamShot(from, to) {
    const len = from.distanceTo(to);
    this.beam.position.copy(from);
    this.beam.lookAt(to);
    this.beam.scale.set(1, 1, len);
    this.beamT = 0.25;
    this.beam.visible = true;
  }

  clear() {
    this.life.fill(0);
    this.size.fill(0);
    this.dirtPts.visible = false;
    for (const d of this.decals) d.visible = false;
    for (const r of this.rings) {
      r.visible = false;
      r.userData.active = false;
    }
    this.beam.visible = false;
    this.beamT = 0;
  }

  update(dt) {
    this.time += dt;
    if (this.dirtPts.visible) {
      let alive = 0;
      for (let i = 0; i < DIRT; i++) {
        if (this.life[i] <= 0) {
          this.size[i] = 0;
          continue;
        }
        alive++;
        this.life[i] -= dt;
        const j = i * 3;
        this.vel[j + 1] -= 9 * dt;
        this.pos[j] += this.vel[j] * dt;
        this.pos[j + 1] += this.vel[j + 1] * dt;
        this.pos[j + 2] += this.vel[j + 2] * dt;
        if (this.life[i] <= 0) this.size[i] = 0;
      }
      const a = this.dirtPts.geometry.attributes;
      a.position.needsUpdate = a.size.needsUpdate = true;
      if (!alive) this.dirtPts.visible = false;
    }
    for (const d of this.decals) {
      if (!d.visible) continue;
      const u = d.userData;
      u.t += dt;
      // bright blue glow while fresh, then just a dark crack that fades
      const glow = Math.max(0, 1 - u.t / 2.5);
      d.material.color.setRGB(1 + glow * 2, 1 + glow * 3, 1 + glow * 5);
      d.material.opacity = Math.min(1, (u.life - u.t) / 2);
      if (u.t >= u.life) d.visible = false;
    }
    for (const m of this.rings) {
      const u = m.userData;
      if (!u.active) continue;
      u.r += u.speed * dt;
      const k = u.r / u.maxR;
      const s = (u.maxR + 1) * 2;
      m.material.uniforms.uR.value = u.r / s;
      m.material.uniforms.uA.value = Math.max(0, 1 - k * k);
      m.material.uniforms.uTime.value = this.time;
      if (u.r >= u.maxR) {
        u.active = false;
        m.visible = false;
      }
    }
    if (this.beamT > 0) {
      this.beamT -= dt;
      this.beamMat.opacity = Math.max(0, this.beamT / 0.25);
      const w = 0.6 + this.beamMat.opacity * 0.8;
      this.beam.scale.x = this.beam.scale.y = w;
      if (this.beamT <= 0) this.beam.visible = false;
    }
  }
}

/** Branching crack with a soft dark scorch, drawn once on a canvas (white lines; tinted by the material colour). */
function crackTexture() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grd.addColorStop(0, 'rgba(8,8,10,0.85)');
  grd.addColorStop(0.45, 'rgba(10,10,12,0.5)');
  grd.addColorStop(1, 'rgba(10,10,12,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, S, S);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const branch = (x, y, a, len, w) => {
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x, y);
    for (let i = 0; i < 6 && len > 4; i++) {
      a += (rnd() - 0.5) * 0.9;
      x += Math.cos(a) * len / 6;
      y += Math.sin(a) * len / 6;
      g.lineTo(x, y);
      if (rnd() < 0.3) branch(x, y, a + (rnd() - 0.5) * 1.8, len * 0.5, w * 0.6);
    }
    g.stroke();
  };
  g.strokeStyle = 'rgba(70,140,255,0.95)';
  g.shadowColor = 'rgba(90,170,255,1)';
  g.shadowBlur = 6;
  g.lineCap = 'round';
  for (let i = 0; i < 7; i++) branch(S / 2, S / 2, (i / 7) * Math.PI * 2 + rnd() * 0.5, S * 0.42, 3.2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
