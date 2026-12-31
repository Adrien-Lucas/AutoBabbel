import { describe, expect, it } from 'vitest';
import { AssessmentFormatError, changes, fromTest, globalDown, globalOf, globalUp, parseAssessment, parseLevels, sameLevels } from './levels';

const B1 = sameLevels('B1');

describe('the overall level', () => {
  it('is the middle of the four sub-levels, a tie going to the lower one', () => {
    expect(globalOf(B1)).toBe('B1');
    expect(globalOf({ ...B1, reading: 'B2' })).toBe('B1');
    expect(globalOf({ ...B1, reading: 'B2', listening: 'B2' })).toBe('B1');
    expect(globalOf({ reading: 'B2', listening: 'B2', rules: 'B2', writing: 'B1' })).toBe('B2');
    expect(globalOf({ reading: 'C1', listening: 'B2', rules: 'B1', writing: 'A2' })).toBe('B1');
  });

  it('starts from a placement test, reading standing for listening', () => {
    const test = { date: 'd', level: 'B1' as const, justification: '', source: 'ai' as const, score: { correct: 1, total: 2 }, skills: { grammar: 'B1' as const, vocabulary: 'A2' as const, reading: 'B2' as const, writing: 'A2' as const } };
    expect(fromTest(test)).toEqual({ reading: 'B2', listening: 'B2', rules: 'A2', writing: 'A2' });
    expect(parseLevels({ reading: 'B1', listening: 'B1', rules: 'B1' })).toBeUndefined();
    expect(parseLevels({ ...B1, extra: 1 })).toEqual(B1);
  });
});

describe('the tutor’s verdict', () => {
  const said = (levels: object, trends: object = {}) => ({ levels, trends, comment: '  Bien.  ' });

  it('moves a sub-level by one step at most, whatever it says', () => {
    const a = parseAssessment(said({ reading: 'C2', listening: 'B1', rules: 'A1', writing: 'B1' }, { listening: 'up', writing: 'nonsense' }), '2026-01-05', 'B1', B1);
    expect(a.levels).toEqual({ reading: 'B2', listening: 'B1', rules: 'A2', writing: 'B1' });
    expect(changes(a)).toEqual([
      { sub: 'reading', from: 'B1', to: 'B2', up: true },
      { sub: 'rules', from: 'B1', to: 'A2', up: false },
    ]);
    // What did not move keeps the trend the tutor gave; an unknown trend is "flat".
    expect(a.trends).toEqual({ reading: 'strong_up', listening: 'up', rules: 'down', writing: 'flat' });
    expect(a.comment).toBe('Bien.');
    expect(a.global).toBe('B1');
    expect(globalUp(a)).toBe(false);
  });

  it('moves the overall level with the sub-levels, one step at a time', () => {
    const before = { reading: 'B2' as const, listening: 'B2' as const, rules: 'B1' as const, writing: 'B1' as const };
    const up = parseAssessment(said({ ...before, rules: 'B2' }), 'd', 'B1', before);
    expect(up.global).toBe('B2');
    expect(globalUp(up)).toBe(true);
    const down = parseAssessment(said({ ...B1, reading: 'A2', listening: 'A2', rules: 'A2' }), 'd', 'B1', B1);
    expect(down.global).toBe('A2');
    expect(globalDown(down)).toBe(true);
    // A level set by hand far from the sub-levels comes back one step per checkpoint.
    expect(parseAssessment(said(sameLevels('A1')), 'd', 'B2', sameLevels('A1')).global).toBe('B1');
  });

  it('gives the sub-levels when there were none, each within a step of the level in use', () => {
    const a = parseAssessment(said({ reading: 'C1', listening: 'B1', rules: 'B1', writing: 'A1' }, { reading: 'up' }), 'd', 'B1');
    expect(a.before).toBeUndefined();
    expect(a.levels).toEqual({ reading: 'B2', listening: 'B1', rules: 'B1', writing: 'A2' });
    expect(changes(a)).toEqual([]);
    expect(a.trends.reading).toBe('up');
  });

  it('refuses an answer with no levels, and keeps a missing one as it was', () => {
    expect(() => parseAssessment({ comment: 'x' }, 'd', 'B1', B1)).toThrow(AssessmentFormatError);
    expect(() => parseAssessment(null, 'd', 'B1', B1)).toThrow(AssessmentFormatError);
    expect(parseAssessment({ levels: { reading: 'B2' } }, 'd', 'B1', B1).levels).toEqual({ ...B1, reading: 'B2' });
  });
});
