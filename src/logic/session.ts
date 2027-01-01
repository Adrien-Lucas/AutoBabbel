import { t } from '../i18n';
import { AiError } from '../ai/provider';
import type { NativeBridge } from './platform';
import { serviceOf } from '../domain/types';
import type { Http } from '../ai/compat';
import type { Remote } from './remote';
import type { Line } from '../domain/conversation';
import type { Clip } from '../domain/listening';
import type { AiProvider } from '../ai/provider';
import type { Answer, ConversationExercise, Evaluation, GradedExercise, Lesson, LessonRecord, Settings } from '../domain/types';
import type { Repo } from '../storage/repo';
import type { GenerateOptions, GenerationPhase } from './lessons';

export type { GenerateOptions, GenerationPhase } from './lessons';

export interface Deps {
  repo: Repo;
  /** True in the real app: a device with no data is asked a few questions first. */
  onboarding?: boolean;
  /** Picks the AI for the current settings. */
  provider: (settings: Settings) => AiProvider;
  now: () => Date;
  /** Source of chance, for tests to fix. */
  random?: () => number;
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
    assessLevels: async (input) => (await real()).assessLevels(input),
    explainWord: async (input) => (await real()).explainWord(input),
    pictureWords: async (words) => {
      const ask = (await real()).pictureWords;
      if (!ask) throw new AiError('no pictures');
      return ask.call(await real(), words);
    },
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


/*
 * Planning, writing and closing a lesson is the largest part of the app's
 * logic, and none of it is needed to start: it is fetched at the first use.
 */
const lessons = () => import('./lessons');

export const generateToday = async (deps: Deps, onPhase?: (phase: GenerationPhase) => void, options?: GenerateOptions): Promise<LessonRecord> =>
  (await lessons()).generateToday(deps, onPhase, options);
export const dropLesson = async (deps: Deps, record: LessonRecord): Promise<void> => (await lessons()).dropLesson(deps, record);
export const gradeOpenAnswer = async (deps: Deps, lesson: Lesson, exercise: GradedExercise, answer: Answer): Promise<Evaluation> =>
  (await lessons()).gradeOpenAnswer(deps, lesson, exercise, answer);
export const converseLine = async (deps: Deps, lesson: Lesson, exercise: ConversationExercise, lines: Line[]): Promise<string> =>
  (await lessons()).converseLine(deps, lesson, exercise, lines);
export const completeLesson = async (deps: Deps, record: LessonRecord): Promise<LessonRecord> => (await lessons()).completeLesson(deps, record);
