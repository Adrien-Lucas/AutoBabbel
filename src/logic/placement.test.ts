import { describe, expect, it, vi } from 'vitest';
import { DemoProvider } from '../ai/demo';
import type { AiProvider } from '../ai/provider';
import { gradeLocally, PENDING } from '../domain/grading';
import { TEST_STAGES, type PlacementTest } from '../domain/placement';
import type { Answer, Evaluation, GradedExercise } from '../domain/types';
import { Repo } from '../storage/repo';
import { MemoryStore } from '../storage/store';
import { continueTest, gradeTestAnswer, startTest } from './placement';
import type { Deps } from './session';

function setup(overrides: Partial<AiProvider> = {}) {
  const demo = new DemoProvider();
  const provider: AiProvider = {
    name: 'claude',
    planLesson: vi.fn().mockResolvedValue(null),
    generateLesson: vi.fn(),
    generateRecap: vi.fn(),
    gradeAnswer: vi.fn().mockResolvedValue({ verdict: 'correct', corrected: 'ok', comments: [] }),
    generateTestStage: vi.fn((input) => demo.generateTestStage(input)),
    generateReward: vi.fn().mockRejectedValue(new Error('none')),
    explainWord: () => Promise.reject(new Error('none')),
    assessLevels: vi.fn(() => Promise.reject(new Error('none'))),
    converse: () => Promise.reject(new Error('none')),
    evaluateTest: vi.fn().mockResolvedValue({
      level: 'B2',
      justification: 'Tu maîtrises le B2.',
      skills: { grammar: 'B2', vocabulary: 'C1', reading: 'B2', writing: 'B1' },
    }),
    ...overrides,
  };
  const repo = new Repo(new MemoryStore());
  const deps: Deps = { repo, provider: () => provider, now: () => new Date(2026, 0, 5, 9) };
  return { deps, repo, provider };
}

/** Answers every unanswered question; open answers get `open` as evaluation. */
function answerAll(test: PlacementTest, right: boolean, open: Evaluation = { verdict: 'correct', correct: true }): PlacementTest {
  const results = { ...test.record.results };
  for (const exercise of test.record.lesson.exercises as GradedExercise[]) {
    if (results[exercise.id]) continue;
    let answer: Answer;
    if (exercise.type === 'multiple_choice') {
      answer = { type: 'multiple_choice', choice: right ? exercise.answer : (exercise.answer + 1) % exercise.options.length };
    } else if (exercise.type === 'fill_blank') {
      answer = { type: 'fill_blank', text: right ? exercise.answers[0]! : 'xyz' };
    } else {
      answer = { type: 'free_writing', text: 'Hej, jag heter Anna och jag bor i Lyon.' };
    }
    results[exercise.id] = { answer, evaluation: gradeLocally(exercise, answer) ?? open };
  }
  return { ...test, record: { ...test.record, results, position: test.record.lesson.exercises.length - 1 } };
}

async function runToLastStage(deps: Deps, right: boolean): Promise<PlacementTest> {
  let test = await startTest(deps);
  for (let stage = 1; stage < TEST_STAGES; stage++) {
    const step = await continueTest(deps, answerAll(test, right));
    if (step.done) throw new Error('finished too early');
    test = step.test;
  }
  return test;
}

describe('startTest', () => {
  it('writes the first stage at A2 and stores the test', async () => {
    const { deps, repo, provider } = setup();
    const test = await startTest(deps);
    expect(test.targets).toEqual(['A2']);
    expect(test.record.lesson.exercises).toHaveLength(4);
    expect(provider.generateTestStage).toHaveBeenCalledWith(expect.objectContaining({ stage: 1, targetLevel: 'A2' }));
    expect(await repo.loadTest()).toEqual(test);
  });

  it('resumes the test in progress without calling the AI again', async () => {
    const { deps, provider } = setup();
    const first = await startTest(deps);
    expect(await startTest(deps)).toEqual(first);
    expect(provider.generateTestStage).toHaveBeenCalledTimes(1);
  });

  it('retries once when the stage is unusable, then fails without storing anything', async () => {
    const generateTestStage = vi.fn().mockResolvedValue({ questions: [] });
    const { deps, repo } = setup({ generateTestStage });
    await expect(startTest(deps)).rejects.toThrow('assez de questions');
    expect(generateTestStage).toHaveBeenCalledTimes(2);
    expect(await repo.loadTest()).toBeUndefined();
  });
});

