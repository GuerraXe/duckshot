import { Screen } from './Screen.js';
import { Duck } from '../entities/Duck.js';
import {
  drawText, drawTrack, drawPointer, drawAimLine, drawAmmo, drawPellet, drawDuck, drawReloadRing, drawReadyFlash,
} from '../render/draw.js';
import { profileAt } from '../systems/Difficulty.js';
import { Aim } from '../systems/Aim.js';
import { Projectiles } from '../systems/Projectiles.js';
import { reloadSpinDeg } from '../systems/Weapon.js';
import { formatClock } from '../systems/GameModes.js';
import { Effects } from '../render/Effects.js';
import { pointOnCircle, degToRad } from '../util/math.js';

/**
 * The game screen.
 *
 * Built so far: the selected mode's track, one white duck riding it with
 * erratic, difficulty-scaled movement (DuckMotion), the teardrop gun pinned
 * to the track's center, turned only by the W / D keys (systems/Aim.js; limited
 * to the arch in Half-Shell mode), shooting (systems/Projectiles.js) and a
 * minimal HUD wired to GameState.
 *
 * Shooting: a left click fires a pellet from the muzzle in the direction the
 * pointer faces. The duck keeps moving while pellets fly. A point is scored
 * only when a pellet physically touches the duck's hitbox, never for where
 * the gun points or when the player clicks.
 *
 * Ammunition (systems/Weapon.js, owned by GameState): six rounds; each pellet
 * spends one and an empty gun does not fire (the ammo row flashes instead).
 * Right click (or R) reloads, only once the magazine is empty (a press with
 * rounds left does nothing, in every game mode): the pointer winds back, whips a
 * full turn on its pivot with after-images and an accent ring sweeping round
 * it, overshoots, snaps home, and the magazine pops full. No shots while it
 * spins; more reload presses are ignored; the duck keeps moving throughout.
 *
 * Track-independent by design: the only per-track input is the Track
 * (state.track); the aim's range comes from it. Aiming, shooting, score and
 * the HUD are one code path for every track.
 *
 * Game modes (Endless, Timed, Precision; systems/GameModes.js) run through
 * this same screen and the same mechanics. The rules only change what the
 * weapon starts with (GameState builds it), how much a hit is worth
 * (GameState.registerHit) and when the round ends: the screen asks
 * state.endReason() at the start and end of every step and, when it answers,
 * finishes the round and pushes the results screen over the frozen scene.
 * A pellet that leaves the screen is a miss (resets Precision's streak).
 *
 * Feedback (v0.9.0). Sound for every action: shot, hit (rising with the
 * streak), miss, dry click, reload whoosh + snap, round start, and a soft
 * tick each second of a Timed round's last seconds. On screen, kept small:
 * a muzzle bloom and a small recoil punch (about the pivot) on each shot; on a hit the duck
 * flashes the accent, a ring opens, a few sparks carry on along the pellet's
 * path, a hit marker snaps out and "+N" rises (render/Effects.js); HUD numbers
 * swell for a moment when they change. None of it affects play.
 */
export class PlayScreen extends Screen {
  enter() {
    this.state.startSession();
    const { gun, projectile, canvas } = this.config;
    this.aim = new Aim(this.state.track, {
      smoothingSec: gun.smoothingSec,
      deadZone: gun.deadZone,
      gapHysteresisDeg: gun.gapHysteresisDeg,
      homeDeg: this.state.mode.aim.homeDeg,
    });
    this.duck = new Duck(this.config, { level: this.state.difficultyLevel });
    this.pellets = new Projectiles({
      speed: projectile.speed,
      radius: projectile.radius,
      bounds: { x: 0, y: 0, w: canvas.width, h: canvas.height }, // the playable area
    });
    this.effects = new Effects(this.config.fx, this.config.fonts.family);
    this.readyAge = null; // seconds since the magazine snapped full (ready burst), or null
    this.dryAge = null;   // seconds since a click on an empty gun, or null
    this.recoilAge = null; // seconds since the last shot (pointer kick), or null
    this.duckFlashAge = null; // seconds since the duck was last hit, or null
    // HUD pops: seconds since each number last changed (null = at rest).
    this.pops = { score: null, ammo: null, clock: null };
    this._shown = { score: this.state.score, ammo: this.state.ammo, second: null };
    this.sound.play('start');
  }

