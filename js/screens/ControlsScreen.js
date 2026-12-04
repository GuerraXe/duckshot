import { Screen } from './Screen.js';
import { MenuList } from '../ui/MenuList.js';
import { drawOverlay, drawText } from '../render/draw.js';

/**
 * How to play: the controls and the few rules a new player needs. Pushed over
 * the main menu from its CONTROLS item; the menu keeps drawing underneath.
 *
 * Closes with Esc / P, M, Enter / Space on BACK, or a click on BACK.
 */
export const CONTROL_ROWS = Object.freeze([
  ['HOLD W / D', 'Turn the gun left / right'],
  ['LEFT CLICK', 'Fire'],
  ['RIGHT CLICK / R', 'Reload (only when the magazine is empty)'],
  ['ESC / P', 'Pause'],
  ['N', 'Mute / unmute'],
]);

export const TIPS = Object.freeze([
  'Lead the duck: pellets take a moment to reach the track.',
  'Six rounds per magazine. Empty it, then reload; you cannot turn or shoot during the spin.',
  'Endless: no limit.   Timed: beat the clock.   Precision: limited rounds, hits in a row multiply.',
]);

export class ControlsScreen extends Screen {
  constructor(game) {
    super(game);
    const { width } = this.config.canvas;
    this.menu = new MenuList(this.config, [
      { label: 'BACK', onActivate: () => this._close() },
    ], {
      x: width / 2, y: 610, width: 280, height: 44, size: 22,
      onFeedback: (kind, dir) => this.menuSound(kind, dir),
    });
    this.age = 0;
  }

  enter() {
    this.menu.selected = 0;
    this.age = 0;
  }

  update(dt) {
    this.age += dt;
    if (this.input.wasPressed('pause') || this.input.wasPressed('toMenu')) {
      this.sound.play('menuSelect');
      return this._close();
    }
    this.menu.update(this.input, dt);
  }

  _close() {
    this.screens.pop();
  }

  render(ctx) {
    const { width, height } = this.config.canvas;
    const { colors, fx } = this.config;
    const cx = width / 2;
    const t = Math.min(1, this.age / fx.overlayFadeSec);
    const ease = 1 - (1 - t) * (1 - t);

    ctx.save();
    ctx.globalAlpha = ease;
    drawOverlay(ctx, width, height, colors.overlay);
    ctx.translate(0, 10 * (1 - ease)); // content settles up into place

    drawText(ctx, this.config, 'HOW TO PLAY', cx, 96, { size: 48, weight: 'bold', tracking: 8, color: colors.text });
    ctx.save();
    ctx.fillStyle = colors.accent;
    ctx.fillRect(cx - 22, 130, 44, 3);
    ctx.restore();

    // Controls: keys right-aligned in the accent color, actions left-aligned.
    const rowY = 190;
    const rowStep = 44;
    CONTROL_ROWS.forEach(([keys, action], i) => {
      const y = rowY + i * rowStep;
      drawText(ctx, this.config, keys, cx - 24, y, { size: 18, weight: 'bold', tracking: 2, align: 'right', color: colors.accent });
      drawText(ctx, this.config, action, cx + 24, y, { size: 18, align: 'left', color: colors.text });
    });

    const tipY = rowY + CONTROL_ROWS.length * rowStep + 30;
    TIPS.forEach((tip, i) => {
      drawText(ctx, this.config, tip, cx, tipY + i * 30, { size: 15, color: colors.textDim });
    });

    this.menu.render(ctx);
    drawText(ctx, this.config, 'ESC BACK', cx, 668, { size: 12, tracking: 3, color: colors.textFaint });
    ctx.restore();
  }
}
