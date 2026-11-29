// Key Rush sounds, synthesized with the Web Audio API: no audio files, nothing downloaded.

/** Seconds a hit takes to fade from full volume to silence, and a released held note. */
const RING = 1.8;
const RELEASE = 1.2;

export type Sound = {
  muted: boolean;
  /** A melody note that starts at full volume and fades out slowly; `perfect` adds an octave. */
  hit: (frequency: number, perfect: boolean) => void;
  /** A melody note that holds at full volume; the returned function fades it out on release. */
  hold: (frequency: number) => () => void;
  /** A soft bass note that keeps the time, fading out over two beats. */
  bass: (frequency: number) => void;
  miss: () => void;
  /** Fades out every note that is still sounding. */
  silence: () => void;
};

export function createSound(muted: boolean): Sound {
  let context: AudioContext | undefined;
  let output: AudioNode | undefined;
  const sounding = new Set<() => void>();

  /** The audio context starts on the first sound, which follows a key press or a click. */
  function audio(): AudioContext | undefined {
    if (sound.muted || typeof AudioContext === 'undefined') return undefined;
    if (!context) {
      context = new AudioContext();
      // Several fading notes at once stay below clipping.
      const limiter = context.createDynamicsCompressor();

      limiter.threshold.value = -12;
      limiter.connect(context.destination);
      output = limiter;
    }
    if (context.state === 'suspended') void context.resume();
    return context;
  }

  /**
   * A voice that rises to `peak` in 8 ms. With `fade`, it then falls in a straight line to silence
   * over `fade` seconds; without, it holds until the returned function fades it out over RELEASE.
   */
  function voice(
    ctx: AudioContext,
    frequency: number,
    type: OscillatorType,
    peak: number,
    fade = 0,
  ): () => void {
    const now = ctx.currentTime;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();

    oscillator.type = type;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.008);
    oscillator.connect(gain).connect(output!);
    oscillator.start(now);

    let done = false;
    const stop = () => {
      if (done) return;
      done = true;
      sounding.delete(stop);

      const at = ctx.currentTime;

      // From the level the voice is at right now, down to nothing.
      gain.gain.cancelScheduledValues(at);
      gain.gain.setValueAtTime(at > now + 0.008 ? gain.gain.value : peak, at);
      gain.gain.linearRampToValueAtTime(0, at + RELEASE);
      oscillator.stop(at + RELEASE + 0.05);
    };

    if (fade > 0) {
      done = true; // already fading on its own
      gain.gain.linearRampToValueAtTime(0, now + 0.008 + fade);
      oscillator.stop(now + fade + 0.06);
    } else {
      sounding.add(stop);
    }
    return stop;
  }

  const sound: Sound = {
    muted,
    hit(frequency, perfect) {
      const ctx = audio();

      if (!ctx) return;
      voice(ctx, frequency, 'triangle', 0.32, RING);
      if (perfect) voice(ctx, frequency * 2, 'sine', 0.12, RING * 0.8);
    },
    hold(frequency) {
      const ctx = audio();

      if (!ctx) return () => {};
      const body = voice(ctx, frequency, 'triangle', 0.28);
      const shine = voice(ctx, frequency * 2, 'sine', 0.06);

      return () => {
        body();
        shine();
      };
    },
    bass(frequency) {
      const ctx = audio();

      if (ctx) voice(ctx, frequency, 'sine', 0.22, 1.4);
    },
    miss() {
      const ctx = audio();

      if (ctx) voice(ctx, 98, 'sawtooth', 0.05, 0.12);
    },
    silence() {
      [...sounding].forEach((stop) => stop());
    },
  };

  return sound;
}
