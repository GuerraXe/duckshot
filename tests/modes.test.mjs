// Geometry and duck-movement tests for the two game modes.
// Run from the project folder: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CONFIG } from '../js/config.js';
import { Track } from '../js/geometry/Track.js';
import { Duck } from '../js/entities/Duck.js';
import { GameState } from '../js/state/GameState.js';

const EPS = 1e-9;
const { width: W, height: H } = CONFIG.canvas;
const near = (a, b, msg, eps = EPS) => assert.ok(Math.abs(a - b) <= eps, `${msg}: ${a} vs ${b}`);

import { seeded } from './helpers.mjs';

const ring = () => Track.centeredIn(CONFIG.modes.fullCircle, W, H);
const arch = () => Track.centeredIn(CONFIG.modes.halfShell, W, H);

// --- Mode 1: Full Circle --------------------------------------------------

test('Full Circle is a closed 360° ring centered on the screen', () => {
  const t = ring();
  assert.equal(t.closed, true);
  assert.equal(t.spanDeg, 360);
  near(t.center.x, W / 2, 'center x');
  near(t.center.y, H / 2, 'center y');
  const b = t.bounds();
  near((b.minX + b.maxX) / 2, W / 2, 'box mid x');
  near((b.minY + b.maxY) / 2, H / 2, 'box mid y');
  assert.ok(b.minX >= 0 && b.minY >= 0 && b.maxX <= W && b.maxY <= H, 'ring fits on screen');
});

test('ring points all lie exactly on the circle', () => {
  const t = ring();
  for (let deg = 0; deg < 360; deg += 7.5) {
    const p = t.pointAt(deg);
    near(Math.hypot(p.x - t.center.x, p.y - t.center.y), t.trackRadius, `radius at ${deg}°`, 1e-9);
  }
});

test('ring advance wraps both ways and keeps the direction', () => {
  const t = ring();
  assert.deepEqual(t.advance(350, 1, 20), { deg: 10, dir: 1 });
  assert.deepEqual(t.advance(10, -1, 20), { deg: 350, dir: -1 });
  assert.deepEqual(t.advance(0, 1, 720), { deg: 0, dir: 1 });
});

test('Full Circle duck travels both clockwise and counter-clockwise', () => {
  const t = ring();
  const duck = new Duck(CONFIG, { rng: seeded(7) });
  const dt = 1 / 60;
  let cw = 0;
  let ccw = 0;
  for (let i = 0; i < 60 * 60; i++) {
    const before = duck.angleDeg;
    duck.update(dt, t);
    let d = duck.angleDeg - before;
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    if (d > 0) cw++;
    else if (d < 0) ccw++;
    assert.ok(duck.angleDeg >= 0 && duck.angleDeg < 360, 'angle stays wrapped');
  }
  assert.ok(cw > 600 && ccw > 600, `moved both ways over a minute (cw ${cw}, ccw ${ccw})`);
});

test('duck moves along the track exactly as far as its velocity says', () => {
  const t = ring();
  const duck = new Duck(CONFIG, { rng: seeded(5) });
  for (let i = 0; i < 300; i++) {
    const p0 = duck.position(t);
    duck.update(1 / 60, t);
    const p1 = duck.position(t);
    // Chord of a short arc ≈ arc length; tolerance covers the difference.
    near(Math.hypot(p1.x - p0.x, p1.y - p0.y), Math.abs(duck.velocity) / 60, `step ${i} length`, 1e-3);
  }
});

// --- Mode 2: Half-Shell ---------------------------------------------------

test('Half-Shell is exactly a semicircle over the top', () => {
  const t = arch();
  assert.equal(t.closed, false);
  assert.equal(t.spanDeg, 180);
  const left = t.pointAt(t.arcStartDeg);
  const right = t.pointAt(t.arcEndDeg);
  const top = t.pointAt(270);
  near(left.y, t.center.y, 'left end level with pivot');
  near(right.y, t.center.y, 'right end level with pivot');
  near(left.x, t.center.x - t.trackRadius, 'left end x');
  near(right.x, t.center.x + t.trackRadius, 'right end x');
  near(top.x, t.center.x, 'apex x');
  near(top.y, t.center.y - t.trackRadius, 'apex y');
});

test('Half-Shell arch (lane and end caps) is centered on the screen', () => {
  const t = arch();
  const b = t.bounds();
  const r = t.trackRadius;
  const half = t.trackWidth / 2;
  near(b.minX, t.center.x - r - half, 'box left');
  near(b.maxX, t.center.x + r + half, 'box right');
  near(b.minY, t.center.y - r - half, 'box top (apex outer edge)');
  near(b.maxY, t.center.y + half, 'box bottom (end caps)');
  near((b.minX + b.maxX) / 2, W / 2, 'box mid x');
  near((b.minY + b.maxY) / 2, H / 2, 'box mid y');
  near(t.center.y, H / 2 + r / 2, 'pivot is half a radius below screen center');
  assert.ok(b.minX >= 0 && b.minY >= 0 && b.maxX <= W && b.maxY <= H, 'arch fits on screen');
});

