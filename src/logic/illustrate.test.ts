import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Card } from '../domain/review';
import { DEFAULT_SETTINGS } from '../domain/types';
import { BATCH, illustrateDeck, parsePictures } from './illustrate';
import type { Deps } from './session';

const card = (target: string, extra: Partial<Card> = {}): Card => ({ target, native: target, level: 1, lapses: 0, source: 'lesson', ...extra });

function setup(cards: Card[], answer: (words: { target: string }[]) => unknown, settings = {}) {
  let deck = cards;
  const pictureWords = vi.fn(async (words: { target: string; native: string }[]) => answer(words));
  const deps = {
    repo: { loadSettings: async () => ({ ...DEFAULT_SETTINGS, apiKey: 'k', ...settings }) },
    provider: () => ({ name: 'claude', pictureWords }),
  } as unknown as Deps;
  return { deps, pictureWords, read: () => deck, write: (change: (c: Card[]) => Card[]) => void (deck = change(deck)), deck: () => deck };
}

const all = (words: { target: string }[]) => ({ words: words.map((w) => (w.target === 'en vana' ? { target: w.target, wiki: '', picto: '' } : { target: w.target, wiki: 'Title', picto: 'key' })) });

beforeEach(() => localStorage.clear());

describe('illustrating the words already learned', () => {
  it('puts the words once left without a picture to the AI one more time, and only one', async () => {
    const s = setup([card('smal', { image: {} }), card('en vana', { image: {} }), card('en hals', { image: { picto: 'throat' } })], all);
    expect(await illustrateDeck(s.deps, s.read, s.write)).toBe(2);
    expect(s.pictureWords.mock.calls[0]![0].map((w) => w.target)).toEqual(['smal', 'en vana']);
    expect(s.deck().map((c) => c.image)).toEqual([{ wiki: 'Title', picto: 'key' }, {}, { picto: 'throat' }]);
    expect(await illustrateDeck(s.deps, s.read, s.write)).toBe(0);
    expect(s.pictureWords).toHaveBeenCalledTimes(1);
  });

  it('asks once for every word without a picture, and marks those with nothing to show', async () => {
    const s = setup([card('en axel'), card('en vana'), card('en hals', { image: { picto: 'throat' } })], all);
    expect(await illustrateDeck(s.deps, s.read, s.write)).toBe(2);
    expect(s.pictureWords).toHaveBeenCalledTimes(1);
    expect(s.pictureWords.mock.calls[0]![0].map((w) => w.target)).toEqual(['en axel', 'en vana']);
    expect(s.deck().map((c) => c.image)).toEqual([{ wiki: 'Title', picto: 'key' }, {}, { picto: 'throat' }]);
    // Nothing is left to ask.
    expect(await illustrateDeck(s.deps, s.read, s.write)).toBe(0);
    expect(s.pictureWords).toHaveBeenCalledTimes(1);
  });

  it('works through a large deck a batch at a time, keeping what a review changed meanwhile', async () => {
    const s = setup(Array.from({ length: BATCH + 5 }, (_, i) => card(`ord${i}`)), all);
    s.pictureWords.mockImplementationOnce(async (words) => {
      s.write((cards) => cards.map((c) => (c.target === 'ord0' ? { ...c, level: 4 } : c)));
      return all(words);
    });
    expect(await illustrateDeck(s.deps, s.read, s.write)).toBe(BATCH + 5);
    expect(s.pictureWords).toHaveBeenCalledTimes(2);
    expect(s.deck()[0]).toMatchObject({ level: 4, image: { wiki: 'Title' } });
    expect(s.deck().every((c) => c.image)).toBe(true);
  });

  it('stops at a failure and leaves the rest for another time', async () => {
    const s = setup([card('en axel')], () => {
      throw new Error('offline');
    });
    expect(await illustrateDeck(s.deps, s.read, s.write)).toBe(0);
    expect(s.deck()[0]!.image).toBeUndefined();
  });

  it('asks nothing when pictures are turned off', async () => {
    const s = setup([card('en axel')], all, { images: false });
    expect(await illustrateDeck(s.deps, s.read, s.write)).toBe(0);
    expect(s.pictureWords).not.toHaveBeenCalled();
  });

  it('reads an answer by name, or by position when the names were changed', () => {
    const asked = [card('en axel'), card('ett spår')];
    expect(parsePictures({ words: [{ target: 'ett spår', wiki: 'Railway track', picto: '' }] }, asked)).toEqual(new Map([['ett spår', { wiki: 'Railway track' }]]));
    expect([...parsePictures({ words: [{ target: 'axel', wiki: 'Shoulder', picto: '' }, { target: 'spår', wiki: '', picto: '' }] }, asked).values()]).toEqual([{ wiki: 'Shoulder' }, {}]);
    expect(() => parsePictures({}, asked)).toThrow();
  });
});
