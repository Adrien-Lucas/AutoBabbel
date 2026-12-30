import { t } from '../i18n';
import { AiError } from '../ai/provider';
import type { NativeBridge } from './platform';
import { serviceOf } from '../domain/types';
import type { Http } from '../ai/compat';
import { focusPlan, type Focus } from '../domain/focus';
import type { Remote } from './remote';
import { learnerTurns, parseReply, type Line } from '../domain/conversation';
import type { ConversationExercise } from '../domain/types';
import { addWords, hardWords } from '../domain/review';
import { parseNews, parseTranscript } from '../domain/news';
import { clipMap, lessonClips, pickClips, type Clip } from '../domain/listening';
import type { AiProvider } from '../ai/provider';
import { generateValidated } from '../ai/retry';
import { dayKey } from '../domain/day';
import { buildGradeInput, parseGrade } from '../domain/grading';
import { latestResult } from '../domain/placement';
import { buildReflectionInput, parsePlan, planForWriter, type LessonPlan } from '../domain/reflection';
import { gradedExercises, isFinished, newRecord } from '../domain/progress';
import { buildRecapInput, localRecap, parseRecap } from '../domain/recap';
import { advance, streakFromHistory } from '../domain/streak';
import { buildLessonContext, renamePoints, updateSummary } from '../domain/summary';
import type { Answer, Evaluation, GradedExercise, Lesson, LessonRecord, Recap, Settings } from '../domain/types';
import { parseLesson } from '../domain/validate';
import type { Repo } from '../storage/repo';

export interface Deps {
  repo: Repo;
  /** True in the real app: a device with no data is asked a few questions first. */
  onboarding?: boolean;
  /** Picks the AI for the current settings. */
  provider: (settings: Settings) => AiProvider;
  now: () => Date;
  /** The recordings available for listening exercises. Absent: lessons have none. */
  clips?: () => Promise<Clip[]>;
  /** Called with the recordings of a new lesson, to download them ahead. */
  warm?: (ids: string[]) => void;
  /** The raw answer of Sveriges Radio's API listing its latest news bulletins. */
  news?: () => Promise<unknown>;
  /** The private repository lessons are prepared in, when a token is set and the app is served from GitHub. */
  remote?: (settings: Settings) => Remote | undefined;
  /** The bridge to the phone, inside the Android app only. */
  native?: () => Promise<NativeBridge> | undefined;
  /** The published automatic transcript of one bulletin, if any. */
  transcript?: (id: string) => Promise<unknown>;
}

/**
 * The real provider, loaded with its prompts only when the AI is first
 * called: none of it is needed to start the app.
 */
function lazy(name: AiProvider['name'], load: () => Promise<AiProvider>): AiProvider {
  let loaded: Promise<AiProvider> | undefined;
  const real = () => (loaded ??= load());
  return {
    name,
    planLesson: async (input) => (await real()).planLesson(input),
    generateLesson: async (context, plan, onText) => (await real()).generateLesson(context, plan, onText),
    generateRecap: async (input) => (await real()).generateRecap(input),
    gradeAnswer: async (input) => (await real()).gradeAnswer(input),
    generateTestStage: async (input) => (await real()).generateTestStage(input),
    evaluateTest: async (input) => (await real()).evaluateTest(input),
    generateReward: async (input) => (await real()).generateReward(input),
    explainWord: async (input) => (await real()).explainWord(input),
    converse: async (input) => (await real()).converse(input),
  };
}

/** Whether the built-in example lessons fit the languages in use. */
export const hasDemo = (settings: Pick<Settings, 'learning' | 'appLang'>): boolean => settings.learning === 'sv' && settings.appLang === 'fr';

/** `http` replaces the browser's own requests for the services that need it: the Android app passes one. */
export function defaultProvider(settings: Settings, http?: Http): AiProvider {
  const key = settings.apiKey.trim();
  if (!key) {
    if (hasDemo(settings)) return lazy('demo', () => import('../ai/demo').then((m) => new m.DemoProvider(700)));
    // The example lessons teach Swedish in French: any other pair needs a real AI.
    return lazy('demo', () => Promise.reject(new AiError(t('Branche une IA dans les Réglages pour apprendre cette langue.'))));
  }
  const service = serviceOf(settings.provider);
  if (service === 'claude') return lazy('claude', () => import('../ai/claude').then((m) => new m.ClaudeProvider(key)));
  return lazy(service, () => import('../ai/compat').then((m) => new m.CompatProvider(service === 'openai' ? m.OPENAI : m.DEEPSEEK, key, http)));
}

