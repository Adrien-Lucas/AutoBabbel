/**
 * The private GitHub repository the app is published from, used as a mailbox:
 * the phone leaves the learner's file there, and picks up the lesson a
 * scheduled job wrote from it. Reached with a token the learner creates.
 */
import { t } from '../i18n';

export interface Remote {
  /** Stores the learner's file. */
  upload(text: string): Promise<void>;
  /** The latest prepared lesson, or nothing when there is none. */
  download(): Promise<unknown>;
  /** Stores a full backup. */
  uploadBackup(text: string): Promise<void>;
  /** The stored backup as text, or nothing when there is none. */
  downloadBackup(): Promise<string | undefined>;
}

export const DOSSIER_PATH = 'data/dossier.json';
export const PREPARED_PATH = 'data/prepared.json';
export const BACKUP_PATH = 'data/backup.json';

export class RemoteError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RemoteError';
  }
}

/** `owner/repo` of a GitHub Pages address such as `owner.github.io/repo/`. */
export function repoFromLocation(location: { hostname: string; pathname: string }): string | undefined {
  const owner = /^([a-z0-9-]+)\.github\.io$/i.exec(location.hostname)?.[1];
  const repo = location.pathname.split('/').filter(Boolean)[0];
  return owner && repo ? `${owner}/${repo}` : undefined;
}

function utf8ToBase64(text: string): string {
  let binary = '';
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function explain(status: number): string {
  if (status === 401) return t('GitHub refuse le jeton : il est faux ou expiré.');
  if (status === 403 || status === 404) return t('Le jeton n’a pas accès au dépôt : il lui faut la permission « Contents » en lecture et écriture sur ce dépôt.');
  return t('GitHub a répondu une erreur ({status}).', { status });
}

export function githubRemote(token: string, repo: string, request: typeof fetch = fetch): Remote {
  const url = (path: string) => `https://api.github.com/repos/${repo}/contents/${path}`;
  const headers = (accept: string) => ({ Authorization: `Bearer ${token}`, Accept: accept, 'X-GitHub-Api-Version': '2022-11-28' });
  const call = async (input: string, init: RequestInit) => {
    try {
      return await request(input, { ...init, cache: 'no-store' });
    } catch {
      throw new RemoteError(t('GitHub est injoignable. Vérifie ta connexion.'));
    }
  };
  const put = async (path: string, text: string, message: string) => {
    // Replacing a file needs the identifier of the version it replaces.
    const current = await call(url(path), { headers: headers('application/vnd.github.object+json') });
    if (!current.ok && current.status !== 404) throw new RemoteError(explain(current.status));
    const sha = current.ok ? ((await current.json()) as { sha?: string }).sha : undefined;
    const response = await call(url(path), {
      method: 'PUT',
      headers: { ...headers('application/vnd.github+json'), 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, content: utf8ToBase64(text), ...(sha ? { sha } : {}) }),
    });
    if (!response.ok) throw new RemoteError(explain(response.status));
  };
  const get = async (path: string) => {
    const response = await call(url(path), { headers: headers('application/vnd.github.raw+json') });
    if (response.status === 404) return undefined;
    if (!response.ok) throw new RemoteError(explain(response.status));
    return response.text();
  };
  return {
    upload: (text) => put(DOSSIER_PATH, text, 'Update the learner file'),
    async download() {
      const text = await get(PREPARED_PATH);
      try {
        return text === undefined ? undefined : JSON.parse(text);
      } catch {
        return undefined;
      }
    },
    uploadBackup: (text) => put(BACKUP_PATH, text, 'Update the backup'),
    downloadBackup: () => get(BACKUP_PATH),
  };
}
