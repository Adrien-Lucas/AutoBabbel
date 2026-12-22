import { describe, expect, it } from 'vitest';
import { addDays, addWords, dueCards, dueCount, findCard, hardWords, INTERVALS, parseCards, rate, replaceCard, type Card } from './review';
import { exportBackup, importBackup, parseBackup } from '../storage/backup';
import { Repo } from '../storage/repo';
import { MemoryStore } from '../storage/store';
import { EMPTY_SUMMARY } from './types';

const TODAY = '2026-12-22';
const card = (sv: string, over: Partial<Card> = {}): Card => ({ sv, fr: `fr-${sv}`, box: 0, due: TODAY, lapses: 0, source: 'lesson', ...over });

describe('vocabulary deck', () => {
  it('adds new words once, due tomorrow from a lesson and today when asked for', () => {
    let cards = addWords([], [{ sv: 'hej', fr: 'salut' }, { sv: ' Hej ', fr: 'bonjour' }, { sv: '', fr: 'x' }], TODAY, 'lesson');
    expect(cards).toEqual([{ sv: 'hej', fr: 'salut', box: 0, due: '2026-12-23', lapses: 0, source: 'lesson' }]);
    cards = addWords(cards, [{ sv: 'tack', fr: 'merci' }, { sv: 'HEJ', fr: 'salut' }], TODAY, 'tap');
    expect(cards.map((c) => [c.sv, c.due, c.source])).toEqual([['hej', '2026-12-23', 'lesson'], ['tack', TODAY, 'tap']]);
    expect(findCard(cards, 'Tack')?.fr).toBe('merci');
  });

  it('crosses months and years when counting days', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('brings a known word back later each time, and a forgotten one tomorrow', () => {
    let c = card('hej');
    const waits: number[] = [];
    let day = TODAY;
    for (let i = 0; i < 8; i++) {
      c = rate(c, true, day);
      waits.push((Date.parse(c.due) - Date.parse(day)) / 86_400_000);
      day = c.due;
    }
    expect(waits).toEqual([1, 3, 7, 16, 35, 80, 180, 180]);
    expect(c.box).toBe(INTERVALS.length - 1);
    const forgotten = rate(c, false, day);
    expect(forgotten).toMatchObject({ box: 0, due: addDays(day, 1), lapses: 1 });
  });

  it('offers what is due, the most overdue and least known first, up to a session', () => {
    const cards = [card('a', { due: '2026-12-23' }), card('b', { box: 3 }), card('c', { due: '2026-12-01' }), card('d')];
    expect(dueCards(cards, TODAY).map((c) => c.sv)).toEqual(['c', 'd', 'b']);
    expect(dueCards(cards, TODAY, 2).map((c) => c.sv)).toEqual(['c', 'd']);
    expect(dueCount(cards, TODAY)).toBe(3);
    expect(replaceCard(cards, card('B', { box: 5 }))[1]!.box).toBe(5);
  });

  it('reports the words that keep being forgotten', () => {
    expect(hardWords([card('a', { lapses: 1 }), card('b', { lapses: 4 }), card('c', { lapses: 2 })])).toEqual(['b', 'c']);
  });

  it('ignores stored cards it cannot use', () => {
    expect(parseCards({ cards: [card('ok', { box: 99 }), { sv: 'x' }, null, { sv: 'y', fr: 'z', due: 'tomorrow' }] })).toEqual([card('ok', { box: INTERVALS.length - 1 })]);
    expect(parseCards(undefined)).toEqual([]);
  });

  it('starts from the words of past lessons, all due, and is kept in the backup', async () => {
    const store = new MemoryStore();
    const repo = new Repo(store);
    await repo.saveSummary({ ...EMPTY_SUMMARY, vocabulary: [{ sv: 'hej', fr: 'salut' }] });
    const cards = await repo.loadCards(TODAY);
    expect(cards).toEqual([{ sv: 'hej', fr: 'salut', box: 0, due: TODAY, lapses: 0, source: 'lesson' }]);
    await repo.saveCards([rate(cards[0]!, true, TODAY)]);

    const backup = parseBackup(JSON.stringify(await exportBackup(store, new Date())));
    const other = new MemoryStore();
    await importBackup(other, backup);
    expect((await new Repo(other).loadCards(TODAY))[0]).toMatchObject({ sv: 'hej', box: 1, due: '2026-12-23' });

    await repo.resetProgress();
    expect(await repo.loadCards(TODAY)).toEqual([]);
  });
});
