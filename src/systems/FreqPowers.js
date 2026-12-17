import * as THREE from 'three';
import { events } from '../core/EventBus.js';
import { NOISE } from './NoiseSystem.js';
import { bark } from './bark.js';

/**
 * N2 MORE FREQUENCY — three uses of the radio besides the scanner:
 *  a) LURE: scanner up (R) + right-click throws a radio beacon. It lands, hisses static for 8 s and
 *     every Echo within 18 m goes to it (NoiseSystem 'lure'). 3 charges; ammo crates refill one.
 *  b) STUN: scanner up, hold it on an Echo for 0.7 s = tuned to its frequency (each kind has one).
 *     Then, scanner down + emitter + right-click: a resonant burst (16 m cone) stuns every Echo of
 *     that frequency in front of you for 3 s. 1 emitter charge, 6 s cooldown.
 *  c) BOSS JAM: during the Listener fight the three node consoles can be jammed (E, a quick mash):
 *     the Listener goes deaf for 5 s and its crystals are wide open. 14 s between jams.
 * Events: freq:lure {position}, freq:stun, freq:jam (+ freq:tuned {freq, kind}).
 */
export const FREQS = { echo: 97.4, sleeper: 97.4, brute: 63.8, crawler: 121.5, listener: 44.0, boss: 44.0 };
const NAMES = { echo: 'ECHO', sleeper: 'ECHO', brute: 'BRUTE', crawler: 'CRAWLER', listener: 'LISTENER' };
const LURE = { charges: 3, life: 8, speed: 10, up: 3.2, gravity: 14, every: 0.7 };
const STUN = { range: 16, cos: Math.cos(THREE.MathUtils.degToRad(28)), time: 3, cooldown: 6, scan: 0.7 };
const JAM = { time: 5, cooldown: 14 };

const _o = new THREE.Vector3();
const _d = new THREE.Vector3();
const _p = new THREE.Vector3();

