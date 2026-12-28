import { describe, expect, it, vi } from 'vitest';
import { DemoProvider } from '../ai/demo';
import type { AiProvider } from '../ai/provider';
import { CLIPS, finishedRecord, RAW_LESSON, RAW_OPEN_LESSON, RIGHT, WRONG } from '../domain/fixtures';
import { buildReflectionInput, parsePlan, PlanFormatError, planForWriter } from '../domain/reflection';
import { EMPTY_PROFILE } from '../domain/placement';
import { DEFAULT_SETTINGS, EMPTY_SUMMARY, lessonId, type Answer, type LessonRecord } from '../domain/types';
import { Repo } from '../storage/repo';
import { MemoryStore } from '../storage/store';
import { lessonPrompt, reflectionPrompt } from '../ai/prompts';
import { buildLessonContext } from '../domain/summary';
import { parseLesson } from '../domain/validate';
import { SR_EPISODES } from '../domain/news.fixture';
import { completeLesson, dropLesson, generateToday, type Deps, defaultProvider } from './session';

const PLAN = {
  assessment: 'Tu confonds encore en et ett : on y revient avec le thème du café.',
  theme: 'Au café',
  objectives: ['Commander une boisson'],
  newPoints: ['vill ha'],
  review: ['en / ett : raté 2 fois'],
  difficulty: 'same',
  guidance: 'Deux exercices sur en / ett, texte libre : commander.',
  notebook: 'Élève régulier. Genre des noms fragile.',
};

function setup(overrides: Partial<AiProvider> = {}) {
  const demo = new DemoProvider();
  const provider: AiProvider = {
    name: 'claude',
    planLesson: vi.fn().mockResolvedValue(structuredClone(PLAN)),
    generateLesson: vi.fn().mockImplementation(async () => structuredClone(RAW_LESSON)),
    generateRecap: vi.fn().mockResolvedValue({ summary: 'Bilan IA', mistakes: [], advice: ['Relis.'], weakPoints: ['en / ett'] }),
    gradeAnswer: vi.fn().mockResolvedValue({ verdict: 'partial', corrected: 'Tack, hej då!', comments: ['Accent manquant.'] }),
    generateTestStage: (input) => demo.generateTestStage(input),
    generateReward: (input) => demo.generateReward(input),
    explainWord: () => Promise.reject(new Error('none')),
    converse: () => Promise.reject(new Error('none')),
    evaluateTest: (input) => demo.evaluateTest(input),
    ...overrides,
  };
  const repo = new Repo(new MemoryStore());
  const clock = { date: new Date(2026, 0, 5, 9) };
  const deps: Deps = { repo, provider: () => provider, now: () => clock.date };
  return { deps, repo, provider, clock };
}

/** Answers the fixture lesson and closes it. */
async function finish(deps: Deps, record: LessonRecord, answers: Record<string, Answer> = RIGHT) {
  const played = finishedRecord(answers, record.lesson.day);
  return completeLesson(deps, { ...played, lesson: record.lesson });
}

describe('several lessons a day', () => {
  it('returns the unfinished lesson instead of writing another', async () => {
    const { deps, provider } = setup();
    const first = await generateToday(deps);
    expect(await generateToday(deps)).toEqual(first);
    expect(provider.generateLesson).toHaveBeenCalledTimes(1);
  });

  it('writes another lesson the same day once the first is finished', async () => {
    const { deps, repo, clock } = setup();
    const first = await generateToday(deps);
    await finish(deps, first);
    clock.date = new Date(2026, 0, 5, 14);
    const second = await generateToday(deps);
    expect(lessonId(first.lesson)).toBe('2026-01-05');
    expect(lessonId(second.lesson)).toBe('2026-01-05#2');
    expect(second.status).toBe('in_progress');
    expect(await repo.loadLesson('2026-01-05')).toEqual(second);
    expect((await repo.listLessons()).map((l) => lessonId(l.lesson))).toEqual(['2026-01-05#2', '2026-01-05']);

    await finish(deps, second);
    clock.date = new Date(2026, 0, 5, 20);
    expect(lessonId((await generateToday(deps)).lesson)).toBe('2026-01-05#3');
    expect((await repo.loadSummary()).lessonsCompleted).toBe(2);
  });

  it('keeps the lessons of other days apart', async () => {
    const { deps, repo, clock } = setup();
    await finish(deps, await generateToday(deps));
    await generateToday(deps);
    clock.date = new Date(2026, 0, 6, 9);
    expect(await repo.loadLesson('2026-01-06')).toBeUndefined();
    expect(lessonId((await generateToday(deps)).lesson)).toBe('2026-01-06');
    expect(await repo.lessonsOf('2026-01-05')).toHaveLength(2);
  });
});

