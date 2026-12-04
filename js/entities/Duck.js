import { degToRad, radToDeg } from '../util/math.js';
import { drawDuck, drawHitShapes, DUCK_GRID, DUCK_HITBOX } from '../render/draw.js';
import { DuckMotion } from './DuckMotion.js';
import { profileAt } from '../systems/Difficulty.js';

/**
 * A duck riding a Track. Its position is an angle on the track's centerline,
 * and every move goes through Track.advance, so it can never leave the track:
 * the ring wraps round; an arch bounces it back at each end.
 *
 * How fast and which way it goes comes from DuckMotion (erratic but smooth
 * speed and direction changes), tuned by the difficulty level.
 *
 * The hitbox (hitShapes / containsPoint) is the visible duck's outline made of
 * simple shapes, placed and mirrored exactly as the duck is drawn. Pellets
 * (systems/Projectiles.js) collide with it; nothing else can score.
 */
export class Duck {
  /**
   * `level` is a difficulty level (see systems/Difficulty.js).
   * `rng` returns numbers in [0, 1); pass a seeded one for repeatable tests.
   */
  constructor(config, { level = config.difficulty.startLevel, rng = Math.random } = {}) {
    this.config = config;
    this.angleDeg = config.duck.startDeg;
    this.level = level;
    this.motion = new DuckMotion(config.motion, profileAt(config, level), rng);
    this.facing = 1; // 1 = faces right on screen, -1 = left
    this.speedScale = 1; // the current track's speed multiplier (set in update)
  }

  /** Changes the difficulty level; the movement adapts smoothly. */
  setLevel(level) {
    if (level === this.level) return;
    this.level = level;
    this.motion.setProfile(profileAt(this.config, level));
  }

  /** Signed speed along the track in px/s (+ = clockwise), as seen on screen. */
  get velocity() {
    return this.motion.velocity * this.speedScale;
  }

  /** `track` is a Track (js/geometry/Track.js). */
  update(dt, track) {
    // Snap onto this track first (covers switching modes on the menu).
    this.angleDeg = track.constrain(this.angleDeg);
    // Per-track tuning (the mode's `motion` in config): a speed multiplier and
    // its own coverage fraction. DuckMotion works in unscaled px/s, so its
    // coverage distance is divided by the same scale.
    const tune = track.motion ?? {};
    this.speedScale = tune.speedScale ?? 1;
    this.motion.burstScale = tune.burstScale ?? 1;
    // Coverage: no mid-track turn-around before most of the track is covered.
    const lengthPx = (track.spanDeg * Math.PI * track.trackRadius) / 180;
    const fraction = tune.reverseAfterTrackFraction ?? this.config.motion.reverseAfterTrackFraction ?? 0;
    this.motion.minReverseTravel = (lengthPx * fraction) / this.speedScale;

    const v = this.motion.update(dt) * this.speedScale;
    const dir = v >= 0 ? 1 : -1;
    const distPx = Math.abs(v) * dt;
    if (distPx > 0) {
      const next = track.advance(this.angleDeg, dir, radToDeg(distPx / track.trackRadius));
      this.angleDeg = next.deg;
      if (next.dir !== dir) this.motion.reflect(); // bounced off an arch end
    }

    // Face the way it is travelling on screen. Keep the last facing when it is
    // nearly stopped (mid turn-around) or moving straight up or down, so it
    // turns once, cleanly, instead of flickering.
    const vNow = this.velocity;
    if (Math.abs(vNow) > 8) {
      const dx = -Math.sin(degToRad(this.angleDeg)) * Math.sign(vNow);
      if (Math.abs(dx) > 0.05) this.facing = dx > 0 ? 1 : -1;
    }
  }

  position(track) {
    return track.pointAt(track.constrain(this.angleDeg));
  }

  /**
   * The hitbox in world coordinates: the DUCK_HITBOX shapes scaled to the
   * duck's size, mirrored to its facing and placed at its position, exactly as
   * drawDuck places the drawing. Shapes are axis-aligned (the duck stays upright).
   */
  hitShapes(track) {
    const { x, y } = this.position(track);
    return this.hitShapesAt(x, y);
  }

  /** The hitbox relative to the duck's center (as if it stood at 0, 0). */
  localHitShapes() {
    return this.hitShapesAt(0, 0);
  }

  /** The hitbox with the duck's center at (x, y), mirrored to its facing. */
  hitShapesAt(x, y) {
    const s = this.config.duck.size / DUCK_GRID;
    const f = this.facing;
    return DUCK_HITBOX.map((sh) => {
      switch (sh.type) {
        case 'ellipse':
          return { type: 'ellipse', x: x + sh.x * s * f, y: y + sh.y * s, rx: sh.rx * s, ry: sh.ry * s };
        case 'circle':
          return { type: 'circle', x: x + sh.x * s * f, y: y + sh.y * s, r: sh.r * s };
        default: { // rect: mirroring moves its left edge
          const left = f > 0 ? sh.x : -(sh.x + sh.w);
          return { type: 'rect', x: x + left * s, y: y + sh.y * s, w: sh.w * s, h: sh.h * s };
        }
      }
    });
  }

  /** True if world point (px, py) is on the duck. */
  containsPoint(px, py, track) {
    return this.hitShapes(track).some((sh) => shapeContains(sh, px, py));
  }

  render(ctx, track, alpha = 1) {
    const p = this.position(track);
    ctx.save();
    ctx.globalAlpha = alpha;
    drawDuck(ctx, p.x, p.y, this.config.duck.size, this.facing, this.config.colors);
    ctx.restore();
  }

  /** Debug aid: outlines the hitbox. */
  renderHitbox(ctx, track) {
    drawHitShapes(ctx, this.hitShapes(track), this.config.colors.accent);
  }
}

export function shapeContains(sh, px, py) {
  switch (sh.type) {
    case 'ellipse': {
      const dx = (px - sh.x) / sh.rx;
      const dy = (py - sh.y) / sh.ry;
      return dx * dx + dy * dy <= 1;
    }
    case 'circle':
      return (px - sh.x) ** 2 + (py - sh.y) ** 2 <= sh.r * sh.r;
    default:
      return px >= sh.x && px <= sh.x + sh.w && py >= sh.y && py <= sh.y + sh.h;
  }
}
