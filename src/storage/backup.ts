import type { Store } from './store';

/** Everything the app stores, except the API key, which never leaves the device. */
export interface Backup {
  app: 'autobabbel';
  version: 1;
  exportedAt: string;
  data: Record<string, unknown>;
}

export class BackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupError';
  }
}

const KNOWN = (key: string) =>
  ['settings', 'summary', 'profile', 'test', 'review'].includes(key) || key.startsWith('lesson:') || key.startsWith('reward:');

const withoutKey = (settings: unknown) => {
  const { apiKey: _omitted, githubToken: _alsoOmitted, keys: _keysOmitted, ...rest } = (settings ?? {}) as Record<string, unknown>;
  return rest;
};

export async function exportBackup(store: Store, now: Date): Promise<Backup> {
  const data: Record<string, unknown> = {};
  for (const key of await store.keys()) {
    if (!KNOWN(key)) continue;
    const value = await store.get<unknown>(key);
    if (value !== undefined) data[key] = key === 'settings' ? withoutKey(value) : value;
  }
  return { app: 'autobabbel', version: 1, exportedAt: now.toISOString(), data };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Reads a backup file. Throws a BackupError with a message in French when it is not one. */
export function parseBackup(text: string): Backup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new BackupError('Ce fichier n’est pas une sauvegarde AutoBabbel.');
  }
  if (!isObject(raw) || raw.app !== 'autobabbel' || !isObject(raw.data)) {
    throw new BackupError('Ce fichier n’est pas une sauvegarde AutoBabbel.');
  }
  if (raw.version !== 1) {
    throw new BackupError('Cette sauvegarde vient d’une version plus récente de l’app. Recharge l’app puis réessaie.');
  }
  const data: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw.data)) {
    if (!KNOWN(key) || !isObject(value)) continue;
    if (key.startsWith('lesson:') && !(isObject(value.lesson) && Array.isArray(value.lesson.exercises) && isObject(value.results))) continue;
    if (key.startsWith('reward:') && typeof value.sv !== 'string') continue;
    data[key] = key === 'settings' ? withoutKey(value) : value;
  }
  return { app: 'autobabbel', version: 1, exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : '', data };
}

export function backupContents(backup: Backup): { lessons: number; rewards: number } {
  const keys = Object.keys(backup.data);
  return {
    lessons: keys.filter((k) => k.startsWith('lesson:')).length,
    rewards: keys.filter((k) => k.startsWith('reward:')).length,
  };
}

/** Replaces the device's data with the backup. The API key and the reminder of this device are kept. */
export async function importBackup(store: Store, backup: Backup): Promise<void> {
  const current = (await store.get<Record<string, unknown>>('settings')) ?? {};
  const apiKey = typeof current.apiKey === 'string' ? current.apiKey : '';
  for (const key of await store.keys()) if (KNOWN(key)) await store.delete(key);
  for (const [key, value] of Object.entries(backup.data)) {
    if (key !== 'settings') await store.set(key, value);
  }
  // The reminder is tied to a device: this one keeps its own, a new one starts without.
  const reminder = current.reminder ?? { enabled: false, hour: 19 };
  const githubToken = typeof current.githubToken === 'string' ? current.githubToken : '';
  await store.set('settings', { ...(backup.data.settings as object | undefined), apiKey, githubToken, reminder });
}
