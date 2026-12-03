import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../js/config.js';
import { Track } from '../js/geometry/Track.js';
import { Aim } from '../js/systems/Aim.js';

const { width: W, height: H } = CONFIG.canvas;
const ring = () => Track.centeredIn(CONFIG.modes.fullCircle, W, H);
const arch = () => Track.centeredIn(CONFIG.modes.halfShell, W, H);
const opts = { ...CONFIG.gun, homeDeg: 270 };

/** A point at `deg` (canvas convention) and `dist` px from the track's center. */
function at(track, deg, dist = 200) {
  const r = (deg * Math.PI) / 180;
  return { x: track.center.x + Math.cos(r) * dist, y: track.center.y + Math.sin(r) * dist };
}

/** Smallest angular distance in degrees. */
function angDist(a, b) {
  const d = (((a - b) % 360) + 540) % 360 - 180;
  return Math.abs(d);
}

function settle(aim, point, seconds = 1, dt = 1 / 120) {
  for (let t = 0; t < seconds; t += dt) aim.update(dt, point);
}

test('the pivot is the exact center of the track in both modes, and never moves', () => {
  for (const track of [ring(), arch()]) {
    const aim = new Aim(track, opts);
    assert.deepEqual(aim.pivot, track.center);
    settle(aim, at(track, 300));
    settle(aim, { x: -500, y: 9000 });
    assert.deepEqual(aim.pivot, track.center);
  }
});

test('Full Circle: the gun settles exactly on the mouse direction, all the way round', () => {
  const t = ring();
  const aim = new Aim(t, opts);
  for (let deg = 0; deg < 360; deg += 5) {
    settle(aim, at(t, deg), 0.5);
    assert.ok(angDist(aim.deg, deg) < 1e-6, `aim ${aim.deg} vs mouse ${deg}`);
  }
});

test('Full Circle: the gun turns the shortest way round, across 0°/360°', () => {
  const t = ring();
  const aim = new Aim(t, { ...opts, homeDeg: 350 });
  // From 350° to 10°: should pass through 0°, never through 180°.
  for (let i = 0; i < 60; i++) {
    aim.update(1 / 120, at(t, 10));
    assert.ok(angDist(aim.deg, 0) <= 10 + 1e-9, `went the long way: ${aim.deg}`);
  }
  assert.ok(angDist(aim.deg, 10) < 1e-6);
});

test('aim is smooth: no step jumps more than the smoothing allows, and it never overshoots', () => {
  const t = ring();
  const aim = new Aim(t, opts);
  const dt = 1 / 60;
  const k = 1 - Math.exp(-dt / opts.smoothingSec);
  let prevGap = angDist(aim.deg, 90);
  for (let i = 0; i < 120; i++) {
    const before = aim.deg;
    aim.update(dt, at(t, 90)); // 180° flick from straight up to straight down
    const step = angDist(aim.deg, before);
    assert.ok(step <= 180 * k + 1e-9, `step ${step}`);
    const gap = angDist(aim.deg, 90);
    assert.ok(gap <= prevGap + 1e-9, 'moved away from the target');
    prevGap = gap;
  }
  assert.equal(prevGap, 0);
});

test('smoothing is frame-rate independent (60 Hz and 144 Hz land in the same place)', () => {
  const t = ring();
  const a = new Aim(t, opts);
  const b = new Aim(t, opts);
  for (let i = 0; i < 6; i++) a.update(1 / 60, at(t, 0));
  for (let i = 0; i < 14.4; i++) b.update(1 / 144, at(t, 0)); // 15 steps ≈ 0.104 s vs 0.1 s
  assert.ok(Math.abs(a.deg - b.deg) < 3, `${a.deg} vs ${b.deg}`);
});

test('a mouse on the pivot gives no direction: the gun holds its aim', () => {
  const t = ring();
  const aim = new Aim(t, opts);
  settle(aim, at(t, 30));
  settle(aim, { x: t.center.x + 2, y: t.center.y - 3 });
  assert.ok(angDist(aim.deg, 30) < 1e-6);
});

