// Ammunition and reloading.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CONFIG } from '../js/config.js';
import { GameState } from '../js/state/GameState.js';
import { Weapon, reloadSpinDeg } from '../js/systems/Weapon.js';

const DT = 1 / CONFIG.loop.updatesPerSecond;
const gun = () => new Weapon({ capacity: CONFIG.weapon.capacity, reloadSec: CONFIG.weapon.reloadSec });
/** Fires until the magazine is empty (the only time a reload is allowed). */
const emptyIt = (w) => { while (w.fire()); return w; };

/** Steps the weapon for `sec` seconds; returns how many steps reported a refill. */
function run(w, sec) {
  let refills = 0;
  for (let t = 0; t < sec - 1e-9; t += DT) if (w.update(DT)) refills++;
  return refills;
}

test('the magazine holds six rounds and a round starts full', () => {
  assert.equal(CONFIG.weapon.capacity, 6);
  assert.equal(CONFIG.weapon.reloadSec, 0.8);
  const s = new GameState(CONFIG);
  s.startSession();
  assert.equal(s.ammo, 6);
});

test('each shot spends exactly one round; an empty gun cannot fire', () => {
  const w = gun();
  for (let i = 5; i >= 0; i--) {
    assert.equal(w.fire(), true);
    assert.equal(w.ammo, i);
  }
  assert.equal(w.empty, true);
  for (let i = 0; i < 5; i++) assert.equal(w.fire(), false);
  assert.equal(w.ammo, 0, 'never goes negative');
});

test('reload refills to six only when the animation finishes (~0.8 s)', () => {
  const w = gun();
  w.fire(); w.fire(); w.fire(); w.fire(); w.fire(); w.fire();
  assert.equal(w.reload(), true);
  assert.equal(w.reloading, true);
  run(w, 0.8 - 2 * DT);
  assert.equal(w.ammo, 0, 'nothing added before the end');
  assert.equal(w.reloading, true);
  assert.equal(run(w, 3 * DT), 1, 'one refill, at the end');
  assert.equal(w.ammo, 6);
  assert.equal(w.reloading, false);
});

test('reload is refused while the magazine holds any round, a full one included', () => {
  const w = gun();
  assert.equal(w.canReload, false);
  assert.equal(w.reload(), false, 'full magazine: refused');
  for (let left = 5; left >= 1; left--) {
    w.fire();
    assert.equal(w.ammo, left);
    assert.equal(w.reload(), false, `${left} rounds left: refused`);
    assert.equal(w.reloading, false);
  }
  w.fire();
  assert.equal(w.canReload, true);
  assert.equal(w.reload(), true, 'empty: allowed');
  run(w, 1);
  assert.equal(w.ammo, 6);
});

test('no shots while reloading', () => {
  const w = emptyIt(gun());
  w.reload();
  run(w, 0.4);
  assert.equal(w.canFire, false);
  assert.equal(w.fire(), false);
  assert.equal(w.ammo, 0, 'a refused shot spends nothing');
  run(w, 0.5);
  assert.equal(w.fire(), true, 'fires again once the reload is done');
});

test('more reload presses neither restart nor extend the reload', () => {
  const w = emptyIt(gun());
  w.reload();
  let refillAt = null;
  for (let i = 1; i <= 120 && refillAt === null; i++) {
    assert.equal(w.reload(), false, "ignored mid-reload"); // pressed every step
    if (w.update(DT)) refillAt = i * DT;
    if (refillAt === null) assert.equal(w.reloading, true);
  }
  assert.ok(refillAt !== null && Math.abs(refillAt - 0.8) <= DT + 1e-9, `refilled at ${refillAt}`);
});

test('reload spin: starts at 0, winds back, whips a full turn, lands exactly on 360', () => {
  assert.equal(reloadSpinDeg(0), 0);
  assert.equal(reloadSpinDeg(1), 360);
  const samples = Array.from({ length: 1001 }, (_, i) => reloadSpinDeg(i / 1000));
  assert.ok(Math.min(...samples) < -10, 'winds back against the turn first');
  assert.ok(Math.max(...samples) > 360, 'overshoots before settling');
  for (let i = 1; i < samples.length; i++) {
    assert.ok(Math.abs(samples[i] - samples[i - 1]) < 6, `smooth at ${i / 1000}: ${samples[i - 1]} → ${samples[i]}`);
  }
  // Ends where it started (mod 360): the pointer is back on its aim, no jump.
  assert.equal(reloadSpinDeg(1) % 360, 0);
});

test('the spin is a pure function of reload progress; idle weapon has no spin', () => {
  const w = gun();
  assert.equal(w.spinDeg, 0);
  emptyIt(w);
  w.reload();
  run(w, 0.4);
  assert.ok(Math.abs(w.spinDeg - reloadSpinDeg(0.4 / 0.8)) < 1, 'matches the curve');
  run(w, 0.5);
  assert.equal(w.spinDeg, 0);
});

test('a new round gives a fresh, full, idle weapon', () => {
  const s = new GameState(CONFIG);
  s.startSession();
  s.weapon.fire(); s.weapon.fire();
  s.weapon.reload();
  s.startSession();
  assert.equal(s.ammo, 6);
  assert.equal(s.weapon.reloading, false);
});
