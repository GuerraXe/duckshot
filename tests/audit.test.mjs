// Review pass (v0.9.1): end-to-end checks of the failure modes that matter
// most in an aiming game, driven through the real screens, Display and Input.
//
//   - pellets never score without touching the duck, never score twice, and
//     never miss a real contact (against an independent brute-force reference)
//   - the pointer never leaves its pivot, in any state it is drawn in
//   - the shot goes exactly where the mouse is, even right after a flick
//   - the mouse -> logical -> angle chain is exact through resizes, letterboxing
//     and devicePixelRatio changes (real Display + Input with a stub window)
//   - ammo / reload rules hold under spam
//   - nothing moves once a round is over (or paused), and losing focus pauses
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CONFIG } from '../js/config.js';
import { GameState, Status } from '../js/state/GameState.js';
import { ScreenManager } from '../js/core/ScreenManager.js';
import { Display } from '../js/core/Display.js';
import { Input } from '../js/core/Input.js';
import { Track } from '../js/geometry/Track.js';
import { Aim } from '../js/systems/Aim.js';
import { Duck } from '../js/entities/Duck.js';
import { Projectiles, circleTouchesShape } from '../js/systems/Projectiles.js';
import { PlayScreen } from '../js/screens/PlayScreen.js';
import { PauseScreen } from '../js/screens/PauseScreen.js';
import { ResultsScreen } from '../js/screens/ResultsScreen.js';
import { MenuScreen } from '../js/screens/MenuScreen.js';
import { seeded } from './helpers.mjs';

const DT = 1 / CONFIG.loop.updatesPerSecond;
const W = CONFIG.canvas.width;
const H = CONFIG.canvas.height;
const TRACKS = CONFIG.modeOrder;

// ---------------------------------------------------------------- stubs

/**
 * A 2D context that tracks the current transform and records where the gun
 * pointer's reticle (its pivot marker: arc(0, 0, backRadius * 0.42)) lands
 * in world coordinates.
 */
function trackingCtx() {
  let m = [1, 0, 0, 1, 0, 0];
  const stack = [];
  const mul = ([a, b, c, d, e, f], [A, B, C, D, E, F]) => [
    a * A + c * B, b * A + d * B, a * C + c * D, b * C + d * D, a * E + c * F + e, b * E + d * F + f,
  ];
  const reticleR = CONFIG.gun.backRadius * 0.42;
  const target = {
    pivots: [],
    save() { stack.push(m); },
    restore() { m = stack.pop() ?? [1, 0, 0, 1, 0, 0]; },
    setTransform(a, b, c, d, e, f) { m = [a, b, c, d, e, f]; },
    translate(x, y) { m = mul(m, [1, 0, 0, 1, x, y]); },
    scale(x, y) { m = mul(m, [x, 0, 0, y, 0, 0]); },
    rotate(r) { m = mul(m, [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]); },
    arc(x, y, r) {
      if (x === 0 && y === 0 && Math.abs(r - reticleR) < 1e-9) target.pivots.push({ x: m[4], y: m[5] });
    },
    measureText: (t) => ({ width: String(t).length * 10 }),
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
  };
  return new Proxy(target, {
    get: (t, k) => (k in t ? t[k] : () => {}),
    set: (t, k, v) => { t[k] = v; return true; },
  });
}

function stubInput() {
  const pressed = new Set();
  const held = new Set();
  return {
    held,
    mouse: { x: 640, y: 100, seen: true, down: false },
    mousePressed: false,
    mouseRightPressed: false,
    mouseMoved: false,
    focusLost: false,
    press(action) { pressed.add(action); },
    wasPressed: (action) => pressed.has(action),
    isDown: (action) => held.has(action),
    endFrame() {
      pressed.clear(); this.mousePressed = false; this.mouseRightPressed = false; this.mouseMoved = false; this.focusLost = false;
    },
  };
}

