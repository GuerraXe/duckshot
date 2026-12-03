// Shooting: pellets, collision with the duck, scoring.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CONFIG } from '../js/config.js';
import { Track } from '../js/geometry/Track.js';
import { Duck } from '../js/entities/Duck.js';
import { GameState } from '../js/state/GameState.js';
import { Projectiles, circleTouchesShape, closestOnEllipse } from '../js/systems/Projectiles.js';
import { seeded } from './helpers.mjs';

const { width: W, height: H } = CONFIG.canvas;
const DT = 1 / CONFIG.loop.updatesPerSecond;
const BOUNDS = { x: 0, y: 0, w: W, h: H };
const ring = () => Track.centeredIn(CONFIG.modes.fullCircle, W, H);
const arch = () => Track.centeredIn(CONFIG.modes.halfShell, W, H);
const gun = (opts = {}) => new Projectiles({ speed: CONFIG.projectile.speed, radius: CONFIG.projectile.radius, bounds: BOUNDS, ...opts });
const muzzle = (track, angle) => ({
  x: track.center.x + Math.cos(angle) * CONFIG.gun.tipLength,
  y: track.center.y + Math.sin(angle) * CONFIG.gun.tipLength,
});

/** A duck that does not move (for geometric tests). */
function parkedDuck(deg) {
  const duck = new Duck(CONFIG, { rng: seeded(1) });
  duck.angleDeg = deg;
  return duck;
}

/** Runs one game step the way PlayScreen does: duck moves, then pellets test against it. */
function step(pellets, duck, track, { moveDuck = true, dt = DT } = {}) {
  const from = duck.position(track);
  if (moveDuck) duck.update(dt, track);
  const to = duck.position(track);
  return pellets.update(dt, { from, to, shapes: duck.localHitShapes() });
}

/** Runs until no pellets remain; returns every hit reported. */
function runOut(pellets, duck, track, opts) {
  const hits = [];
  for (let i = 0; i < 600 && pellets.count > 0; i++) hits.push(...step(pellets, duck, track, opts));
  assert.equal(pellets.count, 0, 'pellets should all be removed eventually');
  return hits;
}

const angleTo = (from, to) => Math.atan2(to.y - from.y, to.x - from.x);

test('a pellet leaves the muzzle and flies straight along the aim at the configured speed', () => {
  const t = ring();
  for (const deg of [0, 45, 133, 270, 301]) {
    const a = (deg * Math.PI) / 180;
    const p = gun();
    const m = muzzle(t, a);
    const pellet = p.fire(m, a);
    assert.deepEqual([pellet.x, pellet.y], [m.x, m.y]);
    p.update(0.1, null);
    const d = Math.hypot(pellet.x - m.x, pellet.y - m.y);
    assert.ok(Math.abs(d - CONFIG.projectile.speed * 0.1) < 1e-9, `distance ${d}`);
    assert.ok(Math.abs(angleTo(m, pellet) - Math.atan2(Math.sin(a), Math.cos(a))) < 1e-9, 'direction');
  }
});

test('speed is configurable', () => {
  const p = gun({ speed: 250 });
  const pellet = p.fire({ x: 100, y: 100 }, 0);
  p.update(0.2, null);
  assert.ok(Math.abs(pellet.x - 150) < 1e-9);
});

test('a pellet aimed straight at a parked duck hits it: exactly one hit, then it is gone', () => {
  for (const track of [ring(), arch()]) {
    const duck = parkedDuck(track.closed ? 200 : 250);
    const target = duck.position(track);
    const a = angleTo(track.center, target);
    const p = gun();
    p.fire(muzzle(track, a), a);
    const hits = runOut(p, duck, track, { moveDuck: false });
    assert.equal(hits.length, 1);
    // The contact point is on (or within a pellet radius of) the duck's hitbox.
    assert.ok(duck.hitShapes(track).some((sh) => circleTouchesShape(hits[0].x, hits[0].y, CONFIG.projectile.radius + 1e-6, sh)));
  }
});

