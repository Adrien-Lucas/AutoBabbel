import { describeExpected, describeGiven, describeQuestion } from './describe';
import type { Assessment, Sub, SubLevels } from './levels';
import { journalLine, type Memory } from './memory';
import type { PlacementResult } from './placement';
import { gradedExercises } from './progress';
import type { SkillRow } from './skills';
import type { Cefr, LessonRecord } from './types';

/** What the tutor reads to judge the levels at the end of a checkpoint. */
export interface AssessmentInput {
  globalLevel: Cefr;
  /** Absent: the learner has no sub-levels yet and the tutor is to give them. */
  levels?: SubLevels;
  /** The checkpoint just played, answer by answer. */
  checkpoint: { part: string; type: string; question: string; given: string; expected: string; verdict: string; scores?: unknown; faults?: number }[];
  /** Earlier verdicts, oldest first. */
  previous: Pick<Assessment, 'day' | 'levels' | 'trends' | 'comment'>[];
  /** One line for each lesson since the previous checkpoint. */
  lessonsSince: string[];
  skills: SkillRow[];
  memory: Memory;
  placementTest?: { date: string; level: string; skills: Record<string, string> };
}

const PART: Record<string, Sub | undefined> = {
  multiple_choice: 'reading',
  matching: 'reading',
  dictation: 'listening',
  fill_blank: 'rules',
  cloze: 'rules',
  word_order: 'rules',
  transform: 'rules',
  error_correction: 'rules',
  translation: 'rules',
  free_writing: 'writing',
  conversation: 'writing',
};

export function buildAssessmentInput(
  record: LessonRecord,
  global: Cefr,
  current: SubLevels | undefined,
  previous: readonly Assessment[],
  lessons: readonly LessonRecord[],
  skills: SkillRow[],
  memory: Memory,
  test?: PlacementResult,
): AssessmentInput {
  const last = previous[previous.length - 1]?.day ?? '';
  return {
    globalLevel: global,
    ...(current ? { levels: current } : {}),
    checkpoint: gradedExercises(record.lesson).flatMap((exercise) => {
      const result = record.results[exercise.id];
      if (!result || result.evaluation.verdict === 'pending' || result.evaluation.verdict === 'skipped') return [];
      const { verdict, scores, faults } = result.evaluation;
      return [
        {
          // A question answered by ear tests the ear, whatever its type.
          part: exercise.audio || exercise.news ? 'listening' : (PART[exercise.type] ?? 'rules'),
          type: exercise.type,
          question: describeQuestion(exercise).slice(0, 500),
          given: describeGiven(exercise, result.answer).slice(0, 1200),
          expected: describeExpected(exercise).slice(0, 500),
          verdict,
          ...(scores ? { scores } : {}),
          ...(faults ? { faults: faults.length } : {}),
        },
      ];
    }),
    previous: previous.slice(-3).map(({ day, levels, trends, comment }) => ({ day, levels, trends, comment })),
    lessonsSince: lessons
      .filter((l) => l.status === 'completed' && l.lesson.day > last && l !== record)
      .sort((a, b) => (a.completedAt ?? '').localeCompare(b.completedAt ?? ''))
      .slice(-12)
      .map(journalLine),
    skills,
    memory,
    ...(test ? { placementTest: { date: test.date, level: test.level, skills: test.skills as Record<string, string> } } : {}),
  };
}
