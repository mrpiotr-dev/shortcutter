// Key Rush's piano, synthesized with the Web Audio API: no audio files, nothing downloaded.

/** Seconds a tapped note rings before its damper falls, and a bass note. */
const RING = 1.8;
const BASS_RING = 2.2;
/** How fast a damper stops the string: the time constant of the fade, in seconds. */
const DAMP = 0.09;
/** How loud each partial of a string is, from the fundamental up. */
const PARTIALS = [1, 0.5, 0.3, 0.18, 0.1, 0.06, 0.03];

export type Sound = {
  muted: boolean;
  /** Starts the audio device, which takes a moment: call it ahead of the first note. */
  prepare: () => void;
  /** A melody note that rings and fades; `perfect` strikes the key harder, so it sounds brighter. */
  hit: (frequency: number, perfect: boolean) => void;
  /** A melody note that rings until the returned function lets the damper fall. */
  hold: (frequency: number) => () => void;
  /** A soft low note that keeps the time. */
  bass: (frequency: number) => void;
  miss: () => void;
  /** Damps every note that is still sounding. */
  silence: () => void;
};

/**
 * One piano string struck with `velocity` (0–1), into `output`. What makes it a piano: partials a
 * little sharper than whole multiples, the high ones dying first, a fast first decay and a slow
 * second one, low notes ringing longer, two strings slightly out of tune, and the hammer's knock.
 * Returns the damper: call it with the seconds from now.
 */
export function strike(
  ctx: BaseAudioContext,
  output: AudioNode,
  frequency: number,
  velocity: number,
): (after?: number) => void {
  const now = ctx.currentTime;
  const string = ctx.createGain();
  const oscillators: OscillatorNode[] = [];
  const sustain = Math.min(1.6, Math.max(0.35, 0.8 * Math.sqrt(262 / frequency)));

  string.gain.value = 0.2 * velocity;
  string.connect(output);

  const partial = (hertz: number, level: number, n: number) => {
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();

    oscillator.frequency.value = hertz;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(level, now + 0.004);
    gain.gain.setTargetAtTime(level * 0.35, now + 0.004, 0.16 / Math.sqrt(n));
    gain.gain.setTargetAtTime(0, now + 0.3, sustain / (1 + 0.5 * (n - 1)));
    oscillator.connect(gain).connect(string);
    oscillator.start(now);
    oscillator.stop(now + 8);
    oscillators.push(oscillator);
  };

  PARTIALS.forEach((level, index) => {
    const n = index + 1;
    const hertz = frequency * n * Math.sqrt(1 + 0.0004 * n * n);

    // A soft touch is darker, not only quieter.
    if (hertz < 12000) partial(hertz, level * velocity ** (index * 0.6), n);
  });
  partial(frequency * 1.0009, 0.4, 1);

  // The hammer: a few milliseconds of noise around the note.
  const knock = ctx.createBufferSource();
  const band = ctx.createBiquadFilter();
  const knockGain = ctx.createGain();
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.03), ctx.sampleRate);
  const samples = buffer.getChannelData(0);

  for (let i = 0; i < samples.length; i++)
    samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length) ** 3;
  knock.buffer = buffer;
  band.type = 'bandpass';
  band.frequency.value = Math.min(3500, frequency * 4);
  knockGain.gain.value = 0.7 * velocity;
  knock.connect(band).connect(knockGain).connect(string);
  knock.start(now);

  let end = Infinity;

  return (after = 0) => {
    const at = ctx.currentTime + after;

    if (at >= end) return; // the damper falls only once, or earlier than planned
    end = at;
    string.gain.cancelScheduledValues(0);
    string.gain.setTargetAtTime(0, at, DAMP);
    for (const oscillator of oscillators) oscillator.stop(at + DAMP * 8);
  };
}

export function createSound(muted: boolean): Sound {
  let context: AudioContext | undefined;
  let output: AudioNode | undefined;
  const sounding = new Set<() => void>();

  /** The audio context starts after a key press or a click, as browsers ask. */
  function audio(): AudioContext | undefined {
    if (sound.muted || typeof AudioContext === 'undefined') return undefined;
    if (!context) {
      context = new AudioContext({ latencyHint: 'interactive' });
      // Several ringing notes at once stay below clipping.
      const limiter = context.createDynamicsCompressor();

      limiter.threshold.value = -12;
      limiter.connect(context.destination);
      output = limiter;
    }
    if (context.state === 'suspended') void context.resume();
    return context;
  }

  /** Strikes a string that silence() can damp; `ring`: seconds until it is damped by itself. */
  function play(frequency: number, velocity: number, ring?: number): () => void {
    const ctx = audio();

    // Not running yet: the note would sound late, all the waiting ones at once.
    if (ctx?.state !== 'running') return () => {};
    const damper = strike(ctx, output!, frequency, velocity);
    const stop = () => {
      sounding.delete(stop);
      damper();
    };

    sounding.add(stop);
    if (ring) {
      damper(ring);
      setTimeout(() => sounding.delete(stop), ring * 1000);
    }
    return stop;
  }

  const sound: Sound = {
    muted,
    prepare: () => void audio(),
    hit: (frequency, perfect) => void play(frequency, perfect ? 1 : 0.7, RING),
    hold: (frequency) => play(frequency, 0.9),
    bass: (frequency) => void play(frequency, 0.5, BASS_RING),
    miss() {
      const ctx = audio();

      if (ctx?.state !== 'running') return;
      // A dull thud: the key goes down, no string sounds.
      const now = ctx.currentTime;
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();

      oscillator.frequency.setValueAtTime(110, now);
      oscillator.frequency.exponentialRampToValueAtTime(55, now + 0.1);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.linearRampToValueAtTime(0, now + 0.12);
      oscillator.connect(gain).connect(output!);
      oscillator.start(now);
      oscillator.stop(now + 0.14);
    },
    silence() {
      [...sounding].forEach((stop) => stop());
    },
  };

  return sound;
}
