import { Screen } from './Screen.js';
import { MenuList } from '../ui/MenuList.js';
import { Duck } from '../entities/Duck.js';
import { drawText, drawTrack } from '../render/draw.js';
import { Status } from '../state/GameState.js';
import { Track } from '../geometry/Track.js';
import { formatClock } from '../systems/GameModes.js';

/**
 * Title screen. Behind the title, the selected track shape is drawn large and
 * dim with the white duck riding it, so the menu previews the track.
 *
 * Items: PLAY, GAME (Endless / Timed / Precision), TRACK (Full Circle /
 * Half-Shell), for Timed only TIME (the clock length), SOUND (volume
 * with ←→, on/off with Enter or a click), and CONTROLS (opens the how-to-play
 * overlay, ControlsScreen).
 */
export class MenuScreen extends Screen {
  constructor(game) {
    super(game);
    const cx = this.config.canvas.width / 2;
    this.menu = new MenuList(this.config, [
      { label: 'PLAY', onActivate: () => this.screens.change('play'), silent: true }, // the round's start sting plays instead
      { label: () => `GAME  ${this.state.gameMode.label.toUpperCase()}`, onAdjust: (dir) => this.state.cycleGameMode(dir) },
      { label: () => `TRACK  ${this.state.mode.label.toUpperCase()}`, onAdjust: (dir) => this.state.cycleMode(dir) },
      {
        label: () => `TIME  ${formatClock(this.state.timeLimit)}`,
        onAdjust: (dir) => this.state.cycleTimeLimit(dir),
        hidden: () => this.state.gameModeId !== 'timed',
      },
      this.soundMenuItem(),
      { label: 'CONTROLS', onActivate: () => this.screens.push('controls') },
    ], {
      x: cx, y: 290, spacing: 40, height: 36, width: 480, size: 22,
      onFeedback: (kind, dir) => this.menuSound(kind, dir),
    });
    this.duck = new Duck(this.config);
    this._showcases = new Map(); // modeId -> Track
  }

  enter() {
    this.state.status = Status.MENU;
    this.menu.selected = 0;
  }

  /** The selected mode's shape at its showcase size, centered on the screen. */
  get showcase() {
    const mode = this.state.mode;
    let track = this._showcases.get(mode.id);
    if (!track) {
      const { width, height } = this.config.canvas;
      track = Track.centeredIn({ ...mode, ...mode.showcase }, width, height);
      this._showcases.set(mode.id, track);
    }
    return track;
  }

  update(dt) {
    this.menu.update(this.input, dt);
    this.duck.update(dt, this.showcase);
  }

  render(ctx) {
    const { width, height } = this.config.canvas;
    const { colors, menu } = this.config;
    const cx = width / 2;
    const mode = this.state.mode;
    const showcase = this.showcase;

    drawTrack(ctx, showcase, colors, menu.showcaseAlpha);
    this.duck.render(ctx, showcase); // full opacity: a translucent duck shows its overlapping parts

    drawText(ctx, this.config, this.config.game.title, cx, 196, {
      size: 80, weight: 'bold', tracking: 8, color: colors.text,
    });
    // A short accent rule under the title.
    ctx.save();
    ctx.fillStyle = colors.accent;
    ctx.fillRect(cx - 26, 246, 52, 3);
    ctx.restore();

    this.menu.render(ctx);

    drawText(ctx, this.config, this.state.gameMode.description, cx, 534, { size: 17, color: colors.textDim });
    drawText(ctx, this.config, mode.description, cx, 560, { size: 14, color: colors.textFaint });
    drawText(ctx, this.config, `BEST  ${String(this.state.bestScore).padStart(5, '0')}`, cx, 590, {
      size: 14, tracking: 4, color: colors.textFaint,
    });

    drawText(ctx, this.config,
      '↑↓ CHOOSE    ←→ CHANGE    ENTER SELECT    N MUTE',
      cx, 640, { size: 12, tracking: 3, color: colors.textFaint });
    drawText(ctx, this.config, `v${this.config.game.version}`, width - 16, height - 22, {
      size: 12, align: 'right', color: colors.textFaint,
    });
  }
}
