import { Screen } from './Screen.js';
import { MenuList } from '../ui/MenuList.js';
import { drawOverlay, drawText } from '../render/draw.js';
import { EndReason } from '../systems/GameModes.js';

/**
 * Overlay pushed on top of PlayScreen. The play screen keeps drawing underneath.
 *
 * END RUN finishes the round and shows the results: in Endless this is how a
 * run ends. SOUND sets the volume / mute. MAIN MENU abandons the round
 * without recording it.
 *
 * It fades in over a few frames (the menu rising slightly into place);
 * resuming is instant, so play is never held up.
 */
export class PauseScreen extends Screen {
  constructor(game) {
    super(game);
    const { width, height } = this.config.canvas;
    this.menu = new MenuList(this.config, [
      { label: 'RESUME', onActivate: () => this._resume() },
      { label: 'END RUN', onActivate: () => this._endRun(), silent: true }, // the results sting plays instead
      this.soundMenuItem(),
      { label: 'MAIN MENU', onActivate: () => this._quit() },
    ], {
      x: width / 2, y: height / 2 - 40, spacing: 56, width: 400,
      onFeedback: (kind, dir) => this.menuSound(kind, dir),
    });
    this.age = 0;
  }

  enter() {
    this.menu.selected = 0;
    this.age = 0;
    this.sound.play('pause');
  }

  update(dt) {
    this.age += dt;
    if (this.input.wasPressed('pause')) return this._resume();
    if (this.input.wasPressed('toMenu')) return this._quit();
    this.menu.update(this.input, dt);
  }

  _resume() {
    this.sound.play('resume');
    this.state.resume();
    this.screens.pop();
  }

  /** Finish the round now: results go up over the play screen. */
  _endRun() {
    const results = this.state.finishSession(EndReason.STOPPED);
    this.screens.pop();
    this.screens.push('results', { results });
  }

  _quit() {
    this.state.endSession();
    this.screens.change('menu');
  }

  render(ctx) {
    const { width, height } = this.config.canvas;
    const { colors, fx } = this.config;
    const t = Math.min(1, this.age / fx.overlayFadeSec);
    const ease = 1 - (1 - t) * (1 - t);
    ctx.save();
    ctx.globalAlpha = ease;
    drawOverlay(ctx, width, height, colors.overlay);
    ctx.translate(0, 10 * (1 - ease)); // content settles up into place
    drawText(ctx, this.config, 'PAUSED', width / 2, height / 2 - 150, {
      size: 56, weight: 'bold', tracking: 10, color: colors.text,
    });
    ctx.save();
    ctx.fillStyle = colors.accent;
    ctx.fillRect(width / 2 - 22, height / 2 - 112, 44, 3);
    this.menu.render(ctx);
    drawText(ctx, this.config, 'ESC RESUME    M MAIN MENU    N MUTE', width / 2, height / 2 + 190, {
      size: 12, tracking: 3, color: colors.textFaint,
    });
    ctx.restore();
  }
}