  get weapon() {
    return this.state.weapon;
  }

  update(dt) {
    // The clock may have run out on this step's tick: end before anything
    // else can happen (no shots, no hits after time).
    if (this._checkEnd()) return;
    // Esc/P, or the window lost focus (alt-tab, another app): pause, so a
    // Timed clock never runs on while nobody is playing.
    if (this.input.wasPressed('pause') || this.input.focusLost) {
      this.state.pause(); // the pause screen plays its own sound
      this.screens.push('pause');
      return;
    }
    const track = this.state.track;
    this._updateAim(dt);

    // Reload: a press while one is running is ignored by the weapon itself.
    if (this.input.mouseRightPressed || this.input.wasPressed('reload')) this._reload();
    if (this.weapon.update(dt)) {
      this.readyAge = 0; // full again: fire the ready burst
      this.sound.play('reloadDone');
    }
    if (this.input.mousePressed) this._fire();

    // The duck moves every step, pellets in flight or not. Its center before
    // and after the move lets the pellets test against its motion, too.
    const from = this.duck.position(track);
    const fromShapes = this.duck.localHitShapes(); // the outline on screen before it moves (it may turn round)
    this.duck.setLevel(this.state.difficultyLevel);
    this.duck.update(dt, track);
    const to = this.duck.position(track);

    const hits = this.pellets.update(dt, { from, to, shapes: this.duck.localHitShapes(), fromShapes });
    for (let i = 0; i < this.pellets.lastMisses; i++) this.state.registerMiss();
    if (this.pellets.lastMisses > 0) this.sound.play('miss');
    for (const hit of hits) {
      const before = this.state.score;
      this.state.registerHit(); // one call per pellet that touched the duck
      const streak = this.state.streak;
      this.effects.hit(hit.x, hit.y, { vx: hit.vx, vy: hit.vy, points: this.state.score - before, streak });
      this.sound.play('hit', { streak });
      this.duckFlashAge = 0;
    }

    this._updateFeedback(dt);

    // Precision: the last round has just landed or flown off.
    this._checkEnd();
  }

  /** Ends the round if the game mode says so. Returns true if it did. */
  _checkEnd() {
    const reason = this.state.endReason(this.pellets.count);
    if (!reason) return false;
    const results = this.state.finishSession(reason);
    this.screens.push('results', { results });
    return true;
  }

  /** Ages the purely visual timers and notices HUD numbers that changed. */
  _updateFeedback(dt) {
    const { weapon: wc, fx } = this.config;
    this.effects.update(dt);
    const age = (v, life) => (v === null || v + dt >= life ? null : v + dt);
    this.readyAge = age(this.readyAge, wc.readyFlashSec);
    this.dryAge = age(this.dryAge, wc.dryFireSec);
    this.recoilAge = age(this.recoilAge, fx.recoilSec);
    this.duckFlashAge = age(this.duckFlashAge, fx.duckFlashSec);
    for (const k of Object.keys(this.pops)) this.pops[k] = age(this.pops[k], fx.hudPopSec);

    const s = this.state;
    const shown = this._shown;
    if (s.score !== shown.score) this.pops.score = 0;
    if (s.ammo !== shown.ammo) this.pops.ammo = 0;
    shown.score = s.score;
    shown.ammo = s.ammo;

    // Timed: in the last seconds the clock pops and ticks once a second.
    if (s.rules.timeLimit !== null) {
      const second = Math.ceil(s.timeLeft);
      if (shown.second !== null && second !== shown.second && second <= s.rules.def.warnSec && second > 0) {
        this.pops.clock = 0;
        this.sound.play('tick', { final: second <= 3 });
      }
      shown.second = second;
    }
  }

