/**
 * Sound effect recipes, synthesized with the Web Audio API: no sound files.
 *
 * Every recipe is `(voice, opts) => duration` where `voice` offers two
 * building blocks (tone, noise) already wired to the master bus and starting
 * at the scheduled time. The palette matches the visuals: short, dry, clean
 * tones, one bright "accent" sound (the hit), nothing long or busy.
 *
 * `minGap` (seconds) stops one sound from stacking on itself when triggered
 * many times in a burst (menu hover, rapid fire).
 */

/** An oscillator with an attack/decay envelope and an optional pitch glide. */
function tone(ac, out, t, { type = 'sine', freq, freqEnd = freq, dur, gain = 0.3, attack = 0.004, delay = 0 }) {
  const start = t + delay;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (freqEnd !== freq) osc.frequency.exponentialRampToValueAtTime(freqEnd, start + dur);
  amp.gain.setValueAtTime(0.0001, start);
  amp.gain.exponentialRampToValueAtTime(gain, start + attack);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(amp).connect(out);
  osc.start(start);
  osc.stop(start + dur + 0.02);
  return delay + dur;
}

/** A slice of the shared white-noise buffer through a (sweepable) filter. */
function noise(ac, out, t, buffer, {
  dur, gain = 0.3, filter = 'bandpass', freq = 1000, freqEnd = freq, q = 1, attack = 0.002, delay = 0,
}) {
  const start = t + delay;
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const bq = ac.createBiquadFilter();
  bq.type = filter;
  bq.Q.value = q;
  bq.frequency.setValueAtTime(freq, start);
  if (freqEnd !== freq) bq.frequency.exponentialRampToValueAtTime(freqEnd, start + dur);
  const amp = ac.createGain();
  amp.gain.setValueAtTime(0.0001, start);
  amp.gain.exponentialRampToValueAtTime(gain, start + attack);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  src.connect(bq).connect(amp).connect(out);
  // A random offset into the buffer so repeated shots never sound identical.
  src.start(start, Math.random() * Math.max(0, buffer.duration - dur - 0.05));
  src.stop(start + dur + 0.02);
  return delay + dur;
}

export function makeVoice(ac, out, buffer, t) {
  return {
    tone: (o) => tone(ac, out, t, o),
    noise: (o) => noise(ac, out, t, buffer, o),
  };
}

const jitter = (amount) => 1 + (Math.random() * 2 - 1) * amount;

