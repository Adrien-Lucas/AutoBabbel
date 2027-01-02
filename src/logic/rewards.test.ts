import { describe, expect, it, vi } from 'vitest';
import { DemoProvider } from '../ai/demo';
import { DEMO_REWARDS } from '../ai/demo-rewards';
import type { AiProvider } from '../ai/provider';
import { rewardPrompt } from '../ai/reward-prompt';
import { finishedRecord, RAW_LESSON, RIGHT } from '../domain/fixtures';
import { moreUrl } from '../domain/more';
import { parseReward, RewardFormatError, type RewardInput } from '../domain/reward';
import { DEFAULT_SETTINGS } from '../domain/types';
import { Repo } from '../storage/repo';
import { MemoryStore } from '../storage/store';
import { claimReward, prepareReward } from './rewards';
import { completeLesson, generateToday, type Deps } from './session';

function setup(overrides: Partial<AiProvider> = {}) {
  const demo = new DemoProvider();
  const provider: AiProvider = {
    name: 'claude',
    planLesson: vi.fn().mockResolvedValue(null),
    generateLesson: vi.fn().mockImplementation(async () => structuredClone(RAW_LESSON)),
    generateRecap: vi.fn().mockResolvedValue({ summary: 'Bilan', mistakes: [], advice: [], weakPoints: [] }),
    gradeAnswer: vi.fn(),
    generateTestStage: (i) => demo.generateTestStage(i),
    evaluateTest: (i) => demo.evaluateTest(i),
    generateReward: vi.fn().mockImplementation((i: RewardInput) => demo.generateReward(i)),
    explainWord: () => Promise.reject(new Error('none')),
    assessLevels: vi.fn(() => Promise.reject(new Error('none'))),
    converse: () => Promise.reject(new Error('none')),
    ...overrides,
  };
  const repo = new Repo(new MemoryStore());
  const clock = { date: new Date(2026, 0, 5, 9) };
  const deps: Deps = { repo, provider: () => provider, now: () => clock.date };
  const lesson = async () => {
    const record = await generateToday(deps);
    return completeLesson(deps, { ...finishedRecord(RIGHT, record.lesson.day), lesson: record.lesson });
  };
  const nextDay = (n = 1) => {
    clock.date = new Date(clock.date.getFullYear(), clock.date.getMonth(), clock.date.getDate() + n, 9);
  };
  return { deps, repo, provider, lesson, nextDay };
}

const INPUT: RewardInput = { level: 'A2', streak: 3, milestone: false, interests: '', previous: ['Fika'] };
const META = { day: '2026-01-05', createdAt: 'now' };

describe('streak kept with the lessons', () => {
  it('grows with one lesson a day and ignores a second lesson', async () => {
    const { repo, lesson, nextDay } = setup();
    await lesson();
    await lesson();
    expect((await repo.loadSummary()).streak).toEqual({ count: 1, lastDay: '2026-01-05', best: 1 });
    nextDay();
    await lesson();
    expect((await repo.loadSummary()).streak).toEqual({ count: 2, lastDay: '2026-01-06', best: 2 });
  });

  it('resets after a missed day and keeps the record', async () => {
    const { repo, lesson, nextDay } = setup();
    await lesson();
    nextDay();
    await lesson();
    nextDay(2);
    await lesson();
    expect((await repo.loadSummary()).streak).toEqual({ count: 1, lastDay: '2026-01-08', best: 2 });
  });

  it('rebuilds the streak from lessons finished before streaks existed', async () => {
    const { repo, lesson, nextDay } = setup();
    await lesson();
    nextDay();
    await lesson();
    const summary = await repo.loadSummary();
    delete summary.streak;
    await repo.saveSummary(summary);
    nextDay();
    await lesson();
    expect((await repo.loadSummary()).streak).toEqual({ count: 3, lastDay: '2026-01-07', best: 3 });
  });

  it('does not count a lesson on a break day', async () => {
    const { repo, lesson } = setup();
    await repo.saveSettings({ ...DEFAULT_SETTINGS, breakDays: [1] });
    await lesson();
    expect((await repo.loadSummary()).streak).toEqual({ count: 0, lastDay: '', best: 0 });
  });
});

