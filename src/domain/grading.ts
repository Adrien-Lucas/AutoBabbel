import type { Answer, Evaluation, GradedExercise, Verdict } from './types';

/** Lowercases, drops punctuation and collapses spaces. Keeps diacritics. */
export function normalize(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[.,!?;:"“”«»()…¿¡]/g, ' ')
    .replace(/[’`´]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function stripDiacritics(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC');
}

/**
 * Compares a typed answer with the accepted ones. Case, punctuation and
 * spacing are ignored. Missing diacritics give `accent`: still a mistake, but
 * reported apart from a wrong word.
 */
export function gradeText(given: string, accepted: readonly string[]): Verdict {
  const g = normalize(given);
  if (g === '') return 'wrong';
  const targets = accepted.map(normalize);
  if (targets.includes(g)) return 'correct';
  const bare = stripDiacritics(g);
  if (targets.some((t) => stripDiacritics(t) === bare)) return 'accent';
  return 'wrong';
}

function evaluation(verdict: Verdict): Evaluation {
  return { verdict, correct: verdict === 'correct' };
}

export function grade(exercise: GradedExercise, answer: Answer): Evaluation {
  if (exercise.type !== answer.type) return evaluation('wrong');
  switch (exercise.type) {
    case 'multiple_choice':
      return evaluation(
        (answer as { choice: number }).choice === exercise.answer ? 'correct' : 'wrong',
      );
    case 'fill_blank':
      return evaluation(gradeText((answer as { text: string }).text, exercise.answers));
    case 'word_order': {
      const given = (answer as { words: string[] }).words.join(' ');
      const accepted = [exercise.words.join(' '), ...exercise.alternatives];
      // Tiles carry their own spelling, so an accent slip cannot happen here.
      return evaluation(gradeText(given, accepted) === 'correct' ? 'correct' : 'wrong');
    }
    case 'matching':
      return evaluation(
        (answer as { mistakes: unknown[] }).mistakes.length === 0 ? 'correct' : 'wrong',
      );
  }
}
