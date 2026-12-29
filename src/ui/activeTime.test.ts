import { describe, expect, it } from 'vitest';
import { finishedRecord, RIGHT } from '../domain/fixtures';
import { lessonMinutes } from '../domain/stats';
import { counts, IDLE_MS } from './activeTime';

describe('lesson clock', () => {
  it('runs only when the lesson is on screen and the learner is there', () => {
    expect(counts(true, 5_000, false)).toBe(true);
    // App in the background or phone locked.
    expect(counts(false, 5_000, false)).toBe(false);
    expect(counts(false, 5_000, true)).toBe(false);
    // A break with the lesson left open.
    expect(counts(true, IDLE_MS + 1, false)).toBe(false);
    // Listening to a recording without touching the screen still counts.
    expect(counts(true, IDLE_MS + 1, true)).toBe(true);
  });

  it('is what the practice time uses, whatever the time between start and end', () => {
    const record = { ...finishedRecord(RIGHT), status: 'completed' as const, startedAt: '2026-01-05T09:00:00.000Z', completedAt: '2026-01-05T11:00:00.000Z' };
    expect(lessonMinutes({ ...record, activeMs: 7 * 60_000 })).toBe(7);
    expect(lessonMinutes({ ...record, activeMs: 0 })).toBe(1);
    // Lessons from before the clock keep the old estimate, capped.
    expect(lessonMinutes(record)).toBeLessThan(120);
  });
});
