import { events } from '../core/EventBus.js';
import { bark } from './bark.js';

/**
 * First-time teaching moments for the N2 mechanics. Each tip shows once (remembered in localStorage),
 * as a small key card plus a Mara line, and goes away when you do the thing, press Enter, or after 9 s.
 * One tip at a time, at least 12 s apart, never during a cutscene / terminal / QTE.
 *   crouch  the first Echo close by after the first fight      [C] crouch: silent
 *   hide    a hiding spot within 5 m while an Echo is near      [E] hide
 *   lure    within 4 m of the first ammo (refill) crate                      [R] + right mouse: lure beacon
 *   stun    an Echo in the facility (scanner + emitter owned)   hold [R] on it, then right mouse
 *   jam     the first node console in the boss fight (or 30 s)  [E] at a node: jam
 *   glow    the boss first guards its crystals                  shoot only glowing crystals
 * ?smoke runs show them too (tests); ?notips turns them off.
 */
const TIPS = {
  crouch: { keys: ['C'], text: 'CROUCH — THEY ARE BLIND, STAY LOW AND QUIET', line: 'n_tip_crouch', done: (g) => g.player.crouching },
  hide: { keys: ['E'], text: 'HIDE — LOCKERS, DESKS, CRATES · HOLD SPACE TO HOLD YOUR BREATH', line: 'n_hide_01', done: (g) => g.hiding?.hidden },
  lure: { keys: ['R', 'RMB'], text: 'SCANNER UP + RIGHT-CLICK — THROW A LURE BEACON', line: 'n_freq_lure', done: (g) => g.metrics.freq_lure !== undefined },
  stun: { keys: ['R', 'RMB'], text: 'HOLD THE SCANNER ON AN ECHO TO TUNE · SCANNER DOWN + RIGHT-CLICK — STUN', line: 'n_freq_stun', done: (g) => g.metrics.freq_stun !== undefined },
  jam: { keys: ['E'], text: 'AT A NODE CONSOLE — JAM THE SIGNAL: IT GOES DEAF', line: 'n_freq_jam', done: (g) => g.metrics.freq_jam !== undefined },
  glow: { keys: ['LMB'], text: 'WAIT FOR THE GLOW — ONLY GLOWING CRYSTALS CRACK', line: 'n_boss_crystal_03', done: () => false },
};
/** Most situational first: a waiting tip gives way to one of these. */
const PRIORITY = ['hide', 'jam', 'glow', 'crouch', 'lure', 'stun'];
const KEY = 'tlf.tips.v1';
const GAP = 12;
const SHOW = 9;

export class Tutorial {
  constructor(game) {
    this.game = game;
    const q = new URLSearchParams(location.search);
    this.off = q.has('notips');
    this.seen = new Set(game.smoke ? [] : load());
    this.current = null;
    this.pending = null;
    this.gapT = 0;
    this.checkT = 0;
    this.fought = false;
    this.offs = [
      events.on('enemy:dissolving', ({ enemy } = {}) => enemy?.kind !== 'boss' && (this.fought = true)),
      events.on('scene:loading', () => this.#close()),
    ];
  }

  /** Asks for a tip (ignored if seen / off; a more situational one replaces a waiting one). */
  want(id) {
    if (this.off || this.seen.has(id) || this.current?.id === id || !TIPS[id]) return;
    if (this.pending && PRIORITY.indexOf(this.pending.id) <= PRIORITY.indexOf(id)) return;
    this.pending = { id, t: 0 };
  }

  #close() {
    this.current = null;
    this.pending = null;
    this.game.hudx?.tip(null);
  }