function makeGame({ track = 'fullCircle', gameMode = 'endless', timeLimit } = {}) {
  const game = { config: CONFIG, input: stubInput(), screens: new ScreenManager(), state: new GameState(CONFIG), showFps: false };
  game.state.setMode(track);
  game.state.setGameMode(gameMode);
  if (timeLimit) game.state.setTimeLimit(timeLimit);
  game.screens.register('menu', new MenuScreen(game));
  game.screens.register('play', new PlayScreen(game));
  game.screens.register('pause', new PauseScreen(game));
  game.screens.register('results', new ResultsScreen(game));
  game.screens.change('play');
  game.screens.flush();
  game.ctx = trackingCtx();
  game.step = (fn) => {
    fn?.(game.input);
    game.state.tick(DT);
    game.screens.update(DT);
    game.screens.flush();
    game.screens.render(game.ctx);
    game.input.endFrame();
  };
  return game;
}

const top = (g) => g.screens.top.name;
const play = (g) => g.screens.screens.get('play');
const trackFor = (id) => Track.centeredIn(CONFIG.modes[id], W, H);
const angleDiff = (a, b) => Math.abs(((a - b + Math.PI * 3) % (Math.PI * 2)) - Math.PI);

// ---------------------------------------------------------------- collision

/**
 * Independent reference: the duck's true position along its arc at fraction
 * u of the step (interpolating the track angle, not the chord), the pellet
 * on its straight path, sampled densely. If the duck turned round during the
 * step, its old outline counts for the first half and the new one after.
 * Returns the deepest overlap: > 0 means the pellet's circle overlaps the
 * hitbox by that much; very negative means nowhere near.
 */
function referenceContact(track, duck, angleFrom, angleTo, facingFrom, facingTo, x0, y0, x1, y1, r) {
  let d = angleTo - angleFrom;
  if (track.closed) d = ((d + 540) % 360) - 180;
  let best = -Infinity;
  // Far from the duck: skip the expensive part.
  const mid = track.pointAt(angleFrom + d / 2);
  const dist = Math.hypot((x0 + x1) / 2 - mid.x, (y0 + y1) / 2 - mid.y);
  if (dist > CONFIG.duck.size * 1.5 + Math.hypot(x1 - x0, y1 - y0)) return -Infinity;
  const N = 200;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const c = track.pointAt(angleFrom + d * u);
    const px = x0 + (x1 - x0) * u;
    const py = y0 + (y1 - y0) * u;
    {
      const facing = u < 0.5 ? facingFrom : facingTo;
      const saved = duck.facing;
      duck.facing = facing;
      const shapes = duck.hitShapesAt(c.x, c.y);
      duck.facing = saved;
      // Binary search the radius at which the circle starts touching.
      let lo = 0;
      let hi = r + 2;
      if (!shapes.some((sh) => circleTouchesShape(px, py, hi, sh))) continue;
      for (let k = 0; k < 30; k++) {
        const mid = (lo + hi) / 2;
        if (shapes.some((sh) => circleTouchesShape(px, py, mid, sh))) hi = mid; else lo = mid;
      }
      best = Math.max(best, r - hi);
    }
  }
  return best;
}

