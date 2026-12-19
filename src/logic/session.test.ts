import { describe, expect, it, vi } from 'vitest';
import { DemoProvider } from '../ai/demo';
import type { AiProvider } from '../ai/provider';
import { finishedRecord, RAW_LESSON, RIGHT, WRONG } from '../domain/fixtures';
import { advance, isFinished, submitAnswer } from '../domain/progress';
import { DEFAULT_SETTINGS, type Answer, type LessonRecord } from '../domain/types';
import { Repo } from '../storage/repo';
import { MemoryStore } from '../storage/store';
import { completeLesson, defaultProvider, generateToday, type Deps } from './session';

function fakeProvider(overrides: Partial<AiProvider> = {}): AiProvider {
  return {
    name: 'demo',
    generateLesson: vi.fn().mockResolvedValue(structuredClone(RAW_LESSON)),
    generateRecap: vi.fn().mockResolvedValue({ summary: 'Bilan IA', mistakes: [], advice: ['c'], weakPoints: ['accents'] }),
    ...overrides,
  };
}

function setup(provider: AiProvider = fakeProvider(), date = new Date(2026, 0, 5, 9)) {
  const repo = new Repo(new MemoryStore());
  const clock = { date };
  const deps: Deps = { repo, provider: () => provider, now: () => clock.date };
  return { repo, deps, provider, clock };
}

/** Plays a whole lesson with the given answers. */
function play(record: LessonRecord, answers: Record<string, Answer>): LessonRecord {
  for (;;) {
    const exercise = record.lesson.exercises[record.position]!;
    if (exercise.type !== 'note') record = submitAnswer(record, answers[exercise.id]!);
    if (isFinished(record)) return record;
    record = advance(record);
  }
}

describe('generateToday', () => {
  it('generates, validates and stores the lesson of the day', async () => {
    const { deps, repo, provider } = setup();
    const record = await generateToday(deps);
    expect(record.lesson.day).toBe('2026-01-05');
    expect(record.status).toBe('in_progress');
    expect(record.lesson.exercises).toHaveLength(5);
    expect(await repo.loadLesson('2026-01-05')).toEqual(record);
    expect(provider.generateLesson).toHaveBeenCalledWith(
      expect.objectContaining({ level: 'A1', exerciseCount: 10, lessonsCompleted: 0 }),
    );
  });

  it('gives one lesson per day: a second call returns the stored one', async () => {
    const { deps, provider } = setup();
    const first = await generateToday(deps);
    const second = await generateToday(deps);
    expect(second).toEqual(first);
    expect(provider.generateLesson).toHaveBeenCalledTimes(1);
  });

  it('generates a new lesson the next day', async () => {
    const { deps, clock, repo } = setup();
    await generateToday(deps);
    clock.date = new Date(2026, 0, 6, 0, 0, 1);
    expect((await generateToday(deps)).lesson.day).toBe('2026-01-06');
    expect(await repo.listLessons()).toHaveLength(2);
  });

  it('uses level, length and interests from settings', async () => {
    const { deps, repo, provider } = setup();
    await repo.saveSettings({ ...DEFAULT_SETTINGS, level: 'B2', lessonLength: 'short', interests: 'ski' });
    const record = await generateToday(deps);
    expect(record.lesson.level).toBe('B2');
    expect(provider.generateLesson).toHaveBeenCalledWith(
      expect.objectContaining({ level: 'B2', exerciseCount: 6, interests: 'ski' }),
    );
  });

  it('retries once when the AI returns an unusable lesson', async () => {
    const generateLesson = vi.fn().mockResolvedValueOnce({ nope: true }).mockResolvedValueOnce(structuredClone(RAW_LESSON));
    const { deps } = setup(fakeProvider({ generateLesson }));
    expect((await generateToday(deps)).lesson.title).toBe('Leçon test');
    expect(generateLesson).toHaveBeenCalledTimes(2);
  });

  it('fails without storing anything when the AI keeps failing, and can be retried', async () => {
    const generateLesson = vi.fn().mockResolvedValue('n’importe quoi');
    const { deps, repo } = setup(fakeProvider({ generateLesson }));
    await expect(generateToday(deps)).rejects.toThrow();
    expect(await repo.listLessons()).toEqual([]);
    generateLesson.mockResolvedValue(structuredClone(RAW_LESSON));
    expect((await generateToday(deps)).lesson.title).toBe('Leçon test');
  });

  it('propagates a provider error', async () => {
    const { deps } = setup(fakeProvider({ generateLesson: vi.fn().mockRejectedValue(new Error('Clé API refusée')) }));
    await expect(generateToday(deps)).rejects.toThrow('Clé API refusée');
  });
});

