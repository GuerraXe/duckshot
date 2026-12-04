// Game modes (Endless, Timed, Precision), the limited reserve, round end and
// the results screen, driven through the real screens with stub input/canvas.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CONFIG } from '../js/config.js';
import { GameState, Status } from '../js/state/GameState.js';
import { Weapon } from '../js/systems/Weapon.js';
import { Projectiles } from '../js/systems/Projectiles.js';
import { createRules, accuracy, formatClock, EndReason } from '../js/systems/GameModes.js';
import { ScreenManager } from '../js/core/ScreenManager.js';
import { PlayScreen } from '../js/screens/PlayScreen.js';
import { PauseScreen } from '../js/screens/PauseScreen.js';
import { ResultsScreen } from '../js/screens/ResultsScreen.js';
import { MenuScreen } from '../js/screens/MenuScreen.js';
import { ControlsScreen, CONTROL_ROWS } from '../js/screens/ControlsScreen.js';

const DT = 1 / CONFIG.loop.updatesPerSecond;

function state(gameModeId, extra = {}) {
  const s = new GameState(CONFIG);
  s.setGameMode(gameModeId);
  if (extra.timeLimit) s.setTimeLimit(extra.timeLimit);
  s.startSession();
  return s;
}

// ---------------------------------------------------------------- rules

test('every game mode in the menu order has rules', () => {
  assert.deepEqual(CONFIG.gameModeOrder, ['endless', 'timed', 'precision']);
  for (const id of CONFIG.gameModeOrder) assert.equal(createRules(CONFIG, id).id, id);
  assert.throws(() => createRules(CONFIG, 'nope'));
});

test('endless: one point per hit, unlimited reserve, never ends by itself', () => {
  const s = state('endless');
  assert.equal(s.weapon.limited, false);
  s.elapsed = 10_000;
  for (let i = 0; i < 6; i++) s.weapon.fire();
  assert.equal(s.endReason(0), null);
  for (let i = 0; i < 7; i++) s.registerHit();
  assert.equal(s.score, 7);
});

test('timed: configurable limit, clock counts down, ends exactly at the limit', () => {
  for (const limit of CONFIG.gameModes.timed.timeLimits) {
    const s = state('timed', { timeLimit: limit });
    assert.equal(s.rules.timeLimit, limit);
    assert.equal(s.timeLeft, limit);
    s.elapsed = limit - DT;
    assert.equal(s.endReason(0), null);
    assert.ok(Math.abs(s.timeLeft - DT) < 1e-9);
    s.elapsed = limit;
    assert.equal(s.endReason(0), EndReason.TIME_UP);
    assert.equal(s.timeLeft, 0);
  }
  assert.throws(() => new GameState(CONFIG).setTimeLimit(45), 'only listed limits');
});

test('timed: the clock only runs while playing (pause freezes it)', () => {
  const s = state('timed', { timeLimit: 30 });
  s.tick(1);
  s.pause();
  s.tick(5);
  assert.equal(s.timeLeft, 29);
  assert.equal(s.endReason(0), null, 'no end while paused');
});

test('precision: fixed supply = magazine + reserve; reload draws from the reserve', () => {
  const s = state('precision');
  const supply = CONFIG.gameModes.precision.ammoSupply;
  assert.equal(s.weapon.ammo, CONFIG.weapon.capacity);
  assert.equal(s.weapon.reserve, supply - CONFIG.weapon.capacity);
  assert.equal(s.weapon.roundsLeft, supply);
  let fired = 0;
  for (let guard = 0; guard < 10_000 && !s.weapon.spent; guard++) {
    if (s.weapon.fire()) fired++;
    else s.weapon.reload();
    s.weapon.update(DT);
  }
  assert.equal(fired, supply, 'exactly the supply can be fired');
  assert.equal(s.weapon.reload(), false, 'no reload with an empty reserve');
});

test('weapon reserve: a partial reserve gives a partial magazine', () => {
  const w = new Weapon({ capacity: 6, reloadSec: 0.8, reserve: 4 });
  for (let i = 0; i < 6; i++) w.fire();
  w.reload();
  for (let t = 0; t < 1; t += DT) w.update(DT);
  assert.equal(w.ammo, 4);
  assert.equal(w.reserve, 0);
  w.fire();
  w.reload(); // refused
  assert.equal(w.reloading, false);
  assert.equal(w.ammo, 3);
});