  #nearEcho(r, ok = () => true) {
    const g = this.game;
    const p = g.player.position;
    return g.enemies.list.some((e) => !e.dead && e.state !== 'dissolve' && e.kind !== 'boss' && e.state !== 'sleep'
      && e.feet.distanceTo(p) < r && ok(e));
  }

  #triggers() {
    const g = this.game;
    const key = g.scenes.currentKey;
    if (this.fought && this.#nearEcho(20, (e) => !['chase', 'attack', 'grab'].includes(e.state))) this.want('crouch');
    if (g.hiding?.nearest(g.player.position, 5) && this.#nearEcho(18)) this.want('hide');
    // the first refill (ammo) crate in reach
    if (g.scanner?.unlocked && g.pickups?.list.some((x) => x.type === 'ammo' && x.obj.visible && x.obj.position.distanceTo(g.player.position) < 4)) this.want('lure');
    if (key === 'facility' && g.scanner?.unlocked && g.weapon?.unlocked && this.#nearEcho(22)) this.want('stun');
    const boss = g.enemies.list.find((e) => e.kind === 'boss' && !e.dead && e.state !== 'dissolve' && e.state !== 'rise');
    if (boss) {
      this.bossT = (this.bossT ?? 0) + 0.25;
      if (!boss.exposed && this.bossT > 4) this.want('glow');
      const near = g.freq?.jamEntries?.some(({ box }) => box.position.distanceTo(g.player.position) < 4.5);
      if (near || this.bossT > 30) this.want('jam');
    } else this.bossT = 0;
  }

  update(dt, playing) {
    const g = this.game;
    if (this.off) return;
    const free = playing && !g.modal && !g.cutscenes?.active && !g.qte?.busy;
    // the shown tip: done, skipped (Enter) or timed out
    const c = this.current;
    if (c) {
      c.t += dt;
      const tip = TIPS[c.id];
      if (c.t > SHOW || (c.t > 0.6 && tip.done(g)) || g.input.wasPressed('Enter')) this.#close();
      else if (!free) g.hudx?.tip(null);
      else g.hudx?.tip({ keys: tip.keys, text: tip.text });
    }
    this.gapT -= dt;
    if (!free) return;
    if ((this.checkT -= dt) <= 0) {
      this.checkT = 0.25;
      this.#triggers();
    }
    const p = this.pending;
    if (!p || this.current || this.gapT > 0) return;
    if (TIPS[p.id].done(g)) {
      // already doing it: nothing to teach
      this.#markSeen(p.id);
      this.pending = null;
      return;
    }
    p.t += dt;
    if (g.dialogue.busy && p.t < 5) return; // let a story line finish first
    this.pending = null;
    this.current = { id: p.id, t: 0 };
    this.gapT = GAP;
    this.#markSeen(p.id);
    bark(g, TIPS[p.id].line, { force: true, cooldown: 4 });
    events.emit('tip:show', { id: p.id });
    g.mark(`tip_${p.id}`);
  }

  #markSeen(id) {
    this.seen.add(id);
    if (!this.game.smoke) save(this.seen);
  }

  /** Main menu / settings: show every tip again. */
  reset() {
    this.seen.clear();
    save(this.seen);
  }
}

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]');
  } catch {
    return [];
  }
}
function save(set) {
  try {
    localStorage.setItem(KEY, JSON.stringify([...set]));
  } catch {
    /* private mode */
  }
}

/** For the pause "?" page: every mechanic, in words. */
export const MECHANICS = [
  ['Blind Echoes', 'They hunt by sound. Sprinting, shooting and landing carry far; walking a little; crouching (C) barely. The NOISE meter shows how loud you are.'],
  ['Hiding', 'E at a locker, desk, crate stack, duct or bush. If an Echo comes close, hold SPACE to hold your breath (about 5 s).'],
  ['Grabs', 'An Echo may grab you: mash E to break free and stun it. Every quick-time event is E.'],
  ['Dodges', 'A rockfall or the Listener\'s slam: press E when the closing ring reaches the mark.'],
  ['Lure beacon', 'Scanner up (R) + right-click throws a beacon: 8 s of static that draws Echoes. Ammo crates refill it.'],
  ['Stun', 'Hold the scanner on an Echo to tune to its frequency. Scanner down + right-click: everything on that frequency in front of you is stunned for 3 s.'],
  ['The Listener', 'Shoot its crystals only while they glow. E at a node console jams the signal: it goes deaf for 5 s and its crystals open.'],
];
