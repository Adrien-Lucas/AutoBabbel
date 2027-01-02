import { describeExpected, describeGiven } from './describe';
import { addDays } from './review';
import type { GradedExercise, LessonRecord } from './types';

/**
 * Mistakes brought back. A failed exercise returns two days later, then five
 * and ten days after each success, each time as a new sentence on the same
 * point, with a reminder of the rule and of what the learner had answered.
 * Each success moves it one step on; after the third it is closed. Failed
 * again twice in a row, it is no longer replayed: the tutor is told, and
 * builds a lesson around the rule. It then comes back once more.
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
  /** What the learner answered the last time it was failed. */
  given?: string;
  /** The rule behind the right answer, in a sentence or two. */
  rule?: string;
  /** Times it was brought back and failed again, in a row. */
  fails?: number;
}

/** What a repair shows before its exercise. */
export interface Recall {
  day: string;
  given?: string;
  /** Absent when the exercise is the failed one itself: it would be its answer. */
  expected?: string;
  rule?: string;
}

const GAPS = [2, 5, 10];
const KEPT = 24;
/** At most this many in one lesson: a lesson is not a punishment. */
export const PER_LESSON = 3;
/** Failed again this many times in a row, a repair goes to the tutor. */
export const STUCK_AFTER = 2;
/** Days before a repair handed to the tutor is checked again. */
const AFTER_LESSON = 4;
const TYPES: readonly string[] = ['fill_blank', 'word_order', 'cloze', 'transform', 'error_correction', 'translation', 'multiple_choice'];

const failed = (verdict: string): boolean => verdict === 'wrong' || verdict === 'partial';
export const isStuck = (repair: Repair): boolean => (repair.fails ?? 0) >= STUCK_AFTER;

/** The repairs to bring back today, oldest first. Those handed to the tutor are not replayed. */
export function dueRepairs(repairs: readonly Repair[], today: string, limit = PER_LESSON): Repair[] {
  return repairs.filter((r) => r.due <= today && !isStuck(r)).sort((a, b) => a.due.localeCompare(b.due)).slice(0, limit);
}

export function recallOf(repair: Repair, same: boolean): Recall {
  return {
    day: repair.day,
    ...(repair.given ? { given: repair.given } : {}),
    ...(same ? {} : { expected: describeExpected(repair.exercise) }),
    ...(repair.rule ? { rule: repair.rule } : {}),
  };
}

/** A repair as an exercise of today's lesson: the failed one again, when no new sentence was written for it. */
export function asExercise(repair: Repair): GradedExercise {
  return { ...repair.exercise, id: `r${repair.id}`, repair: repair.id, recall: recallOf(repair, true) };
}

/** What the writer is told of a repair it should write a new sentence for. */
export function repairBrief(repair: Repair): { id: string; type: string; expected: string; given?: string; skill?: string } {
  const skill = repair.exercise.skills?.[0];
  return { id: repair.id, type: repair.exercise.type, expected: describeExpected(repair.exercise), ...(repair.given ? { given: repair.given } : {}), ...(skill ? { skill } : {}) };
}

/** What the tutor is told of a mistake that replaying did not cure. */
export function stuckBrief(repair: Repair): { skill?: string; expected: string; given?: string; rule?: string; failedTimes: number } {
  const skill = repair.exercise.skills?.[0];
  return { ...(skill ? { skill } : {}), expected: describeExpected(repair.exercise), ...(repair.given ? { given: repair.given } : {}), ...(repair.rule ? { rule: repair.rule } : {}), failedTimes: (repair.fails ?? 0) + 1 };
}

/** Why the right answer is right, from what the lesson holds. */
function ruleOf(exercise: GradedExercise, record: LessonRecord): string | undefined {
  const own = (exercise as { explanation?: string }).explanation?.trim();
  const fault = record.results[exercise.id]?.evaluation.faults?.[0]?.rule;
  const told = record.recap?.mistakes.find((m) => m.exerciseId === exercise.id)?.explanation;
  return (own || fault || told || '').slice(0, 400) || undefined;
}

/**
 * The queue after a finished lesson: repairs that were played move on or come
 * back, and what was failed for the first time joins the queue.
 */
export function afterLesson(repairs: readonly Repair[], record: LessonRecord, today: string): Repair[] {
  // Those the tutor was told about before this lesson have had their lesson: they are checked again later.
  const queue = new Map(repairs.map((r) => [r.id, isStuck(r) ? { ...r, fails: 0, step: 0, due: addDays(today, AFTER_LESSON) } : r]));
  let next = repairs.reduce((max, r) => Math.max(max, Number.parseInt(r.id, 36) || 0), 0);
  for (const exercise of record.lesson.exercises) {
    if (exercise.type === 'note') continue;
    const result = record.results[exercise.id];
    const verdict = result?.evaluation.verdict;
    if (!result || !verdict || verdict === 'pending' || verdict === 'skipped') continue;
    const played = exercise.repair ? queue.get(exercise.repair) : undefined;
    if (played) {
      if (failed(verdict)) queue.set(played.id, { ...played, due: addDays(today, GAPS[0]!), fails: (played.fails ?? 0) + 1, given: describeGiven(exercise, result.answer).slice(0, 300) || played.given, rule: played.rule ?? ruleOf(exercise, record) });
      else if (played.step + 1 >= GAPS.length) queue.delete(played.id);
      else queue.set(played.id, { ...played, step: played.step + 1, fails: 0, due: addDays(today, GAPS[played.step + 1]!) });
      continue;
    }
    // A listening exercise failed is first a matter of ear: it is not replayed as a written one.
    if (exercise.repair || !failed(verdict) || !TYPES.includes(exercise.type) || exercise.audio || exercise.news) continue;
    const id = (++next).toString(36);
    const { repair: _repair, recall: _recall, ...kept } = exercise;
    const given = describeGiven(exercise, result.answer).slice(0, 300);
    const rule = ruleOf(exercise, record);
    queue.set(id, { id, exercise: kept as GradedExercise, day: today, step: 0, due: addDays(today, GAPS[0]!), ...(given ? { given } : {}), ...(rule ? { rule } : {}) });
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
