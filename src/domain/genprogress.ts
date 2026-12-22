import type { GenerationPhase } from '../logic/session';

/** How long each step of a generation is expected to take, in milliseconds. */
export interface StepTimes {
  reflecting: number;
  writing: number;
}

/** Used until the device has timed a generation of its own. */
export const DEFAULT_TIMES: Record<'ai' | 'demo', StepTimes> = {
  ai: { reflecting: 45_000, writing: 75_000 },
  demo: { reflecting: 0, writing: 1_000 },
};

/** Share of a step done after `ratio` of its expected time: steady up to 85 %, then ever slower, never complete. */
export function ease(ratio: number): number {
  if (ratio <= 0) return 0;
  if (ratio < 1) return 0.85 * ratio;
  return 0.85 + 0.14 * (1 - Math.exp(-(ratio - 1) * 1.5));
}

/**
 * Estimated progress of a generation, 0 to 99. It is an estimate from the time
 * past generations took: the API reports no progress while it works.
 */
export function generationPercent(phase: GenerationPhase | undefined, phaseElapsed: number, times: StepTimes, reflects: boolean, written = 0): number {
  const reflecting = reflects ? Math.max(times.reflecting, 1) : 0;
  const writing = Math.max(times.writing, 1);
  const current = phase === 'writing' || !reflects ? 'writing' : 'reflecting';
  const done = current === 'writing' ? reflecting : 0;
  const size = current === 'writing' ? writing : reflecting;
  // Once the lesson is arriving, the share actually written counts when it is ahead of the clock.
  const share = Math.max(ease(phaseElapsed / size), current === 'writing' ? Math.min(Math.max(written, 0), 0.99) : 0);
  const percent = ((done + share * size) / (reflecting + writing)) * 100;
  return Math.max(0, Math.min(99, Math.floor(percent)));
}

/** Blends a measured duration into the expectation, so one odd run does not skew it. */
export function learn(times: StepTimes, measured: Partial<StepTimes>): StepTimes {
  const blend = (old: number, now: number | undefined) =>
    now === undefined || now <= 0 ? old : Math.round(old * 0.4 + now * 0.6);
  return { reflecting: blend(times.reflecting, measured.reflecting), writing: blend(times.writing, measured.writing) };
}

const KEY = 'autobabbel:generation-times';

export function loadTimes(kind: 'ai' | 'demo'): StepTimes {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, Partial<StepTimes> | undefined>;
    const saved = raw[kind];
    if (saved && Number.isFinite(saved.reflecting) && Number.isFinite(saved.writing)) return saved as StepTimes;
  } catch {
    // Fall through to the defaults.
  }
  return DEFAULT_TIMES[kind];
}

export function saveTimes(kind: 'ai' | 'demo', times: StepTimes): void {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>;
    localStorage.setItem(KEY, JSON.stringify({ ...raw, [kind]: times }));
  } catch {
    // Only a refinement of the estimate.
  }
}

const SIZE_KEY = 'autobabbel:lesson-chars';
/** Length of a written lesson, in characters, until this device has seen one. */
export const DEFAULT_LESSON_CHARS = 9000;

export function loadLessonChars(): number {
  try {
    const n = Number(localStorage.getItem(SIZE_KEY));
    return Number.isFinite(n) && n > 500 ? n : DEFAULT_LESSON_CHARS;
  } catch {
    return DEFAULT_LESSON_CHARS;
  }
}

export function saveLessonChars(chars: number): void {
  try {
    if (chars > 500) localStorage.setItem(SIZE_KEY, String(Math.round(loadLessonChars() * 0.4 + chars * 0.6)));
  } catch {
    // Only a refinement of the estimate.
  }
}
