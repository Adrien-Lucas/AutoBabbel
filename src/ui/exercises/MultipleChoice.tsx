import { langs } from '../../lang/langs';
import { useState } from 'preact/hooks';
import type { MultipleChoiceExercise } from '../../domain/types';
import type { ExerciseProps } from './types';

export function MultipleChoiceView({ exercise, result, onDraft }: ExerciseProps<MultipleChoiceExercise>) {
  const given = result?.answer.type === 'multiple_choice' ? result.answer.choice : null;
  const [choice, setChoice] = useState<number | null>(given);
  const locked = result !== undefined;

  return (
    <>
      <h2 class="prompt">{exercise.prompt}</h2>
      {exercise.question && <div class="question" lang={langs().target}>{exercise.question}</div>}
      <div class="choices" role="radiogroup" aria-label={exercise.prompt}>
        {exercise.options.map((option, i) => {
          const state = !locked ? '' : i === exercise.answer ? 'right' : i === choice ? 'bad' : '';
          return (
            <button
              key={option}
              type="button"
              role="radio"
              class={`choice ${state}`}
              aria-checked={choice === i}
              disabled={locked}
              onClick={() => {
                if (locked) return;
                setChoice(i);
                onDraft({ type: 'multiple_choice', choice: i });
              }}
            >
              {option}
            </button>
          );
        })}
      </div>
    </>
  );
}
