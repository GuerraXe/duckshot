// v0.9.2: W / D turn the gun, a solid white duck, and faster, more erratic
// duck movement.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CONFIG } from '../js/config.js';
import { GameState } from '../js/state/GameState.js';
import { ScreenManager } from '../js/core/ScreenManager.js';
import { Track } from '../js/geometry/Track.js';
import { Aim } from '../js/systems/Aim.js';
import { Duck } from '../js/entities/Duck.js';
import { PlayScreen } from '../js/screens/PlayScreen.js';
import { PauseScreen } from '../js/screens/PauseScreen.js';
import { ResultsScreen } from '../js/screens/ResultsScreen.js';
import { MenuScreen } from '../js/screens/MenuScreen.js';
import { seeded } from './helpers.mjs';

const DT = 1 / CONFIG.loop.updatesPerSecond;
const SPEED = CONFIG.gun.keyTurnDegPerSec;
const trackFor = (id) => Track.centeredIn(CONFIG.modes[id], CONFIG.canvas.width, CONFIG.canvas.height);

function stubInput() {
  const pressed = new Set();
  const held = new Set();
  return {
    mouse: { x: 640, y: 100, seen: true, down: false },
    mousePressed: false, mouseRightPressed: false, mouseMoved: false, focusLost: false,
    held,
    press(action) { pressed.add(action); },
    wasPressed: (action) => pressed.has(action),
    isDown: (action) => held.has(action),
    endFrame() { pressed.clear(); this.mousePressed = false; this.mouseRightPressed = false; this.mouseMoved = false; },
  };
}

function makeGame(track = 'fullCircle') {
  const game = { config: CONFIG, input: stubInput(), screens: new ScreenManager(), state: new GameState(CONFIG), showFps: false };
  game.state.setMode(track);
  game.state.setGameMode('endless');
  for (const [name, S] of [['menu', MenuScreen], ['play', PlayScreen], ['pause', PauseScreen], ['results', ResultsScreen]]) {
    game.screens.register(name, new S(game));
  }
  game.screens.change('play');
  game.screens.flush();
  game.step = (fn) => {
    fn?.(game.input);
    game.state.tick(DT);
    game.screens.update(DT);
    game.screens.flush();
    game.input.endFrame();
  };
  game.play = game.screens.screens.get('play');
  return game;
}

// ---------------------------------------------------------------- W / D

test('W / D are bound to turning the gun left / right', () => {
  assert.deepEqual(CONFIG.controls.turnLeft, ['KeyW']);
  assert.deepEqual(CONFIG.controls.turnRight, ['KeyD']);
});

test('Aim.turn on the ring: D clockwise, W counter-clockwise, at the set speed, wrapping past 0°/360°', () => {
  const aim = new Aim(trackFor('fullCircle'), { homeDeg: 270 });
  aim.turn(0.5, 1, SPEED);
  assert.ok(Math.abs(aim.deg - (270 + SPEED * 0.5 - 360 * (270 + SPEED * 0.5 >= 360))) < 1e-9);
  const before = aim.deg;
  for (let i = 0; i < 60; i++) aim.turn(DT, -1, SPEED); // one second left
  const moved = ((before - aim.deg) % 360 + 360) % 360;
  assert.ok(Math.abs(moved - SPEED) < 1e-6, `turned ${moved}°`);
  assert.ok(aim.deg >= 0 && aim.deg < 360);
});

test('Aim.turn on the arch stops exactly at both ends', () => {
  const t = trackFor('halfShell');
  const aim = new Aim(t, { homeDeg: 270 });
  for (let i = 0; i < 600; i++) aim.turn(DT, -1, SPEED);
  assert.equal(aim.deg, t.arcStartDeg);
  for (let i = 0; i < 600; i++) aim.turn(DT, 1, SPEED);
  assert.equal(aim.deg, t.arcEndDeg);
});

for (const trackId of ['fullCircle', 'halfShell']) {
  test(`${trackId}: holding D turns the gun right and W left at the set speed; the shot follows the gun`, () => {
    const g = makeGame(trackId);
    const start = g.play.aim.deg;
    g.input.held.add('turnRight');
    for (let i = 0; i < 15; i++) g.step();
    g.input.held.delete('turnRight');
    const right = g.play.aim.deg;
    assert.ok(Math.abs(right - start - SPEED * 15 * DT) < 1e-6, `D: ${start} -> ${right}`);
    for (let i = 0; i < 30; i++) g.step((inp) => { inp.mouseMoved = true; inp.mouse.x = 10 * i; });
    assert.equal(g.play.aim.deg, right, 'released keys: the gun holds; the mouse does nothing');

    g.step((inp) => { inp.mousePressed = true; });
    const p = g.play.pellets.list.at(-1);
    const heading = (Math.atan2(p.vy, p.vx) * 180) / Math.PI;
    assert.ok(Math.abs(((heading - right + 540) % 360) - 180) < 1e-9, 'shot follows the gun');

    g.input.held.add('turnLeft');
    for (let i = 0; i < 30; i++) g.step();
    g.input.held.delete('turnLeft');
    assert.ok(Math.abs(g.play.aim.deg - (right - SPEED * 30 * DT)) < 1e-6, 'W turns left');
  });
}

test('W and D together cancel out', () => {
  const g = makeGame();
  for (let i = 0; i < 10; i++) g.step();
  const start = g.play.aim.deg;
  g.input.held.add('turnLeft');
  g.input.held.add('turnRight');
  for (let i = 0; i < 20; i++) g.step();
  assert.ok(Math.abs(g.play.aim.deg - start) < 1e-9);
});

// ---------------------------------------------------------------- duck look

