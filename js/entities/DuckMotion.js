import { TAU } from '../util/math.js';

/**
 * How a duck moves along its track: a signed speed (pixels per second along
 * the track; + = clockwise, - = counter-clockwise) driven by a sequence of
 * short movement patterns. Pure logic with no geometry, so it can be tested
 * on its own; Duck turns the velocity into movement through Track.advance.
 *
 *   cruise   a new random speed in the level's range, same direction
 *   lull     slows right down for a moment (a feint)
 *   burst    a sudden dash at the level's burstSpeed, then always a cruise
 *   reverse  brakes through zero and speeds up the other way
 *
 * Smoothness: the velocity is never set, only steered. Each step it moves
 * toward the pattern's target by at most (acceleration × dt), and by less as
 * it gets close (an exponential ease), so speed and direction changes are
 * always visible slow-downs and speed-ups, never jumps. A gentle two-sine
 * flutter on the target keeps cruising from looking mechanical.
 *
 * Coverage: a mid-track reversal is only allowed once the duck has travelled
 * `minReverseTravel` px since its last turn (Duck sets it from the track's
 * length and motion.reverseAfterTrackFraction), so it sweeps the whole track.
 *
 * Readability: no pattern lasts less than minHoldSec (bursts excepted), and
 * bursts and reversals each have a cooldown, so surprises are spaced out.
 *
 * The one exception to "never jumps" is the end of an arch: there the track
 * bounces the duck back, and reflect() mirrors the velocity at the same speed.
 */
export const Pattern = Object.freeze({
  CRUISE: 'cruise',
  LULL: 'lull',
  BURST: 'burst',
  REVERSE: 'reverse',
});

export class DuckMotion {
  /**
   * `motion`  CONFIG.motion (fixed tuning)
   * `profile` a difficulty profile (Difficulty.profileAt)
   * `rng`     returns numbers in [0, 1); pass a seeded one for repeatable runs
   */
  constructor(motion, profile, rng = Math.random) {
    this.motion = motion;
    this.profile = profile;
    this.rng = rng;
    this.dir = rng() < 0.5 ? 1 : -1; // the direction the duck intends to go
    this.velocity = this.dir * this._between(profile.speed); // starts already moving
    this.wobblePhase = rng() * TAU;
    this.sinceBurst = Infinity;
    this.sinceReverse = Infinity;
    this.travelSinceReverse = Infinity; // px covered since the last turn-around
    this.minReverseTravel = 0;          // set by Duck from the track length
    this.burstScale = 1;                // set by Duck from the track's tuning: scales burstSpeed (and the cap)
    this.pattern = Pattern.CRUISE;
    this._start(Pattern.CRUISE);
  }

  /** Current speed, ignoring direction. */
  get speed() {
    return Math.abs(this.velocity);
  }

  /**
   * Switch difficulty. Takes effect smoothly: the current pattern keeps its
   * target, the next pattern uses the new profile, and the speed cap applies
   * at once (as a target, so an over-cap duck slows down rather than snaps).
   */
  setProfile(profile) {
    this.profile = profile;
  }

  /** Advances the patterns by `dt` seconds and returns the new signed velocity. */
  update(dt) {
    const m = this.motion;
    const p = this.profile;
    this.sinceBurst += dt;
    this.sinceReverse += dt;
    this.patternTime += dt;
    this.timeLeft -= dt;
    if (this.timeLeft <= 0) this._start(this._choose());

    this.wobblePhase = (this.wobblePhase + TAU * m.wobbleHz * dt) % TAU;
    const flutter = this.pattern === Pattern.BURST
      ? 1
      : 1 + p.wobble * (0.6 * Math.sin(this.wobblePhase) + 0.4 * Math.sin(2.37 * this.wobblePhase + 1.3));
    const cap = p.burstSpeed * this.burstScale;
    const target = Math.min(this.targetSpeed * flutter, cap) * this.dir;

    const diff = target - this.velocity;
    const step = Math.min(this.accel * dt, Math.abs(diff) * Math.min(1, m.ease * dt));
    this.velocity += Math.sign(diff) * step;
    this.travelSinceReverse += Math.abs(this.velocity) * dt;
    return this.velocity;
  }

  /**
   * The track bounced the duck off an arch end: it now travels the other way
   * at the same speed, and that becomes its intended direction. Counts as a
   * turn-around for the reversal cooldown, so it does not turn straight back.
   */
  reflect() {
    this.velocity = -this.velocity;
    if (this.velocity !== 0) this.dir = Math.sign(this.velocity);
    this.sinceReverse = 0;
    this.travelSinceReverse = 0;
  }

  /** True when a mid-track turn-around is allowed now (cooldown and coverage). */
  get canReverse() {
    return this.sinceReverse >= this.motion.reverseCooldownSec && this.travelSinceReverse >= this.minReverseTravel;
  }

  _choose() {
    const p = this.profile;
    const m = this.motion;
    if (this.pattern === Pattern.BURST) return Pattern.CRUISE; // a dash always settles
    const r = this.rng();
    let edge = p.burstChance;
    if (r < edge) return this.sinceBurst >= m.burstCooldownSec ? Pattern.BURST : Pattern.CRUISE;
    edge += p.reverseChance;
    if (r < edge) return this.canReverse ? Pattern.REVERSE : Pattern.CRUISE;
    edge += p.lullChance;
    if (r < edge) return this.pattern === Pattern.LULL ? Pattern.CRUISE : Pattern.LULL;
    return Pattern.CRUISE;
  }

  _start(pattern) {
    const p = this.profile;
    const m = this.motion;
    this.pattern = pattern;
    this.patternTime = 0;
    let duration = this._between(p.holdSec);
    switch (pattern) {
      case Pattern.LULL:
        this.targetSpeed = p.speed.min * (0.2 + 0.3 * this.rng());
        this.accel = p.accel;
        duration *= 0.6;
        break;
      case Pattern.BURST:
        this.targetSpeed = p.burstSpeed * this.burstScale;
        this.accel = p.burstAccel;
        this.sinceBurst = 0;
        this.timeLeft = this._between(m.burstSec);
        return; // bursts are short on purpose: skip the minimum hold
      case Pattern.REVERSE:
        this.dir = -this.dir;
        this.targetSpeed = this._between(p.speed);
        this.accel = p.turnAccel;
        this.sinceReverse = 0;
        this.travelSinceReverse = 0;
        break;
      default: // CRUISE
        this.targetSpeed = this._between(p.speed);
        this.accel = p.accel;
    }
    this.timeLeft = Math.max(m.minHoldSec, duration);
  }

  _between({ min, max }) {
    return min + (max - min) * this.rng();
  }
}