function parsePlanOrNone(raw: unknown): LessonPlan | undefined {
  try {
    return parsePlan(raw);
  } catch {
    return undefined;
  }
}

export type GenerationPhase = 'reflecting' | 'writing';

/**
 * The lesson to play now: the unfinished one of today if there is one,
 * otherwise a new lesson. A day can hold several lessons.
 *
 * With the AI, a new lesson is written in two steps: the tutor first reads the
 * learner's whole file and decides what the lesson should be, then writes it.
 * If the reflection fails, the lesson is written without a plan.
 */
export interface GenerateOptions {
  /** A practice session on one recurring mistake, in place of the tutor's own choice. */
  focus?: Focus;
  /** Told how many characters of the lesson have been written so far. */
  onWritten?: (chars: number) => void;
}

/** A reflection is reused for this long when the writing that followed it did not finish. */
const PLAN_KEPT_MS = 3 * 3600 * 1000;

export async function generateToday(deps: Deps, onPhase?: (phase: GenerationPhase) => void, options: GenerateOptions = {}): Promise<LessonRecord> {
  const day = dayKey(deps.now());
  const latest = await deps.repo.loadLesson(day);
  if (latest?.status === 'in_progress') return latest;

  const settings = await deps.repo.loadSettings();
  const summary = await deps.repo.loadSummary();
  const profile = await deps.repo.loadProfile();
  const provider = deps.provider(settings);
  const index = (await deps.clips?.().catch(() => [])) ?? [];
  const candidates = pickClips(index, settings.level, summary.heardClips ?? [], undefined, undefined, summary.badClips ?? []);
  // The built-in demo lessons are fixed: no need to ask for today's news.
  const news =
    provider.name === 'demo' || !deps.news
      ? []
      : parseNews(await deps.news().catch(() => null), deps.now(), summary.heardClips ?? []);
  if (deps.transcript) {
    await Promise.all(
      news.map(async (n) => {
        const transcript = parseTranscript(await deps.transcript!(n.id).catch(() => null));
        if (transcript) n.transcript = transcript;
      }),
    );
  }
  const context = buildLessonContext(settings, summary, latestResult(profile)?.skills, candidates, news);

  let plan: LessonPlan | undefined;
  const { focus } = options;
  // An interrupted generation (page reloaded, connection lost) resumes from its reflection.
  const kept = focus ? undefined : await deps.repo.loadPendingPlan();
  if (kept && kept.day === day && deps.now().getTime() - Date.parse(kept.at) < PLAN_KEPT_MS) plan = parsePlanOrNone(kept.plan);
  if (provider.name !== 'demo' && !plan && !focus) {
    const hard = hardWords(await deps.repo.loadCards());
    onPhase?.('reflecting');
    try {
      const input = buildReflectionInput(settings, summary, profile, await deps.repo.listLessons(), day, candidates, news);
      if (hard.length > 0) input.hardWords = hard;
      plan = await generateValidated(() => provider.planLesson(input), parsePlan);
      await deps.repo.savePendingPlan({ day, at: deps.now().toISOString(), plan });
    } catch {
      // No plan: the lesson is written from the compact profile alone.
    }
  }

  onPhase?.('writing');
  const id = await deps.repo.nextLessonId(day);
  const { lesson } = await generateValidated(
    () => {
      const writerPlan = focus ? focusPlan(focus) : plan ? planForWriter(plan) : undefined;
      if (options.onWritten) return provider.generateLesson(context, writerPlan, options.onWritten);
      return writerPlan ? provider.generateLesson(context, writerPlan) : provider.generateLesson(context);
    },
    (raw) => parseLesson(raw, { day, level: settings.level, createdAt: deps.now().toISOString() }, clipMap(index), new Map(news.map((n) => [n.id, n]))),
  );
  if (id !== day) lesson.id = id;
  if (plan) {
    lesson.teacherNote = plan.assessment;
    if (plan.notebook) await deps.repo.saveSummary({ ...summary, notebook: plan.notebook });
  }
  const record = newRecord(lesson);
  await deps.repo.saveLesson(record);
  if (plan) await deps.repo.clearPendingPlan();
  deps.warm?.(lessonClips(lesson));
  return record;
}

