/**
 * N4 signal memories: hidden radio echoes of the past, one optional collectible per spot
 * (src/systems/SignalMemories.js). Invisible until the scanner (R) is on nearby: then a faint
 * shimmer and an unknown frequency show; E opens the tuning terminal (±1 MHz steps, the dial starts
 * a few MHz off). Once tuned, a ghostly radio fragment floats there and the memory plays (radio
 * voice + subtitles). Not needed to finish the game.
 *
 * pos: [x, y, z] in the scene, y = roughly the floor (the system finds the real floor with a ray).
 * The spots were checked on the floor map of each scene (node scripts/n4-map.mjs) and by
 * screenshot (npm run n4 → reports/N4-memory-*.png): off the main path, near it, not behind walls.
 * freq: unique, away from the story frequencies (147.3, 88.6, 61.2) and from each other.
 */
export const MEMORIES = [
  {
    id: 'ranger',
    scene: 'forest',
    title: 'RANGER POST NINE',
    where: 'forest road, right of the roadblock (z −10.5)',
    freq: 101.7,
    pos: [3.3, 0, -10.5],
    lines: ['m_ranger_1', 'm_ranger_2'],
  },
  {
    id: 'radio',
    scene: 'forest',
    title: 'THE OLD RADIO',
    where: 'forest road, beside the radio on the stump (z −25.8)',
    freq: 94.2,
    pos: [2.0, 0, -25.8],
    lines: ['m_radio_mara_1', 'm_radio_elias_1', 'm_radio_mara_2'],
  },
  {
    id: 'leaving',
    scene: 'forest',
    title: 'BEFORE SHE LEFT',
    where: 'forest clearing, between the tower and the cabin porch',
    freq: 112.4,
    pos: [-5.4, 0, -63.8],
    lines: ['m_leave_mara_1', 'm_leave_mara_2'],
  },
  {
    id: 'contact',
    scene: 'facility',
    title: 'FIRST CONTACT',
    where: 'facility control room, back left corner past the frequency console',
    freq: 76.3,
    pos: [-9.8, 0, -17.2],
    lines: ['m_contact_kessler_1', 'm_contact_kessler_2'],
  },
  {
    id: 'volunteers',
    scene: 'facility',
    title: 'INTAKE LOG',
    where: 'facility sleeper hall, left wall just inside the security door',
    freq: 128.9,
    pos: [-6, 0, -37.5],
    lines: ['m_vol_tech_1', 'm_vol_tech_2'],
  },
  {
    id: 'miners',
    scene: 'tunnel',
    title: 'THE HUMMING ROCK',
    where: 'tunnel side room with the Resonance Cannon, back corner',
    freq: 69.5,
    pos: [-7.4, 0, -26.2],
    lines: ['m_miner_1', 'm_miner_2'],
  },
  {
    id: 'lock',
    scene: 'tunnel',
    title: 'THE LOCK',
    where: 'tunnel, left wall two-thirds of the way to the reactor door (z −46)',
    freq: 133.1,
    pos: [-1.0, 0, -46],
    lines: ['m_lock_kessler_1', 'm_lock_kessler_2'],
  },
  {
    id: 'mara',
    scene: 'reactor',
    title: 'HOLD THE DOOR',
    where: 'reactor, left of the entrance walkway, just past the hiding crates',
    freq: 157.8,
    pos: [-5, 0, 8.5],
    lines: ['m_core_mara_1', 'm_core_mara_2'],
  },
];

/** Throws on a broken entry (used by test:audio); returns the line ids. */
export function validateMemories(dialogue) {
  const ids = new Set();
  const freqs = new Set();
  for (const m of MEMORIES) {
    if (ids.has(m.id)) throw new Error(`memory ${m.id}: duplicate id`);
    ids.add(m.id);
    if (freqs.has(m.freq) || [147.3, 88.6, 61.2].includes(m.freq)) throw new Error(`memory ${m.id}: frequency ${m.freq} taken`);
    freqs.add(m.freq);
    for (const l of m.lines) if (!dialogue[l]) throw new Error(`memory ${m.id}: unknown line ${l}`);
  }
  return MEMORIES.flatMap((m) => m.lines);
}
