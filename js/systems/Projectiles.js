/**
 * Pellets fired from the central gun.
 *
 * A pellet is launched from the gun's muzzle (the pointer's tip) and flies in a
 * straight line, in the direction the pointer faced when it was fired, at a
 * fixed speed. It is removed when it hits the duck or leaves the playable area.
 *
 * Scoring rule: the ONLY way to score is a pellet's body physically touching
 * the duck's hitbox. Nothing here looks at where the gun is pointing, how close
 * the aim is to the duck, or when the player clicked.
 *
 * Collision is swept, so a fast pellet cannot skip through the duck between two
 * steps. Both the pellet and the duck move during a step; the test runs in the
 * duck's own frame, where the duck stands still and the pellet moves by the
 * difference of the two motions. That relative path is sampled at intervals
 * no longer than half the pellet's radius, and at each sample the pellet (a
 * circle) is tested against every hitbox shape. The first sample that touches
 * is the hit.
 *
 * The duck can turn around during a step, which mirrors its hitbox. The
 * first half of the step is tested against the outline it had at the start
 * (`fromShapes`, what was on screen), the second half against its new one,
 * so a pellet reaching the duck the player saw is never missed and a pellet
 * is never scored against an outline that was not there.
 *
 * Each pellet can hit at most once: on contact it is marked spent in the same
 * step, removed from the list, and never tested again.
 */
export class Projectiles {
  /**
   * @param options  { speed (px/s), radius (px), bounds: { x, y, w, h } }
   *                 bounds is the playable area; a pellet that is fully
   *                 outside it is removed.
   */
  constructor({ speed, radius, bounds }) {
    this.speed = speed;
    this.radius = radius;
    this.bounds = bounds;
    this.list = [];
    this._nextId = 1;
    this.lastMisses = 0; // pellets that left the playable area during the last update()
  }

  get count() {
    return this.list.length;
  }

  /** Launches a pellet from `origin` toward `angle` (radians, canvas convention). */
  fire(origin, angle) {
    const p = {
      id: this._nextId++,
      x: origin.x,
      y: origin.y,
      vx: Math.cos(angle) * this.speed,
      vy: Math.sin(angle) * this.speed,
      age: 0,
      spent: false,
    };
    this.list.push(p);
    return p;
  }

  /**
   * Moves every pellet one step and tests it against the duck.
   *
   * @param dt         seconds
   * @param target     the duck this step, or null:
   *                   { from: {x, y}, to: {x, y}, shapes, fromShapes? }
   *                   `from` and `to` are the duck's center before and after
   *                   its own update this step; `shapes` its hitbox relative
   *                   to its center (Duck.localHitShapes()) after the update,
   *                   `fromShapes` before it (defaults to `shapes`).
   * @returns          the hits this step: [{ id, x, y, t }]: the pellet's center
   *                   at first contact, and t, the fraction of the step (0..1)
   *                   at which it happened (the duck was then at from→to by t).
   *                   Each pellet appears at most once, ever.
   */
  update(dt, target) {
    const hits = [];
    this.lastMisses = 0;
    for (const p of this.list) {
      if (p.spent) continue;
      const x0 = p.x;
      const y0 = p.y;
      const x1 = x0 + p.vx * dt;
      const y1 = y0 + p.vy * dt;

      const t = target ? this._sweep(x0, y0, x1, y1, target) : null;
      if (t !== null) {
        p.x = x0 + (x1 - x0) * t;
        p.y = y0 + (y1 - y0) * t;
        p.spent = true; // one pellet, one hit: it is gone before anything else can test it
        hits.push({ id: p.id, x: p.x, y: p.y, t, vx: p.vx, vy: p.vy });
        continue;
      }
      p.x = x1;
      p.y = y1;
      p.age += dt;
      if (this._outside(p)) {
        p.spent = true;
        this.lastMisses += 1; // flew off without touching the duck: a miss
      }
    }
    this.list = this.list.filter((p) => !p.spent);
    return hits;
  }

  /**
   * Earliest fraction t in [0, 1] of this step at which the pellet touches
   * the duck, or null for no contact. Works in the duck's frame.
   */
  _sweep(x0, y0, x1, y1, { from, to, shapes, fromShapes = shapes }) {
    const sx = x0 - from.x; // pellet relative to the duck, start of step
    const sy = y0 - from.y;
    const ex = x1 - to.x;   // and at the end of the step
    const ey = y1 - to.y;
    const len = Math.hypot(ex - sx, ey - sy);
    const n = Math.max(1, Math.ceil(len / (this.radius * 0.5)));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const px = sx + (ex - sx) * t;
      const py = sy + (ey - sy) * t;
      for (const sh of t < 0.5 ? fromShapes : shapes) {
        if (circleTouchesShape(px, py, this.radius, sh)) return t;
      }
    }
    return null;
  }

  _outside(p) {
    const b = this.bounds;
    const r = this.radius;
    return p.x < b.x - r || p.y < b.y - r || p.x > b.x + b.w + r || p.y > b.y + b.h + r;
  }

  clear() {
    this.list = [];
  }
}

/** True if a circle (cx, cy, r) overlaps a hitbox shape (ellipse, circle or rect). */
export function circleTouchesShape(cx, cy, r, sh) {
  switch (sh.type) {
    case 'circle':
      return (cx - sh.x) ** 2 + (cy - sh.y) ** 2 <= (sh.r + r) ** 2;
    case 'ellipse': {
      const dx = cx - sh.x;
      const dy = cy - sh.y;
      if ((dx / sh.rx) ** 2 + (dy / sh.ry) ** 2 <= 1) return true; // center inside
      const q = closestOnEllipse(dx, dy, sh.rx, sh.ry);
      return (dx - q.x) ** 2 + (dy - q.y) ** 2 <= r * r;
    }
    default: { // axis-aligned rect
      const qx = Math.min(Math.max(cx, sh.x), sh.x + sh.w);
      const qy = Math.min(Math.max(cy, sh.y), sh.y + sh.h);
      return (cx - qx) ** 2 + (cy - qy) ** 2 <= r * r;
    }
  }
}

/**
 * Closest point on the ellipse x²/a² + y²/b² = 1 to (px, py), for a point
 * outside it. Iterative (converges to well under 0.01 px in 4 rounds for
 * duck-sized ellipses).
 */
export function closestOnEllipse(px, py, a, b) {
  const ax = Math.abs(px);
  const ay = Math.abs(py);
  let tx = Math.SQRT1_2;
  let ty = Math.SQRT1_2;
  for (let i = 0; i < 4; i++) {
    const x = a * tx;
    const y = b * ty;
    const ex = ((a * a - b * b) * tx ** 3) / a; // center of curvature
    const ey = ((b * b - a * a) * ty ** 3) / b;
    const rx = x - ex;
    const ry = y - ey;
    const qx = ax - ex;
    const qy = ay - ey;
    const r = Math.hypot(rx, ry);
    const q = Math.hypot(qx, qy) || 1e-12;
    tx = Math.min(1, Math.max(0, ((qx * r) / q + ex) / a));
    ty = Math.min(1, Math.max(0, ((qy * r) / q + ey) / b));
    const t = Math.hypot(tx, ty) || 1;
    tx /= t;
    ty /= t;
  }
  return { x: Math.sign(px) * a * tx, y: Math.sign(py) * b * ty };
}
