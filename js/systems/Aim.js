/**
 * The central gun's aim. The gun's pivot is fixed at the track's center
 * forever; only its direction changes. Mode-independent: everything it needs
 * comes from the Track.
 *
 *   closed track (Full Circle)  any direction; turns the shortest way round.
 *   open track   (Half-Shell)   limited to the track's own arc, so it reaches
 *                               every point of the arch, both ends included,
 *                               and never turns "through" the gap below.
 *
 * Angles are degrees in canvas convention (0° right, clockwise, 270° up), the
 * same as Track. `deg` is the angle the pointer is drawn at; `targetDeg` is the
 * angle of the mouse (constrained to the track's arc).
 *
 * Movement is frame-rate-independent exponential smoothing: each step covers a
 * fixed fraction of the remaining gap, so the gun glides on a quick flick but
 * lands exactly on the mouse's direction, with no overshoot and no lag once
 * the mouse is still.
 */
export class Aim {
  /**
   * @param track     the mode's Track (state.track)
   * @param options   { smoothingSec, deadZone, gapHysteresisDeg, homeDeg }
   */
  constructor(track, { smoothingSec = 0.035, deadZone = 8, gapHysteresisDeg = 12, homeDeg = 270 } = {}) {
    this.track = track;
    this.smoothingSec = smoothingSec;
    this.deadZone = deadZone;
    this.gapHysteresisDeg = gapHysteresisDeg;
    this.deg = track.constrain(homeDeg);
    this.targetDeg = this.deg;
  }

  /** The fixed pivot: always the track's exact center. */
  get pivot() {
    return this.track.center;
  }

  get radians() {
    return (this.deg * Math.PI) / 180;
  }

  /**
   * Direction (degrees) from the pivot toward `point`, constrained to the
   * track's arc, or null if the point is too close to the pivot to define a
   * direction (the gun then holds its aim instead of spinning wildly).
   */
  targetFor(point) {
    const dx = point.x - this.pivot.x;
    const dy = point.y - this.pivot.y;
    if (Math.hypot(dx, dy) < this.deadZone) return null;
    const raw = (Math.atan2(dy, dx) * 180) / Math.PI;
    const t = this.track;
    if (t.closed || t.contains(raw)) return t.constrain(raw);

    // Below an open arch (in its gap): point at the nearer end. Near the
    // middle of the gap, where both ends are about equally near, keep the end
    // the gun is already on, so a mouse resting straight below the pivot
    // does not make the gun flip from side to side.
    const a = t.arcStartDeg;
    const b = t.arcEndDeg;
    const x = a + mod(raw - a, 360); // in (b, a + 360)
    const toEnd = x - b;             // degrees past the end
    const toStart = a + 360 - x;     // degrees before the start
    if (Math.abs(toEnd - toStart) < this.gapHysteresisDeg) {
      return this.deg - a < b - this.deg ? a : b;
    }
    return toEnd < toStart ? b : a;
  }

  /** Points the gun at `point` immediately (no smoothing). */
  snapTo(point) {
    const target = this.targetFor(point);
    if (target !== null) this.deg = this.targetDeg = target;
  }

  /**
   * Turns the gun by keyboard: `dir` -1 = counter-clockwise (left),
   * +1 = clockwise (right), at `degPerSec`. Applied directly (no smoothing:
   * a steady key turn is already smooth). A ring turns forever; an arch stops
   * exactly at its ends.
   */
  turn(dt, dir, degPerSec) {
    const t = this.track;
    let next = this.deg + dir * degPerSec * dt;
    next = t.closed ? t.constrain(next) : Math.min(t.arcEndDeg, Math.max(t.arcStartDeg, next));
    this.deg = this.targetDeg = next;
  }

  /**
   * Advances the aim one step toward `point` (logical canvas coordinates).
   * `point` null: no new target, the gun settles where it was heading.
   */
  update(dt, point) {
    const target = point ? this.targetFor(point) : null;
    if (target !== null) this.targetDeg = target;

    const t = this.track;
    // Shortest way round on a ring; straight across the arch otherwise.
    const diff = t.closed ? wrapDeg(this.targetDeg - this.deg) : this.targetDeg - this.deg;
    const k = this.smoothingSec > 0 ? 1 - Math.exp(-dt / this.smoothingSec) : 1;
    let next = Math.abs(diff) < 0.01 ? this.targetDeg : this.deg + diff * k;
    if (t.closed) next = t.constrain(next);
    this.deg = next;
  }
}

/** Remainder with the sign of the divisor. */
function mod(n, m) {
  return ((n % m) + m) % m;
}

/** Wraps degrees into (-180, 180]. */
function wrapDeg(d) {
  const w = mod(d + 180, 360) - 180;
  return w === -180 ? 180 : w;
}
