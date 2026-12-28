import { describe, expect, it } from 'vitest';
import { reminderDates } from './schedule';

const base = { reminder: { enabled: true, hour: 7 }, breakDays: [] as number[], breaks: [] as { from: string; to: string }[] };
// Monday 4 January 2027.
const at = (hour: number) => new Date(2027, 0, 4, hour, 0, 0);
const days = (dates: Date[]) => dates.map((d) => `${d.getDate()}@${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`);

describe('local reminders', () => {
  it('are planned at the chosen hour, today included while it is still to come', () => {
    expect(days(reminderDates(base, at(6), false, 0, 3))).toEqual(['4@7:00', '5@7:00', '6@7:00']);
    expect(days(reminderDates(base, at(8), false, 0, 3))).toEqual(['5@7:00', '6@7:00']);
    expect(days(reminderDates(base, at(6), false, 30, 2))).toEqual(['4@7:30', '5@7:30']);
  });

  it('skip today once the lesson is done', () => {
    expect(days(reminderDates(base, at(6), true, 0, 3))).toEqual(['5@7:00', '6@7:00']);
  });

  it('skip weekdays off and declared breaks', () => {
    expect(days(reminderDates({ ...base, breakDays: [2] }, at(6), false, 0, 3))).toEqual(['4@7:00', '6@7:00']);
    expect(days(reminderDates({ ...base, breaks: [{ from: '2027-01-05', to: '2027-01-06' }] }, at(6), false, 0, 4))).toEqual(['4@7:00', '7@7:00']);
  });

  it('are none when the reminder is off', () => {
    expect(reminderDates({ ...base, reminder: { enabled: false, hour: 7 } }, at(6), false)).toEqual([]);
  });
});
