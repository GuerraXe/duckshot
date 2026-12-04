# DUCKSHOT

[![tests](https://github.com/GuerraXe/duckshot/actions/workflows/test.yml/badge.svg)](https://github.com/GuerraXe/duckshot/actions/workflows/test.yml)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![no dependencies](https://img.shields.io/badge/dependencies-none-brightgreen.svg)
[![play in the browser](https://img.shields.io/badge/play-in%20your%20browser-ff6a3d.svg)](https://guerraxe.github.io/duckshot/)

A minimalist browser arcade game inspired by the carnival duck shooting
gallery, with a twist: **the duck rides a track that goes around you**, and
your gun sits in the middle and turns to aim.

**▶ Play it now: <https://guerraxe.github.io/duckshot/>** (desktop browser)

![DUCKSHOT gameplay: the gun in the center of the ring, a hit on the duck](docs/screenshot-ring.png)

Plain HTML5 canvas and JavaScript (ES modules). No build step, no
dependencies, no assets to download: even the sound effects are synthesized
in the browser.

## Features

- **Two tracks.** *Full Circle*, a 360° ring with the gun able to turn all the
  way round, and *Half-Shell*, a 180° arch over the top where the gun sweeps
  from end to end.
- **A hard-to-hit duck.** It sweeps the whole track, but erratically: it
  speeds up, stalls, dashes and turns around without warning. It gets faster
  the longer you play, through four difficulty levels.
- **Keyboard aiming.** W and D turn the gun. The pellet flies in a straight
  line at a set speed, so you have to lead the duck. A hit counts only when a
  pellet physically touches it.
- **A six-round magazine.** You can only reload once it is empty. Reloading
  spins the gun on its pivot, and you can't shoot or turn while it spins.
- **Three game modes:** Endless, Timed (30 s to 2 min) and Precision (30
  rounds; hits in a row multiply, and accuracy pays a bonus).
- **Results screen** with hits, shots, accuracy and best streak, plus your
  best score for each mode and track, saved in the browser.
- **Arcade feedback:** synthesized sound effects (mute with N or set the
  volume in the menu), hit sparks and markers, HUD pops and smooth screen
  transitions, all kept minimal.

| Main menu | Half-Shell, Timed |
|---|---|
| ![Main menu](docs/screenshot-menu.png) | ![Half-Shell track](docs/screenshot-arch.png) |

## Quick start

### Play online

Open **<https://guerraxe.github.io/duckshot/>** in a current desktop Chrome,
Edge, Firefox or Safari. Click once so the browser allows sound.

### Run it locally

You need [Node.js](https://nodejs.org/) 18 or later (no `npm install`; there
are no dependencies) or Python 3.

```sh
git clone https://github.com/GuerraXe/duckshot.git
cd duckshot
node serve.mjs        # or: npm start
```

Then open <http://localhost:8000>.

No Node? Run `python3 -m http.server 8000` instead (on Windows: `py -m http.server 8000`).
Don't open `index.html` by double-clicking it: browsers won't load ES modules
from `file://`, and the page will tell you so. See
[Running locally](#running-locally) for other options and troubleshooting.

### Run the tests

```sh
node --test           # or: npm test
```

## Controls

| Action | Keys |
|---|---|
| Turn the gun left / right | Hold **W** / **D** (the mouse does not aim) |
| Fire | Left click |
| Reload | Right click / **R**, only with an empty magazine (the gun is locked while it reloads) |
| Pause / resume | **Esc** / **P** (also pauses itself if the window loses focus) |
| Mute / unmute | **N** (any screen) |
| Menu: choose / change / select | ↑ ↓ (W S) / ← → (A D) / Enter, Space or click |
| Volume | ← → on the SOUND menu item |
| How to play | **CONTROLS** on the main menu (Esc or BACK closes it) |
| End run (while paused) | END RUN item; **M** goes to the main menu without recording the run |
| Results | **R** replay, **M** main menu |
| Debug readout + duck hitbox | **F3** |

## How to play

1. On the main menu pick a **GAME** mode, a **TRACK** and (for Timed) a
   **TIME**, then **PLAY**. Your choices are remembered.
2. Turn the gun with W and D, and lead the duck: pellets take time to reach
   the track.
3. Watch your magazine (top right). When it is empty, reload with a right
   click (or R); with rounds left, reloading does nothing. You can't turn or
   shoot during the spin.
4. Every round ends on the results screen: **Timed** when the clock runs out,
   **Precision** when your last round lands, and **Endless** when you choose
   END RUN from the pause menu.

| Game mode | Rules |
|---|---|
| **Endless** | No clock, no limit. One point per hit. |
| **Timed** | A countdown of 0:30, 1:00, 1:30 or 2:00. Score all you can. |
| **Precision** | 30 rounds in total. Hits in a row are worth 1, 2, 3, 4, then 5 points, and a miss resets the streak. At the end, your score is multiplied by your accuracy and added as a bonus (100% doubles it). |

## Status

**v0.9.4.** The game is complete and playable: both tracks, all three game
modes, the results screen, sound and feedback. 137 automated tests cover the
geometry, duck movement, aiming, collision, the weapon, game modes, screens,
sound and effects. See [CHANGELOG.md](CHANGELOG.md) for the history.

### Known limitations

- **Desktop only:** keyboard and mouse. There are no touch controls.
- **Pointer lock is not used.** Clicks outside the game canvas (in the
  letterbox bars of a wide window) don't fire.
- **One duck at a time.** There are no levels or progression beyond the
  difficulty ramp.
- **Local saves.** Best scores and settings live in the browser's
  localStorage, so they're per browser and lost if site data is cleared.
- **Sound needs a first input.** It starts only after the first click or key
  press (a browser rule).
- **Some checks need a human.** The tests drive the game logic and screens in
  Node with stand-ins for the canvas and audio. Rendering was checked in
  headless Chrome, but how the sounds actually sound needs a person in a real
  browser.

## Sound and feedback

**Sound** (`js/audio/`). Every effect is synthesized with the Web Audio API
(`audio/sfx.js`), so there are no audio files to load:

| Event | Sound |
|---|---|
| Pellet fired | tight pop over a low thump (slightly varied each shot) |
| Duck hit | bright two-note "ting"; rises in pitch as a streak builds |
| Missed shot (pellet leaves the screen) | quiet, dull drop |
| Click on an empty gun | dry click |
| Reload | latch click, then a whoosh rising through the spin; two clicks and a chime when full |
| Menus | soft tick on move, two tones on ←→, a short chord on select; pause/resume chimes |
| Round start / round over | rising arpeggio / falling phrase (a rising fanfare for a new best) |
| Timed, last 10 seconds | one soft tick per second, brighter for the last three |

**Audio controls.** Press **N** on any screen to mute or unmute (a brief
SOUND OFF / SOUND ON note confirms it). The **SOUND** item on the main and
pause menus sets the volume with ←→ (25 / 50 / 75 / 100%) and toggles mute
with Enter or a click. Both settings are remembered in the browser. Browsers
only allow sound after the first key press or click on the page; the tab's
audio is suspended while it is hidden.

**Visual feedback** (kept small; one accent color, nothing longer than ~0.6 s):

- On a shot: a brief bloom at the muzzle and a small recoil punch (the pointer scales about its pivot, which never moves).
- On a hit: the duck flashes the accent, a ring opens at the impact point, a
  few sparks carry on along the pellet's path, a hit marker snaps out, and
  "+N" rises (accent when a streak multiplies it).
- HUD: score, ammo count and the final-seconds clock swell briefly when they change.
- Transitions: every screen change fades in from black; the pause overlay
  fades and settles into place (resuming is instant); the results screen
  counts the score up and brings the stats in one after another; the menu's
  teardrop sight glides between items.

Performance: effects live in fixed-size pools that are reused (no allocations
per shot), use no canvas shadows, and are capped; simultaneous sounds are
capped (`audio.maxVoices`) and a sound cannot stack on itself within a few
milliseconds. All the numbers are in `audio` and `fx` in `config.js`.

## Game modes

`js/systems/GameModes.js` turns an entry of `gameModes` in `config.js` into a
small rules object. Rules decide only three things; everything else is shared:

| | Endless | Timed | Precision |
|---|---|---|---|
| Ammunition | 6-round magazine, endless reserve | same | 30 rounds total (6 + 24 in reserve) |
| Points per hit | 1 | 1 | 1, 2, 3, 4, 5 for hits in a row (`streakMax`); a miss resets |
| Round ends | END RUN (pause menu) | clock reaches 0 (`timeLimits`) | every round spent and the last pellet landed or off screen |
| End bonus | none | none | round(score × accuracy × `accuracyBonus`) |
| HUD, top center | time played | time left (accent for the last `warnSec` s) | accuracy, with hits / shots under the score |

- **One code path.** `GameState.startSession` builds the rules and the weapon
  (Precision's weapon gets a limited `reserve`: a reload moves only what is
  left, and is refused when the reserve is empty). `PlayScreen` asks
  `state.endReason()` at the start and end of every step; when it answers, it
  calls `state.finishSession()` and pushes the results screen over the frozen
  scene. The clock is checked before anything else in a step, so nothing is
  fired or scored after time.
- **Hits and misses.** A hit is still only a pellet touching the duck
  (`registerHit`, which adds the rules' points for the current streak). A
  pellet that leaves the screen is a miss (`Projectiles.lastMisses` →
  `registerMiss`), which resets the streak. Accuracy = hits / shots fired.
- **Ending a run.** The pause menu has RESUME, END RUN (finish and show
  results, in any mode) and MAIN MENU (abandon: nothing is recorded).
- **Results.** `ResultsScreen` shows the heading (TIME'S UP, OUT OF AMMO or
  RUN OVER), the mode, clock and track, the final score (and for Precision how
  much came from the bonus), NEW BEST or your best, hits, shots fired, accuracy
  and best streak. REPLAY (Enter on it, or R) starts the same game mode, track
  and clock again; MAIN MENU (or M) goes back. It ignores input for its first
  0.6 s (`results.inputDelaySec`), so a last shot cannot press a button.
- **Best scores** are kept per game mode, clock length and track
  (`endless:fullCircle`, `timed60:halfShell`, ...). Bests saved before v0.8.0
  count as Endless.

## Duck movement and difficulty

The duck's speed is a signed velocity along the track (pixels per second,
`+` = clockwise). It is never set directly. Each step it is steered toward a
target, by at most the current acceleration and more gently as it gets close,
so every change of speed or direction shows as a slow-down or a speed-up.
The target comes from a sequence of short **patterns**:

| Pattern | What the duck does |
|---|---|
| cruise | settles to a new random speed in the level's range |
| lull | slows right down for a moment (a feint) |
| burst | dashes at the level's burst speed for about half a second, then cruises |
| reverse | brakes through zero and speeds up the other way |

A small two-sine wobble on the cruising speed stops it from looking mechanical.
Guards keep it readable: every pattern lasts at least `motion.minHoldSec`
(bursts excepted), and bursts and reversals have cooldowns. On the Half-Shell
arch the duck also bounces back at each end at its current speed.

**Per-track tuning.** A mode in `config.js` can carry a `motion` block. The
Half-Shell arch has a larger radius than the ring, and aiming is by angle, so
it sets `speedScale: 1.6` (the same degrees per second as the ring),
`reverseAfterTrackFraction: 0.3` (it turns mid-arch instead of just
ping-ponging between the ends) and `burstScale: 0.9` (its dashes are a hair
slower). Every move
still goes through `Track.advance`, so the duck cannot leave its track.

**Difficulty** lives in `config.js` under `difficulty.levels`: Easy, Normal,
Hard, Expert. Each level sets cruise speeds, burst speed, accelerations, how
long patterns last and how likely bursts, reversals and lulls are. Levels can
be fractional, and every number is blended between neighbouring levels, so
difficulty rises smoothly. The level rises with time played
(`secondsPerLevel`); to make it follow score instead, change
`GameState.difficultyLevel`. Measured:

| Level | Mean speed | 95th percentile | Turn-arounds per minute |
|---|---|---|---|
| Easy | 243 px/s | 401 px/s | ~7.5 |
| Normal | 313 px/s | 524 px/s | ~10 |
| Hard | 392 px/s | 649 px/s | ~11 |
| Expert | 459 px/s | 771 px/s | ~14 |

(Full Circle, five 2-minute runs per level; turn-arounds count arch-end
bounces too.) **Coverage:** a mid-track turn-around is only allowed after
the duck has travelled `motion.reverseAfterTrackFraction` (75%) of the track
since its last turn, so it sweeps the whole ring or arch instead of hovering
in one part. A level is added every `difficulty.secondsPerLevel` (30 s).

**Hitbox.** The duck's drawing and its hitbox are both defined in
`render/draw.js` on the same 50-unit grid (`DUCK_SHAPE`, `DUCK_HITBOX`). The
hitbox is a body ellipse plus circles and rectangles for the chest, tail,
neck, head and beak. Only the last sliver of the tail tip and the beak tip
fall outside it. `Duck.hitShapes` and `Duck.containsPoint` place and mirror it
exactly as the duck is drawn. Tests check the drawn outline against the hitbox.
Press **F3** in play to see the hitbox outlined, with the level, current
pattern and speed.

## Aiming

The gun's pivot is the track's center and never moves; only its direction
changes. **Only the keyboard aims** (since v0.9.3): hold **W** to turn the gun
left (counter-clockwise) and **D** to turn it right (clockwise), at
`gun.keyTurnDegPerSec` (240°/s). Holding both cancels out. The mouse does not
aim at all; a left click fires along the gun's direction and a right click
reloads. **The gun is locked while it reloads.**

- **Full Circle:** the gun turns all the way round, as far as you hold the key.
- **Half-Shell:** the gun turns along the arch, from 180° to 360°, and stops
  exactly at each end. It never points into the open bottom.

`js/systems/Aim.js` still has the mouse-direction code (with smoothing and
dead zone) from earlier versions; the game no longer calls it.

## Shooting

`js/systems/Projectiles.js` owns the pellets; `PlayScreen` fires them and
turns hits into score.

- **Firing:** each left click on the canvas fires one pellet from the
  pointer's tip, in the direction the pointer faces at that moment. Settings
  are under `projectile` in `config.js`: speed (900 px/s), radius (3 px),
  trail length and hit-flash time.
- **Only contact scores.** A point is awarded only when the pellet's body (a
  3 px circle) overlaps the duck's hitbox. Where the gun points, how close the
  aim is and when you clicked count for nothing: a pellet aimed straight at the
  duck misses if the duck has moved on by the time it gets there.
- **Accurate collision.** Both the pellet and the duck move during a step, so
  the test runs in the duck's frame, where the duck stands still and the
  pellet moves by the difference. That path is checked at intervals of half a
  pellet radius against every hitbox shape (true distance to the body ellipse,
  circles and rectangles). Fast pellets cannot skip through the duck.
- **One pellet, one point.** On contact the pellet is removed in the same
  step and reported once; `GameState.registerHit` adds one hit and
  `rules.pointsPerHit` (1) to the score. `registerShot` counts shots fired.
- **Cleanup.** A pellet is removed when it hits the duck or once it is fully
  outside the 1280×720 playable area.
- **Feedback:** a small white pellet with a short fading streak, and an
  accent ring at the point of contact. F3 adds shots, hits and pellets in flight.

## Ammo and reloading

`systems/Weapon.js` owns the magazine; `GameState` creates a fresh one each
round (`state.weapon`, with `state.ammo` reading its count). Numbers live in
`weapon` in `config.js`.

- **Magazine:** six rounds. Each left click that fires spends one. With the
  magazine empty, a click fires nothing: the big ammo count and the spent
  rounds flash the accent, and a pulsing RIGHT CLICK RELOAD prompt shows.
- **Reload:** right click (or R), only when the magazine is empty, in every
  game mode; with rounds left the press does nothing. It lasts 0.8 s and refills the magazine to six **at the end**, never
  part-way. While it runs the gun cannot shoot and further reload presses are
  ignored (they do not restart or stretch it). The duck keeps moving.
- **The spin:** the pointer winds back about 24°, whips forward through a
  full turn with an ease-in-out (fastest mid-turn), overshoots by 14° and
  snaps back to exactly 360°, so it lands on the current aim with no jump.
  It turns on its pivot the whole time and swells up to 12% about that same
  point. Fading after-images trail it only while it turns fast; an accent ring
  around the gun fills clockwise with progress; the aim line is hidden. When
  it ends, a ring bursts outward from the gun and the six rounds pop up in a
  ripple. The spin is a pure function of progress (`reloadSpinDeg`), so the
  drawing always matches the timer.
- **HUD:** top right shows the count as a big number next to a row of six
  rounds, with RELOADING and a progress bar under them during a reload.

## Look

A clean, minimal arcade shooting gallery. The duck, the track and the pointer
are the only things that draw the eye.

- **Palette:** near-black background, white for what matters (duck, pointer,
  score), dim tints of white for everything else, and one warm accent
  (`#ff6a3d`) for the duck's beak, the pointer's tip and the title rule.
  All colors live in `colors` in `config.js`.
- **Track:** a quiet lane, two hairline edges and a faint fill. A ring for
  Full Circle, a semicircular arch with rounded ends for Half-Shell.
- **Duck:** a solid white side-view silhouette (no eye, wing line or colored beak) that stays upright and faces the way
  it is travelling.
- **Pointer:** a teardrop gun sight. Its round back pivots on the center and
  holds a small reticle; a barrel line runs to the pointed, accent-tipped
  muzzle, which shows the direction of fire. A fine dotted line runs from the tip to the track.
- **HUD:** score top-left (5 digits), ammunition top-right as a row of rounds,
  one faint line at the bottom with the mode and the pause key.
- **Main menu:** the title DUCKSHOT inside a large, dim copy of the selected
  mode's track, with the duck riding it. The selected item is marked by a small
  version of the teardrop pointer.

## Running locally

The game uses ES modules, which browsers will not load from a `file://` page
(opening `index.html` by double-clicking shows a note saying so). Serve the
folder over HTTP with one of these:

**Node 18+** (recommended; no install, sets the right file types):

```sh
cd duckshot
node serve.mjs          # or: node serve.mjs 8080
```

It listens on this computer only and serves only this folder.

**Python** (installed on most machines):

```sh
cd duckshot
python -m http.server 8000
```

On Windows, if `python` opens the Microsoft Store prompt, use the launcher instead: `py -m http.server 8000`.
If the page stays blank with a MIME-type error in the browser console, your
Windows registry maps `.js` to `text/plain`; use `node serve.mjs` instead.

**Node, any static server:** `npx serve .`

**VS Code:** install the *Live Server* extension, right-click `index.html`, then **Open with Live Server**.

Then open <http://localhost:8000> (or the URL the server prints) in a
current desktop Chrome, Edge, Firefox or Safari.

Controls are listed [above](#controls).

### Tests

Run them with `node --test` (or `npm test`). The track geometry, duck movement, aiming, shooting, the weapon and the game modes have tests that run in Node 18 or later.
They need no install:

```sh
cd duckshot
node --test
```

They check, among other things, that both tracks are centered on the screen,
that Half-Shell is exactly 180°, and that the duck stays on its track at every
level. For movement, they check that velocity never jumps, that direction
changes pass smoothly through zero, that speed stays under the cap, that
cooldowns hold, and that higher levels are measurably faster and busier. They
also check that the hitbox matches the drawing. For aiming, they check that
the pivot never moves, that the gun lands exactly on the mouse direction all
the way round and at both ends of the arch, that it never swings through the
arch's open bottom, and that the aim is right at several window sizes. For
shooting, they check pellet speed and direction, that a hit scores exactly one
point and removes the pellet, that misses and near misses score nothing, that
a pellet aimed at a duck that moves away misses while a leading shot hits, that
fast pellets cannot tunnel through, and that every hit is a real contact.
For game modes, they check each mode's scoring, reserve and end condition,
the results summary and best keys, and they drive the real Play, Pause and
Results screens through whole rounds (a Timed round running out, a Precision
round firing all 30 rounds, an Endless END RUN and REPLAY).

The audit suite (`tests/audit.test.mjs`) re-checks the riskiest behavior end
to end on both tracks. It compares every pellet against an independent
brute-force contact check (no phantom hits, no missed contacts, no pellet
scoring twice). It checks, through the real transforms, that the pointer is
drawn on its pivot in every state. It checks that a click fires exactly at
the cursor straight after a flick. It runs the real Display and Input classes
through window sizes, DPRs and resizes. It covers ammo and reload spam,
checks that nothing moves after a round ends or while paused, and checks that
losing focus pauses the game.

### Dev URL options

- `?screen=play` skips the menu
- `?mode=halfShell` (or `fullCircle`) picks the track
- `?game=timed` (or `endless`, `precision`) picks the game mode; `?time=30` the Timed clock
- `?debug=1` turns on the debug readout and the hitbox outline
- `?level=2.5` pins the difficulty level (0 = Easy … 3 = Expert)

You can combine them: `http://localhost:8000/?screen=play&mode=halfShell&game=timed&time=30&debug=1`.
The running game is also available as `window.duckshot` in the browser console.

## Project structure

```
Duckshot/
├── index.html              Page shell: one <canvas>, loads js/main.js as a module (explains file:// opens)
├── serve.mjs               Zero-dependency local server: node serve.mjs
├── package.json            npm start / npm test (no dependencies)
├── docs/                   Screenshots used by this README
├── .github/workflows/      CI: runs the tests on every push
├── css/style.css           Page layout only (centering, background, cursor)
├── assets/                 Future sprites and fonts (sounds are synthesized)
└── js/
    ├── main.js             Entry point: creates the Game, registers screens, starts it
    ├── config.js           Every tunable value: resolution, loop rate, colors,
    │                       key bindings, mode geometry, gun, duck, motion,
    │                       difficulty levels, menu (deep-frozen)
    ├── core/
    │   ├── Game.js         Owns the shared systems and runs the fixed-timestep loop
    │   ├── Display.js      Canvas sizing: logical 1280×720, letterboxing, HiDPI
    │   ├── Input.js        Keyboard and mouse, read once per step; actions map to keys from config
    │   └── ScreenManager.js Screen stack: change / push / pop, applied between steps
    ├── systems/
    │   ├── Difficulty.js   Level → movement profile (interpolated), level from time played
    │   ├── Aim.js          Central gun aim: pivot, W/D turning, arch limits (plus unused mouse-aim code)
    │   ├── Projectiles.js  Pellets: flight, swept collision with the duck, removal, misses
    │   ├── Weapon.js       Magazine, optional limited reserve, reload timer, reload spin curve
    │   └── GameModes.js    Endless / Timed / Precision rules: points per hit, round end, bonus
    ├── audio/
    │   ├── Sound.js        Web Audio context, unlock on first gesture, volume/mute (saved), voice cap
    │   └── sfx.js          Synthesized sound recipes: fire, hit, miss, dry, reload, menus, start, game over, tick
    ├── geometry/
    │   └── Track.js        Track shape: centering, bounds, constrain, advance (wrap or reflect)
    ├── entities/
    │   ├── Duck.js         A duck riding a Track by angle; hitbox; difficulty level
    │   └── DuckMotion.js   Erratic, smooth movement: patterns steering a signed velocity
    ├── state/
    │   └── GameState.js    Live game data: status, mode, score, ammo, time, best scores
    ├── screens/
    │   ├── Screen.js       Base class with the lifecycle hooks
    │   ├── MenuScreen.js   Title over the selected track, PLAY, GAME, TRACK, TIME, SOUND, CONTROLS, best score
    │   ├── PlayScreen.js   Track, duck, turning pointer, aim line, pellets, scoring, HUD, round end
    │   ├── PauseScreen.js  Overlay: resume, end run, sound, main menu
    │   ├── ControlsScreen.js How-to-play overlay from the main menu: controls and tips
    │   └── ResultsScreen.js End-of-round overlay: score, hits, shots, accuracy, replay, menu
    ├── ui/
    │   └── MenuList.js     Reusable keyboard and mouse menu (main and pause menus)
    ├── render/
    │   ├── draw.js         Drawing helpers: text, track, duck, pointer, aim line, pellet, ammo, reload ring, overlay
    │   └── Effects.js      Pooled hit/muzzle effects: ring, sparks, hit marker, "+N" popup
    └── util/
        └── math.js         Angle and geometry helpers
tests/
├── audit.test.mjs          Review pass: collision vs a reference, pivot, aim→shot, Display+Input, ammo, round end, focus
├── aim.test.mjs            Aiming: pivot, accuracy, smoothing, arch limits, window sizes
├── helpers.mjs             Seeded random numbers for repeatable tests
├── modes.test.mjs          Track geometry and mode tests (node --test)
├── feedback.test.mjs       Sound (settings, synthesis, throttling), effects, screens' sound/effect wiring, fades
├── gamemodes.test.mjs      Game modes, reserve, round end, results and the screens end to end
├── motion.test.mjs         Movement, difficulty and hitbox tests
├── shooting.test.mjs       Pellets, collision and scoring
└── weapon.test.mjs         Magazine, reloading and the reload spin
```

### How the pieces fit

```
main.js ──creates──> Game ──owns──> Display, Input, ScreenManager, GameState, Sound
                      │
                      └─ every animation frame:
                           while there is time for a step (1/60 s):
                              state.tick → top screen.update(dt) → apply screen changes → input.endFrame
                           render every screen in the stack (bottom to top)
```

- **Config vs state.** `config.js` holds values that are fixed while the game runs.
  `GameState` holds values that change. Screens read both through `this.config` and `this.state`.
- **Fixed timestep.** Updates always run at 60 steps per second whatever the
  monitor's refresh rate, so aiming and duck speed feel the same on every machine.
  Long stalls, such as a hidden tab, are capped by `loop.maxFrameTime`, so the
  game does not try to catch up on them.
- **Logical coordinates.** Everything is drawn in a 1280×720 space. `Display`
  scales it to the window and `Input` converts mouse positions back, so game
  code never deals with screen pixels.
- **Angles** are in degrees in config, using the canvas convention: 0° points
  right, angles go clockwise, 270° points up. Code converts them to radians.
- **Tracks.** A mode in config gives only the shape: radius, lane width and the
  arc's start and end angles. `Track.centeredIn` places it so its bounding box,
  lane edges and end caps included, is centered on the screen. A ring therefore
  sits on the screen's center, and the semicircle's pivot (where the gun sits)
  is half a radius below it. `GameState.track` is the one place the duck, the
  gun and the drawing code get the geometry from. The duck only moves through
  `Track.advance`, which wraps on a ring and reflects exactly at the ends of an
  arch, so it cannot leave the track.

### Extending

- **New screen** (game over, options, ...): extend `Screen`, override the hooks
  you need, then register it in `main.js`. Open it with `game.screens.change('name')`
  or, for an overlay, `push`.
- **New mode:** add an entry under `modes` in `config.js` (radius, width, arc
  angles, aim limits, menu showcase size) and list its id in `modeOrder`. The
  menu, centering, track drawing, duck movement and aim limits all read from
  that entry.
- **New game mode:** add an entry under `gameModes` in `config.js`, list it in
  `gameModeOrder`, and add a case to `createRules` in `systems/GameModes.js`
  (points per hit, end condition, bonus, ammo supply or time limit).
- **Ammo:** magazine size and reload time are `weapon.capacity` and
  `weapon.reloadSec` in `config.js`; the spin's shape is `reloadSpinDeg` in
  `systems/Weapon.js`.
