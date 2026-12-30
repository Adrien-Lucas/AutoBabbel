/**
 * Live check against the real Claude API. Not part of `npm test`.
 * Run with: ANTHROPIC_API_KEY=... npm run live
 * It makes five real (billed) calls: a lesson, a correction, a recap, a test stage and a test rating.
 */
import { expect, test } from 'vitest';
import { ClaudeProvider } from '../src/ai/claude';
import { buildGradeInput, parseGrade } from '../src/domain/grading';
import { buildStageInput, parseEvaluation, parseStage } from '../src/domain/placement';
import { buildRecapInput, parseRecap } from '../src/domain/recap';
import { EMPTY_PROFILE } from '../src/domain/placement';
import { buildLessonContext } from '../src/domain/summary';
import { buildReflectionInput, parsePlan, planForWriter } from '../src/domain/reflection';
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
  const dossier = buildReflectionInput(settings, EMPTY_SUMMARY, EMPTY_PROFILE, [], '2026-01-05');
  const plan = parsePlan(await call('reflection', () => provider.planLesson(dossier)));
  console.log(`  note: ${plan.assessment}`);
  console.log(`  theme: ${plan.theme}; form: ${plan.form}; memory: ${plan.memory.learner.length + plan.memory.teaching.length + plan.memory.threads.length} lines`);
  const raw = (await call('lesson', () => provider.generateLesson(context, planForWriter(plan)))) as { exercises?: unknown[] };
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

  // 4. Placement test: one stage, then a rating of invented answers
  const stageInput = buildStageInput(undefined, 'B1');
  const stage = parseStage(await call('test stage', () => provider.generateTestStage(stageInput)), {
    stage: 1,
    target: 'B1',
    firstIndex: 0,
  });
  console.log(`  ${stage.exercises.length} questions: ${stage.exercises.map((e) => `${e.type}/${stage.meta[e.id]?.level}`).join(', ')}`);
  const items = stage.exercises.map((e, i) => ({
    ...stage.meta[e.id]!,
    type: e.type as 'multiple_choice',
    question: e.prompt,
    expected: 'x',
    given: i % 2 ? 'x' : 'y',
    verdict: (i % 2 ? 'correct' : 'wrong') as 'correct' | 'wrong',
  }));
  const rating = parseEvaluation(
    await call('test rating', () => provider.evaluateTest({ stages: 1, targets: ['B1'], items })),
    items,
    new Date().toISOString(),
  );
  console.log(`  level ${rating.level}: ${rating.justification}`);
}, 420_000);
