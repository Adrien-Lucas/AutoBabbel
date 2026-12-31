import { target as pack } from '../lang/packs';
import { normalize } from './grading';
import type { Card } from './review';
import type { ImageHint, WordPair } from './types';
import { imageHint } from './image';

/** What the AI is asked when the learner wants a word explained. */
export interface WordInput {
  word: string;
  /** The sentence or passage the word was touched in. */
  context: string;
  level: string;
}

export interface Explanation {
  /** Dictionary form, the one that goes into the vocabulary deck. */
  target: string;
  native: string;
  /** A short remark on the form met in the text, if useful. */
  note?: string;
  /** What to find a picture of the word with. */
  image?: ImageHint;
}

export class WordError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WordError';
  }
}

const LETTER = /[\p{L}\p{M}]/u;
const INSIDE = /[\p{L}\p{M}'’-]/u;

/** The word around a position in a text, or nothing between words. */
export function wordAt(text: string, offset: number): string {
  let at = Math.max(0, Math.min(offset, text.length));
  // A tap often lands just after the last letter of a word.
  if (!LETTER.test(text[at] ?? '') && LETTER.test(text[at - 1] ?? '')) at -= 1;
  if (!LETTER.test(text[at] ?? '')) return '';
  let start = at;
  let end = at + 1;
  while (start > 0 && INSIDE.test(text[start - 1]!)) start -= 1;
  while (end < text.length && INSIDE.test(text[end]!)) end += 1;
  return text.slice(start, end).replace(/^['’-]+|['’-]+$/g, '');
}

/** Keeps the passage short enough to send, centred on nothing in particular. */
export const trimContext = (text: string, max = 300): string => text.replace(/\s+/g, ' ').trim().slice(0, max);

/** A word already known to the app: in the deck or in the lesson's vocabulary. */
export function knownWord(word: string, cards: readonly Card[], vocabulary: readonly WordPair[]): Explanation | undefined {
  const key = normalize(word);
  // "en bok" and "att läsa" are stored with their article or particle.
  const same = (target: string) => normalize(target) === key || normalize(target.replace(pack().particle, '')) === key;
  // A word of the learner's own language is known when it is the whole translation of a word.
  const hit = [...vocabulary, ...cards].find((p) => same(p.target)) ?? [...vocabulary, ...cards].find((p) => normalize(p.native) === key);
  return hit ? { target: hit.target, native: hit.native, ...(hit.image ? { image: hit.image } : {}) } : undefined;
}

/** Reads the AI's answer. An empty `target` means the word is not Swedish. */
export function parseExplanation(raw: unknown): Explanation {
  if (typeof raw !== 'object' || raw === null) throw new WordError('not an object');
  const { target, native, note, wiki, picto } = raw as Record<string, unknown>;
  const image = imageHint({ wiki, picto });
  if (typeof target !== 'string' || typeof native !== 'string') throw new WordError('missing fields');
  if (target.trim() && !native.trim()) throw new WordError('no translation');
  return { target: target.trim().slice(0, 80), native: native.trim().slice(0, 160), ...(typeof note === 'string' && note.trim() ? { note: note.trim().slice(0, 200) } : {}), ...(image ? { image } : {}) };
}
