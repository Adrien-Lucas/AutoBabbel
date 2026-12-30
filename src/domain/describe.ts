import { t } from '../i18n';
import { locale } from '../i18n';
import { target } from '../lang/packs';
import { learnerText } from './conversation';
import type { Answer, GradedExercise } from './types';

export const BLANK = '___';

/** A text whose gaps are filled, in order, with the words given. */
export function fillGaps(text: string, words: readonly string[]): string {
  return text.split(BLANK).reduce((out, part, i) => (i === 0 ? part : `${out}${words[i - 1] ?? BLANK}${part}`), '');
}

/**
 * The letters of the language learned that a foreign keyboard lacks, as they read in a sentence:
 * « å, ä et ö ». Empty when there are none, or too many to name.
 */
export function specialLetters(): string {
  const { letters } = target();
  if (letters.length === 0 || letters.length > 4) return '';
  return new Intl.ListFormat(locale(), { style: 'long', type: 'conjunction' }).format(letters);
}

/** One-line text of what was asked, for the recap, the history and the AI. */
export function describeQuestion(ex: GradedExercise): string {
  const asked = describeAsked(ex);
  if (ex.news) return t('{question} (à l’écoute du journal {programme} du {date}, résumé : « {resume} »)', { question: asked, programme: ex.news.program, date: ex.news.date, resume: ex.news.summary });
  return ex.audio && ex.type !== 'dictation' ? t('{question} (à l’écoute de : « {texte} »)', { question: asked, texte: ex.audio.text }) : asked;
}

function describeAsked(ex: GradedExercise): string {
  switch (ex.type) {
    case 'dictation':
      return t('Dictée : {consigne}', { consigne: ex.prompt });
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
    case 'transform':
      return `${ex.sentence} — ${ex.instruction}`;
    case 'cloze':
      return ex.text;
    case 'gender':
      return ex.prompt;
    case 'free_writing':
      return ex.instructions;
    case 'conversation':
      return t('Conversation : {scene}', { scene: ex.scenario });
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
    case 'transform':
      return ex.reference;
    case 'cloze':
      return fillGaps(ex.text, ex.answers.map((a) => a[0] ?? ''));
    case 'gender':
      return ex.items.map((item) => `${ex.choices[item.answer]} ${item.word}`).join(', ');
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
  if (ex.type === 'gender' && answer.type === 'gender') {
    // Only the words whose article was missed.
    return ex.items.filter((item, i) => answer.picks[i] !== item.answer).map((item) => `${ex.choices[item.answer]} ${item.word}`).join(', ');
  }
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
  if (ex.type === 'cloze' && answer.type === 'cloze') return fillGaps(ex.text, answer.texts.map((t) => t.trim() || '…'));
  if (ex.type === 'gender' && answer.type === 'gender') {
    return ex.items.map((item, i) => `${ex.choices[answer.picks[i] ?? -1] ?? '?'} ${item.word}`).join(', ');
  }
  if (answer.type === 'conversation') return ex.type === 'conversation' ? learnerText(answer.lines) : '';
  if ('text' in answer && answer.type === ex.type) return answer.text.trim();
  return '';
}
