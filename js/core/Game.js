import { Display } from './Display.js';
import { Input } from './Input.js';
import { ScreenManager } from './ScreenManager.js';
import { GameState } from '../state/GameState.js';
import { Sound } from '../audio/Sound.js';
import { drawText } from '../render/draw.js';

/**
 * Top-level object. Owns the shared systems and runs the main loop.
 *
 * Loop: fixed-timestep updates (CONFIG.loop.updatesPerSecond) with rendering
 * once per animation frame. Fixed steps keep movement and timing identical on
 * 60 Hz and 144 Hz monitors, which matters for an aiming game.
 *
 * Screens receive the Game in their constructor and reach shared systems
 * through it: game.config, game.input, game.state, game.screens, game.sound.
 *
 * The Game also owns two things that belong to no single screen: the mute
 * key (works everywhere, with a brief SOUND ON/OFF note) and the fade in
 * from black after every screen change.
 */
export class Game {
  constructor(canvas, config) {
    this.config = config;
    this.display = new Display(canvas, config.canvas);
    this.input = new Input(this.display, config.controls);
    this.screens = new ScreenManager();
    this.state = new GameState(config);
    this.sound = new Sound(config);
    this.sound.attach();
    this.toast = null; // { text, age }: the mute note

    this.step = 1 / config.loop.updatesPerSecond;
    this.accumulator = 0;
    this.lastTime = 0;
    this.running = false;
    this.rafId = 0;

    this.showFps = config.debug.showFps;
    this.fps = 0;
    this._fpsFrames = 0;
    this._fpsTime = 0;

    this._frame = this._frame.bind(this);
  }

  start(firstScreen) {
    this.screens.change(firstScreen);
    this.screens.flush();
    this.running = true;
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this._frame);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.rafId);
  }

  _frame(now) {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(this._frame);

    const frameTime = Math.min((now - this.lastTime) / 1000, this.config.loop.maxFrameTime);
    this.lastTime = now;
    this.accumulator += frameTime;
    this._trackFps(frameTime);

    while (this.accumulator >= this.step) {
      this._update(this.step);
      this.accumulator -= this.step;
    }
    this._render();
  }

  _update(dt) {
    if (this.input.wasPressed('toggleDebug')) this.showFps = !this.showFps;
    if (this.input.wasPressed('mute')) {
      const muted = this.sound.toggleMute();
      this.toast = { text: muted ? 'SOUND OFF' : 'SOUND ON', age: 0 };
    }
    if (this.toast && (this.toast.age += dt) >= this.config.fx.toastSec) this.toast = null;
    this.state.tick(dt);
    this.screens.update(dt);
    this.screens.flush();
    this.input.endFrame();
  }

  _render() {
    const { ctx } = this.display;
    this.display.beginFrame(this.config.canvas.background);
    this.screens.render(ctx);
    this._renderFade(ctx);
    if (this.toast) this._renderToast(ctx);
    if (this.showFps) this._renderDebug(ctx);
  }

  /** After a screen change, the new scene comes up out of the background color. */
  _renderFade(ctx) {
    const t = this.screens.changeAge / this.config.fx.screenFadeSec;
    if (t >= 1) return;
    ctx.save();
    ctx.globalAlpha = (1 - t) * (1 - t); // eased: quick at first, soft at the end
    ctx.fillStyle = this.config.canvas.background;
    ctx.fillRect(0, 0, this.config.canvas.width, this.config.canvas.height);
    ctx.restore();
  }

  /** "SOUND OFF" / "SOUND ON", bottom center, fading out. */
  _renderToast(ctx) {
    const { colors, fx, canvas } = this.config;
    const t = this.toast.age / fx.toastSec;
    ctx.save();
    ctx.globalAlpha = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
    drawText(ctx, this.config, this.toast.text, canvas.width / 2, canvas.height - 56, {
      size: 13, tracking: 5, weight: 'bold', color: this.sound.muted ? colors.textDim : colors.accent,
    });
    ctx.restore();
  }

  _trackFps(frameTime) {
    this._fpsFrames += 1;
    this._fpsTime += frameTime;
    if (this._fpsTime >= 0.5) {
      this.fps = Math.round(this._fpsFrames / this._fpsTime);
      this._fpsFrames = 0;
      this._fpsTime = 0;
    }
  }

  _renderDebug(ctx) {
    const top = this.screens.top?.name ?? '-';
    drawText(ctx, this.config, `${this.fps} fps | screen: ${top} | status: ${this.state.status}`, 10, this.config.canvas.height - 10, {
      size: 14, align: 'left', baseline: 'bottom', color: this.config.colors.accent,
    });
  }
}
