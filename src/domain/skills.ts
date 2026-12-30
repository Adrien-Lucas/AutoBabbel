import type { Lang } from '../lang/langs';
import type { Skill } from '../lang/skills/types';
import { gradedExercises } from './progress';
import { counts, type ExerciseType, type LessonRecord, type WeakPoint } from './types';

/**
 * The learner's skill book: for each rule of the language, what the answers
 * show. Evidence is kept by « rung », from recognising the right form to
 * producing it unprompted, because a rule picked out in a quiz is not yet a
 * rule used in a text.
 */
export const RUNGS = ['recognise', 'guided', 'free'] as const;
export type Rung = (typeof RUNGS)[number];

export interface SkillRecord {
  /** Right and wrong answers at each rung, in the order of `RUNGS`. */
  ok: [number, number, number];
  ko: [number, number, number];
  /** Right answers in a row since the last mistake. */
  run: number;
  /** Day of the last answer, and of the last mistake. */
  last: string;
  lastKo?: string;
}

export type SkillBook = Record<string, SkillRecord>;

/** `fragile`: got wrong lately. `acquired`: produced unprompted several times running. */
export type SkillStatus = 'fragile' | 'recognised' | 'guided' | 'free' | 'acquired';

/** The list of rules of a language, fetched when needed. */
export async function loadSkills(lang: Lang): Promise<Skill[]> {
  const module = lang === 'sv' ? await import('../lang/skills/sv') : lang === 'en' ? await import('../lang/skills/en') : await import('../lang/skills/fr');
  return module.default;
}

export const skillLabel = (skill: Skill, appLang: Lang): string => skill.label[appLang] ?? skill.label.fr ?? skill.label.en ?? skill.id;

/** What kind of proof an exercise type gives. */
export function rungOf(type: ExerciseType): Rung {
  if (type === 'multiple_choice' || type === 'matching' || (type as string) === 'gender') return 'recognise';
  if (type === 'free_writing' || type === 'conversation') return 'free';
  return 'guided';
}

const EMPTY = (): SkillRecord => ({ ok: [0, 0, 0], ko: [0, 0, 0], run: 0, last: '' });

/** Files one answer. */
export function note(book: SkillBook, id: string, rung: Rung, ok: boolean, day: string): SkillBook {
  const at = RUNGS.indexOf(rung);
  const before = book[id] ?? EMPTY();
  const next: SkillRecord = { ...before, ok: [...before.ok], ko: [...before.ko], last: day };
  if (ok) {
    next.ok[at]!++;
    next.run = before.run + 1;
  } else {
    next.ko[at]!++;
    next.run = 0;
    next.lastKo = day;
  }
  return { ...book, [id]: next };
}

/** Right answers in a row, the last ones unprompted, before a rule is called acquired. */
const ACQUIRED_RUN = 4;
const ACQUIRED_FREE = 2;

export function statusOf(record: SkillRecord): SkillStatus {
  const failed = record.ko[0] + record.ko[1] + record.ko[2] > 0;
  if (failed && record.run < 2) return 'fragile';
  if (record.run >= ACQUIRED_RUN && record.ok[2] >= ACQUIRED_FREE) return 'acquired';
  if (record.ok[2] >= 2) return 'free';
  if (record.ok[1] >= 2) return 'guided';
  return 'recognised';
}

/** The rung to work on next: one step above what the answers already show. */
export function nextRung(record: SkillRecord): Rung {
  const status = statusOf(record);
  if (status === 'fragile') return record.ko[0] > record.ok[0] ? 'recognise' : 'guided';
  if (status === 'recognised') return 'guided';
  return 'free';
}

export interface Evidence {
  skill: string;
  rung: Rung;
  ok: boolean;
}

/**
 * What a finished lesson shows, rule by rule. An exercise proves the rules it
 * was written for; a corrected text also shows the rules it broke, asked for
 * or not.
 */
