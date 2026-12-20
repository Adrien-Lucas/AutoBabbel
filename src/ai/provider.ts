import type { GradeInput } from '../domain/grading';
import type { EvaluationInput, StageInput } from '../domain/placement';
import type { RecapInput } from '../domain/recap';
import type { LessonContext } from '../domain/summary';

/**
 * Source of AI-written content. Every call returns raw JSON: the app validates
 * it and never trusts its shape.
 */
export interface AiProvider {
  readonly name: 'demo' | 'claude';
  generateLesson(context: LessonContext): Promise<unknown>;
  generateRecap(input: RecapInput): Promise<unknown>;
  /** Grades one open answer: translation, error correction or free writing. */
  gradeAnswer(input: GradeInput): Promise<unknown>;
  /** Writes one stage of the placement test, aimed at a level. */
  generateTestStage(input: StageInput): Promise<unknown>;
  /** Rates a finished placement test. */
  evaluateTest(input: EvaluationInput): Promise<unknown>;
}

/** A failure worth showing to the user as-is, in French. */
export class AiError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'AiError';
  }
}
