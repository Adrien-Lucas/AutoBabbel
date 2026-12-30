import { t } from '../i18n';
import { counts } from './types';
import { describeExpected, describeGiven, describeQuestion } from './describe';
import { gradedExercises, newRecord } from './progress';
import {
  CEFR_LEVELS,
  type Cefr,
  type Exercise,
  type GradedExercise,
  type LessonRecord,
  type Verdict,
} from './types';
import { parseExercise } from './validate';

/** Skills the test can estimate. Listening joins them with the listening milestone. */
export const SKILLS = ['grammar', 'vocabulary', 'reading', 'writing'] as const;
export type Skill = (typeof SKILLS)[number];

/** The names of the skills in the app's language. A function: the language is known only once the app has started. */
export const skillLabels = (): Record<Skill, string> => ({
  grammar: t('Grammaire'),
  vocabulary: t('Vocabulaire'),
  reading: t('Lecture'),
  writing: t('Écriture'),
});

export const TEST_STAGES = 3;
export const QUESTIONS_PER_STAGE = 4;
/** The first stage aims low-middle so that both beginners and advanced learners are bracketed quickly. */
export const FIRST_TARGET: Cefr = 'A2';

export interface TestItemMeta {
  level: Cefr;
  skill: Skill;
  stage: number;
}

/** A placement test being taken. Questions arrive stage by stage, each aimed at a level chosen from the previous answers. */
export interface PlacementTest {
  startedAt: string;
  /** Reuses the lesson player: the exercise list grows with each stage. */
  record: LessonRecord;
  meta: Record<string, TestItemMeta>;
  /** Level aimed at by each stage generated so far. */
  targets: Cefr[];
}

export interface PlacementResult {
  date: string;
  level: Cefr;
  justification: string;
  skills: Record<Skill, Cefr>;
  /** `local` when the AI evaluation failed and the app estimated the level itself. */
  source: 'ai' | 'local';
  score: { correct: number; total: number };
}

/** Level history and test prompt state. */
export interface Profile {
  tests: PlacementResult[];
  /** The first-launch invitation to take the test was declined. */
  promptDismissed: boolean;
  /** When the suggestion to retake the test was last declined. */
  retestDismissedAt?: string;
}

export const EMPTY_PROFILE: Profile = { tests: [], promptDismissed: false };

export function latestResult(profile: Profile): PlacementResult | undefined {
  return profile.tests[profile.tests.length - 1];
}

export class TestFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TestFormatError';
  }
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isCefr = (v: unknown): v is Cefr => (CEFR_LEVELS as readonly unknown[]).includes(v);
const isSkill = (v: unknown): v is Skill => (SKILLS as readonly unknown[]).includes(v);

export function shiftLevel(level: Cefr, by: number): Cefr {
  const index = Math.min(CEFR_LEVELS.length - 1, Math.max(0, CEFR_LEVELS.indexOf(level) + by));
  return CEFR_LEVELS[index]!;
}

export interface ParsedStage {
  exercises: Exercise[];
  meta: Record<string, TestItemMeta>;
}

/**
 * Turns one raw AI stage into exercises. Unusable questions are skipped; a
 * stage with fewer than two usable questions is rejected.
 */
export function parseStage(raw: unknown, at: { stage: number; target: Cefr; firstIndex: number }): ParsedStage {
  if (!isObj(raw) || !Array.isArray(raw.questions)) throw new TestFormatError('Le test n’a pas de questions.');
  const exercises: Exercise[] = [];
  const meta: Record<string, TestItemMeta> = {};
  for (const item of raw.questions) {
    if (!isObj(item)) continue;
    const draft = parseExercise(item.exercise);
    // A test only asks questions, and matching reveals too little per minute.
    if (!draft || draft.type === 'note' || draft.type === 'matching') continue;
    const id = `t${at.firstIndex + exercises.length + 1}`;
    exercises.push({ ...draft, id } as Exercise);
    const writes = draft.type === 'free_writing' || draft.type === 'translation';
    meta[id] = {
      level: isCefr(item.level) ? item.level : at.target,
      skill: isSkill(item.skill) ? item.skill : writes ? 'writing' : 'grammar',
      stage: at.stage,
    };
  }
  if (exercises.length < 2) throw new TestFormatError('Le test ne contient pas assez de questions utilisables.');
  return { exercises, meta };
}