test('weapon reserve: no top-ups; a part-full magazine cannot reload, an empty one takes a full load', () => {
  const w = new Weapon({ capacity: 6, reloadSec: 0.8, reserve: 10 });
  w.fire(); w.fire();
  assert.equal(w.reload(), false, 'rounds left: refused even with reserve');
  assert.equal(w.reserve, 10);
  while (w.fire());
  assert.equal(w.reload(), true);
  for (let t = 0; t < 1; t += DT) w.update(DT);
  assert.equal(w.ammo, 6);
  assert.equal(w.reserve, 4);
});

test('precision: consecutive hits multiply points up to the cap; a miss resets', () => {
  const s = state('precision');
  const max = CONFIG.gameModes.precision.streakMax;
  const got = [];
  for (let i = 0; i < max + 2; i++) {
    const before = s.score;
    s.registerHit();
    got.push(s.score - before);
  }
  assert.deepEqual(got, [1, 2, 3, 4, 5, 5, 5].slice(0, max + 2));
  assert.equal(s.bestStreak, max + 2);
  s.registerMiss();
  assert.equal(s.streak, 0);
  const before = s.score;
  s.registerHit();
  assert.equal(s.score - before, 1);
  assert.equal(s.bestStreak, max + 2, 'best streak is kept');
});

test('precision: ends only when every round is spent AND no pellet is still flying', () => {
  const s = state('precision');
  assert.equal(s.endReason(0), null);
  s.weapon.ammo = 0;
  s.weapon.reserve = 0;
  assert.equal(s.endReason(1), null, 'last pellet still flying');
  assert.equal(s.endReason(0), EndReason.OUT_OF_AMMO);
  s.weapon.ammo = 1;
  assert.equal(s.endReason(0), null, 'a round in the magazine keeps it going');
});

test('precision: accuracy bonus = round(score x accuracy); none at 0%', () => {
  const r = createRules(CONFIG, 'precision');
  assert.equal(r.bonus({ score: 40, hits: 10, shotsFired: 20 }), 20);
  assert.equal(r.bonus({ score: 40, hits: 10, shotsFired: 10 }), 40);
  assert.equal(r.bonus({ score: 0, hits: 0, shotsFired: 30 }), 0);
  assert.equal(createRules(CONFIG, 'timed').bonus({ score: 40, hits: 10, shotsFired: 10 }), 0);
});

test('accuracy and clock helpers', () => {
  assert.equal(accuracy(0, 0), 0);
  assert.equal(accuracy(3, 4), 0.75);
  assert.equal(formatClock(60), '1:00');
  assert.equal(formatClock(59.01), '1:00', 'rounds up');
  assert.equal(formatClock(0.2), '0:01');
  assert.equal(formatClock(0), '0:00');
  assert.equal(formatClock(-3), '0:00');
  assert.equal(formatClock(125), '2:05');
});

test('points come only from registerHit (contact), in every mode', () => {
  for (const id of CONFIG.gameModeOrder) {
    const s = state(id);
    s.registerShot(); s.registerShot(); s.registerMiss();
    s.tick(5);
    assert.equal(s.score, 0, `${id}: shots, misses and time score nothing`);
    s.registerHit();
    assert.ok(s.score > 0);
  }
});

test('projectiles count pellets that fly off screen as misses', () => {
  const p = new Projectiles({ speed: 900, radius: 3, bounds: { x: 0, y: 0, w: 100, h: 100 } });
  p.fire({ x: 50, y: 50 }, 0);
  p.fire({ x: 50, y: 50 }, Math.PI);
  let misses = 0;
  for (let i = 0; i < 30; i++) { p.update(DT, null); misses += p.lastMisses; }
  assert.equal(misses, 2);
  assert.equal(p.count, 0);
});

// ---------------------------------------------------------------- results + bests

