import { dictationMatch, gradeText } from './grading';
import { counts, type ExerciseResult, type GradedExercise } from './types';

/**
 * How right an answer is, beyond right or wrong: the share of it that is
 * right, and the name that share goes by. Worked out from the answer itself,
 * so that lessons finished before it existed are read the same way.
 */
export type Grade = 'perfect' | 'near' | 'good' | 'half' | 'weak' | 'wrong';

export interface Parts {
  right: number;
  total: number;
  unit: 'blanks' | 'articles' | 'words' | 'pairs';
}

/** The pieces of an answer made of several, and how many are right. */
export function parts(exercise: GradedExercise, result: ExerciseResult): Parts | undefined {
  const { answer } = result;
  if (exercise.type === 'cloze' && answer.type === 'cloze') {
    const right = exercise.answers.filter((accepted, i) => gradeText(answer.texts[i] ?? '', accepted) !== 'wrong').length;
    return { right, total: exercise.answers.length, unit: 'blanks' };
  }
  if (exercise.type === 'gender' && answer.type === 'gender') {
    return { right: exercise.items.filter((item, i) => answer.picks[i] === item.answer).length, total: exercise.items.length, unit: 'articles' };
  }
  if (exercise.type === 'dictation' && answer.type === 'dictation') {
    const { common, total } = dictationMatch(answer.text, exercise.audio.text);
    return total > 0 ? { right: common, total, unit: 'words' } : undefined;
  }
  if (exercise.type === 'matching' && answer.type === 'matching') {
    const missed = new Set((answer.mistakes as [number, number][]).map(([target]) => target)).size;
    return { right: Math.max(0, exercise.pairs.length - missed), total: exercise.pairs.length, unit: 'pairs' };
  }
  return undefined;
}

const clamp = (n: number) => Math.max(0, Math.min(1, n));

/** The share of an answer that is right, from 0 to 1. Zero for an answer that does not count. */
export function credit(exercise: GradedExercise, result: ExerciseResult | undefined): number {
  if (!result || !counts(result.evaluation.verdict)) return 0;
  const { verdict, quality, scores, faults } = result.evaluation;
  if (verdict === 'correct') return 1;
  if (verdict === 'accent') return 0.9;
  const pieces = parts(exercise, result);
  // Never a full mark for an answer that was not right.
  if (pieces) return Math.min(0.95, pieces.right / pieces.total);
  // Rebuilt at the second attempt.
  if (exercise.type === 'word_order') return verdict === 'partial' ? 0.6 : 0;
  let share: number;
  if (scores) share = (scores.message + scores.grammar + scores.vocabulary) / 15;
  else if (quality !== undefined) share = quality / 100;
  else if (verdict === 'partial') share = faults && faults.length > 0 ? 0.98 - 0.15 * faults.length : 0.6;
  else share = 0;
  // The tutor's verdict frames its own mark: « partial » is neither right nor lost.
  return verdict === 'partial' ? Math.max(0.3, Math.min(0.95, clamp(share))) : Math.min(0.35, clamp(share));
}

export function gradeFor(share: number): Grade {
  if (share >= 1) return 'perfect';
  if (share >= 0.8) return 'near';
  if (share >= 0.6) return 'good';
  if (share >= 0.4) return 'half';
  return share > 0 ? 'weak' : 'wrong';
}

export const gradeOf = (exercise: GradedExercise, result: ExerciseResult | undefined): Grade => gradeFor(credit(exercise, result));

/** Points as shown: to one decimal, so that a near miss never reads as a full mark. */
export const rounded = (points: number): number => Math.round(points * 10) / 10;
