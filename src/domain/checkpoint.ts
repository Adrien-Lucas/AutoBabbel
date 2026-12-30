import { native, target } from '../lang/packs';
import type { WriterPlan } from './focus';
import type { Cefr, LessonRecord } from './types';

/**
 * Every seventh lesson is a checkpoint: no teaching, always the same four
 * parts, so that its marks can be compared from one checkpoint to the next.
 */
export const EVERY = 7;
export const CHECKPOINT = 'bilan';

/** True when the lesson about to be written is a checkpoint. */
export const checkpointDue = (lessonsCompleted: number): boolean => (lessonsCompleted + 1) % EVERY === 0;

const WORDS: Record<Cefr, number> = { A1: 25, A2: 40, B1: 60, B2: 90, C1: 120, C2: 150 };

export function checkpointPlan(level: Cefr, base?: WriterPlan): WriterPlan {
  const T = target().name;
  return {
    theme: base?.theme ?? 'Bilan',
    objectives: ['Mesurer où en est l’élève : comprendre, employer les règles, écrire'],
    newPoints: [],
    review: base?.review ?? [],
    skills: base?.skills ?? [],
    difficulty: 'same',
    guidance:
      `LEÇON BILAN, au format fixe pour que ses résultats se comparent d’un bilan à l’autre. Niveau ${level}. Aucune explication, aucune aide, aucune nouveauté, et rien d’autre que ces quatre parties, dans cet ordre. ` +
      `1. Compréhension écrite : une "note" qui ne contient qu’un texte inédit de 8 à 12 phrases en ${T}, puis 4 "multiple_choice" de compréhension dont la question et les options sont en ${T}. ` +
      '2. Compréhension orale : si audioClips ou news figurent dans le profil, un "multiple_choice" à l’oreille puis une "dictation" ; sinon, saute cette partie. ' +
      '3. Maîtrise des règles : 6 exercices parmi "fill_blank" (à taper, sans options), "cloze", "word_order" et "transform", chacun sur une règle différente parmi celles travaillées récemment (skills du plan, recentRecaps). ' +
      `4. Expression : un seul "free_writing" d’au moins ${WORDS[level]} mots (minWords), dont la consigne en ${native().name} oblige à raconter quelque chose de passé et à donner son avis.`,
  };
}

/** The marks of one checkpoint, each out of 100; a part that was not played has none. */
export interface Checkpoint {
  day: string;
  /** Reading and listening questions. */
  comprehension?: number;
  /** Rules applied in guided exercises. */
  accuracy?: number;
  /** The free text. */
  writing?: number;
}

const COMPREHENSION: readonly string[] = ['multiple_choice', 'dictation', 'matching'];
const WRITING: readonly string[] = ['free_writing', 'conversation'];

export function checkpointResult(record: LessonRecord): Checkpoint {
  const marks: Record<'comprehension' | 'accuracy' | 'writing', number[]> = { comprehension: [], accuracy: [], writing: [] };
  for (const exercise of record.lesson.exercises) {
    if (exercise.type === 'note' || exercise.type === 'gender' || exercise.repair) continue;
    const evaluation = record.results[exercise.id]?.evaluation;
    if (!evaluation || evaluation.verdict === 'pending' || evaluation.verdict === 'skipped') continue;
    const mark = evaluation.verdict === 'correct' ? 100 : evaluation.verdict === 'wrong' ? 0 : 50;
    if (WRITING.includes(exercise.type)) {
      const s = evaluation.scores;
      marks.writing.push(s ? Math.round(((s.message + s.grammar + s.vocabulary) / 15) * 100) : mark);
    } else marks[COMPREHENSION.includes(exercise.type) ? 'comprehension' : 'accuracy'].push(mark);
  }
  const mean = (list: number[]) => (list.length > 0 ? Math.round(list.reduce((a, b) => a + b, 0) / list.length) : undefined);
  const out: Checkpoint = { day: record.lesson.day };
  for (const key of ['comprehension', 'accuracy', 'writing'] as const) {
    const value = mean(marks[key]);
    if (value !== undefined) out[key] = value;
  }
  return out;
}

export function parseCheckpoints(raw: unknown): Checkpoint[] {
  return Array.isArray(raw) ? raw.filter((c): c is Checkpoint => typeof c === 'object' && c !== null && typeof c.day === 'string') : [];
}
