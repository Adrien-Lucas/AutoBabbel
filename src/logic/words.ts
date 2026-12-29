import { addWords, findCard } from '../domain/review';
import type { Lesson } from '../domain/types';
import { knownWord, parseExplanation, type Explanation } from '../domain/word';
import { dayKey } from '../domain/day';
import { generateValidated } from '../ai/retry';
import type { Deps } from './session';

export interface Revealed extends Explanation {
  /** False when the word was already in the deck, or is not Swedish. */
  added: boolean;
}

/**
 * Explains a word the learner touched and puts it in the vocabulary deck, due
 * today. A word the app already knows costs no AI call.
 */
export async function revealWord(deps: Deps, lesson: Pick<Lesson, 'vocabulary' | 'level'>, word: string, context: string): Promise<Revealed> {
  const today = dayKey(deps.now());
  const cards = await deps.repo.loadCards(today);
  let found = knownWord(word, cards, lesson.vocabulary);
  if (!found) {
    const provider = deps.provider(await deps.repo.loadSettings());
    const input = { word, context, level: lesson.level };
    found = await generateValidated(() => provider.explainWord(input), parseExplanation);
  }
  if (!found.sv) return { ...found, added: false };
  if (findCard(cards, found.sv)) return { ...found, added: false };
  await deps.repo.saveCards(addWords(cards, [found], today, 'tap'));
  return { ...found, added: true };
}
