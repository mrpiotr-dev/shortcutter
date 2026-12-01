// Ascent's sound effects, synthesized with the Web Audio API: no audio files, nothing downloaded.
// The audio context starts on the first sound, which always follows a key press or a click.

/** Notes of a major pentatonic scale from C5: combo steps climb it. */
const SCALE = [523.3, 587.3, 659.3, 784, 880, 1046.5, 1174.7, 1318.5, 1568, 1760, 2093];

export type AscentSound = {
  muted: boolean;
  start: () => void;
  /** `power`: 0 for a standing jump, 1 for full speed. */
  jump: (power: number) => void;
  /** `hard`: 0 for a short drop, 1 for a long fall. */
  land: (hard: number) => void;
  bounce: () => void;
  /** The `jumps`-th landing of a combo: one step higher each time. */
  comboStep: (jumps: number) => void;
  /** A finished combo: `tier` 0 for the smallest, longer fanfares for bigger ones. */
  praise: (tier: number) => void;
  milestone: () => void;
  faster: () => void;
  gameOver: () => void;
  /** The music: off by default; `on` is the player's choice, play() and stop() follow the game. */
  music: {
    on: boolean;
    play: () => void;
    stop: () => void;
    /** 0 at the start, 1 when the screen rises at full speed: the tempo follows. */
    pace: (pace: number) => void;
  };
};

/*
 * The music, an original loop written for Ascent: four bars over A minor, F, C and G, sixteen
 * steps a bar. Bass on the beat, an arpeggio climbing each chord, kick and hats. Numbers are
 * semitones from A3 (220 Hz); null is a rest.
 */
const CHORDS = [
  [0, 3, 7], // A minor
  [-4, 0, 3], // F
  [3, 7, 10], // C
  [-2, 2, 5], // G
];
/** Which chord note (0–2, +3 an octave up) the arpeggio plays on each of the 16 steps. */
const ARPEGGIO = [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 4, 3, 2, 1, 2, 3];
const KICK = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0];
const HAT = [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0];
const semitone = (n: number) => 220 * 2 ** (n / 12);

