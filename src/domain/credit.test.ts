import { describe, expect, it } from 'vitest';
import { credit, gradeFor, gradeOf, parts } from './credit';
import { grade } from './grading';
import { score } from './progress';
import type { Answer, Evaluation, GradedExercise, LessonRecord } from './types';

const cloze = { id: 'c', type: 'cloze', prompt: 'p', text: '___ ___ ___ ___', answers: [['fina'], ['varmt'], ['otroligt'], ['stora']] } as unknown as GradedExercise;
const gender = { id: 'g', type: 'gender', prompt: 'p', items: [{ word: 'råd', native: '', answer: 1 }, { word: 'stege', native: '', answer: 0 }, { word: 'tält', native: '', answer: 1 }] } as unknown as GradedExercise;
const dictation = { id: 'd', type: 'dictation', prompt: 'p', audio: { id: 'a', text: 'Kvinnor lever längre än män i genomsnitt.', seconds: 3 } } as unknown as GradedExercise;
const order = { id: 'w', type: 'word_order', prompt: 'p', source: '', words: ['Han', 'äter', 'inte'], distractors: [], alternatives: [] } as unknown as GradedExercise;
const writing = { id: 'f', type: 'free_writing', prompt: 'p', instructions: '', minWords: 5, guidance: [] } as unknown as GradedExercise;
const translation = { id: 't', type: 'translation', prompt: 'p', direction: 'to-target', source: '', reference: 'Jag äter inte.' } as unknown as GradedExercise;

const played = (exercise: GradedExercise, answer: Answer) => ({ answer, evaluation: grade(exercise, answer) });
const judged = (evaluation: Partial<Evaluation>) => ({ answer: { type: 'free_writing', text: 'x' } as Answer, evaluation: { verdict: 'partial', correct: false, ...evaluation } as Evaluation });

describe('how right an answer is', () => {
  it('counts the blanks of a text, the articles of a round and the words of a dictation', () => {
    const three = played(cloze, { type: 'cloze', texts: ['finna', 'varmt', 'otroligt', 'stora'] });
    expect(parts(cloze, three)).toEqual({ right: 3, total: 4, unit: 'blanks' });
    expect(credit(cloze, three)).toBe(0.75);
    expect(gradeOf(cloze, three)).toBe('good');
    const round = played(gender, { type: 'gender', picks: [1, 1, 1] });
    expect(parts(gender, round)).toEqual({ right: 2, total: 3, unit: 'articles' });
    expect(gradeOf(gender, round)).toBe('good');
    const heard = played(dictation, { type: 'dictation', text: 'Kvinnor lever längre än män i genom sätt' });
    expect(parts(dictation, heard)).toMatchObject({ right: 6, unit: 'words' });
    expect(gradeOf(dictation, heard)).toBe('good');
  });

  it('never gives a full mark to an answer that was not right, and names an accent slip a near miss', () => {
    const accents = played(cloze, { type: 'cloze', texts: ['fina', 'varmt', 'otroligt', 'stora'].map((w) => w.replace('o', 'o')) });
    expect(credit(cloze, accents)).toBe(1);
    const slip = { answer: { type: 'fill_blank', text: 'fran' } as Answer, evaluation: { verdict: 'accent', correct: false } as Evaluation };
    expect(credit(translation, slip)).toBe(0.9);
    expect(gradeOf(translation, slip)).toBe('near');
  });

  it('gives a sentence rebuilt at the second try part of its mark, and a wrong one none', () => {
    expect(credit(order, played(order, { type: 'word_order', words: ['Han', 'äter', 'inte'], tries: 2 } as Answer))).toBe(0.6);
    expect(gradeOf(order, played(order, { type: 'word_order', words: ['Han', 'inte', 'äter'] }))).toBe('wrong');
  });

  it('reads a text from its three marks, and another open answer from the tutor’s own mark', () => {
    expect(credit(writing, judged({ scores: { message: 4, grammar: 2, vocabulary: 3 } }))).toBeCloseTo(0.6);
    expect(gradeOf(translation, judged({ quality: 90 }))).toBe('near');
    expect(gradeOf(translation, judged({ quality: 50 }))).toBe('half');
    // The verdict frames the mark: « partial » is never a full mark, « wrong » never a good one.
    expect(credit(translation, judged({ quality: 100 }))).toBe(0.95);
    expect(credit(translation, judged({ verdict: 'wrong', quality: 80 }))).toBe(0.35);
    expect(gradeOf(translation, judged({ verdict: 'wrong', quality: 20 }))).toBe('weak');
  });

  it('reads answers corrected before marks existed from their mistakes', () => {
    const fault = { quote: 'a', fix: 'b', rule: '' };
    expect(gradeOf(translation, judged({ faults: [fault] }))).toBe('near');
    expect(gradeOf(translation, judged({ faults: [fault, fault, fault] }))).toBe('half');
    expect(gradeOf(translation, judged({}))).toBe('good');
    expect(credit(translation, judged({ verdict: 'pending' }))).toBe(0);
  });

  it('names each share', () => {
    expect([1, 0.8, 0.6, 0.4, 0.1, 0].map(gradeFor)).toEqual(['perfect', 'near', 'good', 'half', 'weak', 'wrong']);
  });

  it('adds the shares up into the points of a lesson', () => {
    const record = {
      lesson: { exercises: [cloze, gender, order] },
      results: { c: played(cloze, { type: 'cloze', texts: ['finna', 'varmt', 'otroligt', 'stora'] }), g: played(gender, { type: 'gender', picks: [1, 0, 1] }), w: played(order, { type: 'word_order', words: ['Han', 'inte', 'äter'] }) },
    } as unknown as LessonRecord;
    expect(score(record)).toEqual({ correct: 1, total: 3, points: 1.8 });
  });
});
