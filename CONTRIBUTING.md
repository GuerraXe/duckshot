# Contributing to DUCKSHOT

Thanks for your interest! Issues and pull requests are welcome.

## Setup

There is nothing to install. You need Node.js 18+ (for the tests and the local
server) and a desktop browser.

```sh
git clone https://github.com/GuerraXe/duckshot.git
cd duckshot
node serve.mjs     # play at http://localhost:8000
node --test        # run the test suite
```

Handy dev URLs: `?screen=play&mode=halfShell&game=timed&time=30&debug=1`
(see "Dev URL options" in the README). Press **F3** in game for the debug
readout and the duck's hitbox.

## Ground rules

- **No dependencies and no build step.** Plain ES modules that run straight
  in the browser.
- **Tunables go in `js/config.js`**, not in game code. Config is frozen;
  values that change during play belong in `GameState`.
- **Scoring is physical.** A point is scored only when a pellet touches the
  duck's hitbox, never for aim proximity.
- **The gun never leaves its pivot** (the track's center); it only turns.
- **Keep the look minimal:** near-black field, white for what matters, one
  accent color (`#ff6a3d`).
- **Add or update tests** for behavior changes (`tests/*.test.mjs`,
  `node:test`, no frameworks). `node --test` must pass; CI runs it on Node 20,
  22 and 24.

## Pull requests

1. Keep each PR focused on one change.
2. Describe what changed and how you checked it in a real browser.
3. Add a line under "Unreleased" in `CHANGELOG.md`.
