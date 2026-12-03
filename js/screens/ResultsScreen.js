import { Screen } from './Screen.js';
import { MenuList } from '../ui/MenuList.js';
import { drawOverlay, drawText } from '../render/draw.js';
import { EndReason, formatClock } from '../systems/GameModes.js';

const HEADINGS = {
  [EndReason.TIME_UP]: "TIME'S UP",
  [EndReason.OUT_OF_AMMO]: 'OUT OF AMMO',
  [EndReason.STOPPED]: 'RUN OVER',
};

/**
 * End-of-round results, pushed over the frozen play screen in every mode.
 *
 * Shows the final score (with Precision's accuracy bonus broken out), hits,
 * shots fired, accuracy and best streak, then REPLAY (same game mode, track
 * and time limit) and MAIN MENU.
 *
 * It comes up in a short cascade: the overlay fades in, the final score
 * counts up, and the stat row and buttons follow a beat later.
 *
 * For the first `results.inputDelaySec` it ignores input, so a click meant as
 * a last shot cannot land on a button.
 *
 * enter params: { results } (GameState.finishSession's summary).
 */
export class ResultsScreen extends Screen {
  constructor(game) {
    super(game);
    const { width } = this.config.canvas;
    this.menu = new MenuList(this.config, [
      { label: 'REPLAY', onActivate: () => this._replay(), silent: true }, // the start sting plays instead
      { label: 'MAIN MENU', onActivate: () => this._toMenu() },
    ], {
      x: width / 2, y: 540, spacing: 56, width: 360,
      onFeedback: (kind, dir) => this.menuSound(kind, dir),
    });
  }

  enter({ results } = {}) {
    this.results = results ?? this.state.results;
    this.age = 0;
    this.menu.selected = 0;
    this.sound.play('gameOver', { newBest: Boolean(this.results?.newBest) });
  }

  get ready() {
    return this.age >= this.config.results.inputDelaySec;
  }

  update(dt) {
    this.age += dt;
    if (!this.ready) return;
    if (this.input.wasPressed('toMenu')) {
      this.sound.play('menuSelect');
      return this._toMenu();
    }
    if (this.input.wasPressed('reload')) return this._replay();
    this.menu.update(this.input, dt);
  }

  _replay() {
    this.screens.change('play');
  }

  _toMenu() {
    this.screens.change('menu');
  }

  render(ctx) {
    const r = this.results;
    if (!r) return;
    const { width, height } = this.config.canvas;
    const { colors } = this.config;
    const cx = width / 2;
    const fadeIn = Math.min(1, this.age / 0.25);

    ctx.save();
    ctx.globalAlpha = fadeIn;
    drawOverlay(ctx, width, height, colors.resultsOverlay);

    drawText(ctx, this.config, HEADINGS[r.reason] ?? 'RESULTS', cx, 112, {
      size: 48, weight: 'bold', tracking: 8, color: colors.text,
    });
    ctx.fillStyle = colors.accent;
    ctx.fillRect(cx - 22, 146, 44, 3);

    const parts = [r.gameModeLabel];
    if (r.timeLimit !== null) parts.push(formatClock(r.timeLimit));
    parts.push(r.trackLabel);
    drawText(ctx, this.config, parts.join('  ·  ').toUpperCase(), cx, 176, {
      size: 13, tracking: 4, color: colors.textDim,
    });

    drawText(ctx, this.config, 'FINAL SCORE', cx, 222, { size: 12, tracking: 4, color: colors.textDim });
    // The score counts up over its first half second.
    const count = easeOut(clamp01((this.age - 0.1) / 0.5));
    drawText(ctx, this.config, String(Math.round(r.score * count)).padStart(5, '0'), cx, 270, {
      size: 72, weight: 'bold', tracking: 4, color: colors.text,
    });
    const note = r.bonus > 0
      ? `${r.baseScore} FROM HITS  +  ${r.bonus} ACCURACY BONUS`
      : null;
    if (note) drawText(ctx, this.config, note, cx, 322, { size: 13, tracking: 3, color: colors.textDim });
    drawText(ctx, this.config, r.newBest ? 'NEW BEST' : `BEST  ${String(r.best).padStart(5, '0')}`, cx, note ? 348 : 326, {
      size: 13, tracking: 4, weight: r.newBest ? 'bold' : 'normal', color: r.newBest ? colors.accent : colors.textFaint,
    });

    const stats = [
      ['HITS', String(r.hits)],
      ['SHOTS FIRED', String(r.shotsFired)],
      ['ACCURACY', `${Math.round(r.accuracy * 100)}%`],
      ['BEST STREAK', String(r.bestStreak)],
    ];
    const colW = 210;
    stats.forEach(([label, value], i) => {
      // Each column rises into place a beat after the one before.
      const t = easeOut(clamp01((this.age - 0.25 - i * 0.06) / 0.25));
      const x = cx + (i - (stats.length - 1) / 2) * colW;
      const dy = 10 * (1 - t);
      ctx.globalAlpha = fadeIn * t;
      drawText(ctx, this.config, value, x, 412 + dy, { size: 36, weight: 'bold', color: colors.text });
      drawText(ctx, this.config, label, x, 448 + dy, { size: 12, tracking: 4, color: colors.textDim });
    });
    ctx.globalAlpha = fadeIn;

    if (!this.ready) ctx.globalAlpha = fadeIn * 0.4; // buttons wake up after the input delay
    this.menu.render(ctx);
    ctx.globalAlpha = fadeIn;
    drawText(ctx, this.config, 'ENTER SELECT    R REPLAY    M MAIN MENU', cx, height - 40, {
      size: 12, tracking: 3, color: colors.textFaint,
    });
    ctx.restore();
  }
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeOut = (t) => 1 - (1 - t) ** 3;
