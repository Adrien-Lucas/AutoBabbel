/**
 * Answer sounds, synthesised in the browser: no audio file to download.
 * Each theme gives a short sound for a right answer, a nearly right one and a
 * wrong one, plus a longer one for the end of a lesson.
 */

export type SoundEvent = 'correct' | 'almost' | 'wrong' | 'done';
export type SoundTheme = 'carillon' | 'bois' | 'bulle' | 'arcade' | 'piano';

export const SOUND_THEMES: { id: SoundTheme; name: string; description: string }[] = [
  { id: 'carillon', name: 'Carillon', description: 'Clochettes claires, deux notes qui montent quand c’est juste.' },
  { id: 'bois', name: 'Bois', description: 'Marimba : notes rondes et brèves, très discrètes.' },
  { id: 'bulle', name: 'Bulle', description: 'Petit « pop » qui monte ou qui descend selon le résultat.' },
  { id: 'arcade', name: 'Arcade', description: 'Jeu vidéo rétro, arpège rapide pour une bonne réponse.' },
  { id: 'piano', name: 'Piano doux', description: 'Accord chaleureux, majeur si juste, plus sombre sinon.' },
];

export const SOUND_EVENTS: { id: SoundEvent; name: string }[] = [
  { id: 'correct', name: 'Juste' },
  { id: 'almost', name: 'Presque' },
  { id: 'wrong', name: 'Faux' },
  { id: 'done', name: 'Leçon finie' },
];

/** One tone: when it starts, how long it rings, its pitch and how it is shaped. */
export interface Tone {
  at: number;
  hz: number;
  /** Pitch reached at the end of the tone, for a glide. */
  to?: number;
  seconds: number;
  wave: OscillatorType;
  gain: number;
  /** Seconds to reach full volume. */
  attack?: number;
}

const NOTE: Record<string, number> = {
  G3: 196.0, A3: 220.0, C4: 261.63, D4: 293.66, Eb4: 311.13, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880.0, B5: 987.77, C6: 1046.5, E6: 1318.5, G6: 1568.0,
};
const n = (name: string): number => NOTE[name]!;

/** A struck note with a quieter octave above it, for a bell or a mallet. */
const struck = (at: number, note: string, seconds: number, gain: number, overtone = 2): Tone[] => [
  { at, hz: n(note), seconds, wave: 'sine', gain },
  { at, hz: n(note) * overtone, seconds: seconds * 0.5, wave: 'sine', gain: gain * 0.3 },
];
const chip = (at: number, note: string, seconds = 0.09, gain = 0.09): Tone => ({ at, hz: n(note), seconds, wave: 'square', gain });
const key = (at: number, note: string, seconds = 0.9, gain = 0.16): Tone => ({ at, hz: n(note), seconds, wave: 'triangle', gain, attack: 0.012 });

export const SOUNDS: Record<SoundTheme, Record<SoundEvent, Tone[]>> = {
  carillon: {
    correct: [...struck(0, 'E5', 0.5, 0.22), ...struck(0.11, 'B5', 0.8, 0.22)],
    almost: [...struck(0, 'E5', 0.5, 0.2), ...struck(0.11, 'G5', 0.7, 0.18)],
    wrong: [...struck(0, 'E4', 0.45, 0.22), ...struck(0.13, 'C4', 0.7, 0.22)],
    done: [...struck(0, 'C5', 0.5, 0.2), ...struck(0.12, 'E5', 0.5, 0.2), ...struck(0.24, 'G5', 0.5, 0.2), ...struck(0.36, 'C6', 1.3, 0.22)],
  },
  bois: {
    correct: [...struck(0, 'G4', 0.22, 0.3, 4), ...struck(0.09, 'C5', 0.3, 0.3, 4)],
    almost: [...struck(0, 'G4', 0.22, 0.28, 4), ...struck(0.09, 'A4', 0.3, 0.26, 4)],
    wrong: [...struck(0, 'D4', 0.22, 0.3, 4), ...struck(0.1, 'A3', 0.3, 0.3, 4)],
    done: [...struck(0, 'C4', 0.22, 0.28, 4), ...struck(0.09, 'E4', 0.22, 0.28, 4), ...struck(0.18, 'G4', 0.22, 0.28, 4), ...struck(0.27, 'C5', 0.22, 0.28, 4), ...struck(0.36, 'E5', 0.5, 0.3, 4)],
  },
  bulle: {
    correct: [{ at: 0, hz: 420, to: 980, seconds: 0.16, wave: 'sine', gain: 0.3 }],
    almost: [{ at: 0, hz: 480, to: 620, seconds: 0.16, wave: 'sine', gain: 0.28 }],
    wrong: [{ at: 0, hz: 320, to: 150, seconds: 0.22, wave: 'sine', gain: 0.3 }],
    done: [
      { at: 0, hz: 400, to: 800, seconds: 0.13, wave: 'sine', gain: 0.28 },
      { at: 0.14, hz: 500, to: 1000, seconds: 0.13, wave: 'sine', gain: 0.28 },
      { at: 0.28, hz: 640, to: 1400, seconds: 0.22, wave: 'sine', gain: 0.3 },
    ],
  },
  arcade: {
    correct: [chip(0, 'C5'), chip(0.07, 'E5'), chip(0.14, 'G5'), chip(0.21, 'C6', 0.18)],
    almost: [chip(0, 'C5'), chip(0.08, 'E5', 0.16)],
    wrong: [chip(0, 'A3', 0.12, 0.1), chip(0.13, 'G3', 0.24, 0.1)],
    done: [chip(0, 'C5'), chip(0.08, 'E5'), chip(0.16, 'G5'), chip(0.24, 'C6'), chip(0.32, 'G5'), chip(0.4, 'C6'), chip(0.48, 'E6', 0.32)],
  },
  piano: {
    correct: [key(0, 'C4'), key(0.03, 'E4'), key(0.06, 'G4'), key(0.09, 'C5', 1.1)],
    almost: [key(0, 'C4'), key(0.03, 'F4'), key(0.06, 'G4', 1.0)],
    wrong: [key(0, 'A3', 1.0), key(0.03, 'C4', 1.0), key(0.06, 'Eb4', 1.0)],
    done: [key(0, 'C4', 0.5), key(0.14, 'E4', 0.5), key(0.28, 'G4', 0.5), key(0.42, 'C5', 1.6), key(0.45, 'E5', 1.6), key(0.48, 'G5', 1.6)],
  },
};

let context: AudioContext | undefined;

/** Plays one sound. Must follow a tap, which browsers require before any audio. */
export function playSound(theme: SoundTheme, event: SoundEvent): void {
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return;
  context ??= new Ctor();
  const ctx = context;
  if (ctx.state === 'suspended') void ctx.resume();
  const start = ctx.currentTime + 0.02;
  for (const tone of SOUNDS[theme][event]) {
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    const t0 = start + tone.at;
    osc.type = tone.wave;
    osc.frequency.setValueAtTime(tone.hz, t0);
    if (tone.to) osc.frequency.exponentialRampToValueAtTime(tone.to, t0 + tone.seconds);
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(tone.gain, t0 + (tone.attack ?? 0.006));
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + tone.seconds);
    osc.connect(amp).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + tone.seconds + 0.05);
  }
}
