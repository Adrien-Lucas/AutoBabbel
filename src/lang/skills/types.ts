import type { Lang } from '../langs';

/**
 * One rule of a language that a learner gets right or wrong: the unit the
 * tutor's follow-up is kept in. The list of a language is fixed, so that the
 * same difficulty is always filed under the same name.
 */
export interface Skill {
  /** Stable id, stored in lessons and in the learner's file. */
  id: string;
  /** What the rule is called, in each language the app can be shown in (the one being learned excepted). */
  label: Partial<Record<Lang, string>>;
  /** Words that file an older, free-form note on a mistake under this rule. */
  match?: RegExp;
}

export const skill = (id: string, label: Partial<Record<Lang, string>>, match?: RegExp): Skill => ({ id, label, ...(match ? { match } : {}) });
