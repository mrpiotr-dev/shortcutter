// Key Rush's music: themes of public-domain compositions, written out note by note below and
// played by the browser (src/scripts/sound.ts). No recording is used and nothing is downloaded.

/** The frequency of a note name such as `E5`, `F#4` or `D#5`, in hertz (A4 = 440 Hz). */
export function frequency(name: string): number {
  const steps: Record<string, number> = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 };
  const [, letter, sharp, octave] = /^([A-G])(#?)(\d)$/.exec(name)!;

  return 440 * 2 ** ((steps[letter!]! + (sharp ? 1 : 0) + (Number(octave) - 4) * 12) / 12);
}

export type MelodyNote = {
  /** Start, in beats from the beginning of the piece. */
  beat: number;
  /** Length in beats. */
  beats: number;
  pitch: string;
  /** Lane 0–3: lower notes to the left, higher to the right. */
  lane: number;
};

export type Track = {
  id: string;
  title: string;
  /** Composer and year, for the credit line. */
  by: string;
  /** Milliseconds per beat; a beat is the unit the score below is written in. */
  beatMs: number;
  melody: MelodyNote[];
  /** Bass notes, [beat, pitch]: they play on their own and keep the time. */
  bass: [number, string][];
  /** Beats in one pass of the piece. */
  length: number;
};

/** A rest in a score. */
const R = 'R';

function track(
  meta: Omit<Track, 'melody' | 'length' | 'bass'>,
  score: [string, number][],
  bass: [number, string][],
  lanes?: Record<string, number>,
): Track {
  // Without a lane map, the piece's pitches are split into four equal groups, low to high.
  const pitches = [...new Set(score.map(([p]) => p).filter((p) => p !== R))].sort(
    (a, b) => frequency(a) - frequency(b),
  );
  const laneOf = (pitch: string) =>
    lanes?.[pitch] ?? Math.floor((pitches.indexOf(pitch) * 4) / pitches.length);
  const melody: MelodyNote[] = [];
  let beat = 0;

  for (const [pitch, beats] of score) {
    if (pitch !== R) melody.push({ beat, beats, pitch, lane: laneOf(pitch) });
    beat += beats;
  }
  return { ...meta, melody, bass, length: beat };
}

/** Roots every `step` beats, from a space-separated list of note names. */
const roots = (list: string, step: number): [number, string][] =>
  list
    .trim()
    .split(/\s+/)
    .map((pitch, index) => [index * step, pitch]);

// prettier-ignore
const ODE = track(
  { id: 'ode', title: 'Ode to Joy', by: 'Beethoven, 1824', beatMs: 680 },
  [
    // E E F G | G F E D | C C D E | E. D D
    ['E5', 1], ['E5', 1], ['F5', 1], ['G5', 1], ['G5', 1], ['F5', 1], ['E5', 1], ['D5', 1],
    ['C5', 1], ['C5', 1], ['D5', 1], ['E5', 1], ['E5', 1.5], ['D5', 0.5], ['D5', 2],
    // E E F G | G F E D | C C D E | D. C C
    ['E5', 1], ['E5', 1], ['F5', 1], ['G5', 1], ['G5', 1], ['F5', 1], ['E5', 1], ['D5', 1],
    ['C5', 1], ['C5', 1], ['D5', 1], ['E5', 1], ['D5', 1.5], ['C5', 0.5], ['C5', 2],
    // D D E C | D E F E C | D E F E D | C D G
    ['D5', 1], ['D5', 1], ['E5', 1], ['C5', 1], ['D5', 1], ['E5', 0.5], ['F5', 0.5], ['E5', 1], ['C5', 1],
    ['D5', 1], ['E5', 0.5], ['F5', 0.5], ['E5', 1], ['D5', 1], ['C5', 1], ['D5', 1], ['G4', 2],
    // E E F G | G F E D | C C D E | D. C C
    ['E5', 1], ['E5', 1], ['F5', 1], ['G5', 1], ['G5', 1], ['F5', 1], ['E5', 1], ['D5', 1],
    ['C5', 1], ['C5', 1], ['D5', 1], ['E5', 1], ['D5', 1.5], ['C5', 0.5], ['C5', 2],
  ],
  // A root per half bar.
  roots(
    'C3 C3 G2 G2 C3 C3 C3 G2  C3 C3 G2 G2 C3 C3 G2 C3  G2 C3 G2 C3 G2 C3 C3 G2  C3 C3 G2 G2 C3 C3 G2 C3',
    2,
  ),
  { G4: 0, C5: 0, D5: 1, E5: 2, F5: 3, G5: 3 },
);

