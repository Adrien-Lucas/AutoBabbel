import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../domain/types';
import { langs } from '../lang/langs';
import { DATA_VERSION, migrateStore } from './migrate';
import { Repo } from './repo';
import { MemoryStore } from './store';

/** A phone as the first version of the data left it. */
async function oldPhone() {
  const store = new MemoryStore();
  await store.set('settings', { apiKey: 'sk-ant-x', level: 'B1', novelty: 7, keys: { openai: 'sk-o' } });
  await store.set('summary', { lessonsCompleted: 3, vocabulary: [{ sv: 'hej', fr: 'salut' }], streak: { count: 4, lastDay: '2026-01-05', best: 9 } });
  await store.set('lesson:2026-01-05', {
    lesson: { day: '2026-01-05', vocabulary: [{ sv: 'tack', fr: 'merci' }], exercises: [{ id: 'e1', type: 'translation', direction: 'sv-fr', source: 'Tack', reference: 'Merci' }] },
    results: {},
    status: 'completed',
  });
  await store.set('reward:2026-01-05', { day: '2026-01-05', title: 'Fika', sv: 'Fika.', fr: 'Le fika.' });
  await store.set('review', { cards: [{ sv: 'tack', fr: 'merci', level: 3, last: '2026-01-04', lapses: 1, source: 'tap' }] });
  await store.set('profile', { history: [] });
  await store.set('push', { endpoint: 'https://push.example' });
  return store;
}

describe('data of the first version', () => {
  it('moves into the Swedish space, renamed, the first time it is read', async () => {
    const store = await oldPhone();
    const repo = new Repo(store);
    const settings = await repo.loadSettings();
    expect(settings).toMatchObject({ apiKey: 'sk-ant-x', level: 'B1', novelty: 7, appLang: 'fr', learning: 'sv', keys: { openai: 'sk-o' } });
    expect(langs()).toEqual({ target: 'sv', native: 'fr' });
    expect(await store.keys()).toEqual(['meta', 'push', 'settings', 'sv/lesson:2026-01-05', 'sv/prefs', 'sv/profile', 'sv/review', 'sv/reward:2026-01-05', 'sv/summary']);
    expect(await store.get('meta')).toEqual({ version: DATA_VERSION });
    expect(await store.get('settings')).not.toHaveProperty('level');

    expect((await repo.loadSummary()).vocabulary).toEqual([{ target: 'hej', native: 'salut' }]);
    expect((await repo.loadSummary()).streak).toEqual({ count: 4, lastDay: '2026-01-05', best: 9 });
    expect(await repo.loadCards()).toEqual([{ target: 'tack', native: 'merci', level: 3, last: '2026-01-04', lapses: 1, source: 'tap' }]);
    const [record] = await repo.listLessons();
    expect(record!.lesson.vocabulary).toEqual([{ target: 'tack', native: 'merci' }]);
    expect(record!.lesson.exercises[0]).toMatchObject({ direction: 'to-native' });
    expect((await repo.listRewards())[0]).toMatchObject({ target: 'Fika.', native: 'Le fika.' });
  });

  it('is converted once: running again changes nothing', async () => {
    const store = await oldPhone();
    await migrateStore(store);
    const first = JSON.stringify(await Promise.all((await store.keys()).map(async (k) => [k, await store.get(k)])));
    await store.delete('meta');
    await migrateStore(store);
    const again = JSON.stringify(await Promise.all((await store.keys()).map(async (k) => [k, await store.get(k)])));
    expect(again).toBe(first);
  });

  it('leaves a new phone empty but marked', async () => {
    const store = new MemoryStore();
    await new Repo(store).loadSettings();
    expect(await store.keys()).toEqual(['meta']);
  });
});

describe('one space per language learned', () => {
  it('keeps level, lessons, words and streak apart, and settings shared', async () => {
    const store = new MemoryStore();
    const repo = new Repo(store);
    await repo.saveSettings({ ...DEFAULT_SETTINGS, level: 'B1', novelty: 8 });
    await repo.saveSummary({ ...(await repo.loadSummary()), lessonsCompleted: 5 });
    await repo.saveCards([{ target: 'hej', native: 'salut', level: 0, lapses: 0, source: 'lesson' }]);

    await repo.saveSettings({ ...(await repo.loadSettings()), learning: 'en' });
    const english = await repo.loadSettings();
    expect(english).toMatchObject({ learning: 'en', level: 'A1', novelty: 8 });
    expect(langs()).toEqual({ target: 'en', native: 'fr' });
    expect((await repo.loadSummary()).lessonsCompleted).toBe(0);
    expect(await repo.loadCards()).toEqual([]);
    await repo.saveSettings({ ...english, level: 'C1' });
    await repo.resetProgress();

    await repo.saveSettings({ ...(await repo.loadSettings()), learning: 'sv' });
    expect(await repo.loadSettings()).toMatchObject({ learning: 'sv', level: 'B1' });
    expect((await repo.loadSummary()).lessonsCompleted).toBe(5);
    expect((await repo.loadCards()).map((c) => c.target)).toEqual(['hej']);

    const overview = await repo.overview();
    expect(overview.map((o) => [o.lang, o.started, o.level, o.words])).toEqual([
      ['sv', true, 'B1', 1],
      ['en', false, 'C1', 0],
    ]);
  });

  it('never lets the language learned be the app’s own', async () => {
    const repo = new Repo(new MemoryStore());
    await repo.saveSettings({ ...DEFAULT_SETTINGS, appLang: 'sv', learning: 'sv' });
    expect(await repo.loadSettings()).toMatchObject({ appLang: 'sv', learning: 'en' });
    expect((await repo.overview()).map((o) => o.lang)).toEqual(['en', 'fr']);
  });
});
