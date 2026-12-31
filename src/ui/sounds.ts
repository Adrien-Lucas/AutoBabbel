/**
 * Answer sounds, synthesised in the browser: no audio file to download.
 * Marimba-like notes: two rising for a right answer, a small step for a nearly
 * right one, two falling for a wrong one, and a run up at the end of a lesson.
 */

import type { Verdict } from '../domain/types';

export type SoundEvent = 'correct' | 'almost' | 'wrong' | 'done';

/** One tone: when it starts, how long it rings, its pitch and how it is shaped. */
export interface Tone {
  at: number;
  hz: number;
  seconds: number;
  wave: OscillatorType;
  gain: number;
}

const NOTE: Record<string, number> = {
  G3: 196.0, A3: 220.0, C4: 261.63, D4: 293.66, Eb4: 311.13, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880.0, B5: 987.77, C6: 1046.5, E6: 1318.5, G6: 1568.0,
};
export const n = (name: string): number => NOTE[name]!;

/** A struck note with a quieter octave above it, for a bell or a mallet. */
export const struck = (at: number, note: string, seconds: number, gain: number, overtone = 2): Tone[] => [
  { at, hz: n(note), seconds, wave: 'sine', gain },
  { at, hz: n(note) * overtone, seconds: seconds * 0.5, wave: 'sine', gain: gain * 0.3 },
];
export const SOUNDS: Record<SoundEvent, Tone[]> = {
  correct: [...struck(0, 'G4', 0.22, 0.3, 4), ...struck(0.09, 'C5', 0.3, 0.3, 4)],
  almost: [...struck(0, 'G4', 0.22, 0.28, 4), ...struck(0.09, 'A4', 0.3, 0.26, 4)],
  wrong: [...struck(0, 'D4', 0.22, 0.3, 4), ...struck(0.1, 'A3', 0.3, 0.3, 4)],
  done: [...struck(0, 'C4', 0.22, 0.28, 4), ...struck(0.09, 'E4', 0.22, 0.28, 4), ...struck(0.18, 'G4', 0.22, 0.28, 4), ...struck(0.27, 'C5', 0.22, 0.28, 4), ...struck(0.36, 'E5', 0.5, 0.3, 4)],
};

/** The sound an answer deserves; none while its correction is still to come. */
export const soundFor = (verdict: Verdict): SoundEvent | undefined =>
  verdict === 'correct' ? 'correct' : verdict === 'wrong' ? 'wrong' : verdict === 'pending' || verdict === 'skipped' ? undefined : 'almost';

let context: AudioContext | undefined;

function audio(): AudioContext | undefined {
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return undefined;
  context ??= new Ctor();
  if (context.state === 'suspended') void context.resume().catch(() => undefined);
  return context;
}

/**
 * Call from a tap: browsers only let a page make sound after one, and the
 * correction of a written answer arrives later, outside any tap.
 */
export function unlockSound(): void {
  try {
    audio();
  } catch {
    // No sound on this device: the lesson goes on silently.
  }
}

/** Plays one sound. Never throws: a sound is a bonus. */
export function playSound(event: SoundEvent): void {
  playTones(SOUNDS[event]);
}

export function playTones(tones: readonly Tone[]): void {
  try {
    const ctx = audio();
    if (!ctx) return;
    const start = ctx.currentTime + 0.02;
    for (const tone of tones) {
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();
      const t0 = start + tone.at;
      osc.type = tone.wave;
      osc.frequency.setValueAtTime(tone.hz, t0);
      amp.gain.setValueAtTime(0.0001, t0);
      amp.gain.exponentialRampToValueAtTime(tone.gain, t0 + 0.006);
      amp.gain.exponentialRampToValueAtTime(0.0001, t0 + tone.seconds);
      osc.connect(amp).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + tone.seconds + 0.05);
    }
  } catch {
    // Silent on failure.
  }
}