describe('dropLesson', () => {
  it('erases an unfinished lesson, so a new one can be written', async () => {
    const { deps, repo, provider } = setup();
    const first = await generateToday(deps);
    await dropLesson(deps, first);
    expect(await repo.listLessons()).toEqual([]);
    expect((await repo.loadSummary()).lessonsCompleted).toBe(0);
    const again = await generateToday(deps);
    expect(lessonId(again.lesson)).toBe('2026-01-05');
    expect(provider.generateLesson).toHaveBeenCalledTimes(2);
  });

  it('falls back on the finished lesson of the day when the second one is dropped', async () => {
    const { deps, repo } = setup();
    const first = await finish(deps, await generateToday(deps));
    await dropLesson(deps, await generateToday(deps));
    expect(await repo.loadLesson('2026-01-05')).toEqual(first);
  });

  it('never erases a finished lesson', async () => {
    const { deps, repo } = setup();
    const done = await finish(deps, await generateToday(deps));
    await dropLesson(deps, done);
    expect(await repo.listLessons()).toHaveLength(1);
  });
});

describe('reflection before writing', () => {
  it('plans first, writes from the plan, and keeps the note and the notebook', async () => {
    const { deps, repo, provider } = setup();
    const phases: string[] = [];
    const record = await generateToday(deps, (p) => phases.push(p));
    expect(phases).toEqual(['reflecting', 'writing']);
    expect(provider.planLesson).toHaveBeenCalledWith(
      expect.objectContaining({ today: '2026-01-05', lessonsCompleted: 0, daysSinceLastLesson: null, recentLessons: [], notebook: '' }),
    );
    const [, plan] = vi.mocked(provider.generateLesson).mock.calls[0]!;
    expect(plan).toEqual({
      theme: 'Au café',
      objectives: ['Commander une boisson'],
      newPoints: ['vill ha'],
      review: ['en / ett : raté 2 fois'],
      difficulty: 'same',
      guidance: 'Deux exercices sur en / ett, texte libre : commander.',
    });
    expect(record.lesson.teacherNote).toBe(PLAN.assessment);
    expect((await repo.loadSummary()).notebook).toBe(PLAN.notebook);
  });

  it('gives the next reflection the detail of past lessons and its own notebook', async () => {
    const { deps, repo, provider, clock } = setup();
    await finish(deps, await generateToday(deps), { ...RIGHT, ...WRONG });
    expect((await repo.loadSummary()).notebook).toBe(PLAN.notebook);

    clock.date = new Date(2026, 0, 8, 9);
    await generateToday(deps);
    const input = vi.mocked(provider.planLesson).mock.calls[1]![0];
    expect(input).toMatchObject({
      today: '2026-01-08',
      lessonsCompleted: 1,
      daysSinceLastLesson: 3,
      lessonsAlreadyDoneToday: 0,
      notebook: PLAN.notebook,
      weakPoints: [{ label: 'en / ett', count: 1 }],
    });
    expect(input.recentLessons).toHaveLength(1);
    expect(input.recentLessons[0]).toMatchObject({ day: '2026-01-05', title: 'Leçon test', recap: 'Bilan IA', advice: ['Relis.'] });
    expect(input.recentLessons[0]!.mistakes.length).toBeGreaterThan(0);
    expect(input.recentLessons[0]!.shape).toEqual(['note', 'multiple_choice', 'fill_blank', 'word_order', 'matching']);
    expect(input.recentLessons[0]!.mistakes[0]).toEqual(
      expect.objectContaining({ question: expect.any(String), given: expect.any(String), expected: expect.any(String) }),
    );
  });

  it('counts the lessons already done today', async () => {
    const { deps, provider } = setup();
    await finish(deps, await generateToday(deps));
    await generateToday(deps);
    expect(vi.mocked(provider.planLesson).mock.calls[1]![0]).toMatchObject({ lessonsAlreadyDoneToday: 1, daysSinceLastLesson: 0 });
  });

  it('writes the lesson without a plan when the reflection fails', async () => {
    const { deps, repo, provider } = setup({ planLesson: vi.fn().mockRejectedValue(new Error('offline')) });
    const record = await generateToday(deps);
    expect(record.lesson.teacherNote).toBeUndefined();
    expect(vi.mocked(provider.generateLesson).mock.calls[0]).toHaveLength(1);
    expect((await repo.loadSummary()).notebook).toBeUndefined();
  });

  it('retries an unusable plan once, then goes on without it', async () => {
    const planLesson = vi.fn().mockResolvedValue({ theme: '' });
    const { deps } = setup({ planLesson });
    expect((await generateToday(deps)).lesson.title).toBe('Leçon test');
    expect(planLesson).toHaveBeenCalledTimes(2);
  });

  it('skips the reflection in demo mode', async () => {
    const { deps, provider } = setup({ name: 'demo' });
    const phases: string[] = [];
    const record = await generateToday(deps, (p) => phases.push(p));
    expect(provider.planLesson).not.toHaveBeenCalled();
    expect(phases).toEqual(['writing']);
    expect(record.lesson.teacherNote).toBeUndefined();
  });

  it('keeps the notebook when a lesson is completed', async () => {
    const { deps, repo } = setup();
    await finish(deps, await generateToday(deps));
    expect(await repo.loadSummary()).toMatchObject({ lessonsCompleted: 1, notebook: PLAN.notebook });
  });
});

