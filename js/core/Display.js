/**
 * Owns the canvas: fixed logical resolution, letterboxed to fit the window,
 * and backed by enough real pixels to stay sharp on HiDPI displays.
 *
 * Game code always draws in logical coordinates (CONFIG.canvas.width x height).
 */
export class Display {
  constructor(canvas, { width, height }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = width;
    this.height = height;
    this.pixelScale = 1; // backing-store pixels per logical unit

    this._onResize = () => this.fit();
    window.addEventListener('resize', this._onResize);
    this.fit();
  }

  fit() {
    this.dpr = window.devicePixelRatio || 1;
    const scale = Math.min(window.innerWidth / this.width, window.innerHeight / this.height);
    const cssWidth = Math.max(1, Math.floor(this.width * scale));
    const cssHeight = Math.max(1, Math.floor(this.height * scale));
    const dpr = this.dpr;

    this.canvas.style.width = `${cssWidth}px`;
    this.canvas.style.height = `${cssHeight}px`;
    this.canvas.width = Math.round(cssWidth * dpr);
    this.canvas.height = Math.round(cssHeight * dpr);
    this.pixelScale = this.canvas.width / this.width;
  }

  /** Resets the transform to logical coordinates and clears the frame. */
  beginFrame(background) {
    // Moving the window to a monitor with another pixel ratio (or some zoom
    // changes) fires no resize: refit, so the canvas stays sharp.
    if ((window.devicePixelRatio || 1) !== this.dpr) this.fit();
    const { ctx } = this;
    ctx.setTransform(this.pixelScale, 0, 0, this.pixelScale, 0, 0);
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, this.width, this.height);
  }

  /** Converts a mouse event's client position to logical canvas coordinates. */
  toLogical(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * this.width,
      y: ((clientY - rect.top) / rect.height) * this.height,
    };
  }

  destroy() {
    window.removeEventListener('resize', this._onResize);
  }
}
