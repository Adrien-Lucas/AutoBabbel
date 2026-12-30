import { t } from '../i18n';
import type { Lang } from '../lang/langs';
import type { Card } from './review';
import type { GenderExercise } from './types';

/**
 * The articles that tell a noun's gender, one list per gender, for the
 * languages that have one. A word is learned with its article: « ett förslag ».
 */
const ARTICLES: Partial<Record<Lang, string[][]>> = {
  sv: [['en'], ['ett']],
  fr: [['un', 'le'], ['une', 'la']],
};

export interface Gendered {
  /** Which gender: an index in the language's list, also the colour it is shown in. */
  gender: number;
  article: string;
  noun: string;
}

/** The article and the noun of a word stored with its article; nothing for any other word. */
export function genderOf(target: string, lang: Lang): Gendered | undefined {
  const match = /^(\S+)\s+(\S.*)$/.exec(target.trim());
  if (!match) return undefined;
  const article = match[1]!.toLowerCase();
  const gender = (ARTICLES[lang] ?? []).findIndex((list) => list.includes(article));
  return gender < 0 ? undefined : { gender, article, noun: match[2]! };
}

/** The articles to choose between, one per gender; none for a language without gender. */
export const genderChoices = (lang: Lang): string[] => (ARTICLES[lang] ?? []).map((list) => list[0]!);

export const ROUND = 6;

/**
 * A quick round on the gender of nouns the learner has met: first those whose
 * article or meaning was missed, then the least known. None when the language
 * has no gender to learn or too few nouns are known with their article.
 */
export function genderRound(cards: readonly Card[], lang: Lang, random: () => number = Math.random): Omit<GenderExercise, 'id'> | undefined {
  const lists = ARTICLES[lang];
  if (!lists) return undefined;
  const nouns = cards
    .map((card) => ({ card, g: genderOf(card.target, lang), r: random() }))
    .filter((n) => n.g !== undefined && !n.g.noun.includes(' '))
    .sort((a, b) => b.card.lapses - a.card.lapses || a.card.level - b.card.level || a.r - b.r)
    .slice(0, ROUND * 2)
    .sort((a, b) => a.r - b.r)
    .slice(0, ROUND);
  if (nouns.length < 4) return undefined;
  const choices = lists.map((list) => list[0]!);
  return {
    type: 'gender',
    prompt: t('{a} ou {b} ? Choisis l’article de chaque nom.', { a: choices[0]!, b: choices[1]! }),
    skills: ['gender'],
    choices,
    items: nouns.map((n) => ({ word: n.g!.noun, native: n.card.native, answer: n.g!.gender })),
  };
}

/** The words of a round whose article was missed, as stored in the deck. */
export function missedWords(exercise: GenderExercise, picks: readonly number[]): string[] {
  return exercise.items.filter((item, i) => picks[i] !== item.answer).map((item) => item.word);
}
