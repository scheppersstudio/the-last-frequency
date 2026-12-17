import * as THREE from 'three';
import { events } from '../core/EventBus.js';
import { FrequencyPuzzle } from '../ui/FrequencyPuzzle.js';
import { MEMORIES } from '../data/memories.js';

/**
 * N4 SIGNAL MEMORIES: optional collectibles (src/data/memories.js). Self-contained: Game.js only
 * imports this file; it attaches to every scene through 'scene:loaded' and keeps its own frame loop.
 *
 *  hidden   → nothing to see. With the scanner (R) on within 13 m: a faint shimmer + "UNKNOWN SIGNAL
 *             ~94 MHz" label (the first time: 'memory:near', a ghostly radio warble, a toast).
 *  E (≤3.4 m, once seen) → the tuning terminal (FrequencyPuzzle: ±1 MHz steps, dial starts ~3–4 MHz off).
 *  tuned    → 'memory:found' (soft chime), a ghostly radio fragment floats there, the memory plays
 *             through the radio (voice + subtitles), "MEMORIES 3/8" shows in the corner, then it fades.
 * Found memories are kept for the run (localStorage, cleared on NEW GAME) and listed in the pause menu.
 * Events: memory:near {id}, memory:found {id, title, count, total, scene}, memory:end {id}.
 */
const STORE = 'tlf.memories';
const SEEN = 13; // m: the scanner shows a spot from here
const TUNE = 3.4; // m: E reach
const HOVER = 1.3; // m above the floor
const CSS = `
#memories-count{position:fixed;top:66px;left:30px;z-index:6;font:600 15px Rajdhani,sans-serif;letter-spacing:.18em;color:#cfeaff;
  text-shadow:0 0 10px rgba(110,190,255,.8);opacity:0;transform:translateY(-6px);transition:opacity .6s,transform .6s;pointer-events:none;text-align:left}
#memories-count.show{opacity:.95;transform:none}
#memories-count small{display:block;font-size:12px;letter-spacing:.22em;color:#8fb9dd;opacity:.85;margin-top:2px}
.mm-memories{font:600 14px Rajdhani,sans-serif;letter-spacing:.2em;color:#a9cdef;margin:-6px 0 18px;opacity:.85}`;

const store = {
  load() {
    try {
      return new Set(JSON.parse(localStorage.getItem(STORE) ?? '[]'));
    } catch {
      return new Set();
    }
  },
  save(set) {
    try {
      localStorage.setItem(STORE, JSON.stringify([...set]));
    } catch {
      /* private mode: kept for this session only */
    }
  },
};

function canvasSprite(draw, w, h, scale) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const s = new THREE.Sprite(mat);
  s.scale.set(...scale, 1);
  return s;
}

