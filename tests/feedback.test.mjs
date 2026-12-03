// v0.9.0 feedback: sound (settings, synthesis graph, throttling), visual
// effects (pools, lifetimes) and the screens' sound/effect wiring, driven
// through the real screens with stub input, canvas and audio.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CONFIG } from '../js/config.js';
import { Sound, SILENT } from '../js/audio/Sound.js';
import { SFX } from '../js/audio/sfx.js';
import { Effects } from '../js/render/Effects.js';
import { GameState } from '../js/state/GameState.js';
import { ScreenManager } from '../js/core/ScreenManager.js';
import { MenuList } from '../js/ui/MenuList.js';
import { PlayScreen } from '../js/screens/PlayScreen.js';
import { PauseScreen } from '../js/screens/PauseScreen.js';
import { ResultsScreen } from '../js/screens/ResultsScreen.js';
import { MenuScreen } from '../js/screens/MenuScreen.js';

const DT = 1 / CONFIG.loop.updatesPerSecond;

// ---------------------------------------------------------------- fakes

function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), map: m };
}

/** An AudioContext that records the graph it is asked to build. */
class FakeAudioContext {
  constructor() {
    this.currentTime = 0;
    this.sampleRate = 8000;
    this.state = 'running';
    this.destination = { kind: 'destination' };
    this.started = 0;
  }
  _param(value = 0) {
    return {
      value,
      setValueAtTime() {}, exponentialRampToValueAtTime(v) { if (!(v > 0)) throw new RangeError('exp ramp to <= 0'); },
      linearRampToValueAtTime() {}, setTargetAtTime(v) { this.value = v; },
    };
  }
  _node(extra = {}) {
    return { connect: (n) => n, disconnect() {}, ...extra };
  }
  createGain() { return this._node({ gain: this._param(1) }); }
  createOscillator() {
    const ctx = this;
    return this._node({ type: 'sine', frequency: this._param(440), start() { ctx.started++; }, stop() {} });
  }
  createBiquadFilter() { return this._node({ type: 'lowpass', Q: this._param(1), frequency: this._param(350) }); }
  createBufferSource() {
    const ctx = this;
    return this._node({ buffer: null, start() { ctx.started++; }, stop() {} });
  }
  createDynamicsCompressor() {
    return this._node({
      threshold: this._param(), knee: this._param(), ratio: this._param(), attack: this._param(), release: this._param(),
    });
  }
  createBuffer(_channels, length, rate) {
    const data = new Float32Array(length);
    return { duration: length / rate, getChannelData: () => data };
  }
  resume() { this.state = 'running'; }
  suspend() { this.state = 'suspended'; }
}

/** A Sound stand-in that only records what was played. */
function recordingSound() {
  return {
    log: [],
    muted: false,
    label: '75%',
    play(name, opts) { this.log.push({ name, opts }); return true; },
    toggleMute() { this.muted = !this.muted; return this.muted; },
    cycleVolume() {},
    names() { return this.log.map((e) => e.name); },
    clear() { this.log.length = 0; },
  };
}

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

