/**
 * Centralized configuration.
 *
 * Every tunable number, color and string the game uses lives here, so balancing
 * and restyling never means hunting through game code. The object is deep-frozen:
 * code reads config, it never writes to it. Values that change while playing
 * (score, chosen mode, ...) belong in GameState instead.
 *
 * Angle convention: degrees, canvas-style. 0° points right and angles grow
 * clockwise, so 270° points straight up.
 */

function deepFreeze(obj) {
  for (const value of Object.values(obj)) {
    if (value && typeof value === 'object') deepFreeze(value);
  }
  return Object.freeze(obj);
}

export const CONFIG = deepFreeze({
  game: {
    title: 'DUCKSHOT',
    version: '0.9.4',
  },

  // Logical resolution. All drawing uses these coordinates; Display scales the
  // canvas to fit the window (letterboxed) and keeps it sharp on HiDPI screens.
  canvas: {
    width: 1280,
    height: 720,
    background: '#08090d',
  },

  loop: {
    updatesPerSecond: 60, // fixed simulation step
    maxFrameTime: 0.25,   // seconds; caps catch-up after a stall or hidden tab
  },

  debug: {
    showFps: false, // toggle in-game with the toggleDebug key (also draws duck hitboxes)
  },

  // Visual identity: near-black field, one white duck, one warm accent.
  // White is reserved for what matters (duck, pointer, score); everything
  // else is a dim tint of it so the eye goes to the duck, track and pointer.
  colors: {
    text: '#f4f4ef',
    textDim: '#7d8090',
    textFaint: 'rgba(244, 244, 239, 0.28)',
    accent: '#ff6a3d',
    trackFill: 'rgba(244, 244, 239, 0.035)',
    trackEdge: 'rgba(244, 244, 239, 0.24)',
    // The duck is one solid white silhouette: body, wing, beak and eye alike.
    duck: '#f7f7f2',
    duckDetail: '#f7f7f2',
    duckBeak: '#f7f7f2',
    duckEye: '#f7f7f2',
    pointer: '#f4f4ef',
    pointerFill: '#08090d',
    pointerGlow: 'rgba(244, 244, 239, 0.35)',
    aimLine: 'rgba(244, 244, 239, 0.3)',
    pellet: '#f4f4ef',
    pelletTrail: 'rgba(244, 244, 239, 0.35)',
    hitFlash: '#ff6a3d',
    ammoFull: '#f4f4ef',
    ammoEmpty: 'rgba(244, 244, 239, 0.16)',
    overlay: 'rgba(8, 9, 13, 0.82)',
    resultsOverlay: 'rgba(8, 9, 13, 0.94)', // darker: the results must read cleanly over the HUD
  },

  fonts: {
    family: '"Trebuchet MS", "Segoe UI", system-ui, sans-serif',
  },

  // Keys use KeyboardEvent.code values.
  controls: {
    up: ['ArrowUp', 'KeyW'],
    down: ['ArrowDown', 'KeyS'],
    left: ['ArrowLeft', 'KeyA'],
    right: ['ArrowRight', 'KeyD'],
    confirm: ['Enter', 'Space'],
    pause: ['Escape', 'KeyP'],
    toMenu: ['KeyM'],
    reload: ['KeyR'],    // same as the right mouse button
    // The gun is aimed ONLY with these keys (the mouse does not aim), and
    // cannot turn while it reloads.
    turnLeft: ['KeyW'],  // turn the gun counter-clockwise (left), while held
    turnRight: ['KeyD'], // turn the gun clockwise (right), while held
    mute: ['KeyN'],      // sound on/off, on every screen
    toggleDebug: ['F3'],
  },

  // Sound (audio/Sound.js, recipes in audio/sfx.js). Every effect is
  // synthesized with Web Audio: no sound files to load. The volume step and
  // mute are remembered in the browser.
  audio: {
    volumeLevels: [0.25, 0.5, 0.75, 1], // the SOUND menu item steps through these
    defaultVolume: 0.75,
    masterGain: 0.8,  // headroom under the compressor at 100%
    maxVoices: 24,    // sounds ringing at once; more are skipped (bounds the cost of rapid fire)
  },

  // Visual feedback (render/Effects.js and the HUD). All decoration: kept
  // small, brief and in the one accent color.
  fx: {
    ringSec: 0.32,       // ring opening at a hit point
    markerSec: 0.3,      // hit marker ticks
    popupSec: 0.65,      // "+N" rising from the duck
    sparksPerHit: 6,
    sparkSpeed: 420,     // px/s at launch
    sparkSpread: 1.3,    // radians: the fan the sparks fly in, along the pellet's path
    sparkDrag: 7,        // 1/s
    sparkSec: 0.26,
    maxSparks: 48,       // pool size; the oldest is reused when full
    muzzleSec: 0.07,     // bloom at the tip when a pellet leaves
    duckFlashSec: 0.12,  // the duck flashes the accent color when hit
    recoilScale: 0.08,   // the pointer punches in by this fraction on a shot (about its pivot)...
    recoilSec: 0.09,     // ...and eases back over this long
    hudPopSec: 0.22,     // score / ammo / clock numbers swell briefly when they change
    hudPopScale: 0.18,
    screenFadeSec: 0.28, // fade in from black on every screen change (menu <-> play)
    overlayFadeSec: 0.14, // pause overlay fade/slide in
    menuCursorEase: 22,  // 1/s: how fast the menu sight glides to the selected item
    toastSec: 1.1,       // "SOUND OFF / ON" note after pressing the mute key
  },

  // Play modes. Each describes its track shape and the gun's aim limits.
  // Add a mode by adding an entry here and listing its id in modeOrder.
  //
  // There is no center here on purpose: the game places every track so its
  // bounding box (lane edges and end caps included) is centered on the
  // screen (Track.centeredIn). A ring therefore sits on the screen's center;
  // the semicircle's pivot sits half a radius below it.
  //
  // showcase: the same shape at the size drawn behind the main-menu title.
  modeOrder: ['fullCircle', 'halfShell'],
  modes: {
    fullCircle: {
      id: 'fullCircle',
      label: 'Full Circle',
      description: 'The duck circles the whole ring, both ways. Turn the gun all the way round.',
      trackRadius: 250,
      trackWidth: 44,
      arcStartDeg: 0,
      arcEndDeg: 360, // a full turn: the track is closed
      aim: { homeDeg: 270 }, // the gun starts pointing straight up; it can aim anywhere
      showcase: { trackRadius: 318, trackWidth: 40 },
    },
    halfShell: {
      id: 'halfShell',
      label: 'Half-Shell',
      description: 'The duck rides the arch end to end. The gun sweeps the top half.',
      trackRadius: 400,
      trackWidth: 44,
      arcStartDeg: 180, // left end, through 270° (straight up), to the right end:
      arcEndDeg: 360,   // exactly a semicircle
      // The gun's sweep is the arch itself (Aim reads it from the Track), so it
      // reaches exactly the two ends: 180° to 360°.
      aim: { homeDeg: 270 },
      // Per-track duck movement tuning, so the arch plays like the ring:
      //   speedScale  aiming is by angle, and this arch's radius is 1.6× the
      //               ring's, so 1.6× the px/s gives the same degrees per
      //               second (unscaled it was ~35% slower to track).
      //   reverseAfterTrackFraction  the arch ends already turn the duck, so
      //               allow mid-arch turn-arounds sooner (default 0.75), or it
      //               just ping-pongs end to end and you can camp an end.
      //   burstScale  the dashes (and the speed cap) only, a hair slower.
      motion: { speedScale: 1.6, reverseAfterTrackFraction: 0.3, burstScale: 0.9 },
      showcase: { trackRadius: 400, trackWidth: 40 },
    },
  },
  defaultMode: 'fullCircle',

  // The aiming pointer: a teardrop gun sight. Its round back pivots on the
  // track's center; the pointed tip shows the direction of fire.
  gun: {
    backRadius: 20,    // radius of the rounded back
    tipLength: 60,     // pivot to tip
    // Aim smoothing (systems/Aim.js): the time constant of an exponential
    // follow. Each 35 ms closes ~63% of the gap to the mouse direction, so the
    // gun glides on a flick but settles exactly on the mouse, never behind it.
    smoothingSec: 0.035,
    deadZone: 8,         // px from the pivot inside which the mouse gives no direction
    gapHysteresisDeg: 12, // Half-Shell: mouse below the pivot keeps the current end within this band
    keyTurnDegPerSec: 240, // W / D turn speed (the only way to aim)
  },

  // Pellets (systems/Projectiles.js). Left click fires one from the gun's
  // muzzle in the direction the pointer faces. Only a pellet touching the
  // duck's hitbox scores; it is removed on a hit or when it leaves the canvas.
  projectile: {
    speed: 900,       // px/s
    radius: 3,        // px; the pellet's body, used for drawing and collision
    trailLength: 18,  // px of faint streak drawn behind it (visual only)
  },

  // The magazine (systems/Weapon.js). Left click spends one round; an empty
  // gun does not fire. Right click (or R) reloads, only once the magazine is
  // empty (rounds left = the press does nothing, in every game mode): the
  // pointer spins a full turn on its pivot and the magazine refills to
  // `capacity` when the spin ends. No shots while it spins; more reload
  // presses are ignored until it is done.
  weapon: {
    capacity: 6,      // rounds per magazine
    reloadSec: 0.8,   // length of the reload spin
    // Visual only:
    spinGhosts: 4,          // fading after-images trailing the spinning pointer
    spinGhostLag: 0.035,    // progress between after-images
    spinSwell: 0.12,        // the pointer grows by up to this fraction mid-spin
    readyFlashSec: 0.28,    // ring + pop when the magazine snaps full
    dryFireSec: 0.25,       // how long the ammo row flashes on a click with no rounds
  },

  // The duck. It rides the track; pellets that touch its hitbox score. How it moves comes
  // from `difficulty` below; its hitbox is defined next to drawDuck in
  // render/draw.js, on the same grid as the drawing, so the two stay matched.
  duck: {
    size: 50,     // body length in logical pixels
    startDeg: 200,
  },

  // Duck movement. The duck plays a sequence of short movement "patterns",
  // each with a target speed that its velocity eases toward:
  //
  //   cruise   a new random speed, same direction
  //   lull     slows right down (a feint)
  //   burst    a sudden dash at burstSpeed, then back to a cruise
  //   reverse  brakes smoothly through zero and speeds up the other way
  //
  // Velocity is signed (+ = clockwise) and never jumps: it changes by at most
  // the pattern's acceleration per second, and eases into its target, so
  // every change of speed or direction is a visible slow-down or speed-up.
  // On an arch the duck also turns at each end. All speeds are pixels per
  // second along the track; a mode's `motion.speedScale` multiplies them for
  // that track (aiming is by angle, so a bigger track needs more px/s).
  motion: {
    burstSec: { min: 0.3, max: 0.6 }, // how long a burst lasts
    ease: 5,             // 1/s: how softly velocity settles onto its target
    wobbleHz: 0.6,       // speed flutter rate (amplitude is per level)
    // Guards that keep the movement readable, never frantic:
    minHoldSec: 0.4,     // no pattern is shorter than this (bursts excepted)
    burstCooldownSec: 1.1, // minimum time between bursts
    reverseCooldownSec: 0.8, // minimum time between turn-arounds
    // Coverage: the duck only turns round mid-track after travelling this
    // fraction of the whole track since its last turn (or arch-end bounce),
    // so it sweeps the whole ring / the whole arch instead of hovering in one
    // part. Speed changes, lulls and dashes keep it erratic along the way.
    reverseAfterTrackFraction: 0.75,
  },

  // Difficulty: a list of levels from gentle to hard. A level can be
  // fractional (1.5 = halfway between levels 1 and 2): every number is
  // interpolated, so difficulty rises smoothly. Until scoring exists the
  // level rises with time played: startLevel, plus one level every
  // secondsPerLevel, capped at the last level. Dev URL: ?level=2.5 pins it.
  //
  // Per level:
  //   speed        cruise speeds (px/s), picked at random within the range
  //   burstSpeed   speed of a burst (px/s); also the hard speed cap
  //   accel        px/s² for cruising and lulls
  //   burstAccel   px/s² when bursting (snappier)
  //   turnAccel    px/s² when reversing (braking then speeding up)
  //   holdSec      how long a cruise or lull lasts
  //   burstChance, reverseChance, lullChance: odds of each pattern when a
  //                pattern ends (the rest is a plain cruise)
  //   wobble       speed flutter, as a fraction of the speed (0 = none)
  difficulty: {
    startLevel: 0,
    secondsPerLevel: 30,
    levels: [
      // v0.9.2: faster and more erratic at every level (roughly +35% speed,
      // much quicker acceleration and turn-arounds, shorter patterns, more
      // bursts and reversals).
      // v0.9.3: faster again (~30% over v0.9.2) with sharper speed changes.
      { name: 'Easy', speed: { min: 200, max: 300 }, burstSpeed: 480, accel: 380, burstAccel: 950, turnAccel: 600,
        holdSec: { min: 0.8, max: 1.6 }, burstChance: 0.18, reverseChance: 0.26, lullChance: 0.14, wobble: 0.10 },
      { name: 'Normal', speed: { min: 250, max: 370 }, burstSpeed: 590, accel: 480, burstAccel: 1250, turnAccel: 780,
        holdSec: { min: 0.65, max: 1.3 }, burstChance: 0.24, reverseChance: 0.30, lullChance: 0.15, wobble: 0.12 },
      { name: 'Hard', speed: { min: 300, max: 440 }, burstSpeed: 710, accel: 600, burstAccel: 1550, turnAccel: 980,
        holdSec: { min: 0.5, max: 1.0 }, burstChance: 0.30, reverseChance: 0.34, lullChance: 0.16, wobble: 0.14 },
      { name: 'Expert', speed: { min: 350, max: 510 }, burstSpeed: 840, accel: 740, burstAccel: 1900, turnAccel: 1200,
        holdSec: { min: 0.4, max: 0.8 }, burstChance: 0.36, reverseChance: 0.38, lullChance: 0.18, wobble: 0.16 },
    ],
  },

  // Main menu backdrop: the selected mode's shape (its showcase size),
  // centered on the screen behind the title, with the duck riding it.
  menu: {
    showcaseAlpha: 0.55,
  },

  rules: {
    pointsPerHit: 1, // awarded once per pellet that touches the duck
  },

  // Game modes (systems/GameModes.js): the rules of a round. They are a
  // separate choice from the track (`modes` above): any game mode can be
  // played on any track. All of them use the same aiming, pellets, duck
  // movement, magazine and reload; only scoring and how a round ends differ.
  // Points are only ever earned by a pellet touching the duck.
  //
  //   endless    no limit; the round ends when the player chooses END RUN
  //              (pause menu)
  //   timed      a clock counts down from the chosen limit; at zero the round
  //              ends at once (pellets still flying score nothing)
  //   precision  a fixed supply of rounds (magazine + reserve). Hits in a row
  //              raise the points per hit; a miss resets it. Accuracy pays a
  //              bonus at the end. The round ends when every round is spent
  //              and the last pellet has landed or left the screen.
  gameModeOrder: ['endless', 'timed', 'precision'],
  gameModes: {
    endless: {
      id: 'endless',
      label: 'Endless',
      description: 'No clock, no limit. Chase a high score; end the run from the pause menu.',
    },
    timed: {
      id: 'timed',
      label: 'Timed',
      description: 'Score all you can before the clock runs out.',
      timeLimits: [30, 60, 90, 120], // seconds; picked on the main menu
      defaultTimeLimit: 60,
      warnSec: 10, // the clock turns the accent color for the last seconds
    },
    precision: {
      id: 'precision',
      label: 'Precision',
      description: 'Limited rounds. Hits in a row multiply; accuracy pays a bonus.',
      ammoSupply: 30,      // rounds for the whole round, the first magazine included
      streakMax: 5,        // points per hit grow 1, 2, 3 ... up to this with consecutive hits
      accuracyBonus: 1,    // end bonus = round(score x accuracy x this): 100% doubles the score
    },
  },
  defaultGameMode: 'endless',

  results: {
    inputDelaySec: 0.6, // ignore clicks/keys this long, so a last shot cannot press a button
  },
});
