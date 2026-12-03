import { pointInRect } from '../util/math.js';
import { drawText, measureText, drawPointer } from '../render/draw.js';

/**
 * A vertical list of selectable menu items, driven by keyboard or mouse.
 * Used by the main menu and the pause menu.
 *
 * Item shape:
 *   { label: string | () => string,
 *     onActivate?: () => void,              // Enter/Space or click
 *     onAdjust?: (direction: -1|1) => void, // Left/Right; makes the item a selector
 *     hidden?: () => boolean,               // left out (and the rest close up) while true
 *     silent?: boolean }                    // no select sound (the action makes its own)
 *
 * Feedback: `onFeedback(kind, dir)` is called with 'move' (selection changed),
 * 'adjust' (a selector stepped; dir -1/1) or 'select' (an item activated).
 * Screens route it to the sound. It runs before the item's action, so an
 * action that mutes the sound still gets its click.
 *
 * The sight beside the selected item glides to it (eased per step) instead of
 * jumping, which makes keyboard and hover navigation feel continuous.
 */
export class MenuList {
  constructor(config, items, {
    x, y, spacing = 60, width = 440, height = 48, size = 26, tracking = 6, onFeedback = () => {},
  }) {
    this.config = config;
    this.items = items;
    this.layout = { x, y, spacing, width, height, size, tracking };
    this.onFeedback = onFeedback;
    this._selected = 0;
    this.cursor = null; // { y, half }: where the sight is drawn; eases toward the selected item
  }

  get selected() {
    return this._selected;
  }

  /** Setting the selection from outside (screen enter) snaps the sight there. */
  set selected(i) {
    this._selected = i;
    this.cursor = null;
  }

  _rect(i) {
    const { x, y, spacing, width, height } = this.layout;
    return { x: x - width / 2, y: y + i * spacing - height / 2, w: width, h: height };
  }

  /** The items currently shown, in order. Indexes (selected, rects) count these. */
  get visible() {
    return this.items.filter((item) => !item.hidden?.());
  }

  _label(item) {
    return typeof item.label === 'function' ? item.label() : item.label;
  }

  update(input, dt = 1 / 60) {
    const items = this.visible;
    const n = items.length;
    const before = this._selected;
    if (this._selected >= n) this._selected = n - 1;
    if (input.wasPressed('up')) this._selected = (this._selected - 1 + n) % n;
    if (input.wasPressed('down')) this._selected = (this._selected + 1) % n;

    // Mouse: hovering selects; clicking activates (or steps a selector by side).
    let clicked = false;
    if (input.mouseMoved || input.mousePressed) {
      const { x, y } = input.mouse;
      const hit = items.findIndex((_, i) => pointInRect(x, y, this._rect(i)));
      if (hit !== -1) {
        this._selected = hit;
        clicked = input.mousePressed;
      }
    }
    if (this._selected !== before) this.onFeedback('move', 0);
    this._easeCursor(dt);

    const item = items[this._selected];
    if (item.onAdjust) {
      for (const dir of [-1, 1]) {
        if (!input.wasPressed(dir < 0 ? 'left' : 'right')) continue;
        this.onFeedback('adjust', dir);
        item.onAdjust(dir);
      }
    }
    if (input.wasPressed('confirm') || clicked) {
      if (item.onActivate) {
        if (!item.silent) this.onFeedback('select', 0);
        item.onActivate();
      } else if (item.onAdjust) {
        const dir = clicked && input.mouse.x < this.layout.x ? -1 : 1;
        this.onFeedback('adjust', dir);
        item.onAdjust(dir);
      }
    }
  }

  /** Moves the sight part of the way to the selected item's row. */
  _easeCursor(dt) {
    const r = this._rect(Math.min(this._selected, this.visible.length - 1));
    const targetY = r.y + r.h / 2;
    if (!this.cursor) {
      this.cursor = { y: targetY, half: null };
      return;
    }
    const k = 1 - Math.exp(-this.config.fx.menuCursorEase * dt);
    this.cursor.y += (targetY - this.cursor.y) * k;
    if (Math.abs(targetY - this.cursor.y) < 0.25) this.cursor.y = targetY;
    // The half width of the label pointed at (measured in render).
    const c = this.cursor;
    if (c.targetHalf !== undefined) {
      c.half = c.half === null ? c.targetHalf : c.half + (c.targetHalf - c.half) * k;
      if (Math.abs(c.targetHalf - c.half) < 0.25) c.half = c.targetHalf;
    }
  }

  /**
   * Plain letter-spaced labels. The selected one turns white and gets a small
   * teardrop sight pointing at it: the same shape as the in-game pointer.
   */
  render(ctx) {
    const { colors } = this.config;
    const { size, tracking } = this.layout;
    const pointerSize = { backRadius: 6, tipLength: 19 };
    this.visible.forEach((item, i) => {
      const r = this._rect(i);
      const active = i === this.selected;
      const cy = r.y + r.h / 2;
      let label = this._label(item);
      if (item.onAdjust) label = `‹  ${label}  ›`; // ‹ label ›
      const weight = active ? 'bold' : 'normal';

      drawText(ctx, this.config, label, this.layout.x, cy, {
        size, weight, tracking,
        color: active ? colors.text : colors.textDim,
      });
      if (active) {
        // The sight glides vertically (cursor.y) and horizontally (half
        // width of the label it points at, eased the same way).
        const half = measureText(ctx, this.config, label, { size, weight, tracking }) / 2;
        const c = this.cursor;
        let y = cy;
        let h = half;
        if (c) {
          c.targetHalf = half;
          if (c.half === null) c.half = half;
          y = c.y;
          h = c.half;
        }
        drawPointer(ctx, this.layout.x - h - 34, y, 0, pointerSize, colors, {
          reticle: false, glow: false, lineWidth: 2,
        });
      }
    });
  }
}
