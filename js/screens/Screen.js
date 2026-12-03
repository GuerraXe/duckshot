/**
 * Base class for screens. Override what you need; every hook is optional.
 *
 * Lifecycle (driven by ScreenManager):
 *   enter(params)  became active (change or push)
 *   suspend()      another screen was pushed on top
 *   resume()       the screen on top was popped
 *   exit()         removed from the stack
 * Per frame:
 *   update(dt)     only while on top of the stack; dt in seconds (fixed step)
 *   render(ctx)    every frame while anywhere in the stack
 */
import { SILENT } from '../audio/Sound.js';

export class Screen {
  constructor(game) {
    this.game = game;
    this.name = '';
  }

  get config() { return this.game.config; }
  get input() { return this.game.input; }
  get state() { return this.game.state; }
  get screens() { return this.game.screens; }
  /** The game's Sound, or a silent stand-in when there is none (tests). */
  get sound() { return this.game.sound ?? SILENT; }

  /** MenuList feedback -> menu sounds. Pass as a MenuList's onFeedback. */
  menuSound(kind, dir) {
    const name = { move: 'menuMove', adjust: 'menuAdjust', select: 'menuSelect' }[kind];
    if (name) this.sound.play(name, { dir });
  }

  /** The SOUND menu item shared by the main and pause menus. */
  soundMenuItem() {
    return {
      label: () => `SOUND  ${this.sound.label}`,
      onAdjust: (dir) => this.sound.cycleVolume(dir), // also unmutes
      onActivate: () => this.sound.toggleMute(),
    };
  }

  enter(_params) {}
  suspend() {}
  resume() {}
  exit() {}
  update(_dt) {}
  render(_ctx) {}
}
