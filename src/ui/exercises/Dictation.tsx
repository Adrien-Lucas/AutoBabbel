import { langs } from '../../lang/langs';
import { useRef, useState } from 'preact/hooks';
import type { DictationExercise } from '../../domain/types';
import { SwedishKeys } from './SwedishKeys';
import type { ExerciseProps } from './types';

/** Write down what the recording says. */
export function DictationView({ exercise, result, onDraft }: ExerciseProps<DictationExercise>) {
  const given = result && 'text' in result.answer ? result.answer.text : '';
  const [text, setText] = useState(given);
  const field = useRef<HTMLTextAreaElement>(null);
  const locked = result !== undefined;

  const update = (value: string) => {
    if (locked) return;
    setText(value);
    onDraft(value.trim() ? { type: 'dictation', text: value } : null);
  };

  return (
    <>
      <h2 class="prompt">{exercise.prompt}</h2>
      <textarea
        ref={field}
        class="text-input area"
        lang={langs().target}
        aria-label="Ta réponse"
        placeholder="Écris ce que tu entends"
        autocomplete="off"
        autocapitalize="sentences"
        autocorrect="off"
        spellcheck={false}
        value={text}
        disabled={locked}
        onInput={(e) => update(e.currentTarget.value)}
      />
      <div class="under-field">
        {!locked ? <SwedishKeys target={field} value={text} onChange={update} /> : <span />}
      </div>
    </>
  );
}
