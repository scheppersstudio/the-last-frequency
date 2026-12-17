import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mergeByMaterial } from '../../core/DrawBudget.js';
import { events } from '../../core/EventBus.js';
import { FrequencyPuzzle } from '../../ui/FrequencyPuzzle.js';

/**
 * N4 forest frequency moment (≤40 s, after the first fight):
 *  - the hatch frequency painted on the stone (existing marking 88.6): when the scanner logs it, Elias
 *    reads it out (n4_stone_elias);
 *  - a second hidden frequency on the ranger's radio tower, only visible through the scanner
 *    ("RANGER RELAY · 118.5 MHz"), and a relay box at the tower's foot. After the first Echo is down,
 *    E on the box opens the tuning terminal (±1 MHz, starts 5 MHz off). Tuned: the relay clunks on and
 *    the old trail lamps flicker on one by one from the tower to the cabin hatch (warm sodium light),
 *    Elias + Mara lines. Optional: the hatch works without it.
 * Two real PointLights are created at load at intensity 0 (no shader recompile when they come on);
 * the rest of the glow is emissive bulbs + additive sprites. ForestScene saves `on` in its state.
 */
export const RELAY_FREQ = 118.5;
const WARM = new THREE.Color(1.0, 0.66, 0.34);
const LAMP_GAP = 0.42; // s between lamps

export class TrailRelay {
  /**
   * @param scene ForestScene
   * @param {{ tower: THREE.Vector3, box: THREE.Vector3, face: THREE.Vector3, lamps: THREE.Vector3[], roadX: (z:number)=>number }} o
   */
  constructor(scene, o) {
    this.scene = scene;
    this.game = scene.game;
    this.o = o;
    this.ready = false; // first fight over
    this.on = false;
    this.t = 0;
    this.hinted = false;
    this.#buildBox();
    this.#buildLabel();
    this.#buildLamps();
    // the stone's 88.6 and the lamps speak for themselves (feedback: less talking; st_scanner covers the numbers)
    this.offs = [events.on('scene:loading', () => this.dispose())];
  }

  dispose() {
    for (const off of this.offs ?? []) off?.();
    this.offs = [];
  }

