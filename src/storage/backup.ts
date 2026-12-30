import { DATA_VERSION, META, SETTINGS, splitKey, upgradeData } from './migrate';
import type { Store } from './store';
import { t } from '../i18n';

/** Everything the app stores, except the API keys, which never leave the device. */
export interface Backup {
  app: 'autobabbel';
  /** Version of the data inside: see `DATA_VERSION`. */
  version: number;
  exportedAt: string;
  data: Record<string, unknown>;
}

export class BackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupError';
  }
}

/** What a backup carries: the settings and the documents of every language learned, but no unfinished generation. */
const KNOWN = (key: string) => key === SETTINGS || (splitKey(key) !== undefined && !key.endsWith('/pending-plan'));

const withoutKey = (settings: unknown) => {
  const { apiKey: _omitted, githubToken: _alsoOmitted, keys: _keysOmitted, ...rest } = (settings ?? {}) as Record<string, unknown>;
  return rest;
};

export async function exportBackup(store: Store, now: Date): Promise<Backup> {
  const data: Record<string, unknown> = {};
  for (const key of await store.keys()) {
    if (!KNOWN(key)) continue;
    const value = await store.get<unknown>(key);
    if (value !== undefined) data[key] = key === SETTINGS ? withoutKey(value) : value;
  }
  return { app: 'autobabbel', version: DATA_VERSION, exportedAt: now.toISOString(), data };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const isLessonKey = (key: string) => splitKey(key)?.doc.startsWith('lesson:') ?? false;
const isRewardKey = (key: string) => splitKey(key)?.doc.startsWith('reward:') ?? false;

/** Reads a backup file, of this version or an older one. Throws a BackupError with a message for the learner when it is not one. */
export function parseBackup(text: string): Backup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new BackupError(t('Ce fichier n’est pas une sauvegarde AutoBabbel.'));
  }
  if (!isObject(raw) || raw.app !== 'autobabbel' || !isObject(raw.data)) {
    throw new BackupError(t('Ce fichier n’est pas une sauvegarde AutoBabbel.'));
  }
  if (typeof raw.version !== 'number' || raw.version < 1) {
    throw new BackupError(t('Ce fichier n’est pas une sauvegarde AutoBabbel.'));
  }
  if (raw.version > DATA_VERSION) {
    throw new BackupError(t('Cette sauvegarde vient d’une version plus récente de l’app. Mets l’app à jour puis réessaie.'));
  }
  const source = raw.version === 1 ? upgradeData(raw.data) : raw.data;
  const data: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(source)) {
    if (!KNOWN(key) || !isObject(value)) continue;
    if (isLessonKey(key) && !(isObject(value.lesson) && Array.isArray(value.lesson.exercises) && isObject(value.results))) continue;
    if (isRewardKey(key) && typeof value.target !== 'string') continue;
    data[key] = key === SETTINGS ? withoutKey(value) : value;
  }
  return { app: 'autobabbel', version: DATA_VERSION, exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : '', data };
}

export function backupContents(backup: Backup): { lessons: number; rewards: number } {
  const keys = Object.keys(backup.data);
  return { lessons: keys.filter(isLessonKey).length, rewards: keys.filter(isRewardKey).length };
}

/** Replaces the device's data with the backup. The API keys and the reminder of this device are kept. */
export async function importBackup(store: Store, backup: Backup): Promise<void> {
  const current = (await store.get<Record<string, unknown>>(SETTINGS)) ?? {};
  const apiKey = typeof current.apiKey === 'string' ? current.apiKey : '';
  for (const key of await store.keys()) if (KNOWN(key) || key.endsWith('/pending-plan')) await store.delete(key);
  for (const [key, value] of Object.entries(backup.data)) {
    if (key !== SETTINGS) await store.set(key, value);
  }
  // The reminder is tied to a device: this one keeps its own, a new one starts without.
  const reminder = current.reminder ?? { enabled: false, hour: 19 };
  const githubToken = typeof current.githubToken === 'string' ? current.githubToken : '';
  const kept = isObject(current.keys) ? { keys: current.keys, provider: current.provider } : {};
  await store.set(SETTINGS, { ...(backup.data[SETTINGS] as object | undefined), ...kept, apiKey, githubToken, reminder });
  await store.set(META, { version: DATA_VERSION });
}
