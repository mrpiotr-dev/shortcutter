// Key Rush sounds, synthesized with the Web Audio API: no audio files, nothing downloaded.

/** One pitch per lane: C, E, G and the C above, so any order of hits sounds like a chord. */
const PITCHES = [261.63, 329.63, 392, 523.25];

export type Sound = {
  muted: boolean;
  /** A short note for a hit; `perfect` adds a bright octave on top. */
  hit: (lane: number, perfect: boolean) => void;
  /** A sustained note for a held note; call the returned function on release. */
  hold: (lane: number) => () => void;
  miss: () => void;
};

export function createSound(muted: boolean): Sound {
  let context: AudioContext | undefined;

  /** The audio context starts on the first sound, which follows a key press or a click. */
  function audio(): AudioContext | undefined {
    if (sound.muted || typeof AudioContext === 'undefined') return undefined;
    context ??= new AudioContext();
    if (context.state === 'suspended') void context.resume();
    return context;
  }

  function tone(
    ctx: AudioContext,
    frequency: number,
    type: OscillatorType,
    peak: number,
    length: number,
  ): { stop: (at?: number) => void } {
    const now = ctx.currentTime;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();

    oscillator.type = type;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.008);
    oscillator.connect(gain).connect(ctx.destination);
    oscillator.start(now);

    let stopped = false;
    // A release from whatever level the note is at: setTargetAtTime decays smoothly from any value.
    const stop = (at = ctx.currentTime) => {
      if (stopped) return;
      stopped = true;
      gain.gain.cancelScheduledValues(at);
      gain.gain.setTargetAtTime(0, at, 0.04);
      oscillator.stop(at + 0.3);
    };

    if (length > 0) {
      stopped = true;
      gain.gain.exponentialRampToValueAtTime(0.0001, now + length);
      oscillator.stop(now + length + 0.02);
    }
    return { stop };
  }

  const sound: Sound = {
    muted,
    hit(lane, perfect) {
      const ctx = audio();

      if (!ctx) return;
      tone(ctx, PITCHES[lane]!, 'triangle', 0.22, 0.16);
      if (perfect) tone(ctx, PITCHES[lane]! * 2, 'sine', 0.08, 0.12);
    },
    hold(lane) {
      const ctx = audio();

      if (!ctx) return () => {};
      const body = tone(ctx, PITCHES[lane]!, 'triangle', 0.16, 0);
      const shine = tone(ctx, PITCHES[lane]! * 1.5, 'sine', 0.05, 0);

      return () => {
        body.stop();
        shine.stop();
      };
    },
    miss() {
      const ctx = audio();

      if (ctx) tone(ctx, 98, 'sawtooth', 0.05, 0.1);
    },
  };

  return sound;
}
