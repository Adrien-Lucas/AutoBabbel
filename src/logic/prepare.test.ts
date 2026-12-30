import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DemoProvider } from '../ai/demo';
import { dayKey } from '../domain/day';
import { makeLesson } from '../domain/fixtures';
import { newRecord } from '../domain/progress';
import { DEFAULT_SETTINGS } from '../domain/types';
import { exportBackup } from '../storage/backup';
import { buildDossier } from '../storage/dossier';
import { Repo } from '../storage/repo';
import { MemoryStore } from '../storage/store';
import { adoptPrepared, parsePrepared, prepareLesson, type Prepared } from './prepare';
import { DOSSIER_PATH, githubRemote, PREPARED_PATH, repoFromLocation, type Remote } from './remote';
import type { Deps } from './session';
import { fetchBackup, fetchPrepared, lastRemoteBackup, sendBackup, sendDossier, syncStatus } from './sync';

const NOW = new Date(2026, 11, 22, 8, 30);
const TODAY = dayKey(NOW);

async function phone(settings = {}) {
  const store = new MemoryStore();
  const repo = new Repo(store);
  await repo.saveSettings({ ...DEFAULT_SETTINGS, apiKey: 'sk-secret', githubToken: 'github_pat_secret', ...settings });
  return { store, repo };
}

async function prepared(store: MemoryStore, now = NOW): Promise<Prepared> {
  const result = await prepareLesson(await buildDossier(store, now), { provider: new DemoProvider(), now: () => now });
  if (!('prepared' in result)) throw new Error('nothing prepared');
  return result.prepared;
}

beforeEach(() => localStorage.clear());

describe('the learner file sent away', () => {
  it('holds neither the API key nor the GitHub token, and only recent lessons', async () => {
    const { store, repo } = await phone();
    for (let d = 1; d <= 12; d++) {
      const day = `2026-12-${String(d).padStart(2, '0')}`;
      await repo.saveLesson({ ...newRecord({ ...makeLesson(), id: `${day}-1`, day }), status: 'completed' });
    }
    await store.set('sv/reward:2026-12-01', { day: '2026-12-01' });
    const dossier = await buildDossier(store, NOW);
    const text = JSON.stringify(dossier);
    expect(text).not.toContain('sk-secret');
    expect(text).not.toContain('github_pat_secret');
    const keys = Object.keys(dossier.data);
    expect(keys.filter((k) => k.includes('/lesson:'))).toHaveLength(8);
    expect(keys).toContain('sv/lesson:2026-12-12-1');
    expect(keys).not.toContain('sv/lesson:2026-12-04-1');
    expect(keys.some((k) => k.includes('/reward:'))).toBe(false);
    // A full backup leaves the token out too.
    expect(JSON.stringify(await exportBackup(store, NOW))).not.toContain('github_pat_secret');
  });

  it('keeps the token of this device when a backup is restored', async () => {
    const { store, repo } = await phone();
    const backup = await exportBackup(store, NOW);
    await repo.importBackup(backup);
    expect((await repo.loadSettings()).githubToken).toBe('github_pat_secret');
  });
});

describe('preparing a lesson ahead', () => {
  it('writes today’s lesson from the file, ready to play', async () => {
    const { store } = await phone();
    const p = await prepared(store);
    expect(p.day).toBe(TODAY);
    expect(p.record.status).toBe('in_progress');
    expect(p.record.lesson.exercises.length).toBeGreaterThan(3);
    expect(parsePrepared(JSON.parse(JSON.stringify(p)))).toEqual(p);
  });

  it('writes nothing on a day off or when today already has a lesson', async () => {
    const off = await phone({ breakDays: [NOW.getDay()] });
    expect(await prepareLesson(await buildDossier(off.store, NOW), { provider: new DemoProvider(), now: () => NOW })).toEqual({ skipped: 'break' });
    const busy = await phone();
    await busy.repo.saveLesson(newRecord({ ...makeLesson(), id: `${TODAY}-1`, day: TODAY }));
    expect(await prepareLesson(await buildDossier(busy.store, NOW), { provider: new DemoProvider(), now: () => NOW })).toEqual({ skipped: 'lesson-today' });
  });

  it('rejects anything that is not a playable lesson', () => {
    expect(parsePrepared(undefined)).toBeUndefined();
    expect(parsePrepared({ v: 1, day: TODAY, createdAt: 'x', record: { lesson: { day: '2020-01-01', exercises: [{}] }, results: {}, status: 'in_progress' } })).toBeUndefined();
    expect(parsePrepared({ v: 1, day: TODAY, createdAt: 'x', record: { lesson: { day: TODAY, exercises: [] }, results: {}, status: 'in_progress' } })).toBeUndefined();
  });
});

