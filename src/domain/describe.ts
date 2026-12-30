import { learnerText } from './conversation';
import type { Answer, GradedExercise } from './types';

export const BLANK = '___';

/** One-line text of what was asked, for the recap, the history and the AI. */
export function describeQuestion(ex: GradedExercise): string {
  const asked = describeAsked(ex);
  if (ex.news) return `${asked} (à l’écoute du journal ${ex.news.program} du ${ex.news.date}, résumé : « ${ex.news.summary} »)`;
  return ex.audio && ex.type !== 'dictation' ? `${asked} (à l’écoute de : « ${ex.audio.text} »)` : asked;
}

function describeAsked(ex: GradedExercise): string {
  switch (ex.type) {
    case 'dictation':
      return `Dictée : ${ex.prompt}`;
    case 'multiple_choice':
      return ex.question ? `${ex.prompt} — ${ex.question}` : ex.prompt;
    case 'fill_blank':
      return ex.sentence;
    case 'word_order':
      return ex.source;
    case 'matching':
      return ex.prompt;
    case 'translation':
      return ex.source;
    case 'error_correction':
      return ex.sentence;
    case 'free_writing':
      return ex.instructions;
    case 'conversation':
      return `Conversation : ${ex.scenario}`;
  }
}

export function describeExpected(ex: GradedExercise): string {
  switch (ex.type) {
    case 'multiple_choice':
      return ex.options[ex.answer] ?? '';
    case 'fill_blank':
      return ex.sentence.replace(BLANK, ex.answers[0] ?? '');
    case 'word_order':
      return ex.words.join(' ');
    case 'dictation':
      return ex.audio.text;
    case 'matching':
      return ex.pairs.map((p) => `${p.target} = ${p.native}`).join(', ');
    case 'translation':
    case 'error_correction':
      return ex.reference;
    case 'free_writing':
    case 'conversation':
      return '';
  }
}

/**
 * What the learner should remember from a wrong answer. Same as the expected
 * answer, except for matching where only the confused pairs are listed.
 */
export function describeCorrection(ex: GradedExercise, answer: Answer): string {
  if (ex.type !== 'matching' || answer.type !== 'matching') return describeExpected(ex);
  const involved = [...new Set(answer.mistakes.flat())].sort((a, b) => a - b);
  return involved
    .map((i) => ex.pairs[i])
    .filter((p) => p !== undefined)
    .map((p) => `${p.target} = ${p.native}`)
    .join(', ');
}

export function describeGiven(ex: GradedExercise, answer: Answer): string {
  if (ex.type === 'multiple_choice' && answer.type === 'multiple_choice') {
    return ex.options[answer.choice] ?? '';
  }
  if (ex.type === 'fill_blank' && answer.type === 'fill_blank') {
    return ex.sentence.replace(BLANK, answer.text.trim() || '…');
  }
  if (ex.type === 'word_order' && answer.type === 'word_order') {
    return answer.words.join(' ');
  }
  if (ex.type === 'matching' && answer.type === 'matching') {
    const attempts = answer.mistakes.map(
      ([s, f]) => `${ex.pairs[s]?.target ?? '?'} ≠ ${ex.pairs[f]?.native ?? '?'}`,
    );
    return [...new Set(attempts)].join(', ');
  }
  if (answer.type === 'conversation') return ex.type === 'conversation' ? learnerText(answer.lines) : '';
  if ('text' in answer && answer.type === ex.type) return answer.text.trim();
  return '';
}
