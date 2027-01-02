import { describe, expect, it } from 'vitest';
import { describeExpected, describeGiven, describeQuestion } from './describe';
import { makeOpenLesson } from './fixtures';
import { buildGradeInput, countWords, GradeFormatError, gradeLocally, parseGrade, PENDING } from './grading';
import { advance, canAdvance, isFinished, newRecord, recordResult, score, submitAnswer } from './progress';
import { buildRecapInput } from './recap';
import type { Answer, Evaluation, GradedExercise } from './types';
import { parseExercise } from './validate';

const lesson = makeOpenLesson();
const [translation, correction, writing] = lesson.exercises as [GradedExercise, GradedExercise, GradedExercise];
const text = (type: Answer['type'], t: string) => ({ type, text: t }) as Answer;

describe('countWords', () => {
  it.each([
    ['', 0],
    ['   ', 0],
    ['Hej', 1],
    ['Jag heter Anna.', 3],
    ['  Jag   heter\nAnna  ', 3],
    ['Hej ! Jag heter Anna - och du ?', 6],
    ['Jag är 30 år', 4],
  ])('%j -> %i', (input, expected) => {
    expect(countWords(input)).toBe(expected);
  });
});

describe('validation of open exercises', () => {
  it('accepts the three open types', () => {
    expect(lesson.exercises.map((e) => e.type)).toEqual(['translation', 'error_correction', 'free_writing']);
    expect(translation).toMatchObject({ direction: 'to-target', reference: 'Tack, hej då!' });
    expect(writing).toMatchObject({ minWords: 4, guidance: ['Jag heter'] });
  });

  const tr = { type: 'translation', prompt: 'P', source: 'Bonjour', reference: 'Hej' };
  const ec = { type: 'error_correction', prompt: 'P', sentence: 'Jag har Anna.', reference: 'Jag heter Anna.' };
  const fw = { type: 'free_writing', prompt: 'P', instructions: 'Écris.' };

  it('defaults the translation direction to French → Swedish', () => {
    expect(parseExercise(tr)).toMatchObject({ direction: 'to-target' });
    expect(parseExercise({ ...tr, direction: 'to-native' })).toMatchObject({ direction: 'to-native' });
    expect(parseExercise({ ...tr, direction: 'en-sv' })).toMatchObject({ direction: 'to-target' });
  });

  it.each([
    ['translation without source', { ...tr, source: '' }],
    ['translation without reference', { ...tr, reference: ' ' }],
    ['correction without sentence', { ...ec, sentence: '' }],
    ['correction with nothing to fix', { ...ec, sentence: 'jag heter anna' }],
    ['free writing without instructions', { ...fw, instructions: '' }],
  ])('rejects %s', (_l, value) => {
    expect(parseExercise(value)).toBeNull();
  });

  it('gives free writing a sensible length', () => {
    expect(parseExercise(fw)).toMatchObject({ minWords: 10, guidance: [] });
    expect(parseExercise({ ...fw, minWords: 0 })).toMatchObject({ minWords: 3 });
    expect(parseExercise({ ...fw, minWords: 9000 })).toMatchObject({ minWords: 150 });
    expect(parseExercise({ ...fw, minWords: 12.4 })).toMatchObject({ minWords: 12 });
    expect(parseExercise({ ...fw, minWords: '20' })).toMatchObject({ minWords: 10 });
  });
});

describe('gradeLocally', () => {
  it('accepts the model answer word for word without the AI', () => {
    expect(gradeLocally(translation, text('translation', 'tack hej då'))).toEqual({ verdict: 'correct', correct: true });
    expect(gradeLocally(correction, text('error_correction', 'Jag kommer från Frankrike'))?.correct).toBe(true);
  });

  it('leaves anything else to the AI, including accent slips', () => {
    expect(gradeLocally(translation, text('translation', 'Tack, adjö!'))).toBeNull();
    expect(gradeLocally(translation, text('translation', 'Tack, hej da!'))).toBeNull();
    expect(gradeLocally(correction, text('error_correction', 'Jag heter från Frankrike.'))).toBeNull();
  });

  it('always leaves free writing to the AI', () => {
    expect(gradeLocally(writing, text('free_writing', 'Hej, jag heter Anna.'))).toBeNull();
  });

  it('still grades closed exercises on the device', () => {
    const mc = parseExercise({ type: 'multiple_choice', prompt: 'Q', options: ['a', 'b'], answer: 0 });
    expect(gradeLocally({ ...mc!, id: 'x' } as GradedExercise, { type: 'multiple_choice', choice: 1 })).toEqual({
      verdict: 'wrong',
      correct: false,
    });
  });
});

describe('buildGradeInput', () => {
  it('describes a translation', () => {
    expect(buildGradeInput(translation, text('translation', ' Tack '), 'A2')).toEqual({
      level: 'A2',
      type: 'translation',
      task: 'Traduire en suédois',
      source: 'Merci, au revoir !',
      reference: 'Tack, hej då!',
      answer: 'Tack',
    });
  });
  it('describes a correction', () => {
    expect(buildGradeInput(correction, text('error_correction', 'x'), 'A1')).toMatchObject({
      task: 'Corriger la faute dans la phrase en suédois',
      source: 'Jag heter från Frankrike.',
      reference: 'Jag kommer från Frankrike.',
    });
  });
  it('describes free writing, with no reference', () => {
    const input = buildGradeInput(writing, text('free_writing', 'Hej'), 'A1');
    expect(input).toEqual({ level: 'A1', type: 'free_writing', task: 'Présente-toi.', guidance: ['Jag heter'], minWords: 4, answer: 'Hej' });
  });
});

