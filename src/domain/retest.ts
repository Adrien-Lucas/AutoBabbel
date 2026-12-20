import { latestResult, type Profile } from './placement';
import { score } from './progress';
import type { Cefr, LessonRecord } from './types';

/** Lessons looked at, the minimum needed to conclude, and the score thresholds. */
export const RETEST_WINDOW = 5;
export const RETEST_MIN = 4;
export const RETEST_UP = 0.9;
export const RETEST_DOWN = 0.5;

export interface RetestSuggestion {
  /** `up`: the lessons look too easy. `down`: too hard. */
  direction: 'up' | 'down';
  lessons: number;
  /** Share of right answers over those lessons, 0 to 100. */
  percent: number;
}

/**
 * Suggests a new placement test when the recent lessons at the current level,
 * all done since the last test and the last time the suggestion was declined,
 * are clearly too easy or too hard.
 */
export function suggestRetest(lessons: LessonRecord[], level: Cefr, profile: Profile): RetestSuggestion | undefined {
  const since = [latestResult(profile)?.date ?? '', profile.retestDismissedAt ?? ''].sort().pop()!;
  const recent = lessons
    .filter((l) => l.status === 'completed' && l.lesson.level === level && (l.completedAt ?? '') > since)
    .sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''))
    .slice(0, RETEST_WINDOW)
    .map(score)
    .filter((s) => s.total >= 4);
  if (recent.length < RETEST_MIN) return undefined;
  const correct = recent.reduce((n, s) => n + s.correct, 0);
  const total = recent.reduce((n, s) => n + s.total, 0);
  const ratio = correct / total;
  const direction = ratio >= RETEST_UP && level !== 'C2' ? 'up' : ratio <= RETEST_DOWN && level !== 'A1' ? 'down' : undefined;
  return direction && { direction, lessons: recent.length, percent: Math.round(ratio * 100) };
}