test('the duck is one solid white: body, wing, beak and eye share one color', () => {
  const { duck, duckDetail, duckBeak, duckEye } = CONFIG.colors;
  assert.match(duck, /^#f/i);
  assert.deepEqual(new Set([duck, duckDetail, duckBeak, duckEye]).size, 1);
});

// ---------------------------------------------------------------- harder duck

test('every level is faster and busier than before v0.9.2', () => {
  // The v0.9.1 values, level by level.
  const old = [
    { speedMax: 170, burstSpeed: 260, accel: 160, holdMax: 3.0, reverse: 0.18, burst: 0.08 },
    { speedMax: 220, burstSpeed: 340, accel: 220, holdMax: 2.4, reverse: 0.22, burst: 0.15 },
    { speedMax: 270, burstSpeed: 430, accel: 300, holdMax: 1.8, reverse: 0.26, burst: 0.22 },
    { speedMax: 320, burstSpeed: 520, accel: 380, holdMax: 1.4, reverse: 0.30, burst: 0.28 },
  ];
  CONFIG.difficulty.levels.forEach((lv, i) => {
    const o = old[i];
    assert.ok(lv.speed.max >= o.speedMax * 1.25, `${lv.name} cruise`);
    assert.ok(lv.burstSpeed >= o.burstSpeed * 1.25, `${lv.name} bursts`);
    assert.ok(lv.accel > o.accel && lv.holdSec.max < o.holdMax, `${lv.name} snappier, shorter patterns`);
    assert.ok(lv.reverseChance > o.reverse && lv.burstChance > o.burst, `${lv.name} more erratic`);
  });
});

for (const trackId of ['fullCircle', 'halfShell']) {
  test(`${trackId}: at every level the duck sweeps the whole track, fast and erratically`, () => {
    const track = trackFor(trackId);
    for (const level of [0, 1, 2, 3]) {
      const duck = new Duck(CONFIG, { level, rng: seeded(20 + level) });
      const bins = new Set();
      const BIN = 10; // degrees
      let dist = 0;
      let turns = 0;
      let lastSign = Math.sign(duck.velocity);
      const speeds = [];
      const secs = 30;
      for (let i = 0; i < secs * 60; i++) {
        duck.update(DT, track);
        bins.add(Math.floor((duck.angleDeg - track.arcStartDeg) / BIN));
        dist += Math.abs(duck.velocity) * DT;
        speeds.push(Math.abs(duck.velocity));
        const sgn = Math.sign(duck.velocity);
        if (sgn !== 0 && sgn !== lastSign) { turns++; lastSign = sgn; }
      }
      const want = Math.ceil(track.spanDeg / BIN);
      assert.equal(bins.size, want, `${trackId} level ${level}: visited ${bins.size}/${want} parts of the track in ${secs}s`);
      const avg = dist / secs;
      assert.ok(avg > 190, `${trackId} level ${level}: average ${avg.toFixed(0)} px/s`);
      const mean = speeds.reduce((a, b) => a + b, 0) / speeds.length;
      const sd = Math.sqrt(speeds.reduce((a, b) => a + (b - mean) ** 2, 0) / speeds.length);
      assert.ok(sd > 40, `${trackId} level ${level}: speed varies (sd ${sd.toFixed(0)})`);
      assert.ok(turns >= 2, `${trackId} level ${level}: still turns round (${turns})`);
    }
  });
}

test('Half-Shell duck is as hard to track as the Full Circle one: same angular speed, real mid-arch turn-arounds', () => {
  const stats = (trackId, level) => {
    const track = trackFor(trackId);
    let deg = 0;
    let midTurns = 0;
    const secs = 120;
    for (const seed of [1, 2, 3]) {
      const duck = new Duck(CONFIG, { level, rng: seeded(seed) });
      const start = duck.motion._start.bind(duck.motion);
      duck.motion._start = (p) => { if (p === 'reverse') midTurns++; start(p); };
      for (let i = 0; i < secs * 60; i++) {
        duck.update(DT, track);
        deg += ((Math.abs(duck.velocity) * DT) / track.trackRadius) * (180 / Math.PI);
      }
    }
    return { degPerSec: deg / (3 * secs), midPer10s: (midTurns / (3 * secs)) * 10 };
  };
  for (const level of [0, 3]) {
    const ring = stats('fullCircle', level);
    const arch = stats('halfShell', level);
    const ratio = arch.degPerSec / ring.degPerSec;
    assert.ok(ratio > 0.85 && ratio < 1.2, `level ${level}: arch ${arch.degPerSec.toFixed(0)}°/s vs ring ${ring.degPerSec.toFixed(0)}°/s`);
    assert.ok(arch.midPer10s >= ring.midPer10s * 0.8, `level ${level}: arch mid-track turns ${arch.midPer10s.toFixed(2)} vs ring ${ring.midPer10s.toFixed(2)} per 10s`);
  }
});

test('the duck never turns round mid-track before covering most of it', () => {
  const track = trackFor('fullCircle');
  const duck = new Duck(CONFIG, { level: 3, rng: seeded(5) });
  const need = 2 * Math.PI * track.trackRadius * CONFIG.motion.reverseAfterTrackFraction;
  let travelled = Infinity;
  let lastSign = Math.sign(duck.velocity);
  let checked = 0;
  for (let i = 0; i < 60 * 120; i++) {
    duck.update(DT, track);
    travelled += Math.abs(duck.velocity) * DT;
    const sgn = Math.sign(duck.velocity);
    if (sgn !== 0 && sgn !== lastSign) {
      if (Number.isFinite(travelled)) { assert.ok(travelled >= need * 0.95, `turned after ${travelled.toFixed(0)} px`); checked++; }
      travelled = 0;
      lastSign = sgn;
    }
  }
  assert.ok(checked >= 3);
});
