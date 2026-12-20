import { dayKey } from './day';

/** A one-off break, both ends included, as `YYYY-MM-DD`. */
export interface BreakRange {
  from: string;
  to: string;
}

export interface Schedule {
  /** Weekdays off, 0 = Sunday … 6 = Saturday. */
  breakDays: number[];
  breaks: BreakRange[];
}

/**
 * Running state of the streak, updated when a lesson is completed. Days already
 * counted are never re-judged, so changing the break days later cannot rewrite them.
 */
export interface StreakState {
  count: number;
  /** Last scheduled day with a completed lesson. Empty: none yet. */
  lastDay: string;
  best: number;
}

export const NO_STREAK: StreakState = { count: 0, lastDay: '', best: 0 };

function toDate(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

export function addDays(day: string, n: number): string {
  const date = toDate(day);
  date.setDate(date.getDate() + n);
  return dayKey(date);
}

export function weekday(day: string): number {
  return toDate(day).getDay();
}

export function isBreak(day: string, schedule: Schedule): boolean {
  return schedule.breakDays.includes(weekday(day)) || schedule.breaks.some((b) => b.from <= day && day <= b.to);
}

/** True when a scheduled day lies strictly between the two days. */
export function missedBetween(after: string, before: string, schedule: Schedule): boolean {
  let day = addDays(after, 1);
  for (let i = 0; day < before; i++, day = addDays(day, 1)) {
    if (i > 800 || !isBreak(day, schedule)) return true;
  }
  return false;
}

/** The state after a lesson is completed on `day`. A lesson on a break day is a bonus and changes nothing. */
export function advance(state: StreakState, day: string, schedule: Schedule): StreakState {
  if (isBreak(day, schedule) || state.lastDay >= day) return state;
  const kept = state.lastDay !== '' && !missedBetween(state.lastDay, day, schedule);
  const count = kept ? state.count + 1 : 1;
  return { count, lastDay: day, best: Math.max(state.best, count) };
}

/** Rebuilds the state from the days with a completed lesson, for data older than the streak. */
export function streakFromHistory(days: string[], schedule: Schedule): StreakState {
  return [...new Set(days)].sort().reduce((state, day) => advance(state, day, schedule), NO_STREAK);
}

/** The streak as of `today`: zero once a scheduled day has been missed. */
export function currentStreak(state: StreakState, today: string, schedule: Schedule): number {
  if (!state.lastDay) return 0;
  if (state.lastDay >= today) return state.count;
  return missedBetween(state.lastDay, today, schedule) ? 0 : state.count;
}

export const MILESTONES = [7, 14, 30, 50, 100, 200, 365];

export function isMilestone(streak: number): boolean {
  return MILESTONES.includes(streak) || (streak > 365 && streak % 100 === 0);
}

export function nextMilestone(streak: number): number {
  return MILESTONES.find((m) => m > streak) ?? (Math.floor(streak / 100) + 1) * 100;
}

export type DayState = 'done' | 'break' | 'missed' | 'today' | 'future' | 'none';

export interface CalendarDay {
  day: string;
  state: DayState;
}

/** The last weeks, Monday first, ending with the week of `today`. */
export function calendar(today: string, done: ReadonlySet<string>, schedule: Schedule, weeks = 5): CalendarDay[][] {
  const first = [...done].sort()[0];
  const monday = addDays(today, -((weekday(today) + 6) % 7));
  const rows: CalendarDay[][] = [];
  for (let w = weeks - 1; w >= 0; w--) {
    const row: CalendarDay[] = [];
    for (let d = 0; d < 7; d++) {
      const day = addDays(monday, d - 7 * w);
      let state: DayState;
      if (done.has(day)) state = 'done';
      else if (day > today) state = isBreak(day, schedule) ? 'break' : 'future';
      else if (isBreak(day, schedule)) state = 'break';
      else if (day === today) state = 'today';
      else state = first !== undefined && day > first ? 'missed' : 'none';
      row.push({ day, state });
    }
    rows.push(row);
  }
  return rows;
}

/** Drops breaks that are over and malformed ones; keeps the list sorted. */
export function cleanBreaks(breaks: BreakRange[], today: string): BreakRange[] {
  return breaks
    .filter((b) => /^\d{4}-\d{2}-\d{2}$/.test(b.from) && /^\d{4}-\d{2}-\d{2}$/.test(b.to) && b.from <= b.to && b.to >= today)
    .sort((a, b) => a.from.localeCompare(b.from));
}
