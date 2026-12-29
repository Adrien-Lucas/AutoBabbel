import { counts } from './types';
import type { Focus } from './focus';
import { normalize } from './grading';
import type { PlacementResult } from './placement';
import { score } from './progress';
import type { Card } from './review';
import type { Exercise, LessonRecord, WeakPoint } from './types';

export const TYPE_LABELS: Record<Exclude<Exercise['type'], 'note'>, string> = {
  multiple_choice: 'Choix multiple',
  fill_blank: 'Phrase à trous',
  word_order: 'Ordre des mots',
  matching: 'Paires',
  dictation: 'Dictée',
  translation: 'Traduction',
  error_correction: 'Correction d’erreur',
  free_writing: 'Texte libre',
  conversation: 'Conversation',
};

export interface TypeStat {
  type: keyof typeof TYPE_LABELS;
  label: string;
  correct: number;
  total: number;
}

export interface Stats {
  lessons: number;
  activeDays: number;
  /** Time spent in lessons, estimated for lessons older than the timer. */
  minutes: number;
  correct: number;
  total: number;
  /** Per exercise type, weakest first. */
  byType: TypeStat[];
  /** The latest lessons, oldest first, with their share of right answers. */
  scores: { id: string; day: string; title: string; percent: number }[];
  words: { total: number; fresh: number; learning: number; known: number };
  /** Level after each placement test, oldest first. */
  levels: { date: string; level: string }[];
}

/** A lesson counted at most this long, so a lesson left open overnight does not weigh hours. */
const MAX_LESSON_MINUTES = 45;
/** Counted for a lesson finished before the app timed lessons. */
const UNTIMED_LESSON_MINUTES = 10;
const SCORES_SHOWN = 20;
/** From this box on (a week between reviews), a word counts as known. */
const KNOWN_BOX = 3;

export function lessonMinutes(record: LessonRecord): number {
  if (!record.completedAt) return 0;
  // Lessons timed by the screen itself: pauses are not in it.
  if (record.activeMs !== undefined) return Math.max(1, Math.min(MAX_LESSON_MINUTES, Math.round(record.activeMs / 60_000)));
  if (!record.startedAt) return UNTIMED_LESSON_MINUTES;
  const minutes = (Date.parse(record.completedAt) - Date.parse(record.startedAt)) / 60_000;
  return Number.isFinite(minutes) ? Math.max(1, Math.min(MAX_LESSON_MINUTES, Math.round(minutes))) : UNTIMED_LESSON_MINUTES;
}

export function buildStats(lessons: readonly LessonRecord[], cards: readonly Card[], tests: readonly PlacementResult[]): Stats {
  const done = lessons.filter((l) => l.status === 'completed').sort((a, b) => (a.completedAt ?? '').localeCompare(b.completedAt ?? ''));
  const types = new Map<string, TypeStat>();
  let correct = 0;
  let total = 0;
  for (const record of done) {
    for (const exercise of record.lesson.exercises) {
      if (exercise.type === 'note') continue;
      const result = record.results[exercise.id];
      if (!result || !counts(result.evaluation.verdict)) continue;
      const stat = types.get(exercise.type) ?? { type: exercise.type, label: TYPE_LABELS[exercise.type], correct: 0, total: 0 };
      stat.total += 1;
      total += 1;
      if (result.evaluation.correct) {
        stat.correct += 1;
        correct += 1;
      }
      types.set(exercise.type, stat);
    }
  }
  return {
    lessons: done.length,
    activeDays: new Set(done.map((l) => l.lesson.day)).size,
    minutes: done.reduce((sum, l) => sum + lessonMinutes(l), 0),
    correct,
    total,
    byType: [...types.values()].sort((a, b) => a.correct / a.total - b.correct / b.total),
    scores: done.slice(-SCORES_SHOWN).map((l) => {
      const s = score(l);
      return { id: l.lesson.id ?? l.lesson.day, day: l.lesson.day, title: l.lesson.title, percent: s.total ? Math.round((s.correct / s.total) * 100) : 0 };
    }),
    words: {
      total: cards.length,
      fresh: cards.filter((c) => c.box === 0).length,
      learning: cards.filter((c) => c.box > 0 && c.box < KNOWN_BOX).length,
      known: cards.filter((c) => c.box >= KNOWN_BOX).length,
    },
    levels: tests.map((t) => ({ date: t.date, level: t.level })),
  };
}

export interface NotebookEntry extends WeakPoint {
  /** What the learner got wrong in the lessons where this point was noted, latest first. */
  examples: Focus['examples'];
}

const EXAMPLES_KEPT = 3;

/**
 * The recurring mistakes, most frequent first, each with mistakes from the
 * lessons whose recap noted it.
 */
export function buildNotebook(weakPoints: readonly WeakPoint[], lessons: readonly LessonRecord[]): NotebookEntry[] {
  const latestFirst = [...lessons].filter((l) => l.recap).sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''));
  return [...weakPoints]
    .sort((a, b) => b.count - a.count || b.lastSeen.localeCompare(a.lastSeen))
    .map((point) => {
      const key = normalize(point.label);
      const examples = latestFirst
        .filter((l) => l.recap!.weakPoints.some((w) => normalize(w) === key))
        .flatMap((l) => l.recap!.mistakes)
        .filter((m) => m.given && m.expected)
        .slice(0, EXAMPLES_KEPT)
        .map(({ question, given, expected }) => ({ question, given, expected }));
      return { ...point, examples };
    });
}

export const focusOf = (entry: NotebookEntry): Focus => ({ rule: entry.label, examples: entry.examples });
