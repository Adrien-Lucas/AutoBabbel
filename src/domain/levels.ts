import type { PlacementResult } from './placement';
import { CEFR_LEVELS, type Cefr } from './types';

/**
 * The learner's level, in four parts. The overall level shown everywhere is
 * worked out from them. Only the tutor moves them, at the end of a checkpoint
 * lesson, one step at a time, and only when it is sure.
 */
export const SUBS = ['reading', 'listening', 'rules', 'writing'] as const;
export type Sub = (typeof SUBS)[number];
export type SubLevels = Record<Sub, Cefr>;

/** Where a sub-level is heading when it has not changed. */
export const TRENDS = ['strong_up', 'up', 'flat', 'down'] as const;
export type Trend = (typeof TRENDS)[number];

export interface Assessment {
  day: string;
  /** The sub-levels before this checkpoint; absent when they were given for the first time. */
  before?: SubLevels;
  levels: SubLevels;
  globalBefore: Cefr;
  global: Cefr;
  trends: Record<Sub, Trend>;
  /** The tutor's word on where the learner stands, in the app's language. */
  comment: string;
}

const rank = (level: Cefr): number => CEFR_LEVELS.indexOf(level);
const isCefr = (v: unknown): v is Cefr => typeof v === 'string' && (CEFR_LEVELS as readonly string[]).includes(v);
/** A level moved towards another by one step at most. */
const step = (from: Cefr, to: Cefr): Cefr => CEFR_LEVELS[rank(from) + Math.sign(rank(to) - rank(from))]!;

export const sameLevels = (level: Cefr): SubLevels => ({ reading: level, listening: level, rules: level, writing: level });

/** The overall level: the middle of the four, a tie going to the lower one. */
export function globalOf(levels: SubLevels): Cefr {
  const mean = SUBS.reduce((sum, sub) => sum + rank(levels[sub]), 0) / SUBS.length;
  return CEFR_LEVELS[Math.ceil(mean - 0.5)]!;
}

/** Sub-levels from a placement test, which rates four skills of its own. */
export function fromTest(test: PlacementResult): SubLevels | undefined {
  const s = test.skills as Record<string, unknown> | undefined;
  if (!s || !isCefr(s.reading) || !isCefr(s.writing) || !isCefr(s.grammar) || !isCefr(s.vocabulary)) return undefined;
  // The test has no listening part: reading stands for it until a checkpoint says otherwise.
  return { reading: s.reading, listening: s.reading, rules: rank(s.grammar) <= rank(s.vocabulary) ? s.grammar : s.vocabulary, writing: s.writing };
}

export function parseLevels(raw: unknown): SubLevels | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const r = raw as Record<string, unknown>;
  return SUBS.every((sub) => isCefr(r[sub])) ? (Object.fromEntries(SUBS.map((sub) => [sub, r[sub]])) as SubLevels) : undefined;
}

export class AssessmentFormatError extends Error {}

/**
 * Reads the tutor's verdict. Whatever it says, a sub-level moves by one step
 * at most, and so does the overall level. With no sub-levels yet, the tutor
 * gives them, each within one step of the level the learner was working at.
 */
export function parseAssessment(raw: unknown, day: string, global: Cefr, current?: SubLevels): Assessment {
  if (typeof raw !== 'object' || raw === null) throw new AssessmentFormatError('not an object');
  const r = raw as { levels?: unknown; trends?: unknown; comment?: unknown };
  const given = (r.levels ?? {}) as Record<string, unknown>;
  const said = (r.trends ?? {}) as Record<string, unknown>;
  if (!SUBS.some((sub) => isCefr(given[sub]))) throw new AssessmentFormatError('no levels');
  const base = current ?? sameLevels(global);
  const levels = Object.fromEntries(SUBS.map((sub) => [sub, isCefr(given[sub]) ? step(base[sub], given[sub]) : base[sub]])) as SubLevels;
  const trends = Object.fromEntries(
    SUBS.map((sub) => {
      const moved = rank(levels[sub]) - rank(base[sub]);
      // A level that moved has no trend of its own: it went up or down.
      if (current && moved !== 0) return [sub, moved > 0 ? 'strong_up' : 'down'];
      return [sub, (TRENDS as readonly unknown[]).includes(said[sub]) ? said[sub] : 'flat'];
    }),
  ) as Record<Sub, Trend>;
  return {
    day,
    ...(current ? { before: current } : {}),
    levels,
    globalBefore: global,
    global: step(global, globalOf(levels)),
    trends,
    comment: typeof r.comment === 'string' ? r.comment.trim().slice(0, 900) : '',
  };
}

/** The sub-levels an assessment moved, with the direction. */
export function changes(a: Assessment): { sub: Sub; from: Cefr; to: Cefr; up: boolean }[] {
  if (!a.before) return [];
  return SUBS.filter((sub) => a.before![sub] !== a.levels[sub]).map((sub) => ({ sub, from: a.before![sub], to: a.levels[sub], up: rank(a.levels[sub]) > rank(a.before![sub]) }));
}

export const globalUp = (a: Assessment): boolean => rank(a.global) > rank(a.globalBefore);
export const globalDown = (a: Assessment): boolean => rank(a.global) < rank(a.globalBefore);
