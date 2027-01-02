import { describe, expect, it, vi } from 'vitest';
import { DemoProvider } from '../ai/demo';
import type { AiProvider } from '../ai/provider';
import { CLIPS, finishedRecord, RAW_LESSON, RAW_OPEN_LESSON, RIGHT, WRONG } from '../domain/fixtures';
import { buildReflectionInput, parsePlan, PlanFormatError, planForWriter } from '../domain/reflection';
import { EMPTY_PROFILE } from '../domain/placement';
import { DEFAULT_SETTINGS, EMPTY_SUMMARY, lessonId, type Answer, type GradedExercise, type LessonRecord } from '../domain/types';
import { Repo } from '../storage/repo';
import { MemoryStore } from '../storage/store';
import { lessonPrompt, reflectionPrompt } from '../ai/prompts';
import { buildLessonContext } from '../domain/summary';
import { grade } from '../domain/grading';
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
  form: 'decouverte',
  skills: ['gender'],
  listen: [],
  memory: { learner: ['Aime le café.'], teaching: ['Genre des noms fragile.'], threads: [] },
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
    assessLevels: vi.fn(() => Promise.reject(new Error('none'))),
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
      expect.objectContaining({ today: '2026-01-05', lessonsCompleted: 0, daysSinceLastLesson: null, recentLessons: [], memory: { learner: [], teaching: [], threads: [] }, journal: [], minutes: 15 }),
    );
    const [, plan] = vi.mocked(provider.generateLesson).mock.calls[0]!;
    expect(plan).toEqual({
      theme: 'Au café',
      form: 'decouverte',
      objectives: ['Commander une boisson'],
      newPoints: ['vill ha'],
      review: ['en / ett : raté 2 fois'],
      skills: ['gender'],
      difficulty: 'same',
      guidance: 'Deux exercices sur en / ett, texte libre : commander.',
    });
    expect(record.lesson.teacherNote).toBe(PLAN.assessment);
    expect(record.lesson.form).toBe('decouverte');
    expect(record.lesson.newPoints).toEqual(['vill ha']);
    expect((await repo.loadSummary()).memory).toEqual(PLAN.memory);
  });

  it('gives the next reflection the detail of past lessons and its own notebook', async () => {
    const { deps, repo, provider, clock } = setup();
    await finish(deps, await generateToday(deps), { ...RIGHT, ...WRONG });
    expect((await repo.loadSummary()).memory).toEqual(PLAN.memory);

    clock.date = new Date(2026, 0, 8, 9);
    await generateToday(deps);
    const input = vi.mocked(provider.planLesson).mock.calls[1]![0];
    expect(input).toMatchObject({
      today: '2026-01-08',
      lessonsCompleted: 1,
      daysSinceLastLesson: 3,
      lessonsAlreadyDoneToday: 0,
      memory: PLAN.memory,
      forbiddenForm: 'decouverte',
      recentForms: ['decouverte'],
    });
    expect(input.recentLessons).toHaveLength(1);
    expect(input.recentLessons[0]).toMatchObject({ day: '2026-01-05', title: 'Leçon test', recap: 'Bilan IA', form: 'decouverte' });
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
    expect(await repo.loadSummary()).toMatchObject({ lessonsCompleted: 1, memory: PLAN.memory });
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

  it('ignores unfinished lessons, rereads the three most recent, keeps a line on the others, and adds test results', () => {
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
    expect(input.recentLessons.map((l) => l.day)).toEqual(['2026-01-05', '2026-01-06', '2026-01-07']);
    expect(input.journal).toHaveLength(4);
    expect(input.journal[0]).toMatch(/^01-01 · /);
    expect(input.daysSinceLastLesson).toBe(3);
    expect(input.interests).toBe('ski');
    expect(input.skillLevels).toEqual({ grammar: 'A2', vocabulary: 'B1', reading: 'A2', writing: 'A1' });
    expect(input.placementTests).toEqual([expect.objectContaining({ date: '2026-01-02', level: 'A2', justification: 'ok' })]);
  });
});

