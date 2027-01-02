import { describe, expect, it } from 'vitest';
import { describeCorrection, describeExpected, describeGiven } from './describe';
import { finishedRecord, RIGHT } from './fixtures';
import { genderOf, genderRound, missedWords } from './gender';
import { buildGradeInput, grade, gradeLocally } from './grading';
import { afterLesson, asExercise, dueRepairs, isStuck, recallOf, repairBrief, stuckBrief, type Repair } from './repairs';
import { addWords, parseCards, type Card } from './review';
import type { ClozeExercise, Exercise, GenderExercise, GradedExercise, LessonRecord, TransformExercise, WordOrderExercise } from './types';
import { parseExercise, parseLesson } from './validate';

const cloze: ClozeExercise = { id: 'c', type: 'cloze', prompt: 'p', text: 'Igår ___ vi till stan och ___ en bok på ___.', answers: [['gick', 'åkte'], ['köpte'], ['kaféet']] };
const transform: TransformExercise = { id: 't', type: 'transform', prompt: 'p', sentence: 'Jag äter.', instruction: 'Au passé.', reference: 'Jag åt.' };
const order: WordOrderExercise = { id: 'w', type: 'word_order', prompt: 'p', source: 's', words: ['Jag', 'äter', 'inte'], distractors: [], alternatives: [] };
const card = (target: string, more: Partial<Card> = {}): Card => ({ target, native: `fr ${target}`, level: 1, lapses: 0, source: 'lesson', ...more });

describe('a text with several gaps', () => {
  it('is accepted from the tutor only with one list of answers per gap, two gaps at least', () => {
    const raw = { type: 'cloze', prompt: 'p', text: cloze.text, answers: cloze.answers, translation: 'tr', explanation: '' };
    expect(parseExercise(raw)).toMatchObject({ type: 'cloze', answers: cloze.answers, translation: 'tr' });
    expect(parseExercise({ ...raw, answers: [['gick'], ['köpte']] })).toBeNull();
    expect(parseExercise({ ...raw, text: 'Igår ___ vi.', answers: [['gick']] })).toBeNull();
    expect(parseExercise({ ...raw, answers: [['gick'], [], ['x']] })).toBeNull();
  });

  it('is graded gap by gap', () => {
    const verdict = (...texts: string[]) => grade(cloze, { type: 'cloze', texts }).verdict;
    expect(verdict('åkte', 'Köpte', 'kaféet')).toBe('correct');
    expect(verdict('gick', 'kopte', 'kafeet')).toBe('accent');
    expect(verdict('gick', 'köpte', 'x')).toBe('partial');
    expect(verdict('x', 'y', 'kaféet')).toBe('wrong');
    expect(describeExpected(cloze)).toBe('Igår gick vi till stan och köpte en bok på kaféet.');
    expect(describeGiven(cloze, { type: 'cloze', texts: ['x', ' ', 'z'] })).toBe('Igår x vi till stan och … en bok på z.');
  });
});

describe('rewriting a sentence', () => {
  it('needs a sentence, what to do with it and an answer that differs from it', () => {
    const raw = { type: 'transform', prompt: 'p', sentence: 'Jag äter.', instruction: 'Au passé.', reference: 'Jag åt.', skills: ['preterite'], repair: '2a' };
    expect(parseExercise(raw)).toMatchObject({ type: 'transform', instruction: 'Au passé.', skills: ['preterite'], repair: '2a' });
    expect(parseExercise({ ...raw, reference: 'jag äter' })).toBeNull();
    expect(parseExercise({ ...raw, instruction: '' })).toBeNull();
    expect(parseExercise({ ...raw, repair: 'not an id!' })).not.toHaveProperty('repair');
  });

  it('is right at once when it matches the model answer, and goes to the tutor otherwise', () => {
    expect(gradeLocally(transform, { type: 'transform', text: 'jag åt' })?.verdict).toBe('correct');
    expect(gradeLocally(transform, { type: 'transform', text: 'Jag ätte.' })).toBeNull();
    expect(buildGradeInput(transform, { type: 'transform', text: 'Jag ätte.' }, 'B1')).toMatchObject({ type: 'transform', task: 'Au passé.', source: 'Jag äter.', reference: 'Jag åt.', answer: 'Jag ätte.' });
  });
});

describe('a sentence rebuilt at the second attempt', () => {
  it('is right, but not counted as known', () => {
    expect(grade(order, { type: 'word_order', words: order.words })).toEqual({ verdict: 'correct', correct: true });
    expect(grade(order, { type: 'word_order', words: order.words, tries: 2 })).toEqual({ verdict: 'partial', correct: false });
    expect(grade(order, { type: 'word_order', words: ['Jag', 'inte', 'äter'], tries: 2 }).verdict).toBe('wrong');
  });
});