test('a miss scores nothing and the pellet is removed when it leaves the playable area', () => {
  const track = ring();
  const duck = parkedDuck(200);
  const a = angleTo(track.center, duck.position(track)) + Math.PI; // opposite side
  const p = gun();
  const pellet = p.fire(muzzle(track, a), a);
  const hits = runOut(p, duck, track, { moveDuck: false });
  assert.equal(hits.length, 0);
  const r = CONFIG.projectile.radius;
  assert.ok(pellet.x < -r || pellet.y < -r || pellet.x > W + r || pellet.y > H + r, 'removed only once outside');
});

test('a near miss just past the hitbox edge does not score; just inside it does', () => {
  // A horizontal shot under the duck's belly: the hitbox's lowest point is the
  // body ellipse's bottom. A pellet whose top edge clears it misses.
  const track = ring();
  const duck = parkedDuck(270); // top of the ring
  const c = duck.position(track);
  const bottom = Math.max(...duck.hitShapes(track).map((sh) =>
    sh.type === 'ellipse' ? sh.y + sh.ry : sh.type === 'circle' ? sh.y + sh.r : sh.y + sh.h));
  const r = CONFIG.projectile.radius;
  for (const [offset, expect] of [[0.5, 0], [-0.5, 1]]) {
    const p = gun();
    p.fire({ x: c.x - 150, y: bottom + r + offset }, 0);
    const hits = runOut(p, duck, track, { moveDuck: false });
    assert.equal(hits.length, expect, `offset ${offset}`);
  }
});

test('aiming at the duck is not enough: if it moves away before the pellet arrives, it is a miss', () => {
  const track = ring();
  const duck = new Duck(CONFIG, { level: 0, rng: seeded(7) });
  duck.angleDeg = 270;
  // Point exactly at the duck at the moment of firing...
  const a = angleTo(track.center, duck.position(track));
  // ...but make it fast and far away before the pellet can reach it.
  duck.motion.velocity = 400;
  duck.motion.update = () => 400; // hold a steady 400 px/s for this test
  const p = gun({ speed: 300 });
  p.fire(muzzle(track, a), a);
  const hits = runOut(p, duck, track);
  assert.equal(hits.length, 0);
});

test('a leading shot hits a moving duck where it will be, not where it was', () => {
  const track = ring();
  const v = 200; // px/s, clockwise
  const duck = new Duck(CONFIG, { rng: seeded(3) });
  duck.angleDeg = 230;
  duck.motion.update = () => v;
  duck.motion.velocity = v;
  // Solve for the angle where pellet and duck meet: pellet travel time to the
  // track radius, duck angular travel in that time.
  const flight = (track.trackRadius - CONFIG.gun.tipLength) / CONFIG.projectile.speed;
  const leadDeg = 230 + ((v * flight) / track.trackRadius) * (180 / Math.PI);
  const a = (leadDeg * Math.PI) / 180;
  const p = gun();
  p.fire(muzzle(track, a), a);
  const hits = runOut(p, duck, track);
  assert.equal(hits.length, 1);
});

test('the duck keeps moving while pellets are in flight', () => {
  const track = ring();
  const duck = new Duck(CONFIG, { level: 1, rng: seeded(11) });
  const p = gun();
  const start = duck.angleDeg;
  p.fire(muzzle(track, 0), 0);
  for (let i = 0; i < 10; i++) step(p, duck, track);
  assert.notEqual(duck.angleDeg, start);
});

test('fast pellets cannot tunnel through the duck (swept collision)', () => {
  const track = ring();
  const duck = parkedDuck(200);
  const target = duck.position(track);
  const a = angleTo(track.center, target);
  // 6000 px/s at 60 Hz moves 100 px a step, far more than the duck is wide.
  const p = gun({ speed: 6000 });
  p.fire(muzzle(track, a), a);
  const hits = runOut(p, duck, track, { moveDuck: false });
  assert.equal(hits.length, 1);
});

test('a single pellet never registers more than one hit, even with a huge step', () => {
  const track = ring();
  const duck = parkedDuck(200);
  const a = angleTo(track.center, duck.position(track));
  const p = gun();
  const pellet = p.fire(muzzle(track, a), a);
  const seen = [];
  for (let i = 0; i < 300; i++) seen.push(...step(p, duck, track, { moveDuck: false, dt: i === 0 ? 0.5 : DT }));
  assert.equal(seen.length, 1);
  assert.equal(seen[0].id, pellet.id);
  assert.equal(p.count, 0);
});