  /**
   * Starts a reload. Only an empty magazine can be reloaded: a press with
   * rounds left does nothing. A press that cannot reload an empty magazine
   * (no reserve left) clicks dry.
   */
  _reload() {
    if (this.weapon.reloading || !this.weapon.empty) return;
    if (this.weapon.reload()) this.sound.play('reload', { sec: this.weapon.reloadSec });
    else this.sound.play('dry');
  }

  /**
   * The gun is turned ONLY by the keys: hold W to turn left
   * (counter-clockwise), D to turn right, at gun.keyTurnDegPerSec. The mouse
   * never aims. The gun is locked while it reloads.
   */
  _updateAim(dt) {
    if (this.weapon.reloading) return;
    const dir = (this.input.isDown('turnRight') ? 1 : 0) - (this.input.isDown('turnLeft') ? 1 : 0);
    if (dir !== 0) this.aim.turn(dt, dir, this.config.gun.keyTurnDegPerSec);
  }

  /** The tip of the pointer: where pellets leave the gun. */
  get muzzle() {
    const { x, y } = this.aim.pivot;
    return pointOnCircle(x, y, this.config.gun.tipLength, this.aimAngle);
  }

  /**
   * Launches one pellet along the pointer's current direction, if the weapon
   * has a round and is not reloading. A click on an empty magazine flashes
   * the ammo row; a click mid-reload is simply ignored.
   */
  _fire() {
    if (!this.weapon.fire()) {
      if (!this.weapon.reloading) {
        this.dryAge = 0;
        this.sound.play('dry');
      }
      return;
    }
    // The pellet leaves along the gun's current direction (set by W / D).
    const muzzle = this.muzzle;
    this.pellets.fire(muzzle, this.aimAngle);
    this.state.registerShot();
    this.sound.play('fire');
    this.effects.muzzle(muzzle.x, muzzle.y, this.aimAngle);
    this.recoilAge = 0;
  }

  get aimAngle() {
    return this.aim.radians;
  }

  render(ctx) {
    const { colors, gun, projectile, fx } = this.config;
    const track = this.state.track;

    drawTrack(ctx, track, colors);
    this.duck.render(ctx, track);
    if (this.duckFlashAge !== null) this._renderDuckFlash(ctx, track, 1 - this.duckFlashAge / fx.duckFlashSec);
    if (this.game.showFps) this.duck.renderHitbox(ctx, track);
    // No aim line while reloading: the gun is not ready to shoot.
    if (!this.weapon.reloading) drawAimLine(ctx, track, this.aimAngle, gun, colors);
    for (const p of this.pellets.list) drawPellet(ctx, p, projectile.radius, projectile.trailLength, colors);
    this.effects.render(ctx, colors);
    this._renderGun(ctx);
    this._renderHud(ctx);
    if (this.game.showFps) this._renderMotionDebug(ctx);
  }

  /**
   * The pointer. The pivot is the track's center, always: the gun never moves,
   * it only turns. While reloading it spins on that same pivot (aim angle plus
   * the reload's spin), swells slightly mid-turn, and drags fading
   * after-images; an accent ring around it fills as the reload runs.
   */
  /** The duck drawn again in the accent color over itself, fading out (t 1 -> 0). */
  _renderDuckFlash(ctx, track, t) {
    if (!this._flashColors) {
      const { colors } = this.config;
      this._flashColors = { ...colors, duck: colors.accent, duckDetail: colors.accent, duckBeak: colors.text };
    }
    const p = this.duck.position(track);
    ctx.save();
    ctx.globalAlpha = 0.85 * t;
    drawDuck(ctx, p.x, p.y, this.config.duck.size * (1 + 0.08 * t), this.duck.facing, this._flashColors);
    ctx.restore();
  }

  _renderGun(ctx) {
    const { fx } = this.config;
    const { x, y } = this.aim.pivot;
    // Recoil: the pointer punches in a little (scaled about its pivot, so the
    // pivot itself never moves) and eases back out.
    const recoil = this.recoilAge === null ? 1 : 1 - fx.recoilScale * (1 - this.recoilAge / fx.recoilSec) ** 2;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(recoil, recoil);
    ctx.translate(-x, -y);
    this._renderGunAt(ctx, x, y);
    ctx.restore();
  }