export const SFX = {
  // Pellet leaves the gun: a tight pop (filtered noise) over a low thump.
  fire: {
    minGap: 0.03,
    play(v) {
      const j = jitter(0.06);
      v.noise({ dur: 0.07, gain: 0.32, filter: 'bandpass', freq: 2400 * j, freqEnd: 900, q: 0.8 });
      return v.tone({ type: 'sine', freq: 170 * j, freqEnd: 55, dur: 0.09, gain: 0.38 });
    },
  },

  // Pellet touches the duck: a bright two-partial "ting" on a soft knock.
  // Rises in pitch as a streak builds (opts.streak).
  hit: {
    minGap: 0.02,
    play(v, { streak = 1 } = {}) {
      const p = 1 + Math.min(Math.max(streak - 1, 0), 8) * 0.06;
      v.noise({ dur: 0.05, gain: 0.22, filter: 'lowpass', freq: 1400, q: 0.7 });
      v.tone({ type: 'triangle', freq: 988 * p, freqEnd: 1318 * p, dur: 0.16, gain: 0.3 });
      return v.tone({ type: 'sine', freq: 1976 * p, dur: 0.22, gain: 0.12, delay: 0.035 });
    },
  },

  // A pellet flew off without touching the duck: a dull, quiet drop.
  miss: {
    minGap: 0.06,
    play(v) {
      return v.tone({ type: 'sine', freq: 240, freqEnd: 120, dur: 0.14, gain: 0.12 });
    },
  },

  // Trigger pulled on an empty magazine: a dry click.
  dry: {
    minGap: 0.05,
    play(v) {
      v.noise({ dur: 0.025, gain: 0.25, filter: 'highpass', freq: 3500, q: 0.7 });
      return v.tone({ type: 'square', freq: 1900, dur: 0.02, gain: 0.05 });
    },
  },

  // Reload starts: a latch click, then a whoosh that rises through the spin
  // (opts.sec = the reload's length).
  reload: {
    minGap: 0.1,
    play(v, { sec = 0.8 } = {}) {
      v.noise({ dur: 0.03, gain: 0.25, filter: 'highpass', freq: 2800 });
      return v.noise({
        dur: sec * 0.9, gain: 0.16, attack: sec * 0.45, filter: 'bandpass', freq: 380, freqEnd: 2600, q: 1.6, delay: 0.03,
      });
    },
  },

  // Magazine snaps full: two quick mechanical clicks and a small chime.
  reloadDone: {
    minGap: 0.1,
    play(v) {
      v.noise({ dur: 0.025, gain: 0.28, filter: 'highpass', freq: 2600 });
      v.noise({ dur: 0.03, gain: 0.3, filter: 'bandpass', freq: 1800, q: 2, delay: 0.055 });
      return v.tone({ type: 'triangle', freq: 1320, dur: 0.12, gain: 0.1, delay: 0.06 });
    },
  },

  // Menus.
  menuMove: {
    minGap: 0.035,
    play(v) {
      return v.tone({ type: 'sine', freq: 1500, dur: 0.035, gain: 0.08 });
    },
  },
  menuAdjust: {
    minGap: 0.035,
    play(v, { dir = 1 } = {}) {
      return v.tone({ type: 'triangle', freq: dir < 0 ? 880 : 1046, dur: 0.06, gain: 0.12 });
    },
  },
  menuSelect: {
    minGap: 0.08,
    play(v) {
      v.tone({ type: 'triangle', freq: 784, dur: 0.07, gain: 0.16 });
      return v.tone({ type: 'triangle', freq: 1175, dur: 0.12, gain: 0.16, delay: 0.06 });
    },
  },
  pause: {
    minGap: 0.1,
    play(v) {
      return v.tone({ type: 'triangle', freq: 660, freqEnd: 440, dur: 0.12, gain: 0.14 });
    },
  },
  resume: {
    minGap: 0.1,
    play(v) {
      return v.tone({ type: 'triangle', freq: 440, freqEnd: 660, dur: 0.1, gain: 0.14 });
    },
  },

  // Round starts: a quick rising arpeggio.
  start: {
    minGap: 0.3,
    play(v) {
      const notes = [523, 659, 784, 1046];
      let end = 0;
      notes.forEach((f, i) => {
        end = v.tone({ type: 'triangle', freq: f, dur: i === notes.length - 1 ? 0.22 : 0.08, gain: 0.16, delay: i * 0.065 });
      });
      return end;
    },
  },

  // Round over: a falling phrase; a new best gets a rising one instead.
  gameOver: {
    minGap: 0.3,
    play(v, { newBest = false } = {}) {
      const notes = newBest ? [659, 784, 1046, 1318, 1568] : [784, 659, 523, 392];
      let end = 0;
      notes.forEach((f, i) => {
        const last = i === notes.length - 1;
        end = v.tone({ type: 'triangle', freq: f, dur: last ? 0.4 : 0.11, gain: 0.16, delay: i * 0.1 });
      });
      return end;
    },
  },

  // Timed mode, last seconds: one soft tick per second.
  tick: {
    minGap: 0.2,
    play(v, { final = false } = {}) {
      return v.tone({ type: 'sine', freq: final ? 1760 : 1320, dur: 0.05, gain: final ? 0.14 : 0.08 });
    },
  },

  // Sound turned back on: a short confirmation.
  unmute: {
    minGap: 0.1,
    play(v) {
      return v.tone({ type: 'sine', freq: 1046, dur: 0.08, gain: 0.14 });
    },
  },
};