describe('daily reward', () => {
  it('gives nothing before a lesson is completed', async () => {
    const { deps, provider } = setup();
    expect(await claimReward(deps)).toBeUndefined();
    await generateToday(deps);
    expect(await claimReward(deps)).toBeUndefined();
    expect(provider.generateReward).not.toHaveBeenCalled();
  });

  it('unlocks one reward a day and never repeats one', async () => {
    const { deps, repo, provider, lesson, nextDay } = setup();
    await lesson();
    nextDay();
    await lesson();
    const first = await claimReward(deps);
    expect(first).toMatchObject({ day: '2026-01-06', streak: 2, milestone: false, title: 'Fika' });
    expect(await claimReward(deps)).toEqual(first);
    expect(provider.generateReward).toHaveBeenCalledTimes(1);
    nextDay();
    await lesson();
    const second = await claimReward(deps);
    expect(second!.title).not.toBe('Fika');
    expect(second!.streak).toBe(3);
    expect(provider.generateReward).toHaveBeenLastCalledWith(expect.objectContaining({ previous: ['Fika'], streak: 3 }));
    expect((await repo.listRewards()).map((r) => r.day)).toEqual(['2026-01-07', '2026-01-06']);
  });

  it('can be written ahead, and is only unlocked once claimed', async () => {
    const { deps, repo, provider, lesson, nextDay } = setup();
    await lesson();
    nextDay();
    await lesson();
    prepareReward(deps);
    prepareReward(deps);
    await vi.waitFor(() => expect(provider.generateReward).toHaveBeenCalledTimes(1));
    expect(await repo.listRewards()).toEqual([]);
    const reward = await claimReward(deps);
    expect(reward).toMatchObject({ day: '2026-01-06', title: 'Fika' });
    expect(provider.generateReward).toHaveBeenCalledTimes(1);
    expect(await repo.listRewards()).toEqual([reward]);
  });

  it('writes the reward again when writing it ahead failed', async () => {
    const generateReward = vi.fn().mockRejectedValueOnce(new Error('offline'));
    const { deps, provider, lesson, nextDay } = setup({ generateReward });
    const demo = new DemoProvider();
    await lesson();
    nextDay();
    await lesson();
    prepareReward(deps);
    await vi.waitFor(() => expect(provider.generateReward).toHaveBeenCalledTimes(1));
    generateReward.mockImplementation((i: RewardInput) => demo.generateReward(i));
    expect(await claimReward(deps)).toMatchObject({ title: 'Fika' });
  });

  it('gives no reward on the first day of a streak', async () => {
    const { deps, provider, lesson } = setup();
    await lesson();
    expect(await claimReward(deps)).toBeUndefined();
    expect(provider.generateReward).not.toHaveBeenCalled();
  });

  it('asks again when the AI repeats a past reward, then gives up', async () => {
    const generateReward = vi.fn().mockResolvedValue(DEMO_REWARDS[0]);
    const { deps, lesson, nextDay } = setup({ generateReward });
    await lesson();
    nextDay();
    await lesson();
    await claimReward(deps);
    nextDay();
    await lesson();
    await expect(claimReward(deps)).rejects.toBeInstanceOf(RewardFormatError);
    expect(generateReward).toHaveBeenCalledTimes(3);
  });

  it('marks the seventh day as a milestone', async () => {
    const { deps, lesson, nextDay } = setup();
    for (let i = 0; i < 6; i++) {
      await lesson();
      nextDay();
    }
    await lesson();
    const reward = await claimReward(deps);
    expect(reward).toMatchObject({ streak: 7, milestone: true });
    expect(reward!.article!.length).toBeGreaterThan(400);
    expect(reward!.more).toEqual([{ label: 'Des vidéos sur le fika', site: 'youtube', query: 'svensk fika' }]);
  });

  it('rewards a bonus lesson on a break day while a streak is running', async () => {
    const { deps, repo, lesson, nextDay } = setup();
    await lesson();
    nextDay();
    await lesson();
    await repo.saveSettings({ ...DEFAULT_SETTINGS, breakDays: [3] });
    nextDay();
    await lesson();
    expect(await claimReward(deps)).toMatchObject({ day: '2026-01-07', streak: 0, milestone: false });
  });

  it('gives no reward for a bonus lesson without a streak', async () => {
    const { deps, repo, lesson } = setup();
    await repo.saveSettings({ ...DEFAULT_SETTINGS, breakDays: [1] });
    await lesson();
    expect(await claimReward(deps)).toBeUndefined();
  });

  it('is erased with the progress', async () => {
    const { deps, repo, lesson } = setup();
    await lesson();
    await claimReward(deps);
    await repo.resetProgress();
    expect(await repo.listRewards()).toEqual([]);
    expect((await repo.loadSummary()).streak).toBeUndefined();
  });
});