describe('parsePlan', () => {
  it('cleans a plan and keeps the memory from the writer', () => {
    const plan = parsePlan({ ...PLAN, difficulty: 'impossible', objectives: ['a', '', 3, 'b'], form: 'inconnue', memory: { learner: Array.from({ length: 80 }, (_, i) => `fait ${i} ${'x'.repeat(400)}`) } }, { learner: [], teaching: ['avant'], threads: [] });
    expect(plan.difficulty).toBe('same');
    expect(plan.objectives).toEqual(['a', 'b']);
    expect(plan.form).toBeUndefined();
    expect(plan.memory.learner).toHaveLength(30);
    expect(plan.memory.learner[0]!.length).toBeLessThanOrEqual(240);
    // A part the tutor left out keeps what it held.
    expect(plan.memory.teaching).toEqual(['avant']);
    expect(planForWriter(plan)).not.toHaveProperty('memory');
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

describe('the skill book and the memory across lessons', () => {
  const TAGGED = () => {
    const raw = structuredClone(RAW_LESSON) as { exercises: Record<string, unknown>[] };
    raw.exercises[1]!.skills = ['gender'];
    raw.exercises[2]!.skills = ['definite', 'not-a-rule'];
    return raw;
  };

  it('files a finished lesson rule by rule, and names what was broken', async () => {
    const { deps, repo } = setup({ generateLesson: vi.fn().mockImplementation(async () => TAGGED()) });
    const record = await generateToday(deps);
    const [, quiz, blank] = record.lesson.exercises;
    expect(quiz!.skills).toEqual(['gender']);
    const done = await finish(deps, record, { ...RIGHT, [blank!.id]: { type: 'fill_blank', text: 'faux' } });
    expect(done.recap).toMatchObject({ skills: ['definite'], weakPoints: ['Forme définie du nom (-en, -et, -na)'] });
    const summary = await repo.loadSummary();
    expect(summary.skills).toMatchObject({ gender: { ok: [1, 0, 0], run: 1 }, definite: { ko: [0, 1, 0], run: 0 } });
    expect(summary.weakPoints).toEqual([expect.objectContaining({ label: 'Forme définie du nom (-en, -et, -na)', count: 1 })]);
  });

  it('gives the tutor the skill book, the words to bring back and the forbidden form', async () => {
    const { deps, repo, provider, clock } = setup({ generateLesson: vi.fn().mockImplementation(async () => TAGGED()) });
    const record = await generateToday(deps);
    await finish(deps, record, { ...RIGHT, [record.lesson.exercises[2]!.id]: { type: 'fill_blank', text: 'faux' } });
    await repo.saveCards([{ target: 'en katt', native: 'un chat', level: 1, lapses: 3, source: 'lesson', last: '2026-01-01' }]);
    clock.date = new Date(2026, 0, 8, 9);
    await generateToday(deps);
    const input = vi.mocked(provider.planLesson).mock.calls.at(-1)![0];
    expect(input.skills.map((s) => [s.id, s.status, s.next])).toEqual([['definite', 'fragile', 'guided'], ['gender', 'recognised', 'guided']]);
    expect(input.unmetSkills).toContain('v2 : Verbe en deuxième position (V2)');
    expect(input.vocabulary).toMatchObject({ reuse: ['en katt (un chat)'], hard: ['en katt'] });
    expect(input.forbiddenForm).toBe('decouverte');
    // The same form again: the tutor is asked once more, then its plan is taken.
    expect(provider.planLesson).toHaveBeenCalledTimes(3);
    const [context] = vi.mocked(provider.generateLesson).mock.calls.at(-1)!;
    expect(context.reuseWords).toEqual(['en katt (un chat)']);
    expect(context.skills).toContain('gender : Genre des noms : en ou ett');
  });

  it('starts the skill book from the earlier error notebook, under the names of the rules', async () => {
    const { deps, repo } = setup();
    const old = finishedRecord(RIGHT, '2026-01-02');
    await repo.saveLesson({ ...old, recap: { source: 'ai', summary: 's', mistakes: [], advice: [], weakPoints: ['articles en / ett', 'autre chose'] } });
    await repo.saveSummary({ ...(await repo.loadSummary()), weakPoints: [{ label: 'articles en / ett', count: 2, lastSeen: '2026-01-02' }, { label: 'accord genre en / ett', count: 1, lastSeen: '2026-01-01' }, { label: 'autre chose', count: 1, lastSeen: '2026-01-01' }], notebook: 'Élève sérieux.\nAime l’escalade.' });
    await generateToday(deps);
    const summary = await repo.loadSummary();
    expect(summary.weakPoints).toEqual([{ label: 'Genre des noms : en ou ett', count: 3, lastSeen: '2026-01-02' }, { label: 'autre chose', count: 1, lastSeen: '2026-01-01' }]);
    expect(summary.skills!.gender).toMatchObject({ ko: [0, 3, 0] });
    expect((await repo.loadLesson('2026-01-02'))!.recap!.weakPoints).toEqual(['Genre des noms : en ou ett', 'autre chose']);
  });

  it('starts the memory from the earlier notebook, and stays small however many lessons were done', async () => {
    const { deps, repo, provider, clock } = setup();
    await repo.saveSummary({ ...(await repo.loadSummary()), notebook: 'Élève sérieux.\nAime l’escalade.' });
    await generateToday(deps);
    expect(vi.mocked(provider.planLesson).mock.calls[0]![0].memory.teaching).toEqual(['Élève sérieux.', 'Aime l’escalade.']);

    const sizes: number[] = [];
    for (const count of [10, 120]) {
      const lessons = Array.from({ length: count }, (_, i) => {
        const day = new Date(2025, 0, 1 + i).toISOString().slice(0, 10);
        const record = finishedRecord({ ...RIGHT, ...WRONG }, day);
        return { ...record, status: 'completed' as const, lesson: { ...record.lesson, createdAt: `${day}T08:00:00.000Z`, form: 'atelier' } };
      });
      for (const lesson of lessons) await repo.saveLesson(lesson);
      clock.date = new Date(2026, 5, 1 + count, 9);
      await generateToday(deps);
      const input = vi.mocked(provider.planLesson).mock.calls.at(-1)![0];
      expect(input.recentLessons).toHaveLength(3);
      expect(input.journal.length).toBeLessThanOrEqual(40);
      sizes.push(JSON.stringify(input).length);
    }
    // Twelve times the lessons: the journal is capped, the rest does not grow.
    expect(sizes[1]! - sizes[0]!).toBeLessThan(4000);
  });
});

describe('what the app adds to a lesson by itself', () => {
  /** Plays the lesson as it was generated, extra exercises included, with these answers. */
  async function play(deps: Deps, record: LessonRecord, answers: Record<string, Answer>) {
    const results = Object.fromEntries(
      record.lesson.exercises.flatMap((e) => (e.type === 'note' || !answers[e.id] ? [] : [[e.id, { answer: answers[e.id]!, evaluation: grade(e, answers[e.id]!) }]])),
    );
    return completeLesson(deps, { ...record, position: record.lesson.exercises.length - 1, results });
  }

  it('brings a failed sentence back two days later, asking the tutor for a new one each time', async () => {
    const { deps, repo, provider, clock } = setup();
    // Quiz choices stay in the order they were written.
    deps.random = () => 0.999;
    const first = await generateToday(deps);
    const blank = first.lesson.exercises[2]!;
    await finish(deps, first, { ...RIGHT, [blank.id]: { type: 'fill_blank', text: 'faux' } });
    expect((await repo.loadSummary()).repairs).toEqual([expect.objectContaining({ id: '1', step: 0, due: '2026-01-07' })]);

    // The next day: too early.
    clock.date = new Date(2026, 0, 6, 9);
    const second = await generateToday(deps);
    expect(second.lesson.exercises.some((e) => e.repair)).toBe(false);
    await finish(deps, second);

    // Two days later the tutor is asked for a new sentence on the same point; without one, the old one is served,
    // with a reminder that does not give its answer away.
    clock.date = new Date(2026, 0, 7, 9);
    const third = await generateToday(deps);
    expect(vi.mocked(provider.generateLesson).mock.calls.at(-1)![0].repairs).toEqual([expect.objectContaining({ id: '1', type: 'fill_blank', given: expect.stringContaining('faux') })]);
    expect(third.lesson.exercises[0]).toMatchObject({ id: 'r1', repair: '1', type: 'fill_blank', recall: { day: '2026-01-05', given: expect.stringContaining('faux') } });
    expect(third.lesson.exercises[0]!.recall!.expected).toBeUndefined();
    await play(deps, third, { ...RIGHT, r1: { type: 'fill_blank', text: (blank as { answers: string[] }).answers[0]! } });
    expect((await repo.loadSummary()).repairs).toEqual([expect.objectContaining({ id: '1', step: 1, due: '2026-01-12' })]);

    // Five days later it comes back again.
    clock.date = new Date(2026, 0, 12, 9);
    const fourth = await generateToday(deps);
    expect(vi.mocked(provider.generateLesson).mock.calls.at(-1)![0].repairs).toEqual([expect.objectContaining({ id: '1', type: 'fill_blank' })]);
    expect(fourth.lesson.exercises[0]).toMatchObject({ repair: '1' });
  });

  it('opens with a quick round on the gender of the nouns already met, and counts a missed article against the word', async () => {
    const { deps, repo } = setup();
    deps.random = () => 0.999;
    await repo.saveCards(['en bok', 'ett hus', 'ett råd', 'en katt', 'att gå'].map((target) => ({ target, native: `fr ${target}`, level: 1 as const, lapses: 0, source: 'lesson' as const, last: '2026-01-04' })));
    const record = await generateToday(deps);
    const round = record.lesson.exercises[0]!;
    expect(round).toMatchObject({ id: 'g1', type: 'gender', choices: ['en', 'ett'] });
    if (round.type !== 'gender') throw new Error('no round');
    expect(round.items).toHaveLength(4);
    const picks = round.items.map((item, i) => (i === 0 ? 1 - item.answer : item.answer));
    const done = await play(deps, record, { ...RIGHT, g1: { type: 'gender', picks } });
    expect(done.results.g1!.evaluation.verdict).toBe('partial');
    const missed = (await repo.loadCards()).filter((c) => c.lapses > 0);
    expect(missed.map((c) => c.target)).toEqual([`${round.choices[round.items[0]!.answer]} ${round.items[0]!.word}`]);
    expect((await repo.loadSummary()).skills!.gender).toMatchObject({ ko: [1, 0, 0] });
  });

  it('tells how many of the words it asked to bring back the lesson used', async () => {
    const { deps, repo } = setup();
    await repo.saveCards([{ target: 'hej', native: 'bonjour', level: 1, lapses: 2, source: 'lesson', last: '2026-01-01' }, { target: 'ett flygplan', native: 'un avion', level: 1, lapses: 2, source: 'lesson', last: '2026-01-01' }]);
    const record = await generateToday(deps);
    expect(record.lesson.reused).toEqual({ asked: 2, used: 1 });
  });
});

describe('the checkpoint, every seventh lesson', () => {
  it('is written to a fixed plan, carries nothing added, and ends on the tutor\'s verdict', async () => {
    const { deps, repo, provider, clock } = setup();
    await repo.saveSummary({ ...(await repo.loadSummary()), lessonsCompleted: 6 });
    await repo.saveCards(['en bok', 'ett hus', 'ett råd', 'en katt'].map((target) => ({ target, native: 'x', level: 1 as const, lapses: 0, source: 'lesson' as const })));
    const record = await generateToday(deps);
    expect(vi.mocked(provider.planLesson).mock.calls[0]![0].checkpointDue).toBe(true);
    const plan = vi.mocked(provider.generateLesson).mock.calls[0]![1]!;
    expect(plan.guidance).toContain('LEÇON BILAN');
    expect(plan.theme).toBe('Au café');
    expect(record.lesson.form).toBe('bilan');
    expect(record.lesson.exercises.some((e) => e.type === 'gender')).toBe(false);

    // The learner has no sub-levels yet: the tutor gives them, each within a step of the level set by hand.
    vi.mocked(provider.assessLevels).mockResolvedValueOnce({
      reasoning: '…',
      levels: { reading: 'B1', listening: 'A1', rules: 'A1', writing: 'C2' },
      trends: { reading: 'up', listening: 'flat', rules: 'flat', writing: 'flat' },
      comment: 'Tu comprends mieux que tu n’écris.',
    });
    const level = (await repo.loadSettings()).level;
    expect(level).toBe('A1');
    const done = await finish(deps, record);
    const asked = vi.mocked(provider.assessLevels).mock.calls[0]![0];
    expect(asked.levels).toBeUndefined();
    expect(asked.checkpoint.length).toBeGreaterThan(0);
    let summary = await repo.loadSummary();
    expect(summary.levels).toEqual({ reading: 'A2', listening: 'A1', rules: 'A1', writing: 'A2' });
    expect(done.assessment?.before).toBeUndefined();
    expect(done.assessment?.comment).toContain('Tu comprends mieux');
    // Two parts at A2 and two at A1: the overall level stays at the lower one.
    expect((await repo.loadSettings()).level).toBe('A1');

    // Seven lessons later the tutor moves one sub-level up, and the overall level follows.
    await repo.saveSummary({ ...summary, lessonsCompleted: 13 });
    clock.date = new Date(2026, 0, 6, 9);
    const next = await generateToday(deps);
    expect(vi.mocked(provider.planLesson).mock.calls.at(-1)![0].levels).toEqual(summary.levels);
    expect(vi.mocked(provider.generateLesson).mock.calls.at(-1)![0].skillLevels).toEqual(summary.levels);
    vi.mocked(provider.assessLevels).mockResolvedValueOnce({
      levels: { reading: 'A2', listening: 'A2', rules: 'A1', writing: 'A2' },
      trends: { reading: 'strong_up', listening: 'flat', rules: 'up', writing: 'down' },
      comment: 'Ton oreille a suivi.',
    });
    const second = await finish(deps, next);
    expect(vi.mocked(provider.assessLevels).mock.calls[1]![0].levels).toEqual(summary.levels);
    expect(vi.mocked(provider.assessLevels).mock.calls[1]![0].previous).toHaveLength(1);
    summary = await repo.loadSummary();
    expect(summary.levels?.listening).toBe('A2');
    expect(summary.assessments).toHaveLength(2);
    expect(second.assessment).toMatchObject({ globalBefore: 'A1', global: 'A2', trends: { reading: 'strong_up', listening: 'strong_up', rules: 'up', writing: 'down' } });
    expect((await repo.loadSettings()).level).toBe('A2');

    // A tutor that cannot be reached leaves everything as it is.
    await repo.saveSummary({ ...summary, lessonsCompleted: 20 });
    clock.date = new Date(2026, 0, 7, 9);
    const third = await finish(deps, await generateToday(deps));
    expect(third.assessment).toBeUndefined();
    expect((await repo.loadSummary()).levels).toEqual(summary.levels);
  });
});

describe('a quiz answered by the length of its options', () => {
  const quiz = (id: string, right: string) => ({ id, type: 'multiple_choice' as const, prompt: 'p', options: ['court', right, 'bref'], answer: 1 });
  const blank = (id: string) => ({ id, type: 'fill_blank' as const, prompt: 'p', sentence: 'a ___', answers: ['b'] });

  it('is taken out of the lesson, unless that leaves too little', async () => {
    const { dropGuessable } = await import('./lessons');
    const lesson = { ...parseLesson(structuredClone(RAW_LESSON), { day: '2026-01-05', level: 'A1' }).lesson };
    lesson.exercises = [quiz('a', 'une réponse nettement plus longue que les autres'), quiz('b', 'moyen'), blank('c'), blank('d'), blank('e')];
    expect(dropGuessable(lesson)).toBe(1);
    expect(lesson.exercises.map((e) => e.id)).toEqual(['b', 'c', 'd', 'e']);
    lesson.exercises = [quiz('a', 'une réponse nettement plus longue que les autres'), blank('c'), blank('d')];
    expect(dropGuessable(lesson)).toBe(0);
    expect(lesson.exercises).toHaveLength(3);
  });
});

describe('what the tutor is told about length and stubborn mistakes', () => {
  it('holds the lesson to its number of screens, the app’s own included', async () => {
    const provider = { name: 'claude', planLesson: vi.fn().mockResolvedValue(null), generateLesson: vi.fn().mockImplementation(async () => structuredClone(RAW_LESSON)) } as unknown as AiProvider;
    const repo = new Repo(new MemoryStore());
    await repo.saveSettings({ ...DEFAULT_SETTINGS, apiKey: 'k', lessonLength: 'short' });
    await generateToday({ repo, provider: () => provider, now: () => new Date(2026, 0, 5, 9) });
    expect(vi.mocked(provider.generateLesson).mock.calls[0]![0].screens).toBe(7);
    expect(vi.mocked(provider.planLesson).mock.calls[0]![0].screens).toBe(7);
  });

  it('tells the tutor of a mistake made again twice, and no longer replays it', async () => {
    const provider = { name: 'claude', planLesson: vi.fn().mockResolvedValue(null), generateLesson: vi.fn().mockImplementation(async () => structuredClone(RAW_LESSON)) } as unknown as AiProvider;
    const repo = new Repo(new MemoryStore());
    await repo.saveSettings({ ...DEFAULT_SETTINGS, apiKey: 'k' });
    const exercise = { id: 'e2', type: 'fill_blank', prompt: 'p', sentence: 'Jag ___ inte.', answers: ['äter'], skills: ['v2'] } as GradedExercise;
    await repo.saveSummary({ ...(await repo.loadSummary()), repairs: [{ id: '1', exercise, day: '2026-01-01', step: 0, due: '2026-01-03', fails: 2, given: 'Jag inte äter.' }] });
    const record = await generateToday({ repo, provider: () => provider, now: () => new Date(2026, 0, 5, 9) });
    expect(vi.mocked(provider.planLesson).mock.calls[0]![0].stuck).toEqual([{ skill: 'v2', expected: 'Jag äter inte.', given: 'Jag inte äter.', failedTimes: 3 }]);
    expect(vi.mocked(provider.generateLesson).mock.calls[0]![0].repairs).toBeUndefined();
    expect(record.lesson.exercises.some((e) => e.repair)).toBe(false);
  });
});