function makeGame(gameModeId = 'endless', { timeLimit, start = 'play' } = {}) {
  const game = {
    config: CONFIG, input: stubInput(), screens: new ScreenManager(), state: new GameState(CONFIG),
    showFps: false, sound: recordingSound(),
  };
  game.state.setGameMode(gameModeId);
  if (timeLimit) game.state.setTimeLimit(timeLimit);
  game.screens.register('menu', new MenuScreen(game));
  game.screens.register('play', new PlayScreen(game));
  game.screens.register('pause', new PauseScreen(game));
  game.screens.register('results', new ResultsScreen(game));
  game.screens.change(start);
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

const top = (g) => g.screens.top.name;

// ---------------------------------------------------------------- Sound

test('sound without Web Audio: silent no-op, settings still work and persist', () => {
  const storage = memoryStorage();
  const s = new Sound(CONFIG, { AudioContextCtor: null, storage });
  assert.equal(s.volume, CONFIG.audio.defaultVolume);
  assert.equal(s.muted, false);
  assert.equal(s.unlock(), false);
  assert.equal(s.play('fire'), false);
  assert.equal(s.toggleMute(), true);
  assert.equal(s.label, 'OFF');
  const again = new Sound(CONFIG, { AudioContextCtor: null, storage });
  assert.equal(again.muted, true, 'mute remembered');
});

test('volume steps wrap through the configured levels and unmute', () => {
  const s = new Sound(CONFIG, { AudioContextCtor: null, storage: memoryStorage() });
  const levels = CONFIG.audio.volumeLevels;
  s.setMuted(true);
  s.cycleVolume(1);
  assert.equal(s.muted, false);
  const seen = new Set();
  for (let i = 0; i < levels.length; i++) { seen.add(s.volume); s.cycleVolume(1); }
  assert.deepEqual([...seen].sort(), [...levels].sort());
  s.volume = levels[0];
  s.cycleVolume(-1);
  assert.equal(s.volume, levels[levels.length - 1]);
  assert.match(s.label, /^\d+%$/);
});

test('corrupt or foreign saved settings fall back to defaults', () => {
  const storage = memoryStorage();
  storage.setItem('duckshot.audio', '{not json');
  assert.equal(new Sound(CONFIG, { AudioContextCtor: null, storage }).volume, CONFIG.audio.defaultVolume);
  storage.setItem('duckshot.audio', JSON.stringify({ volume: 0.33, muted: 'yes' }));
  const s = new Sound(CONFIG, { AudioContextCtor: null, storage });
  assert.equal(s.volume, CONFIG.audio.defaultVolume);
  assert.equal(s.muted, false);
});

test('nothing plays before the first gesture unlocks audio', () => {
  const s = new Sound(CONFIG, { AudioContextCtor: FakeAudioContext, storage: memoryStorage() });
  assert.equal(s.play('fire'), false);
  assert.equal(s.unlock(), true);
  assert.equal(s.play('fire'), true);
});

test('every effect synthesizes without error (valid ramps, real nodes started)', () => {
  const s = new Sound(CONFIG, { AudioContextCtor: FakeAudioContext, storage: memoryStorage() });
  s.unlock();
  for (const name of Object.keys(SFX)) {
    s.ctx.currentTime += 5; // past every gap and voice
    const before = s.ctx.started;
    assert.equal(s.play(name, { streak: 4, sec: 0.8, dir: -1, final: true, newBest: true }), true, name);
    assert.ok(s.ctx.started > before, `${name} started at least one source`);
  }
  assert.throws(() => s.play('nope'), /Unknown sound/);
});

test('the game uses only sounds that exist', async () => {
  const { readFile } = await import('node:fs/promises');
  const { readdir } = await import('node:fs/promises');
  const files = (await readdir(new URL('../js/screens/', import.meta.url))).map((f) => `../js/screens/${f}`);
  const used = new Set();
  for (const f of files) {
    const src = await readFile(new URL(f, import.meta.url), 'utf8');
    for (const m of src.matchAll(/sound\.play\('(\w+)'/g)) used.add(m[1]);
  }
  used.add('menuMove'); used.add('menuAdjust'); used.add('menuSelect'); // via Screen.menuSound
  for (const name of used) assert.ok(SFX[name], `missing recipe: ${name}`);
  assert.ok(used.size >= 10);
});

test('muted: nothing plays; a sound cannot stack on itself within its gap; voices are capped', () => {
  const s = new Sound(CONFIG, { AudioContextCtor: FakeAudioContext, storage: memoryStorage() });
  s.unlock();
  s.setMuted(true);
  assert.equal(s.play('hit'), false);
  assert.equal(s.master.gain.value, 0, 'master silenced');
  s.setMuted(false);
  assert.ok(s.master.gain.value > 0);

  s.ctx.currentTime = 10;
  assert.equal(s.play('fire'), true);
  assert.equal(s.play('fire'), false, 'within minGap');
  s.ctx.currentTime += SFX.fire.minGap + 0.001;
  assert.equal(s.play('fire'), true);

  // Fill every voice: further sounds are refused until some finish.
  let played = 0;
  for (let i = 0; i < 200; i++) {
    s.ctx.currentTime += 0.031; // > fire's gap, < its length
    if (s.play('fire')) played++;
  }
  assert.ok(s._voiceEnds.length <= CONFIG.audio.maxVoices);
  assert.ok(played > 0);
});

test('SILENT stand-in accepts every call', () => {
  assert.equal(SILENT.play('fire'), false);
  assert.doesNotThrow(() => { SILENT.cycleVolume(1); SILENT.setMuted(false); SILENT.toggleMute(); });
});

// ---------------------------------------------------------------- Effects

test('effects: a hit spawns ring, marker, popup and sparks; all expire', () => {
  const fx = new Effects(CONFIG.fx, 'sans-serif');
  fx.hit(100, 100, { vx: 900, vy: 0, points: 3, streak: 3 });
  assert.equal(fx.sparks.size, CONFIG.fx.sparksPerHit);
  assert.equal(fx.rings.size, 1);
  assert.equal(fx.popups.items[0].text, '+3');
  fx.muzzle(0, 0, 0);

  // Sparks fly on along the pellet's path (here: to the right).
  for (let i = 0; i < 3; i++) fx.update(DT);
  fx.sparks.forEach((s) => assert.ok(s.x > 100, 'spark carried forward'));

  const longest = Math.max(CONFIG.fx.ringSec, CONFIG.fx.markerSec, CONFIG.fx.popupSec, CONFIG.fx.sparkSec);
  for (let t = 0; t <= longest + DT; t += DT) {
    fx.update(DT);
    fx.render(stubCtx(), CONFIG.colors);
  }
  assert.equal(fx.count, 0);
});

test('effects: pools are bounded; the oldest is recycled under a flood of hits', () => {
  const fx = new Effects(CONFIG.fx, 'sans-serif');
  for (let i = 0; i < 100; i++) fx.hit(i, i);
  assert.equal(fx.sparks.size, CONFIG.fx.maxSparks);
  assert.ok(fx.rings.size <= fx.rings.items.length);
  assert.equal(fx.sparks.items.length, CONFIG.fx.maxSparks, 'no growth');
  fx.clear();
  assert.equal(fx.count, 0);
});

// ---------------------------------------------------------------- screens

test('play: start sting on enter; fire, dry click, reload whoosh and snap', () => {
  const g = makeGame('endless');
  assert.deepEqual(g.sound.names(), ['start']);
  g.sound.clear();

  g.step((inp) => { inp.mousePressed = true; });
  assert.deepEqual(g.sound.names(), ['fire']);
  const play = g.screens.top;
  assert.equal(play.effects.muzzles.size, 1, 'muzzle bloom');
  assert.notEqual(play.recoilAge, null, 'recoil kick');

  // Empty the magazine, then click: dry.
  while (!g.state.weapon.empty) g.state.weapon.fire();
  g.sound.clear();
  g.step((inp) => { inp.mousePressed = true; });
  assert.deepEqual(g.sound.names(), ['dry']);

  g.sound.clear();
  g.step((inp) => { inp.mouseRightPressed = true; });
  assert.equal(g.sound.log[0].name, 'reload');
  assert.equal(g.sound.log[0].opts.sec, CONFIG.weapon.reloadSec);
  g.step((inp) => { inp.press('reload'); }); // ignored mid-reload: no second whoosh
  for (let t = 0; t < CONFIG.weapon.reloadSec + 0.1; t += DT) g.step();
  assert.deepEqual(g.sound.names().filter((n) => n.startsWith('reload')), ['reload', 'reloadDone']);
});

test('play: a hit sounds (with the streak), flashes the duck, spawns effects and pops the score', () => {
  const g = makeGame('precision');
  const play = g.screens.top;
  g.sound.clear();
  // Two pellets touch the duck in one step.
  play.pellets.update = () => { play.pellets.lastMisses = 0; return [{ x: 300, y: 300, vx: 0, vy: -900 }, { x: 302, y: 300, vx: 0, vy: -900 }]; };
  g.step();
  const hits = g.sound.log.filter((e) => e.name === 'hit');
  assert.deepEqual(hits.map((h) => h.opts.streak), [1, 2]);
  assert.equal(play.effects.rings.size, 2);
  assert.deepEqual(play.effects.popups.items.slice(0, 2).map((p) => p.text), ['+1', '+2'], 'popup shows the points scored');
  assert.notEqual(play.duckFlashAge, null);
  assert.ok(play._pop('score') > 0.9, 'score pops the step it changes');

  // A miss: one dull drop for any number of pellets lost in a step.
  play.pellets.update = () => { play.pellets.lastMisses = 2; return []; };
  g.sound.clear();
  g.step();
  assert.deepEqual(g.sound.names(), ['miss']);
  assert.equal(g.state.streak, 0);

  // Visual timers run out.
  play.pellets.update = () => { play.pellets.lastMisses = 0; return []; };
  for (let t = 0; t < 1; t += DT) g.step();
  assert.equal(play.duckFlashAge, null);
  assert.equal(play._pop('score'), 0);
  assert.equal(play.effects.count, 0);
});

test('timed: soft ticks over the last seconds, a brighter one for the final three', () => {
  const g = makeGame('timed', { timeLimit: 30 });
  g.state.elapsed = 30 - CONFIG.gameModes.timed.warnSec - 0.5;
  g.step();
  g.sound.clear();
  while (top(g) === 'play') g.step();
  const ticks = g.sound.log.filter((e) => e.name === 'tick');
  assert.equal(ticks.length, CONFIG.gameModes.timed.warnSec, 'one per second, from warnSec down to 1');
  assert.deepEqual(ticks.slice(-3).map((t) => t.opts.final), [true, true, true]);
  assert.equal(ticks[0].opts.final, false);
  const over = g.sound.log.find((e) => e.name === 'gameOver');
  assert.ok(over, 'game-over sting when the results come up');
});

test('pause and resume chime; END RUN plays the results sting, not a select click', () => {
  const g = makeGame('endless');
  g.sound.clear();
  g.step((inp) => inp.press('pause'));
  assert.equal(top(g), 'pause');
  assert.deepEqual(g.sound.names(), ['pause']);
  g.step((inp) => inp.press('pause'));
  assert.equal(top(g), 'play');
  assert.deepEqual(g.sound.names(), ['pause', 'resume']);

  g.step((inp) => inp.press('pause'));
  const pause = g.screens.top;
  pause.menu.selected = 1; // END RUN
  g.sound.clear();
  g.step((inp) => inp.press('confirm'));
  assert.equal(top(g), 'results');
  assert.deepEqual(g.sound.names(), ['gameOver']);
});

test('results report a new best to the sting', () => {
  const g = makeGame('endless');
  g.state.registerHit();
  g.state.bestScores = {};
  g.step((inp) => inp.press('pause'));
  g.screens.top.menu.selected = 1;
  g.sound.clear();
  g.step((inp) => inp.press('confirm'));
  assert.equal(g.sound.log[0].opts.newBest, true);
});

test('main menu: move, adjust and select sounds; PLAY leaves the start sting to the round', () => {
  const g = makeGame('endless', { start: 'menu' });
  g.sound.clear();
  g.step((inp) => inp.press('down'));
  assert.deepEqual(g.sound.names(), ['menuMove']);
  g.step((inp) => inp.press('right'));
  assert.deepEqual(g.sound.log.at(-1), { name: 'menuAdjust', opts: { dir: 1 } });

  // SOUND item: Enter mutes, ←→ changes the volume.
  const menu = g.screens.top.menu;
  menu.selected = menu.visible.findIndex((it) => /^SOUND/.test(menu._label(it)));
  g.step((inp) => inp.press('confirm'));
  assert.equal(g.sound.muted, true);

  menu.selected = 0;
  g.sound.clear();
  g.step((inp) => inp.press('confirm'));
  assert.equal(top(g), 'play');
  assert.deepEqual(g.sound.names(), ['start']);
});

test('pause menu has the SOUND item too', () => {
  const g = makeGame('endless');
  g.step((inp) => inp.press('pause'));
  const labels = g.screens.top.menu.visible.map((it) => g.screens.top.menu._label(it));
  assert.deepEqual(labels, ['RESUME', 'END RUN', 'SOUND  75%', 'MAIN MENU']);
});

// ---------------------------------------------------------------- transitions

test('screen changes restart the fade-in clock; pushes and pops do not', () => {
  const sm = new ScreenManager();
  const noop = { enter() {}, exit() {}, suspend() {}, resume() {}, update() {}, render() {} };
  sm.register('a', { ...noop });
  sm.register('b', { ...noop });
  assert.equal(sm.changeAge, Infinity);
  sm.change('a'); sm.flush();
  assert.equal(sm.changeAge, 0);
  sm.update(0.1);
  sm.push('b'); sm.flush();
  sm.pop(); sm.flush();
  assert.ok(Math.abs(sm.changeAge - 0.1) < 1e-12);
});

test('menu sight glides to the selected item and snaps when set from outside', () => {
  const input = stubInput();
  const list = new MenuList(CONFIG, [{ label: 'A' }, { label: 'BBBB' }, { label: 'C' }], { x: 0, y: 100, spacing: 50 });
  list.update(input, DT);
  assert.equal(list.cursor.y, 100);
  input.press('down');
  list.update(input, DT);
  input.endFrame();
  assert.ok(list.cursor.y > 100 && list.cursor.y < 150, 'part of the way after one step');
  for (let i = 0; i < 60; i++) list.update(input, DT);
  assert.equal(list.cursor.y, 150, 'settles exactly');
  list.selected = 2;
  assert.equal(list.cursor, null, 'snap: re-placed on the next update');
  list.update(input, DT);
  assert.equal(list.cursor.y, 200);
});