describe('reward format', () => {
  it('accepts a well-formed reward', () => {
    expect(parseReward({ kind: 'idiom', title: ' Lagom ', target: 'Lagom är bäst.', native: 'Juste assez.' }, INPUT, META)).toEqual({
      day: '2026-01-05', createdAt: 'now', streak: 3, milestone: false, kind: 'idiom', title: 'Lagom', target: 'Lagom är bäst.', native: 'Juste assez.',
    });
  });
  it('falls back to a plain fact for an unknown kind', () => {
    expect(parseReward({ kind: 'joke', title: 'T', target: 's', native: 'f' }, INPUT, META).kind).toBe('fact');
  });
  it('rejects empty text and a title already unlocked', () => {
    expect(() => parseReward(null, INPUT, META)).toThrow(RewardFormatError);
    expect(() => parseReward({ kind: 'fact', title: 'T', target: '', native: 'f' }, INPUT, META)).toThrow(RewardFormatError);
    expect(() => parseReward({ kind: 'fact', title: ' fika', target: 's', native: 'f' }, INPUT, META)).toThrow(/already/);
  });
});

describe('reward prompt', () => {
  it('states the level, the streak, the past titles and the need for facts', () => {
    const prompt = rewardPrompt({ ...INPUT, interests: 'voile' });
    expect(prompt).toContain('niveau A2');
    expect(prompt).toContain('3 jours');
    expect(prompt).toContain('« Fika »');
    expect(prompt).toContain('voile');
    expect(prompt).toContain('faits bien établis');
    expect(prompt).toContain('2 à 3 phrases');
  });
  it('asks for a longer piece on a milestone', () => {
    const prompt = rewardPrompt({ ...INPUT, streak: 30, milestone: true });
    expect(prompt).toContain('30 jours de suédois');
    expect(prompt).toContain('400 et 700 mots');
    expect(prompt).toContain('Tu ne donnes jamais d\'adresse web');
  });

  it('keeps a milestone only with its article, and its links only as searches', () => {
    const input = { ...INPUT, streak: 7, milestone: true };
    const raw = { kind: 'history', title: 'Vasa', target: 'Kort.', native: 'Court.', article: 'x'.repeat(500), articleNative: 'Résumé.', more: [
      { label: 'Le musée', site: 'youtube', query: 'Vasamuseet' },
      { label: 'Adresse inventée', site: 'web', query: 'https://example.com/vasa' },
      { label: 'Site inconnu', site: 'tiktok', query: 'regalskeppet Vasa' },
    ] };
    const reward = parseReward(raw, input, META);
    expect(reward.more).toEqual([
      { label: 'Le musée', site: 'youtube', query: 'Vasamuseet' },
      { label: 'Site inconnu', site: 'web', query: 'regalskeppet Vasa' },
    ]);
    expect(moreUrl(reward.more![0]!)).toBe('https://www.youtube.com/results?search_query=Vasamuseet');
    expect(() => parseReward({ ...raw, article: 'trop court' }, input, META)).toThrow(RewardFormatError);
    // An ordinary day never carries an article.
    expect(parseReward(raw, { ...input, milestone: false }, META).article).toBeUndefined();
  });
});

describe('demo rewards', () => {
  it('have unique titles and both languages', () => {
    expect(new Set(DEMO_REWARDS.map((r) => r.title)).size).toBe(DEMO_REWARDS.length);
    for (const r of DEMO_REWARDS) expect(r.target.length > 20 && r.native.length > 20).toBe(true);
  });
  it('still gives something new once all were unlocked', async () => {
    const previous = DEMO_REWARDS.map((r) => r.title);
    const raw = await new DemoProvider().generateReward({ ...INPUT, previous });
    expect(() => parseReward(raw, { ...INPUT, previous }, META)).not.toThrow();
  });
});
