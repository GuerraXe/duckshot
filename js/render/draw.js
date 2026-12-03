/**
 * Stateless drawing helpers shared by screens. Each takes the 2D context and
 * draws in logical coordinates; none of them change state outside save/restore.
 *
 * These helpers define DUCKSHOT's look: a quiet lane for the track, a white
 * duck, and a teardrop gun sight. Colors and sizes come from config.
 */
import { degToRad, pointOnCircle } from '../util/math.js';

/**
 * Text. `tracking` adds letter spacing in pixels (where the browser supports
 * ctx.letterSpacing) and keeps centered/right-aligned text where it belongs.
 */
export function drawText(ctx, config, text, x, y, opts = {}) {
  const {
    size = 24,
    weight = 'normal',
    color = config.colors.text,
    align = 'center',
    baseline = 'middle',
    tracking = 0,
    scale = 1, // grows the text about (x, y): HUD numbers pop with it
  } = opts;
  ctx.save();
  if (scale !== 1) {
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.translate(-x, -y);
  }
  ctx.font = `${weight} ${size}px ${config.fonts.family}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  let drawX = x;
  if (tracking && 'letterSpacing' in ctx) {
    ctx.letterSpacing = `${tracking}px`;
    // Spacing is also added after the last letter; shift to compensate.
    if (align === 'center') drawX += tracking / 2;
    else if (align === 'right' || align === 'end') drawX += tracking;
  }
  ctx.fillText(text, drawX, y);
  ctx.restore();
}

/** Width of `text` as drawText would draw it. */
export function measureText(ctx, config, text, { size = 24, weight = 'normal', tracking = 0 } = {}) {
  ctx.save();
  ctx.font = `${weight} ${size}px ${config.fonts.family}`;
  if (tracking && 'letterSpacing' in ctx) ctx.letterSpacing = `${tracking}px`;
  const w = ctx.measureText(text).width - (tracking && 'letterSpacing' in ctx ? tracking : 0);
  ctx.restore();
  return w;
}

/**
 * The track: a lane with two hairline edges and a faint fill. A full ring for
 * Full Circle; a horseshoe with rounded ends for Half-Shell.
 */
export function drawTrack(ctx, mode, colors, alpha = 1) {
  const { center, trackRadius: r, trackWidth: w, arcStartDeg, arcEndDeg } = mode;
  const full = arcEndDeg - arcStartDeg >= 360;
  const a0 = degToRad(arcStartDeg);
  const a1 = degToRad(arcEndDeg);
  const outer = r + w / 2;
  const inner = r - w / 2;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  if (full) {
    ctx.arc(center.x, center.y, outer, 0, Math.PI * 2);
    ctx.moveTo(center.x + inner, center.y);
    ctx.arc(center.x, center.y, inner, 0, Math.PI * 2, true);
  } else {
    const end = pointOnCircle(center.x, center.y, r, a1);
    const start = pointOnCircle(center.x, center.y, r, a0);
    ctx.arc(center.x, center.y, outer, a0, a1);
    ctx.arc(end.x, end.y, w / 2, a1, a1 + Math.PI); // rounded far end
    ctx.arc(center.x, center.y, inner, a1, a0, true);
    ctx.arc(start.x, start.y, w / 2, a0 + Math.PI, a0 + Math.PI * 2); // rounded near end
    ctx.closePath();
  }
  ctx.fillStyle = colors.trackFill;
  ctx.fill('evenodd');
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = colors.trackEdge;
  ctx.stroke();
  ctx.restore();
}

/**
 * The aiming pointer: a teardrop gun sight. The round back pivots on (x, y);
 * the pointed tip faces `angle` (radians, canvas convention) and shows where
 * the shot goes. The back holds a small reticle (the pivot); a barrel line runs
 * from it to the muzzle, and the tip carries the accent.
 *
 * `opts.reticle` (default true) draws the ring, dot and barrel; `opts.glow` the halo.
 */
export function drawPointer(ctx, x, y, angle, size, colors, opts = {}) {
  const { backRadius: R, tipLength: L } = size;
  const { reticle = true, glow = true, lineWidth = 3 } = opts;
  // Where straight lines from the tip touch the round back.
  const t = Math.acos(R / L);
  const tx = R * Math.cos(t);
  const ty = R * Math.sin(t);

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  ctx.beginPath();
  ctx.moveTo(L, 0);
  ctx.lineTo(tx, -ty);
  ctx.arc(0, 0, R, -t, t, true);
  ctx.closePath();
  ctx.fillStyle = colors.pointerFill;
  ctx.fill();
  if (glow) {
    ctx.shadowColor = colors.pointerGlow;
    ctx.shadowBlur = 14;
  }
  ctx.lineJoin = 'miter';
  ctx.miterLimit = 12;
  ctx.lineWidth = lineWidth;
  ctx.strokeStyle = colors.pointer;
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Accent tip: a filled sliver at the point.
  const k = 0.32; // fraction of the tip taken by the accent
  const bx = L - (L - tx) * k;
  const by = ty * k;
  ctx.beginPath();
  ctx.moveTo(L, 0);
  ctx.lineTo(bx, -by);
  ctx.lineTo(bx, by);
  ctx.closePath();
  ctx.fillStyle = colors.accent;
  ctx.fill();

  if (reticle) {
    // Barrel: from the reticle ring to just short of the accent muzzle.
    ctx.beginPath();
    ctx.moveTo(R * 0.42 + 4, 0);
    ctx.lineTo(bx - 5, 0);
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.strokeStyle = colors.pointer;
    ctx.globalAlpha = 0.55;
    ctx.stroke();
    ctx.globalAlpha = 1;

    ctx.beginPath();
    ctx.arc(0, 0, R * 0.42, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = colors.pointer;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = colors.pointer;
    ctx.fill();
  }
  ctx.restore();
}

/** Fine dotted line from the pointer's tip out to the inner edge of the track. */
export function drawAimLine(ctx, mode, angle, gunConfig, colors) {
  const { center, trackRadius, trackWidth } = mode;
  const from = pointOnCircle(center.x, center.y, gunConfig.tipLength + 14, angle);
  const to = pointOnCircle(center.x, center.y, trackRadius - trackWidth / 2 - 10, angle);

  ctx.save();
  ctx.setLineDash([2, 10]);
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  ctx.strokeStyle = colors.aimLine;
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x, to.y);
  ctx.stroke();
  ctx.restore();
}

/**
 * The duck's shape on its 50-unit drawing grid (facing right, origin at the
 * middle of the body, y down). drawDuck draws these; the hitbox below is
 * measured against them by the tests, so edit the two together.
 */
export const DUCK_GRID = 50;
export const DUCK_SHAPE = Object.freeze({
  // Body with a lifted tail: a start point, then quadratic curves [cx, cy, x, y].
  body: Object.freeze({
    start: [-25, -9], // tail tip
    curves: Object.freeze([
      [-18, -4, -10, -3], // top of tail into back
      [6, -6, 14, -1],    // back to chest
      [24, 6, 15, 12],    // chest
      [0, 17, -14, 12],   // belly
      [-24, 7, -25, -9],  // back up to tail
    ]),
  }),
  neck: Object.freeze({ x: 6, y: -14, w: 9, h: 12 }),
  head: Object.freeze({ x: 11, y: -16, r: 8.5 }),
  beak: Object.freeze({
    start: [17.5, -18.5],
    curves: Object.freeze([[25, -18, 28, -14.5], [23, -12.5, 17.5, -13]]),
  }),
});

/**
 * The duck's hitbox, on the same grid as DUCK_SHAPE: a few simple shapes that
 * hug the visible duck (body, chest, tail, neck, head, beak). Only the last sliver
 * of the tail tip and of the beak tip fall outside; nothing outside the
 * drawing is inside. Duck.hitShapes scales, mirrors and places it.
 */
export const DUCK_HITBOX = Object.freeze([
  Object.freeze({ type: 'ellipse', x: -3, y: 3.5, rx: 22, ry: 10.5 }), // body
  Object.freeze({ type: 'circle', x: 11, y: 6.5, r: 7 }),              // round of the chest
  Object.freeze({ type: 'circle', x: -20, y: -3.5, r: 5.5 }),          // lifted tail
  Object.freeze({ type: 'rect', x: 6, y: -10, w: 9, h: 8 }),           // neck
  Object.freeze({ type: 'circle', x: 11, y: -16, r: 8.5 }),            // head
  Object.freeze({ type: 'rect', x: 17, y: -18.5, w: 9, h: 5.5 }),      // beak
]);

/**
 * The duck: a white side-view silhouette, upright on screen, facing right
 * (facing = 1) or left (-1). (x, y) is the middle of its body; `size` its length.
 */
export function drawDuck(ctx, x, y, size, facing, colors) {
  const s = size / DUCK_GRID;
  const { body, neck, head, beak } = DUCK_SHAPE;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s * facing, s);

  ctx.fillStyle = colors.duck;
  ctx.beginPath();
  tracePath(ctx, body);
  ctx.fill();
  ctx.fillRect(neck.x, neck.y, neck.w, neck.h);
  ctx.beginPath();
  ctx.arc(head.x, head.y, head.r, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  tracePath(ctx, beak);
  ctx.closePath();
  ctx.fillStyle = colors.duckBeak;
  ctx.fill();

  // Eye.
  ctx.beginPath();
  ctx.arc(13, -18, 1.8, 0, Math.PI * 2);
  ctx.fillStyle = colors.duckEye;
  ctx.fill();

  // Wing: one quiet line.
  ctx.beginPath();
  ctx.moveTo(-12, 1);
  ctx.quadraticCurveTo(-2, 9, 8, 2);
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.strokeStyle = colors.duckDetail;
  ctx.stroke();

  ctx.restore();
}

function tracePath(ctx, { start, curves }) {
  ctx.moveTo(start[0], start[1]);
  for (const [cx, cy, px, py] of curves) ctx.quadraticCurveTo(cx, cy, px, py);
}

/** Outlines hitbox shapes (world coordinates, as Duck.hitShapes returns them). Debug aid. */
export function drawHitShapes(ctx, shapes, color) {
  ctx.save();
  ctx.lineWidth = 1;
  ctx.strokeStyle = color;
  for (const sh of shapes) {
    ctx.beginPath();
    if (sh.type === 'ellipse') ctx.ellipse(sh.x, sh.y, sh.rx, sh.ry, 0, 0, Math.PI * 2);
    else if (sh.type === 'circle') ctx.arc(sh.x, sh.y, sh.r, 0, Math.PI * 2);
    else ctx.rect(sh.x, sh.y, sh.w, sh.h);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * A pellet: a small solid dot with a short faint streak behind it, pointing
 * back along its flight. `trail` is the streak length in px (0 = none).
 */
export function drawPellet(ctx, p, radius, trail, colors) {
  ctx.save();
  if (trail > 0) {
    const speed = Math.hypot(p.vx, p.vy) || 1;
    const tx = p.x - (p.vx / speed) * trail;
    const ty = p.y - (p.vy / speed) * trail;
    const g = ctx.createLinearGradient(tx, ty, p.x, p.y);
    g.addColorStop(0, 'rgba(0, 0, 0, 0)');
    g.addColorStop(1, colors.pelletTrail);
    ctx.strokeStyle = g;
    ctx.lineWidth = radius * 1.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
  ctx.fillStyle = colors.pellet;
  ctx.fill();
  ctx.restore();
}

/**
 * Ammunition as a row of upright rounds, filled while unspent. Right-aligned at x.
 * Returns the row's width.
 *
 * opts.dry    0..1: an empty-gun click; spent rounds flash the accent, fading.
 * opts.ready  0..1: the magazine just snapped full; every round pops up and
 *             glows the accent, settling back (1 = the moment of refill).
 */
export function drawAmmo(ctx, rightX, topY, ammo, capacity, colors, opts = {}) {
  const { dry = 0, ready = 0 } = opts;
  const w = 11;
  const h = 30;
  const gap = 9;
  ctx.save();
  for (let i = 0; i < capacity; i++) {
    const x = rightX - (capacity - i) * (w + gap) + gap;
    const full = i < ammo;
    // Ripple the pop along the row, left to right.
    const pop = ready > 0 ? Math.max(0, Math.min(1, ready * 1.6 - (i / capacity) * 0.6)) : 0;
    const lift = Math.sin(pop * Math.PI) * 6;
    const y = topY - lift;
    ctx.beginPath();
    // Rounded nose, flat base.
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, y + w / 2);
    ctx.arc(x + w / 2, y + w / 2, w / 2, Math.PI, 0);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
    if (full) {
      ctx.fillStyle = colors.ammoFull;
      if (pop > 0) {
        ctx.shadowColor = colors.accent;
        ctx.shadowBlur = 16 * pop;
      }
      ctx.fill();
      ctx.shadowBlur = 0;
      if (pop > 0) {
        ctx.globalAlpha = pop * 0.8;
        ctx.fillStyle = colors.accent;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    } else {
      ctx.fillStyle = colors.ammoEmpty;
      ctx.fill();
      if (dry > 0) {
        ctx.globalAlpha = dry * 0.7;
        ctx.fillStyle = colors.accent;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }
  ctx.restore();
  return capacity * (w + gap) - gap;
}

/**
 * The reload's arc: a thin accent ring around the pointer's pivot that sweeps
 * clockwise from the top as the reload progresses (p 0..1).
 */
export function drawReloadRing(ctx, x, y, radius, p, colors) {
  ctx.save();
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.strokeStyle = colors.ammoEmpty;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = colors.accent;
  ctx.beginPath();
  ctx.arc(x, y, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p);
  ctx.stroke();
  ctx.restore();
}

/** The "ready" burst when the magazine snaps full: a ring flung outward. t 0 → 1. */
export function drawReadyFlash(ctx, x, y, baseRadius, t, colors) {
  const e = 1 - (1 - t) ** 3;
  ctx.save();
  ctx.globalAlpha = (1 - t) * 0.9;
  ctx.strokeStyle = colors.accent;
  ctx.lineWidth = 4 * (1 - t) + 1;
  ctx.beginPath();
  ctx.arc(x, y, baseRadius + 46 * e, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

export function drawOverlay(ctx, width, height, color) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}
