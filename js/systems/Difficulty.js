/**
 * Difficulty: turns a level number into a movement profile.
 *
 * Levels live in CONFIG.difficulty.levels. A level may be fractional: level
 * 1.25 is a quarter of the way from levels[1] to levels[2], with every number
 * in the profile (nested ranges included) interpolated. That lets difficulty
 * rise smoothly instead of in jumps. Levels outside the list are clamped.
 */

/** Highest valid level for this config. */
export function maxLevel(config) {
  return config.difficulty.levels.length - 1;
}

/** The movement profile for `level` (number, may be fractional). */
export function profileAt(config, level) {
  const levels = config.difficulty.levels;
  const l = Math.min(Math.max(Number.isFinite(level) ? level : 0, 0), levels.length - 1);
  const i = Math.min(Math.floor(l), levels.length - 2);
  if (i < 0) return { ...levels[0], level: 0 }; // a single level: nothing to blend
  const t = l - i;
  return { ...lerpDeep(levels[i], levels[i + 1], t), name: t < 0.5 ? levels[i].name : levels[i + 1].name, level: l };
}

/**
 * The level reached after `elapsedSec` of play: startLevel plus one level
 * every secondsPerLevel, capped at the last level.
 */
export function levelAfter(config, elapsedSec) {
  const { startLevel, secondsPerLevel } = config.difficulty;
  const raw = startLevel + (secondsPerLevel > 0 ? elapsedSec / secondsPerLevel : 0);
  return Math.min(Math.max(raw, 0), maxLevel(config));
}

function lerpDeep(a, b, t) {
  if (typeof a === 'number' && typeof b === 'number') return a + (b - a) * t;
  if (a && typeof a === 'object' && b && typeof b === 'object') {
    const out = {};
    for (const key of Object.keys(a)) out[key] = key in b ? lerpDeep(a[key], b[key], t) : a[key];
    return out;
  }
  return t < 0.5 ? a : b;
}
