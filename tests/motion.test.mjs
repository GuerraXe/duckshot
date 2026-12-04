// Duck movement, difficulty and hitbox tests.
// Run from the project folder: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CONFIG } from '../js/config.js';
import { Track } from '../js/geometry/Track.js';
import { Duck, shapeContains } from '../js/entities/Duck.js';
import { DuckMotion, Pattern } from '../js/entities/DuckMotion.js';
import { profileAt, levelAfter, maxLevel } from '../js/systems/Difficulty.js';
import { GameState } from '../js/state/GameState.js';
import { DUCK_SHAPE, DUCK_HITBOX, DUCK_GRID } from '../js/render/draw.js';
import { seeded } from './helpers.mjs';

const DT = 1 / 60;
const { width: W, height: H } = CONFIG.canvas;
const ring = () => Track.centeredIn(CONFIG.modes.fullCircle, W, H);
const arch = () => Track.centeredIn(CONFIG.modes.halfShell, W, H);
const LEVELS = [0, 0.5, 1, 2, maxLevel(CONFIG)];

/** Runs a DuckMotion for `seconds` and records every step. */
function record(level, seed, seconds) {
  const profile = profileAt(CONFIG, level);
  const m = new DuckMotion(CONFIG.motion, profile, seeded(seed));
  const steps = [];
  let prevPattern = null;
  for (let i = 0; i < seconds * 60; i++) {
    const before = m.velocity;
    const v = m.update(DT);
    const started = m.patternTime < DT / 2 ? m.pattern : null; // a pattern began this step
    steps.push({ t: i * DT, before, v, pattern: m.pattern, started, accel: m.accel });
    prevPattern = m.pattern;
  }
  return { steps, profile };
}

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

// --- Movement character ---------------------------------------------------

test('velocity never jumps: each step changes it by at most the pattern acceleration', () => {
  for (const level of LEVELS) {
    for (const seed of [1, 2, 3]) {
      const { steps } = record(level, seed, 120);
      for (const s of steps) {
        assert.ok(Math.abs(s.v - s.before) <= s.accel * DT + 1e-9,
          `level ${level} seed ${seed} t=${s.t.toFixed(2)}: Δv ${Math.abs(s.v - s.before)} > ${s.accel * DT}`);
      }
    }
  }
});

test('direction changes are smooth: the duck slows through zero, it never flips at speed', () => {
  for (const level of LEVELS) {
    const { steps } = record(level, 11, 180);
    let flips = 0;
    for (const s of steps) {
      if (Math.sign(s.v) !== 0 && Math.sign(s.before) !== 0 && Math.sign(s.v) !== Math.sign(s.before)) {
        flips++;
        assert.ok(Math.abs(s.before) <= s.accel * DT + 1e-9 && Math.abs(s.v) <= s.accel * DT + 1e-9,
          `level ${level}: flipped from ${s.before} to ${s.v}`);
      }
    }
    assert.ok(flips >= 5, `level ${level}: changed direction ${flips} times in 3 minutes`);
  }
});

test('speed never exceeds the level burst speed', () => {
  for (const level of LEVELS) {
    for (const seed of [4, 5, 6]) {
      const { steps, profile } = record(level, seed, 120);
      for (const s of steps) assert.ok(Math.abs(s.v) <= profile.burstSpeed + 1e-9, `level ${level}: ${s.v}`);
    }
  }
});

test('all four movement patterns occur, and speed genuinely varies', () => {
  const { steps, profile } = record(1, 21, 180);
  const seen = new Set(steps.map((s) => s.pattern));
  for (const p of Object.values(Pattern)) assert.ok(seen.has(p), `pattern ${p} seen`);
  const speeds = steps.map((s) => Math.abs(s.v));
  assert.ok(Math.max(...speeds) > profile.speed.max * 1.2, 'reaches burst speeds');
  assert.ok(Math.min(...speeds) < profile.speed.min * 0.6, 'slows right down at times');
  const avg = mean(speeds);
  const sd = Math.sqrt(mean(speeds.map((x) => (x - avg) ** 2)));
  assert.ok(sd > 30, `speed varies (sd ${sd.toFixed(1)} px/s)`);
});

