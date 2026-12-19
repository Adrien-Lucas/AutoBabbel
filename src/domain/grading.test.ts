import { describe, expect, it } from 'vitest';
import { makeLesson } from './fixtures';
import { grade, gradeText, normalize, stripDiacritics } from './grading';
import type { GradedExercise } from './types';

const lesson = makeLesson();
const byId = (id: string) => lesson.exercises.find((e) => e.id === id) as GradedExercise;

describe('normalize', () => {
  it.each([
    ['Hej!', 'hej'],
    ['  Jag   heter Anna. ', 'jag heter anna'],
    ['Vad heter du?', 'vad heter du'],
    ['« Tack », sa hon…', 'tack sa hon'],
    ['L’eau', "l'eau"],
  ])('%s -> %s', (input, expected) => {
    expect(normalize(input)).toBe(expected);
  });

  it('keeps Swedish letters', () => {
    expect(normalize('ÅTTA Ägg Öl')).toBe('åtta ägg öl');
  });

  it('treats composed and decomposed forms alike', () => {
    expect(normalize('fra\u030an')).toBe(normalize('från'));
  });
});

describe('stripDiacritics', () => {
  it('removes å ä ö marks', () => {
    expect(stripDiacritics('från älg öl')).toBe('fran alg ol');
  });
});

describe('gradeText', () => {
  it('accepts an exact answer', () => {
    expect(gradeText('från', ['från'])).toBe('correct');
  });
  it('ignores case, punctuation and spacing', () => {
    expect(gradeText('  FRÅN. ', ['från'])).toBe('correct');
  });
  it('accepts any of the accepted answers', () => {
    expect(gradeText('hejsan', ['hej', 'hejsan'])).toBe('correct');
  });
  it('flags missing diacritics apart from a wrong word', () => {
    expect(gradeText('fran', ['från'])).toBe('accent');
    expect(gradeText('atta', ['åtta'])).toBe('accent');
  });
  it('flags a wrong diacritic as accent', () => {
    expect(gradeText('frän', ['från'])).toBe('accent');
  });
  it('rejects a wrong word', () => {
    expect(gradeText('till', ['från'])).toBe('wrong');
  });
  it('rejects an empty answer', () => {
    expect(gradeText('   ', ['från'])).toBe('wrong');
  });
  it('does not accept a partial answer', () => {
    expect(gradeText('fr', ['från'])).toBe('wrong');
  });
});

describe('grade', () => {
  it('multiple choice', () => {
    expect(grade(byId('e2'), { type: 'multiple_choice', choice: 0 }).correct).toBe(true);
    expect(grade(byId('e2'), { type: 'multiple_choice', choice: 2 })).toEqual({
      verdict: 'wrong',
      correct: false,
    });
  });

  it('fill in the blank: an accent slip is a mistake with its own verdict', () => {
    expect(grade(byId('e3'), { type: 'fill_blank', text: 'Från' }).verdict).toBe('correct');
    expect(grade(byId('e3'), { type: 'fill_blank', text: 'fran' })).toEqual({
      verdict: 'accent',
      correct: false,
    });
  });

  it('word order', () => {
    expect(grade(byId('e4'), { type: 'word_order', words: ['Jag', 'heter', 'Anna'] }).correct).toBe(true);
    expect(grade(byId('e4'), { type: 'word_order', words: ['heter', 'Jag', 'Anna'] }).correct).toBe(false);
    expect(grade(byId('e4'), { type: 'word_order', words: ['Jag', 'heter', 'Anna', 'tack'] }).correct).toBe(false);
    expect(grade(byId('e4'), { type: 'word_order', words: [] }).correct).toBe(false);
  });

  it('word order accepts listed alternatives', () => {
    const exercise = { ...byId('e4'), alternatives: ['Anna heter jag'] } as GradedExercise;
    expect(grade(exercise, { type: 'word_order', words: ['Anna', 'heter', 'jag'] }).correct).toBe(true);
  });

  it('matching is correct only without a wrong attempt', () => {
    expect(grade(byId('e5'), { type: 'matching', mistakes: [] }).correct).toBe(true);
    expect(grade(byId('e5'), { type: 'matching', mistakes: [[0, 1]] }).correct).toBe(false);
  });

  it('rejects an answer of another type', () => {
    expect(grade(byId('e2'), { type: 'fill_blank', text: 'Tack' }).correct).toBe(false);
  });
});
