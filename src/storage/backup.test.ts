import { describe, expect, it } from 'vitest';
import { DemoProvider } from '../ai/demo';
import { finishedRecord, RAW_LESSON, RIGHT } from '../domain/fixtures';
import { DEFAULT_SETTINGS } from '../domain/types';
import { claimReward } from '../logic/rewards';
import { completeLesson, generateToday, type Deps } from '../logic/session';
import { backupContents, BackupError, exportBackup, importBackup, parseBackup } from './backup';
import { Repo } from './repo';
import { MemoryStore } from './store';

async function device() {
  const store = new MemoryStore();
  const repo = new Repo(store);
  const provider = new DemoProvider();
  provider.generateLesson = async () => structuredClone(RAW_LESSON);
  const deps: Deps = { repo, provider: () => provider, now: () => new Date(2026, 0, 5, 9) };
  await repo.saveSettings({ ...DEFAULT_SETTINGS, apiKey: 'sk-ant-secret', level: 'B1', breakDays: [0] });
  // A streak already running: rewards start on its second day.
  await repo.saveSummary({ ...(await repo.loadSummary()), streak: { count: 1, lastDay: '2026-01-04', best: 1 } });
  const record = await generateToday(deps);
  await completeLesson(deps, { ...finishedRecord(RIGHT, record.lesson.day), lesson: record.lesson });
  await claimReward(deps);
  return { store, repo, deps };
}

describe('backup', () => {
  it('exports everything except the API key', async () => {
    const { store } = await device();
    await store.set('unrelated', { x: 1 });
    const backup = await exportBackup(store, new Date(2026, 0, 5, 10));
    const text = JSON.stringify(backup);
    expect(text).not.toContain('sk-ant-secret');
    expect(Object.keys(backup.data).sort()).toEqual(['settings', 'sv/lesson:2026-01-05', 'sv/prefs', 'sv/review', 'sv/reward:2026-01-05', 'sv/summary']);
    expect(backup.version).toBe(2);
    expect(backupContents(backup)).toEqual({ lessons: 1, rewards: 1 });
    expect(backup.data.settings).toMatchObject({ breakDays: [0], appLang: 'fr', learning: 'sv' });
    expect(backup.data['sv/prefs']).toEqual({ level: 'B1' });
  });

  it('restores on another device and keeps that device’s key', async () => {
    const { store } = await device();
    const text = JSON.stringify(await exportBackup(store, new Date(2026, 0, 5, 10)));

    const other = new MemoryStore();
    const repo = new Repo(other);
    await repo.saveSettings({ ...DEFAULT_SETTINGS, apiKey: 'sk-ant-other' });
    await other.set('sv/lesson:2025-12-01', { stale: true });
    await importBackup(other, parseBackup(text));

    expect(await repo.loadSettings()).toMatchObject({ apiKey: 'sk-ant-other', level: 'B1', breakDays: [0] });
    expect((await repo.listLessons()).map((l) => l.lesson.day)).toEqual(['2026-01-05']);
    expect((await repo.listRewards()).map((r) => r.title)).toEqual(['Fika']);
    expect((await repo.loadSummary()).streak).toEqual({ count: 2, lastDay: '2026-01-05', best: 2 });
  });

  it('gives back exactly what was exported', async () => {
    const { store } = await device();
    const backup = await exportBackup(store, new Date(2026, 0, 5, 10));
    const other = new MemoryStore();
    await importBackup(other, parseBackup(JSON.stringify(backup)));
    const again = await exportBackup(other, new Date(2026, 0, 5, 10));
    expect(again).toEqual(backup);
  });

  it('refuses files that are not a backup', () => {
    expect(() => parseBackup('not json')).toThrow(BackupError);
    expect(() => parseBackup('{"app":"other","data":{}}')).toThrow(/pas une sauvegarde/);
    expect(() => parseBackup('[1,2]')).toThrow(BackupError);
    expect(() => parseBackup('{"app":"autobabbel","version":3,"data":{}}')).toThrow(/plus récente/);
    expect(() => parseBackup('{"app":"autobabbel","data":{}}')).toThrow(/pas une sauvegarde/);
  });

  it('ignores unknown or broken entries and never imports an API key', () => {
    const backup = parseBackup(
      JSON.stringify({
        app: 'autobabbel',
        version: 1,
        exportedAt: '2026-01-05T10:00:00.000Z',
        data: {
          settings: { apiKey: 'sk-ant-smuggled', level: 'A2' },
          evil: { x: 1 },
          'lesson:2026-01-01': { nonsense: true },
          'reward:2026-01-01': 'text',
          summary: { lessonsCompleted: 2 },
        },
      }),
    );
    expect(backup.version).toBe(2);
    expect(backup.data).toEqual({ settings: { appLang: 'fr', learning: 'sv' }, 'sv/prefs': { level: 'A2' }, 'sv/summary': { lessonsCompleted: 2 } });
  });

  it('converts a backup of the first version: Swedish learned from French, fields renamed', async () => {
    const lesson = {
      lesson: {
        day: '2026-01-05',
        vocabulary: [{ sv: 'hej', fr: 'salut' }],
        exercises: [
          { id: 'e1', type: 'translation', direction: 'fr-sv', source: 'Salut', reference: 'Hej' },
          { id: 'e2', type: 'matching', pairs: [{ sv: 'ja', fr: 'oui' }] },
        ],
      },
      results: {},
    };
    const text = JSON.stringify({
      app: 'autobabbel',
      version: 1,
      exportedAt: '2026-01-05T10:00:00.000Z',
      data: {
        settings: { level: 'B1', novelty: 7 },
        'lesson:2026-01-05': lesson,
        'reward:2026-01-05': { day: '2026-01-05', sv: 'Fika.', fr: 'Le fika.', articleFr: 'Résumé' },
        review: { cards: [{ sv: 'hej', fr: 'salut', level: 2, last: '2026-01-04', lapses: 0, source: 'lesson' }] },
        summary: { lessonsCompleted: 1, vocabulary: [{ sv: 'hej', fr: 'salut' }] },
      },
    });
    const backup = parseBackup(text);
    expect(Object.keys(backup.data).sort()).toEqual(['settings', 'sv/lesson:2026-01-05', 'sv/prefs', 'sv/review', 'sv/reward:2026-01-05', 'sv/summary']);
    expect(JSON.stringify(backup.data)).not.toMatch(/"(sv|fr|articleFr)":/);
    expect(backup.data['sv/reward:2026-01-05']).toEqual({ day: '2026-01-05', target: 'Fika.', native: 'Le fika.', articleNative: 'Résumé' });
    const stored = backup.data['sv/lesson:2026-01-05'] as typeof lesson;
    expect(stored.lesson.exercises[0]).toMatchObject({ direction: 'to-target' });
    expect(stored.lesson.exercises[1]).toMatchObject({ pairs: [{ target: 'ja', native: 'oui' }] });

    const store = new MemoryStore();
    const repo = new Repo(store);
    await repo.importBackup(backup);
    expect(await repo.loadSettings()).toMatchObject({ level: 'B1', novelty: 7, appLang: 'fr', learning: 'sv' });
    expect((await repo.loadCards()).map((c) => [c.target, c.native, c.level])).toEqual([['hej', 'salut', 2]]);
    expect((await repo.listLessons()).map((l) => l.lesson.day)).toEqual(['2026-01-05']);
  });
});