test('two pellets, two hits; scoring through GameState gives exactly one point per hit', () => {
  const track = ring();
  const state = new GameState(CONFIG);
  state.startSession();
  const duck = parkedDuck(200);
  const a = angleTo(track.center, duck.position(track));
  const p = gun();
  p.fire(muzzle(track, a), a); state.registerShot();
  p.fire(muzzle(track, a + Math.PI), a + Math.PI); state.registerShot(); // a miss
  for (let i = 0; i < 3; i++) step(p, duck, track, { moveDuck: false }); // spacing
  p.fire(muzzle(track, a), a); state.registerShot();
  for (let i = 0; i < 600 && p.count > 0; i++) {
    for (const _ of step(p, duck, track, { moveDuck: false })) state.registerHit();
  }
  assert.equal(state.shotsFired, 3);
  assert.equal(state.hits, 2);
  assert.equal(state.score, 2 * CONFIG.rules.pointsPerHit);
  assert.equal(CONFIG.rules.pointsPerHit, 1);
});

test('with no duck to test against, nothing is ever hit', () => {
  const p = gun();
  p.fire({ x: W / 2, y: H / 2 }, 1);
  let hits = 0;
  for (let i = 0; i < 300 && p.count > 0; i++) hits += p.update(DT, null).length;
  assert.equal(hits, 0);
  assert.equal(p.count, 0);
});

test('random moving duck at every level: every reported hit is a real contact', () => {
  // Fire a spread of shots at a duck moving erratically; for every hit, check
  // the reported contact point actually touches the duck at that moment.
  for (const level of [0, 1, 2, 3]) {
    const track = level % 2 ? arch() : ring();
    const rng = seeded(100 + level);
    const duck = new Duck(CONFIG, { level, rng });
    const p = gun();
    let hits = 0;
    for (let i = 0; i < 60 * 30; i++) {
      if (i % 7 === 0) {
        const a = track.closed ? rng() * Math.PI * 2 : Math.PI + rng() * Math.PI;
        p.fire(muzzle(track, a), a);
      }
      const from = duck.position(track);
      for (const h of step(p, duck, track)) {
        hits += 1;
        // Where the duck was at the instant of contact.
        const to = duck.position(track);
        const dx = from.x + (to.x - from.x) * h.t;
        const dy = from.y + (to.y - from.y) * h.t;
        const touching = duck.hitShapesAt(dx, dy).some((sh) => circleTouchesShape(h.x, h.y, CONFIG.projectile.radius + 1e-6, sh));
        assert.ok(touching, `level ${level}: hit at ${h.x},${h.y} is not on the duck`);
      }
    }
    assert.ok(hits > 0, `level ${level}: expected some hits from random fire`);
  }
});

test('circle-vs-ellipse uses the true distance to the ellipse', () => {
  const sh = { type: 'ellipse', x: 0, y: 0, rx: 22, ry: 10.5 };
  for (let deg = 0; deg < 360; deg += 15) {
    const t = (deg * Math.PI) / 180;
    const ex = 22 * Math.cos(t);
    const ey = 10.5 * Math.sin(t);
    // Outward normal at that ellipse point.
    let nx = ex / (22 * 22);
    let ny = ey / (10.5 * 10.5);
    const n = Math.hypot(nx, ny);
    nx /= n; ny /= n;
    const q = closestOnEllipse(ex + nx * 3, ey + ny * 3, 22, 10.5);
    assert.ok(Math.hypot(q.x - ex, q.y - ey) < 0.01, `closest point at ${deg}°`);
    assert.equal(circleTouchesShape(ex + nx * 2.9, ey + ny * 2.9, 3, sh), true, `just touching at ${deg}°`);
    assert.equal(circleTouchesShape(ex + nx * 3.1, ey + ny * 3.1, 3, sh), false, `just clear at ${deg}°`);
  }
});
