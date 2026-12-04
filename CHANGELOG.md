# Changelog

All notable changes to DUCKSHOT. Versions follow [Semantic Versioning](https://semver.org/).

## [0.9.4] - 2026-12-04

### Added
- **CONTROLS on the main menu** opens a how-to-play overlay listing every
  control and the basic rules. Esc or BACK closes it.

### Changed
- **Reload only with an empty magazine**, in every game mode. Right click or
  R with rounds left does nothing.
- **The Half-Shell duck is as hard to hit as the Full Circle one.** Before, it
  was about 35% slower in degrees per second (aiming is by angle and the arch
  is bigger) and mostly ping-ponged between the ends. Modes can now carry a
  `motion` tuning block: Half-Shell uses `speedScale: 1.6`,
  `reverseAfterTrackFraction: 0.3` and `burstScale: 0.9` (dashes a hair
  slower).

## [0.9.3] - 2026-12-03

### Changed
- **Keyboard-only aiming.** W and D are the only way to turn the gun. The
  mouse no longer aims; a left click fires along the gun and a right click
  reloads.
- **The gun is locked while it reloads.**
- **The duck is about 30% faster** at every level, with sharper speed changes.
- **The duck sweeps the whole track.** It only turns around mid-track after
  covering 75% of the track since its last turn
  (`motion.reverseAfterTrackFraction`). Stalls, dashes and speed changes keep
  it erratic.
- The menu's showcase duck is drawn at full opacity, so it is solid white too.

## [0.9.2] - 2026-12-03

### Added
- W / D turn the gun left / right.

### Changed
- The duck is a solid white silhouette.
- The duck is faster and more erratic: about 35% faster, quicker
  turn-arounds, more bursts and reversals, and a level every 30 s.

## [0.9.1] - 2026-12-03 (review and testing pass)

### Fixed
- A click fired along the smoothed pointer, so a click straight after a quick
  flick went off target.
- The recoil effect nudged the pointer off its central pivot.
- A duck turning round within a step was hit-tested against an outline that
  was not on screen.
- Losing window focus left a Timed clock running. The game now pauses.
- The canvas did not refit when the pixel ratio changed (moving the window to
  another monitor).

### Added
- `serve.mjs`: a dependency-free local server with correct MIME types.
- A clear message instead of a blank page when `index.html` is opened as a
  file.
- `tests/audit.test.mjs`: collision checked against a brute-force reference,
  the pivot checked through rendering, the real Display and Input classes
  across window sizes, plus ammo, reload and round-end checks.

## [0.9.0] - 2026-12-03

### Added
- Sound effects synthesized with Web Audio (no sound files): fire, hit
  (pitch rises with the streak), miss, dry fire, reload, menu sounds, round
  start and game over, and Timed-mode countdown ticks.
- Mute (N) and volume (SOUND menu item), remembered in the browser.
- Hit feedback: an impact ring, sparks, a hit marker and a "+N" popup; the
  duck flashes, and the muzzle blooms on each shot.
- HUD numbers pop when they change; screens fade in, the pause overlay eases
  in, and the results screen counts the score up. The menu cursor glides.

## [0.8.0] - 2026-12-03

### Added
- Game modes: Endless, Timed (30/60/90/120 s) and Precision (30 rounds,
  streak multiplier, accuracy bonus).
- Results screen with replay; a best score for each game mode, clock length
  and track.

## [0.7.0] - 2026-12-03

### Added
- Six-round magazine and reload (right click / R) with a spin animation.

## [0.6.0] - 2026-12-03

### Added
- Shooting: pellets with swept collision against the duck's hitbox.

## [0.5.0] - 2026-12-03

### Added
- A central gun pinned to the track's center.

## [0.4.0] - 2026-12-03

### Added
- Erratic, smooth duck movement (cruise, lull, burst, reverse) and four
  difficulty levels.

## [0.3.0] - 2026-12-03

### Added
- Shared track geometry for Full Circle (360° ring) and Half-Shell (180° arch).

## [0.2.0] - 2026-12-03

### Added
- Visual identity: dark field, white duck, teardrop gun sight, minimal HUD.

## [0.1.0] - 2026-12-03

### Added
- Foundation: canvas, fixed-timestep loop, config, game state, menu, pause.
