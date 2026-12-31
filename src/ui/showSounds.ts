/** The sounds of the verdict that ends a checkpoint lesson: longer and louder than an answer's. */
import { n, playTones, struck, type Tone } from './sounds';

export type ShowSound = 'drumroll' | 'levelup' | 'fanfare' | 'steady' | 'leveldown';

/** How long the drum rolls before the crash, in seconds. */
export const ROLL_SECONDS = 2.6;

/** A drum roll: strokes that quicken and swell, then one crash. */
function drumroll(): Tone[] {
  const tones: Tone[] = [];
  let at = 0;
  for (let i = 0; at < ROLL_SECONDS; i++) {
    const through = at / ROLL_SECONDS;
    tones.push({ at, hz: i % 2 ? 176 : 196, seconds: 0.07, wave: 'triangle', gain: 0.07 + through * 0.22 });
    tones.push({ at, hz: i % 2 ? 331 : 367, seconds: 0.04, wave: 'square', gain: 0.012 + through * 0.04 });
    at += 0.07 - through * 0.035;
  }
  // The crash: a low thud under a cluster of high, clashing tones.
  tones.push({ at: ROLL_SECONDS, hz: 62, seconds: 0.5, wave: 'sine', gain: 0.3 });
  for (const hz of [2637, 3520, 4186, 5274, 6272, 7459]) tones.push({ at: ROLL_SECONDS, hz, seconds: 0.9, wave: 'square', gain: 0.03 });
  return tones;
}

/** A brass-like note: a held saw tone with its fifth, for a fanfare. */
const brass = (at: number, note: string, seconds: number, gain = 0.09): Tone[] => [
  { at, hz: n(note), seconds, wave: 'sawtooth', gain },
  { at, hz: n(note) * 1.5, seconds: seconds * 0.8, wave: 'triangle', gain: gain * 0.5 },
];

export const SHOW: Record<ShowSound, Tone[]> = {
  drumroll: drumroll(),
  // A sub-level gained: a quick climb that lands on a bright chord.
  levelup: [...struck(0, 'C5', 0.2, 0.26, 4), ...struck(0.1, 'E5', 0.2, 0.26, 4), ...struck(0.2, 'G5', 0.2, 0.26, 4), ...struck(0.32, 'C6', 0.9, 0.3, 2), ...struck(0.32, 'E5', 0.9, 0.16, 2), ...struck(0.32, 'G5', 0.9, 0.16, 2)],
  // The overall level gained: a fanfare, ta-ta-ta-taa, then the climb and a long chord with sparkles on top.
  fanfare: [
    ...brass(0, 'G4', 0.16),
    ...brass(0.18, 'G4', 0.16),
    ...brass(0.36, 'G4', 0.16),
    ...brass(0.54, 'C5', 0.55, 0.11),
    ...brass(1.15, 'E5', 0.2),
    ...brass(1.37, 'G5', 0.2),
    ...brass(1.6, 'C5', 1.6, 0.1),
    ...brass(1.6, 'E5', 1.6, 0.08),
    ...brass(1.6, 'G5', 1.6, 0.08),
    ...struck(1.6, 'C6', 1.4, 0.24, 2),
    ...struck(1.85, 'E6', 0.5, 0.16, 2),
    ...struck(2.05, 'G6', 0.5, 0.16, 2),
    ...struck(2.25, 'E6', 0.5, 0.14, 2),
    ...struck(2.45, 'G6', 0.9, 0.16, 2),
  ],
  // Nothing moved: two calm notes.
  steady: [...struck(0, 'E4', 0.5, 0.24, 2), ...struck(0.18, 'G4', 0.8, 0.24, 2)],
  // A level lost: a soft step down, no drama.
  leveldown: [...struck(0, 'E4', 0.45, 0.22, 2), ...struck(0.22, 'C4', 0.9, 0.22, 2)],
};

export const playShow = (sound: ShowSound): void => playTones(SHOW[sound]);
