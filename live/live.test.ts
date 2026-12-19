/**
 * Live check against the real Claude API. Not part of `npm test`.
 * Run with: ANTHROPIC_API_KEY=... npm run live
 * It makes three real (billed) calls: one lesson, one correction, one recap.
 */
import { expect, test } from 'vitest';
import { ClaudeProvider } from '../src/ai/claude';
import { buildGradeInput, parseGrade } from '../src/domain/grading';
import { buildRecapInput, parseRecap } from '../src/domain/recap';
import { buildLessonContext } from '../src/domain/summary';
import { newRecord } from '../src/domain/progress';
import { DEFAULT_SETTINGS, EMPTY_SUMMARY, isOpen, type Answer, type LessonRecord } from '../src/domain/types';
import { parseLesson } from '../src/domain/validate';

const key = process.env.ANTHROPIC_API_KEY ?? '';

/** Shows the API's own error, which the app replaces with a short French message. */
async function call<T>(label: string, run: () => Promise<T>): Promise<T> {
  const started = Date.now();
  try {
    const value = await run();
    console.log(`${label}: ok in ${((Date.now() - started) / 1000).toFixed(1)} s`);
    return value;
  } catch (error) {
    const cause = error instanceof Error ? error.cause : undefined;
    console.error(`${label}: FAILED — ${String(error)}${cause ? `\n  cause: ${String(cause)}` : ''}`);
    throw error;
  }
}

test.skipIf(!key)('lesson, correction and recap against the real API', async () => {
  const provider = new ClaudeProvider(key);
  const settings = { ...DEFAULT_SETTINGS, apiKey: key };

  // 1. Lesson
  const context = buildLessonContext(settings, EMPTY_SUMMARY);
  const raw = (await call('lesson', () => provider.generateLesson(context))) as { exercises?: unknown[] };
  const { lesson } = parseLesson(raw, { day: '2026-01-05', level: settings.level, createdAt: new Date().toISOString() });
  const types = lesson.exercises.map((e) => e.type);
  console.log(`  "${lesson.title}" — kept ${lesson.exercises.length} of ${raw.exercises?.length ?? '?'} exercises`);
  console.log(`  types: ${types.join(', ')}`);
  expect(lesson.exercises.length).toBeGreaterThanOrEqual(4);

  // 2. Correction of a deliberately poor answer to the first open exercise
  let record: LessonRecord = newRecord(lesson);
  const open = lesson.exercises.find(isOpen);
  if (open) {
    const answer = { type: open.type, text: 'jag vara bra tack' } as Answer;
    const evaluation = parseGrade(
      await call('correction', () => provider.gradeAnswer(buildGradeInput(open, answer, lesson.level))),
    );
    console.log(`  verdict: ${evaluation.verdict}; corrected: ${evaluation.corrected ?? '—'}`);
    for (const comment of evaluation.comments ?? []) console.log(`  - ${comment}`);
    expect(evaluation.verdict).not.toBe('correct');
    record = { ...record, results: { [open.id]: { answer, evaluation } } };
  } else {
    console.warn('  no open exercise in this lesson: correction not exercised');
  }

  // 3. Recap
  const input = buildRecapInput(record);
  const recap = parseRecap(await call('recap', () => provider.generateRecap(input)), input);
  console.log(`  recap: ${recap.summary}`);
  expect(recap.summary.length).toBeGreaterThan(0);
}, 300_000);