test('finishSession: summary, bonus, best per game mode + time + track, idempotent', () => {
  const s = state('precision');
  for (let i = 0; i < 4; i++) { s.registerShot(); s.registerHit(); }
  s.registerShot(); s.registerMiss();
  const r = s.finishSession(EndReason.OUT_OF_AMMO);
  assert.equal(r.baseScore, 1 + 2 + 3 + 4);
  assert.equal(r.accuracy, 0.8);
  assert.equal(r.bonus, 8);
  assert.equal(r.score, 18);
  assert.equal(r.hits, 4);
  assert.equal(r.shotsFired, 5);
  assert.equal(r.bestStreak, 4);
  assert.equal(r.reason, EndReason.OUT_OF_AMMO);
  assert.equal(s.status, Status.GAME_OVER);
  assert.equal(s.finishSession(), r, 'second call changes nothing');
  assert.equal(s.score, 18);
  assert.equal(s.bestKey, `precision:${s.modeId}`);

  const t = new GameState(CONFIG);
  t.setGameMode('timed'); t.setTimeLimit(30);
  assert.equal(t.bestKey, `timed30:${t.modeId}`);
  t.setTimeLimit(60);
  assert.equal(t.bestKey, `timed60:${t.modeId}`, 'each clock length has its own best');
});

test('quitting to the menu mid-round records nothing', () => {
  const s = state('endless');
  s.bestScores = {};
  s.registerHit();
  s.endSession();
  assert.equal(s.bestScore, 0);
});

// ---------------------------------------------------------------- screens

/** A canvas context that accepts every call (rendering smoke test). */
function stubCtx() {
  const gradient = () => ({ addColorStop() {} });
  const target = {
    measureText: (t) => ({ width: String(t).length * 10 }),
    createLinearGradient: gradient, createRadialGradient: gradient, createConicGradient: gradient,
  };
  return new Proxy(target, {
    get: (t, k) => (k in t ? t[k] : () => {}),
    set: (t, k, v) => { t[k] = v; return true; },
  });
}

function stubInput() {
  const pressed = new Set();
  return {
    mouse: { x: 640, y: 100, seen: false, down: false },
    mousePressed: false,
    mouseRightPressed: false,
    mouseMoved: false,
    press(action) { pressed.add(action); },
    wasPressed: (action) => pressed.has(action),
    isDown: () => false,
    endFrame() { pressed.clear(); this.mousePressed = false; this.mouseRightPressed = false; this.mouseMoved = false; },
  };
}

function makeGame(gameModeId, timeLimit) {
  const game = { config: CONFIG, input: stubInput(), screens: new ScreenManager(), state: new GameState(CONFIG), showFps: false };
  game.state.setGameMode(gameModeId);
  if (timeLimit) game.state.setTimeLimit(timeLimit);
  game.screens.register('menu', new MenuScreen(game));
  game.screens.register('play', new PlayScreen(game));
  game.screens.register('pause', new PauseScreen(game));
  game.screens.register('results', new ResultsScreen(game));
  game.screens.change('play');
  game.screens.flush();
  const ctx = stubCtx();
  game.step = (fn) => {
    fn?.(game.input);
    game.state.tick(DT);
    game.screens.update(DT);
    game.screens.flush();
    game.screens.render(ctx);
    game.input.endFrame();
  };
  return game;
}

const topName = (g) => g.screens.top.name;

test('timed round on the real screens: clock runs out → results, no shots after time', () => {
  const g = makeGame('timed', 30);
  let steps = 0;
  while (topName(g) === 'play' && steps < 40 * 60) {
    g.step((inp) => { if (steps % 10 === 0) inp.mousePressed = true; if (steps % 70 === 0) inp.mouseRightPressed = true; });
    steps++;
  }
  assert.equal(topName(g), 'results');
  assert.ok(Math.abs(steps * DT - 30) <= 2 * DT, `ended at ${steps * DT}s`);
  const r = g.state.results;
  assert.equal(r.reason, EndReason.TIME_UP);
  assert.equal(r.timeLimit, 30);
  assert.equal(r.score, r.hits, 'one point per contact, no bonus');
  const shots = g.state.shotsFired;
  for (let i = 0; i < 30; i++) g.step((inp) => { inp.mousePressed = true; });
  assert.equal(g.state.shotsFired, shots, 'frozen after time');
  assert.equal(g.screens.stack.map((x) => x.name).join(','), 'play,results', 'results over the frozen scene');
});