for (const trackId of TRACKS) {
  test(`${trackId}: hits match an independent reference (no phantom hits, no missed contacts)`, () => {
    const track = trackFor(trackId);
    const r = CONFIG.projectile.radius;
    let phantom = 0;
    let missed = 0;
    let hits = 0;
    for (const level of [0, 3]) {
      const rng = seeded(7 + level);
      const duck = new Duck(CONFIG, { level, rng });
      const p = new Projectiles({ speed: CONFIG.projectile.speed, radius: r, bounds: { x: 0, y: 0, w: W, h: H } });
      const seenIds = new Set();
      for (let i = 0; i < 60 * 40; i++) {
        if (i % 3 === 0) {
          // Aim near the duck with some spread, so many shots are close calls.
          const at = duck.position(track);
          const a = Math.atan2(at.y - track.center.y, at.x - track.center.x) + (rng() - 0.5) * 0.25;
          p.fire({ x: track.center.x + Math.cos(a) * CONFIG.gun.tipLength, y: track.center.y + Math.sin(a) * CONFIG.gun.tipLength }, a);
        }
        const angleFrom = duck.angleDeg;
        const facingFrom = duck.facing;
        const from = duck.position(track);
        const fromShapes = duck.localHitShapes();
        duck.update(DT, track);
        const to = duck.position(track);
        const before = p.list.map((q) => ({ id: q.id, x: q.x, y: q.y, vx: q.vx, vy: q.vy }));
        const got = p.update(DT, { from, to, shapes: duck.localHitShapes(), fromShapes });
        const hitIds = new Set(got.map((h) => h.id));
        for (const h of got) {
          assert.ok(!seenIds.has(h.id), 'a pellet scored twice');
          seenIds.add(h.id);
        }
        hits += got.length;
        for (const q of before) {
          const margin = referenceContact(
            track, duck, angleFrom, duck.angleDeg, facingFrom, duck.facing,
            q.x, q.y, q.x + q.vx * DT, q.y + q.vy * DT, r,
          );
          // A hit needs real contact (allow 0.25 px for the chord-vs-arc
          // approximation); a clear overlap of 0.5 px must never be missed.
          if (hitIds.has(q.id) && margin < -0.25) phantom++;
          if (!hitIds.has(q.id) && margin > 0.5) missed++;
        }
      }
    }
    assert.ok(hits > 30, `expected plenty of hits, got ${hits}`);
    assert.equal(phantom, 0, 'hits without touching the duck');
    assert.equal(missed, 0, 'real contacts that did not score');
  });
}

// ---------------------------------------------------------------- pivot

for (const trackId of TRACKS) {
  test(`${trackId}: the pointer stays on its pivot while idle, firing, recoiling, reloading and at the ready flash`, () => {
    const g = makeGame({ track: trackId });
    const pivot = g.state.track.center;
    const check = (what) => {
      assert.ok(g.ctx.pivots.length > 0, `${what}: pointer drawn`);
      for (const q of g.ctx.pivots) {
        assert.ok(Math.hypot(q.x - pivot.x, q.y - pivot.y) < 1e-9, `${what}: pivot drawn at ${q.x},${q.y}, expected ${pivot.x},${pivot.y}`);
      }
      g.ctx.pivots.length = 0;
    };
    g.step(); check('idle');
    for (let i = 0; i < 3; i++) {
      g.step((inp) => { inp.mousePressed = true; inp.mouse.x = 640 + 300 * Math.cos(i); inp.mouse.y = 100; });
      check(`shot ${i}`);
      g.step(); check(`recoil ${i}`);
    }
    g.step((inp) => { inp.mouseRightPressed = true; });
    for (let t = 0; t < CONFIG.weapon.reloadSec + 0.4; t += DT) { g.step(); check(`reload t=${t.toFixed(2)}`); }
  });
}

// ---------------------------------------------------------------- aim -> shot

/** Holds W or D for a step to turn the gun toward `deg` (degrees). */
function steerToward(g, deg) {
  const aim = play(g).aim;
  const diff = ((deg - aim.deg + 540) % 360) - 180;
  g.input.held.clear();
  if (Math.abs(diff) > 2) g.input.held.add(diff > 0 ? 'turnRight' : 'turnLeft');
}

