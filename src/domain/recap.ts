import { t } from '../i18n';
import { counts } from './types';
import { describeCorrection, describeGiven, describeQuestion, specialLetters } from './describe';
import { gradedExercises, score, type Score } from './progress';
import type { LessonRecord, Recap, RecapMistake } from './types';

/** Facts about the finished lesson, computed by the app and never by the AI. */
export interface RecapInput {
  title: string;
  level: string;
  score: Score;
  mistakes: RecapMistake[];
  /** The labels already in the learner's error notebook, to reuse and to tidy. */
  knownPoints: string[];
}

export function buildRecapInput(record: LessonRecord, knownPoints: string[] = []): RecapInput {
  const mistakes: RecapMistake[] = [];
  for (const exercise of gradedExercises(record.lesson)) {
    const result = record.results[exercise.id];
    if (!result || result.evaluation.correct || !counts(result.evaluation.verdict)) continue;
    const { corrected, comments = [] } = result.evaluation;
    mistakes.push({
      exerciseId: exercise.id,
      question: describeQuestion(exercise),
      given: describeGiven(exercise, result.answer),
      expected: corrected ?? describeCorrection(exercise, result.answer),
      verdict: result.evaluation.verdict,
      explanation: comments.length > 0 ? comments.join(' ') : (exercise.explanation ?? ''),
    });
  }
  return {
    title: record.lesson.title,
    level: record.lesson.level,
    score: score(record),
    mistakes,
    knownPoints,
  };
}

/** Plain recap used when the AI is unavailable. */
export function localRecap(input: RecapInput): Recap {
  const { correct, total } = input.score;
  const perfect = input.mistakes.length === 0;
  const accents = input.mistakes.some((m) => m.verdict === 'accent');
  const advice: string[] = [];
  if (accents) {
    const lettres = specialLetters();
    advice.push(lettres ? t('Attention aux lettres {lettres} : elles changent le sens des mots.', { lettres }) : t('Attention aux accents : ils changent le sens des mots.'));
  }
  if (!perfect) advice.push(t('Relis les corrections ci-dessous avant la prochaine leçon.'));
  return {
    source: 'local',
    summary: perfect
      ? t('Sans faute : {correct} sur {total}. Bravo !', { correct, total })
      : t('{correct} bonnes réponses sur {total}.', { correct, total }),
    mistakes: input.mistakes,
    advice,
    weakPoints: [],
  };
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.map(str).filter((s) => s !== '') : [];

export class RecapFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RecapFormatError';
  }
}

/**
 * Merges the AI recap with the facts. The AI only contributes wording:
 * summary, explanations, advice and weak points. What was asked, answered and
 * expected always comes from the app.
 */
export function parseRecap(raw: unknown, input: RecapInput): Recap {
  if (!isObj(raw)) throw new RecapFormatError('Le bilan n’est pas un objet.');
  const summary = str(raw.summary);
  if (!summary) throw new RecapFormatError('Le bilan n’a pas de résumé.');

  const explanations = new Map<string, string>();
  if (Array.isArray(raw.mistakes)) {
    for (const item of raw.mistakes.filter(isObj)) {
      const id = str(item.exerciseId);
      const explanation = str(item.explanation);
      if (id && explanation) explanations.set(id, explanation);
    }
  }

  return {
    source: 'ai',
    summary,
    mistakes: input.mistakes.map((m) => ({
      ...m,
      explanation: explanations.get(m.exerciseId) ?? m.explanation,
    })),
    advice: strings(raw.advice).slice(0, 5),
    weakPoints: strings(raw.weakPoints).slice(0, 5),
    merges: parseMerges(raw.merges, input.knownPoints),
  };
}

/** Only labels that exist are merged, each one once, and never into itself. */
function parseMerges(raw: unknown, known: string[]): { keep: string; drop: string[] }[] {
  if (!Array.isArray(raw)) return [];
  const free = new Set(known);
  const merges: { keep: string; drop: string[] }[] = [];
  for (const item of raw.filter(isObj)) {
    const keep = str(item.keep);
    if (!free.has(keep)) continue;
    const drop = [...new Set(strings(item.drop))].filter((d) => d !== keep && free.has(d));
    if (drop.length === 0) continue;
    free.delete(keep);
    for (const d of drop) free.delete(d);
    merges.push({ keep, drop });
  }
  return merges;
}