export function newTest(stage: ParsedStage, target: Cefr, startedAt: string): PlacementTest {
  const record = newRecord({
    day: startedAt.slice(0, 10),
    createdAt: startedAt,
    level: target,
    title: 'Test de niveau',
    theme: '',
    objectives: [],
    topics: [],
    vocabulary: [],
    exercises: stage.exercises,
  });
  return { startedAt, record, meta: stage.meta, targets: [target] };
}

/** Adds the next stage and moves on to its first question. */
export function appendStage(test: PlacementTest, stage: ParsedStage, target: Cefr): PlacementTest {
  const { record } = test;
  return {
    ...test,
    targets: [...test.targets, target],
    meta: { ...test.meta, ...stage.meta },
    record: {
      ...record,
      position: record.lesson.exercises.length,
      lesson: { ...record.lesson, exercises: [...record.lesson.exercises, ...stage.exercises] },
    },
  };
}

/** One answered question, as the estimate and the AI see it. */
export interface TestItem {
  level: Cefr;
  skill: Skill;
  stage: number;
  type: GradedExercise['type'];
  question: string;
  expected: string;
  given: string;
  verdict: Verdict;
}

export function testItems(test: PlacementTest): TestItem[] {
  const items: TestItem[] = [];
  for (const exercise of gradedExercises(test.record.lesson)) {
    const result = test.record.results[exercise.id];
    const meta = test.meta[exercise.id];
    if (!result || !meta) continue;
    items.push({
      ...meta,
      type: exercise.type,
      question: describeQuestion(exercise),
      expected: result.evaluation.corrected ?? describeExpected(exercise),
      given: describeGiven(exercise, result.answer),
      verdict: result.evaluation.verdict,
    });
  }
  return items;
}

/** Credit for an answer: an accent slip or a partly right text counts for half. */
function credit(verdict: Verdict): number | null {
  if (!counts(verdict)) return null;
  if (verdict === 'correct') return 1;
  return verdict === 'accent' || verdict === 'partial' ? 0.5 : 0;
}

function ratio(items: TestItem[]): number | null {
  const credits = items.map((i) => credit(i.verdict)).filter((c): c is number => c !== null);
  return credits.length === 0 ? null : credits.reduce((a, b) => a + b, 0) / credits.length;
}

export function testScore(items: TestItem[]): { correct: number; total: number } {
  const graded = items.filter((i) => counts(i.verdict));
  return { correct: graded.filter((i) => i.verdict === 'correct').length, total: graded.length };
}

export function stageCount(test: PlacementTest): number {
  return test.targets.length;
}

/** Level the next stage should aim at, from the answers to the last one. */
export function nextTarget(test: PlacementTest): Cefr {
  const stage = stageCount(test);
  const current = test.targets[stage - 1] ?? FIRST_TARGET;
  const r = ratio(testItems(test).filter((i) => i.stage === stage));
  if (r === null) return current;
  if (r >= 0.99) return shiftLevel(current, 2);
  if (r >= 0.7) return shiftLevel(current, 1);
  if (r >= 0.4) return current;
  return shiftLevel(current, -1);
}

/** Highest level whose questions were mostly answered right; one below the lowest tested level otherwise. */
function estimate(items: TestItem[], fallback: Cefr): Cefr {
  const tested = CEFR_LEVELS.filter((level) => items.some((i) => i.level === level && i.verdict !== 'pending'));
  if (tested.length === 0) return fallback;
  let best: Cefr | undefined;
  for (const level of tested) {
    const r = ratio(items.filter((i) => i.level === level));
    if (r !== null && r >= 0.6) best = level;
  }
  return best ?? shiftLevel(tested[0]!, -1);
}

