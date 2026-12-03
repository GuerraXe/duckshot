/**
 * Stack of screens (menu, play, pause, ...).
 *
 * - change(name)  replaces the whole stack (menu -> play).
 * - push(name)    puts an overlay on top (play -> pause); the screen below
 *                 keeps rendering but stops updating.
 * - pop()         removes the top overlay.
 *
 * Only the top screen updates; screens render bottom to top.
 * Transitions requested during an update are queued and applied afterwards,
 * so a screen is never swapped out halfway through its own update().
 */
export class ScreenManager {
  constructor() {
    this.screens = new Map();
    this.stack = [];
    this.pending = [];
    // Seconds since the last change(): the Game fades the new scene in from
    // black over the first moments. Starts "long ago" (no fade).
    this.changeAge = Infinity;
  }

  register(name, screen) {
    screen.name = name;
    this.screens.set(name, screen);
  }

  get top() {
    return this.stack[this.stack.length - 1] ?? null;
  }

  change(name, params) { this.pending.push({ op: 'change', name, params }); }
  push(name, params) { this.pending.push({ op: 'push', name, params }); }
  pop() { this.pending.push({ op: 'pop' }); }

  /** Applies queued transitions. Called by the Game after each step. */
  flush() {
    while (this.pending.length) {
      const { op, name, params } = this.pending.shift();
      if (op === 'pop') {
        this.stack.pop()?.exit();
        this.top?.resume();
        continue;
      }
      const screen = this.screens.get(name);
      if (!screen) throw new Error(`Unknown screen "${name}"`);
      if (op === 'change') {
        while (this.stack.length) this.stack.pop().exit();
        this.changeAge = 0;
      } else {
        this.top?.suspend();
      }
      this.stack.push(screen);
      screen.enter(params ?? {});
    }
  }

  update(dt) {
    this.changeAge += dt;
    this.top?.update(dt);
  }

  render(ctx) {
    for (const screen of this.stack) screen.render(ctx);
  }
}
