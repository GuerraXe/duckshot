export const TAU = Math.PI * 2;

export const degToRad = (deg) => (deg * Math.PI) / 180;
export const radToDeg = (rad) => (rad * 180) / Math.PI;

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** Wraps an angle in radians into (-PI, PI]. */
export function wrapAngle(rad) {
  let a = rad % TAU;
  if (a <= -Math.PI) a += TAU;
  else if (a > Math.PI) a -= TAU;
  return a;
}

/** Moves `current` toward `target` by at most `maxStep` (same units). */
export function approach(current, target, maxStep) {
  const diff = target - current;
  if (Math.abs(diff) <= maxStep) return target;
  return current + Math.sign(diff) * maxStep;
}

/** Point on a circle. Angle in radians, canvas convention (clockwise). */
export function pointOnCircle(cx, cy, radius, angle) {
  return { x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius };
}

export function pointInRect(px, py, rect) {
  return px >= rect.x && px <= rect.x + rect.w && py >= rect.y && py <= rect.y + rect.h;
}
