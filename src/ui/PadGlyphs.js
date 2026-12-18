/**
 * While the controller is the active input, every on-screen key label shows the pad button instead:
 * <kbd> key caps (the [E] prompt, hints, tips, the radio chip, puzzles, the skip hint) and [X] tokens in
 * toasts. Back to keyboard labels on the first key press / mouse move. Pure DOM: no UI code changes.
 * Matches the bindings in src/core/Gamepad.js. The final choice keeps its A / B (those are letters there).
 */
const GLYPH = {
  E: 'X', R: 'Y', F: 'LB', V: 'RB', C: 'B', CTRL: 'B', SPACE: 'A', ENTER: 'VIEW', ESC: 'START',
  LMB: 'RT', RMB: 'LT', SHIFT: 'L3', '1': 'D-PAD ▲', '2': 'D-PAD ▼', A: 'L ◀', D: 'L ▶', W: 'L ▲', S: 'L ▼',
};
const norm = (t) => t.trim().toUpperCase().replace(/^LEFT MOUSE$/, 'LMB').replace(/^RIGHT MOUSE$/, 'RMB');
const SKIP = '.choice, .mm-keys, .mm-help'; // the choice letters; the Controls page lists both on purpose

let pad = false;
let observer = null;

function relabel(root = document.body) {
  for (const k of root.querySelectorAll?.('kbd') ?? []) {
    if (k.closest(SKIP)) continue;
    const orig = k.dataset.key ?? k.textContent;
    const g = GLYPH[norm(orig)];
    if (pad && g) {
      if (k.dataset.key === undefined) k.dataset.key = orig;
      if (k.textContent !== g) k.textContent = g;
      k.classList.add('pad');
    } else if (k.dataset.key !== undefined) {
      k.textContent = k.dataset.key;
      delete k.dataset.key;
      k.classList.remove('pad');
    }
  }
  const toast = document.getElementById('toast');
  if (toast && !toast.children.length) {
    const orig = toast.dataset.text && toast.textContent === toast.dataset.shown ? toast.dataset.text : toast.textContent;
    const shown = pad ? orig.replace(/\[([^\]]+)\]/g, (m, x) => (GLYPH[norm(x)] ? `[${GLYPH[norm(x)]}]` : m)) : orig;
    toast.dataset.text = orig;
    toast.dataset.shown = shown;
    if (toast.textContent !== shown) toast.textContent = shown;
  }
}

/** Gamepad.js calls this when the pad is used (true) or the keyboard / mouse is (false). */
export function setPadGlyphs(on) {
  if (typeof document === 'undefined' || on === pad) return;
  pad = on;
  if (!observer) {
    const st = document.createElement('style');
    st.textContent = 'kbd.pad { min-width: 2.2em; border-radius: 999px; letter-spacing: .04em; }';
    document.head.append(st);
    let queued = false;
    observer = new MutationObserver(() => {
      if (queued) return;
      queued = true;
      queueMicrotask(() => {
        queued = false;
        relabel();
      });
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    const off = (e) => e.isTrusted && setPadGlyphs(false); // the pad's own key events are synthetic
    window.addEventListener('keydown', off);
    window.addEventListener('mousedown', off);
    document.addEventListener('mousemove', (e) => (Math.abs(e.movementX) + Math.abs(e.movementY) > 6 ? off(e) : 0));
  }
  relabel();
}