describe('parseGrade', () => {
  it('accepts a full grade', () => {
    expect(parseGrade({ verdict: 'partial', corrected: ' Tack! ', comments: ['a', '', 3, ' b '] })).toEqual({
      verdict: 'partial',
      correct: false,
      corrected: 'Tack!',
      comments: ['a', 'b'],
    });
  });
  it('a correct grade needs neither correction nor comment', () => {
    expect(parseGrade({ verdict: 'correct' })).toEqual({ verdict: 'correct', correct: true, corrected: undefined, comments: [] });
  });
  it('reads each mistake with its rule, and turns it into a comment', () => {
    const faults = [
      { quote: 'en råd', fix: 'ett råd', rule: 'Råd est neutre.', hint: 'Regarde le genre.', skill: 'gender' },
      { quote: 'same', fix: 'same', rule: 'rien à corriger', hint: '', skill: '' },
      { quote: '', fix: 'x', rule: '', hint: '', skill: '' },
    ];
    const grade = parseGrade({ verdict: 'partial', corrected: 'Jag vill ha ett råd.', comments: [], faults, scores: { message: 4, grammar: 9, vocabulary: -1 } });
    expect(grade.faults).toEqual([{ quote: 'en råd', fix: 'ett råd', rule: 'Råd est neutre.', hint: 'Regarde le genre.', skill: 'gender' }]);
    expect(grade.comments).toEqual(['« en råd » → « ett råd » : Råd est neutre.']);
    expect(grade.scores).toEqual({ message: 4, grammar: 5, vocabulary: 0 });
  });
  it('keeps no marks for an answer that is not a text, and caps the mistakes', () => {
    const faults = Array.from({ length: 30 }, (_, i) => ({ quote: `a${i}`, fix: `b${i}`, rule: 'r', hint: '', skill: '' }));
    const grade = parseGrade({ verdict: 'wrong', corrected: 'x', comments: [], faults, scores: { message: 0, grammar: 0, vocabulary: 0 } });
    expect(grade.scores).toBeUndefined();
    expect(grade.faults).toHaveLength(15);
  });
  it.each([
    ['null', null],
    ['text', 'correct'],
    ['an unknown verdict', { verdict: 'accent', corrected: 'x' }],
    ['a verdict the app reserves', { verdict: 'pending', corrected: 'x' }],
    ['a wrong answer without correction', { verdict: 'wrong', corrected: '' }],
    ['a partial answer without correction', { verdict: 'partial' }],
  ])('rejects %s', (_l, value) => {
    expect(() => parseGrade(value)).toThrow(GradeFormatError);
  });
});

describe('progress with open exercises', () => {
  const partial: Evaluation = { verdict: 'partial', correct: false, corrected: 'Tack, hej då!', comments: ['Il manque « då ».'] };

  it('submitAnswer stores an exact answer and leaves the rest ungraded', () => {
    const record = newRecord(lesson);
    expect(submitAnswer(record, text('translation', 'autre chose'))).toBe(record);
    expect(submitAnswer(record, text('translation', 'Tack, hej då!')).results.e1?.evaluation.correct).toBe(true);
  });

  it('recordResult stores the AI verdict and unlocks the next exercise', () => {
    const record = recordResult(newRecord(lesson), text('translation', 'Tack hej'), partial);
    expect(record.results.e1?.evaluation).toEqual(partial);
    expect(canAdvance(record)).toBe(true);
    expect(recordResult(record, text('translation', 'x'), PENDING)).toBe(record);
  });

  it('a pending answer lets the lesson go on but stays out of the score', () => {
    let record = recordResult(newRecord(lesson), text('translation', 'a'), PENDING);
    record = recordResult(advance(record), text('error_correction', 'b'), { verdict: 'correct', correct: true });
    record = recordResult(advance(record), text('free_writing', 'c'), partial);
    expect(isFinished(record)).toBe(true);
    expect(score(record)).toMatchObject({ correct: 1, total: 2 });
  });
});

describe('describing open exercises', () => {
  it('question, expected and given', () => {
    expect(describeQuestion(translation)).toBe('Merci, au revoir !');
    expect(describeQuestion(correction)).toBe('Jag heter från Frankrike.');
    expect(describeQuestion(writing)).toBe('Présente-toi.');
    expect(describeExpected(translation)).toBe('Tack, hej då!');
    expect(describeExpected(writing)).toBe('');
    expect(describeGiven(writing, text('free_writing', '  Hej allihopa \n'))).toBe('Hej allihopa');
  });
});

describe('recap of AI-graded answers', () => {
  it('uses the corrected text and the AI comments; skips correct and pending answers', () => {
    let record = recordResult(newRecord(lesson), text('translation', 'Tack hej'), {
      verdict: 'partial',
      correct: false,
      corrected: 'Tack, hej då!',
      comments: ['Il manque « då ».', 'Pense à la virgule.'],
    });
    record = recordResult(advance(record), text('error_correction', 'b'), PENDING);
    record = recordResult(advance(record), text('free_writing', 'Jag heter Anna.'), { verdict: 'correct', correct: true });
    const input = buildRecapInput(record);
    expect(input.score).toMatchObject({ correct: 1, total: 2 });
    expect(input.mistakes).toEqual([
      {
        exerciseId: 'e1',
        question: 'Merci, au revoir !',
        given: 'Tack hej',
        expected: 'Tack, hej då!',
        verdict: 'partial',
        explanation: 'Il manque « då ». Pense à la virgule.',
      },
    ]);
  });

  it('falls back to the model answer and the exercise rule without AI detail', () => {
    const record = recordResult(newRecord(lesson), text('translation', 'Hej'), { verdict: 'wrong', correct: false });
    expect(buildRecapInput(record).mistakes[0]).toMatchObject({ expected: 'Tack, hej då!', explanation: 'tack = merci.' });
  });
});
