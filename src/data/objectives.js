/**
 * Every objective in the game: id -> { title: mission name, text: the action }. text may be a
 * function of game.metrics (marks) for steps that change mid-objective. steps: [[regex, text]] picks
 * the wording from the text a scene passes for a later step of the same id (HatchLock, TunnelScene
 * set one id several times). ObjectiveSystem.set(id) reads from here (the scene's own text is only
 * matched against steps, plus a trailing "(k/n)" progress count), so the wording lives in one place. target: what the scene's objectiveTarget(id) points at
 * (diamond + distance while scanning). Story beats and hooks: docs/STORY.md.
 */
export const OBJECTIVES = {
  // ACT 1: THE DEAD FOREST
  'the-call': { title: 'THE CALL', text: 'Pick up the radio on the car', target: 'hood radio' },
  'dead-air': { title: 'DEAD AIR', text: 'Press R and follow the signal', target: 'signal trail' },
  'take-emitter': { title: 'THE CALL', text: 'E — Take the Emitter from the crate up the road', target: 'emitter crate' },
  'first-echo-weapon': { title: 'THE FIRST ECHO', text: 'Find a weapon: the crate by the road', target: 'supply crate' },
  'first-echo': { title: 'THE FIRST ECHO', text: 'Survive', target: 'the Echo' },
  'below-zero': { title: 'BELOW ZERO', text: 'Tune the hatch lock (88.6)', steps: [[/go down/i, 'Climb down the hatch'], [/clear/i, 'Clear the Echoes from the hatch']], target: 'cellar hatch / nearest Echo' },
  // ACT 2: THE FORGOTTEN FACILITY
  'restore-power': { title: 'PROJECT LULLABY', text: 'Restore power in the generator room', target: 'frequency console' },
  'search-lab': { title: 'THE LOST', text: 'Search the lab for answers', target: 'lab' },
  'the-lost': { title: 'HER VOICE', text: (m) => (m.card === undefined ? 'Take the access card' : "Find Mara's note"), target: 'card / note' },
  'her-voice': { title: 'HER VOICE', text: (m) => (m.door_open === undefined ? 'Open the security door with the card' : 'Sneak past the sleepers'), target: 'door / lift' },
  'the-heart': { title: 'THE HEART', text: 'Take the elevator down', target: 'elevator panel' },
  // ACT 3: THE DEEP (TunnelScene) and THE HEART (ReactorScene)
  'the-deep': { title: 'THE DEEP', text: 'Find the armory', steps: [[/survive/i, 'Survive the ambush'], [/reach/i, 'Get through the tunnel'], [/open/i, 'Open the reactor door']], target: 'armory / reactor door' },
  'heart-boss': { title: 'THE HEART', text: 'Defeat the Listener', target: 'the Listener' },
  'heart-nodes': { title: 'THE HEART', text: 'Tune the three nodes', target: 'next node' },
  'last-frequency': { title: 'THE LAST FREQUENCY', text: 'Make your choice', target: 'Mara' },
};

/** Resolved { title, text } for an id (falls back to what the caller passed). */
export function objectiveText(id, metrics = {}, fallbackText = '', fallbackTitle = '') {
  const o = OBJECTIVES[id];
  if (!o) return { title: fallbackTitle, text: fallbackText };
  const step = o.steps?.find(([re]) => re.test(String(fallbackText ?? '')))?.[1];
  const base = step ?? (typeof o.text === 'function' ? o.text(metrics) : o.text);
  const progress = String(fallbackText ?? '').match(/\(\d+\s*\/\s*\d+\)\s*$/)?.[0];
  return { title: o.title, text: progress ? `${base} ${progress}` : base };
}