test('arch advance reflects off both ends, keeping the full distance', () => {
  const t = arch(); // 180..360
  assert.deepEqual(t.advance(350, 1, 30), { deg: 340, dir: -1 });
  assert.deepEqual(t.advance(190, -1, 30), { deg: 200, dir: 1 });
  assert.deepEqual(t.advance(350, 1, 10), { deg: 360, dir: -1 }, 'lands exactly on the right end');
  assert.deepEqual(t.advance(190, -1, 10), { deg: 180, dir: 1 }, 'lands exactly on the left end');
  assert.deepEqual(t.advance(200, 1, 360), { deg: 200, dir: 1 }, 'one full lap there and back');
  assert.deepEqual(t.advance(200, 1, 2000), t.advance(200, 1, 2000 % 360), 'large steps stay exact');
});

test('arch constrain maps any angle onto the arch', () => {
  const t = arch();
  near(t.constrain(0), 360, '0° is the right end');
  near(t.constrain(-90), 270, '-90° is the apex');
  near(t.constrain(630), 270, '630° is the apex');
  near(t.constrain(80), 360, 'below-right snaps to right end');
  near(t.constrain(100), 180, 'below-left snaps to left end');
  for (let deg = -720; deg <= 720; deg += 13) {
    const c = t.constrain(deg);
    assert.ok(c >= t.arcStartDeg && c <= t.arcEndDeg, `constrain(${deg}) = ${c}`);
  }
});

test('Half-Shell duck rides the entire arch, reaching both ends, and never leaves it', () => {
  const t = arch();
  const duck = new Duck(CONFIG, { rng: seeded(3) });
  const dt = 1 / 60;
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < 3 * 60 * 60; i++) {
    duck.update(dt, t);
    assert.ok(duck.angleDeg >= t.arcStartDeg && duck.angleDeg <= t.arcEndDeg, `in arch: ${duck.angleDeg}`);
    const p = duck.position(t);
    near(Math.hypot(p.x - t.center.x, p.y - t.center.y), t.trackRadius, 'on centerline', 1e-9);
    assert.ok(p.y <= t.center.y + 1e-9, 'never below the arch ends');
    min = Math.min(min, duck.angleDeg);
    max = Math.max(max, duck.angleDeg);
  }
  // The ends are reached to within one step at the fastest possible speed.
  const fastest = Math.max(...CONFIG.difficulty.levels.map((l) => l.burstSpeed));
  const step = (fastest / t.trackRadius) * (180 / Math.PI) * dt;
  assert.ok(min - t.arcStartDeg <= step, `reached left end (${min})`);
  assert.ok(t.arcEndDeg - max <= step, `reached right end (${max})`);
});

test('a duck carried over from the ring snaps onto the arch', () => {
  const duck = new Duck(CONFIG, { rng: seeded(1) });
  duck.angleDeg = 90; // bottom of the ring: not on the arch
  duck.update(1 / 60, arch());
  assert.ok(duck.angleDeg >= 180 && duck.angleDeg <= 360);
});

// --- Shared systems -------------------------------------------------------

test('both modes share one GameState: same ammo, score and track API', () => {
  const s = new GameState(CONFIG);
  for (const id of CONFIG.modeOrder) {
    s.setMode(id);
    s.startSession();
    assert.equal(s.ammo, CONFIG.weapon.capacity, `${id} ammo`);
    assert.equal(s.score, 0, `${id} score`);
    s.addScore(5);
    assert.equal(s.score, 5, `${id} addScore`);
    assert.ok(s.track instanceof Track, `${id} track`);
    assert.equal(s.track, s.track, 'track is cached');
  }
});

test('every showcase track is centered too', () => {
  for (const id of CONFIG.modeOrder) {
    const m = CONFIG.modes[id];
    const b = Track.centeredIn({ ...m, ...m.showcase }, W, H).bounds();
    near((b.minX + b.maxX) / 2, W / 2, `${id} showcase x`);
    near((b.minY + b.maxY) / 2, H / 2, `${id} showcase y`);
  }
});

test('Track rejects impossible shapes', () => {
  const base = { trackRadius: 100, trackWidth: 20, arcStartDeg: 0, arcEndDeg: 180 };
  assert.throws(() => new Track({ ...base, arcEndDeg: 0 }, { x: 0, y: 0 }));
  assert.throws(() => new Track({ ...base, arcEndDeg: 400 }, { x: 0, y: 0 }));
  assert.throws(() => new Track({ ...base, trackWidth: 200 }, { x: 0, y: 0 }));
});
