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

export function startGamepad(input) {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) return;
  const held = new Set(); // codes the pad holds down right now
  let last = performance.now();
  let startWas = false;
  const set = (code, on) => {
    if (on && !held.has(code)) {
      held.add(code);
      input.pressed.add(code);
      input.down.add(code);
    } else if (!on && held.has(code)) {
      held.delete(code);
      input.down.delete(code);
    }
  };
  const frame = (now) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const pad = [...navigator.getGamepads()].find((p) => p && p.connected);
    if (pad) {
      input.gamepad = pad.id;
      const b = (i) => !!pad.buttons[i]?.pressed || (pad.buttons[i]?.value ?? 0) > 0.4;
      for (const [i, code] of Object.entries(BUTTONS)) set(code, b(+i));
      const [lx = 0, ly = 0, rx = 0, ry = 0] = pad.axes;
      if (pad.buttons.some((x) => x?.pressed) || Math.max(Math.abs(lx), Math.abs(ly), Math.abs(rx), Math.abs(ry)) > 0.5) setPadGlyphs(true);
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
    } else if (held.size) for (const code of [...held]) set(code, false);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
