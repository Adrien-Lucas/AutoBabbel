import { describe, expect, it } from 'vitest';
import { addWords, buildSession, hardWords, levelCounts, markKnown, need, parseCards, rate, removeCard, sortCards, type Card } from './review';
import { exportBackup, importBackup, parseBackup } from '../storage/backup';
import { Repo } from '../storage/repo';
import { MemoryStore } from '../storage/store';
import { EMPTY_SUMMARY } from './types';

const TODAY = '2026-12-22';
const card = (target: string, extra: Partial<Card> = {}): Card => ({ target, native: `fr-${target}`, level: 0, lapses: 0, source: 'lesson', ...extra });
const ago = (days: number) => {
  const d = new Date(`${TODAY}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
};

describe('the deck', () => {
  it('takes new words in once, as new words', () => {
    const cards = addWords([card('hej')], [{ target: 'Hej', native: 'salut' }, { target: 'tack', native: 'merci' }, { target: ' ', native: 'x' }], 'tap');
    expect(cards).toEqual([card('hej'), { target: 'tack', native: 'merci', level: 0, lapses: 0, source: 'tap' }]);
  });

  it('moves a word by how well it was known', () => {
    // A new word known at once skips learning; one that was not starts there.
    expect(rate(card('a'), 'yes', TODAY)).toMatchObject({ level: 2, last: TODAY, lapses: 0 });
    expect(rate(card('a'), 'unsure', TODAY)).toMatchObject({ level: 1, last: TODAY });
    expect(rate(card('a'), 'no', TODAY)).toMatchObject({ level: 1, lapses: 1 });
    // Known: one level up, to the top at most. Hesitated: it stays. Not known: back to learning.
    expect(rate(card('a', { level: 3, last: ago(9) }), 'yes', TODAY).level).toBe(4);
    expect(rate(card('a', { level: 4, last: ago(9) }), 'yes', TODAY).level).toBe(4);
    expect(rate(card('a', { level: 3, last: ago(9) }), 'unsure', TODAY)).toMatchObject({ level: 3, last: TODAY });
    expect(rate(card('a', { level: 4, last: ago(9), lapses: 1 }), 'no', TODAY)).toMatchObject({ level: 1, lapses: 2, last: TODAY });
  });

  it('lets a word be marked as known, or removed', () => {
    expect(markKnown(card('a'), TODAY)).toMatchObject({ level: 4, last: TODAY });
    expect(removeCard([card('a'), card('Hej')], 'hej').map((c) => c.target)).toEqual(['a']);
  });

  it('lists words by level, the longest unseen first, and counts them by level', () => {
    const cards = [card('c', { level: 2, last: ago(1) }), card('b', { level: 2, last: ago(5) }), card('z'), card('a', { level: 4, last: ago(2) })];
    expect(sortCards(cards).map((c) => c.target)).toEqual(['z', 'b', 'c', 'a']);
    expect(levelCounts(cards)).toEqual([1, 0, 2, 0, 1]);
  });

  it('names the words that keep being forgotten', () => {
    expect(hardWords([card('a', { lapses: 2 }), card('b', { lapses: 5 }), card('c', { lapses: 1 })])).toEqual(['b', 'a']);
  });
});

describe('a review session', () => {
  it('ranks words in progress by level and time since the last review', () => {
    // The same wait weighs more on a word that is less known.
    expect(need(card('a', { level: 1, last: ago(2) }), TODAY)).toBeGreaterThan(need(card('b', { level: 3, last: ago(2) }), TODAY));
    expect(need(card('a', { level: 3, last: ago(2) }), TODAY)).toBeLessThan(1);
    expect(need(card('a', { level: 3, last: ago(10) }), TODAY)).toBeGreaterThanOrEqual(1);
    // A word often forgotten comes first among equals.
    expect(need(card('a', { level: 2, last: ago(3), lapses: 3 }), TODAY)).toBeGreaterThan(need(card('b', { level: 2, last: ago(3) }), TODAY));
    expect(need(card('new'), TODAY)).toBe(0);
  });

  it('mixes the words that need it most with about a third of new ones', () => {
    const going = Array.from({ length: 20 }, (_, i) => card(`g${i}`, { level: 1, last: ago(i + 1) }));
    const fresh = Array.from({ length: 20 }, (_, i) => card(`n${i}`));
    const session = buildSession([...going, ...fresh], TODAY, 15);
    expect(session.cards).toHaveLength(15);
    expect(session.fresh).toBe(5);
    expect(session.waiting).toBe(15);
    // The longest unseen first, and a new word after every two others.
    expect(session.cards.slice(0, 6).map((c) => c.target)).toEqual(['g19', 'g18', 'n0', 'g17', 'g16', 'n1']);
  });

  it('puts the words the learner asked to see first among the new ones', () => {
    const session = buildSession([card('a'), card('b', { source: 'tap' })], TODAY, 10);
    expect(session.cards.map((c) => c.target)).toEqual(['b', 'a']);
  });

  it('fills up with new words when few are in progress, and leaves today’s words alone', () => {
    const cards = [card('done', { level: 1, last: TODAY }), card('old', { level: 2, last: ago(6) }), ...Array.from({ length: 30 }, (_, i) => card(`n${i}`))];
    const session = buildSession(cards, TODAY, 10);
    expect(session.cards).toHaveLength(10);
    expect(session.cards.map((c) => c.target)).not.toContain('done');
    expect(session.cards[0]!.target).toBe('old');
    expect(session.fresh).toBe(9);
    expect(session.doneToday).toBe(1);
  });

  it('takes recently seen words only when nothing else is left, never the acquired ones', () => {
    const cards = [card('calm', { level: 3, last: ago(1) }), card('top', { level: 4, last: ago(1) }), card('needy', { level: 2, last: ago(4) })];
    expect(buildSession(cards, TODAY, 10).cards.map((c) => c.target)).toEqual(['needy', 'calm']);
    expect(buildSession([card('top', { level: 4, last: ago(40) })], TODAY, 10).cards.map((c) => c.target)).toEqual(['top']);
    expect(buildSession([], TODAY, 10)).toEqual({ cards: [], fresh: 0, waiting: 0, doneToday: 0 });
  });
});

describe('stored decks', () => {
  it('ignores stored cards it cannot use', () => {
    expect(parseCards({ cards: [card('ok', { level: 99 as never, last: ago(1) }), { target: 'x' }, null, card('nolast', { level: 2 })] })).toEqual([
      card('ok', { level: 4, last: ago(1) }),
      card('nolast'),
    ]);
    expect(parseCards(undefined)).toEqual([]);
  });

  it('converts a deck stored before levels', () => {
    const old = (target: string, box: number, due: string, lapses = 0) => ({ target, native: `fr-${target}`, box, due, lapses, source: 'lesson' });
    expect(parseCards({ cards: [old('never', 0, TODAY), old('lapsed', 0, '2026-12-23', 2), old('once', 1, '2026-12-23'), old('far', 5, '2027-01-20')] })).toEqual([
      card('never'),
      card('lapsed', { level: 1, last: TODAY, lapses: 2 }),
      card('once', { level: 2, last: TODAY }),
      card('far', { level: 4, last: '2026-12-16' }),
    ]);
  });

  it('starts from the words of past lessons and is kept in the backup', async () => {
    const store = new MemoryStore();
    const repo = new Repo(store);
    await repo.saveSummary({ ...EMPTY_SUMMARY, vocabulary: [{ target: 'hej', native: 'salut' }] });
    const cards = await repo.loadCards();
    expect(cards).toEqual([{ target: 'hej', native: 'salut', level: 0, lapses: 0, source: 'lesson' }]);
    await repo.saveCards([rate(cards[0]!, 'yes', TODAY)]);

    const backup = parseBackup(JSON.stringify(await exportBackup(store, new Date())));
    const other = new MemoryStore();
    await importBackup(other, backup);
    expect((await new Repo(other).loadCards())[0]).toMatchObject({ target: 'hej', level: 2, last: TODAY });

    await repo.resetProgress();
    expect(await repo.loadCards()).toEqual([]);
  });
});
