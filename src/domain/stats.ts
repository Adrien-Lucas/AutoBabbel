import type { Lang } from '../lang/langs';
import type { Skill } from '../lang/skills/types';
import { skillLabel, statusOf, type SkillBook, type SkillStatus } from './skills';
import { t } from '../i18n';
import { counts } from './types';
import type { Focus } from './focus';
import { normalize } from './grading';
import type { PlacementResult } from './placement';
import { credit } from './credit';
import { score } from './progress';
import { KNOWN_LEVEL, type Card } from './review';
import type { Exercise, LessonRecord, WeakPoint } from './types';

type GradedType = Exclude<Exercise['type'], 'note'>;

/** The names of the exercise types in the app's language. A function: the language is known only once the app has started. */
export const typeLabels = (): Record<GradedType, string> => ({
  multiple_choice: t('Choix multiple'),
  fill_blank: t('Phrase à trous'),
  word_order: t('Ordre des mots'),
  matching: t('Paires'),
  dictation: t('Dictée'),
  translation: t('Traduction'),
  error_correction: t('Correction d’erreur'),
  free_writing: t('Texte libre'),
  conversation: t('Conversation'),
  transform: t('Transformation'),
  cloze: t('Texte à trous'),
  gender: t('Genre des noms'),
});

export interface TypeStat {
  type: GradedType;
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
  const labels = typeLabels();
  let correct = 0;
  let total = 0;
  for (const record of done) {
    for (const exercise of record.lesson.exercises) {
      if (exercise.type === 'note') continue;
      const result = record.results[exercise.id];
      if (!result || !counts(result.evaluation.verdict)) continue;
      const stat = types.get(exercise.type) ?? { type: exercise.type, label: labels[exercise.type], correct: 0, total: 0 };
      stat.total += 1;
      total += 1;
      // Each answer for the share of it that is right.
      const share = credit(exercise, result);
      stat.correct += share;
      correct += share;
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
      return { id: l.lesson.id ?? l.lesson.day, day: l.lesson.day, title: l.lesson.title, percent: s.total ? Math.round((s.points / s.total) * 100) : 0 };
    }),
    words: {
      total: cards.length,
      fresh: cards.filter((c) => c.level === 0).length,
      learning: cards.filter((c) => c.level > 0 && c.level < KNOWN_LEVEL).length,
      known: cards.filter((c) => c.level >= KNOWN_LEVEL).length,
    },
    levels: tests.map((test) => ({ date: test.date, level: test.level })),
  };
}

export interface NotebookEntry extends WeakPoint {
  /** What the learner got wrong in the lessons where this point was noted, latest first. */
  examples: Focus['examples'];
  /** The rule of the language this point is, and how far the learner is with it. */
  skill?: string;
  status?: SkillStatus;
}

/** The rules of the language and the learner's record on each, to tie the notebook to them. */
export interface Rules {
  book: SkillBook;
  list: readonly Skill[];
  appLang: Lang;
}

const EXAMPLES_KEPT = 3;

/**
 * The recurring mistakes, most frequent first, each with mistakes from the
 * lessons whose recap noted it.
 */
export function buildNotebook(weakPoints: readonly WeakPoint[], lessons: readonly LessonRecord[], rules?: Rules): NotebookEntry[] {
  const ids = new Map((rules?.list ?? []).map((s) => [normalize(skillLabel(s, rules!.appLang)), s.id]));
  const latestFirst = [...lessons].filter((l) => l.recap).sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''));
  return [...weakPoints]
    .sort((a, b) => b.count - a.count || b.lastSeen.localeCompare(a.lastSeen))
    .map((point) => {
      const key = normalize(point.label);
      const skill = ids.get(key);
      // The learner's own words filed under this rule by the corrections, when there are some.
      const filed = skill
        ? latestFirst
            .flatMap((l) => Object.values(l.results).flatMap((r) => r.evaluation.faults ?? []))
            .filter((f) => f.skill === skill)
            .map((f) => ({ question: f.rule, given: f.quote, expected: f.fix }))
        : [];
      const noted = latestFirst
        .filter((l) => l.recap!.weakPoints.some((w) => normalize(w) === key))
        .flatMap((l) => l.recap!.mistakes)
        .filter((m) => m.given && m.expected)
        .map(({ question, given, expected }) => ({ question, given, expected }));
      const examples = (filed.length > 0 ? filed : noted).slice(0, EXAMPLES_KEPT);
      const record = skill ? rules?.book[skill] : undefined;
      return { ...point, examples, ...(skill ? { skill } : {}), ...(record ? { status: statusOf(record) } : {}) };
    });
}

export const focusOf = (entry: NotebookEntry): Focus => ({ rule: entry.label, examples: entry.examples, ...(entry.skill ? { skill: entry.skill } : {}) });
