import { normalize } from './grading';
import type { WordPair } from './types';

/**
 * Spaced repetition of vocabulary. Each word sits in a box; a word that is
 * known moves up a box and comes back after a longer wait, a word that is not
 * goes back to the first box and comes back tomorrow.
 */
export interface Card {
  sv: string;
  fr: string;
  /** Position in INTERVALS. */
  box: number;
  /** Day (`YYYY-MM-DD`) from which the word is to be reviewed. */
  due: string;
  /** Times the word was not known. */
  lapses: number;
  /** Where the word comes from: a lesson's vocabulary, or a word the learner asked to see. */
  source: 'lesson' | 'tap';
}

/** Days to wait after a word was known, by box. */
export const INTERVALS = [1, 3, 7, 16, 35, 80, 180];
export const SESSION_SIZE = 15;

export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const key = (sv: string) => normalize(sv);

/** Adds words not yet in the deck. A word the learner asked to see is due today; a lesson's words tomorrow. */
export function addWords(cards: readonly Card[], pairs: readonly WordPair[], today: string, source: Card['source']): Card[] {
  const seen = new Set(cards.map((c) => key(c.sv)));
  const out = [...cards];
  for (const pair of pairs) {
    const sv = pair.sv.trim();
    const fr = pair.fr.trim();
    if (!sv || !fr || seen.has(key(sv))) continue;
    seen.add(key(sv));
    out.push({ sv, fr, box: 0, due: source === 'tap' ? today : addDays(today, 1), lapses: 0, source });
  }
  return out;
}

export const findCard = (cards: readonly Card[], sv: string): Card | undefined => cards.find((c) => key(c.sv) === key(sv));

/** Words to review today, the most overdue first, then the least known. */
export function dueCards(cards: readonly Card[], today: string, limit = SESSION_SIZE): Card[] {
  return cards
    .filter((c) => c.due <= today)
    .sort((a, b) => a.due.localeCompare(b.due) || a.box - b.box)
    .slice(0, limit);
}

export const dueCount = (cards: readonly Card[], today: string): number => cards.filter((c) => c.due <= today).length;

/** The card after an answer. */
export function rate(card: Card, known: boolean, today: string): Card {
  if (!known) return { ...card, box: 0, due: addDays(today, 1), lapses: card.lapses + 1 };
  const box = Math.min(card.box + 1, INTERVALS.length - 1);
  return { ...card, box, due: addDays(today, INTERVALS[card.box] ?? 1) };
}

export function replaceCard(cards: readonly Card[], card: Card): Card[] {
  return cards.map((c) => (key(c.sv) === key(card.sv) ? card : c));
}

/** Words that keep being forgotten, for the tutor to bring back in lessons. */
export const hardWords = (cards: readonly Card[], limit = 20): string[] =>
  cards
    .filter((c) => c.lapses >= 2)
    .sort((a, b) => b.lapses - a.lapses)
    .slice(0, limit)
    .map((c) => c.sv);

/** Reads what is stored, dropping anything unusable. */
export function parseCards(raw: unknown): Card[] {
  const list = typeof raw === 'object' && raw !== null && Array.isArray((raw as { cards?: unknown }).cards) ? (raw as { cards: unknown[] }).cards : [];
  const out: Card[] = [];
  for (const c of list) {
    if (typeof c !== 'object' || c === null) continue;
    const { sv, fr, box, due, lapses, source } = c as Record<string, unknown>;
    if (typeof sv !== 'string' || typeof fr !== 'string' || typeof due !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(due)) continue;
    out.push({
      sv,
      fr,
      box: typeof box === 'number' ? Math.max(0, Math.min(INTERVALS.length - 1, Math.floor(box))) : 0,
      due,
      lapses: typeof lapses === 'number' ? Math.max(0, Math.floor(lapses)) : 0,
      source: source === 'tap' ? 'tap' : 'lesson',
    });
  }
  return out;
}