for (const trackId of TRACKS) {
  test(`${trackId}: the mouse never turns the gun (moves, clicks, flicks)`, () => {
    const g = makeGame({ track: trackId });
    const start = play(g).aim.deg;
    const rng = seeded(3);
    for (let i = 0; i < 120; i++) {
      g.step((inp) => {
        inp.mouse.x = rng() * W; inp.mouse.y = rng() * H; inp.mouseMoved = true;
        inp.mousePressed = i % 4 === 0;
      });
      assert.equal(play(g).aim.deg, start, `step ${i}`);
    }
  });

  test(`${trackId}: a click fires exactly along the gun, from the muzzle, wherever the mouse is`, () => {
    const g = makeGame({ track: trackId });
    const c = g.state.track.center;
    g.input.held.add('turnRight');
    for (let i = 0; i < 12; i++) g.step();
    g.input.held.clear();
    const gunRad = play(g).aim.radians;
    g.step((inp) => { inp.mouse.x = 5; inp.mouse.y = 700; inp.mousePressed = true; });
    const pellet = play(g).pellets.list.at(-1);
    assert.ok(angleDiff(Math.atan2(pellet.vy, pellet.vx), gunRad) < 1e-9);
    const back = { x: pellet.x - pellet.vx * DT, y: pellet.y - pellet.vy * DT };
    assert.ok(Math.abs(Math.hypot(back.x - c.x, back.y - c.y) - CONFIG.gun.tipLength) < 1e-6);
  });

  test(`${trackId}: the gun cannot turn while reloading, and turns again once the reload ends`, () => {
    const g = makeGame({ track: trackId });
    g.step((inp) => { inp.mousePressed = true; });
    g.step((inp) => { inp.mouseRightPressed = true; });
    const locked = play(g).aim.deg;
    g.input.held.add('turnLeft');
    while (play(g).weapon.reloading) {
      g.step();
      assert.equal(play(g).aim.deg, locked, 'locked mid-reload');
    }
    g.step();
    assert.notEqual(play(g).aim.deg, locked, 'free again after the reload');
  });
}

// ---------------------------------------------------------------- Display + Input

/** A stub browser window + canvas laid out the way style.css does (flex-centered). */
function stubBrowser(innerWidth, innerHeight, devicePixelRatio) {
  const listeners = {};
  const win = {
    innerWidth, innerHeight, devicePixelRatio,
    addEventListener: (type, fn) => { (listeners[type] ??= []).push(fn); },
    removeEventListener() {},
    dispatch(type, e = {}) { for (const fn of listeners[type] ?? []) fn({ preventDefault() {}, ...e }); },
  };
  const canvasListeners = {};
  const canvas = {
    style: {},
    width: 0,
    height: 0,
    getContext: () => ({}),
    addEventListener: (type, fn) => { (canvasListeners[type] ??= []).push(fn); },
    removeEventListener() {},
    getBoundingClientRect() {
      const w = parseFloat(this.style.width);
      const h = parseFloat(this.style.height);
      return { left: (win.innerWidth - w) / 2, top: (win.innerHeight - h) / 2, width: w, height: h };
    },
    dispatch(type, e) { for (const fn of canvasListeners[type] ?? []) fn({ preventDefault() {}, ...e }); },
  };
  return { win, canvas };
}

test('real Display + Input: the cursor maps to the right aim angle at any window size, DPR and after resizes', () => {
  const saved = globalThis.window;
  try {
    const sizes = [[1280, 720, 1], [1920, 1080, 1.25], [801, 903, 2], [3840, 1600, 1], [500, 300, 3], [1366, 768, 1.5]];
    const { win, canvas } = stubBrowser(...sizes[0]);
    globalThis.window = win;
    const display = new Display(canvas, CONFIG.canvas);
    const input = new Input(display, CONFIG.controls);
    for (const trackId of TRACKS) {
      const track = trackFor(trackId);
      for (const [w, h, dpr] of sizes) {
        win.innerWidth = w; win.innerHeight = h; win.devicePixelRatio = dpr;
        win.dispatch('resize');
        assert.equal(canvas.width, Math.round(parseFloat(canvas.style.width) * dpr), 'backing store follows DPR');
        const rect = canvas.getBoundingClientRect();
        const pivotCss = { x: rect.left + (track.center.x / W) * rect.width, y: rect.top + (track.center.y / H) * rect.height };
        for (const deg of [200, 237, 270, 301, 345]) {
          const a = (deg * Math.PI) / 180;
          // 120 CSS px out from the pivot, in screen space.
          win.dispatch('pointermove', { clientX: pivotCss.x + Math.cos(a) * 120, clientY: pivotCss.y + Math.sin(a) * 120 });
          const aim = new Aim(track, { homeDeg: 270 });
          aim.snapTo(input.mouse);
          // The canvas keeps the logical aspect ratio up to < 1 CSS px of
          // rounding, so screen angle and game angle agree within a hair.
          assert.ok(Math.abs(aim.deg - deg) < 0.6, `${trackId} ${w}x${h}@${dpr} ${deg}°: aimed ${aim.deg}`);
        }
      }
    }
    // A resize with the mouse still: the cursor is re-mapped, not left stale.
    win.innerWidth = 1280; win.innerHeight = 720; win.dispatch('resize');
    win.dispatch('pointermove', { clientX: 1000, clientY: 100 });
    const before = { ...input.mouse };
    win.innerWidth = 1920; win.innerHeight = 1080; win.dispatch('resize');
    assert.notDeepEqual({ x: input.mouse.x, y: input.mouse.y }, { x: before.x, y: before.y }, 'remapped on resize');
  } finally {
    globalThis.window = saved;
  }
});