// prettier-ignore
const ELISE = track(
  // The opening of "Für Elise", written in sixteenths.
  { id: 'elise', title: 'Für Elise', by: 'Beethoven, 1810', beatMs: 240 },
  [
    ['E5', 1], ['D#5', 1],
    ['E5', 1], ['D#5', 1], ['E5', 1], ['B4', 1], ['D5', 1], ['C5', 1],
    ['A4', 2], [R, 1], ['C4', 1], ['E4', 1], ['A4', 1],
    ['B4', 2], [R, 1], ['E4', 1], ['G#4', 1], ['B4', 1],
    ['C5', 2], [R, 1], ['E4', 1], ['E5', 1], ['D#5', 1],
    ['E5', 1], ['D#5', 1], ['E5', 1], ['B4', 1], ['D5', 1], ['C5', 1],
    ['A4', 2], [R, 1], ['C4', 1], ['E4', 1], ['A4', 1],
    ['B4', 2], [R, 1], ['E4', 1], ['C5', 1], ['B4', 1],
    ['A4', 6],
  ],
  [[8, 'A2'], [14, 'E2'], [20, 'A2'], [32, 'A2'], [38, 'E2'], [44, 'A2']],
  // The rising broken chords run left to right: C E A, E G# B.
  { C4: 0, E4: 1, 'G#4': 2, A4: 2, B4: 3, C5: 1, D5: 2, 'D#5': 2, E5: 3 },
);

// prettier-ignore
const TWINKLE = track(
  // The French tune Mozart wrote twelve variations on.
  { id: 'twinkle', title: 'Ah vous dirai-je, maman', by: 'Mozart, 1781', beatMs: 620 },
  [
    ['C5', 1], ['C5', 1], ['G5', 1], ['G5', 1], ['A5', 1], ['A5', 1], ['G5', 2],
    ['F5', 1], ['F5', 1], ['E5', 1], ['E5', 1], ['D5', 1], ['D5', 1], ['C5', 2],
    ['G5', 1], ['G5', 1], ['F5', 1], ['F5', 1], ['E5', 1], ['E5', 1], ['D5', 2],
    ['G5', 1], ['G5', 1], ['F5', 1], ['F5', 1], ['E5', 1], ['E5', 1], ['D5', 2],
    ['C5', 1], ['C5', 1], ['G5', 1], ['G5', 1], ['A5', 1], ['A5', 1], ['G5', 2],
    ['F5', 1], ['F5', 1], ['E5', 1], ['E5', 1], ['D5', 1], ['D5', 1], ['C5', 2],
  ],
  roots('C3 C3 F2 C3 F2 C3 G2 C3  C3 F2 C3 G2 C3 F2 C3 G2  C3 C3 F2 C3 F2 C3 G2 C3', 2),
);

// prettier-ignore
const MINUET = track(
  // Minuet in G, from the Notebook for Anna Magdalena Bach.
  { id: 'minuet', title: 'Minuet in G', by: 'Petzold, 1725', beatMs: 560 },
  [
    ['D5', 1], ['G4', 0.5], ['A4', 0.5], ['B4', 0.5], ['C5', 0.5], ['D5', 1], ['G4', 1], ['G4', 1],
    ['E5', 1], ['C5', 0.5], ['D5', 0.5], ['E5', 0.5], ['F#5', 0.5], ['G5', 1], ['G4', 1], ['G4', 1],
    ['C5', 1], ['D5', 0.5], ['C5', 0.5], ['B4', 0.5], ['A4', 0.5], ['B4', 1], ['C5', 0.5], ['B4', 0.5], ['A4', 0.5], ['G4', 0.5],
    ['F#4', 1], ['G4', 0.5], ['A4', 0.5], ['B4', 0.5], ['G4', 0.5], ['A4', 3],
    ['D5', 1], ['G4', 0.5], ['A4', 0.5], ['B4', 0.5], ['C5', 0.5], ['D5', 1], ['G4', 1], ['G4', 1],
    ['E5', 1], ['C5', 0.5], ['D5', 0.5], ['E5', 0.5], ['F#5', 0.5], ['G5', 1], ['G4', 1], ['G4', 1],
    ['C5', 1], ['D5', 0.5], ['C5', 0.5], ['B4', 0.5], ['A4', 0.5], ['B4', 1], ['C5', 0.5], ['B4', 0.5], ['A4', 0.5], ['G4', 0.5],
    ['A4', 1], ['B4', 0.5], ['A4', 0.5], ['G4', 0.5], ['F#4', 0.5], ['G4', 3],
  ],
  // A root per 3/4 bar.
  roots('G2 G2 C3 G2 A2 G2 D3 D3  G2 G2 C3 G2 A2 G2 D3 G2', 3),
);

export const TRACKS: Track[] = [ODE, ELISE, TWINKLE, MINUET];

export const credit = (t: Track) => `${t.title} · ${t.by} · public domain, played by your browser`;
