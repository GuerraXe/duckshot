/**
 * Short-lived visual feedback on the play screen: everything here is
 * decoration and never affects the game.
 *
 *   hit     a ring opening at the impact point, a few sparks thrown on along
 *           the pellet's path, a hit marker (four short ticks) and a small
 *           "+N" rising from the duck
 *   muzzle  a brief bloom at the gun's tip when a pellet leaves
 *
 * The amounts are kept low on purpose (config.fx): one accent color, thin
 * lines, a few particles, nothing lasting longer than ~0.6 s. Particles live
 * in fixed-size pools that are reused, so a long session allocates nothing
 * per shot and the cost per frame is bounded.
 */
export class Effects {
  constructor(fx, font) {
    this.fx = fx;
    this.font = font;
    this.sparks = new Pool(fx.maxSparks);
    this.rings = new Pool(8);
    this.markers = new Pool(8);
    this.popups = new Pool(8);
    this.muzzles = new Pool(4);
  }

  /**
   * A pellet touched the duck at (x, y), travelling along (vx, vy).
   * `points` is what the hit scored; `streak` the hits in a row.
   */
  hit(x, y, { vx = 0, vy = -1, points = 1, streak = 1 } = {}) {
    const { fx } = this;
    this.rings.spawn((r) => { r.x = x; r.y = y; r.age = 0; r.life = fx.ringSec; });
    this.markers.spawn((m) => { m.x = x; m.y = y; m.age = 0; m.life = fx.markerSec; m.strong = streak > 1; });
    this.popups.spawn((p) => {
      p.x = x; p.y = y - 18; p.age = 0; p.life = fx.popupSec; p.text = `+${points}`; p.strong = points > 1;
    });
    // Sparks: a narrow fan carrying on in the pellet's direction.
    const heading = Math.atan2(vy, vx);
    for (let i = 0; i < fx.sparksPerHit; i++) {
      this.sparks.spawn((s) => {
        const a = heading + (Math.random() - 0.5) * fx.sparkSpread;
        const v = fx.sparkSpeed * (0.55 + Math.random() * 0.45);
        s.x = x; s.y = y; s.vx = Math.cos(a) * v; s.vy = Math.sin(a) * v;
        s.age = 0; s.life = fx.sparkSec * (0.7 + Math.random() * 0.3);
        s.accent = i % 2 === 0;
      });
    }
  }

  /** A pellet left the muzzle at (x, y) facing `angle`. */
  muzzle(x, y, angle) {
    this.muzzles.spawn((m) => { m.x = x; m.y = y; m.angle = angle; m.age = 0; m.life = this.fx.muzzleSec; });
  }

  clear() {
    for (const pool of this._pools()) pool.clear();
  }

  /** Live effects, all kinds (tests, debugging). */
  get count() {
    return this._pools().reduce((n, p) => n + p.size, 0);
  }

  update(dt) {
    const drag = Math.exp(-this.fx.sparkDrag * dt);
    this.sparks.update(dt, (s) => {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= drag;
      s.vy *= drag;
    });
    for (const pool of [this.rings, this.markers, this.popups, this.muzzles]) pool.update(dt);
  }

  render(ctx, colors) {
    if (this.count === 0) return;
    ctx.save();
    ctx.lineCap = 'round';

    // Muzzle bloom: a small disc that shrinks away, plus a short streak.
    this.muzzles.forEach((m) => {
      const t = m.age / m.life;
      ctx.globalAlpha = (1 - t) * 0.9;
      ctx.fillStyle = colors.pellet;
      ctx.beginPath();
      ctx.arc(m.x, m.y, 7 * (1 - t) + 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = colors.accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(m.x, m.y);
      ctx.lineTo(m.x + Math.cos(m.angle) * 16 * (1 - t), m.y + Math.sin(m.angle) * 16 * (1 - t));
      ctx.stroke();
    });

    // Ring opening at the impact point (eased out).
    this.rings.forEach((r) => {
      const t = r.age / r.life;
      const e = 1 - (1 - t) * (1 - t);
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = colors.hitFlash;
      ctx.lineWidth = 2.5 * (1 - t) + 0.5;
      ctx.beginPath();
      ctx.arc(r.x, r.y, 6 + 26 * e, 0, Math.PI * 2);
      ctx.stroke();
    });

    // Sparks: short streaks along their motion.
    this.sparks.forEach((s) => {
      const t = s.age / s.life;
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = s.accent ? colors.accent : colors.pellet;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - s.vx * 0.022, s.y - s.vy * 0.022);
      ctx.stroke();
    });

    // Hit marker: four diagonal ticks that snap out, then fade.
    this.markers.forEach((m) => {
      const t = m.age / m.life;
      const pop = t < 0.25 ? t / 0.25 : 1;
      const inner = 9 + 5 * pop;
      const outer = inner + 8;
      ctx.globalAlpha = t < 0.5 ? 1 : 1 - (t - 0.5) / 0.5;
      ctx.strokeStyle = m.strong ? colors.accent : colors.text;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let k = 0; k < 4; k++) {
        const a = Math.PI / 4 + k * (Math.PI / 2);
        const c = Math.cos(a);
        const s = Math.sin(a);
        ctx.moveTo(m.x + c * inner, m.y + s * inner);
        ctx.lineTo(m.x + c * outer, m.y + s * outer);
      }
      ctx.stroke();
    });

    // "+N" rising and fading.
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    this.popups.forEach((p) => {
      const t = p.age / p.life;
      const rise = 1 - (1 - t) * (1 - t);
      ctx.globalAlpha = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
      ctx.fillStyle = p.strong ? colors.accent : colors.text;
      ctx.font = `bold ${p.strong ? 22 : 18}px ${this.font}`;
      ctx.fillText(p.text, p.x, p.y - 28 * rise);
    });

    ctx.restore();
  }

  _pools() {
    return [this.sparks, this.rings, this.markers, this.popups, this.muzzles];
  }
}

/**
 * A fixed-capacity pool of plain objects. Live items are the first `size`
 * slots; a dead item swaps with the last live one. When full, the oldest
 * live slot is recycled, so the newest effect always shows.
 */
class Pool {
  constructor(capacity) {
    this.items = Array.from({ length: capacity }, () => ({ age: 0, life: 1 }));
    this.size = 0;
    this._next = 0; // slot to recycle when full
  }

  spawn(init) {
    let item;
    if (this.size < this.items.length) {
      item = this.items[this.size++];
    } else {
      item = this.items[this._next];
      this._next = (this._next + 1) % this.items.length;
    }
    init(item);
    return item;
  }

  update(dt, step) {
    for (let i = 0; i < this.size;) {
      const item = this.items[i];
      item.age += dt;
      if (item.age >= item.life) {
        const last = this.size - 1;
        this.items[i] = this.items[last];
        this.items[last] = item;
        this.size = last;
        continue;
      }
      step?.(item);
      i++;
    }
  }

  forEach(fn) {
    for (let i = 0; i < this.size; i++) fn(this.items[i]);
  }

  clear() {
    this.size = 0;
  }
}
