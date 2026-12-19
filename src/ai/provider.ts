import type { RecapInput } from '../domain/recap';
import type { LessonContext } from '../domain/summary';

/**
 * Source of AI-written content. Both calls return raw JSON: the app validates
 * it and never trusts its shape.
 */
export interface AiProvider {
  readonly name: 'demo' | 'claude';
  generateLesson(context: LessonContext): Promise<unknown>;
  generateRecap(input: RecapInput): Promise<unknown>;
}

/** A failure worth showing to the user as-is, in French. */
export class AiError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'AiError';
  }
}
