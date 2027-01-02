import { describe, expect, it } from 'vitest';
import { finishedRecord, makeLesson, RIGHT, WRONG } from './fixtures';
import {
  advance,
  canAdvance,
  currentExercise,
  isFinished,
  isLastExercise,
  newRecord,
  progress,
  score,
  submitAnswer,
} from './progress';

describe('lesson progress', () => {
  it('starts on the first exercise with nothing answered', () => {
    const record = newRecord(makeLesson());
    expect(record.status).toBe('in_progress');
    expect(currentExercise(record)?.id).toBe('e1');
    expect(progress(record)).toBe(0);
    expect(score(record)).toMatchObject({ correct: 0, total: 4 });
  });

  it('a note can be passed without an answer', () => {
    const record = newRecord(makeLesson());
    expect(canAdvance(record)).toBe(true);
    expect(advance(record).position).toBe(1);
  });

  it('a graded exercise blocks until answered', () => {
    const record = advance(newRecord(makeLesson()));
    expect(canAdvance(record)).toBe(false);
    expect(advance(record)).toBe(record);
    const answered = submitAnswer(record, RIGHT.e2!);
    expect(answered.results.e2?.evaluation.correct).toBe(true);
    expect(canAdvance(answered)).toBe(true);
    expect(advance(answered).position).toBe(2);
  });

  it('an answer cannot be changed once graded', () => {
    const record = submitAnswer(advance(newRecord(makeLesson())), WRONG.e2!);
    expect(submitAnswer(record, RIGHT.e2!)).toBe(record);
    expect(record.results.e2?.evaluation.correct).toBe(false);
  });

  it('ignores an answer given on a note', () => {
    const record = newRecord(makeLesson());
    expect(submitAnswer(record, RIGHT.e2!)).toBe(record);
  });

  it('does not mutate the previous record', () => {
    const before = advance(newRecord(makeLesson()));
    const snapshot = structuredClone(before);
    submitAnswer(before, RIGHT.e2!);
    advance(before);
    expect(before).toEqual(snapshot);
  });

  it('progress grows with each step and reaches 1 when completed', () => {
    let record = newRecord(makeLesson());
    const seen = [progress(record)];
    record = advance(record);
    for (const id of ['e2', 'e3', 'e4', 'e5']) {
      record = submitAnswer(record, RIGHT[id]!);
      seen.push(progress(record));
      record = advance(record);
    }
    expect(seen).toEqual([0, 0.4, 0.6, 0.8, 1]);
    expect(progress({ ...record, status: 'completed' })).toBe(1);
  });

  it('is finished only when the last exercise is answered', () => {
    let record = finishedRecord();
    expect(isLastExercise(record)).toBe(true);
    expect(isFinished(record)).toBe(true);
    expect(advance(record)).toBe(record);
    record = { ...record, results: { ...record.results } };
    delete record.results.e5;
    expect(isFinished(record)).toBe(false);
  });

  it('counts the score over graded exercises only', () => {
    expect(score(finishedRecord(RIGHT))).toMatchObject({ correct: 4, total: 4 });
    expect(score(finishedRecord(WRONG))).toMatchObject({ correct: 0, total: 4 });
    expect(score(finishedRecord({ ...RIGHT, e3: WRONG.e3! }))).toMatchObject({ correct: 3, total: 4 });
  });
});