test('precision round on the real screens: fire everything → results with shots = supply', () => {
  const g = makeGame('precision');
  let steps = 0;
  while (topName(g) === 'play' && steps < 120 * 60) {
    g.step((inp) => {
      if (steps % 8 === 0) inp.mousePressed = true;
      if (g.state.weapon.empty) inp.mouseRightPressed = true;
    });
    steps++;
  }
  assert.equal(topName(g), 'results');
  const r = g.state.results;
  assert.equal(r.reason, EndReason.OUT_OF_AMMO);
  assert.equal(r.shotsFired, CONFIG.gameModes.precision.ammoSupply);
  assert.equal(r.hits + g.state.misses, r.shotsFired, 'every pellet resolved as a hit or a miss');
});

test('endless: END RUN from the pause menu shows results; REPLAY restarts the same mode', () => {
  const g = makeGame('endless');
  for (let i = 0; i < 60; i++) g.step((inp) => { if (i % 15 === 0) inp.mousePressed = true; });
  g.step((inp) => inp.press('pause'));
  assert.equal(topName(g), 'pause');
  const pause = g.screens.top;
  pause.menu.selected = 1; // END RUN
  g.step((inp) => inp.press('confirm'));
  assert.equal(topName(g), 'results');
  assert.equal(g.state.results.reason, EndReason.STOPPED);
  assert.equal(g.state.results.shotsFired, 4);

  // Input is ignored for a moment, then REPLAY (R) starts a fresh round.
  g.step((inp) => inp.press('reload'));
  assert.equal(topName(g), 'results', 'too early: ignored');
  for (let i = 0; i < CONFIG.results.inputDelaySec * 60 + 2; i++) g.step();
  g.step((inp) => inp.press('reload'));
  assert.equal(topName(g), 'play');
  assert.equal(g.state.status, Status.PLAYING);
  assert.equal(g.state.shotsFired, 0);
  assert.equal(g.state.rules.id, 'endless');
});

test('results MAIN MENU goes back to the menu', () => {
  const g = makeGame('timed', 30);
  g.state.elapsed = 30;
  g.step();
  assert.equal(topName(g), 'results');
  for (let i = 0; i < CONFIG.results.inputDelaySec * 60 + 2; i++) g.step();
  g.step((inp) => inp.press('toMenu'));
  assert.equal(topName(g), 'menu');
  assert.equal(g.state.status, Status.MENU);
});

test('main menu: GAME item cycles modes; TIME item shows only for Timed', () => {
  const g = makeGame('endless');
  g.screens.change('menu'); g.screens.flush();
  const menu = g.screens.top.menu;
  assert.equal(menu.visible.length, 5, 'PLAY, GAME, TRACK, SOUND, CONTROLS');
  menu.selected = 1;
  g.step((inp) => inp.press('right'));
  assert.equal(g.state.gameModeId, 'timed');
  assert.equal(menu.visible.length, 6, 'TIME appears');
  menu.selected = 3;
  const before = g.state.timeLimit;
  g.step((inp) => inp.press('right'));
  assert.notEqual(g.state.timeLimit, before);
  menu.selected = 1;
  g.step((inp) => inp.press('right'));
  assert.equal(g.state.gameModeId, 'precision');
  assert.equal(menu.visible.length, 5);
});

test('main menu: CONTROLS opens the how-to-play overlay; Esc or BACK returns to the menu', () => {
  const g = makeGame('endless');
  g.screens.register('controls', new ControlsScreen(g));
  g.screens.change('menu'); g.screens.flush();
  const menu = g.screens.top.menu;
  const labels = menu.visible.map((it) => (typeof it.label === 'function' ? it.label() : it.label));
  assert.equal(labels.at(-1), 'CONTROLS');
  menu.selected = labels.length - 1;
  g.step((inp) => inp.press('confirm'));
  assert.equal(g.screens.top.name, 'controls');
  assert.equal(g.state.status, Status.MENU, 'still on the menu, not playing');
  g.step((inp) => inp.press('pause'));
  assert.equal(g.screens.top.name, 'menu');
  menu.selected = labels.length - 1;
  g.step((inp) => inp.press('confirm'));
  g.step((inp) => inp.press('confirm')); // BACK
  assert.equal(g.screens.top.name, 'menu');
  assert.ok(CONTROL_ROWS.some(([keys, action]) => keys.includes('R') && /empty/i.test(action)), 'explains the reload rule');
});
