import { t } from '../i18n';
import { langs } from '../lang/langs';
import { normalize } from './grading';
import type { ImageHint, WordPair } from './types';

/**
 * Vocabulary reviews. Each word has a level of knowledge and the day it was
 * last reviewed; nothing else. A session is put together from these two: the
 * words that most need it, and a few new ones.
 */
export type Level = 0 | 1 | 2 | 3 | 4;

/** The levels' French names, which are also their keys for `t`: on screen, use `levelName`. */
export const LEVEL_NAMES = ['Nouveau', 'En apprentissage', 'En cours', 'Bien connu', 'Acquis'] as const;
/** The name of a level, in the app's language. */
export function levelName(level: number): string {
  switch (level) {
    case 0:
      return t('Nouveau');
    case 1:
      return t('En apprentissage');
    case 2:
      return t('En cours');
    case 3:
      return t('Bien connu');
    case 4:
      return t('Acquis');
    default:
      return '';
  }
}
export const TOP_LEVEL: Level = 4;
/** From this level on, a word counts as known. */
export const KNOWN_LEVEL: Level = 3;

export interface Card {
  target: string;
  native: string;
  /** How well the word is known. Zero until its first review. */
  level: Level;
  /** Day (`YYYY-MM-DD`) of the last review. Absent for a word never reviewed. */
  last?: string;
  /** Times the word was not known. */
  lapses: number;
  /** Where the word comes from: a lesson's vocabulary, or a word the learner asked to see. */
  source: 'lesson' | 'tap';
  /** A noun's plural, when the lesson gave one. */
  plural?: string;
  /** What to find its picture with, when the tutor gave it. */
  image?: ImageHint;
}

export type Rating = 'no' | 'unsure' | 'yes';

export const SESSION_SIZES = [10, 15, 25] as const;
export const SESSION_SIZE = 15;

export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const daysBetween = (from: string, to: string): number => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);

const key = (target: string) => normalize(target);

/** Adds words not yet in the deck, as new words. */
export function addWords(cards: readonly Card[], pairs: readonly WordPair[], source: Card['source']): Card[] {
  const seen = new Set(cards.map((c) => key(c.target)));
  const out = [...cards];
  for (const pair of pairs) {
    const target = pair.target.trim();
    const native = pair.native.trim();
    if (!target || !native) continue;
    if (seen.has(key(target))) {
      // A word already known gains what it takes to find its picture.
      const at = pair.image ? out.findIndex((c) => key(c.target) === key(target) && !c.image) : -1;
      if (at >= 0) out[at] = { ...out[at]!, image: pair.image };
      continue;
    }
    seen.add(key(target));
    out.push({ target, native, level: 0, lapses: 0, source, ...(pair.plural ? { plural: pair.plural } : {}), ...(pair.image ? { image: pair.image } : {}) });
  }
  return out;
}

export const findCard = (cards: readonly Card[], target: string): Card | undefined => cards.find((c) => key(c.target) === key(target));

/**
 * The card after an answer. Not known: back to learning. Hesitated: the level
 * stays. Known: one level up; a new word known at once skips learning.
 */
export function rate(card: Card, rating: Rating, today: string): Card {
  const next = { ...card, last: today };
  if (rating === 'no') return { ...next, level: 1, lapses: card.lapses + 1 };
  if (rating === 'unsure') return { ...next, level: Math.max(1, card.level) as Level };
  return { ...next, level: (card.level === 0 ? 2 : Math.min(TOP_LEVEL, card.level + 1)) as Level };
}

/** A word the learner says they already know: at the top, without a review. */
export const markKnown = (card: Card, today: string): Card => ({ ...card, level: TOP_LEVEL, last: today });

export function replaceCard(cards: readonly Card[], card: Card): Card[] {
  return cards.map((c) => (key(c.target) === key(card.target) ? card : c));
}

export const removeCard = (cards: readonly Card[], target: string): Card[] => cards.filter((c) => key(c.target) !== key(target));

/**
 * How long a word of each level can rest before a review is worth it, in days.
 * Only used to rank words against each other when a session is built.
 */
const REST = [0, 1, 3, 8, 25];

/** How much a word in progress needs a review: 1 and above means now. */
export function need(card: Card, today: string): number {
  if (card.level === 0 || !card.last) return 0;
  return daysBetween(card.last, today) / (REST[card.level] ?? 1) + Math.min(card.lapses, 5) * 0.1;
}

export interface Session {
  cards: Card[];
  /** Words of the session never reviewed before. */
  fresh: number;
  /** New words left in the deck after this session. */
  waiting: number;
  /** Words already reviewed today. */
  doneToday: number;
}