describe('taking a prepared lesson into the app', () => {
  const memory = () => {
    let seen = '';
    return { get: () => seen, set: (id: string) => void (seen = id) };
  };

  it('takes it once, for today only, and keeps the tutor’s notes', async () => {
    const { store, repo } = await phone();
    const p = { ...(await prepared(store)), notebook: 'Confond en/ett.' };
    const seen = memory();
    expect(await adoptPrepared(repo, { ...p, day: '2026-12-21' }, TODAY, seen)).toBe(false);
    expect(await adoptPrepared(repo, p, TODAY, seen)).toBe(true);
    expect((await repo.loadLesson(TODAY))?.lesson.id).toBe(p.record.lesson.id);
    expect((await repo.loadSummary()).notebook).toBe('Confond en/ett.');
    // Dropped by the learner: the same prepared lesson does not come back.
    await repo.deleteLesson(p.record);
    expect(await adoptPrepared(repo, p, TODAY, seen)).toBe(false);
  });

  it('never replaces a lesson already there today', async () => {
    const { store, repo } = await phone();
    const p = await prepared(store);
    await repo.saveLesson({ ...newRecord({ ...makeLesson(), id: `${TODAY}-1`, day: TODAY }), status: 'completed' });
    expect(await adoptPrepared(repo, p, TODAY, memory())).toBe(false);
    expect(await repo.listLessons()).toHaveLength(1);
  });
});

describe('the mailbox on GitHub', () => {
  it('finds the repository from the address of the app', () => {
    expect(repoFromLocation({ hostname: 'someone.github.io', pathname: '/AutoBabbel/' })).toBe('someone/AutoBabbel');
    expect(repoFromLocation({ hostname: 'localhost', pathname: '/' })).toBeUndefined();
    expect(repoFromLocation({ hostname: 'someone.github.io', pathname: '/' })).toBeUndefined();
  });

  it('replaces the file with its previous version’s identifier, accents intact', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const request = vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return init.method === 'PUT' ? new Response('{}', { status: 200 }) : new Response(JSON.stringify({ sha: 'abc' }), { status: 200 });
    }) as unknown as typeof fetch;
    await githubRemote('tok', 'someone/AutoBabbel', request).upload('{"mot":"smörgås"}');
    expect(calls[0]!.url).toBe(`https://api.github.com/repos/someone/AutoBabbel/contents/${DOSSIER_PATH}`);
    expect((calls[1]!.init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
    const body = JSON.parse(calls[1]!.init.body as string);
    expect(body.sha).toBe('abc');
    expect(new TextDecoder().decode(Uint8Array.from(atob(body.content), (c) => c.charCodeAt(0)))).toBe('{"mot":"smörgås"}');
  });

  it('creates the file the first time and explains a refused token', async () => {
    const first = vi.fn(async (_url: string, init: RequestInit) => new Response('{}', { status: init.method === 'PUT' ? 201 : 404 })) as unknown as typeof fetch;
    await expect(githubRemote('tok', 'a/b', first).upload('{}')).resolves.toBeUndefined();
    const refused = vi.fn(async () => new Response('{}', { status: 401 })) as unknown as typeof fetch;
    await expect(githubRemote('tok', 'a/b', refused).upload('{}')).rejects.toThrow('GitHub refuse le jeton');
    const none = vi.fn(async (url: string) => new Response('', { status: url.endsWith(PREPARED_PATH) ? 404 : 500 })) as unknown as typeof fetch;
    expect(await githubRemote('tok', 'a/b', none).download()).toBeUndefined();
  });
});

