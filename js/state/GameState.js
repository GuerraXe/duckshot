/**
 * The single source of truth for "what is going on in the game right now".
 *
 * Config holds fixed values; GameState holds the values that change: which mode
 * is selected, whether a round is running or paused, the score, and so on.
 * Screens read and change it through the methods below rather than keeping
 * their own copies, so the menu, the HUD and future systems (ducks, scoring,
 * audio) always agree.
 *
 * Two separate choices, both remembered in localStorage:
 *   - modeId      the TRACK (Full Circle, Half-Shell): config.modes
 *   - gameModeId  the RULES (Endless, Timed, Precision): config.gameModes,
 *                 plus the Timed clock length (timeLimit)
 *
 * Best scores persist per game mode + time limit + track (bestKey).
 */
import { Track } from '../geometry/Track.js';
import { levelAfter, maxLevel } from '../systems/Difficulty.js';
import { Weapon } from '../systems/Weapon.js';
import { createRules, accuracy, EndReason } from '../systems/GameModes.js';

export const Status = Object.freeze({
  MENU: 'menu',
  PLAYING: 'playing',
  PAUSED: 'paused',
  GAME_OVER: 'gameOver', // the round has ended; the results screen is up
});

const STORAGE_KEY = 'duckshot.bestScores';
const MODE_KEY = 'duckshot.mode';
const GAME_MODE_KEY = 'duckshot.gameMode';
const TIME_LIMIT_KEY = 'duckshot.timeLimit';

export class GameState {
  constructor(config) {
    this.config = config;
    this.status = Status.MENU;
    const saved = loadString(MODE_KEY);
    this.modeId = config.modes[saved] ? saved : config.defaultMode;
    const savedGame = loadString(GAME_MODE_KEY);
    this.gameModeId = config.gameModes[savedGame] ? savedGame : config.defaultGameMode;
    const savedTime = Number(loadString(TIME_LIMIT_KEY));
    const limits = config.gameModes.timed.timeLimits;
    this.timeLimit = limits.includes(savedTime) ? savedTime : config.gameModes.timed.defaultTimeLimit;
    this._tracks = new Map(); // modeId -> Track, built on first use
    this.bestScores = loadBestScores();
    this.levelOverride = null; // a fixed difficulty level (dev URL ?level=), or null
    this.resetSession();
  }

  /** The config entry for the selected mode. */
  get mode() {
    return this.config.modes[this.modeId];
  }

  /**
   * The selected mode's track, centered on the screen. Every system that needs
   * track geometry (duck, gun, drawing) reads it from here, whatever the mode.
   */
  get track() {
    let track = this._tracks.get(this.modeId);
    if (!track) {
      const { width, height } = this.config.canvas;
      track = Track.centeredIn(this.mode, width, height);
      this._tracks.set(this.modeId, track);
    }
    return track;
  }

  /**
   * The current difficulty level (fractional; see systems/Difficulty.js).
   * For now it rises with time played. When scoring exists, this is the one
   * place to make it follow score or rounds instead.
   */
  get difficultyLevel() {
    if (this.levelOverride !== null) return Math.min(Math.max(this.levelOverride, 0), maxLevel(this.config));
    return levelAfter(this.config, this.elapsed);
  }

  /** Rounds left in the magazine (the weapon owns the count). */
  get ammo() {
    return this.weapon.ammo;
  }

  /** The config entry for the selected game mode. */
  get gameMode() {
    return this.config.gameModes[this.gameModeId];
  }

  /**
   * Rules for the selected game mode (systems/GameModes.js). Fixed for the
   * length of a round: startSession takes a copy in `this.rules`.
   */
  buildRules() {
    return createRules(this.config, this.gameModeId, { timeLimit: this.timeLimit });
  }

  /** Where the best score of the current choices is stored. */
  get bestKey() {
    const game = this.gameModeId === 'timed' ? `timed${this.timeLimit}` : this.gameModeId;
    return `${game}:${this.modeId}`;
  }

  get bestScore() {
    return this.bestScores[this.bestKey] ?? 0;
  }

  /** Seconds left on the clock, or null when the round has no clock. */
  get timeLeft() {
    const limit = this.rules.timeLimit;
    return limit === null ? null : Math.max(0, limit - this.elapsed);
  }

  /** Hits / shots fired, 0..1. */
  get accuracy() {
    return accuracy(this.hits, this.shotsFired);
  }

  setMode(modeId) {
    if (!this.config.modes[modeId]) throw new Error(`Unknown mode "${modeId}"`);
    this.modeId = modeId;
    saveString(MODE_KEY, modeId);
  }

  /** Steps the selected mode forward or back through CONFIG.modeOrder. */
  cycleMode(direction = 1) {
    this.setMode(step(this.config.modeOrder, this.modeId, direction));
  }

  setGameMode(id) {
    if (!this.config.gameModes[id]) throw new Error(`Unknown game mode "${id}"`);
    this.gameModeId = id;
    saveString(GAME_MODE_KEY, id);
  }

  cycleGameMode(direction = 1) {
    this.setGameMode(step(this.config.gameModeOrder, this.gameModeId, direction));
  }

