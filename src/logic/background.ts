import { dayKey } from '../domain/day';
import { isBreak } from '../domain/streak';
import { generateToday, type Deps } from './session';
import { withGenerationLock } from './lock';

/**
 * `ready`: a lesson is there to start. `waiting`: none could be written, the
 * reminder alone is due. `none`: nothing to say today.
 */
export type BackgroundResult = 'ready' | 'waiting' | 'none';

/**
 * What the phone does at the reminder hour, app closed: writes today's lesson
 * if there is none, and says whether a reminder is due.
 */
export async function prepareInBackground(deps: Deps): Promise<BackgroundResult> {
  const settings = await deps.repo.loadSettings();
  const day = dayKey(deps.now());
  if (!settings.reminder.enabled || isBreak(day, settings)) return 'none';
  const today = (await deps.repo.listLessons()).filter((l) => l.lesson.day === day);
  if (today.some((l) => l.status === 'completed')) return 'none';
  if (today.length > 0) return 'ready';
  // Without a key there is only the demo, which is instant when the app opens.
  if (!settings.apiKey.trim()) return 'waiting';
  return withGenerationLock<BackgroundResult>(
    async () => {
      try {
        await generateToday(deps);
        return 'ready';
      } catch {
        return 'waiting';
      }
    },
    // The app is open and writing a lesson right now: no reminder needed.
    () => 'none',
  );
}
