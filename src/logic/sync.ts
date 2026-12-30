import { BackupError, parseBackup, type Backup } from '../storage/backup';
import { dayKey } from '../domain/day';
import { dossierFingerprint } from '../storage/dossier';
import { adoptPrepared, parsePrepared } from './prepare';
import type { Deps } from './session';
import { t } from '../i18n';

const SENT = 'autobabbel:dossier-sent';
const SEEN = 'autobabbel:prepared-seen';
const STATUS = 'autobabbel:sync-status';
const BACKED_UP = 'autobabbel:backup-sent';

export interface SyncStatus {
  at: string;
  ok: boolean;
  message: string;
}

const read = (key: string): string => {
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
};
const write = (key: string, value: string): void => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage unavailable: the file is simply sent again next time.
  }
};

export function syncStatus(): SyncStatus | undefined {
  try {
    const raw: unknown = JSON.parse(read(STATUS) || 'null');
    return raw && typeof raw === 'object' ? (raw as SyncStatus) : undefined;
  } catch {
    return undefined;
  }
}

const report = (deps: Deps, ok: boolean, message: string) => write(STATUS, JSON.stringify({ at: deps.now().toISOString(), ok, message }));

/** Small, stable mark of a text, to tell whether the file changed since it was last sent. */
function mark(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return `${text.length}:${h}`;
}

/**
 * Sends the learner's file to the repository when it changed since the last
 * time. Never throws: the lesson of the day does not depend on it.
 */
export async function sendDossier(deps: Deps, force = false): Promise<boolean> {
  const remote = deps.remote?.(await deps.repo.loadSettings());
  if (!remote) return false;
  try {
    const dossier = await deps.repo.buildDossier(deps.now());
    const fingerprint = mark(dossierFingerprint(dossier));
    if (!force && read(SENT) === fingerprint) return false;
    await remote.upload(JSON.stringify(dossier));
    write(SENT, fingerprint);
    report(deps, true, t('Dossier envoyé.'));
    return true;
  } catch (error) {
    report(deps, false, error instanceof Error && error.name === 'RemoteError' ? error.message : t('L’envoi du dossier a échoué.'));
    return false;
  }
}

/**
 * Looks for a lesson prepared for today and takes it in. Returns true when a
 * lesson was added. Never throws.
 */
export async function fetchPrepared(deps: Deps): Promise<boolean> {
  const remote = deps.remote?.(await deps.repo.loadSettings());
  if (!remote) return false;
  try {
    const prepared = parsePrepared(await remote.download());
    if (!prepared) return false;
    const taken = await adoptPrepared(deps.repo, prepared, dayKey(deps.now()), { get: () => read(SEEN), set: (id) => write(SEEN, id) });
    if (taken) deps.warm?.(prepared.record.lesson.exercises.flatMap((e) => ('audio' in e && e.audio ? [e.audio.id] : [])));
    return taken;
  } catch (error) {
    report(deps, false, error instanceof Error && error.name === 'RemoteError' ? error.message : t('La leçon préparée n’a pas pu être lue.'));
    return false;
  }
}

/** The day of the last backup stored in the repository, if any. */
export function lastRemoteBackup(): string | undefined {
  return read(BACKED_UP).split('|')[0] || undefined;
}

/**
 * Stores a full backup in the repository: at most once a day, and only when
 * something changed. `force` skips both conditions. Never throws.
 */
export async function sendBackup(deps: Deps, force = false): Promise<boolean> {
  const remote = deps.remote?.(await deps.repo.loadSettings());
  if (!remote) return false;
  try {
    const today = dayKey(deps.now());
    const backup = await deps.repo.exportBackup(deps.now());
    const fingerprint = mark(JSON.stringify(backup.data));
    const [day, sent] = read(BACKED_UP).split('|');
    if (!force && (day === today || sent === fingerprint)) return false;
    await remote.uploadBackup(JSON.stringify(backup));
    write(BACKED_UP, `${today}|${fingerprint}`);
    return true;
  } catch {
    // The next opening of the app tries again.
    return false;
  }
}

/** The backup stored in the repository. Throws a message for the learner when there is none or it cannot be read. */
export async function fetchBackup(deps: Deps): Promise<Backup> {
  const remote = deps.remote?.(await deps.repo.loadSettings());
  if (!remote) throw new BackupError(t('Ajoute d’abord ton jeton GitHub ci-dessus.'));
  let text: string | undefined;
  try {
    text = await remote.downloadBackup();
  } catch (error) {
    throw new BackupError(error instanceof Error && error.name === 'RemoteError' ? error.message : t('La sauvegarde n’a pas pu être lue.'));
  }
  if (text === undefined) throw new BackupError(t('Aucune sauvegarde sur GitHub pour l’instant.'));
  return parseBackup(text);
}