  setTimeLimit(seconds) {
    if (!this.config.gameModes.timed.timeLimits.includes(seconds)) throw new Error(`Unsupported time limit ${seconds}`);
    this.timeLimit = seconds;
    saveString(TIME_LIMIT_KEY, String(seconds));
  }

  cycleTimeLimit(direction = 1) {
    this.setTimeLimit(step(this.config.gameModes.timed.timeLimits, this.timeLimit, direction));
  }

  /** Clears everything that belongs to a single round. */
  resetSession() {
    this.rules = this.buildRules();
    this.score = 0;
    this.shotsFired = 0;
    this.hits = 0;
    this.misses = 0;     // pellets that left the screen without touching the duck
    this.streak = 0;     // hits in a row (a miss resets it)
    this.bestStreak = 0;
    this.results = null; // set by finishSession
    // A fresh, full magazine every round. A limited supply (Precision) puts
    // the rest of it in the reserve; otherwise the reserve is endless.
    const { capacity, reloadSec } = this.config.weapon;
    const supply = this.rules.ammoSupply;
    this.weapon = new Weapon({
      capacity: supply === null ? capacity : Math.min(capacity, supply),
      reloadSec,
      reserve: supply === null ? null : Math.max(0, supply - capacity),
    });
    this.elapsed = 0; // seconds of unpaused play
  }

  startSession() {
    this.resetSession();
    this.status = Status.PLAYING;
  }

  pause() {
    if (this.status === Status.PLAYING) this.status = Status.PAUSED;
  }

  resume() {
    if (this.status === Status.PAUSED) this.status = Status.PLAYING;
  }

  /**
   * Leaves the round for the main menu without a result (the pause menu's
   * MAIN MENU). Nothing is recorded: only a finished round sets a best.
   */
  endSession() {
    this.status = Status.MENU;
  }

  /**
   * Why the round must end right now, or null. `inFlight` is the number of
   * pellets still flying (Precision waits for the last one to land).
   */
  endReason(inFlight = 0) {
    if (this.status !== Status.PLAYING) return null;
    return this.rules.endReason({ elapsed: this.elapsed, weapon: this.weapon, inFlight });
  }

  /**
   * Ends the round: adds the mode's bonus, records the best score and returns
   * the summary the results screen shows. Calling it again returns the same
   * summary without counting anything twice.
   */
  finishSession(reason = EndReason.STOPPED) {
    if (this.results) return this.results;
    const baseScore = this.score;
    const bonus = this.rules.bonus({ score: baseScore, hits: this.hits, shotsFired: this.shotsFired });
    this.score = baseScore + bonus;
    const previousBest = this.bestScore;
    const newBest = this.score > previousBest;
    if (newBest) {
      this.bestScores[this.bestKey] = this.score;
      saveBestScores(this.bestScores);
    }
    this.status = Status.GAME_OVER;
    this.results = Object.freeze({
      reason,
      gameModeId: this.gameModeId,
      gameModeLabel: this.rules.label,
      trackLabel: this.mode.label,
      timeLimit: this.rules.timeLimit,
      elapsed: this.rules.timeLimit === null ? this.elapsed : Math.min(this.elapsed, this.rules.timeLimit),
      baseScore,
      bonus,
      score: this.score,
      hits: this.hits,
      shotsFired: this.shotsFired,
      misses: this.misses,
      accuracy: this.accuracy,
      bestStreak: this.bestStreak,
      best: Math.max(previousBest, this.score),
      newBest,
    });
    return this.results;
  }

  addScore(points) {
    this.score += points;
  }

  /** A pellet left the gun. */
  registerShot() {
    this.shotsFired += 1;
  }

  /**
   * A pellet touched the duck. Called once per hit reported by
   * systems/Projectiles.js, which reports each pellet at most once.
   */
  registerHit() {
    this.hits += 1;
    this.streak += 1;
    this.bestStreak = Math.max(this.bestStreak, this.streak);
    this.addScore(this.rules.pointsForHit(this.streak));
  }

  /** A pellet left the screen without touching the duck: the streak resets. */
  registerMiss() {
    this.misses += 1;
    this.streak = 0;
  }

  /** Points the next hit would be worth (shown as the multiplier in Precision). */
  get nextHitPoints() {
    return this.rules.pointsForHit(this.streak + 1);
  }

  /** Called every simulation step by the Game. */
  tick(dt) {
    if (this.status === Status.PLAYING) this.elapsed += dt;
  }
}

function step(list, current, direction) {
  const i = Math.max(0, list.indexOf(current));
  return list[(i + direction + list.length) % list.length];
}

function loadBestScores() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    if (!parsed || typeof parsed !== 'object') return {};
    // Before game modes (v0.8.0) bests were keyed by track alone; every round
    // was what is now Endless.
    for (const key of Object.keys(parsed)) {
      if (!key.includes(':')) {
        const moved = `endless:${key}`;
        parsed[moved] = Math.max(parsed[moved] ?? 0, parsed[key]);
        delete parsed[key];
      }
    }
    return parsed;
  } catch {
    return {}; // storage blocked or corrupt: start fresh
  }
}

function saveBestScores(scores) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(scores));
  } catch {
    // storage blocked (private mode etc.): scores just won't persist
  }
}

function loadString(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function saveString(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // storage blocked: the choice just won't persist
  }
}
