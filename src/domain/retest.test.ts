import { describe, expect, it } from 'vitest';
import { finishedRecord, RIGHT, WRONG } from './fixtures';
import { EMPTY_PROFILE, type PlacementResult, type Profile } from './placement';
import { suggestRetest } from './retest';
import type { Answer, Cefr, LessonRecord } from './types';

/** A completed lesson on January `n`, at 9:00. */
function done(n: number, answers: Record<string, Answer>, level: Cefr = 'A2'): LessonRecord {
  const day = `2026-01-${String(n).padStart(2, '0')}`;
  const record = finishedRecord(answers, day);
  return { ...record, lesson: { ...record.lesson, level }, status: 'completed', completedAt: `${day}T09:00:00.000Z` };
}
const tested = (date: string): Profile => ({ ...EMPTY_PROFILE, tests: [{ date, level: 'A2' } as PlacementResult] });
const ONE_SLIP = { ...RIGHT, e3: WRONG.e3! };

describe('retest suggestion', () => {
  it('needs four lessons before concluding', () => {
    expect(suggestRetest([1, 2, 3].map((n) => done(n, RIGHT)), 'A2', EMPTY_PROFILE)).toBeUndefined();
    expect(suggestRetest([1, 2, 3, 4].map((n) => done(n, RIGHT)), 'A2', EMPTY_PROFILE)).toEqual({ direction: 'up', lessons: 4, percent: 100 });
  });

  it('suggests going down when most answers are wrong', () => {
    expect(suggestRetest([1, 2, 3, 4].map((n) => done(n, WRONG)), 'A2', EMPTY_PROFILE)).toEqual({ direction: 'down', lessons: 4, percent: 0 });
  });

  it('stays quiet for ordinary results', () => {
    // 3 right answers out of 4 in each lesson: 75 %.
    expect(suggestRetest([1, 2, 3, 4, 5].map((n) => done(n, ONE_SLIP)), 'A2', EMPTY_PROFILE)).toBeUndefined();
  });

  it('looks at the five most recent lessons only', () => {
    const lessons = [...[1, 2, 3, 4].map((n) => done(n, WRONG)), ...[5, 6, 7, 8, 9].map((n) => done(n, RIGHT))];
    expect(suggestRetest(lessons, 'A2', EMPTY_PROFILE)).toEqual({ direction: 'up', lessons: 5, percent: 100 });
  });

  it('never points above C2 or below A1', () => {
    expect(suggestRetest([1, 2, 3, 4].map((n) => done(n, RIGHT, 'C2')), 'C2', EMPTY_PROFILE)).toBeUndefined();
    expect(suggestRetest([1, 2, 3, 4].map((n) => done(n, WRONG, 'A1')), 'A1', EMPTY_PROFILE)).toBeUndefined();
  });

  it('ignores lessons of another level, unfinished ones and those before the last test', () => {
    const perfect = [1, 2, 3, 4].map((n) => done(n, RIGHT));
    expect(suggestRetest(perfect, 'B1', EMPTY_PROFILE)).toBeUndefined();
    expect(suggestRetest(perfect.map((l) => ({ ...l, status: 'in_progress' as const })), 'A2', EMPTY_PROFILE)).toBeUndefined();
    expect(suggestRetest(perfect, 'A2', tested('2026-01-02T12:00:00.000Z'))).toBeUndefined();
    expect(suggestRetest([...perfect, done(5, RIGHT), done(6, RIGHT)], 'A2', tested('2026-01-02T12:00:00.000Z'))).toMatchObject({ lessons: 4 });
  });

  it('waits for four new lessons once declined', () => {
    const profile = { ...EMPTY_PROFILE, retestDismissedAt: '2026-01-04T10:00:00.000Z' };
    const lessons = [1, 2, 3, 4, 5, 6, 7].map((n) => done(n, RIGHT));
    expect(suggestRetest(lessons, 'A2', profile)).toBeUndefined();
    expect(suggestRetest([...lessons, done(8, RIGHT)], 'A2', profile)).toMatchObject({ direction: 'up', lessons: 4 });
  });
});