export function lessonEvidence(record: LessonRecord, known: ReadonlySet<string>): Evidence[] {
  const out: Evidence[] = [];
  for (const exercise of gradedExercises(record.lesson)) {
    const evaluation = record.results[exercise.id]?.evaluation;
    if (!evaluation || !counts(evaluation.verdict)) continue;
    const rung = rungOf(exercise.type);
    const tagged = (exercise.skills ?? []).filter((id) => known.has(id));
    const broken = new Set((evaluation.faults ?? []).map((f) => f.skill ?? '').filter((id) => known.has(id)));
    const right = evaluation.correct || evaluation.verdict === 'accent';
    for (const skill of broken) out.push({ skill, rung, ok: false });
    // A mistake the learner then fixed alone, from a hint: the rule is within reach with help.
    const mended = new Set((evaluation.faults ?? []).filter((f, i) => evaluation.fixed?.[i] && known.has(f.skill ?? '')).map((f) => f.skill!));
    for (const skill of mended) out.push({ skill, rung: 'guided', ok: true });
    for (const skill of tagged) {
      if (broken.has(skill)) continue;
      // A text judged wrong with no fault named proves nothing either way about its rules.
      if (!right && evaluation.faults === undefined && evaluation.verdict !== 'wrong' && rung === 'free') continue;
      out.push({ skill, rung, ok: right || evaluation.faults !== undefined });
    }
  }
  return out;
}

export function applyLesson(book: SkillBook, record: LessonRecord, known: ReadonlySet<string>): SkillBook {
  return lessonEvidence(record, known).reduce((b, e) => note(b, e.skill, e.rung, e.ok, record.lesson.day), book);
}

/** The rules a lesson's answers broke. */
export const brokenSkills = (record: LessonRecord, known: ReadonlySet<string>): string[] => [
  ...new Set(lessonEvidence(record, known).filter((e) => !e.ok).map((e) => e.skill)),
];

/** Files a free-form note on a mistake, from before the fixed list, under a rule. */
export const skillFor = (label: string, skills: readonly Skill[]): Skill | undefined => skills.find((s) => s.match?.test(label));

/**
 * Starts a skill book from the earlier error notebook, whose labels were
 * free-form: each is filed under the rule it names, as mistakes in guided
 * exercises.
 */
export function seedSkills(points: readonly WeakPoint[], skills: readonly Skill[]): SkillBook {
  let book: SkillBook = {};
  for (const point of points) {
    const skill = skillFor(point.label, skills);
    if (!skill) continue;
    for (let i = 0; i < Math.min(point.count, 6); i++) book = note(book, skill.id, 'guided', false, point.lastSeen);
  }
  return book;
}

/** One rule as the tutor reads it before planning a lesson. */
export interface SkillRow {
  id: string;
  label: string;
  status: SkillStatus;
  /** The kind of exercise that would move it forward. */
  next: Rung;
  ok: number;
  ko: number;
  last: string;
}

const sum = (n: readonly number[]): number => n.reduce((a, b) => a + b, 0);

/** The rules already met, the most pressing first, and the names of the others. */
export function skillRows(book: SkillBook, skills: readonly Skill[], appLang: Lang): { met: SkillRow[]; unmet: string[] } {
  const order: SkillStatus[] = ['fragile', 'recognised', 'guided', 'free', 'acquired'];
  const met: SkillRow[] = [];
  const unmet: string[] = [];
  for (const skill of skills) {
    const record = book[skill.id];
    if (!record) unmet.push(`${skill.id} : ${skillLabel(skill, appLang)}`);
    else met.push({ id: skill.id, label: skillLabel(skill, appLang), status: statusOf(record), next: nextRung(record), ok: sum(record.ok), ko: sum(record.ko), last: record.last });
  }
  met.sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || b.ko - a.ko);
  return { met, unmet };
}

type Obj = Record<string, unknown>;
const triple = (v: unknown): [number, number, number] => {
  const a = Array.isArray(v) ? v : [];
  const n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? Math.round(x) : 0);
  return [n(a[0]), n(a[1]), n(a[2])];
};

/** Reads a stored skill book, dropping what is not one. */
export function parseSkillBook(raw: unknown): SkillBook {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  const book: SkillBook = {};
  for (const [id, value] of Object.entries(raw as Obj)) {
    if (typeof value !== 'object' || value === null) continue;
    const v = value as Obj;
    book[id] = {
      ok: triple(v.ok),
      ko: triple(v.ko),
      run: typeof v.run === 'number' && v.run > 0 ? Math.round(v.run) : 0,
      last: typeof v.last === 'string' ? v.last : '',
      ...(typeof v.lastKo === 'string' ? { lastKo: v.lastKo } : {}),
    };
  }
  return book;
}