test('surprises are spaced out: bursts and reversals respect their cooldowns; patterns hold', () => {
  const { burstCooldownSec, reverseCooldownSec, minHoldSec, burstSec } = CONFIG.motion;
  for (const level of LEVELS) {
    const { steps } = record(level, 31, 300);
    const starts = steps.filter((s) => s.started);
    const lastStart = {};
    let prev = null;
    for (const s of starts) {
      if (s.started === Pattern.BURST && lastStart.burst !== undefined) {
        assert.ok(s.t - lastStart.burst >= burstCooldownSec - DT, `level ${level}: bursts ${s.t - lastStart.burst}s apart`);
      }
      if (s.started === Pattern.REVERSE && lastStart.reverse !== undefined) {
        assert.ok(s.t - lastStart.reverse >= reverseCooldownSec - DT, `level ${level}: reversals ${s.t - lastStart.reverse}s apart`);
      }
      if (prev) {
        const minLen = prev.started === Pattern.BURST ? burstSec.min : minHoldSec;
        assert.ok(s.t - prev.t >= minLen - 2 * DT, `level ${level}: ${prev.started} lasted ${s.t - prev.t}s`);
        if (prev.started === Pattern.BURST) assert.equal(s.started, Pattern.CRUISE, 'a burst settles into a cruise');
      }
      if (s.started === Pattern.BURST) lastStart.burst = s.t;
      if (s.started === Pattern.REVERSE) lastStart.reverse = s.t;
      prev = s;
    }
  }
});

test('same seed, same movement', () => {
  const a = record(1.5, 99, 30).steps.map((s) => s.v);
  const b = record(1.5, 99, 30).steps.map((s) => s.v);
  assert.deepEqual(a, b);
});

// --- Difficulty -----------------------------------------------------------

test('profileAt interpolates between levels and clamps outside them', () => {
  const [l0, l1] = CONFIG.difficulty.levels;
  const mid = profileAt(CONFIG, 0.5);
  assert.equal(mid.speed.min, (l0.speed.min + l1.speed.min) / 2);
  assert.equal(mid.burstChance, (l0.burstChance + l1.burstChance) / 2);
  assert.equal(mid.holdSec.max, (l0.holdSec.max + l1.holdSec.max) / 2);
  assert.equal(profileAt(CONFIG, -3).speed.min, l0.speed.min);
  const last = CONFIG.difficulty.levels.at(-1);
  assert.equal(profileAt(CONFIG, 99).burstSpeed, last.burstSpeed);
  assert.equal(profileAt(CONFIG, 1).name, l1.name);
});

test('levels get strictly faster and more unpredictable', () => {
  const levels = CONFIG.difficulty.levels;
  for (let i = 1; i < levels.length; i++) {
    const a = levels[i - 1];
    const b = levels[i];
    for (const key of ['burstSpeed', 'accel', 'burstChance', 'reverseChance', 'wobble']) {
      assert.ok(b[key] > a[key], `${b.name}.${key} > ${a.name}.${key}`);
    }
    assert.ok(b.speed.min > a.speed.min && b.speed.max > a.speed.max, `${b.name} speed range`);
    assert.ok(b.holdSec.max < a.holdSec.max, `${b.name} changes pattern more often`);
    assert.ok(b.speed.max * (1 + b.wobble) < b.burstSpeed, `${b.name}: cruising stays below burst speed`);
  }
});

test('measured: higher levels move faster and change pattern more often', () => {
  const summary = (level) => {
    let speed = 0;
    let changes = 0;
    for (const seed of [1, 2, 3, 4, 5]) {
      const { steps } = record(level, seed, 120);
      speed += mean(steps.map((s) => Math.abs(s.v)));
      changes += steps.filter((s) => s.started).length;
    }
    return { speed: speed / 5, changes: changes / 5 };
  };
  const easy = summary(0);
  const hard = summary(maxLevel(CONFIG));
  assert.ok(hard.speed > easy.speed * 1.4, `mean speed ${easy.speed.toFixed(0)} → ${hard.speed.toFixed(0)}`);
  assert.ok(hard.changes > easy.changes * 1.4, `pattern changes ${easy.changes} → ${hard.changes}`);
});

