/**
 * Polled input. DOM events are recorded as they arrive; screens read them during
 * update(). One-shot "pressed" flags last until endFrame() runs after a
 * simulation step, so a quick tap is never missed and never handled twice.
 */
export class Input {
  constructor(display, controls) {
    this.display = display;
    this.controls = controls;

    this.keysDown = new Set();
    this.keysPressed = new Set();
    // Logical canvas coordinates. They may fall outside the canvas (cursor in
    // the letterbox bars): aiming still uses them, because only the direction
    // from the gun's pivot matters. `seen` turns true at the first movement.
    this.mouse = { x: display.width / 2, y: display.height / 2, down: false, inside: false, seen: false };
    this._client = null; // last cursor position in window (CSS) pixels
    this.mousePressed = false;      // left button went down this step
    this.mouseRightPressed = false; // right button went down this step
    this.mouseMoved = false;
    this.focusLost = false;         // the window lost focus or the tab was hidden this step

    const canvas = display.canvas;
    this._handlers = [
      [window, 'keydown', (e) => this._onKeyDown(e)],
      [window, 'keyup', (e) => this.keysDown.delete(e.code)],
      [window, 'blur', () => this._onFocusLost()],
      // Tracked on the window, not the canvas, so the gun keeps following the
      // cursor when it is over the letterbox bars around the canvas.
      [window, 'pointermove', (e) => this._onMouseMove(e)],
      // The canvas changes size and place on resize: re-map the last cursor
      // position so the aim stays on it without waiting for the mouse to move.
      [window, 'resize', () => this._remap()],
      [canvas, 'mousedown', (e) => this._onMouseDown(e)],
      [window, 'mouseup', () => { this.mouse.down = false; }],
      [canvas, 'contextmenu', (e) => e.preventDefault()],
    ];
    const doc = globalThis.document;
    if (doc) this._handlers.push([doc, 'visibilitychange', () => { if (doc.hidden) this._onFocusLost(); }]);
    for (const [target, type, fn] of this._handlers) target.addEventListener(type, fn);
  }

  /** Keys and buttons held when focus left will never see their release. */
  _onFocusLost() {
    this.keysDown.clear();
    this.mouse.down = false;
    this.focusLost = true;
  }

  _onKeyDown(e) {
    if (this._isBound(e.code)) e.preventDefault(); // stop Space/arrows scrolling, F3 search
    if (!e.repeat) this.keysPressed.add(e.code);
    this.keysDown.add(e.code);
  }

  _onMouseMove(e) {
    this._client = { x: e.clientX, y: e.clientY };
    this._remap();
    this.mouse.seen = true;
    this.mouseMoved = true;
  }

  _remap() {
    if (!this._client) return;
    const p = this.display.toLogical(this._client.x, this._client.y);
    this.mouse.x = p.x;
    this.mouse.y = p.y;
    this.mouse.inside = p.x >= 0 && p.y >= 0 && p.x <= this.display.width && p.y <= this.display.height;
  }

  _onMouseDown(e) {
    if (e.button === 2) {
      this._onMouseMove(e);
      this.mouseRightPressed = true;
      return;
    }
    if (e.button !== 0) return;
    this._onMouseMove(e);
    this.mouse.down = true;
    this.mousePressed = true;
  }

  _isBound(code) {
    return Object.values(this.controls).some((codes) => codes.includes(code));
  }

  /** True while any key bound to `action` (a key of CONFIG.controls) is held. */
  isDown(action) {
    return this.controls[action].some((code) => this.keysDown.has(code));
  }

  /** True on the step a key bound to `action` went down. */
  wasPressed(action) {
    return this.controls[action].some((code) => this.keysPressed.has(code));
  }

  /** Clears one-shot flags. Called by the Game after each simulation step. */
  endFrame() {
    this.keysPressed.clear();
    this.mousePressed = false;
    this.mouseRightPressed = false;
    this.mouseMoved = false;
    this.focusLost = false;
  }

  destroy() {
    for (const [target, type, fn] of this._handlers) target.removeEventListener(type, fn);
  }
}
