import { generateValidated } from '../ai/retry';
import { isFinished } from '../domain/progress';
import {
  appendStage,
  buildEvaluationInput,
  buildStageInput,
  FIRST_TARGET,
  localEstimate,
  newTest,
  nextTarget,
  parseEvaluation,
  parseStage,
  stageCount,
  TEST_STAGES,
  testItems,
  type PlacementResult,
  type PlacementTest,
} from '../domain/placement';
import type { Answer, Cefr, Evaluation, GradedExercise } from '../domain/types';
import { gradeOpenAnswer, type Deps } from './session';

async function generateStage(deps: Deps, test: PlacementTest | undefined, target: Cefr) {
  const provider = deps.provider(await deps.repo.loadSettings());
  const input = buildStageInput(test, target);
  const firstIndex = test ? test.record.lesson.exercises.length : 0;
  return generateValidated(
    () => provider.generateTestStage(input),
    (raw) => parseStage(raw, { stage: input.stage, target, firstIndex }),
  );
}

/** The test in progress if there is one, otherwise a new test with its first stage. */
export async function startTest(deps: Deps): Promise<PlacementTest> {
  const existing = await deps.repo.loadTest();
  if (existing) return existing;
  const stage = await generateStage(deps, undefined, FIRST_TARGET);
  const test = newTest(stage, FIRST_TARGET, deps.now().toISOString());
  await deps.repo.saveTest(test);
  return test;
}

/** Grades an open answer at the level its question tests. */
export function gradeTestAnswer(
  deps: Deps,
  test: PlacementTest,
  exercise: GradedExercise,
  answer: Answer,
): Promise<Evaluation> {
  const level = test.meta[exercise.id]?.level ?? test.record.lesson.level;
  return gradeOpenAnswer(deps, { ...test.record.lesson, level }, exercise, answer);
}

/** Second chance for answers saved without correction. */
async function gradePending(deps: Deps, test: PlacementTest): Promise<PlacementTest> {
  const results = { ...test.record.results };
  for (const exercise of test.record.lesson.exercises) {
    const result = results[exercise.id];
    if (exercise.type === 'note' || result?.evaluation.verdict !== 'pending') continue;
    try {
      results[exercise.id] = { ...result, evaluation: await gradeTestAnswer(deps, test, exercise, result.answer) };
    } catch {
      // Still unreachable: the answer is left out of the rating.
    }
  }
  return { ...test, record: { ...test.record, results } };
}

export type TestStep = { done: false; test: PlacementTest } | { done: true; result: PlacementResult };

/**
 * Called when every question shown so far is answered: writes the next stage,
 * or rates the test after the last one. The rating updates the level used for
 * lessons and joins the level history.
 */
export async function continueTest(deps: Deps, test: PlacementTest): Promise<TestStep> {
  if (!isFinished(test.record)) return { done: false, test };

  if (stageCount(test) < TEST_STAGES) {
    const target = nextTarget(test);
    const next = appendStage(test, await generateStage(deps, test, target), target);
    await deps.repo.saveTest(next);
    return { done: false, test: next };
  }

  const graded = await gradePending(deps, test);
  const date = deps.now().toISOString();
  const items = testItems(graded);
  let result: PlacementResult;
  try {
    const provider = deps.provider(await deps.repo.loadSettings());
    const input = buildEvaluationInput(graded);
    result = await generateValidated(
      () => provider.evaluateTest(input),
      (raw) => parseEvaluation(raw, items, date),
    );
    // The demo "AI" is the local estimate: say so.
    if (provider.name === 'demo') result = { ...result, source: 'local' };
  } catch {
    result = localEstimate(items, date);
  }

  // A test rates four skills: they become the learner's sub-levels, and the overall level follows from them.
  const { fromTest, globalOf } = await import('../domain/levels');
  const levels = fromTest(result);
  if (levels) {
    result = { ...result, level: globalOf(levels) };
    await deps.repo.saveSummary({ ...(await deps.repo.loadSummary()), levels });
  }
  const profile = await deps.repo.loadProfile();
  await deps.repo.saveProfile({ ...profile, tests: [...profile.tests, result].slice(-20) });
  await deps.repo.saveSettings({ ...(await deps.repo.loadSettings()), level: result.level });
  await deps.repo.clearTest();
  return { done: true, result };
}
