import { describe, expect, it, vi } from 'vitest';
import { DemoProvider } from '../ai/demo';
import type { AiProvider } from '../ai/provider';
import { wordPrompt } from '../ai/word-prompt';
import { revealWord } from '../logic/words';
import type { Deps } from '../logic/session';
import { Repo } from '../storage/repo';
import { MemoryStore } from '../storage/store';
import { makeLesson } from './fixtures';
import { knownWord, parseExplanation, wordAt } from './word';

describe('touched word', () => {
  it('is the word around the tap, with Swedish letters and inner hyphens', () => {
    const text = 'Jag åker till Göteborg i morgon, e-post och "hej".';
    expect(wordAt(text, 5)).toBe('åker');
    expect(wordAt(text, 8)).toBe('åker');
    expect(wordAt(text, 16)).toBe('Göteborg');
    expect(wordAt(text, text.indexOf('e-post') + 3)).toBe('e-post');
    expect(wordAt(text, text.indexOf('hej') + 1)).toBe('hej');
    expect(wordAt(text, text.indexOf(',') + 1)).toBe('');
    expect(wordAt('', 0)).toBe('');
  });

  it('is found without the AI when the lesson or the deck has it', () => {
    const vocabulary = [{ sv: 'en bok', fr: 'un livre' }, { sv: 'att läsa', fr: 'lire' }];
    expect(knownWord('Bok', [], vocabulary)).toEqual({ sv: 'en bok', fr: 'un livre' });
    expect(knownWord('läsa', [], vocabulary)).toEqual({ sv: 'att läsa', fr: 'lire' });
    expect(knownWord('läser', [], vocabulary)).toBeUndefined();
  });

  it('reads the explanation and refuses a Swedish word without translation', () => {
    expect(parseExplanation({ sv: ' att gå ', fr: 'aller', note: 'prétérit' })).toEqual({ sv: 'att gå', fr: 'aller', note: 'prétérit' });
    expect(parseExplanation({ sv: '', fr: '', note: '' })).toEqual({ sv: '', fr: '' });
    expect(() => parseExplanation({ sv: 'hej', fr: '' })).toThrow();
    expect(() => parseExplanation(null)).toThrow();
    expect(wordPrompt({ word: 'gick', context: 'Jag gick hem.', level: 'A2' })).toContain('forme de dictionnaire');
  });
});

describe('revealing a word', () => {
  const NOW = new Date('2026-12-22T10:00:00');
  function setup(explain: AiProvider['explainWord']) {
    const repo = new Repo(new MemoryStore());
    const provider = Object.assign(new DemoProvider(), { explainWord: explain }) as AiProvider;
    const deps = { repo, provider: () => provider, now: () => NOW } as unknown as Deps;
    return { repo, deps };
  }

  it('asks the AI, then puts the dictionary form in the deck, due today', async () => {
    const explain = vi.fn().mockResolvedValue({ sv: 'att gå', fr: 'aller, marcher', note: 'prétérit de att gå' });
    const { repo, deps } = setup(explain);
    const revealed = await revealWord(deps, makeLesson(), 'gick', 'Jag gick hem.');
    expect(explain).toHaveBeenCalledWith({ word: 'gick', context: 'Jag gick hem.', level: 'A1' });
    expect(revealed).toEqual({ sv: 'att gå', fr: 'aller, marcher', note: 'prétérit de att gå', added: true });
    expect(await repo.loadCards('2026-12-22')).toEqual([{ sv: 'att gå', fr: 'aller, marcher', box: 0, due: '2026-12-22', lapses: 0, source: 'tap' }]);

    const again = await revealWord(deps, makeLesson(), 'gick', 'Jag gick hem.');
    expect(again.added).toBe(false);
    expect((await repo.loadCards('2026-12-22')).length).toBe(1);
  });

  it('costs no AI call for a word of the lesson, and adds nothing for a word that is not Swedish', async () => {
    const explain = vi.fn().mockResolvedValue({ sv: '', fr: '', note: '' });
    const { repo, deps } = setup(explain);
    const known = await revealWord(deps, makeLesson(), 'Tack', 'Tack!');
    expect(known).toEqual({ sv: 'tack', fr: 'merci', added: true });
    expect(explain).not.toHaveBeenCalled();
    const french = await revealWord(deps, makeLesson(), 'bonjour', 'bonjour');
    expect(french.added).toBe(false);
    expect((await repo.loadCards('2026-12-22')).map((c) => c.sv)).toEqual(['tack']);
  });
});