describe('the gender of nouns', () => {
  it('is read from the article a word is stored with', () => {
    expect(genderOf('ett förslag', 'sv')).toEqual({ gender: 1, article: 'ett', noun: 'förslag' });
    expect(genderOf('En bok', 'sv')).toMatchObject({ gender: 0, noun: 'bok' });
    expect(genderOf('att gå', 'sv')).toBeUndefined();
    expect(genderOf('förslag', 'sv')).toBeUndefined();
    expect(genderOf('une maison', 'fr')).toMatchObject({ gender: 1, noun: 'maison' });
    expect(genderOf('a book', 'en')).toBeUndefined();
  });

  it('makes a quick round of the nouns most often missed, and none without enough nouns or without genders', () => {
    const deck = [card('en bok'), card('ett hus', { lapses: 3 }), card('ett råd', { lapses: 2 }), card('en förening', { lapses: 1 }), card('att gå', { lapses: 9 }), card('en god idé', { lapses: 9 }), ...Array.from({ length: 20 }, (_, i) => card(`en sak${i}`, { level: 4 }))];
    const round = genderRound(deck, 'sv', () => 0.5)!;
    expect(round.choices).toEqual(['en', 'ett']);
    expect(round.skills).toEqual(['gender']);
    expect(round.items).toHaveLength(6);
    expect(round.items.map((i) => i.word)).toEqual(expect.arrayContaining(['hus', 'råd', 'förening', 'bok']));
    expect(round.items.find((i) => i.word === 'hus')).toEqual({ word: 'hus', native: 'fr ett hus', answer: 1 });
    expect(genderRound(deck.slice(0, 3), 'sv')).toBeUndefined();
    expect(genderRound(deck, 'en')).toBeUndefined();
  });

  it('is graded on every noun, and names the ones missed', () => {
    const round = { ...genderRound([card('en bok'), card('ett hus'), card('ett råd'), card('en katt')], 'sv', () => 0.5)!, id: 'g1' } as GenderExercise;
    const right = round.items.map((i) => i.answer);
    expect(grade(round, { type: 'gender', picks: right }).verdict).toBe('correct');
    const one = right.map((a, i) => (i === 0 ? 1 - a : a));
    expect(grade(round, { type: 'gender', picks: one }).verdict).toBe('partial');
    expect(grade(round, { type: 'gender', picks: right.map((a) => 1 - a) }).verdict).toBe('wrong');
    expect(missedWords(round, one)).toEqual([round.items[0]!.word]);
    expect(describeCorrection(round, { type: 'gender', picks: one })).toBe(`${round.choices[round.items[0]!.answer]} ${round.items[0]!.word}`);
  });

  it('keeps the plural a lesson gives with a noun', () => {
    const { lesson } = parseLesson({ title: 't', theme: 'th', objectives: [], topics: [], vocabulary: [{ target: 'en bok', native: 'un livre', plural: 'böcker' }, { target: 'att gå', native: 'aller', plural: '' }], exercises: [{ type: 'fill_blank', prompt: 'p', sentence: 'Jag ___.', answers: ['äter'] }] }, { day: '2026-01-05', level: 'A1' });
    expect(lesson.vocabulary).toEqual([{ target: 'en bok', native: 'un livre', plural: 'böcker' }, { target: 'att gå', native: 'aller' }]);
    const deck = addWords([], lesson.vocabulary, 'lesson');
    expect(deck[0]).toMatchObject({ plural: 'böcker' });
    expect(parseCards({ cards: deck })[0]).toMatchObject({ target: 'en bok', plural: 'böcker' });
  });
});