export class FreqPowers {
  constructor(game) {
    this.game = game;
    this.lures = LURE.charges;
    this.beacons = [];
    this.tuned = null;
    this.scanT = 0;
    this.stunCd = 0;
    this.jamCd = 0;
    this.jamEntries = [];
    this.offs = [
      events.on('pickup', ({ type }) => type === 'ammo' && (this.lures = Math.min(LURE.charges, this.lures + 1))),
      events.on('scene:loading', () => this.#clear()),
      events.on('boss:start', () => setTimeout(() => this.#armJam(), 1500)),
      events.on('boss:death', () => this.#disarmJam()),
      events.on('boss:end', () => this.#disarmJam()),
    ];
    window.addEventListener('contextmenu', (e) => e.target?.tagName === 'CANVAS' && e.preventDefault());
  }

  reset() {
    this.lures = LURE.charges;
    this.tuned = null;
  }

  // --- a) lure ---------------------------------------------------------------------

  #throw() {
    const g = this.game;
    if (this.lures < 1) {
      g.audio.beep(220, 0.08, 0.08);
      g.ui.toast('NO LURES — AMMO CRATES REFILL THEM', 1.4);
      return;
    }
    this.lures--;
    g.camera.getWorldPosition(_o);
    g.camera.getWorldDirection(_d);
    const mesh = beaconMesh();
    mesh.position.copy(_o).addScaledVector(_d, 0.45).setY(_o.y - 0.15);
    g.scene.add(mesh);
    const vel = _d.clone().multiplyScalar(LURE.speed).setY(_d.y * LURE.speed + LURE.up);
    this.beacons.push({ mesh, vel, landed: false, t: 0, next: 0, ping: 0 });
    g.audio.beep(900, 0.05, 0.05);
    g.mark('freq_lure');
    if (!this.lureTold) this.lureTold = bark(g, 'n_freq_lure', { cooldown: 999 });
  }

  #updateBeacons(dt) {
    const g = this.game;
    for (const b of this.beacons) {
      b.t += dt;
      if (!b.landed) {
        b.vel.y -= LURE.gravity * dt;
        const step = b.vel.length() * dt;
        _d.copy(b.vel).normalize();
        const hit = g.physics?.castRay(b.mesh.position, _d, step + 0.06, g.player.collider);
        if (hit) {
          b.mesh.position.addScaledVector(_d, Math.max(0, hit.distance - 0.06));
          // settle on the floor below the impact point
          const down = g.physics.castRay(b.mesh.position, _p.set(0, -1, 0), 6, g.player.collider);
          if (down) b.mesh.position.y -= Math.max(0, down.distance - 0.05);
          b.landed = true;
          b.t = 0;
          b.mesh.rotation.set(0, Math.random() * 6, 0);
          events.emit('freq:lure', { position: b.mesh.position.clone() });
        } else b.mesh.position.addScaledVector(b.vel, dt);
        if (b.t > 4) b.landed = true; // fell out of the world: just hiss where it is
        b.mesh.rotation.x += dt * 9;
        continue;
      }
      // on the floor: static + a lure noise every 0.7 s, the light blinks faster as it dies
      b.next -= dt;
      if (b.next <= 0) {
        b.next = LURE.every;
        g.noise?.emit(b.mesh.position, NOISE.lure, 'lure', false);
      }
      b.ping -= dt;
      if (b.ping <= 0 && b.t < LURE.life - 1) {
        b.ping = 2.6;
        events.emit('freq:lure', { position: b.mesh.position.clone(), volume: 0.6 });
      }
      const blink = Math.sin(b.t * (8 + b.t * 3)) > 0 ? 1 : 0.15;
      b.mesh.userData.led.material.color.setRGB(0.6 * blink * 3, 1.6 * blink * 3, 3.2 * blink * 3);
      if (b.t > LURE.life) {
        g.effects.burst(b.mesh.position.clone().setY(b.mesh.position.y + 0.1), { count: 12, speed: 1.4, life: 0.4, size: 0.04 });
        b.dead = true;
      }
    }
    for (const b of this.beacons) if (b.dead) disposeBeacon(b.mesh);
    this.beacons = this.beacons.filter((b) => !b.dead);
  }

  // --- b) tune + stun -------------------------------------------------------------

  #scan(dt) {
    const g = this.game;
    g.camera.getWorldPosition(_o);
    g.camera.getWorldDirection(_d);
    const hit = g.enemies.raycast(_o, _d, 30);
    const e = hit?.enemy;
    if (!e || e.kind === 'boss' || !FREQS[e.kind]) {
      this.scanT = 0;
      this.scanning = null;
      return;
    }
    if (this.scanning !== e) {
      this.scanning = e;
      this.scanT = 0;
    }
    this.scanT += dt;
    const f = FREQS[e.kind];
    if (this.scanT > STUN.scan && this.tuned?.freq !== f) {
      this.tuned = { freq: f, kind: e.kind };
      g.audio.beep(1250, 0.06, 0.06);
      g.ui.toast(`TUNED ${f.toFixed(1)} MHz — ${NAMES[e.kind] ?? 'ECHO'} · SCANNER DOWN + RIGHT-CLICK: STUN`, 2.4);
      events.emit('freq:tuned', { freq: f, kind: e.kind });
      g.mark('freq_tuned');
      if (!this.stunTold) this.stunTold = bark(g, 'n_freq_stun', { cooldown: 999 });
    }
  }

  #stun() {
    const g = this.game;
    const w = g.weapon;
    if (!this.tuned) {
      g.ui.toast('NOT TUNED — HOLD THE SCANNER (R) ON AN ECHO', 1.8);
      return;
    }
    if (this.stunCd > 0) return;
    if (w.charges < 1) return g.audio.beep(220, 0.08, 0.08);
    w.charges -= 1;
    this.stunCd = STUN.cooldown;
    g.camera.getWorldPosition(_o);
    g.camera.getWorldDirection(_d);
    let n = 0;
    for (const e of g.enemies.list) {
      if (e.dead || e.state === 'dissolve' || e.kind === 'boss' || FREQS[e.kind] !== this.tuned.freq) continue;
      _p.copy(e.feet).setY(e.feet.y + (e.cfg?.height ?? 1.8) * 0.6).sub(_o);
      const d = _p.length();
      if (d > STUN.range || _p.divideScalar(d).dot(_d) < STUN.cos) continue;
      if (e.state === 'sleep' || e.state === 'emerge') continue;
      e.setState('stunned');
      e.stateTime = (e.cfg?.stunTime ?? 1.5) - STUN.time;
      e.hitFlash = 1;
      e.lockT = 0;
      g.effects.burst(e.feet.clone().setY(e.feet.y + 1.2), { count: 24, speed: 2.5, life: 0.6, size: 0.05 });
      n++;
    }
    // the burst: a ring of static out of the emitter
    g.effects.burst(_o.clone().addScaledVector(_d, 1.2), { count: 30, speed: 7, life: 0.35, size: 0.04, normal: _d.clone(), spread: 0.4 });
    g.shake(0.15);
    g.noise?.emit(g.player.position, 9, 'shot', true);
    events.emit('freq:stun', { count: n });
    g.mark('freq_stun');
    if (n && !this.eliasStun) this.eliasStun = bark(g, 'n_freq_elias', { cooldown: 999 });
  }

  // --- c) boss jam ----------------------------------------------------------------

  #armJam() {
    const g = this.game;
    const nodes = g.scenes.current?.nav?.nodes;
    if (!nodes?.length || g.scenes.currentKey !== 'reactor') return;
    this.#disarmJam();
    const mat = new THREE.MeshBasicMaterial({ visible: false });
    for (const n of nodes) {
      const at = n.at;
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.6, 1.3), mat);
      box.position.set(at[0], at[1] ?? 1, at[2]);
      g.scene.add(box);
      const entry = g.interaction.register(box, { prompt: `Jam the signal (node ${n.id})`, distance: 2.6, onInteract: () => this.#jam(n) });
      this.jamEntries.push({ box, entry });
    }
    this.jamTipT = 6;
  }