describe('buildReflectionInput', () => {
  it('includes the texts the learner wrote, with their correction', async () => {
    const { deps, repo, provider } = setup({ generateLesson: vi.fn().mockResolvedValue(structuredClone(RAW_OPEN_LESSON)) });
    const record = await generateToday(deps);
    const [first] = record.lesson.exercises;
    const answer: Answer = { type: 'translation', text: 'Tack, hej da' };
    const evaluation = { verdict: 'partial' as const, correct: false, corrected: 'Tack, hej då!', comments: ['Accent manquant.'] };
    const played: LessonRecord = {
      ...record,
      position: record.lesson.exercises.length - 1,
      results: Object.fromEntries(record.lesson.exercises.map((e) => [e.id, { answer, evaluation }])),
    };
    await completeLesson(deps, played);
    expect(provider.gradeAnswer).not.toHaveBeenCalled();
    const input = buildReflectionInput(DEFAULT_SETTINGS, await repo.loadSummary(), EMPTY_PROFILE, await repo.listLessons(), '2026-01-05');
    expect(first?.type).toBe('translation');
    expect(input.recentLessons[0]!.writing[0]).toEqual({
      task: expect.any(String),
      text: 'Tack, hej da',
      verdict: 'partial',
      corrected: 'Tack, hej då!',
      comments: ['Accent manquant.'],
    });
  });

  it('ignores unfinished lessons, keeps the six most recent, and adds test results', () => {
    const lessons = Array.from({ length: 8 }, (_, i) => {
      const record = finishedRecord(RIGHT, `2026-01-0${i + 1}`);
      const lesson = { ...record.lesson, createdAt: `2026-01-0${i + 1}T08:00:00.000Z` };
      return { ...record, lesson, status: i === 7 ? ('in_progress' as const) : ('completed' as const) };
    });
    const profile = {
      ...EMPTY_PROFILE,
      tests: [{ date: '2026-01-02T10:00:00.000Z', level: 'A2' as const, justification: 'ok', source: 'ai' as const, score: { correct: 8, total: 12 }, skills: { grammar: 'A2' as const, vocabulary: 'B1' as const, reading: 'A2' as const, writing: 'A1' as const } }],
    };
    const input = buildReflectionInput({ ...DEFAULT_SETTINGS, interests: ' ski ' }, EMPTY_SUMMARY, profile, lessons.reverse(), '2026-01-10');
    expect(input.recentLessons.map((l) => l.day)).toEqual(['2026-01-02', '2026-01-03', '2026-01-04', '2026-01-05', '2026-01-06', '2026-01-07']);
    expect(input.daysSinceLastLesson).toBe(3);
    expect(input.interests).toBe('ski');
    expect(input.skillLevels).toEqual({ grammar: 'A2', vocabulary: 'B1', reading: 'A2', writing: 'A1' });
    expect(input.placementTests).toEqual([expect.objectContaining({ date: '2026-01-02', level: 'A2', justification: 'ok' })]);
  });
});

