import { describeExpected } from './describe';
import { addDays } from './review';
import type { GradedExercise, LessonRecord } from './types';

/**
 * Mistakes brought back. A failed exercise returns two days later as it was,
 * then twice more, five and ten days apart, as a new sentence on the same
 * point. Each success moves it one step on; a new failure brings it back two
 * days later at the same step. After the third success it is closed.
 */
export interface Repair {
  id: string;
  /** The exercise that was failed, without the recording or bulletin it may have had. */
  exercise: GradedExercise;
  /** Day of the first failure. */
  day: string;
  /** Successes so far: 0, 1 or 2. */
  step: number;
  /** Day from which it is brought back. */
  due: string;
}

const GAPS = [2, 5, 10];
const KEPT = 24;
/** At most this many in one lesson: a lesson is not a punishment. */
export const PER_LESSON = 3;
const TYPES: readonly string[] = ['fill_blank', 'word_order', 'cloze', 'transform', 'error_correction', 'translation', 'multiple_choice'];

const failed = (verdict: string): boolean => verdict === 'wrong' || verdict === 'partial';

/** The repairs to bring back today, oldest first. */
export function dueRepairs(repairs: readonly Repair[], today: string, limit = PER_LESSON): Repair[] {
  return repairs.filter((r) => r.due <= today).sort((a, b) => a.due.localeCompare(b.due)).slice(0, limit);
}

/** A repair as an exercise of today's lesson: the failed one again, marked as a repair. */
export function asExercise(repair: Repair): GradedExercise {
  return { ...repair.exercise, id: `r${repair.id}`, repair: repair.id };
}

/** What the writer is told of a repair it should write a new sentence for. */
export function repairBrief(repair: Repair): { id: string; type: string; expected: string; skill?: string } {
  const skill = repair.exercise.skills?.[0];
  return { id: repair.id, type: repair.exercise.type, expected: describeExpected(repair.exercise), ...(skill ? { skill } : {}) };
}

/**
 * The queue after a finished lesson: repairs that were played move on or come
 * back, and what was failed for the first time joins the queue.
 */
export function afterLesson(repairs: readonly Repair[], record: LessonRecord, today: string): Repair[] {
  const queue = new Map(repairs.map((r) => [r.id, r]));
  let next = repairs.reduce((max, r) => Math.max(max, Number.parseInt(r.id, 36) || 0), 0);
  for (const exercise of record.lesson.exercises) {
    if (exercise.type === 'note') continue;
    const verdict = record.results[exercise.id]?.evaluation.verdict;
    if (!verdict || verdict === 'pending' || verdict === 'skipped') continue;
    const played = exercise.repair ? queue.get(exercise.repair) : undefined;
    if (played) {
      if (failed(verdict)) queue.set(played.id, { ...played, due: addDays(today, GAPS[0]!) });
      else if (played.step + 1 >= GAPS.length) queue.delete(played.id);
      else queue.set(played.id, { ...played, step: played.step + 1, due: addDays(today, GAPS[played.step + 1]!) });
      continue;
    }
    // A listening exercise failed is first a matter of ear: it is not replayed as a written one.
    if (exercise.repair || !failed(verdict) || !TYPES.includes(exercise.type) || exercise.audio || exercise.news) continue;
    const id = (++next).toString(36);
    const { repair: _repair, ...kept } = exercise;
    queue.set(id, { id, exercise: kept as GradedExercise, day: today, step: 0, due: addDays(today, GAPS[0]!) });
  }
  // The oldest give way when too many wait.
  return [...queue.values()].sort((a, b) => a.day.localeCompare(b.day)).slice(-KEPT);
}

export function parseRepairs(raw: unknown): Repair[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (r): r is Repair =>
      typeof r === 'object' && r !== null && typeof r.id === 'string' && typeof r.due === 'string' && typeof r.day === 'string' && typeof r.step === 'number' && typeof r.exercise === 'object' && r.exercise !== null,
  );
}