/** A skill with few answers says little: it stays at the overall level, and never strays more than one level from it. */
function skillEstimate(items: TestItem[], skill: Skill, overall: Cefr): Cefr {
  const own = items.filter((i) => i.skill === skill && counts(i.verdict));
  if (own.length < 3) return overall;
  const gap = CEFR_LEVELS.indexOf(estimate(own, overall)) - CEFR_LEVELS.indexOf(overall);
  return shiftLevel(overall, Math.max(-1, Math.min(1, gap)));
}

/** Level estimate computed on the device, used in demo mode and when the AI evaluation fails. */
export function localEstimate(items: TestItem[], date: string): PlacementResult {
  const level = estimate(items, 'A1');
  const skills = Object.fromEntries(SKILLS.map((skill) => [skill, skillEstimate(items, skill, level)])) as Record<Skill, Cefr>;
  const score = testScore(items);
  return {
    date,
    level,
    skills,
    source: 'local',
    score,
    justification:
      score.correct > 1
        ? t('Tu as réussi {n} questions sur {total}. Le niveau {niveau} est le plus élevé où la majorité de tes réponses sont justes.', { n: score.correct, total: score.total, niveau: level })
        : score.correct === 1
          ? t('Tu as réussi {n} question sur {total}. Le niveau {niveau} est le plus élevé où la majorité de tes réponses sont justes.', { n: score.correct, total: score.total, niveau: level })
          : t('Tu as réussi 0 question sur {total}. Le niveau {niveau} est le plus élevé où la majorité de tes réponses sont justes.', { total: score.total, niveau: level }),
  };
}

/** What the AI receives to rate the test. */
export interface EvaluationInput {
  stages: number;
  targets: Cefr[];
  items: TestItem[];
}

export function buildEvaluationInput(test: PlacementTest): EvaluationInput {
  return { stages: stageCount(test), targets: test.targets, items: testItems(test) };
}

export function parseEvaluation(raw: unknown, items: TestItem[], date: string): PlacementResult {
  if (!isObj(raw)) throw new TestFormatError('L’évaluation n’est pas un objet.');
  if (!isCefr(raw.level)) throw new TestFormatError('L’évaluation ne donne pas de niveau valide.');
  const justification = typeof raw.justification === 'string' ? raw.justification.trim() : '';
  if (!justification) throw new TestFormatError('L’évaluation n’est pas justifiée.');
  const level = raw.level;
  const given = isObj(raw.skills) ? raw.skills : {};
  const skills = Object.fromEntries(
    SKILLS.map((skill) => [skill, isCefr(given[skill]) ? given[skill] : level]),
  ) as Record<Skill, Cefr>;
  return { date, level, justification, skills, source: 'ai', score: testScore(items) };
}

/** What the AI receives to write one stage of the test. */
export interface StageInput {
  stage: number;
  stages: number;
  targetLevel: Cefr;
  count: number;
  /** Ends the last stage with a short free text, the only way to see real writing. */
  withFreeWriting: boolean;
  /** Questions already asked, so that none is repeated. */
  previous: { level: Cefr; skill: Skill; question: string; verdict: Verdict }[];
}

export function buildStageInput(test: PlacementTest | undefined, target: Cefr): StageInput {
  const stage = test ? stageCount(test) + 1 : 1;
  return {
    stage,
    stages: TEST_STAGES,
    targetLevel: target,
    count: QUESTIONS_PER_STAGE,
    withFreeWriting: stage === TEST_STAGES,
    previous: test
      ? testItems(test).map(({ level, skill, question, verdict }) => ({ level, skill, question, verdict }))
      : [],
  };
}

/** Share of the whole test already done, for the progress bar. */
export function testProgress(test: PlacementTest): number {
  const answered = Object.keys(test.record.results).length;
  const expected = Math.max(test.record.lesson.exercises.length, TEST_STAGES * QUESTIONS_PER_STAGE);
  return Math.min(1, answered / expected);
}
