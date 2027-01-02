import { counts } from './types';
import { credit, rounded } from './credit';
import { gradeLocally } from './grading';
import type { Answer, Evaluation, Exercise, GradedExercise, Lesson, LessonRecord } from './types';

export function newRecord(lesson: Lesson): LessonRecord {
  return { lesson, position: 0, results: {}, status: 'in_progress' };
}

export function currentExercise(record: LessonRecord): Exercise | undefined {
  return record.lesson.exercises[record.position];
}

export function gradedExercises(lesson: Lesson): GradedExercise[] {
  return lesson.exercises.filter((e): e is GradedExercise => e.type !== 'note');
}

/** Stores the graded answer to the current exercise. A graded exercise cannot be re-answered. */
export function recordResult(record: LessonRecord, answer: Answer, evaluation: Evaluation): LessonRecord {
  const exercise = currentExercise(record);
  if (!exercise || exercise.type === 'note') return record;
  if (record.status !== 'in_progress' || record.results[exercise.id]) return record;
  return { ...record, results: { ...record.results, [exercise.id]: { answer, evaluation } } };
}

/** Grades on the device and stores the answer. Does nothing when the answer needs the AI. */
export function submitAnswer(record: LessonRecord, answer: Answer): LessonRecord {
  const exercise = currentExercise(record);
  if (!exercise || exercise.type === 'note') return record;
  const evaluation = gradeLocally(exercise, answer);
  return evaluation ? recordResult(record, answer, evaluation) : record;
}

/** True when the current exercise is a note or has been answered. */
export function canAdvance(record: LessonRecord): boolean {
  const exercise = currentExercise(record);
  if (!exercise) return false;
  return exercise.type === 'note' || record.results[exercise.id] !== undefined;
}

export function isLastExercise(record: LessonRecord): boolean {
  return record.position >= record.lesson.exercises.length - 1;
}

export function advance(record: LessonRecord): LessonRecord {
  if (!canAdvance(record) || isLastExercise(record)) return record;
  return { ...record, position: record.position + 1 };
}

/** All exercises seen and answered: the recap can be built. */
export function isFinished(record: LessonRecord): boolean {
  return isLastExercise(record) && canAdvance(record);
}

export interface Score {
  /** Answers with nothing wrong. */
  correct: number;
  total: number;
  /** Every answer for the share of it that is right: three blanks out of four count 0.75. */
  points: number;
}

export function score(record: LessonRecord): Score {
  // Answers left uncorrected (AI unreachable) count neither for nor against.
  const graded = gradedExercises(record.lesson).filter(
    (e) => counts(record.results[e.id]?.evaluation.verdict),
  );
  const correct = graded.filter((e) => record.results[e.id]?.evaluation.correct).length;
  return { correct, total: graded.length, points: rounded(graded.reduce((sum, e) => sum + credit(e, record.results[e.id]), 0)) };
}

/** Share of the lesson already done, between 0 and 1. */
export function progress(record: LessonRecord): number {
  const total = record.lesson.exercises.length;
  if (total === 0) return 0;
  if (record.status === 'completed') return 1;
  return (record.position + (canAdvance(record) && currentExercise(record)?.type !== 'note' ? 1 : 0)) / total;
}
