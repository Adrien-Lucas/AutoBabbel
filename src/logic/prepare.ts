import type { AiProvider } from '../ai/provider';
import { dayKey } from '../domain/day';
import { isBreak } from '../domain/streak';
import type { LessonRecord } from '../domain/types';
import { importBackup, type Backup } from '../storage/backup';
import { Repo } from '../storage/repo';
import { MemoryStore } from '../storage/store';
import { generateToday, type Deps } from './session';

/**
 * A lesson written ahead, away from the phone, from the learner's file.
 * `notebook` is the tutor's updated notes, to be stored with the lesson.
 */
export interface Prepared {
  v: 1;
  day: string;
  createdAt: string;
  record: LessonRecord;
  notebook?: string;
}

export type PrepareResult = { prepared: Prepared } | { skipped: 'break' | 'lesson-today' };

type Sources = Pick<Deps, 'now' | 'clips' | 'news' | 'transcript'> & { provider: AiProvider; onWritten?: (chars: number) => void; /** Write a lesson even on a day off or when today has one: for trials. */ force?: boolean };

/**
 * Writes today's lesson from a copy of the learner's file, exactly as the app
 * would. Nothing is written on a day off, or when the file already holds a
 * lesson for today.
 */
export async function prepareLesson(dossier: Backup, { onWritten, force, ...sources }: Sources): Promise<PrepareResult> {
  const store = new MemoryStore();
  await importBackup(store, dossier);
  const repo = new Repo(store);
  const day = dayKey(sources.now());
  const settings = await repo.loadSettings();
  if (!force && isBreak(day, settings)) return { skipped: 'break' };
  if (!force && (await repo.listLessons()).some((l) => l.lesson.day === day)) return { skipped: 'lesson-today' };
  // A trial must not resume a lesson left unfinished in the file.
  if (force) for (const l of await repo.listLessons()) if (l.status === 'in_progress') await repo.deleteLesson(l);

  const record = await generateToday({ ...sources, repo, provider: () => sources.provider }, undefined, onWritten ? { onWritten } : {});
  const notebook = (await repo.loadSummary()).notebook;
  return { prepared: { v: 1, day, createdAt: sources.now().toISOString(), record, ...(notebook ? { notebook } : {}) } };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Reads a prepared lesson. Anything unusable means none. */
export function parsePrepared(raw: unknown): Prepared | undefined {
  if (!isObject(raw) || raw.v !== 1 || typeof raw.day !== 'string' || typeof raw.createdAt !== 'string') return undefined;
  const record = raw.record;
  if (!isObject(record) || !isObject(record.lesson) || !Array.isArray(record.lesson.exercises) || !isObject(record.results)) return undefined;
  if (record.lesson.day !== raw.day || record.status !== 'in_progress' || record.lesson.exercises.length === 0) return undefined;
  return { v: 1, day: raw.day, createdAt: raw.createdAt, record: record as unknown as LessonRecord, ...(typeof raw.notebook === 'string' ? { notebook: raw.notebook } : {}) };
}

/**
 * Takes a prepared lesson into the app: only for today, only once, and never
 * over a lesson that already exists today. Returns true when it was taken.
 */
export async function adoptPrepared(repo: Repo, prepared: Prepared, today: string, seen: { get: () => string; set: (id: string) => void }): Promise<boolean> {
  if (prepared.day !== today || seen.get() === prepared.createdAt) return false;
  seen.set(prepared.createdAt);
  if (await repo.loadLesson(today)) return false;
  if ((await repo.listLessons()).some((l) => l.lesson.day === today)) return false;
  await repo.saveLesson(prepared.record);
  if (prepared.notebook) await repo.saveSummary({ ...(await repo.loadSummary()), notebook: prepared.notebook });
  return true;
}
