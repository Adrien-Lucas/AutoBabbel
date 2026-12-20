import { describe, expect, it } from 'vitest';
import {
  addDays, advance, calendar, cleanBreaks, currentStreak, isBreak, isMilestone, missedBetween,
  nextMilestone, NO_STREAK, streakFromHistory, weekday, type Schedule,
} from './streak';

const NONE: Schedule = { breakDays: [], breaks: [] };
const WEEKEND: Schedule = { breakDays: [0, 6], breaks: [] };
// 2026-01-05 is a Monday.
const MON = '2026-01-05';

describe('days', () => {
  it('adds days across months and years', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(weekday(MON)).toBe(1);
  });
  it('knows recurring and one-off breaks', () => {
    expect(isBreak('2026-01-10', WEEKEND)).toBe(true);
    expect(isBreak(MON, WEEKEND)).toBe(false);
    const holiday: Schedule = { breakDays: [], breaks: [{ from: '2026-01-06', to: '2026-01-08' }] };
    expect(isBreak('2026-01-06', holiday)).toBe(true);
    expect(isBreak('2026-01-08', holiday)).toBe(true);
    expect(isBreak('2026-01-09', holiday)).toBe(false);
  });
  it('finds a missed scheduled day between two days', () => {
    expect(missedBetween(MON, '2026-01-06', NONE)).toBe(false);
    expect(missedBetween(MON, '2026-01-07', NONE)).toBe(true);
    expect(missedBetween('2026-01-09', '2026-01-12', WEEKEND)).toBe(false);
    expect(missedBetween('2020-01-01', '2026-01-12', WEEKEND)).toBe(true);
  });
});

describe('streak', () => {
  it('starts at one and grows on consecutive days', () => {
    let s = advance(NO_STREAK, MON, NONE);
    expect(s).toEqual({ count: 1, lastDay: MON, best: 1 });
    s = advance(s, '2026-01-06', NONE);
    expect(s.count).toBe(2);
  });
  it('does not count a second lesson the same day', () => {
    const s = advance(NO_STREAK, MON, NONE);
    expect(advance(s, MON, NONE)).toBe(s);
  });
  it('restarts at one after a missed day and keeps the record', () => {
    const s = streakFromHistory([MON, '2026-01-06', '2026-01-07', '2026-01-09'], NONE);
    expect(s).toEqual({ count: 1, lastDay: '2026-01-09', best: 3 });
  });
  it('skips break days without counting them', () => {
    // Friday, then Monday: the weekend is off.
    const s = streakFromHistory(['2026-01-09', '2026-01-12'], WEEKEND);
    expect(s.count).toBe(2);
  });
  it('treats a lesson on a break day as a bonus', () => {
    const friday = advance(NO_STREAK, '2026-01-09', WEEKEND);
    expect(advance(friday, '2026-01-10', WEEKEND)).toBe(friday);
  });
  it('survives a one-off break', () => {
    const holiday: Schedule = { breakDays: [], breaks: [{ from: '2026-01-06', to: '2026-01-11' }] };
    expect(streakFromHistory([MON, '2026-01-12'], holiday).count).toBe(2);
  });
  it('is still alive today before the lesson, and zero once a day was missed', () => {
    const s = advance(NO_STREAK, MON, NONE);
    expect(currentStreak(s, MON, NONE)).toBe(1);
    expect(currentStreak(s, '2026-01-06', NONE)).toBe(1);
    expect(currentStreak(s, '2026-01-07', NONE)).toBe(0);
    expect(currentStreak(NO_STREAK, MON, NONE)).toBe(0);
  });
  it('never re-judges days already counted when the break days change', () => {
    const s = streakFromHistory(['2026-01-09', '2026-01-12'], WEEKEND);
    // The weekend is no longer off: the past stays counted.
    expect(currentStreak(s, '2026-01-12', NONE)).toBe(2);
    expect(advance(s, '2026-01-13', NONE).count).toBe(3);
  });
});

describe('milestones', () => {
  it('marks the special days', () => {
    expect([1, 6, 7, 8, 30, 100, 365, 400, 450].map(isMilestone)).toEqual([false, false, true, false, true, true, true, true, false]);
    expect(nextMilestone(0)).toBe(7);
    expect(nextMilestone(7)).toBe(14);
    expect(nextMilestone(365)).toBe(400);
  });
});

describe('calendar', () => {
  it('shows five weeks from Monday, ending with the current week', () => {
    const weeks = calendar('2026-01-07', new Set([MON, '2026-01-07', '2025-12-29']), WEEKEND);
    expect(weeks).toHaveLength(5);
    expect(weeks[4]!.map((d) => d.state)).toEqual(['done', 'missed', 'done', 'future', 'future', 'break', 'break']);
    expect(weeks[4]![0]!.day).toBe(MON);
    expect(weeks[0]![0]!.day).toBe('2025-12-08');
    // Before the first lesson nothing is missed.
    expect(weeks[0]![0]!.state).toBe('none');
    expect(weeks[3]!.map((d) => d.state)).toEqual(['done', 'missed', 'missed', 'missed', 'missed', 'break', 'break']);
  });
  it('marks today as still to do', () => {
    expect(calendar(MON, new Set(), NONE)[4]![0]!.state).toBe('today');
  });
});

describe('breaks', () => {
  it('drops past and malformed breaks and sorts the rest', () => {
    expect(
      cleanBreaks(
        [
          { from: '2026-03-01', to: '2026-03-05' },
          { from: '2026-01-01', to: '2026-01-04' },
          { from: '2026-02-05', to: '2026-02-01' },
          { from: 'x', to: 'y' },
          { from: '2026-01-03', to: '2026-01-06' },
        ],
        MON,
      ),
    ).toEqual([
      { from: '2026-01-03', to: '2026-01-06' },
      { from: '2026-03-01', to: '2026-03-05' },
    ]);
  });
});
