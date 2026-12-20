import { ClaudeProvider } from '../ai/claude';
import { DemoProvider } from '../ai/demo';
import type { AiProvider } from '../ai/provider';
import { generateValidated } from '../ai/retry';
import { dayKey } from '../domain/day';
import { buildGradeInput, parseGrade } from '../domain/grading';
import { latestResult } from '../domain/placement';
import { gradedExercises, isFinished, newRecord } from '../domain/progress';
import { buildRecapInput, localRecap, parseRecap } from '../domain/recap';
import { buildLessonContext, updateSummary } from '../domain/summary';
import type { Answer, Evaluation, GradedExercise, Lesson, LessonRecord, Recap, Settings } from '../domain/types';
import { parseLesson } from '../domain/validate';
import type { Repo } from '../storage/repo';

export interface Deps {
  repo: Repo;
  /** Picks the AI for the current settings. */
  provider: (settings: Settings) => AiProvider;
  now: () => Date;
}

export function defaultProvider(settings: Settings): AiProvider {
  const key = settings.apiKey.trim();
  return key ? new ClaudeProvider(key) : new DemoProvider(700);
}

/** Today's lesson: the stored one if it exists, otherwise a newly generated one. */
export async function generateToday(deps: Deps): Promise<LessonRecord> {
  const day = dayKey(deps.now());
  const existing = await deps.repo.loadLesson(day);
  if (existing) return existing;

  const settings = await deps.repo.loadSettings();
  const summary = await deps.repo.loadSummary();
  const provider = deps.provider(settings);
  const lastTest = latestResult(await deps.repo.loadProfile());
  const context = buildLessonContext(settings, summary, lastTest?.skills);

  const { lesson } = await generateValidated(
    () => provider.generateLesson(context),
    (raw) => parseLesson(raw, { day, level: settings.level, createdAt: deps.now().toISOString() }),
  );
  const record = newRecord(lesson);
  await deps.repo.saveLesson(record);
  return record;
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
  const input = buildRecapInput(record);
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
  await deps.repo.saveSummary(updateSummary(summary, completed, recap));
  await deps.repo.saveLesson(completed);
  return completed;
}
