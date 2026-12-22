import { exportBackup, type Backup } from './backup';
import type { Store } from './store';

/** Lessons kept in the copy sent away: what the tutor reads before writing. */
const RECENT_LESSONS = 8;

/**
 * The learner's file as the lesson writer needs it: everything in a backup,
 * with only the most recent lessons. Like a backup, it holds neither the API
 * key nor the GitHub token.
 */
export async function buildDossier(store: Store, now: Date): Promise<Backup> {
  const backup = await exportBackup(store, now);
  const lessons = Object.keys(backup.data)
    .filter((k) => k.startsWith('lesson:'))
    .sort();
  const dropped = new Set(lessons.slice(0, Math.max(0, lessons.length - RECENT_LESSONS)));
  const data: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(backup.data)) {
    if (!dropped.has(key) && !key.startsWith('reward:')) data[key] = value;
  }
  return { ...backup, data };
}

/** What identifies the content of a file, whatever the time it was made. */
export const dossierFingerprint = (dossier: Backup): string => JSON.stringify(dossier.data);
