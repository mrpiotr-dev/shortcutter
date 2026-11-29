// Key Rush's music: the theme of "Ode to Joy" from Ludwig van Beethoven's Ninth Symphony (1824).
// The composition is in the public domain; there is no recording: the notes are written out below
// and played by the browser (src/scripts/sound.ts), so nothing is downloaded.

/** The frequency of a note name such as `E5` or `G4`, in hertz (A4 = 440 Hz). */
export function frequency(name: string): number {
  const steps: Record<string, number> = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 };
  const [, letter, octave] = /^([A-G])(\d)$/.exec(name)!;

  return 440 * 2 ** ((steps[letter!]! + (Number(octave) - 4) * 12) / 12);
}

export type MelodyNote = {
  /** Start, in beats from the beginning of the piece. */
  beat: number;
  /** Length in beats. */
  beats: number;
  pitch: string;
  /** Lane 0–3: low notes left, high notes right, so the lanes follow the tune. */
  lane: number;
};

/** The theme, phrase by phrase: [pitch, beats]. Four phrases of four 4/4 bars. */
// prettier-ignore
const PHRASES: [string, number][][] = [
  // E E F G | G F E D | C C D E | E. D D
  [
    ['E5', 1], ['E5', 1], ['F5', 1], ['G5', 1],
    ['G5', 1], ['F5', 1], ['E5', 1], ['D5', 1],
    ['C5', 1], ['C5', 1], ['D5', 1], ['E5', 1],
    ['E5', 1.5], ['D5', 0.5], ['D5', 2],
  ],
  // E E F G | G F E D | C C D E | D. C C
  [
    ['E5', 1], ['E5', 1], ['F5', 1], ['G5', 1],
    ['G5', 1], ['F5', 1], ['E5', 1], ['D5', 1],
    ['C5', 1], ['C5', 1], ['D5', 1], ['E5', 1],
    ['D5', 1.5], ['C5', 0.5], ['C5', 2],
  ],
  // D D E C | D E F E C | D E F E D | C D G
  [
    ['D5', 1], ['D5', 1], ['E5', 1], ['C5', 1],
    ['D5', 1], ['E5', 0.5], ['F5', 0.5], ['E5', 1], ['C5', 1],
    ['D5', 1], ['E5', 0.5], ['F5', 0.5], ['E5', 1], ['D5', 1],
    ['C5', 1], ['D5', 1], ['G4', 2],
  ],
  // E E F G | G F E D | C C D E | D. C C
  [
    ['E5', 1], ['E5', 1], ['F5', 1], ['G5', 1],
    ['G5', 1], ['F5', 1], ['E5', 1], ['D5', 1],
    ['C5', 1], ['C5', 1], ['D5', 1], ['E5', 1],
    ['D5', 1.5], ['C5', 0.5], ['C5', 2],
  ],
];

const LANE_OF: Record<string, number> = { G4: 0, C5: 0, D5: 1, E5: 2, F5: 3, G5: 3 };

export const MELODY: MelodyNote[] = (() => {
  const notes: MelodyNote[] = [];
  let beat = 0;

  for (const [pitch, beats] of PHRASES.flat()) {
    notes.push({ beat, beats, pitch, lane: LANE_OF[pitch]! });
    beat += beats;
  }
  return notes;
})();

/** Beats in one pass of the theme. */
export const LENGTH = MELODY.reduce((end, note) => Math.max(end, note.beat + note.beats), 0);

/** The bass: a root note per half bar, [beat, pitch]. It plays on its own and keeps the time. */
export const BASS: [number, string][] = (() => {
  // Chord roots per half bar (C or G), for the sixteen bars above.
  const roots = 'C C G G C C C G ' + 'C C G G C C G C ' + 'G C G C G C C G ' + 'C C G G C C G C';

  return roots
    .trim()
    .split(' ')
    .map((root, half) => [half * 2, root === 'C' ? 'C3' : 'G2'] as [number, string]);
})();

export const CREDIT = 'Ode to Joy · Beethoven, 1824 · public domain, played by your browser';
