import { ClaudeProvider } from '../ai/claude';
import { DemoProvider } from '../ai/demo';
import type { AiProvider } from '../ai/provider';
import { generateValidated } from '../ai/retry';
import { dayKey } from '../domain/day';
import { isFinished, newRecord } from '../domain/progress';
import { buildRecapInput, localRecap, parseRecap } from '../domain/recap';
import { buildLessonContext, updateSummary } from '../domain/summary';
import type { LessonRecord, Recap, Settings } from '../domain/types';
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
  const context = buildLessonContext(settings, summary);

  const { lesson } = await generateValidated(
    () => provider.generateLesson(context),
    (raw) => parseLesson(raw, { day, level: settings.level, createdAt: deps.now().toISOString() }),
  );
  const record = newRecord(lesson);
  await deps.repo.saveLesson(record);
  return record;
}

/**
 * Closes a finished lesson: writes the recap, folds the lesson into the
 * learner summary and stores everything. If the AI recap fails, a plain local
 * recap is used so the lesson is never lost.
 */
export async function completeLesson(deps: Deps, record: LessonRecord): Promise<LessonRecord> {
  if (record.status === 'completed' || !isFinished(record)) return record;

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
