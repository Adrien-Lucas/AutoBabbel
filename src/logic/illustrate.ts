import { imageHint } from '../domain/image';
import type { Card } from '../domain/review';
import { normalize } from '../domain/grading';
import type { ImageHint } from '../domain/types';
import { langs } from '../lang/langs';
import type { Deps } from './session';

/** Words sent to the AI at a time, and at most per opening of the app. */
export const BATCH = 40;
const MOST = 600;

/** A word the AI was never asked about. One it found nothing to show for carries an empty `image`. */
const unasked = (card: Card): boolean => card.image === undefined;
const empty = (card: Card): boolean => card.image !== undefined && !card.image.wiki && !card.image.picto;

/**
 * The AI used to leave abstract words without a picture; it is now asked for
 * something concrete that evokes them. Each deck is put to it once more.
 */
const PASS = '2';
const passKey = () => `autobabbel-pictures-pass-${langs().target}`;
export function secondLook(cards: readonly Card[]): boolean {
  try {
    return localStorage.getItem(passKey()) !== PASS && cards.some(empty);
  } catch {
    return false;
  }
}

/** Reads the AI's answer: for each word it names, what its picture is found with, or nothing. */
export function parsePictures(raw: unknown, asked: readonly Card[]): Map<string, ImageHint> {
  const list = typeof raw === 'object' && raw !== null && Array.isArray((raw as { words?: unknown }).words) ? ((raw as { words: unknown[] }).words) : undefined;
  if (!list) throw new Error('no words');
  const out = new Map<string, ImageHint>();
  list.forEach((item, i) => {
    const named = typeof item === 'object' && item !== null ? (item as { target?: unknown }).target : undefined;
    // By name when the AI copied it, by position otherwise.
    const card = asked.find((c) => typeof named === 'string' && normalize(c.target) === normalize(named)) ?? (list.length === asked.length ? asked[i] : undefined);
    if (card) out.set(normalize(card.target), imageHint(item) ?? {});
  });
  return out;
}

let running = false;

/**
 * Gives the words learned before pictures existed what it takes to find
 * theirs: the AI is asked once per word, a batch at a time. `read` gives the
 * deck as it is now and `write` changes it, so that a review done meanwhile
 * is not undone. Returns how many words were settled. Stops quietly at the
 * first failure: the rest waits for the next opening of the app.
 */
export async function illustrateDeck(deps: Deps, read: () => readonly Card[], write: (change: (cards: Card[]) => Card[]) => void): Promise<number> {
  if (running) return 0;
  running = true;
  const settled = new Set<string>();
  try {
    const settings = await deps.repo.loadSettings();
    const provider = deps.provider(settings);
    if (settings.images === false || provider.name === 'demo' || !provider.pictureWords) return 0;
    if (secondLook(read())) write((cards) => cards.map((c) => (empty(c) ? { ...c, image: undefined } : c)));
    try {
      localStorage.setItem(passKey(), PASS);
    } catch {
      // Without storage, nothing is asked twice anyway.
    }
    while (settled.size < MOST) {
      const batch = read()
        .filter((c) => unasked(c) && !settled.has(normalize(c.target)))
        .slice(0, BATCH);
      if (batch.length === 0) break;
      const found = parsePictures(await provider.pictureWords(batch.map(({ target, native }) => ({ target, native }))), batch);
      const asked = new Set(batch.map((c) => normalize(c.target)));
      write((cards) => cards.map((c) => (unasked(c) && asked.has(normalize(c.target)) ? { ...c, image: found.get(normalize(c.target)) ?? {} } : c)));
      for (const key of asked) settled.add(key);
    }
  } catch {
    // No connection, no credit, an unusable answer: tried again another time.
  } finally {
    running = false;
  }
  return settled.size;
}