describe('keeping the phone and the mailbox in step', () => {
  async function setup(remote: Remote | undefined) {
    const { store, repo } = await phone();
    const deps = { repo, provider: () => new DemoProvider(), now: () => NOW, remote: () => remote } as unknown as Deps;
    return { store, repo, deps };
  }

  it('sends the file only when it changed', async () => {
    const upload = vi.fn().mockResolvedValue(undefined);
    const { repo, deps } = await setup({ upload, download: vi.fn(), uploadBackup: vi.fn(), downloadBackup: vi.fn() });
    expect(await sendDossier(deps)).toBe(true);
    expect(await sendDossier(deps)).toBe(false);
    await repo.saveLesson(newRecord({ ...makeLesson(), id: `${TODAY}-1`, day: TODAY }));
    expect(await sendDossier(deps)).toBe(true);
    expect(upload).toHaveBeenCalledTimes(2);
    expect(upload.mock.calls[0]![0]).not.toContain('github_pat_secret');
    expect(syncStatus()).toMatchObject({ ok: true, message: 'Dossier envoyé.' });
  });

  it('reports a failure without throwing, and does nothing without a mailbox', async () => {
    const failing = await setup({ upload: vi.fn().mockRejectedValue(Object.assign(new Error('GitHub refuse le jeton : il est faux ou expiré.'), { name: 'RemoteError' })), download: vi.fn(), uploadBackup: vi.fn(), downloadBackup: vi.fn() });
    expect(await sendDossier(failing.deps)).toBe(false);
    expect(syncStatus()).toMatchObject({ ok: false, message: 'GitHub refuse le jeton : il est faux ou expiré.' });
    const none = await setup(undefined);
    expect(await sendDossier(none.deps)).toBe(false);
    expect(await fetchPrepared(none.deps)).toBe(false);
  });

  it('picks up the lesson prepared for today, once', async () => {
    const source = await phone();
    const p = await prepared(source.store);
    const download = vi.fn().mockResolvedValue(JSON.parse(JSON.stringify(p)));
    const { repo, deps } = await setup({ upload: vi.fn(), download, uploadBackup: vi.fn(), downloadBackup: vi.fn() });
    expect(await fetchPrepared(deps)).toBe(true);
    expect((await repo.loadLesson(TODAY))?.lesson.id).toBe(p.record.lesson.id);
    expect(await fetchPrepared(deps)).toBe(false);
    download.mockRejectedValue(new Error('offline'));
    expect(await fetchPrepared(deps)).toBe(false);
  });
});

describe('the backup kept on GitHub', () => {
  it('is stored once a day, in full, and can be read back', async () => {
    const { store, repo } = await phone();
    for (let d = 1; d <= 12; d++) {
      const day = `2026-12-${String(d).padStart(2, '0')}`;
      await repo.saveLesson({ ...newRecord({ ...makeLesson(), id: `${day}-1`, day }), status: 'completed' });
    }
    let stored: string | undefined;
    const uploadBackup = vi.fn(async (text: string) => void (stored = text));
    let now = NOW;
    const deps = { repo, provider: () => new DemoProvider(), now: () => now, remote: () => ({ upload: vi.fn(), download: vi.fn(), uploadBackup, downloadBackup: async () => stored }) } as unknown as Deps;
    await expect(fetchBackup(deps)).rejects.toThrow('Aucune sauvegarde sur GitHub');
    expect(await sendBackup(deps)).toBe(true);
    expect(lastRemoteBackup()).toBe(TODAY);
    expect(stored).not.toContain('github_pat_secret');
    expect(stored).not.toContain('sk-secret');
    // Same day: not again, even after a change. Next day without change: not either.
    await repo.saveLesson(newRecord({ ...makeLesson(), id: `${TODAY}-1`, day: TODAY }));
    expect(await sendBackup(deps)).toBe(false);
    expect(await sendBackup(deps, true)).toBe(true);
    now = new Date(NOW.getTime() + 24 * 3600 * 1000);
    expect(await sendBackup(deps)).toBe(false);
    const backup = await fetchBackup(deps);
    expect(Object.keys(backup.data).filter((k) => k.includes('/lesson:'))).toHaveLength(13);
    void store;
  });
});