/**
 * The next review session, of at most `size` words:
 * - first the words in progress that need it most (long unseen for their level, often forgotten);
 * - a share of new words, about a third, the ones the learner asked to see first;
 * - if that does not fill it, more new words, then words in progress seen more recently.
 * A word reviewed today is left alone. New words are spread among the others.
 */
export function buildSession(cards: readonly Card[], today: string, size = SESSION_SIZE): Session {
  const pool = cards.filter((c) => c.last !== today);
  const fresh = pool.filter((c) => c.level === 0).sort((a, b) => Number(b.source === 'tap') - Number(a.source === 'tap'));
  const going = pool
    .filter((c) => c.level > 0)
    .map((c) => ({ c, n: need(c, today) }))
    .sort((a, b) => b.n - a.n || a.c.level - b.c.level);

  const share = Math.min(fresh.length, Math.ceil(size / 3));
  const needy = going.filter((g) => g.n >= 1).slice(0, size - share);
  const news = fresh.slice(0, size - needy.length);
  const calm = going.filter((g) => g.n < 1 && g.c.level < TOP_LEVEL).slice(0, Math.max(0, size - needy.length - news.length));
  const old = [...needy, ...calm].map((g) => g.c);

  // Two words in progress, then a new one, and so on.
  const out: Card[] = [];
  let o = 0;
  let n = 0;
  while (o < old.length || n < news.length) {
    for (let i = 0; i < 2 && o < old.length; i++) out.push(old[o++]!);
    if (n < news.length) out.push(news[n++]!);
  }
  return {
    cards: out,
    fresh: news.length,
    waiting: cards.filter((c) => c.level === 0).length - news.length,
    doneToday: cards.filter((c) => c.last === today).length,
  };
}

/** Sorted for reading: by level, then the longest unseen first. */
export function sortCards(cards: readonly Card[]): Card[] {
  return [...cards].sort((a, b) => a.level - b.level || (a.last ?? '').localeCompare(b.last ?? '') || a.target.localeCompare(b.target, langs().target));
}

export const levelCounts = (cards: readonly Card[]): number[] => LEVEL_NAMES.map((_, level) => cards.filter((c) => c.level === level).length);

/** Words that keep being forgotten, for the tutor to bring back in lessons. */
export const hardWords = (cards: readonly Card[], limit = 20): string[] =>
  cards
    .filter((c) => c.lapses >= 2)
    .sort((a, b) => b.lapses - a.lapses)
    .slice(0, limit)
    .map((c) => c.target);

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** The waits of the earlier scheme, by box: used once, to read a deck stored before levels. */
const OLD_WAITS = [1, 3, 7, 16, 35, 80, 180];
const OLD_LEVELS: Level[] = [1, 2, 2, 3, 3, 4, 4];

/** Reads what is stored, dropping anything unusable. A deck from before levels is converted. */
export function parseCards(raw: unknown): Card[] {
  const list = typeof raw === 'object' && raw !== null && Array.isArray((raw as { cards?: unknown }).cards) ? (raw as { cards: unknown[] }).cards : [];
  const out: Card[] = [];
  for (const c of list) {
    if (typeof c !== 'object' || c === null) continue;
    const { target, native, level, last, box, due, lapses, source, plural } = c as Record<string, unknown>;
    if (typeof target !== 'string' || typeof native !== 'string') continue;
    const card: Card = { target, native, level: 0, lapses: typeof lapses === 'number' ? Math.max(0, Math.floor(lapses)) : 0, source: source === 'tap' ? 'tap' : 'lesson' };
    if (typeof plural === 'string' && plural) card.plural = plural;
    if (typeof level === 'number') {
      card.level = Math.max(0, Math.min(TOP_LEVEL, Math.floor(level))) as Level;
      if (typeof last === 'string' && DAY.test(last)) card.last = last;
    } else if (typeof box === 'number' && typeof due === 'string' && DAY.test(due)) {
      // Before levels: a box and a due day. A word never answered stays new.
      const b = Math.max(0, Math.min(OLD_WAITS.length - 1, Math.floor(box)));
      if (b > 0 || card.lapses > 0) {
        card.level = b === 0 ? 1 : OLD_LEVELS[b]!;
        card.last = addDays(due, -(b === 0 ? 1 : OLD_WAITS[b - 1]!));
      }
    }
    // A word in progress always has a day; without one it is taken as new.
    if (card.level > 0 && !card.last) card.level = 0;
    out.push(card);
  }
  return out;
}
