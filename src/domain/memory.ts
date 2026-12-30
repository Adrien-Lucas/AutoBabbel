import { score } from './progress';
import type { LessonRecord } from './types';

/**
 * What the tutor remembers of the learner from one lesson to the next. It is
 * rewritten by the tutor at each reflection and kept short on purpose: the
 * cost of a lesson must not grow with the number of lessons done.
 */
export interface Memory {
  /** Who the learner is: life, tastes, projects, what they said about themselves in their texts. */
  learner: string[];
  /** How they learn: what works, what does not, hypotheses on their mistakes, what is planned next. */
  teaching: string[];
  /** Threads to pick up again: a story started in a lesson, a question left open, a promise made. */
  threads: string[];
}

export const EMPTY_MEMORY: Memory = { learner: [], teaching: [], threads: [] };

/** Lines kept in each part, and characters in a line. */
export const MEMORY_LIMITS: Record<keyof Memory, number> = { learner: 30, teaching: 20, threads: 12 };
const LINE = 240;

const lines = (v: unknown, max: number): string[] | undefined =>
  Array.isArray(v)
    ? [...new Set(v.filter((s): s is string => typeof s === 'string').map((s) => s.replace(/\s+/g, ' ').trim().slice(0, LINE)).filter(Boolean))].slice(0, max)
    : undefined;

/** Reads the memory the tutor wrote. A part it left out keeps what it held. */
export function parseMemory(raw: unknown, previous: Memory = EMPTY_MEMORY): Memory {
  const r = typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return {
    learner: lines(r.learner, MEMORY_LIMITS.learner) ?? previous.learner,
    teaching: lines(r.teaching, MEMORY_LIMITS.teaching) ?? previous.teaching,
    threads: lines(r.threads, MEMORY_LIMITS.threads) ?? previous.threads,
  };
}

/** The memory to start from: the stored one, or the single free-form notebook of earlier versions. */
export function memoryOf(summary: { memory?: Memory; notebook?: string }): Memory {
  if (summary.memory) return parseMemory(summary.memory);
  const notes = (summary.notebook ?? '').split(/\n+/).map((s) => s.trim()).filter(Boolean);
  return { ...EMPTY_MEMORY, teaching: lines(notes, MEMORY_LIMITS.teaching) ?? [] };
}

/** One line on a finished lesson, for the journal the tutor reads in place of the lessons themselves. */
export function journalLine(record: LessonRecord): string {
  const { lesson } = record;
  const s = score(record);
  const what = (lesson.newPoints?.length ? lesson.newPoints : lesson.topics).slice(0, 3).join(' ; ');
  return [lesson.day.slice(5), lesson.title, lesson.form, `${s.correct}/${s.total}`, what].filter(Boolean).join(' · ').slice(0, 260);
}
