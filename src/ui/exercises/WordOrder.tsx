import { t } from '../../i18n';
import { langs } from '../../lang/langs';
import { useMemo, useState } from 'preact/hooks';
import { shuffle } from '../../domain/shuffle';
import type { WordOrderExercise } from '../../domain/types';
import type { ExerciseProps } from './types';

/** Finds, for each answered word, a distinct tile of the bank that carries it. */
function tilesFor(words: string[], bank: string[]): number[] {
  const picked: number[] = [];
  for (const word of words) {
    const index = bank.findIndex((w, i) => w === word && !picked.includes(i));
    if (index >= 0) picked.push(index);
  }
  return picked;
}

export function WordOrderView({ exercise, result, retry, onDraft }: ExerciseProps<WordOrderExercise>) {
  const bank = useMemo(
    () => shuffle([...exercise.words, ...exercise.distractors], exercise.id),
    [exercise],
  );
  const given = result?.answer.type === 'word_order' ? result.answer.words : retry?.type === 'word_order' ? retry.words : [];
  const [picked, setPicked] = useState<number[]>(() => tilesFor(given, bank));
  const locked = result !== undefined;

  const update = (next: number[]) => {
    if (locked) return;
    setPicked(next);
    onDraft(next.length ? { type: 'word_order', words: next.map((i) => bank[i]!) } : null);
  };

  const state = !result ? '' : result.evaluation.verdict === 'wrong' ? 'bad' : 'right';
  // After a first wrong attempt, the words that are not in their place are shown until one is moved.
  const tried = !result && retry?.type === 'word_order' ? retry.words : undefined;
  const now = picked.map((i) => bank[i]!);
  const hinting = tried !== undefined && tried.join(' ') === now.join(' ');

  return (
    <>
      <h2 class="prompt">{exercise.prompt}</h2>
      <p class="source">{exercise.source}</p>
      {tried && <p class="retry-hint" role="status">{t('Pas tout à fait. Les mots en rouge ne sont pas à leur place : encore un essai.')}</p>}
      <div class={`answer-line ${state}`} aria-label={t('Ta phrase')} data-testid="answer-line" lang={langs().target}>
        {picked.map((i, at) => (
          <button
            key={i}
            type="button"
            class={`tile ${hinting && bank[i] !== exercise.words[at] ? 'misplaced' : ''}`}
            disabled={locked}
            onClick={() => update(picked.filter((p) => p !== i))}
          >
            {bank[i]}
          </button>
        ))}
      </div>
      <div class="bank" aria-label={t('Mots disponibles')} data-testid="bank" lang={langs().target}>
        {bank.map((word, i) => {
          const used = picked.includes(i);
          return (
            <button
              key={i}
              type="button"
              class={`tile ${used ? 'used' : ''}`}
              disabled={locked || used}
              aria-hidden={used}
              onClick={() => update([...picked, i])}
            >
              {word}
            </button>
          );
        })}
      </div>
    </>
  );
}
