import { describe, expect, it } from 'vitest';
import { finishedRecord } from '../domain/fixtures';
import { DEFAULT_SETTINGS, EMPTY_SUMMARY } from '../domain/types';
import { Repo } from './repo';
import { IdbStore, MemoryStore, type Store } from './store';

let n = 0;
const stores: [string, () => Store][] = [
  ['MemoryStore', () => new MemoryStore()],
  ['IdbStore', () => new IdbStore(`test-${n++}`)],
];

describe.each(stores)('%s', (_name, make) => {
  it('returns undefined for a missing key', async () => {
    expect(await make().get('nope')).toBeUndefined();
  });

  it('stores and reads back structured values', async () => {
    const store = make();
    await store.set('a', { list: [1, 2], nested: { ok: true } });
    expect(await store.get('a')).toEqual({ list: [1, 2], nested: { ok: true } });
  });

  it('overwrites and deletes', async () => {
    const store = make();
    await store.set('a', 1);
    await store.set('a', 2);
    expect(await store.get('a')).toBe(2);
    await store.delete('a');
    expect(await store.get('a')).toBeUndefined();
  });

  it('lists keys by prefix', async () => {
    const store = make();
    await store.set('lesson:2026-01-02', 1);
    await store.set('lesson:2026-01-01', 1);
    await store.set('settings', 1);
    expect(await store.keys('lesson:')).toEqual(['lesson:2026-01-01', 'lesson:2026-01-02']);
    expect(await store.keys()).toHaveLength(3);
  });

  it('does not share references with the caller', async () => {
    const store = make();
    const value = { items: ['a'] };
    await store.set('k', value);
    value.items.push('b');
    expect(await store.get('k')).toEqual({ items: ['a'] });
  });

  it('clears everything', async () => {
    const store = make();
    await store.set('a', 1);
    await store.clear();
    expect(await store.keys()).toEqual([]);
  });
});

describe('IdbStore', () => {
  it('persists across instances of the same database', async () => {
    await new IdbStore('persist').set('k', 'v');
    expect(await new IdbStore('persist').get('k')).toBe('v');
  });
});

describe('Repo', () => {
  it('falls back to defaults', async () => {
    const repo = new Repo(new MemoryStore());
    expect(await repo.loadSettings()).toEqual(DEFAULT_SETTINGS);
    expect(await repo.loadSummary()).toEqual(EMPTY_SUMMARY);
    expect(await repo.loadLesson('2026-01-05')).toBeUndefined();
    expect(await repo.listLessons()).toEqual([]);
  });

  it('fills settings added after the data was saved', async () => {
    const store = new MemoryStore();
    await store.set('settings', { apiKey: 'k' });
    expect(await new Repo(store).loadSettings()).toEqual({ ...DEFAULT_SETTINGS, apiKey: 'k' });
  });

  it('round-trips settings and lessons', async () => {
    const repo = new Repo(new MemoryStore());
    await repo.saveSettings({ ...DEFAULT_SETTINGS, level: 'B1' });
    expect((await repo.loadSettings()).level).toBe('B1');
    const record = finishedRecord();
    await repo.saveLesson(record);
    expect(await repo.loadLesson(record.lesson.day)).toEqual(record);
  });

  it('lists lessons most recent first', async () => {
    const repo = new Repo(new MemoryStore());
    for (const day of ['2026-01-05', '2026-01-07', '2026-01-06']) {
      await repo.saveLesson(finishedRecord(undefined, day));
    }
    expect((await repo.listLessons()).map((r) => r.lesson.day)).toEqual([
      '2026-01-07',
      '2026-01-06',
      '2026-01-05',
    ]);
  });

  it('resets progress but keeps settings', async () => {
    const repo = new Repo(new MemoryStore());
    await repo.saveSettings({ ...DEFAULT_SETTINGS, apiKey: 'k' });
    await repo.saveLesson(finishedRecord());
    await repo.saveSummary({ ...EMPTY_SUMMARY, lessonsCompleted: 3 });
    await repo.resetProgress();
    expect(await repo.listLessons()).toEqual([]);
    expect(await repo.loadSummary()).toEqual(EMPTY_SUMMARY);
    expect((await repo.loadSettings()).apiKey).toBe('k');
  });
});
