import { useRef, useState } from 'preact/hooks';
import { BLANK } from '../../domain/describe';
import { gradeText } from '../../domain/grading';
import type { ClozeExercise, GenderExercise } from '../../domain/types';
import { t } from '../../i18n';
import { langs } from '../../lang/langs';
import { LetterKeys } from './LetterKeys';
import type { ExerciseProps } from './types';
import './extra.css';

/** A short text with several gaps, each typed in place. */
export function ClozeView({ exercise, result, onDraft }: ExerciseProps<ClozeExercise>) {
  const given = result?.answer.type === 'cloze' ? result.answer.texts : exercise.answers.map(() => '');
  const [texts, setTexts] = useState(given);
  const [active, setActive] = useState(0);
  const field = useRef<HTMLInputElement | null>(null);
  const locked = result !== undefined;
  const parts = exercise.text.split(BLANK);

  const update = (index: number, value: string) => {
    if (locked) return;
    const next = texts.map((text, i) => (i === index ? value : text));
    setTexts(next);
    onDraft(next.every((text) => text.trim()) ? { type: 'cloze', texts: next } : null);
  };
  const mark = (index: number) => {
    if (!locked) return '';
    const verdict = gradeText(texts[index] ?? '', exercise.answers[index] ?? []);
    return verdict === 'correct' ? 'right' : verdict === 'accent' ? 'near' : 'bad';
  };

  return (
    <>
      <h2 class="prompt">{exercise.prompt}</h2>
      <p class="sentence cloze" lang={langs().target}>
        {parts.map((part, i) => (
          <span key={i}>
            {part}
            {i < parts.length - 1 && (
              <>
                <input
                  class={`gap ${mark(i)}`}
                  type="text"
                  aria-label={t('Trou {n}', { n: i + 1 })}
                  autocomplete="off"
                  autocapitalize="off"
                  autocorrect="off"
                  spellcheck={false}
                  size={Math.max(4, (exercise.answers[i]?.[0]?.length ?? 4) + 1)}
                  value={texts[i]}
                  disabled={locked}
                  onFocus={(e) => {
                    field.current = e.currentTarget;
                    setActive(i);
                  }}
                  onInput={(e) => update(i, e.currentTarget.value)}
                />
                {locked && mark(i) !== 'right' && <b class="gap-fix"> {exercise.answers[i]?.[0]}</b>}
              </>
            )}
          </span>
        ))}
      </p>
      {locked && exercise.translation && <p class="translation">{exercise.translation}</p>}
      {!locked && <LetterKeys target={field} value={texts[active] ?? ''} onChange={(value) => update(active, value)} />}
    </>
  );
}

/** A quick round: one noun at a time, one tap for its article. */
export function GenderView({ exercise, result, onSubmit }: ExerciseProps<GenderExercise>) {
  const done = result?.answer.type === 'gender' ? result.answer.picks : undefined;
  const [picks, setPicks] = useState<number[]>(done ?? []);
  const item = exercise.items[picks.length];

  const pick = (choice: number) => {
    if (done || !item) return;
    const next = [...picks, choice];
    setPicks(next);
    if (next.length === exercise.items.length) onSubmit({ type: 'gender', picks: next });
  };

  return (
    <>
      <h2 class="prompt">{exercise.prompt}</h2>
      <ul class="gender-done" lang={langs().target}>
        {exercise.items.slice(0, picks.length).map((it, i) => (
          <li key={it.word} class={picks[i] === it.answer ? 'ok' : 'ko'}>
            <span class={`g${it.answer}`}>{exercise.choices[it.answer]}</span> {it.word}
            <span class="muted" lang={langs().native}> — {it.native}</span>
          </li>
        ))}
      </ul>
      {item && !done && (
        <div class="gender-card pop" key={item.word}>
          <p class="gender-word" lang={langs().target}>{item.word}</p>
          <p class="muted">{item.native}</p>
          <div class="gender-choices">
            {exercise.choices.map((choice, i) => (
              <button key={choice} type="button" class={`btn gender g${i}`} lang={langs().target} onClick={() => pick(i)}>
                {choice}
              </button>
            ))}
          </div>
          <p class="small muted">{picks.length + 1} / {exercise.items.length}</p>
        </div>
      )}
    </>
  );
}