  #disarmJam() {
    for (const { box, entry } of this.jamEntries) {
      this.game.interaction.unregister(entry);
      box.removeFromParent();
      box.geometry.dispose();
    }
    this.jamEntries = [];
  }

  #jam(node) {
    const g = this.game;
    const boss = g.enemies.list.find((e) => e.kind === 'boss' && !e.dead && e.state !== 'dissolve');
    if (!boss) return;
    if (this.jamCd > 0) return g.ui.toast(`NODE ${node.id} RECHARGING — ${Math.ceil(this.jamCd)} s`, 1.2);
    g.qte?.mash({
      key: 'KeyE', label: 'JAM THE SIGNAL', time: 2.6, perPress: 0.3, decay: 0.12,
      onSuccess: () => {
        if (!boss.jam?.(JAM.time)) return;
        this.jamCd = JAM.cooldown;
        g.shake(0.3);
        g.audio.staticBurst(1.0, 0.3, 500);
        events.emit('freq:jam', { node: node.id });
        g.mark('freq_jam');
        g.ui.toast('JAMMED — IT CAN\'T HEAR YOU · SHOOT THE CRYSTALS', 2.2);
      },
    });
  }

  #clear() {
    for (const b of this.beacons) disposeBeacon(b.mesh);
    this.beacons = [];
    this.jamEntries = [];
    this.scanning = null;
  }

  update(dt, playing) {
    const g = this.game;
    this.stunCd -= dt;
    this.jamCd -= dt;
    if (this.beacons.length) this.#updateBeacons(dt);
    if (this.jamTipT > 0 && (this.jamTipT -= dt) <= 0) bark(g, 'n_freq_jam', { cooldown: 999 });
    g.hudx?.setFreq?.(playing && g.scanner?.unlocked ? `LURES ${this.lures}${this.tuned ? ` · ${this.tuned.freq.toFixed(1)} MHz` : ''}` : '');
    if (!playing) return;
    const inp = g.input;
    if (g.scanner?.active) {
      this.#scan(dt);
      if (inp.wasPressed('Mouse2')) this.#throw();
    } else {
      this.scanT = 0;
      if (inp.wasPressed('Mouse2') && g.weapon?.unlocked && g.weapon.slot === 'emitter') this.#stun();
    }
  }
}

const BEACON_GEO = new THREE.BoxGeometry(0.16, 0.09, 0.07);
const ANT_GEO = new THREE.CylinderGeometry(0.006, 0.006, 0.2, 4).translate(0, 0.1, 0);
const LED_GEO = new THREE.SphereGeometry(0.022, 6, 4);
let beaconMat = null;
function beaconMesh() {
  beaconMat ??= new THREE.MeshStandardMaterial({ color: 0x1d2228, metalness: 0.5, roughness: 0.5 });
  const g = new THREE.Group();
  g.add(new THREE.Mesh(BEACON_GEO, beaconMat));
  const ant = new THREE.Mesh(ANT_GEO, beaconMat);
  ant.position.set(0.05, 0.04, 0);
  g.add(ant);
  const led = new THREE.Mesh(LED_GEO, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 4.8, 9.6), fog: false }));
  led.position.set(-0.04, 0.055, 0.03);
  g.add(led);
  g.userData.led = led;
  return g;
}
function disposeBeacon(m) {
  m.removeFromParent();
  m.userData.led.material.dispose();
}
