/**
 * The gun's magazine and its reload.
 *
 *   fire      takes one round. Refused (returns false) while the magazine is
 *             empty or a reload is running; nothing is spent then.
 *   reload    starts the reload: allowed ONLY when the magazine is empty
 *             (in every game mode); a request with rounds left is refused.
 *             While it runs, further reload requests are ignored: they never
 *             restart, extend or cancel it.
 *   update    advances a running reload; when it has run reloadSec, the
 *             magazine is refilled to capacity in that same step.
 *
 * Reserve: by default the gun has endless spare rounds. With `reserve` set (a
 * number of spare rounds, as in Precision mode), a reload only moves what the
 * reserve still holds into the magazine, and a reload is refused once the
 * reserve is empty.
 *
 * Rounds are only ever added at the END of the reload: cutting it short (there
 * is no way to, by design) could never leave a part-filled magazine.
 *
 * The reload's look is described by reloadSpinDeg below: the pointer winds
 * back, whips through a full turn, overshoots a touch and snaps home. It is a
 * pure function of progress (0..1), so the drawing never drifts from the timer.
 */
export class Weapon {
  /**
   * @param options { capacity (rounds), reloadSec, reserve? }
   *                reserve: spare rounds outside the magazine; null or
   *                omitted = unlimited.
   */
  constructor({ capacity, reloadSec, reserve = null }) {
    if (!(capacity >= 1)) throw new Error('Weapon capacity must be at least 1');
    if (!(reloadSec > 0)) throw new Error('Weapon reloadSec must be positive');
    if (reserve !== null && !(reserve >= 0)) throw new Error('Weapon reserve must be null or >= 0');
    this.capacity = capacity;
    this.reloadSec = reloadSec;
    this.reserve = reserve;
    this.ammo = capacity;
    this.reloadElapsed = 0;
    this.reloading = false;
  }

  get empty() {
    return this.ammo <= 0;
  }

  /** True when the reserve is limited (not endless). */
  get limited() {
    return this.reserve !== null;
  }

  /** Every round left: magazine plus reserve (Infinity when unlimited). */
  get roundsLeft() {
    return this.limited ? this.ammo + this.reserve : Infinity;
  }

  /** No rounds anywhere and nothing coming: the gun can never fire again. */
  get spent() {
    return this.limited && this.ammo === 0 && this.reserve === 0 && !this.reloading;
  }

  get canFire() {
    return !this.reloading && this.ammo > 0;
  }

  /** 0..1 through the current reload; 0 when not reloading. */
  get reloadProgress() {
    return this.reloading ? Math.min(this.reloadElapsed / this.reloadSec, 1) : 0;
  }

  /** The pointer's extra rotation right now, in degrees (0 when idle). */
  get spinDeg() {
    return this.reloading ? reloadSpinDeg(this.reloadProgress) : 0;
  }

  /** Spends one round. Returns true if a pellet should leave the gun. */
  fire() {
    if (!this.canFire) return false;
    this.ammo -= 1;
    return true;
  }

  /** True when a reload request would start one now: empty magazine, not already reloading, rounds in reserve. */
  get canReload() {
    return !this.reloading && this.ammo === 0 && !(this.limited && this.reserve === 0);
  }

  /**
   * Begins a reload. Returns true if one started (false if the magazine
   * still holds rounds, one was already running, or the reserve is empty).
   */
  reload() {
    if (!this.canReload) return false;
    this.reloading = true;
    this.reloadElapsed = 0;
    return true;
  }

  /** Advances the reload. Returns true on the step the magazine was refilled. */
  update(dt) {
    if (!this.reloading) return false;
    this.reloadElapsed += dt;
    if (this.reloadElapsed < this.reloadSec) return false;
    this.reloading = false;
    this.reloadElapsed = 0;
    const wanted = this.capacity - this.ammo;
    const taken = this.limited ? Math.min(wanted, this.reserve) : wanted;
    this.ammo += taken;
    if (this.limited) this.reserve -= taken;
    return true;
  }
}

// Shape of the reload spin, as fractions of the reload's progress.
const WIND_END = 0.14;  // wind-back: a short cock against the turn
const WIND_DEG = -24;
const SPIN_END = 0.8;   // the whip: through a full turn and a little past
const OVERSHOOT_DEG = 14;

/**
 * Extra rotation (degrees, clockwise) of the pointer at reload progress p (0..1).
 *
 *   0    → 0.14  winds back to -24° (eases out: a quick, readable cock)
 *   0.14 → 0.8   whips forward to 374° (ease in-out, so the middle is a blur)
 *   0.8  → 1     settles from 374° back to exactly 360° (eases out: the snap)
 *
 * Continuous, starts at 0 and ends at exactly 360°, which is the same
 * direction as 0°, so the pointer lands back on its aim with no jump.
 */
export function reloadSpinDeg(p) {
  if (p <= 0) return 0;
  if (p >= 1) return 360;
  if (p < WIND_END) return WIND_DEG * easeOutCubic(p / WIND_END);
  if (p < SPIN_END) {
    const t = (p - WIND_END) / (SPIN_END - WIND_END);
    return WIND_DEG + (360 + OVERSHOOT_DEG - WIND_DEG) * easeInOutCubic(t);
  }
  const t = (p - SPIN_END) / (1 - SPIN_END);
  return 360 + OVERSHOOT_DEG * (1 - easeOutCubic(t));
}

const easeOutCubic = (t) => 1 - (1 - t) ** 3;
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