describe('parsePlan', () => {
  it('cleans a plan and hides the notebook from the writer', () => {
    const plan = parsePlan({ ...PLAN, difficulty: 'impossible', objectives: ['a', '', 3, 'b'], notebook: 'x'.repeat(5000) });
    expect(plan.difficulty).toBe('same');
    expect(plan.objectives).toEqual(['a', 'b']);
    expect(plan.notebook).toHaveLength(2500);
    expect(planForWriter(plan)).not.toHaveProperty('notebook');
    expect(planForWriter(plan)).not.toHaveProperty('assessment');
  });

  it.each([null, 'texte', [], {}, { assessment: 'ok', theme: ' ' }, { theme: 'x' }])('rejects %j', (raw) => {
    expect(() => parsePlan(raw)).toThrow(PlanFormatError);
  });
});

describe('freedom of form', () => {
  const context = buildLessonContext(DEFAULT_SETTINGS, EMPTY_SUMMARY);
  const reflection = reflectionPrompt(buildReflectionInput(DEFAULT_SETTINGS, EMPTY_SUMMARY, EMPTY_PROFILE, [], '2026-01-05'));

  it.each([
    ['with a plan', lessonPrompt(context, planForWriter(parsePlan(PLAN)))],
    ['without a plan', lessonPrompt(context)],
    ['reflection', reflection],
  ])('imposes no lesson template (%s)', (_, prompt) => {
    for (const rule of [/Commence par/i, /placé en dernier/i, /exactement un "free_writing"/i, /2 ou 3 exercices/i, /Varie les types/i, /texte libre final/i, /2 à 4 (objectifs|phrases)/, /0 à 3/]) {
      expect(prompt).not.toMatch(rule);
    }
  });

  it('tells the writer the form is free and the plan comes first', () => {
    const prompt = lessonPrompt(context, planForWriter(parsePlan(PLAN)));
    expect(prompt).toContain('Tu es libre de la forme');
    expect(prompt).toContain('Il prime sur tout le reste');
    expect(prompt).toContain(PLAN.guidance);
  });

  it('accepts lessons of any shape', () => {
    const base = { title: 'Libre', theme: 't', objectives: [], topics: [], vocabulary: [] };
    const meta = { day: '2026-01-05', level: 'A1' as const, createdAt: '2026-01-05T08:00:00.000Z' };
    const writing = { type: 'free_writing', prompt: 'Écris', instructions: 'Raconte ta journée.', guidance: [], minWords: 40 };
    const reading = { type: 'note', prompt: 'Lis', title: 'Dialog', body: 'Hej! Vad heter du?', examples: [] };
    expect(parseLesson({ ...base, exercises: [writing] }, meta).lesson.exercises.map((e) => e.type)).toEqual(['free_writing']);
    expect(parseLesson({ ...base, exercises: [writing, reading, writing] }, meta).lesson.exercises.map((e) => e.type)).toEqual(['free_writing', 'note', 'free_writing']);
  });
});