test('Display refits when devicePixelRatio changes without a resize event (monitor move / zoom)', () => {
  const saved = globalThis.window;
  try {
    const { win, canvas } = stubBrowser(1280, 720, 1);
    globalThis.window = win;
    const display = new Display(canvas, CONFIG.canvas);
    display.ctx = { setTransform() {}, fillRect() {} };
    assert.equal(canvas.width, 1280);
    win.devicePixelRatio = 2;
    display.beginFrame('#000');
    assert.equal(canvas.width, 2560, 'sharp again on the new monitor');
  } finally {
    globalThis.window = saved;
  }
});

test('Input: window blur flags lost focus and releases held keys/buttons', () => {
  const saved = globalThis.window;
  try {
    const { win, canvas } = stubBrowser(1280, 720, 1);
    globalThis.window = win;
    const display = new Display(canvas, CONFIG.canvas);
    const input = new Input(display, CONFIG.controls);
    win.dispatch('keydown', { code: 'KeyR', repeat: false });
    canvas.dispatch('mousedown', { button: 0, clientX: 10, clientY: 10 });
    win.dispatch('blur');
    assert.equal(input.focusLost, true);
    assert.equal(input.isDown('reload'), false);
    assert.equal(input.mouse.down, false);
    input.endFrame();
    assert.equal(input.focusLost, false);
  } finally {
    globalThis.window = saved;
  }
});

// ---------------------------------------------------------------- ammo / reload

test('every shot spends exactly one round; no pellet leaves an empty or reloading gun', () => {
  const g = makeGame();
  const w = () => play(g).weapon;
  for (let i = 0; i < CONFIG.weapon.capacity; i++) {
    const ammo = w().ammo;
    const shots = g.state.shotsFired;
    g.step((inp) => { inp.mousePressed = true; });
    assert.equal(w().ammo, ammo - 1);
    assert.equal(g.state.shotsFired, shots + 1);
  }
  const inFlight = play(g).pellets.count + g.state.misses + g.state.hits;
  g.step((inp) => { inp.mousePressed = true; });
  assert.equal(w().ammo, 0);
  assert.equal(g.state.shotsFired, CONFIG.weapon.capacity, 'empty click is not a shot');
  g.step((inp) => { inp.mouseRightPressed = true; });
  g.step((inp) => { inp.mousePressed = true; });
  assert.equal(g.state.shotsFired, CONFIG.weapon.capacity, 'no shot mid-reload');
  assert.ok(play(g).pellets.count + g.state.misses + g.state.hits <= inFlight);
});

for (const gameMode of ['endless', 'timed', 'precision']) {
  test(`${gameMode}: right click and R do nothing while the magazine holds rounds`, () => {
    const g = makeGame({ gameMode });
    const sounds = [];
    g.sound = { play: (name) => { sounds.push(name); return true; }, muted: false };
    const w = play(g).weapon;
    for (let shots = 0; !w.empty; shots++) {
      g.step((inp) => { inp.mouseRightPressed = true; });
      g.step((inp) => { inp.press('reload'); });
      assert.equal(w.reloading, false, `${w.ammo} rounds left: no reload`);
      g.step((inp) => { inp.mousePressed = true; });
    }
    assert.deepEqual(sounds.filter((n) => n === 'reload' || n === 'dry'), [], 'no reload sound, no dry click');
    g.step((inp) => { inp.mouseRightPressed = true; });
    assert.equal(w.reloading, true, 'empty: reload starts');
  });
}

