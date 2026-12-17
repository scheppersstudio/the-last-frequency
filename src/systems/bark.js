import { DIALOGUE } from '../data/dialogue.js';

const last = new Map();

/**
 * Plays a dialogue line by id if it exists (Sun's dialogue.js may not have it yet: silently skipped),
 * at most once per `cooldown` seconds per id, and only when nothing else is being said (unless force).
 * Returns true when queued.
 */
export function bark(game, id, { cooldown = 20, force = false, once = false } = {}) {
  if (!DIALOGUE?.[id]) return false;
  const now = game.playTime ?? 0;
  const t = last.get(id);
  if (t !== undefined && t <= now && (once || now - t < cooldown)) return false;
  if (!force && game.dialogue?.busy) return false;
  last.set(id, now);
  try {
    game.dialogue.play(id);
    return true;
  } catch {
    return false;
  }
}

/** First of the ids that exists (random order), with the same rules. */
export function barkAny(game, ids, opts) {
  const pool = ids.filter((id) => DIALOGUE?.[id]).sort(() => Math.random() - 0.5);
  for (const id of pool) if (bark(game, id, opts)) return true;
  return false;
}