describe('continueTest', () => {
  it('does nothing while questions are unanswered', async () => {
    const { deps, provider } = setup();
    const test = await startTest(deps);
    expect(await continueTest(deps, test)).toEqual({ done: false, test });
    expect(provider.generateTestStage).toHaveBeenCalledTimes(1);
  });

  it('moves up after a perfect stage and down after a failed one', async () => {
    const up = setup();
    expect((await runToLastStage(up.deps, true)).targets).toEqual(['A2', 'B2', 'C2']);
    const down = setup();
    expect((await runToLastStage(down.deps, false)).targets).toEqual(['A2', 'A1', 'A1']);
  });

  it('keeps the test as it was when the next stage cannot be written', async () => {
    const { deps, repo, provider } = setup();
    const answered = answerAll(await startTest(deps), true);
    await repo.saveTest(answered);
    vi.mocked(provider.generateTestStage).mockRejectedValue(new Error('offline'));
    await expect(continueTest(deps, answered)).rejects.toThrow('offline');
    expect(await repo.loadTest()).toEqual(answered);
  });

  it('rates the finished test with the AI, updates the level and the history, and clears the test', async () => {
    const { deps, repo, provider } = setup();
    await repo.saveSettings({ ...(await repo.loadSettings()), level: 'A1', interests: 'ski' });
    const last = answerAll(await runToLastStage(deps, true), true);
    const step = await continueTest(deps, last);
    expect(step).toMatchObject({ done: true, result: { level: 'B2', source: 'ai', score: { correct: 12, total: 12 } } });
    expect(provider.evaluateTest).toHaveBeenCalledWith(expect.objectContaining({ stages: 3, targets: ['A2', 'B2', 'C2'] }));
    expect(await repo.loadSettings()).toMatchObject({ level: 'B2', interests: 'ski' });
    const profile = await repo.loadProfile();
    expect(profile.tests).toHaveLength(1);
    expect(profile.tests[0]).toMatchObject({ level: 'B2', date: new Date(2026, 0, 5, 9).toISOString() });
    expect(await repo.loadTest()).toBeUndefined();
  });

  it('falls back to its own estimate when the AI cannot rate', async () => {
    const { deps, repo } = setup({ evaluateTest: vi.fn().mockRejectedValue(new Error('offline')) });
    const step = await continueTest(deps, answerAll(await runToLastStage(deps, true), true));
    expect(step).toMatchObject({ done: true, result: { level: 'C2', source: 'local' } });
    expect((await repo.loadSettings()).level).toBe('C2');
  });

  it('rates a beginner A1', async () => {
    const { deps } = setup({ evaluateTest: vi.fn().mockResolvedValue({ nonsense: true }) });
    const step = await continueTest(deps, answerAll(await runToLastStage(deps, false), false, { verdict: 'wrong', correct: false }));
    expect(step).toMatchObject({ done: true, result: { level: 'A1', source: 'local' } });
  });

  it('marks the demo rating as an estimate', async () => {
    const demo = new DemoProvider();
    const { deps } = setup({ name: 'demo', evaluateTest: (input) => demo.evaluateTest(input) });
    const step = await continueTest(deps, answerAll(await runToLastStage(deps, true), true));
    expect(step).toMatchObject({ done: true, result: { level: 'C2', source: 'local' } });
  });

  it('grades answers left uncorrected before rating', async () => {
    const { deps, provider } = setup();
    const last = answerAll(await runToLastStage(deps, true), true, PENDING);
    const step = await continueTest(deps, last);
    expect(provider.gradeAnswer).toHaveBeenCalledTimes(1);
    expect(step).toMatchObject({ done: true, result: { score: { correct: 12, total: 12 } } });
  });

  it('sends the next lesson the skill levels of the last test', async () => {
    const { deps, provider } = setup();
    await continueTest(deps, answerAll(await runToLastStage(deps, true), true));
    vi.mocked(provider.generateLesson).mockRejectedValue(new Error('stop'));
    const { generateToday } = await import('./session');
    await expect(generateToday(deps)).rejects.toThrow('stop');
    expect(provider.generateLesson).toHaveBeenCalledWith(
      expect.objectContaining({ level: 'B2', skillLevels: { reading: 'B2', listening: 'B2', rules: 'B2', writing: 'B1' } }),
    );
  });
});

describe('gradeTestAnswer', () => {
  it('grades at the level the question tests', async () => {
    const { deps, provider } = setup();
    const test = await runToLastStage(deps, true);
    const writing = test.record.lesson.exercises.at(-1) as GradedExercise;
    await gradeTestAnswer(deps, test, writing, { type: 'free_writing', text: 'Hej.' });
    expect(provider.gradeAnswer).toHaveBeenCalledWith(expect.objectContaining({ level: 'C2', type: 'free_writing' }));
  });
});