  // --- build ----------------------------------------------------------------------------------
  #buildBox() {
    const s = this.scene;
    const p = this.o.box;
    const g = new THREE.Group();
    g.position.copy(p);
    g.lookAt(this.o.face.x, p.y, this.o.face.z); // door towards the road
    const metal = new THREE.MeshStandardMaterial({ color: 0x4a5148, roughness: 0.75, metalness: 0.5 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1b1d1c, roughness: 0.9 });
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.1, 0.12), dark);
    post.position.y = 0.55;
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.62, 0.3), metal);
    box.position.y = 1.25;
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.54, 0.02), new THREE.MeshStandardMaterial({ color: 0x5b6457, roughness: 0.7, metalness: 0.4 }));
    door.position.set(0, 1.25, 0.16);
    this.bulbMat = new THREE.MeshBasicMaterial({ color: 0x331107 });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), this.bulbMat);
    bulb.position.set(0.17, 1.47, 0.18);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.9, 5), dark);
    ant.position.set(-0.2, 1.95, -0.05);
    for (const m of [post, box, door, ant]) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
    g.add(post, box, door, bulb, ant);
    s.root.add(g);
    bulb.userData.keep = true; // its colour changes when the relay powers up
    mergeByMaterial(g); // draw budget: post + antenna share a material
    s.physics.addBox(new THREE.Vector3(p.x, p.y + 0.8, p.z), new THREE.Vector3(0.6, 1.6, 0.4));
    this.box = g;
    this.boxTop = p.clone().setY(p.y + 1.3);
    this.entry = s.interactable(g, { prompt: 'Tune the ranger relay', distance: 2.8, enabled: false, onInteract: () => this.#tune() });
  }

  /** "RANGER RELAY / 118.5 MHz" on the tower; the scanner reveals it. */
  #buildLabel() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 160;
    const x = c.getContext('2d');
    x.shadowColor = 'rgba(120,200,255,1)';
    x.shadowBlur = 18;
    x.fillStyle = '#cfeaff';
    x.textAlign = 'center';
    x.font = '600 34px Rajdhani, sans-serif';
    x.fillText('RANGER RELAY', 256, 52);
    x.font = '700 76px Rajdhani, sans-serif';
    x.fillText(`${RELAY_FREQ.toFixed(1)} MHz`, 256, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, depthWrite: false, fog: false, color: new THREE.Color(1.4, 1.8, 2.4) });
    this.game.scanner.reveal(mat, 1);
    const sp = new THREE.Sprite(mat);
    sp.scale.set(2.6, 0.81, 1);
    sp.position.copy(this.o.tower).setY(this.o.tower.y + 4.2);
    sp.raycast = () => {};
    this.scene.root.add(sp);
    this.label = sp;
  }

  /**
   * Draw budget: every lamp's post + arm is one merged mesh, the hoods another, the bulbs one
   * InstancedMesh (per-lamp colour) and the glow + ground pool go into the forest GlowBatch:
   * 4 draws for all lamps (was 6 per lamp).
   */
  #buildLamps() {
    const s = this.scene;
    const wood = new THREE.MeshStandardMaterial({ color: 0x2b2118, roughness: 0.95 });
    const hood = new THREE.MeshStandardMaterial({ color: 0x1f2220, roughness: 0.6, metalness: 0.6, side: THREE.DoubleSide });
    const woodGeos = [];
    const hoodGeos = [];
    const n = this.o.lamps.length;
    this.bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.05, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), n);
    this.bulbs.name = 'trail-bulbs';
    const m4 = new THREE.Matrix4();
    const at = (g, x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(g.matrixWorld);
    this.lamps = this.o.lamps.map((p, i) => {
      const g = new THREE.Object3D();
      g.position.copy(p);
      // arm (local +x) leans out over the trail
      const dx = Math.sign(this.o.roadX(p.z) - p.x) || 1;
      g.rotation.y = Math.atan2(0, dx);
      g.updateMatrixWorld(true);
      const local = (geo, x, y, z) => geo.translate(x, y, z).applyMatrix4(g.matrixWorld);
      woodGeos.push(local(new THREE.CylinderGeometry(0.05, 0.065, 2.3, 6), 0, 1.15, 0));
      woodGeos.push(local(new THREE.BoxGeometry(0.42, 0.04, 0.04), 0.18, 2.2, 0));
      hoodGeos.push(local(new THREE.ConeGeometry(0.14, 0.1, 10, 1, true), 0.36, 2.14, 0));
      const bulbAt = at(g, 0.36, 2.07, 0);
      this.bulbs.setMatrixAt(i, m4.makeTranslation(bulbAt.x, bulbAt.y, bulbAt.z));
      this.bulbs.setColorAt(i, new THREE.Color(0x2a1a0c));
      const glowAt = at(g, 0.36, 2.05, 0);
      const glow = s.glows.add(glowAt, WARM, 0.85, { opacity: 0, fog: 0.35 });
      const pool = s.glows.add(at(g, 0.36, 0.1, 0), WARM, 3.4, { opacity: 0, fog: 0.35 }); // light on the ground
      s.physics.addCylinder(new THREE.Vector3(p.x, p.y + 1.15, p.z), 0.08, 2.3);
      return { i, pos: glowAt, glow, pool, level: 0, at: Infinity, lit: false, seed: i * 1.7 };
    });
    const flat = (list) => mergeGeometries(list.map((x) => (x.index ? x.toNonIndexed() : x)).map((x) => {
      for (const k of Object.keys(x.attributes)) if (!['position', 'normal', 'uv'].includes(k)) x.deleteAttribute(k);
      return x;
    }));
    const posts = new THREE.Mesh(flat(woodGeos), wood);
    const hoods = new THREE.Mesh(flat(hoodGeos), hood);
    posts.name = 'trail-lamps';
    hoods.name = 'trail-lamp-hoods';
    posts.castShadow = hoods.castShadow = true;
    s.root.add(posts, hoods, this.bulbs);
    this.bulbColor = new THREE.Color();
    // two real lights, mid-trail and at the hatch end; intensity 0 until the relay is on
    this.lights = [this.lamps[Math.floor(n / 2)], this.lamps[n - 1]].map((l) => {
      const light = new THREE.PointLight(WARM, 0, 14, 1.6);
      light.position.copy(l.pos);
      s.root.add(light);
      return { light, lamp: l };
    });
  }

  // --- flow -----------------------------------------------------------------------------------
  /** The first Echo is down: the relay can be tuned. */
  arm() {
    this.ready = true;
    this.entry.enabled = !this.on;
  }

  #tune() {
    const g = this.game;
    if (this.on || g.modal) return;
    g.openModal(new FrequencyPuzzle(g, {
      id: 'relay',
      title: 'RANGER RELAY',
      subtitle: 'TOWER · TRAIL LIGHTS',
      target: RELAY_FREQ,
      start: RELAY_FREQ - 5,
      min: 100,
      max: 130,
      tolerance: 1.0,
      hold: 0.6,
      ignoreGain: true,
      hintAfter: Infinity,
      onSolve: () => this.switchOn(),
    }));
  }

  /** Relay on: lamps flicker on in order (tower → hatch). quiet: restored from a checkpoint. */
  switchOn(quiet = false) {
    if (this.on) return;
    this.on = true;
    this.entry.enabled = false;
    this.bulbMat.color.set(0xff5a2a);
    if (quiet) {
      for (const l of this.lamps) {
        l.at = -10;
        l.lit = true;
      }
      return;
    }
    this.game.mark?.('relay_on');
    events.emit('relay:power', { position: this.boxTop.clone() });
    this.lamps.forEach((l, i) => (l.at = this.t + 1.2 + i * LAMP_GAP));
  }

  update(dt) {
    this.t += dt;
    const g = this.game;
    // nudge once: near the tower after the fight, scanner off
    if (this.ready && !this.on && !this.hinted && g.state === 'playing' && !g.scanner.active && g.player.position.distanceTo(this.o.box) < 14) {
      this.hinted = true;
      g.ui?.toast?.('[R] SCAN THE TOWER', 4);
    }
    for (const l of this.lamps) {
      const k = this.t - l.at;
      if (k < 0) continue;
      if (!l.lit) {
        l.lit = true;
        events.emit('relay:lamp', { position: l.pos.clone() });
      }
      // sputter for 0.6 s, then steady with a faint old-bulb shimmer
      const want = k < 0.6 ? (Math.sin(k * 61 + l.seed) > 0.1 ? 0.25 + k : 0.05) : 0.92 + 0.08 * Math.sin(this.t * 7 + l.seed);
      l.level += (Math.min(1, want) - l.level) * Math.min(1, dt * 30);
      this.bulbs.setColorAt(l.i, this.bulbColor.setRGB(0.16 + 1.6 * l.level, 0.1 + 1.0 * l.level, 0.05 + 0.45 * l.level));
      this.bulbs.instanceColor.needsUpdate = true;
      l.glow.set(0.8 * l.level);
      l.pool.set(0.18 * l.level);
    }
    for (const { light, lamp } of this.lights) light.intensity = 9 * lamp.level;
  }
}