describe('listening in lessons', () => {
  const LISTENING_LESSON = {
    ...RAW_LESSON,
    exercises: [
      { type: 'multiple_choice', prompt: 'De quoi parle-t-on ?', options: ['a', 'b'], answer: 0, explanation: 'x', clip: '213' },
      { type: 'dictation', prompt: 'Écris', clip: '213', translation: 'Personne.', explanation: 'e' },
      { type: 'dictation', prompt: 'Écris', clip: 'inconnu', translation: '', explanation: '' },
    ],
  };

  function withClips(overrides: Partial<AiProvider> = {}) {
    const base = setup({ generateLesson: vi.fn().mockImplementation(async () => structuredClone(LISTENING_LESSON)), ...overrides });
    const warm = vi.fn();
    const deps: Deps = { ...base.deps, clips: async () => CLIPS, warm };
    return { ...base, deps, warm };
  }

  it('offers recordings to the reflection and the writer, and downloads those the lesson uses', async () => {
    const { deps, provider, warm } = withClips();
    const record = await generateToday(deps);
    const offered = vi.mocked(provider.planLesson).mock.calls[0]![0].audioClips;
    // Level A1: only the short sentences.
    expect(offered.map((c) => c.id).sort()).toEqual(['115', '213', '308']);
    expect(vi.mocked(provider.generateLesson).mock.calls[0]![0].audioClips).toEqual(offered);
    expect(record.lesson.exercises.map((e) => [e.type, e.audio?.id])).toEqual([['multiple_choice', '213'], ['dictation', '213']]);
    expect(warm).toHaveBeenCalledWith(['213']);
  });

  it('stops offering a recording once it was heard in a finished lesson', async () => {
    const { deps, repo, provider } = withClips();
    const record = await generateToday(deps);
    const [first, second] = record.lesson.exercises;
    const results = {
      [first!.id]: { answer: { type: 'multiple_choice' as const, choice: 0 }, evaluation: { verdict: 'correct' as const, correct: true } },
      [second!.id]: { answer: { type: 'dictation' as const, text: 'Ingen var' }, evaluation: { verdict: 'wrong' as const, correct: false } },
    };
    await completeLesson(deps, { ...record, position: 1, results });
    expect((await repo.loadSummary()).heardClips).toEqual(['213']);

    await repo.saveSettings({ ...DEFAULT_SETTINGS, apiKey: 'k', level: 'C1' });
    await generateToday(deps);
    const offered = vi.mocked(provider.planLesson).mock.calls[1]![0];
    expect(offered.audioClips.map((c) => c.id).sort()).toEqual(['115', '213', '308', '900']);
    // Too few recordings in this tiny index to leave the heard one out; what was written is still reported.
    expect(offered.recentLessons[0]!.mistakes[0]).toMatchObject({ question: 'Dictée : Écris', given: 'Ingen var', expected: 'Ingen var i lägenheten.' });
  });

  it('writes lessons without listening when the recordings cannot be listed', async () => {
    const { deps, provider } = withClips();
    const silent = { ...RAW_LESSON, exercises: [...LISTENING_LESSON.exercises, ...RAW_LESSON.exercises] };
    vi.mocked(provider.generateLesson).mockResolvedValue(silent);
    const record = await generateToday({ ...deps, clips: () => Promise.reject(new Error('offline')) });
    expect(vi.mocked(provider.generateLesson).mock.calls[0]![0].audioClips).toBeUndefined();
    // Exercises that need a recording cannot be played and are left out.
    expect(record.lesson.exercises.some((e) => e.audio || e.type === 'dictation')).toBe(false);
    expect(record.lesson.exercises.length).toBeGreaterThan(0);
  });
});

describe('news in lessons', () => {
  const NEWS_LESSON = {
    ...RAW_LESSON,
    exercises: [
      { type: 'multiple_choice', prompt: 'Quels sujets ?', options: ['a', 'b'], answer: 0, explanation: 'x', clip: '', news: 'sr-2907963' },
      { type: 'multiple_choice', prompt: 'Journal inconnu', options: ['a', 'b'], answer: 0, explanation: 'x', clip: '', news: 'sr-0' },
      ...RAW_LESSON.exercises,
    ],
  };
  const at = new Date(1797623700000 + 40 * 3_600_000);

  it('offers the latest bulletins, attaches the chosen one, and does not offer it again', async () => {
    const base = setup({ generateLesson: vi.fn().mockImplementation(async () => structuredClone(NEWS_LESSON)) });
    const news = vi.fn().mockResolvedValue(SR_EPISODES);
    const warm = vi.fn();
    const deps: Deps = { ...base.deps, now: () => at, news, warm };
    const record = await generateToday(deps);
    const offered = vi.mocked(base.provider.planLesson).mock.calls[0]![0].news;
    expect(offered.map((n) => n.id)).toEqual(['sr-2907963', 'sr-2907816']);
    expect(vi.mocked(base.provider.generateLesson).mock.calls[0]![0].news).toEqual(offered);
    const [first] = record.lesson.exercises;
    expect(first!.news).toMatchObject({ id: 'sr-2907963', audioUrl: expect.stringContaining('.mp3') });
    expect(record.lesson.exercises.filter((e) => e.news)).toHaveLength(1);
    expect(warm).toHaveBeenCalledWith(['sr-2907963']);

    const results = Object.fromEntries(
      record.lesson.exercises
        .filter((e) => e.type !== 'note')
        .map((e) => [e.id, { answer: { type: 'multiple_choice' as const, choice: 0 }, evaluation: { verdict: 'correct' as const, correct: true } }]),
    );
    await completeLesson(deps, { ...record, results, position: record.lesson.exercises.length - 1 });
    expect((await base.repo.loadSummary()).heardClips).toEqual(['sr-2907963']);
    await generateToday(deps);
    expect(vi.mocked(base.provider.planLesson).mock.calls[1]![0].news.map((n) => n.id)).not.toContain('sr-2907963');
  });

  it('writes the lesson without news when Sveriges Radio cannot be reached', async () => {
    const base = setup();
    const record = await generateToday({ ...base.deps, now: () => at, news: () => Promise.reject(new Error('offline')) });
    expect(vi.mocked(base.provider.generateLesson).mock.calls[0]![0].news).toBeUndefined();
    expect(record.lesson.title).toBe('Leçon test');
  });

  it('does not ask for the news in demo mode', async () => {
    const base = setup({ name: 'demo' });
    const news = vi.fn();
    await generateToday({ ...base.deps, news });
    expect(news).not.toHaveBeenCalled();
  });
});

