/**
 * Combat encounters (WaveDirector). Story: the Echoes crawl up out of the ground to GUARD THE WAY DOWN.
 *
 *  waves:    list of waves; each wave is a list of enemy kinds (echo | brute | crawler), spawned in order
 *  maxAlive: never more than this many alive at once (the rest of the wave waits)
 *  gap:      seconds between two spawns of the same wave · waveDelay: pause before the next wave
 *  minDist / maxDist: spawn points closer/farther than this from the player are skipped (if possible)
 *  points:   spawn points — {p: [x, y, z], n?: [nx, ny, nz]} (n horizontal = out of a wall, else the floor)
 *            or a string: the scene resolves it (scene.spawnPoints(name)) because it owns the layout
 *  trigger:  {zone: [x0, z0, x1, z1]} player enters the box · {mark: 'name'} on game.mark(name)
 *            · omitted = the scene starts it (game.waves.start(id)). The scene may add a `when()` guard.
 */
export const ENCOUNTERS = {
  // Forest: the cellar hatch is locked; tuning its lock (88.6) brings them up around the cabin.
  forest_hatch: {
    waves: [['echo', 'echo', 'echo'], ['echo', 'brute', 'echo']],
    maxAlive: 3, gap: 1.6, waveDelay: 4, minDist: 7, maxDist: 26,
    points: 'hatch',
  },
  // Facility: when the power comes back, three crawl out of the corridor floor grates.
  facility_corridor: {
    waves: [['echo', 'crawler', 'echo']],
    maxAlive: 3, gap: 1.3, minDist: 5, maxDist: 30,
    points: 'grates',
    trigger: { zone: [-2.2, -6, 2.2, -34] },
  },
  // Lab: an ambush the moment the access card leaves its tray.
  facility_lab: {
    waves: [['crawler', 'echo', 'echo']],
    maxAlive: 3, gap: 0.9, minDist: 3.5, maxDist: 14,
    points: 'lab',
  },
  // The Deep: past the armory they come out of the rock walls.
  tunnel_ambush: {
    waves: [['echo', 'crawler', 'brute'], ['echo', 'crawler']],
    maxAlive: 4, gap: 0.8, waveDelay: 1.5, minDist: 5, maxDist: 24,
    points: [
      { p: [-1.35, 0, -36], n: [1, 0, 0] }, { p: [1.35, 0, -39], n: [-1, 0, 0] }, { p: [-1.35, 0, -43], n: [1, 0, 0] },
      { p: [1.35, 0, -46], n: [-1, 0, 0] }, { p: [-1.35, 0, -50], n: [1, 0, 0] }, { p: [1.35, 0, -32], n: [-1, 0, 0] },
    ],
    trigger: { zone: [-3, -30, 3, -36] },
  },
  // Reactor, boss phase 2: the Listener calls them up through the floor plates.
  boss_adds: {
    waves: [['echo', 'crawler', 'echo'], ['crawler', 'echo', 'echo']],
    maxAlive: 3, gap: 1.0, waveDelay: 5, minDist: 6, maxDist: 22,
    points: 'ring',
  },
  // Reactor, after the boss: one small wave while the nodes are tuned.
  reactor_nodes: {
    waves: [['echo', 'crawler']],
    maxAlive: 2, gap: 4, minDist: 8, maxDist: 24,
    points: 'ring',
  },
};
