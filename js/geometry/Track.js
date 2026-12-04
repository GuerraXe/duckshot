import { degToRad, pointOnCircle } from '../util/math.js';

/**
 * The geometry of a track: a circular centerline (center, radius) covering the
 * angles arcStartDeg..arcEndDeg, drawn as a lane trackWidth wide.
 *
 *   closed (span = 360°)  Full Circle: a ring; positions wrap around.
 *   open   (span < 360°)  Half-Shell: an arch; positions stop at both ends.
 *
 * Angles are degrees, canvas convention (0° right, clockwise, 270° up). For an
 * open track a position is kept literally inside [arcStartDeg, arcEndDeg], so
 * the ends are exact values and nothing can drift past them.
 *
 * The lane is every point within trackWidth/2 of the centerline: for an arch,
 * that is the two concentric arcs joined by semicircular end caps, which is
 * exactly what drawTrack draws. bounds() and centering use the same definition.
 *
 * A Track carries the same field names as a mode entry in config
 * (center, trackRadius, trackWidth, arcStartDeg, arcEndDeg), so drawing
 * helpers accept either. It also keeps the mode's optional `motion` tuning
 * (per-track adjustments to the duck's movement, read by Duck), or {} if none.
 */
export class Track {
  constructor({ trackRadius, trackWidth, arcStartDeg, arcEndDeg, motion = {} }, center) {
    if (!(trackRadius > 0)) throw new Error('trackRadius must be positive');
    if (!(trackWidth >= 0 && trackWidth / 2 < trackRadius)) throw new Error('trackWidth must be under 2 × trackRadius');
    const span = arcEndDeg - arcStartDeg;
    if (!(span > 0 && span <= 360)) throw new Error('arc span must be in (0, 360] degrees');
    this.trackRadius = trackRadius;
    this.trackWidth = trackWidth;
    this.arcStartDeg = arcStartDeg;
    this.arcEndDeg = arcEndDeg;
    this.center = Object.freeze({ x: center.x, y: center.y });
    this.motion = Object.freeze({ ...motion });
    Object.freeze(this);
  }

  /**
   * The shape placed so that its bounding box (lane edges and end caps
   * included) is centered on `at`, by default the middle of a width × height area.
   */
  static centeredIn(shape, width, height, at = { x: width / 2, y: height / 2 }) {
    const box = new Track(shape, { x: 0, y: 0 }).bounds();
    return new Track(shape, {
      x: at.x - (box.minX + box.maxX) / 2,
      y: at.y - (box.minY + box.maxY) / 2,
    });
  }

  get closed() { return this.spanDeg >= 360; }
  get spanDeg() { return this.arcEndDeg - this.arcStartDeg; }

  /** Point on the centerline at `deg`. */
  pointAt(deg) {
    return pointOnCircle(this.center.x, this.center.y, this.trackRadius, degToRad(deg));
  }

  /** True if the centerline passes through angle `deg` (any whole turn of it). */
  contains(deg) {
    if (this.closed) return true;
    return this.arcStartDeg + mod(deg - this.arcStartDeg, 360) <= this.arcEndDeg;
  }

  /**
   * The nearest position on the track to angle `deg`. Ring: the same angle
   * wrapped into [arcStartDeg, arcStartDeg + 360). Arch: the equivalent angle
   * inside the arch, or the closer end if `deg` falls in the gap.
   */
  constrain(deg) {
    const { arcStartDeg: a, arcEndDeg: b } = this;
    if (this.closed) return a + mod(deg - a, 360);
    const x = a + mod(deg - a, 360); // in [a, a + 360)
    if (x <= b) return x;
    // In the gap (b, a + 360): snap to whichever end is closer around the circle.
    return x - b <= a + 360 - x ? b : a;
  }

  /**
   * Moves `distDeg` (≥ 0) along the track from `deg`, heading `dir`
   * (+1 = increasing angle, clockwise on screen; -1 = counter-clockwise).
   * Ring: wraps. Arch: reflects off each end, so the full distance is always
   * travelled and the ends themselves are reached exactly. Returns { deg, dir }.
   */
  advance(deg, dir, distDeg) {
    const { arcStartDeg: a, arcEndDeg: b } = this;
    if (this.closed) return { deg: a + mod(deg + dir * distDeg - a, 360), dir };

    // Unfold the back-and-forth path into a loop of length 2L:
    // s in [0, L) runs a→b, s in [L, 2L) runs b→a.
    const L = b - a;
    const p = this.constrain(deg) - a;
    const s = mod((dir > 0 ? p : 2 * L - p) + distDeg, 2 * L);
    return s < L ? { deg: a + s, dir: 1 } : { deg: b - (s - L), dir: -1 };
  }

  /**
   * Axis-aligned bounding box of the lane: the centerline arc's box, grown by
   * half the lane width (exact, because the lane is the arc thickened by a disc).
   */
  bounds() {
    const { center: c, trackRadius: r, trackWidth: w, arcStartDeg: a, arcEndDeg: b } = this;
    const half = w / 2;
    if (this.closed) {
      return { minX: c.x - r - half, maxX: c.x + r + half, minY: c.y - r - half, maxY: c.y + r + half };
    }
    const angles = [a, b];
    for (let k = Math.ceil(a / 90) * 90; k <= b; k += 90) angles.push(k); // axis extremes inside the arch
    const xs = [];
    const ys = [];
    for (const deg of angles) {
      const p = this.pointAt(deg);
      xs.push(p.x);
      ys.push(p.y);
    }
    return {
      minX: Math.min(...xs) - half, maxX: Math.max(...xs) + half,
      minY: Math.min(...ys) - half, maxY: Math.max(...ys) + half,
    };
  }
}

/** Remainder with the sign of the divisor: mod(-30, 360) = 330. */
function mod(n, m) {
  return ((n % m) + m) % m;
}
