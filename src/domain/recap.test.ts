import { describe, expect, it } from 'vitest';
import { finishedRecord, RIGHT, WRONG } from './fixtures';
import { buildRecapInput, localRecap, parseRecap, RecapFormatError } from './recap';

describe('buildRecapInput', () => {
  it('has no mistake for a perfect lesson', () => {
    const input = buildRecapInput(finishedRecord(RIGHT));
    expect(input.mistakes).toEqual([]);
    expect(input.score).toMatchObject({ correct: 4, total: 4 });
    expect(input.title).toBe('Leçon test');
  });

  it('describes each mistake with what was asked, given and expected', () => {
    const { mistakes } = buildRecapInput(finishedRecord(WRONG));
    expect(mistakes.map((m) => m.exerciseId)).toEqual(['e2', 'e3', 'e4', 'e5']);
    expect(mistakes[0]).toMatchObject({
      question: 'Comment dit-on « merci » ?',
      given: 'Hej',
      expected: 'Tack',
      verdict: 'wrong',
      explanation: 'Tack = merci.',
    });
    expect(mistakes[1]).toMatchObject({
      question: 'Jag kommer ___ Frankrike.',
      given: 'Jag kommer fran Frankrike.',
      expected: 'Jag kommer från Frankrike.',
      verdict: 'accent',
    });
    expect(mistakes[2]).toMatchObject({ given: 'heter Jag Anna', expected: 'Jag heter Anna' });
    expect(mistakes[3]).toMatchObject({ given: 'ja ≠ non', expected: 'ja = oui, nej = non' });
  });
});

describe('localRecap', () => {
  it('congratulates on a perfect lesson', () => {
    const recap = localRecap(buildRecapInput(finishedRecord(RIGHT)));
    expect(recap.source).toBe('local');
    expect(recap.summary).toContain('4 sur 4');
    expect(recap.advice).toEqual([]);
  });

  it('mentions accents when one was missed', () => {
    const recap = localRecap(buildRecapInput(finishedRecord(WRONG)));
    expect(recap.summary).toContain('0 bonnes réponses sur 4');
    expect(recap.advice.join(' ')).toContain('å, ä et ö');
    expect(recap.mistakes).toHaveLength(4);
  });
});

describe('parseRecap', () => {
  const input = buildRecapInput(finishedRecord(WRONG));

  it('takes wording from the AI and facts from the app', () => {
    const recap = parseRecap(
      {
        summary: ' Bon début. ',
        mistakes: [
          { exerciseId: 'e2', explanation: 'Explication IA.', given: 'inventé', expected: 'inventé' },
          { exerciseId: 'e99', explanation: 'Exercice inexistant.' },
        ],
        advice: ['Conseil 1', '', 'Conseil 2'],
        weakPoints: ['accents'],
      },
      input,
    );
    expect(recap.source).toBe('ai');
    expect(recap.summary).toBe('Bon début.');
    expect(recap.mistakes).toHaveLength(4);
    expect(recap.mistakes[0]).toMatchObject({ given: 'Hej', expected: 'Tack', explanation: 'Explication IA.' });
    // No AI explanation for e3: the exercise's own explanation is kept.
    expect(recap.mistakes[1]?.explanation).toBe('från = de.');
    expect(recap.advice).toEqual(['Conseil 1', 'Conseil 2']);
    expect(recap.weakPoints).toEqual(['accents']);
  });

  it('caps advice and weak points', () => {
    const many = Array.from({ length: 9 }, (_, i) => `point ${i}`);
    const recap = parseRecap({ summary: 's', advice: many, weakPoints: many }, input);
    expect(recap.advice).toHaveLength(5);
    expect(recap.weakPoints).toHaveLength(5);
  });

  it.each([null, 'texte', [], {}, { summary: '  ' }])('rejects %j', (value) => {
    expect(() => parseRecap(value, input)).toThrow(RecapFormatError);
  });
});

describe('matching correction', () => {
  it('lists only the pairs that were confused, once each', () => {
    const answers = { ...RIGHT, e5: { type: 'matching' as const, mistakes: [[2, 0], [0, 2], [2, 0]] as [number, number][] } };
    const { mistakes } = buildRecapInput(finishedRecord(answers));
    expect(mistakes).toHaveLength(1);
    expect(mistakes[0]?.expected).toBe('ja = oui, hej = salut');
    expect(mistakes[0]?.given).toBe('hej ≠ oui, ja ≠ salut');
  });
});

describe('merges asked by the recap', () => {
  const input = buildRecapInput(finishedRecord(WRONG), ['articles en / ett', 'accord genre en / ett', 'ordre des mots V2']);

  it('gives the AI the notebook labels', () => {
    expect(input.knownPoints).toEqual(['articles en / ett', 'accord genre en / ett', 'ordre des mots V2']);
  });

  it('keeps only merges between labels that exist, each used once', () => {
    const recap = parseRecap(
      {
        summary: 's',
        mistakes: [],
        advice: [],
        weakPoints: [],
        merges: [
          { keep: 'articles en / ett', drop: ['accord genre en / ett', 'articles en / ett', 'inventée'] },
          { keep: 'inventée', drop: ['ordre des mots V2'] },
          { keep: 'ordre des mots V2', drop: ['accord genre en / ett'] },
          'n’importe quoi',
        ],
      },
      input,
    );
    expect(recap.merges).toEqual([{ keep: 'articles en / ett', drop: ['accord genre en / ett'] }]);
  });

  it('accepts a recap without merges', () => {
    expect(parseRecap({ summary: 's', mistakes: [], advice: [], weakPoints: [] }, input).merges).toEqual([]);
  });
});
