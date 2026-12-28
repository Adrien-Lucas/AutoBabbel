import { describe, expect, it, vi } from 'vitest';
import { DemoProvider } from '../ai/demo';
import { Repo } from '../storage/repo';
import { MemoryStore } from '../storage/store';
import { prepareInBackground } from './background';
import { checkUpdate } from './update';
import { generateToday, type Deps } from './session';

// Monday 4 January 2027, 7:00.
const NOW = new Date(2027, 0, 4, 7, 0, 0);

async function setup(settings: object = {}, provider = new DemoProvider(0)) {
  const repo = new Repo(new MemoryStore());
  await repo.saveSettings({ ...(await repo.loadSettings()), reminder: { enabled: true, hour: 7 }, apiKey: 'key', ...settings });
  const deps: Deps = { repo, provider: () => provider, now: () => NOW };
  return { repo, deps };
}

describe('lesson prepared by the phone', () => {
  it('writes today’s lesson and says it is ready', async () => {
    const { repo, deps } = await setup();
    expect(await prepareInBackground(deps)).toBe('ready');
    expect((await repo.listLessons()).map((l) => l.lesson.day)).toEqual(['2027-01-04']);
    // A second alarm the same day writes nothing more.
    expect(await prepareInBackground(deps)).toBe('ready');
    expect(await repo.listLessons()).toHaveLength(1);
  });

  it('says nothing when the reminder is off, on a day off, or once the lesson is done', async () => {
    expect(await prepareInBackground((await setup({ reminder: { enabled: false, hour: 7 } })).deps)).toBe('none');
    const off = await setup({ breakDays: [1] });
    expect(await prepareInBackground(off.deps)).toBe('none');
    expect(await off.repo.listLessons()).toHaveLength(0);

    const done = await setup();
    const record = await generateToday(done.deps);
    await done.repo.saveLesson({ ...record, status: 'completed' });
    expect(await prepareInBackground(done.deps)).toBe('none');
  });

  it('only reminds when there is no key or the generation fails', async () => {
    const demo = await setup({ apiKey: '' });
    expect(await prepareInBackground(demo.deps)).toBe('waiting');
    expect(await demo.repo.listLessons()).toHaveLength(0);

    const failing = new DemoProvider(0);
    failing.generateLesson = vi.fn(async () => {
      throw new Error('offline');
    });
    expect(await prepareInBackground((await setup({}, failing)).deps)).toBe('waiting');
  });
});

describe('update check', () => {
  const site = 'https://example.test/app/';
  const answer = (body: unknown, ok = true) => vi.fn(async () => ({ ok, json: async () => body })) as unknown as typeof fetch;

  it('offers a newer version and its download', async () => {
    const get = answer({ code: 12, name: '0.12' });
    expect(await checkUpdate(site, 11, get)).toEqual({ name: '0.12', url: 'https://example.test/app/android/autobabbel.apk' });
    expect(get).toHaveBeenCalledWith('https://example.test/app/android/version.json', { cache: 'no-store' });
  });

  it('offers nothing when up to date, unknown or unreachable', async () => {
    expect(await checkUpdate(site, 12, answer({ code: 12, name: '0.12' }))).toBeUndefined();
    expect(await checkUpdate(site, 12, answer({ code: 'x' }))).toBeUndefined();
    expect(await checkUpdate(site, 12, answer({}, false))).toBeUndefined();
    expect(await checkUpdate(site, 0, answer({ code: 12 }))).toBeUndefined();
    expect(await checkUpdate('', 3, answer({ code: 12 }))).toBeUndefined();
    const down = vi.fn(async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    expect(await checkUpdate(site, 3, down)).toBeUndefined();
  });
});
