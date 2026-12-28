import { dayKey } from './day';
import type { Settings } from './types';

/** How far ahead reminders are planned. They are planned again each time the app is opened. */
export const REMINDER_DAYS = 30;

/**
 * The moments a reminder is due in the coming days: at the chosen hour, not on
 * a day off, not today if the lesson is done or the hour has passed.
 */
export function reminderDates(settings: Pick<Settings, 'reminder' | 'breakDays' | 'breaks'>, now: Date, doneToday: boolean, minute = 0, days = REMINDER_DAYS): Date[] {
  if (!settings.reminder.enabled) return [];
  const dates: Date[] = [];
  for (let i = 0; i < days; i++) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, settings.reminder.hour, minute, 0, 0);
    const key = dayKey(at);
    if (at.getTime() <= now.getTime() || (i === 0 && doneToday)) continue;
    if (settings.breakDays.includes(at.getDay())) continue;
    if (settings.breaks.some((b) => b.from <= key && key <= b.to)) continue;
    dates.push(at);
  }
  return dates;
}
