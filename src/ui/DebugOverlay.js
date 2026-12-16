import * as THREE from 'three';
import { QUALITY_PRESETS } from '../core/Quality.js';

/**
 * F3 debug/FPS overlay. Hidden by default and creates no DOM until first opened.
 * While open: PageUp/PageDown cycle scenes.
 */
export class DebugOverlay {
  constructor(game) {
    this.game = game;
    this.visible = false;
    this.el = null;
    this.acc = 0;
    this.frames = 0;
    this.fps = 0;
    this.ms = 0;
  }

  toggle() {
    this.visible = !this.visible;
    if (this.visible && !this.el) {
      this.el = document.createElement('div');
      this.el.id = 'debug';
      document.body.appendChild(this.el);
    }
    this.el?.classList.toggle('hidden', !this.visible);
  }

  update(dt) {
    this.acc += dt;
    this.frames++;
    if (this.acc < 0.25) return;
    this.fps = this.frames / this.acc;
    this.ms = (this.acc / this.frames) * 1000;
    this.acc = 0;
    this.frames = 0;
    if (!this.visible) return;

    const g = this.game;
    const info = g.renderer.renderer.info;
    const q = g.renderer.quality;
    const p = g.player;
    const buf = g.renderer.renderer.getDrawingBufferSize(this._size ??= new THREE.Vector2());
    this.el.textContent = [
      `FPS ${this.fps.toFixed(0)}  (${this.ms.toFixed(1)} ms)   1s avg ${q.fps.toFixed(1)}`,
      `quality ${QUALITY_PRESETS[q.level].label}  scale ${q.preset.renderScale}  buffer ${buf.x}x${buf.y}  shadow ${q.preset.shadowMapSize}`,
      `draws ${info.render.calls}  tris ${(info.render.triangles / 1000).toFixed(1)}k  geo ${info.memory.geometries}  tex ${info.memory.textures}  programs ${info.programs?.length ?? '?'}`,
      `scene ${g.scenes.currentKey ?? '-'}  state ${g.state}`,
      `pos ${p.position.x.toFixed(2)} ${p.position.y.toFixed(2)} ${p.position.z.toFixed(2)}  yaw ${(p.yaw * 57.3 % 360).toFixed(0)}`,
      `speed ${p.horizontalSpeed.toFixed(2)}  grounded ${p.grounded}  sprint ${p.sprinting}  flashlight ${g.flashlight.on}`,
      `PgUp/PgDn: switch scene`,
    ].join('\n');
  }
}
