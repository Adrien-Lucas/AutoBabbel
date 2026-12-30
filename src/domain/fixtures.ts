import { clipMap, type Clip } from './listening';
import { grade } from './grading';
import { newRecord } from './progress';
import type { Answer, Evaluation, GradedExercise, Lesson, LessonRecord } from './types';
import { parseLesson } from './validate';

/** Raw lesson in the shape the AI returns: one exercise of each type. */
export const RAW_LESSON = {
  title: 'Leçon test',
  theme: 'Thème test',
  objectives: ['Objectif'],
  topics: ['salutations', 'articles'],
  vocabulary: [
    { target: 'hej', native: 'salut' },
    { target: 'tack', native: 'merci' },
  ],
  exercises: [
    { type: 'note', prompt: 'À retenir', title: 'Note', body: 'Texte.', examples: [{ target: 'Hej!', native: 'Salut !' }] },
    {
      type: 'multiple_choice',
      prompt: 'Comment dit-on « merci » ?',
      options: ['Tack', 'Hej', 'Nej'],
      answer: 0,
      explanation: 'Tack = merci.',
    },
    {
      type: 'fill_blank',
      prompt: 'Écris le mot manquant',
      sentence: 'Jag kommer ___ Frankrike.',
      answers: ['från'],
      translation: 'Je viens de France.',
      explanation: 'från = de.',
    },
    {
      type: 'word_order',
      prompt: 'Traduis',
      source: 'Je m’appelle Anna.',
      words: ['Jag', 'heter', 'Anna'],
      distractors: ['tack'],
      alternatives: [],
      explanation: 'Verbe en deuxième position.',
    },
    {
      type: 'matching',
      prompt: 'Associe',
      pairs: [
        { target: 'ja', native: 'oui' },
        { target: 'nej', native: 'non' },
        { target: 'hej', native: 'salut' },
      ],
    },
  ],
};

/** A lesson whose three exercises all need the AI. */
export const RAW_OPEN_LESSON = {
  title: 'Leçon ouverte',
  theme: 'Écrire',
  objectives: [],
  topics: ['écriture'],
  vocabulary: [],
  exercises: [
    {
      type: 'translation',
      prompt: 'Traduis en suédois',
      direction: 'to-target',
      source: 'Merci, au revoir !',
      reference: 'Tack, hej då!',
      explanation: 'tack = merci.',
    },
    {
      type: 'error_correction',
      prompt: 'Corrige la faute',
      sentence: 'Jag heter från Frankrike.',
      reference: 'Jag kommer från Frankrike.',
      explanation: 'kommer från = venir de.',
    },
    {
      type: 'free_writing',
      prompt: 'À toi d’écrire',
      instructions: 'Présente-toi.',
      guidance: ['Jag heter'],
      minWords: 4,
    },
  ],
};

export function makeOpenLesson(day = '2026-01-05'): Lesson {
  return parseLesson(structuredClone(RAW_OPEN_LESSON), { day, level: 'A1', createdAt: '2026-01-05T08:00:00.000Z' }).lesson;
}

export function makeLesson(day = '2026-01-05'): Lesson {
  return parseLesson(structuredClone(RAW_LESSON), {
    day,
    level: 'A1',
    createdAt: '2026-01-05T08:00:00.000Z',
  }).lesson;
}

export const RIGHT: Record<string, Answer> = {
  e2: { type: 'multiple_choice', choice: 0 },
  e3: { type: 'fill_blank', text: 'från' },
  e4: { type: 'word_order', words: ['Jag', 'heter', 'Anna'] },
  e5: { type: 'matching', mistakes: [] },
};

export const WRONG: Record<string, Answer> = {
  e2: { type: 'multiple_choice', choice: 1 },
  e3: { type: 'fill_blank', text: 'fran' },
  e4: { type: 'word_order', words: ['heter', 'Jag', 'Anna'] },
  e5: { type: 'matching', mistakes: [[0, 1]] },
};

/** A record with every exercise answered, still `in_progress`. */
export function finishedRecord(answers: Record<string, Answer> = RIGHT, day?: string): LessonRecord {
  let record = newRecord(makeLesson(day));
  const last = record.lesson.exercises.length - 1;
  for (let i = 0; i <= last; i++) {
    const exercise = record.lesson.exercises[i]!;
    const answer = answers[exercise.id];
    if (answer) {
      record = {
        ...record,
        results: {
          ...record.results,
          [exercise.id]: { answer, evaluation: gradeFor(record, exercise.id, answer) },
        },
      };
    }
    record = { ...record, position: i };
  }
  return record;
}

function gradeFor(record: LessonRecord, id: string, answer: Answer): Evaluation {
  const exercise = record.lesson.exercises.find((e) => e.id === id) as GradedExercise;
  return grade(exercise, answer);
}

/** The recordings the tests know about. `213` is the one the demo lesson plays. */
export const CLIPS: Clip[] = [
  { id: '213', text: 'Ingen var i lägenheten.', words: 4, seconds: 3 },
  { id: '308', text: 'Han dog i Osaka på tisdagen.', words: 6, seconds: 4 },
  { id: '115', text: 'Det är det största köpet i eBays historia.', words: 8, seconds: 6.4 },
  { id: '900', text: 'De flesta av de specifikt baltiska kryssningarna inkluderar ett längre uppehåll i Sankt Petersburg.', words: 15, seconds: 9 },
];
export const CLIP_MAP = clipMap(CLIPS);