export function createAscentSound(): AscentSound {
  let context: AudioContext | undefined;
  let output: AudioNode | undefined;

  function audio(): AudioContext | undefined {
    if (sound.muted || typeof AudioContext === 'undefined') return undefined;
    if (!context) {
      context = new AudioContext();
      // Several sounds at once stay below clipping.
      const limiter = context.createDynamicsCompressor();
      const volume = context.createGain();

      limiter.threshold.value = -14;
      volume.gain.value = 0.7;
      limiter.connect(volume).connect(context.destination);
      output = limiter;
    }
    if (context.state === 'suspended') void context.resume();
    return context;
  }

  /** One oscillator: rises in 5 ms, slides from `from` to `to` Hz, fades out over `length` s. */
  function tone(
    from: number,
    to: number,
    length: number,
    type: OscillatorType,
    peak: number,
    delay = 0,
  ): void {
    const ctx = audio();

    if (!ctx) return;
    const at = ctx.currentTime + delay;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();

    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, at);
    oscillator.frequency.exponentialRampToValueAtTime(to, at + length);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(peak, at + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    oscillator.connect(gain).connect(output!);
    oscillator.start(at);
    oscillator.stop(at + length + 0.02);
  }

  /** A short burst of filtered noise: footsteps, thuds. */
  function noise(length: number, cutoff: number, peak: number): void {
    const ctx = audio();

    if (!ctx) return;
    const at = ctx.currentTime;
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    source.buffer = buffer;
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    gain.gain.setValueAtTime(peak, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    source.connect(filter).connect(gain).connect(output!);
    source.start(at);
  }

  const note = (step: number) => SCALE[Math.min(SCALE.length - 1, Math.max(0, step))]!;

  /* The music: a small step sequencer, scheduling a little ahead on the audio clock. */
  let musicGain: GainNode | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  let nextAt = 0;
  let stepIndex = 0;
  let bpm = 132;

  /** A note of the music, through its own (quieter) volume. */
  function musicTone(
    frequency: number,
    at: number,
    length: number,
    type: OscillatorType,
    peak: number,
  ) {
    const ctx = context!;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();

    oscillator.type = type;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(peak, at + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    oscillator.connect(gain).connect(musicGain!);
    oscillator.start(at);
    oscillator.stop(at + length + 0.02);
  }

  function musicStep(at: number, index: number): void {
    const ctx = context!;
    const bar = Math.floor(index / 16) % CHORDS.length;
    const step = index % 16;
    const chord = CHORDS[bar]!;
    const beat = 60 / bpm / 4; // a sixteenth

    if (step % 4 === 0) musicTone(semitone(chord[0]! - 12), at, beat * 3.5, 'triangle', 0.22);
    const pick = ARPEGGIO[step]!;
    const pitch = chord[pick % 3]! + (pick >= 3 ? 12 : 0) + 12;

    musicTone(semitone(pitch), at, beat * 0.9, 'square', 0.045);
    if (KICK[step]) {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();

      oscillator.frequency.setValueAtTime(140, at);
      oscillator.frequency.exponentialRampToValueAtTime(45, at + 0.12);
      gain.gain.setValueAtTime(0.3, at);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.14);
      oscillator.connect(gain).connect(musicGain!);
      oscillator.start(at);
      oscillator.stop(at + 0.15);
    }
    if (HAT[step]) {
      const length = 0.03;
      const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate);
      const data = buffer.getChannelData(0);

      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const source = ctx.createBufferSource();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      source.buffer = buffer;
      filter.type = 'highpass';
      filter.frequency.value = 7000;
      gain.gain.setValueAtTime(0.06, at);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
      source.connect(filter).connect(gain).connect(musicGain!);
      source.start(at);
    }
  }

  /** Schedules the steps due in the next 0.12 s; runs every 25 ms while the music plays. */
  function schedule(): void {
    const ctx = context;

    if (!ctx) return;
    while (nextAt < ctx.currentTime + 0.12) {
      musicStep(nextAt, stepIndex);
      nextAt += 60 / bpm / 4;
      stepIndex++;
    }
  }

  const sound: AscentSound = {
    muted: false,
    music: {
      on: false,
      play() {
        if (!sound.music.on || timer) return;
        // The music has its own switch: it plays even with the effects muted.
        const muted = sound.muted;

        sound.muted = false;
        const ctx = audio();

        sound.muted = muted;
        if (!ctx) return;
        musicGain ??= ctx.createGain();
        musicGain.gain.cancelScheduledValues(ctx.currentTime);
        musicGain.gain.setValueAtTime(0.0001, ctx.currentTime);
        musicGain.gain.exponentialRampToValueAtTime(0.5, ctx.currentTime + 0.3);
        musicGain.connect(output!);
        nextAt = ctx.currentTime + 0.05;
        timer = setInterval(schedule, 25);
      },
      stop() {
        if (!timer) return;
        clearInterval(timer);
        timer = undefined;
        const ctx = context!;

        // A short fade, so the loop never cuts off mid-note.
        musicGain!.gain.cancelScheduledValues(ctx.currentTime);
        musicGain!.gain.setValueAtTime(musicGain!.gain.value, ctx.currentTime);
        musicGain!.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.25);
      },
      pace(pace) {
        bpm = 132 + 36 * Math.min(1, Math.max(0, pace));
      },
    },
    start() {
      tone(392, 784, 0.12, 'triangle', 0.18);
      tone(784, 1568, 0.16, 'triangle', 0.12, 0.09);
    },
    jump(power) {
      const p = Math.min(1, Math.max(0, power));

      tone(240 + 200 * p, 520 + 700 * p, 0.1 + 0.12 * p, 'square', 0.06 + 0.03 * p);
    },
    land(hard) {
      const h = Math.min(1, Math.max(0, hard));

      tone(150, 50, 0.08 + 0.06 * h, 'sine', 0.25 + 0.35 * h);
      noise(0.05 + 0.05 * h, 600 + 900 * h, 0.08 + 0.12 * h);
    },
    bounce() {
      tone(420, 180, 0.07, 'triangle', 0.16);
    },
    comboStep(jumps) {
      const pitch = note(jumps - 1);

      tone(pitch, pitch, 0.18, 'triangle', 0.16);
      tone(pitch * 2, pitch * 2, 0.12, 'sine', 0.05);
    },
    praise(tier) {
      // A rising run, one note longer per tier, ending on a held chord.
      const notes = 3 + tier;

      for (let i = 0; i < notes; i++) {
        tone(note(i + tier), note(i + tier), 0.1, 'square', 0.06, i * 0.06);
      }
      const end = note(notes + tier);

      tone(end, end, 0.5, 'triangle', 0.16, notes * 0.06);
      tone(end * 1.25, end * 1.25, 0.5, 'triangle', 0.1, notes * 0.06);
      tone(end * 1.5, end * 1.5, 0.5, 'triangle', 0.08, notes * 0.06);
    },
    milestone() {
      tone(1568, 1568, 0.9, 'sine', 0.18);
      tone(2093, 2093, 0.9, 'sine', 0.12, 0.05);
      tone(3136, 3136, 0.6, 'sine', 0.05, 0.1);
    },
    faster() {
      tone(880, 880, 0.09, 'square', 0.08);
      tone(660, 660, 0.09, 'square', 0.08, 0.12);
      tone(880, 880, 0.09, 'square', 0.08, 0.24);
    },
    gameOver() {
      tone(440, 110, 0.7, 'sawtooth', 0.08);
      tone(330, 82, 0.8, 'triangle', 0.12, 0.05);
    },
  };

  return sound;
}