/** Abandons an unfinished lesson. Nothing of it is kept; finished lessons cannot be dropped. */
export async function dropLesson(deps: Deps, record: LessonRecord): Promise<void> {
  if (record.status === 'completed') return;
  await deps.repo.deleteLesson(record);
}

/** Asks the AI to grade an open answer. Throws when the AI is unreachable or answers nonsense twice. */
export async function gradeOpenAnswer(
  deps: Deps,
  lesson: Lesson,
  exercise: GradedExercise,
  answer: Answer,
): Promise<Evaluation> {
  const provider = deps.provider(await deps.repo.loadSettings());
  const input = buildGradeInput(exercise, answer, lesson.level);
  return generateValidated(() => provider.gradeAnswer(input), parseGrade);
}

/** The tutor's next line in a conversation exercise. */
export async function converseLine(deps: Deps, lesson: Lesson, exercise: ConversationExercise, lines: Line[]): Promise<string> {
  const provider = deps.provider(await deps.repo.loadSettings());
  const input = {
    level: lesson.level,
    scenario: exercise.scenario,
    partner: exercise.partner,
    goals: exercise.goals,
    lines,
    turnsLeft: Math.max(0, exercise.turns - learnerTurns(lines)),
  };
  return generateValidated(() => provider.converse(input), parseReply);
}

/** Second chance for answers saved without correction. Those that fail again stay pending. */
async function gradePending(deps: Deps, record: LessonRecord): Promise<LessonRecord> {
  const results = { ...record.results };
  for (const exercise of gradedExercises(record.lesson)) {
    const result = results[exercise.id];
    if (result?.evaluation.verdict !== 'pending') continue;
    try {
      const evaluation = await gradeOpenAnswer(deps, record.lesson, exercise, result.answer);
      results[exercise.id] = { ...result, evaluation };
    } catch {
      // Still unreachable: the answer stays uncorrected and out of the score.
    }
  }
  return { ...record, results };
}

/**
 * Closes a finished lesson: writes the recap, folds the lesson into the
 * learner summary and stores everything. If the AI recap fails, a plain local
 * recap is used so the lesson is never lost.
 */
export async function completeLesson(deps: Deps, record: LessonRecord): Promise<LessonRecord> {
  if (record.status === 'completed' || !isFinished(record)) return record;
  record = await gradePending(deps, record);

  const settings = await deps.repo.loadSettings();
  const input = buildRecapInput(record, (await deps.repo.loadSummary()).weakPoints.map((w) => w.label));
  let recap: Recap;
  try {
    const provider = deps.provider(settings);
    recap = await generateValidated(
      () => provider.generateRecap(input),
      (raw) => parseRecap(raw, input),
    );
  } catch {
    recap = localRecap(input);
  }

  const completed: LessonRecord = {
    ...record,
    status: 'completed',
    completedAt: deps.now().toISOString(),
    recap,
  };
  const summary = await deps.repo.loadSummary();
  // Read before this lesson is saved as completed, so today is not counted twice.
  const before = summary.streak ?? streakFromHistory(
    (await deps.repo.listLessons()).filter((l) => l.status === 'completed').map((l) => l.lesson.day),
    settings,
  );
  const streak = advance(before, dayKey(deps.now()), settings);
  await deps.repo.saveSummary({ ...updateSummary(summary, completed, recap), streak });
  await deps.repo.saveLesson(completed);
  // Labels that were merged are renamed in past recaps too, so their mistakes follow.
  if (recap.merges?.length) {
    const dropped = new Set(recap.merges.flatMap((m) => m.drop));
    for (const past of await deps.repo.listLessons()) {
      if (past.recap?.weakPoints.some((w) => dropped.has(w))) {
        await deps.repo.saveLesson({ ...past, recap: { ...past.recap, weakPoints: renamePoints(past.recap.weakPoints, recap.merges) } });
      }
    }
  }
  await deps.repo.saveCards(addWords(await deps.repo.loadCards(), completed.lesson.vocabulary, 'lesson'));
  return completed;
}
