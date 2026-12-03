/**
 * Game modes: the rules of a round.
 *
 * A game mode decides only three things:
 *   - what the weapon starts with (an endless reserve, or a fixed supply),
 *   - how many points a hit is worth,
 *   - when the round is over, and any end-of-round bonus.
 *
 * Everything else (aiming, pellets, collision, the duck's movement, the
 * magazine and reload) is the same code in every mode. A point can only come
 * from GameState.registerHit, which runs only for a pellet that touched the
 * duck, so every mode scores on physical contact and nothing else.
 *
 * Rules are plain objects built from config (see `gameModes` in config.js):
 *
 *   id, label, def          the config entry
 *   timeLimit               seconds, or null for no clock
 *   ammoSupply              total rounds for the round, or null for unlimited
 *   pointsForHit(streak)    points for a hit that makes `streak` hits in a row
 *   endReason(round)        why the round is over now, or null to keep playing;
 *                           round = { elapsed, weapon, inFlight }
 *   bonus({ score, hits, shotsFired })  points added when the round ends
 */

export const EndReason = Object.freeze({
  STOPPED: 'stopped',   // the player chose END RUN
  TIME_UP: 'timeUp',    // Timed: the clock reached zero
  OUT_OF_AMMO: 'outOfAmmo', // Precision: every round spent and landed
});

/** Hits as a fraction of shots fired (0..1). No shots = 0. */
export function accuracy(hits, shotsFired) {
  return shotsFired > 0 ? Math.min(1, hits / shotsFired) : 0;
}

/**
 * Builds the rules for a game mode.
 * @param config      CONFIG
 * @param gameModeId  a key of config.gameModes
 * @param options     { timeLimit } for Timed (seconds); ignored by the others
 */
export function createRules(config, gameModeId, options = {}) {
  const def = config.gameModes[gameModeId];
  if (!def) throw new Error(`Unknown game mode "${gameModeId}"`);
  const perHit = config.rules.pointsPerHit;
  const base = {
    id: def.id,
    label: def.label,
    def,
    timeLimit: null,
    ammoSupply: null,
    pointsForHit: () => perHit,
    endReason: () => null,
    bonus: () => 0,
  };

  switch (def.id) {
    case 'endless':
      // Ends only when the player stops (EndReason.STOPPED, from the pause menu).
      return base;

    case 'timed': {
      const timeLimit = def.timeLimits.includes(options.timeLimit) ? options.timeLimit : def.defaultTimeLimit;
      return {
        ...base,
        timeLimit,
        endReason: ({ elapsed }) => (elapsed >= timeLimit ? EndReason.TIME_UP : null),
      };
    }

    case 'precision':
      return {
        ...base,
        ammoSupply: def.ammoSupply,
        // 1, 2, 3 ... streakMax points for consecutive hits.
        pointsForHit: (streak) => perHit * Math.min(Math.max(streak, 1), def.streakMax),
        // Over once the gun can never fire again and the last pellet is resolved.
        endReason: ({ weapon, inFlight }) => (weapon.spent && inFlight === 0 ? EndReason.OUT_OF_AMMO : null),
        bonus: ({ score, hits, shotsFired }) => Math.round(score * accuracy(hits, shotsFired) * def.accuracyBonus),
      };

    default:
      throw new Error(`Game mode "${def.id}" has no rules`);
  }
}

/** "1:05" from seconds; rounds up so the clock shows 0:00 only at the very end. */
export function formatClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds - 1e-9));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
