import { useRef, useState } from 'preact/hooks';
import { BLANK } from '../../domain/describe';
import type { FillBlankExercise } from '../../domain/types';
import type { ExerciseProps } from './types';

const SWEDISH_KEYS = ['å', 'ä', 'ö'];

export function FillBlankView({ exercise, result, onDraft, onSubmit }: ExerciseProps<FillBlankExercise>) {
  const given = result?.answer.type === 'fill_blank' ? result.answer.text : '';
  const [text, setText] = useState(given);
  const input = useRef<HTMLInputElement>(null);
  const locked = result !== undefined;
  const [before, after] = exercise.sentence.split(BLANK);

  const update = (value: string) => {
    if (locked) return;
    setText(value);
    onDraft(value.trim() ? { type: 'fill_blank', text: value } : null);
  };

  const state = !result ? '' : result.evaluation.verdict === 'correct' ? 'right' : result.evaluation.verdict === 'accent' ? 'near' : 'bad';

  return (
    <>
      <h2 class="prompt">{exercise.prompt}</h2>
      <p class="sentence" lang="sv">
        {before}
        <span class={`blank ${state}`} data-testid="blank">{text.trim() || '\u00a0'}</span>
        {after}
      </p>
      {exercise.translation && <p class="translation">{exercise.translation}</p>}

      {exercise.options ? (
        <div class="chips" role="radiogroup" aria-label="Choix">
          {exercise.options.map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              class="tile"
              lang="sv"
              aria-checked={text === option}
              aria-pressed={text === option}
              disabled={locked}
              onClick={() => update(option)}
            >
              {option}
            </button>
          ))}
        </div>
      ) : (
        <>
          <input
            ref={input}
            class="text-input"
            type="text"
            lang="sv"
            aria-label="Ta réponse"
            placeholder="Écris en suédois"
            autocomplete="off"
            autocapitalize="off"
            autocorrect="off"
            spellcheck={false}
            enterkeyhint="done"
            value={text}
            disabled={locked}
            onInput={(e) => update(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && text.trim()) onSubmit({ type: 'fill_blank', text });
            }}
          />
          {!locked && (
            <div class="keys" aria-label="Lettres suédoises">
              {SWEDISH_KEYS.map((letter) => (
                <button
                  key={letter}
                  type="button"
                  class="key"
                  aria-label={`Insérer ${letter}`}
                  // Keep the focus (and the phone keyboard) on the input.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    const el = input.current;
                    const start = el?.selectionStart ?? text.length;
                    const end = el?.selectionEnd ?? text.length;
                    update(text.slice(0, start) + letter + text.slice(end));
                    requestAnimationFrame(() => {
                      el?.focus();
                      el?.setSelectionRange(start + 1, start + 1);
                    });
                  }}
                >
                  {letter}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}
