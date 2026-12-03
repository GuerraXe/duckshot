import { SFX, makeVoice } from './sfx.js';

const STORAGE_KEY = 'duckshot.audio';

/**
 * The game's sound: volume, mute, and playing the synthesized effects in
 * audio/sfx.js.
 *
 * Browsers only allow audio after a user gesture, so the AudioContext is
 * created on the first key press or click on the page (the listeners are
 * installed by `attach()`). Until then play() does nothing. The context is
 * suspended while the tab is hidden.
 *
 * Signal path: every voice -> master gain (volume, mute) -> compressor
 * (keeps a burst of hits from clipping) -> speakers. A cap on simultaneous
 * voices and a per-sound minimum gap bound the cost of rapid fire.
 *
 * Settings (volume step, muted) are remembered in localStorage.
 *
 * Works without a browser (Node tests): with no AudioContext, play() is a
 * no-op that returns false; settings still work.
 */
export class Sound {
  constructor(config, {
    AudioContextCtor = globalThis.AudioContext ?? globalThis.webkitAudioContext,
    storage = defaultStorage(),
  } = {}) {
    this.config = config.audio;
    this.AudioContextCtor = AudioContextCtor ?? null;
    this.storage = storage;
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this._lastPlayed = new Map(); // name -> ctx time
    this._voiceEnds = [];         // end times of sounds still ringing

    const levels = this.config.volumeLevels;
    const saved = this._load();
    this.volume = levels.includes(saved.volume) ? saved.volume : this.config.defaultVolume;
    this.muted = saved.muted === true;
  }

  /** Installs the unlock-on-gesture and hidden-tab listeners. Browser only. */
  attach(target = globalThis.window, doc = globalThis.document) {
    if (!target) return;
    const unlock = () => this.unlock();
    target.addEventListener('pointerdown', unlock, true);
    target.addEventListener('keydown', unlock, true);
    doc?.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (doc.hidden) this.ctx.suspend?.();
      else this.ctx.resume?.();
    });
  }

  /** Creates (or resumes) the AudioContext. Must run inside a user gesture. */
  unlock() {
    if (!this.AudioContextCtor) return false;
    if (!this.ctx) {
      try {
        this._build(new this.AudioContextCtor());
      } catch {
        this.AudioContextCtor = null; // audio unavailable: stay silent
        return false;
      }
    }
    if (this.ctx.state === 'suspended') this.ctx.resume?.();
    return true;
  }

  _build(ctx) {
    this.ctx = ctx;
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 10;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.15;
    compressor.connect(ctx.destination);

    this.master = ctx.createGain();
    this.master.gain.value = this.gainValue;
    this.master.connect(compressor);

    // One second of white noise, shared by every noisy recipe.
    const length = Math.floor(ctx.sampleRate);
    this.noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  }

  /** Effective master level: volume, or 0 when muted. */
  get gainValue() {
    return this.muted ? 0 : this.volume * this.config.masterGain;
  }

  get ready() {
    return this.ctx !== null && !this.muted;
  }

  /**
   * Plays a sound from SFX by name. Returns true if it was scheduled.
   * Skipped while muted, before the first gesture, within the sound's
   * minimum gap, or when too many voices are already ringing.
   */
  play(name, opts) {
    const sfx = SFX[name];
    if (!sfx) throw new Error(`Unknown sound "${name}"`);
    if (!this.ready) return false;
    const now = this.ctx.currentTime;
    const last = this._lastPlayed.get(name);
    if (last !== undefined && now - last < (sfx.minGap ?? 0)) return false;

    // Forget voices that have finished; refuse when at the cap.
    this._voiceEnds = this._voiceEnds.filter((end) => end > now);
    if (this._voiceEnds.length >= this.config.maxVoices) return false;

    const t = now + 0.005;
    const dur = sfx.play(makeVoice(this.ctx, this.master, this.noiseBuffer, t), opts);
    this._lastPlayed.set(name, now);
    this._voiceEnds.push(t + dur);
    return true;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    this._applyGain();
    this._save();
    if (!this.muted) this.play('unmute');
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /** Steps through config.audio.volumeLevels (wrapping); also unmutes. */
  cycleVolume(dir = 1) {
    const levels = this.config.volumeLevels;
    const i = Math.max(0, levels.indexOf(this.volume));
    this.volume = levels[(i + dir + levels.length) % levels.length];
    this.muted = false;
    this._applyGain();
    this._save();
  }

  /** For menus: "OFF" or the volume as a percentage. */
  get label() {
    return this.muted ? 'OFF' : `${Math.round(this.volume * 100)}%`;
  }

  _applyGain() {
    if (!this.master) return;
    // A short ramp, so changing the volume never clicks.
    this.master.gain.setTargetAtTime(this.gainValue, this.ctx.currentTime, 0.015);
  }

  _load() {
    try {
      const parsed = JSON.parse(this.storage?.getItem(STORAGE_KEY) ?? '{}');
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  _save() {
    try {
      this.storage?.setItem(STORAGE_KEY, JSON.stringify({ volume: this.volume, muted: this.muted }));
    } catch {
      // storage blocked: the setting just won't persist
    }
  }
}

function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Stand-in when a game has no Sound (tests, tools): accepts every call. */
export const SILENT = Object.freeze({
  muted: true,
  label: 'OFF',
  play: () => false,
  toggleMute: () => true,
  setMuted: () => {},
  cycleVolume: () => {},
  unlock: () => false,
});