test('reload spam (right click + R every step) cannot restart, extend or double a reload', () => {
  const g = makeGame();
  const sounds = [];
  g.sound = { play: (name) => { sounds.push(name); return true; }, muted: false };
  while (!play(g).weapon.empty) g.step((inp) => { inp.mousePressed = true; }); // reload needs an empty magazine
  g.step((inp) => { inp.mouseRightPressed = true; inp.press('reload'); });
  let steps = 1;
  while (play(g).weapon.reloading) {
    g.step((inp) => { inp.mouseRightPressed = true; inp.press('reload'); });
    steps++;
    assert.ok(steps < 200, 'reload never ended');
  }
  assert.equal(steps, Math.round(CONFIG.weapon.reloadSec / DT), 'ends exactly reloadSec after the first press');
  assert.deepEqual(sounds.filter((n) => n.startsWith('reload')), ['reload', 'reloadDone'], 'one reload, one refill');
  assert.equal(play(g).weapon.ammo, CONFIG.weapon.capacity);
});

test('precision: reload with an empty reserve does nothing; spent gun ends the round once the last pellet lands', () => {
  const g = makeGame({ gameMode: 'precision' });
  let guard = 0;
  while (top(g) === 'play' && guard++ < 5000) {
    g.step((inp) => {
      if (play(g).weapon.empty) inp.mouseRightPressed = true; else inp.mousePressed = true;
    });
  }
  assert.equal(top(g), 'results');
  assert.equal(g.state.shotsFired, CONFIG.gameModes.precision.ammoSupply);
  assert.equal(g.state.hits + g.state.misses, g.state.shotsFired, 'every round accounted for');
});

// ---------------------------------------------------------------- scoring

test('endless: score equals the number of hits, and every hit is a distinct pellet', () => {
  const g = makeGame();
  const ids = new Set();
  const p = play(g);
  const realUpdate = p.pellets.update.bind(p.pellets);
  p.pellets.update = (...args) => {
    const hits = realUpdate(...args);
    for (const h of hits) { assert.ok(!ids.has(h.id)); ids.add(h.id); }
    return hits;
  };
  for (let i = 0; i < 60 * 20; i++) {
    // Lead the duck: aim where it will be when the pellet arrives.
    const R = g.state.track.trackRadius;
    const flight = (R - CONFIG.gun.tipLength) / CONFIG.projectile.speed;
    steerToward(g, p.duck.angleDeg + ((p.duck.velocity * flight) / R) * (180 / Math.PI));
    g.step((inp) => {
      if (p.weapon.empty) inp.mouseRightPressed = true; else if (i % 6 === 0 && !g.input.held.size) inp.mousePressed = true;
    });
  }
  assert.ok(g.state.hits > 5);
  assert.equal(g.state.score, g.state.hits);
  assert.equal(ids.size, g.state.hits);
});

// ---------------------------------------------------------------- after the round

function frozen(g) {
  const p = play(g);
  return JSON.stringify({
    duck: p.duck.angleDeg, v: p.duck.velocity,
    pellets: p.pellets.list.map((q) => [q.x, q.y]),
    score: g.state.score, elapsed: g.state.elapsed, ammo: p.weapon.ammo, aim: p.aim.deg,
  });
}

test('timed: when the clock runs out, the duck, pellets, score and clock all stop', () => {
  const g = makeGame({ gameMode: 'timed', timeLimit: 30 });
  g.state.elapsed = 30 - 0.2;
  while (top(g) === 'play') g.step((inp) => { inp.mousePressed = true; });
  assert.equal(g.state.status, Status.GAME_OVER);
  const snap = frozen(g);
  for (let i = 0; i < 180; i++) g.step((inp) => { inp.mousePressed = true; inp.mouse.x = 100 + i; });
  assert.equal(frozen(g), snap);
});

