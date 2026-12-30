import { score } from './progress';
import type { Card } from './review';
import type { LessonRecord } from './types';

/** A word of the review deck picked by the date: the same all day, another the next. */
export function wordOfTheDay(cards: readonly Card[], day: string): Card | undefined {
  if (cards.length === 0) return undefined;
  let h = 0;
  for (const c of day) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return [...cards].sort((a, b) => a.target.localeCompare(b.target))[h % cards.length];
}

export interface LastLesson {
  record: LessonRecord;
  score: string;
  /** What the lesson set out to teach. */
  learned: string[];
  /** The first piece of advice of its recap. */
  advice?: string;
}

/** The latest lesson finished before today, to pick up the thread. */
export function lastLesson(lessons: readonly LessonRecord[], today: string): LastLesson | undefined {
  const record = lessons
    .filter((l) => l.status === 'completed' && l.lesson.day < today)
    .sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''))[0];
  if (!record) return undefined;
  const s = score(record);
  return { record, score: `${s.correct}/${s.total}`, learned: record.lesson.objectives.slice(0, 3), advice: record.recap?.advice[0] };
}