describe('mistakes brought back', () => {
  const blank: Exercise = { id: 'e2', type: 'fill_blank', prompt: 'p', sentence: 'Jag ___ inte.', answers: ['äter'], skills: ['v2'] };
  const heard: Exercise = { ...blank, id: 'e3', audio: { id: 'a', text: 'x', seconds: 1 } } as Exercise;
  const lessonWith = (exercises: Exercise[], verdicts: Record<string, 'correct' | 'wrong' | 'partial' | 'pending'>): LessonRecord => {
    const base = finishedRecord(RIGHT, '2026-01-05');
    return {
      ...base,
      lesson: { ...base.lesson, exercises },
      results: Object.fromEntries(Object.entries(verdicts).map(([id, verdict]) => [id, { answer: { type: 'fill_blank', text: 'x' }, evaluation: { verdict, correct: verdict === 'correct' } }])),
    } as LessonRecord;
  };

  it('queues what was failed, except by ear, and brings it back two days later as it was', () => {
    const queue = afterLesson([], lessonWith([blank, heard, { ...blank, id: 'e4' }, { ...blank, id: 'e5' }], { e2: 'wrong', e3: 'wrong', e4: 'correct', e5: 'pending' }), '2026-01-05');
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({ id: '1', step: 0, day: '2026-01-05', due: '2026-01-07' });
    expect(dueRepairs(queue, '2026-01-06')).toEqual([]);
    const [due] = dueRepairs(queue, '2026-01-07');
    expect(asExercise(due!)).toMatchObject({ id: 'r1', repair: '1', sentence: 'Jag ___ inte.' });
    expect(repairBrief(due!)).toEqual({ id: '1', type: 'fill_blank', expected: 'Jag äter inte.', given: 'Jag x inte.', skill: 'v2' });
    // Served as it was, the reminder does not give its answer away.
    expect(asExercise(due!).recall).toEqual({ day: '2026-01-05', given: 'Jag x inte.' });
    expect(recallOf(due!, false)).toEqual({ day: '2026-01-05', given: 'Jag x inte.', expected: 'Jag äter inte.' });
  });

  it('moves a repair on at each success, five then ten days apart, and closes it after the third', () => {
    let queue: Repair[] = [{ id: '1', exercise: blank as GradedExercise, day: '2026-01-05', step: 0, due: '2026-01-07' }];
    const play = (verdict: 'correct' | 'wrong', today: string) => (queue = afterLesson(queue, lessonWith([{ ...blank, id: 'r1', repair: '1' }], { r1: verdict }), today));
    expect(play('wrong', '2026-01-07')[0]).toMatchObject({ step: 0, due: '2026-01-09' });
    expect(play('correct', '2026-01-09')[0]).toMatchObject({ step: 1, due: '2026-01-14' });
    // Failing a repair does not open a second one for the same sentence.
    expect(play('wrong', '2026-01-14')).toHaveLength(1);
    expect(play('correct', '2026-01-16')[0]).toMatchObject({ step: 2, due: '2026-01-26' });
    expect(play('correct', '2026-01-26')).toEqual([]);
  });

  it('hands a repair failed twice in a row to the tutor, then checks it again after the lesson it got', () => {
    let queue: Repair[] = [{ id: '1', exercise: blank as GradedExercise, day: '2026-01-05', step: 0, due: '2026-01-07' }];
    const play = (verdict: 'correct' | 'wrong', today: string) => (queue = afterLesson(queue, lessonWith([{ ...blank, id: 'r1', repair: '1' }], { r1: verdict }), today));
    expect(play('wrong', '2026-01-07')[0]).toMatchObject({ fails: 1, given: 'Jag x inte.' });
    expect(isStuck(queue[0]!)).toBe(false);
    // A success in between starts the count again.
    expect(play('correct', '2026-01-09')[0]).toMatchObject({ fails: 0, step: 1 });
    play('wrong', '2026-01-14');
    play('wrong', '2026-01-16');
    expect(isStuck(queue[0]!)).toBe(true);
    // No longer replayed: the tutor is told instead.
    expect(dueRepairs(queue, '2026-02-01')).toEqual([]);
    expect(stuckBrief(queue[0]!)).toEqual({ skill: 'v2', expected: 'Jag äter inte.', given: 'Jag x inte.', failedTimes: 3 });
    // The next lesson was built around the rule: the repair starts over, a few days later.
    queue = afterLesson(queue, lessonWith([{ ...blank, id: 'e9' }], { e9: 'correct' }), '2026-01-17');
    expect(queue[0]).toMatchObject({ fails: 0, step: 0, due: '2026-01-21' });
    expect(dueRepairs(queue, '2026-01-21')).toHaveLength(1);
  });

  it('keeps the rule behind the right answer, to recall it before the repair', () => {
    const explained = { ...blank, explanation: 'Le verbe est en deuxième position.' } as Exercise;
    const [repair] = afterLesson([], lessonWith([explained], { e2: 'wrong' }), '2026-01-05');
    expect(repair).toMatchObject({ rule: 'Le verbe est en deuxième position.', given: 'Jag x inte.' });
    expect(recallOf(repair!, false)).toEqual({ day: '2026-01-05', given: 'Jag x inte.', expected: 'Jag äter inte.', rule: 'Le verbe est en deuxième position.' });
  });

  it('serves at most three a lesson, the oldest first, and keeps a bounded queue', () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ ...blank, id: `e${i}` }));
    const queue = afterLesson([], lessonWith(many, Object.fromEntries(many.map((e) => [e.id, 'wrong' as const]))), '2026-01-05');
    expect(queue).toHaveLength(24);
    expect(dueRepairs(queue, '2026-02-01')).toHaveLength(3);
  });
});
