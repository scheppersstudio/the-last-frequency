/**
 * Controller support (standard-mapping gamepads: Xbox / PlayStation / most USB pads). Feeds the
 * keyboard + mouse state in Input, so every system that reads keys works with a pad unchanged.
 *   left stick  move (W A S D)          right stick  look (mouse movement)
 *   RT fire / hold to charge (LMB)      LT  lure / stun (RMB)
 *   A  jump · dodge · hold breath       B   crouch (C)
 *   X  interact · mash in a grab (E)    Y   radio scanner (R)
 *   LB flashlight (F)                   RB  radio on / off (V)
 *   L3 sprint (hold, Shift)             D-pad ↑/← emitter (1), ↓/→ cannon (2)
 *   View (Back) skip a tip (Enter)       Start  pause (leaves pointer lock, like Esc). Menus still use the mouse.
 * While the pad is in use, on-screen key labels show pad buttons (src/ui/PadGlyphs.js).
 * Polls on its own requestAnimationFrame; only keys the pad itself pressed are released by it.
 */
import { setPadGlyphs } from '../ui/PadGlyphs.js';

const BUTTONS = {
  0: 'Space', 1: 'KeyC', 2: 'KeyE', 3: 'KeyR', 4: 'KeyF', 5: 'KeyV', 6: 'Mouse2', 7: 'Mouse0',
  8: 'Enter', 10: 'ShiftLeft', 12: 'Digit1', 13: 'Digit2', 14: 'Digit1', 15: 'Digit2',
};
const MOVE_DEAD = 0.3;
const LOOK_DEAD = 0.12;
const LOOK_SPEED = 850; // "mouse pixels" per second at full tilt (the player's look sensitivity applies)

// in menus / pause / title (no pointer lock): the pad sends the keys the menus already understand
const MENU_BUTTONS = { 0: 'Enter', 1: 'Escape', 9: 'Enter', 12: 'ArrowUp', 13: 'ArrowDown', 14: 'ArrowLeft', 15: 'ArrowRight' };

export function startGamepad(input) {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) return;
  const held = new Set(); // codes the pad holds down right now
  let last = performance.now();
  let startWas = false;
  let menuRepeat = 0;
  let menuDir = 0;
  let lastMode = '';
  let latch = false;
  const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));
  const set = (code, on) => {
    if (on && !held.has(code)) {
      held.add(code);
      if (code.startsWith('Mouse')) {
        input.pressed.add(code);
        input.down.add(code);
      } else key('keydown', code); // real key events: Input, cutscene skip and menus all hear them
    } else if (!on && held.has(code)) {
      held.delete(code);
      if (code.startsWith('Mouse')) input.down.delete(code);
      else key('keyup', code);
    }
  };
  const release = () => {
    for (const code of [...held]) set(code, false);
  };
  const frame = (now) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const pad = [...navigator.getGamepads()].find((p) => p && p.connected);
    if (pad) {
      input.gamepad = pad.id;
      const b = (i) => !!pad.buttons[i]?.pressed || (pad.buttons[i]?.value ?? 0) > 0.4;
      const [lx = 0, ly = 0, rx = 0, ry = 0] = pad.axes;
      const used = pad.buttons.some((x) => x?.pressed) || Math.max(Math.abs(lx), Math.abs(ly), Math.abs(rx), Math.abs(ry)) > 0.5;
      if (used) {
        input.padActive = true;
        setPadGlyphs(true);
      }
      // menu ↔ play: the press that switched (Start = pause, A = resume) must not also act on the new side
      const mode = input.locked ? 'play' : 'menu';
      if (mode !== lastMode) {
        lastMode = mode;
        release();
        latch = true;
      }
      if (latch && !pad.buttons.some((x) => x?.pressed)) latch = false;
      if (latch) {
        // wait for the buttons to come up (sticks still look / move in play)
      } else if (!input.locked) {
        // menus: A select, B back, D-pad / left stick move (repeats while held)
        if (held.size && [...held].some((c) => !Object.values(MENU_BUTTONS).includes(c))) release();
        const want = {};
        for (const [i, code] of Object.entries(MENU_BUTTONS)) if (+i !== 12 && +i !== 13) want[code] = want[code] || b(+i); // A and Start both = Enter
        for (const [code, on] of Object.entries(want)) set(code, on);
        const dir = b(12) || ly < -0.6 ? -1 : b(13) || ly > 0.6 ? 1 : 0;
        if (!dir) menuRepeat = 0;
        else if (!menuDir || (menuRepeat -= dt) <= 0) {
          const code = dir < 0 ? 'ArrowUp' : 'ArrowDown';
          key('keydown', code);
          key('keyup', code);
          menuRepeat = menuDir ? 0.16 : 0.4; // one step, then a steady repeat while held
        }
        menuDir = dir;
        startWas = b(9);
      } else {
        if ([...held].some((c) => Object.values(MENU_BUTTONS).includes(c) && !Object.values(BUTTONS).includes(c))) release();
        const want = {};
        for (const [i, code] of Object.entries(BUTTONS)) want[code] = want[code] || b(+i); // D-pad pairs share a key
        for (const [code, on] of Object.entries(want)) set(code, on);
        set('KeyW', ly < -MOVE_DEAD);
        set('KeyS', ly > MOVE_DEAD);
        set('KeyA', lx < -MOVE_DEAD);
        set('KeyD', lx > MOVE_DEAD);
        const curve = (v) => (Math.abs(v) < LOOK_DEAD ? 0 : Math.sign(v) * ((Math.abs(v) - LOOK_DEAD) / (1 - LOOK_DEAD)) ** 2);
        input.mouseDX += curve(rx) * LOOK_SPEED * dt;
        input.mouseDY += curve(ry) * LOOK_SPEED * dt * 0.8;
        const start = b(9);
        if (start && !startWas) input.exitLock();
        startWas = start;
      }
    } else if (held.size) release();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
