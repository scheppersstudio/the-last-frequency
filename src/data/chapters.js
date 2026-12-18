/**
 * Presenter checkpoints (local only): a CHAPTERS item on the title screen when the game runs on
 * localhost (npm run dev / preview), never on itch.io or GitHub Pages, never in tests.
 * Each entry loads a scene from a checkpoint state, the same way CONTINUE does.
 * armed: hand over the emitter + scanner (scenes after the forest expect them).
 * objective: [id, text, chapter] set when the scene did not set one itself.
 */
export const CHAPTERS = [
  { title: 'THE CALL', sub: 'Forest · radio + emitter in hand, the first Echo comes', scene: 'forest',
    state: { radio: true, emitter: true, echo: 'none', cells: [false, false] }, objective: ['first-echo'] },
  { title: 'DEAD AIR', sub: 'Forest · Echo beaten, follow the signal to the hatch', scene: 'forest',
    state: { radio: true, emitter: true, scannerUsed: true, echo: 'defeated', cells: [true, true] }, objective: ['dead-air', 'Follow the signal', 'DEAD AIR'] },
  { title: 'BELOW ZERO', sub: 'Facility · restore the power', scene: 'facility', state: null, armed: true },
  { title: 'PROJECT LULLABY', sub: 'Facility · power on, search the lab', scene: 'facility',
    state: { stage: 'lab', power: true }, armed: true, objective: ['search-lab', 'Search the lab', 'PROJECT LULLABY'] },
  { title: 'THE DEEP', sub: 'Mine tunnel · the ambush and the cannon', scene: 'tunnel', state: null, armed: true },
  { title: 'THE LISTENER', sub: 'Reactor · boss fight', scene: 'reactor', state: null, armed: true },
  { title: 'THE LAST FREQUENCY', sub: 'Reactor · Mara and the choice (both endings)', scene: 'reactor',
    state: { stage: 'choice', tuned: [true, true, true], docs: [], flags: { maraSpoke: true } }, armed: true,
    objective: ['last-frequency', 'Make your choice', 'THE LAST FREQUENCY'] },
];

/** Shown only when the game is served from this machine (and not driven by a test browser). */
export const chaptersEnabled = (game) =>
  ['localhost', '127.0.0.1', '::1', '[::1]'].includes(location.hostname) && !navigator.webdriver && !game.smoke && !game.capture;