  _renderGunAt(ctx, x, y) {
    const { gun, weapon: wc, colors } = this.config;
    const w = this.weapon;
    const ringRadius = gun.tipLength + 14;

    if (this.readyAge !== null) drawReadyFlash(ctx, x, y, ringRadius, this.readyAge / wc.readyFlashSec, colors);
    if (!w.reloading) {
      drawPointer(ctx, x, y, this.aimAngle, gun, colors);
      return;
    }

    const p = w.reloadProgress;
    drawReloadRing(ctx, x, y, ringRadius, p, colors);

    // Swell about the pivot (scale around (x, y)), so the pointer stays anchored.
    const s = 1 + wc.spinSwell * Math.sin(Math.PI * p);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.translate(-x, -y);

    // After-images: where the pointer was a moment ago. They show only while
    // it turns fast (faded by how far it moved), so the whip leaves a blur and
    // the slow wind-back and settle stay crisp.
    const now = w.spinDeg;
    for (let k = wc.spinGhosts; k >= 1; k--) {
      const pk = p - k * wc.spinGhostLag;
      if (pk <= 0) continue;
      const then = reloadSpinDeg(pk);
      const speed = Math.min(1, Math.abs(now - then) / (40 * k));
      const alpha = 0.32 * (1 - k / (wc.spinGhosts + 1)) * speed;
      if (alpha < 0.01) continue;
      ctx.globalAlpha = alpha;
      drawPointer(ctx, x, y, this.aimAngle + degToRad(then), gun, colors, { reticle: false, glow: false });
    }
    ctx.globalAlpha = 1;
    drawPointer(ctx, x, y, this.aimAngle + degToRad(now), gun, colors);
    ctx.restore();
  }

  /** F3 readout for tuning: level, current pattern, speed, shots. */
  _renderMotionDebug(ctx) {
    const level = this.state.difficultyLevel;
    const m = this.duck.motion;
    const s = this.state;
    drawText(ctx, this.config,
      `level ${level.toFixed(2)} ${profileAt(this.config, level).name} | ${m.pattern} | ${Math.round(this.duck.velocity)} px/s`
        + ` | shots ${s.shotsFired} hits ${s.hits} in flight ${this.pellets.count}`
        + ` | ammo ${s.ammo}${this.weapon.reloading ? ` reload ${this.weapon.reloadProgress.toFixed(2)}` : ''}`,
      10, this.config.canvas.height - 30, { size: 14, align: 'left', baseline: 'bottom', color: this.config.colors.accent });
  }