test('aim direction does not depend on how far the mouse is from the pivot', () => {
  const t = ring();
  for (const dist of [20, 100, 249, 400, 5000]) {
    const aim = new Aim(t, opts);
    aim.snapTo(at(t, 123, dist));
    assert.ok(Math.abs(aim.deg - 123) < 1e-9, `dist ${dist}: ${aim.deg}`);
  }
});

test('Half-Shell: the gun can reach every part of the arch, both ends exactly', () => {
  const t = arch();
  const aim = new Aim(t, opts);
  for (let deg = t.arcStartDeg; deg <= t.arcEndDeg; deg += 2.5) {
    settle(aim, at(t, deg), 0.5);
    assert.ok(Math.abs(aim.deg - deg) < 1e-6, `aim ${aim.deg} vs ${deg}`);
  }
  settle(aim, at(t, 180), 0.5);
  assert.equal(aim.deg, t.arcStartDeg);
  settle(aim, at(t, 360), 0.5);
  assert.equal(aim.deg, t.arcEndDeg);
});

test('Half-Shell: the aim stays on the arch and never sweeps through the gap below', () => {
  const t = arch();
  const aim = new Aim(t, { ...opts, homeDeg: 185 });
  // Left end to right end: must go over the top (through 270°), not under.
  let passedTop = false;
  for (let i = 0; i < 240; i++) {
    aim.update(1 / 120, at(t, 355));
    assert.ok(aim.deg >= t.arcStartDeg && aim.deg <= t.arcEndDeg, `left the arch: ${aim.deg}`);
    if (Math.abs(aim.deg - 270) < 5) passedTop = true;
  }
  assert.ok(passedTop);
});

test('Half-Shell: a mouse below the pivot points to the nearer end', () => {
  const t = arch();
  const aim = new Aim(t, opts);
  settle(aim, at(t, 30)); // below, right of center
  assert.equal(aim.deg, 360);
  settle(aim, at(t, 150)); // below, left of center
  assert.equal(aim.deg, 180);
});

test('Half-Shell: straight below the pivot the gun keeps its end instead of flipping', () => {
  const t = arch();
  const aim = new Aim(t, opts);
  settle(aim, at(t, 20));
  assert.equal(aim.deg, 360);
  for (const deg of [90, 88, 92, 86, 94, 90]) {
    settle(aim, at(t, deg), 0.1);
    assert.equal(aim.deg, 360, `flipped at ${deg}°`);
  }
  settle(aim, at(t, 160));
  for (const deg of [90, 92, 88]) {
    settle(aim, at(t, deg), 0.1);
    assert.equal(aim.deg, 180, `flipped at ${deg}°`);
  }
});

test('aim is exact at any window size: client → logical → aim angle', () => {
  // Same mapping Display.toLogical does, for several letterboxed window sizes.
  const t = ring();
  for (const [winW, winH, dpr] of [[1280, 720, 1], [1920, 1080, 1.5], [800, 900, 2], [3840, 1600, 1], [500, 300, 3]]) {
    const scale = Math.min(winW / W, winH / H);
    const cssW = Math.floor(W * scale);
    const cssH = Math.floor(H * scale);
    const rect = { left: (winW - cssW) / 2, top: (winH - cssH) / 2, width: cssW, height: cssH };
    const toLogical = (cx, cy) => ({ x: ((cx - rect.left) / rect.width) * W, y: ((cy - rect.top) / rect.height) * H });
    // The pivot on screen, then a cursor 37° below-right of it, at 150 CSS px.
    const pivotCss = { x: rect.left + (t.center.x / W) * rect.width, y: rect.top + (t.center.y / H) * rect.height };
    const r = (37 * Math.PI) / 180;
    const cursor = { x: pivotCss.x + Math.cos(r) * 150, y: pivotCss.y + Math.sin(r) * 150 };
    const aim = new Aim(t, opts);
    aim.snapTo(toLogical(cursor.x, cursor.y));
    // Floor-rounding makes x and y scale differ by < 1 css px, so allow a hair.
    assert.ok(Math.abs(aim.deg - 37) < 0.5, `${winW}x${winH}@${dpr}: ${aim.deg}`);
  }
});