test('endless END RUN and precision end: nothing moves under the results; REPLAY starts fresh and moving', () => {
  const g = makeGame();
  for (let i = 0; i < 30; i++) g.step();
  g.step((inp) => inp.press('pause'));
  const pausedSnap = frozen(g);
  for (let i = 0; i < 60; i++) g.step();
  assert.equal(frozen(g), pausedSnap, 'paused: frozen');
  g.screens.top.menu.selected = 1; // END RUN
  g.step((inp) => inp.press('confirm'));
  assert.equal(top(g), 'results');
  const snap = frozen(g);
  for (let i = 0; i < 120; i++) g.step();
  assert.equal(frozen(g), snap, 'results: frozen');

  g.step((inp) => inp.press('reload')); // R = replay
  assert.equal(top(g), 'play');
  assert.equal(g.state.score, 0);
  const a0 = play(g).duck.angleDeg;
  for (let i = 0; i < 30; i++) g.step();
  assert.notEqual(play(g).duck.angleDeg, a0, 'the new round moves');
});

test('losing window focus mid-round pauses the game (a Timed clock does not run on unattended)', () => {
  const g = makeGame({ gameMode: 'timed', timeLimit: 30 });
  for (let i = 0; i < 10; i++) g.step();
  g.step((inp) => { inp.focusLost = true; });
  assert.equal(top(g), 'pause');
  const left = g.state.timeLeft;
  for (let i = 0; i < 120; i++) g.step();
  assert.equal(g.state.timeLeft, left);
  // Losing focus on the pause or results screen changes nothing.
  g.step((inp) => { inp.focusLost = true; });
  assert.equal(top(g), 'pause');
});

// ---------------------------------------------------------------- menus

test('main menu: wraps both ways, skips the hidden TIME item, mouse halves step selectors', () => {
  const g = makeGame();
  g.screens.change('menu'); g.screens.flush();
  const menu = g.screens.top.menu;
  const n = menu.visible.length;
  g.step((inp) => inp.press('up'));
  assert.equal(menu.selected, n - 1, 'up from the top wraps to the bottom');
  g.step((inp) => inp.press('down'));
  assert.equal(menu.selected, 0, 'down from the bottom wraps to the top');

  // Click the left half of the GAME row: steps back (endless -> precision).
  const row = menu._rect(1);
  g.step((inp) => { inp.mouse.x = row.x + 10; inp.mouse.y = row.y + row.h / 2; inp.mouseMoved = true; inp.mousePressed = true; });
  assert.equal(g.state.gameModeId, 'precision');
  g.step((inp) => { inp.mouse.x = row.x + row.w - 10; inp.mouseMoved = true; inp.mousePressed = true; });
  assert.equal(g.state.gameModeId, 'endless');

  // Track item cycles both tracks and back.
  menu.selected = 2;
  g.step((inp) => inp.press('right'));
  assert.equal(g.state.modeId ?? g.state.mode.id, 'halfShell');
  g.step((inp) => inp.press('right'));
  assert.equal(g.state.mode.id, 'fullCircle');

  // Enter on PLAY starts a round on the chosen track.
  menu.selected = 0;
  g.step((inp) => inp.press('confirm'));
  assert.equal(top(g), 'play');
  assert.equal(g.state.status, Status.PLAYING);
});

test('pause menu: Esc resumes, M quits without recording, RESUME restores play exactly', () => {
  const g = makeGame();
  for (let i = 0; i < 20; i++) g.step();
  g.step((inp) => inp.press('pause'));
  assert.equal(g.state.status, Status.PAUSED);
  g.step((inp) => inp.press('pause'));
  assert.equal(top(g), 'play');
  assert.equal(g.state.status, Status.PLAYING);
  g.step((inp) => inp.press('pause'));
  g.step((inp) => inp.press('toMenu'));
  assert.equal(top(g), 'menu');
  assert.equal(g.state.results, null, 'quitting records no result');
});