test('difficulty rises with time played, and can be pinned', () => {
  const { startLevel, secondsPerLevel } = CONFIG.difficulty;
  assert.equal(levelAfter(CONFIG, 0), startLevel);
  assert.equal(levelAfter(CONFIG, secondsPerLevel / 2), startLevel + 0.5);
  assert.equal(levelAfter(CONFIG, 1e6), maxLevel(CONFIG));
  const s = new GameState(CONFIG);
  s.startSession();
  assert.equal(s.difficultyLevel, startLevel);
  s.tick(secondsPerLevel);
  assert.equal(s.difficultyLevel, startLevel + 1);
  s.levelOverride = 2.5;
  assert.equal(s.difficultyLevel, 2.5);
  s.levelOverride = 50;
  assert.equal(s.difficultyLevel, maxLevel(CONFIG));
});

test('changing level mid-run keeps velocity continuous', () => {
  const t = ring();
  const duck = new Duck(CONFIG, { level: 0, rng: seeded(8) });
  const maxAccel = Math.max(...CONFIG.difficulty.levels.map((l) => Math.max(l.accel, l.burstAccel, l.turnAccel)));
  for (let i = 0; i < 60 * 60; i++) {
    const before = duck.velocity;
    duck.setLevel(levelAfter(CONFIG, i * DT * 4)); // ramps through every level in a minute
    duck.update(DT, t);
    assert.ok(Math.abs(duck.velocity - before) <= maxAccel * DT + 1e-9, `step ${i}`);
  }
});

// --- On the track ---------------------------------------------------------

test('at every level, the duck stays on its track in both modes', () => {
  for (const [name, track] of [['ring', ring()], ['arch', arch()]]) {
    for (const level of LEVELS) {
      const duck = new Duck(CONFIG, { level, rng: seeded(level * 10 + 1) });
      for (let i = 0; i < 90 * 60; i++) {
        duck.update(DT, track);
        assert.ok(duck.angleDeg >= track.arcStartDeg && duck.angleDeg <= track.arcEndDeg, `${name} L${level}: ${duck.angleDeg}`);
        const p = duck.position(track);
        assert.ok(Math.abs(Math.hypot(p.x - track.center.x, p.y - track.center.y) - track.trackRadius) < 1e-9, 'on centerline');
      }
    }
  }
});

test('on the arch, the duck turns back at the ends and keeps its speed there', () => {
  const t = arch();
  const duck = new Duck(CONFIG, { level: 2, rng: seeded(13) });
  let bounces = 0;
  for (let i = 0; i < 120 * 60; i++) {
    const before = duck.velocity;
    duck.update(DT, t);
    if (Math.sign(before) === -Math.sign(duck.velocity) && Math.abs(before) > 50) {
      bounces++;
      assert.ok(Math.abs(Math.abs(duck.velocity) - Math.abs(before)) < 60, 'bounce keeps speed (within one step of easing)');
      const atEnd = Math.min(duck.angleDeg - t.arcStartDeg, t.arcEndDeg - duck.angleDeg);
      const fastest = Math.max(Math.abs(before), Math.abs(duck.velocity));
      const frameDeg = ((fastest * DT) / t.trackRadius) * (180 / Math.PI); // one step of travel
      assert.ok(atEnd <= frameDeg + 1e-9, `bounced at ${duck.angleDeg}°, not at an end`);
    }
  }
  assert.ok(bounces >= 2, `bounced off the ends ${bounces} times`);
});

// --- Hitbox ---------------------------------------------------------------

/** Points along the drawn duck's outline (body curves, head circle, neck), on the 50-unit grid. */
function outlinePoints() {
  const pts = [];
  const quad = (p0, [cx, cy, x, y]) => {
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      const u = 1 - t;
      pts.push([u * u * p0[0] + 2 * u * t * cx + t * t * x, u * u * p0[1] + 2 * u * t * cy + t * t * y]);
    }
    return [x, y];
  };
  for (const path of [DUCK_SHAPE.body, DUCK_SHAPE.beak]) {
    let p = path.start;
    for (const c of path.curves) p = quad(p, c);
  }
  const { head, neck } = DUCK_SHAPE;
  for (let a = 0; a < 360; a += 10) {
    const r = (a * Math.PI) / 180;
    pts.push([head.x + head.r * Math.cos(r), head.y + head.r * Math.sin(r)]);
  }
  pts.push([neck.x, neck.y + neck.h], [neck.x + neck.w, neck.y + neck.h]);
  return pts;
}

