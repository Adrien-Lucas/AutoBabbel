import { langs } from '../../lang/langs';
import { useRef, useState } from 'preact/hooks';
import { countWords } from '../../domain/grading';
import type { ConversationExercise, OpenExercise } from '../../domain/types';
import { SwedishKeys } from './SwedishKeys';
import type { ExerciseProps } from './types';

/** Translation, error correction and free writing: one text field, graded by the AI. */
export function OpenTextView({ exercise, result, busy, onDraft }: ExerciseProps<Exclude<OpenExercise, ConversationExercise>>) {
  const given = result && 'text' in result.answer ? result.answer.text : undefined;
  // Fixing a sentence starts from the sentence itself.
  const initial = given ?? (exercise.type === 'error_correction' ? exercise.sentence : '');
  const [text, setText] = useState(initial);
  const field = useRef<HTMLTextAreaElement>(null);
  const locked = result !== undefined || busy === true;

  const writesSwedish = exercise.type !== 'translation' || exercise.direction === 'to-target';
  const minWords = exercise.type === 'free_writing' ? exercise.minWords : 1;
  const words = countWords(text);

  const update = (value: string) => {
    if (locked) return;
    setText(value);
    onDraft(countWords(value) >= minWords ? { type: exercise.type, text: value } : null);
  };

  return (
    <>
      <h2 class="prompt">{exercise.prompt}</h2>

      {/* Translating by ear: the sentence is only heard until the answer is in. */}
      {exercise.type === 'translation' && !(exercise.audio && exercise.direction === 'to-native' && !result) && (
        <p class="source" lang={exercise.direction === 'to-target' ? 'native' : 'target'}>{exercise.source}</p>
      )}
      {exercise.type === 'error_correction' && (
        <p class="source faulty" lang={langs().target}>{exercise.sentence}</p>
      )}
      {exercise.type === 'free_writing' && (
        <>
          <p class="source">{exercise.instructions}</p>
          {exercise.guidance.length > 0 && (
            <div class="guidance">
              <span class="muted small">À utiliser :</span>
              {exercise.guidance.map((g) => (
                <span class="tag blue" lang={langs().target} key={g}>{g}</span>
              ))}
            </div>
          )}
        </>
      )}

      <textarea
        ref={field}
        class={`text-input area ${exercise.type === 'free_writing' ? 'tall' : ''}`}
        lang={writesSwedish ? langs().target : langs().native}
        aria-label="Ta réponse"
        placeholder={writesSwedish ? 'Écris en suédois' : 'Écris en français'}
        autocomplete="off"
        autocapitalize="sentences"
        autocorrect="off"
        spellcheck={false}
        value={text}
        disabled={locked}
        onInput={(e) => update(e.currentTarget.value)}
      />

      <div class="under-field">
        {writesSwedish && !locked ? <SwedishKeys target={field} value={text} onChange={update} /> : <span />}
        {exercise.type === 'free_writing' && (
          <span class={`counter ${words >= minWords ? 'ok' : ''}`} data-testid="word-count">
            {words} / {minWords} mots
          </span>
        )}
      </div>
    </>
  );
}