describe('completeLesson', () => {
  it('writes the AI recap, marks the lesson completed and updates the summary', async () => {
    const { deps, repo } = setup();
    const done = await completeLesson(deps, play(await generateToday(deps), WRONG));
    expect(done.status).toBe('completed');
    expect(done.completedAt).toBeDefined();
    expect(done.recap).toMatchObject({ source: 'ai', summary: 'Bilan IA', weakPoints: ['accents'] });
    expect(done.recap?.mistakes).toHaveLength(4);
    expect(await repo.loadLesson('2026-01-05')).toEqual(done);
    const summary = await repo.loadSummary();
    expect(summary.lessonsCompleted).toBe(1);
    expect(summary.topics).toEqual(['salutations', 'articles']);
    expect(summary.weakPoints[0]).toMatchObject({ label: 'accents', count: 1 });
  });

  it('sends the mistakes to the AI', async () => {
    const { deps, provider } = setup();
    await completeLesson(deps, play(await generateToday(deps), { ...RIGHT, e3: WRONG.e3! }));
    expect(provider.generateRecap).toHaveBeenCalledWith(
      expect.objectContaining({
        score: { correct: 3, total: 4 },
        mistakes: [expect.objectContaining({ exerciseId: 'e3', verdict: 'accent' })],
      }),
    );
  });

  it('falls back to a local recap when the AI fails, without losing the lesson', async () => {
    const { deps, repo } = setup(fakeProvider({ generateRecap: vi.fn().mockRejectedValue(new Error('offline')) }));
    const done = await completeLesson(deps, play(await generateToday(deps), WRONG));
    expect(done.status).toBe('completed');
    expect(done.recap?.source).toBe('local');
    expect(done.recap?.mistakes).toHaveLength(4);
    expect((await repo.loadSummary()).lessonsCompleted).toBe(1);
  });

  it('falls back to a local recap when the AI recap is malformed twice', async () => {
    const generateRecap = vi.fn().mockResolvedValue({ summary: '' });
    const { deps } = setup(fakeProvider({ generateRecap }));
    const done = await completeLesson(deps, play(await generateToday(deps), RIGHT));
    expect(generateRecap).toHaveBeenCalledTimes(2);
    expect(done.recap?.source).toBe('local');
  });

  it('is idempotent: completing twice counts the lesson once', async () => {
    const { deps, repo, provider } = setup();
    const done = await completeLesson(deps, play(await generateToday(deps), RIGHT));
    expect(await completeLesson(deps, done)).toBe(done);
    expect(provider.generateRecap).toHaveBeenCalledTimes(1);
    expect((await repo.loadSummary()).lessonsCompleted).toBe(1);
  });

  it('refuses an unfinished lesson', async () => {
    const { deps, provider } = setup();
    const record = await generateToday(deps);
    expect(await completeLesson(deps, record)).toBe(record);
    expect(provider.generateRecap).not.toHaveBeenCalled();
  });
});

describe('core loop with the demo provider', () => {
  it('feeds each completed lesson into the next generation', async () => {
    const { deps, clock, repo } = setup(new DemoProvider());
    const titles: string[] = [];
    for (let d = 5; d <= 8; d++) {
      clock.date = new Date(2026, 0, d, 9);
      const record = await generateToday(deps);
      titles.push(record.lesson.title);
      // Answer everything wrong: empty or impossible answers of the right type.
      const answers: Record<string, Answer> = {};
      for (const ex of record.lesson.exercises) {
        if (ex.type === 'multiple_choice') answers[ex.id] = { type: ex.type, choice: (ex.answer + 1) % ex.options.length };
        if (ex.type === 'fill_blank') answers[ex.id] = { type: ex.type, text: 'xxx' };
        if (ex.type === 'word_order') answers[ex.id] = { type: ex.type, words: [] };
        if (ex.type === 'matching') answers[ex.id] = { type: ex.type, mistakes: [[0, 1]] };
      }
      const done = await completeLesson(deps, play(record, answers));
      expect(done.recap?.source).toBe('ai');
      expect(done.recap?.mistakes.length).toBeGreaterThan(5);
    }
    expect(new Set(titles.slice(0, 3)).size).toBe(3);
    expect(titles[3]).toBe(titles[0]);
    const summary = await repo.loadSummary();
    expect(summary.lessonsCompleted).toBe(4);
    expect(summary.vocabulary.length).toBeGreaterThan(20);
    expect(summary.weakPoints[0]?.count).toBe(2);
    expect((await repo.listLessons()).map((r) => r.status)).toEqual(Array(4).fill('completed'));
  });
});

describe('defaultProvider', () => {
  it('uses the demo without a key and Claude with one', () => {
    expect(defaultProvider(DEFAULT_SETTINGS).name).toBe('demo');
    expect(defaultProvider({ ...DEFAULT_SETTINGS, apiKey: '   ' }).name).toBe('demo');
    expect(defaultProvider({ ...DEFAULT_SETTINGS, apiKey: 'sk-ant-test' }).name).toBe('claude');
  });
});

it('fixture helper produces a finished record', () => {
  expect(isFinished(finishedRecord())).toBe(true);
});