const glow = () => canvasSprite((x, w, h) => {
  const g = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  g.addColorStop(0, 'rgba(220,240,255,1)');
  g.addColorStop(0.25, 'rgba(120,190,255,.55)');
  g.addColorStop(1, 'rgba(60,120,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);
}, 128, 128, [1.2, 1.2]);

const label = (freq) => canvasSprite((x, w) => {
  x.shadowColor = 'rgba(120,200,255,1)';
  x.shadowBlur = 16;
  x.fillStyle = '#cfeaff';
  x.textAlign = 'center';
  x.font = '600 30px Rajdhani, sans-serif';
  x.fillText('UNKNOWN SIGNAL', w / 2, 44);
  x.font = '700 56px Rajdhani, sans-serif';
  x.fillText(`~${Math.round(freq)} MHz`, w / 2, 108);
}, 512, 128, [1.3, 0.33]);

/** Ghost of an old valve radio, broken into a few drifting shards: additive lines + faint faces. */
function radioFragment() {
  const g = new THREE.Group();
  const face = new THREE.MeshBasicMaterial({ color: 0x7fbfff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const line = new THREE.LineBasicMaterial({ color: 0xd8f0ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const add = (geo, pos, rot) => {
    const m = new THREE.Mesh(geo, face);
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo), line);
    for (const o of [m, e]) {
      o.position.set(...pos);
      if (rot) o.rotation.set(...rot);
      g.add(o);
    }
  };
  add(new THREE.BoxGeometry(0.5, 0.3, 0.18), [0, 0, 0]); // cabinet
  add(new THREE.RingGeometry(0.05, 0.075, 20), [0.13, 0.02, 0.092]); // tuning dial
  add(new THREE.PlaneGeometry(0.2, 0.16), [-0.1, 0, 0.092]); // speaker cloth
  for (let i = 0; i < 5; i++) add(new THREE.PlaneGeometry(0.18, 0.006), [-0.1, -0.06 + i * 0.03, 0.094]); // grille bars
  add(new THREE.CylinderGeometry(0.004, 0.004, 0.5, 4), [0.18, 0.38, -0.04], [0, 0, -0.35]); // antenna
  add(new THREE.TorusGeometry(0.11, 0.008, 4, 14, Math.PI), [0, 0.15, 0]); // handle
  const shards = [];
  for (let i = 0; i < 7; i++) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.05 + Math.random() * 0.06, 0.03 + Math.random() * 0.05, 0.01), face);
    s.userData.o = new THREE.Vector3((Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.5);
    s.userData.k = Math.random() * 6;
    g.add(s);
    shards.push(s);
  }
  g.userData = { face, line, shards };
  return g;
}

class SignalMemories {
  constructor(game) {
    this.game = game;
    this.found = store.load();
    this.spots = [];
    this.last = performance.now();
    if (!document.getElementById('memories-css')) {
      const st = document.createElement('style');
      st.id = 'memories-css';
      st.textContent = CSS;
      document.head.appendChild(st);
    }
    this.counter = document.createElement('div');
    this.counter.id = 'memories-count';
    document.body.appendChild(this.counter);
    events.on('scene:loading', () => this.#drop());
    events.on('game:new', () => {
      this.found.clear();
      store.save(this.found);
      for (const s of this.spots) s.found = false;
    });
    events.on('game:pause', () => setTimeout(() => this.#pauseLine(), 0));
    if (import.meta.env.DEV || game.smoke) window.__memories = this;
    const loop = () => {
      const now = performance.now();
      const dt = Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      try {
        this.update(dt);
      } catch (e) {
        console.warn('[memories]', e?.message);
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  get total() {
    return MEMORIES.length;
  }

  get count() {
    return MEMORIES.filter((m) => this.found.has(m.id)).length;
  }

  /** Spawns this scene's memory spots (into scene.root, so they go with the scene). */
  attach(key, scene) {
    this.#drop();
    this.scene = scene;
    const g = this.game;
    for (const def of MEMORIES.filter((m) => m.scene === key)) {
      const [x, y0, z] = def.pos;
      const floor = this.#floor(x, y0, z);
      const root = new THREE.Group();
      root.name = `memory-${def.id}`;
      root.position.set(x, floor + HOVER, z);
      const wisp = glow();
      const tag = label(def.freq);
      tag.position.y = 0.62;
      const flecks = new THREE.Points(
        new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: 42 }, () => (Math.random() - 0.5) * 0.9), 3)),
        new THREE.PointsMaterial({ color: 0xbfe2ff, size: 0.035, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
      );
      const frag = radioFragment();
      frag.visible = false;
      // hit volume for the [E] prompt: drawn into nothing (no colour, no depth)
      const hit = new THREE.Mesh(new THREE.SphereGeometry(0.6, 10, 8), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, transparent: true, opacity: 0 }));
      // visuals are not hit by weapon / interaction rays (sprites need Raycaster.camera); only `hit` is
      for (const o of [wisp, tag, flecks, frag]) o.traverse((c) => (c.raycast = () => {}));
      root.add(wisp, tag, flecks, frag, hit);
      scene.root.add(root);
      const spot = { def, root, wisp, tag, flecks, frag, hit, found: this.found.has(def.id), seen: false, t: Math.random() * 10, play: null };
      spot.entry = g.interaction.register(hit, { prompt: 'Tune the unknown frequency', distance: TUNE, enabled: false, onInteract: () => this.#tune(spot) });
      this.spots.push(spot);
    }
  }

  #drop() {
    for (const s of this.spots) {
      s.loop && this.#stopLoop(s);
      clearTimeout(s.endTimer);
    }
    this.spots = [];
    this.scene = null;
  }

  /** Floor under (x, z): first static surface below y0 + 2.5 m (under any ceiling), else y0. */
  #floor(x, y0, z) {
    const ph = this.game.physics;
    const from = y0 + 2.5;
    const hit = ph?.castRay({ x, y: from, z }, { x: 0, y: -1, z: 0 }, 8, this.game.player?.collider);
    return hit && hit.distance > 0.02 ? from - hit.distance : y0;
  }

  update(dt) {
    const g = this.game;
    if (!this.spots.length) return;
    const cam = g.camera.position;
    const scan = g.scanner?.level ?? 0;
    const playing = g.state === 'playing' && !g.transitioning && !g.modal && !g.cutscenes?.active;
    for (const s of this.spots) {
      s.t += dt;
      const d = s.root.position.distanceTo(cam);
      if (!s.found) {
        const vis = scan * THREE.MathUtils.clamp((SEEN - d) / 4, 0, 1);
        if (!s.seen && vis > 0.45 && playing) this.#discover(s);
        const flick = 0.75 + 0.25 * Math.sin(s.t * 13.7) * Math.sin(s.t * 3.1);
        const base = Math.max(vis, s.seen ? 0.16 : 0) * flick;
        s.wisp.material.opacity = base * 0.75;
        s.wisp.scale.setScalar(1.0 + 0.12 * Math.sin(s.t * 2.3));
        s.flecks.material.opacity = base * 0.9;
        s.flecks.rotation.y += dt * 0.6;
        s.tag.material.opacity = vis * THREE.MathUtils.clamp((10 - d) / 3, 0, 1) * flick;
        s.entry.enabled = s.seen && playing;
        s.entry.prompt = `Tune the unknown frequency (~${Math.round(s.def.freq)} MHz)`;
      } else {
        s.entry.enabled = false;
        s.tag.material.opacity = 0;
        this.#animateFragment(s, dt);
      }
    }
  }

  #discover(s) {
    s.seen = true;
    events.emit('memory:near', { id: s.def.id, position: s.root.position.clone() });
    this.game.ui?.toast?.(`UNKNOWN FREQUENCY · ~${Math.round(s.def.freq)} MHz`, 3);
  }

  #tune(s) {
    const g = this.game;
    if (s.found || g.modal) return;
    const f = s.def.freq;
    const side = Math.random() < 0.5 ? -1 : 1;
    const min = 2 * Math.floor((f - 12) / 2);
    g.openModal(new FrequencyPuzzle(g, {
      id: `memory_${s.def.id}`,
      title: 'UNKNOWN FREQUENCY',
      subtitle: 'MEMORY ECHO',
      target: f,
      start: +(f + side * (3 + Math.round(Math.random() * 10) / 10)).toFixed(1),
      min,
      max: min + 24,
      tolerance: 1.0,
      hold: 0.6,
      ignoreGain: true,
      hintAfter: Infinity,
      onSolve: () => this.#reveal(s),
    }));
  }

  #reveal(s) {
    const g = this.game;
    s.found = true;
    s.play = { t: 0, end: null };
    this.found.add(s.def.id);
    store.save(this.found);
    g.mark?.(`memory_${s.def.id}`);
    const count = this.count;
    events.emit('memory:found', { id: s.def.id, title: s.def.title, count, total: this.total, scene: s.def.scene, position: s.root.position.clone() });
    s.frag.visible = true;
    s.loop = g.audio?.play3d?.('memory_ghost_loop', s.root.position, { volume: 0.6, loop: true, ref: 2, max: 18 }) ?? null;
    this.#showCount(s.def.title);
    const done = () => {
      if (s.play && s.play.end === null) s.play.end = s.play.t;
    };
    // the voice starts as the fragment settles; a safety end if the dialogue is cleared (scene change, death)
    setTimeout(() => {
      if (!this.spots.includes(s)) return;
      g.dialogue.play(s.def.lines, { onEnd: done });
    }, 900);
    s.endTimer = setTimeout(done, 30000);
  }

  /** Fragment: fades in, floats + turns slowly, flickers like a bad signal, fades out after the memory. */
  #animateFragment(s, dt) {
    const p = s.play;
    if (!p) {
      s.frag.visible = false;
      s.wisp.material.opacity = 0;
      s.flecks.material.opacity = 0;
      return;
    }
    p.t += dt;
    const fadeIn = Math.min(1, p.t / 0.9);
    const fadeOut = p.end === null ? 1 : Math.max(0, 1 - (p.t - p.end - 1.5) / 2);
    const glitch = Math.random() < 0.04 ? 0.3 : 1;
    const a = fadeIn * fadeOut * glitch * (0.85 + 0.15 * Math.sin(p.t * 21));
    const { face, line, shards } = s.frag.userData;
    face.opacity = 0.16 * a;
    line.opacity = 0.85 * a;
    s.frag.position.y = 0.08 * Math.sin(p.t * 1.4);
    s.frag.rotation.y += dt * 0.35;
    s.frag.rotation.z = 0.06 * Math.sin(p.t * 0.9);
    s.frag.scale.y = glitch < 1 ? 0.92 : 1;
    for (const sh of shards) {
      const k = sh.userData.k + p.t;
      sh.position.copy(sh.userData.o).multiplyScalar(1 + 0.15 * Math.sin(k));
      sh.rotation.set(k * 0.7, k * 0.5, 0);
    }
    s.wisp.material.opacity = 0.35 * a;
    s.flecks.material.opacity = 0.5 * a;
    if (fadeOut <= 0) {
      s.play = null;
      s.frag.visible = false;
      if (s.loop) this.#stopLoop(s);
      clearTimeout(s.endTimer);
      events.emit('memory:end', { id: s.def.id });
    } else if (s.loop && p.end !== null) s.loop.h.volume(0.6 * fadeOut * (this.game.audio?.mixSfx ?? 1), s.loop.id);
  }

  #stopLoop(s) {
    const { h, id } = s.loop;
    s.loop = null;
    h.fade(h.volume(id), 0, 400, id);
    setTimeout(() => h.stop(id), 450);
  }

  #showCount(title) {
    const c = this.counter;
    c.innerHTML = `MEMORIES ${this.count}/${this.total}<small>${title}</small>`;
    c.classList.add('show');
    clearTimeout(this.countTimer);
    this.countTimer = setTimeout(() => c.classList.remove('show'), 5500);
  }

  /** "MEMORIES 3/8" under PAUSED once at least one has been found. */
  #pauseLine() {
    const head = document.querySelector('.screen.mm.pause .mm-paused');
    if (!head || !this.count || head.parentElement.querySelector('.mm-memories')) return;
    const el = document.createElement('div');
    el.className = 'mm-memories';
    el.textContent = `MEMORIES ${this.count}/${this.total}`;
    head.insertAdjacentElement('afterend', el);
  }
}

let instance = null;
events.on('scene:loaded', ({ key, scene }) => {
  if (!scene?.game) return;
  instance ??= new SignalMemories(scene.game);
  instance.attach(key, scene);
});
