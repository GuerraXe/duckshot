/**
 * Entry point: builds the Game, registers screens, starts the loop.
 * To add a screen: write a class extending Screen, then register it here.
 */
import { CONFIG } from './config.js';
import { Game } from './core/Game.js';
import { MenuScreen } from './screens/MenuScreen.js';
import { PlayScreen } from './screens/PlayScreen.js';
import { PauseScreen } from './screens/PauseScreen.js';
import { ResultsScreen } from './screens/ResultsScreen.js';
import { ControlsScreen } from './screens/ControlsScreen.js';

const canvas = document.getElementById('game');
const game = new Game(canvas, CONFIG);

game.screens.register('menu', new MenuScreen(game));
game.screens.register('play', new PlayScreen(game));
game.screens.register('pause', new PauseScreen(game));
game.screens.register('results', new ResultsScreen(game));
game.screens.register('controls', new ControlsScreen(game));

// Dev shortcuts: ?mode=halfShell picks a track, ?game=timed (endless,
// precision) a game mode, ?time=30 the Timed clock, ?screen=play skips the menu,
// ?level=2.5 pins the difficulty level, ?debug=1 shows the readout and hitbox.
const params = new URLSearchParams(window.location.search);
if (CONFIG.modes[params.get('mode')]) game.state.setMode(params.get('mode'));
if (CONFIG.gameModes[params.get('game')]) game.state.setGameMode(params.get('game'));
if (CONFIG.gameModes.timed.timeLimits.includes(Number(params.get('time')))) game.state.setTimeLimit(Number(params.get('time')));
if (params.get('debug') === '1') game.showFps = true;
if (params.has('level') && Number.isFinite(parseFloat(params.get('level')))) game.state.levelOverride = parseFloat(params.get('level'));
game.start(params.get('screen') === 'play' ? 'play' : 'menu');

// Handy for poking at things from the browser console during development.
window.duckshot = game;
