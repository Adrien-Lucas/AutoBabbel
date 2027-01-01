import type { ConverseInput } from '../domain/conversation';
import type { GradeInput } from '../domain/grading';
import type { AssessmentInput } from '../domain/assess';
import type { EvaluationInput, StageInput } from '../domain/placement';
import type { planForWriter, ReflectionInput } from '../domain/reflection';
import type { RecapInput } from '../domain/recap';
import type { RewardInput } from '../domain/reward';
import type { LessonContext } from '../domain/summary';
import type { WordInput } from '../domain/word';

export type WriterPlan = ReturnType<typeof planForWriter>;

/**
 * Source of AI-written content. Every call returns raw JSON: the app validates
 * it and never trusts its shape.
 */
export interface AiProvider {
  readonly name: 'demo' | 'claude' | 'openai' | 'deepseek';
  /** Reads the learner's file and decides what the next lesson should be. */
  planLesson(input: ReflectionInput): Promise<unknown>;
  /** Writes the lesson, following the plan when there is one. */
  /** `onText` is told how many characters of the lesson have been written so far, when the AI can tell. */
  generateLesson(context: LessonContext, plan?: WriterPlan, onText?: (chars: number) => void): Promise<unknown>;
  generateRecap(input: RecapInput): Promise<unknown>;
  /** Grades one open answer: translation, error correction or free writing. */
  gradeAnswer(input: GradeInput): Promise<unknown>;
  /** Writes one stage of the placement test, aimed at a level. */
  generateTestStage(input: StageInput): Promise<unknown>;
  /** Rates a finished placement test. */
  evaluateTest(input: EvaluationInput): Promise<unknown>;
  /** Writes the day's reward: a short piece about Sweden or Swedish. */
  generateReward(input: RewardInput): Promise<unknown>;
  /** Explains a word the learner touched in a lesson. */
  explainWord(input: WordInput): Promise<unknown>;
  /** Says, for words already learned, what a picture of each can be found with. Absent without a real AI. */
  pictureWords?(words: { target: string; native: string }[]): Promise<unknown>;
  /** Judges the learner's sub-levels at the end of a checkpoint lesson. */
  assessLevels(input: AssessmentInput): Promise<unknown>;
  /** Says the tutor's next line in a conversation exercise. */
  converse(input: ConverseInput): Promise<unknown>;
}

/** A failure worth showing to the user as-is, in French. */
export class AiError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'AiError';
  }
}

const LOG_KEY = 'autobabbel:ai-errors';

/** Keeps the last few API error messages for the diagnostic. Never contains the key. */
export function logAiError(message: string): void {
  try {
    const next = [...readAiErrors(), `${new Date().toISOString()} ${message}`.slice(0, 600)].slice(-5);
    localStorage.setItem(LOG_KEY, JSON.stringify(next));
  } catch {
    // Storage unavailable: the log is only an aid.
  }
}

export function readAiErrors(): string[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(LOG_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