  /**
   * Score top-left, ammunition top-right (a big count, a row of rounds, and a
   * status line: RELOADING with a bar, or a pulsing reload prompt when empty),
   * one faint line at the bottom.
   */
  _renderHud(ctx) {
    const { colors, weapon: wc } = this.config;
    const { width, height } = this.config.canvas;
    const s = this.state;
    const label = { size: 12, tracking: 4, baseline: 'top', color: colors.textDim };

    drawText(ctx, this.config, 'SCORE', 32, 28, { ...label, align: 'left' });
    const scorePop = this._pop('score');
    drawText(ctx, this.config, String(s.score).padStart(5, '0'), 30, 46, {
      size: 40, weight: 'bold', tracking: 3, align: 'left', baseline: 'top',
      color: scorePop > 0.5 ? colors.accent : colors.text, scale: 1 + this.config.fx.hudPopScale * scorePop,
    });
    // Precision: hits / shots, and the points the next hit is worth once a streak builds.
    if (s.rules.ammoSupply !== null) {
      drawText(ctx, this.config, `HITS ${s.hits}  /  SHOTS ${s.shotsFired}`, 32, 92, { ...label, align: 'left' });
    }
    if (s.nextHitPoints > this.config.rules.pointsPerHit) {
      drawText(ctx, this.config, `STREAK ${s.streak}   NEXT HIT ×${s.nextHitPoints}`, 32, 112, {
        ...label, align: 'left', color: colors.accent,
      });
    }

    this._renderModeHud(ctx, label);

    const w = this.weapon;
    const right = width - 32;
    drawText(ctx, this.config, w.limited ? `AMMO   ${w.reserve} IN RESERVE` : 'AMMO', right, 28, { ...label, align: 'right' });
    const rowW = drawAmmo(ctx, right, 50, s.ammo, w.capacity, colors, {
      dry: this.dryAge === null ? 0 : 1 - this.dryAge / wc.dryFireSec,
      ready: this.readyAge === null ? 0 : 1 - this.readyAge / wc.readyFlashSec,
    });
    drawText(ctx, this.config, String(s.ammo), right - rowW - 18, 46, {
      size: 40, weight: 'bold', align: 'right', baseline: 'top',
      scale: 1 + 0.5 * this.config.fx.hudPopScale * this._pop('ammo'),
      color: s.ammo === 0 || this.dryAge !== null ? colors.accent : colors.text,
    });

    // Status under the rounds.
    const statusY = 92;
    if (w.reloading) {
      drawText(ctx, this.config, 'RELOADING', right, statusY, { ...label, align: 'right', color: colors.accent });
      ctx.save();
      ctx.fillStyle = colors.ammoEmpty;
      ctx.fillRect(right - rowW, statusY + 20, rowW, 3);
      ctx.fillStyle = colors.accent;
      ctx.fillRect(right - rowW, statusY + 20, rowW * w.reloadProgress, 3);
      ctx.restore();
    } else if (w.empty && w.limited && w.reserve === 0) {
      drawText(ctx, this.config, 'OUT OF AMMO', right, statusY, { ...label, align: 'right', color: colors.accent });
    } else if (w.empty) {
      const pulse = 0.55 + 0.45 * Math.sin(s.elapsed * Math.PI * 4);
      ctx.save();
      ctx.globalAlpha = pulse;
      drawText(ctx, this.config, 'RIGHT CLICK  RELOAD', right, statusY, { ...label, align: 'right', color: colors.accent });
      ctx.restore();
    }

    drawText(ctx, this.config,
      `${s.rules.label.toUpperCase()} · ${s.mode.label.toUpperCase()}    W D TURN    CLICK FIRE    RIGHT CLICK RELOAD    ESC PAUSE    N ${this.sound.muted ? 'SOUND ON' : 'MUTE'}`,
      width / 2, height - 22, { size: 12, tracking: 3, color: colors.textFaint });
  }

  /** 0..1: how strongly a HUD number is popping (1 = it just changed). */
  _pop(key) {
    const age = this.pops[key];
    if (age === null) return 0;
    const t = age / this.config.fx.hudPopSec;
    return (1 - t) * (1 - t);
  }

  /**
   * Top center, per game mode:
   *   Timed      the time left, turning the accent (and pulsing) near the end
   *   Precision  accuracy (hits / shots sit under the score)
   *   Endless    time played
   */
  _renderModeHud(ctx, label) {
    const { colors } = this.config;
    const cx = this.config.canvas.width / 2;
    const s = this.state;
    const big = { size: 40, weight: 'bold', tracking: 3, baseline: 'top', color: colors.text };

    if (s.rules.timeLimit !== null) {
      const left = s.timeLeft;
      const warn = left <= s.rules.def.warnSec;
      drawText(ctx, this.config, 'TIME LEFT', cx, 28, label);
      ctx.save();
      if (warn) ctx.globalAlpha = 0.7 + 0.3 * Math.cos((left % 1) * Math.PI * 2);
      drawText(ctx, this.config, formatClock(left), cx, 46, {
        ...big, color: warn ? colors.accent : colors.text, scale: 1 + this.config.fx.hudPopScale * this._pop('clock'),
      });
      ctx.restore();
    } else if (s.rules.ammoSupply !== null) {
      drawText(ctx, this.config, 'ACCURACY', cx, 28, label);
      drawText(ctx, this.config, `${Math.round(s.accuracy * 100)}%`, cx, 46, big);
    } else {
      drawText(ctx, this.config, 'TIME', cx, 28, label);
      drawText(ctx, this.config, formatClock(s.elapsed), cx, 46, { ...big, color: colors.textDim });
    }
  }
}