describe('an interrupted generation', () => {
  const NOW = new Date(2026, 5, 2, 9, 0);
  const plan = { assessment: 'Bilan.', theme: 'La météo', objectives: ['Dire le temps'], newPoints: [], review: [], difficulty: 'same', guidance: 'Court.', notebook: '' };

  function world() {
    const repo = new Repo(new MemoryStore());
    let fail = true;
    const provider = Object.assign(new DemoProvider(), {
      name: 'claude',
      planLesson: vi.fn().mockResolvedValue(plan),
      generateLesson: vi.fn(async () => {
        if (fail) throw new Error('Connexion impossible. Vérifie ton réseau.');
        return RAW_LESSON;
      }),
    });
    let now = NOW;
    const deps = { repo, provider: () => provider, now: () => now } as unknown as Deps;
    return { repo, provider, deps, recover: () => (fail = false), later: (ms: number) => (now = new Date(NOW.getTime() + ms)) };
  }

  it('resumes from its reflection instead of thinking again', async () => {
    const w = world();
    await expect(generateToday(w.deps)).rejects.toThrow('Connexion impossible');
    expect((await w.repo.loadPendingPlan())?.day).toBe('2026-06-02');
    w.recover();
    const phases: string[] = [];
    const record = await generateToday(w.deps, (p) => phases.push(p));
    expect(w.provider.planLesson).toHaveBeenCalledTimes(1);
    expect(phases).toEqual(['writing']);
    expect(record.lesson.teacherNote).toBe('Bilan.');
    expect(await w.repo.loadPendingPlan()).toBeUndefined();
  });

  it('thinks again when the kept reflection is too old', async () => {
    const w = world();
    await expect(generateToday(w.deps)).rejects.toThrow();
    w.recover();
    w.later(4 * 3600 * 1000);
    await generateToday(w.deps);
    expect(w.provider.planLesson).toHaveBeenCalledTimes(2);
  });

  it('writes a practice session on one rule without reflecting, and reports the writing', async () => {
    const w = world();
    w.recover();
    const onWritten = vi.fn();
    await generateToday(w.deps, undefined, { focus: { rule: 'ordre des mots (V2)', examples: [{ question: 'Traduis', given: 'Idag jag äter', expected: 'Idag äter jag' }] }, onWritten });
    expect(w.provider.planLesson).not.toHaveBeenCalled();
    const [, writerPlan, progress] = w.provider.generateLesson.mock.calls[0] as unknown as [unknown, { theme: string; guidance: string }, unknown];
    expect(writerPlan.theme).toBe('Entraînement : ordre des mots (V2)');
    expect(writerPlan.guidance).toContain('« Idag jag äter » au lieu de « Idag äter jag »');
    expect(progress).toBe(onWritten);
  });
});

describe('the AI service', () => {
  it('is Claude for settings saved before the choice existed', async () => {
    const repo = new Repo(new MemoryStore());
    await repo.saveSettings({ apiKey: 'k' } as never);
    const settings = await repo.loadSettings();
    expect(settings.provider).toBe('claude');
    expect(defaultProvider(settings).name).toBe('claude');
    expect(defaultProvider({ ...settings, provider: 'deepseek' }).name).toBe('deepseek');
    expect(defaultProvider({ ...settings, provider: 'openai' }).name).toBe('openai');
    expect(defaultProvider({ ...settings, apiKey: ' ' }).name).toBe('demo');
  });

  it('keeps each service’s key when switching', async () => {
    const { switchService, DEFAULT_SETTINGS } = await import('../domain/types');
    const claude = { ...DEFAULT_SETTINGS, apiKey: 'sk-ant-1' };
    const deepseek = switchService(claude, 'deepseek');
    expect(deepseek).toMatchObject({ provider: 'deepseek', apiKey: '' });
    const back = switchService({ ...deepseek, apiKey: 'sk-ds' }, 'claude');
    expect(back).toMatchObject({ provider: 'claude', apiKey: 'sk-ant-1' });
    expect(switchService(back, 'deepseek').apiKey).toBe('sk-ds');
  });
});
