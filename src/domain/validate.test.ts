import { CLIP_MAP } from './fixtures';
import { describe, expect, it } from 'vitest';
import { DEMO_LESSONS } from '../ai/demo-lessons';
import { RAW_LESSON } from './fixtures';
import { LessonFormatError, parseExercise, parseLesson } from './validate';

const meta = { day: '2026-01-05', level: 'A1' as const };
const raw = () => structuredClone(RAW_LESSON) as { exercises: Record<string, unknown>[] } & Record<string, unknown>;

describe('parseLesson', () => {
  it('accepts a well-formed lesson and assigns ids', () => {
    const { lesson, skipped } = parseLesson(raw(), meta);
    expect(skipped).toBe(0);
    expect(lesson.day).toBe('2026-01-05');
    expect(lesson.level).toBe('A1');
    expect(lesson.exercises.map((e) => e.id)).toEqual(['e1', 'e2', 'e3', 'e4', 'e5']);
    expect(lesson.exercises.map((e) => e.type)).toEqual([
      'note',
      'multiple_choice',
      'fill_blank',
      'word_order',
      'matching',
    ]);
    expect(lesson.vocabulary).toHaveLength(2);
  });

  it('skips unknown exercise types instead of failing', () => {
    const input = raw();
    input.exercises.splice(1, 0, { type: 'hologram', prompt: 'Futur' });
    const { lesson, skipped } = parseLesson(input, meta);
    expect(skipped).toBe(1);
    expect(lesson.exercises).toHaveLength(5);
    expect(lesson.exercises.map((e) => e.id)).toEqual(['e1', 'e2', 'e3', 'e4', 'e5']);
  });

  it('skips malformed exercises', () => {
    const input = raw();
    input.exercises[1]!.answer = 7;
    input.exercises.push(null as never, 'texte' as never);
    expect(parseLesson(input, meta).skipped).toBe(3);
  });

  it.each([
    ['null', null],
    ['a string', 'leçon'],
    ['an array', []],
    ['no title', { exercises: RAW_LESSON.exercises }],
    ['no exercises', { title: 'x' }],
  ])('rejects %s', (_label, value) => {
    expect(() => parseLesson(value, meta)).toThrow(LessonFormatError);
  });

  it('rejects a lesson with nothing to answer', () => {
    const input = raw();
    input.exercises = [input.exercises[0]!];
    expect(() => parseLesson(input, meta)).toThrow(/aucun exercice/);
  });

  it('tolerates missing optional fields', () => {
    const { lesson } = parseLesson({ title: 'T', exercises: [RAW_LESSON.exercises[1]] }, meta);
    expect(lesson.objectives).toEqual([]);
    expect(lesson.topics).toEqual([]);
    expect(lesson.vocabulary).toEqual([]);
  });

  it('accepts every built-in demo lesson without skipping anything', () => {
    for (const demo of DEMO_LESSONS) {
      const { lesson, skipped } = parseLesson(structuredClone(demo), meta, CLIP_MAP);
      expect(skipped, lesson.title).toBe(0);
      expect(lesson.exercises.length).toBeGreaterThanOrEqual(8);
      expect(lesson.topics.length).toBeGreaterThan(0);
      expect(lesson.vocabulary.length).toBeGreaterThan(0);
    }
  });
});

describe('parseExercise', () => {
  const mc = { type: 'multiple_choice', prompt: 'Q', options: ['a', 'b'], answer: 1 };
  const fb = { type: 'fill_blank', prompt: 'Q', sentence: 'Jag ___ Anna.', answers: ['heter'] };
  const wo = { type: 'word_order', prompt: 'Q', source: 'Bonjour', words: ['God', 'dag'] };
  const ma = { type: 'matching', prompt: 'Q', pairs: [{ target: 'ja', native: 'oui' }, { target: 'nej', native: 'non' }] };

  it('accepts minimal valid exercises', () => {
    expect(parseExercise(mc)).toMatchObject({ type: 'multiple_choice', answer: 1 });
    expect(parseExercise(fb)).toMatchObject({ type: 'fill_blank', options: undefined });
    expect(parseExercise(wo)).toMatchObject({ distractors: [], alternatives: [] });
    expect(parseExercise(ma)).toMatchObject({ type: 'matching' });
  });

  it('trims text and drops empty strings', () => {
    expect(parseExercise({ ...mc, options: [' a ', 'b', ''] })).toMatchObject({ options: ['a', 'b'] });
  });

  it.each([
    ['answer out of range', { ...mc, answer: 2 }],
    ['negative answer', { ...mc, answer: -1 }],
    ['answer not an integer', { ...mc, answer: 0.5 }],
    ['answer as text', { ...mc, answer: '1' }],
    ['a single option', { ...mc, options: ['a'], answer: 0 }],
    ['duplicate options', { ...mc, options: ['a', 'A'] }],
    ['no prompt', { ...mc, prompt: '' }],
  ])('multiple choice: rejects %s', (_l, value) => {
    expect(parseExercise(value)).toBeNull();
  });

  it.each([
    ['no blank', { ...fb, sentence: 'Jag heter Anna.' }],
    ['two blanks', { ...fb, sentence: '___ heter ___.' }],
    ['no accepted answer', { ...fb, answers: [] }],
    ['options without the answer', { ...fb, options: ['är', 'har'] }],
    ['a single option', { ...fb, options: ['heter'] }],
  ])('fill in the blank: rejects %s', (_l, value) => {
    expect(parseExercise(value)).toBeNull();
  });

  it('fill in the blank: keeps options that contain the answer', () => {
    expect(parseExercise({ ...fb, options: ['Heter', 'är'] })).toMatchObject({ options: ['Heter', 'är'] });
  });

  it.each([
    ['a single word', { ...wo, words: ['Hej'] }],
    ['no source', { ...wo, source: '' }],
  ])('word order: rejects %s', (_l, value) => {
    expect(parseExercise(value)).toBeNull();
  });

  it.each([
    ['a single pair', { ...ma, pairs: [{ target: 'ja', native: 'oui' }] }],
    ['duplicate Swedish side', { ...ma, pairs: [{ target: 'ja', native: 'oui' }, { target: 'Ja', native: 'si' }] }],
    ['duplicate French side', { ...ma, pairs: [{ target: 'ja', native: 'oui' }, { target: 'jo', native: 'oui' }] }],
    ['more than six pairs', { ...ma, pairs: Array.from({ length: 7 }, (_, i) => ({ target: `s${i}`, native: `f${i}` })) }],
  ])('matching: rejects %s', (_l, value) => {
    expect(parseExercise(value)).toBeNull();
  });

  it('note needs a title and a body', () => {
    expect(parseExercise({ type: 'note', title: 'T', body: 'B' })).toMatchObject({ examples: [] });
    expect(parseExercise({ type: 'note', title: 'T' })).toBeNull();
  });

  it.each([null, undefined, 3, 'x', [], {}, { type: 'video' }])('rejects %j', (value) => {
    expect(parseExercise(value)).toBeNull();
  });
});
