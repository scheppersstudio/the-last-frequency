import * as THREE from 'three';
import { events } from '../core/EventBus.js';
import { FrequencyPuzzle } from '../ui/FrequencyPuzzle.js';
import { FOREST_MARKINGS } from '../data/signals.js';
import { heightAt, clearingMask, roadDist } from '../world/forest/layout.js';

const LOCK_FREQ = Number(FOREST_MARKINGS.find((m) => m.where === 'rock').label); // 88.6
const PAUSE_DIST = 3;

/**
 * The cellar hatch is sealed by a signal lock (forest encounter, hooked into ForestScene's hatch).
 * The scanner shows the lock frequency (88.6) floating over the hatch. Opening the lock terminal
 * (FrequencyPuzzle, live) brings two waves up out of the ground around the cabin (forest_hatch:
 * 3 Echoes, then 2 + a Brute, max 3 alive); the terminal pauses while one is within 3 m.
 * The hatch opens once the lock is tuned AND the guards are gone. Two med canisters nearby.
 */
export class HatchLock {
  constructor(scene, position, onOpen) {
    this.scene = scene;
    this.game = scene.game;
    this.pos = position.clone();
    this.onOpen = onOpen;
    this.solved = false;
    this.cleared = false;
    this.started = false;
    this.progress = null;
    this.entry = null;
    this.#label();
    const g = this.game;
    for (const [dx, dz] of [[-2.4, 4.2], [4.6, -1.5]]) {
      const x = this.pos.x + dx;
      const z = this.pos.z + dz;
      g.pickups.add('health', new THREE.Vector3(x, heightAt(x, z), z));
    }
  }

  get ready() {
    return this.solved && this.cleared;
  }

  /** "LOCK · 88.6 MHz" over the hatch, only visible through the scanner. */
  #label() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 160;
    const x = c.getContext('2d');
    x.shadowColor = 'rgba(120,200,255,1)';
    x.shadowBlur = 18;
    x.fillStyle = '#cfeaff';
    x.textAlign = 'center';
    x.font = '600 34px Rajdhani, sans-serif';
    x.fillText('HATCH LOCK', 256, 52);
    x.font = '700 76px Rajdhani, sans-serif';
    x.fillText(`${LOCK_FREQ.toFixed(1)} MHz`, 256, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, depthWrite: false, fog: false, color: new THREE.Color(1.4, 1.8, 2.4) });
    const s = new THREE.Sprite(mat);
    s.scale.set(1.6, 0.5, 1);
    s.position.copy(this.pos).setY(this.pos.y + 1.35);
    s.renderOrder = 6;
    this.scene.root.add(s);
    this.game.scanner.reveal(mat, 1);
    this.sprite = s;
  }

  /** E on the hatch. */
  interact() {
    const g = this.game;
    if (this.ready) {
      this.onOpen();
      return;
    }
    if (this.solved) {
      g.audio.beep(240, 0.12, 0.1);
      g.ui.toast('LOCK TUNED — THE BOLTS WON\'T MOVE WHILE THEY\'RE HERE', 2.4);
      return;
    }
    if (this.#echoClose()) {
      g.audio.beep(240, 0.12, 0.1);
      g.ui.toast('ECHO TOO CLOSE — CAN\'T TUNE', 1.8);
      return;
    }
    if (!this.started) this.#start();
    g.mark('hatch_puzzle_open');
    const saved = this.progress;
    g.openModal(new FrequencyPuzzle(g, {
      id: 'hatch', title: 'HATCH LOCK', subtitle: 'SEAL FREQUENCY · READ IT WITH THE SCANNER',
      target: LOCK_FREQ, targetGain: 0.55, start: saved?.f ?? 104.2, startGain: saved?.g ?? 0.25,
      min: 60, max: 140, live: true,
      interrupt: () => this.#echoClose(),
      onClose: (solved, f, gn) => (this.progress = solved ? null : { f, g: gn }),
      onSolve: () => this.#solved(),
    }));
  }

  #start() {
    const g = this.game;
    this.started = true;
    g.mark('hatch_locked');
    g.dialogue.play('f_elias_lock');
    g.objectives.set('below-zero', 'Tune the hatch lock — hold off the Echoes', 'BELOW ZERO');
    g.waves.start('forest_hatch', {
      points: this.#points(),
      onWave: (n) => {
        if (n === 1) g.dialogue.play('f_mara_guard');
        g.flashlight.flicker = 0.8;
      },
      onClear: () => {
        this.cleared = true;
        g.mark('hatch_waves_clear');
        this.#update();
      },
    });
    if (this.entry) this.entry.prompt = 'Tune the hatch lock';
  }

  #solved() {
    const g = this.game;
    this.solved = true;
    g.mark('hatch_lock_tuned');
    this.sprite.material.color.setRGB(0.6, 2.4, 1.0);
    g.audio.staticBurst(0.4, 0.15, 400);
    if (!this.cleared) g.ui.toast('LOCK TUNED — CLEAR THE ECHOES', 2.4);
    this.#update();
  }

  #update() {
    const g = this.game;
    if (!this.entry) return;
    if (this.ready) {
      this.entry.prompt = 'Open the cellar hatch';
      g.objectives.set('below-zero', 'Go down the hatch', 'BELOW ZERO');
    } else if (this.solved) {
      this.entry.prompt = 'Hatch bolts jammed';
      g.objectives.set('below-zero', 'Clear the Echoes from the hatch', 'BELOW ZERO');
    }
  }

  #echoClose() {
    return this.game.enemies.near(this.game.player.position, PAUSE_DIST).length > 0;
  }

  /** Spawn points: open ground of the clearing and the road around the hatch (no cabin, no tower). */
  #points() {
    const out = [];
    const cabin = new THREE.Vector2(this.pos.x - 4.1, this.pos.z - 1.4);
    for (const r of [8, 10.5, 13]) {
      for (let a = 0; a < 360; a += 24) {
        const t = THREE.MathUtils.degToRad(a + r * 7);
        const x = this.pos.x + Math.sin(t) * r;
        const z = this.pos.z + Math.cos(t) * r;
        if (clearingMask(x, z) < 0.85 || roadDist(x, z) > 6.2 || z > -48) continue;
        if (Math.hypot(x - cabin.x, z - cabin.y) < 6.8) continue;
        if (Math.hypot(x + 8.8, z + 58) < 3.8) continue; // the comm tower legs
        out.push({ position: new THREE.Vector3(x, heightAt(x, z), z) });
      }
    }
    events.emit('hatch:points', { count: out.length });
    return out;
  }
}