/** How far (grid units) a point is from being inside the hitbox: 0 if inside. */
function gapToHitbox(x, y) {
  let best = Infinity;
  for (let k = 0; k <= 40; k++) {
    // Grow every shape by k × 0.1 units until one contains the point.
    const d = k * 0.1;
    const hit = DUCK_HITBOX.some((sh) => shapeContains(grow(sh, d), x, y));
    if (hit) { best = d; break; }
  }
  return best;
}
function grow(sh, d) {
  if (sh.type === 'ellipse') return { ...sh, rx: sh.rx + d, ry: sh.ry + d };
  if (sh.type === 'circle') return { ...sh, r: sh.r + d };
  return { ...sh, x: sh.x - d, y: sh.y - d, w: sh.w + 2 * d, h: sh.h + 2 * d };
}

test('hitbox hugs the drawing: the outline lies on or near it, except the tail and beak tips', () => {
  const misses = [];
  for (const [x, y] of outlinePoints()) {
    const gap = gapToHitbox(x, y);
    const tip = x < -22 || x > 26; // the last sliver of tail and beak
    if (gap > (tip ? 4 : 1.5)) misses.push(`(${x.toFixed(1)}, ${y.toFixed(1)}) gap ${gap}`);
  }
  assert.deepEqual(misses, [], 'outline points too far outside the hitbox');
});

test('hitbox does not stick out past the drawing', () => {
  // Bounding box of the drawing on the grid.
  const pts = outlinePoints();
  const minX = Math.min(...pts.map((p) => p[0]));
  const maxX = Math.max(...pts.map((p) => p[0]));
  const minY = Math.min(...pts.map((p) => p[1]));
  const maxY = Math.max(...pts.map((p) => p[1]));
  for (const sh of DUCK_HITBOX) {
    const box = sh.type === 'ellipse' ? [sh.x - sh.rx, sh.x + sh.rx, sh.y - sh.ry, sh.y + sh.ry]
      : sh.type === 'circle' ? [sh.x - sh.r, sh.x + sh.r, sh.y - sh.r, sh.y + sh.r]
        : [sh.x, sh.x + sh.w, sh.y, sh.y + sh.h];
    assert.ok(box[0] >= minX - 0.5 && box[1] <= maxX + 0.5 && box[2] >= minY - 0.5 && box[3] <= maxY + 0.5,
      `${JSON.stringify(sh)} inside drawing box`);
  }
  // And clearly-empty spots around the duck are not hits.
  for (const [x, y] of [[0, -20], [-20, -15], [24, 0], [25, -25], [-25, 14], [0, 18]]) {
    assert.equal(DUCK_HITBOX.some((sh) => shapeContains(sh, x, y)), false, `(${x}, ${y}) is empty space`);
  }
});

test('hitbox follows the duck: placed, scaled and mirrored as it is drawn', () => {
  const t = ring();
  const duck = new Duck(CONFIG, { rng: seeded(2) });
  const s = CONFIG.duck.size / DUCK_GRID;
  const head = DUCK_SHAPE.head;
  for (let i = 0; i < 600; i++) {
    duck.update(DT, t);
    const p = duck.position(t);
    assert.ok(duck.containsPoint(p.x, p.y, t), 'body center is a hit');
    // The head is on the side the duck faces; the same spot mirrored is empty.
    const hx = p.x + head.x * s * duck.facing;
    const hy = p.y + head.y * s;
    assert.ok(duck.containsPoint(hx, hy, t), 'head is a hit');
    assert.equal(duck.containsPoint(p.x - head.x * s * duck.facing, hy, t), false, 'behind the head is not');
    assert.equal(duck.containsPoint(p.x, p.y + 30 * s, t), false, 'below the belly is not');
  }
});
