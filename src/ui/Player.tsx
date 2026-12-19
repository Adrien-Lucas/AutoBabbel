import { useEffect, useState } from 'preact/hooks';
import {
  advance,
  canAdvance,
  currentExercise,
  isLastExercise,
  progress,
  submitAnswer,
} from '../domain/progress';
import type { Answer, LessonRecord } from '../domain/types';
import { ExerciseView } from './exercises/ExerciseView';
import { Feedback } from './Feedback';
import { Icon } from './Icon';

interface Props {
  record: LessonRecord;
  /** Called with every new state so it can be saved. */
  onRecord: (record: LessonRecord) => void;
  /** Called when the last exercise is done. */
  onFinish: () => void;
  onExit: () => void;
}

export function Player({ record, onRecord, onFinish, onExit }: Props) {
  const exercise = currentExercise(record);
  const [draft, setDraft] = useState<Answer | null>(null);

  useEffect(() => setDraft(null), [exercise?.id]);

  if (!exercise) return null;
  const result = exercise.type === 'note' ? undefined : record.results[exercise.id];
  const last = isLastExercise(record);

  const submit = (answer: Answer) => onRecord(submitAnswer(record, answer));
  const next = () => (last ? onFinish() : onRecord(advance(record)));
  const verdict = result?.evaluation.verdict;

  return (
    <div class="player">
      <header class="player-top">
        <button type="button" class="icon-btn" aria-label="Quitter la leçon" onClick={onExit}>
          <Icon name="cross" />
        </button>
        <div
          class="bar"
          role="progressbar"
          aria-label="Progression"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress(record) * 100)}
        >
          <i style={{ width: `${progress(record) * 100}%` }} />
        </div>
      </header>

      <main class="player-body" data-exercise={exercise.id} data-type={exercise.type}>
        <ExerciseView
          key={exercise.id}
          exercise={exercise}
          result={result}
          onDraft={setDraft}
          onSubmit={submit}
        />
      </main>

      <footer class={`player-foot ${verdict ?? ''}`}>
        {exercise.type !== 'note' && result && <Feedback exercise={exercise} result={result} />}
        {canAdvance(record) ? (
          <button
            type="button"
            class={`btn ${verdict === 'correct' ? 'green' : verdict === 'wrong' ? 'red' : verdict === 'accent' ? 'amber' : ''}`}
            onClick={next}
          >
            {last ? 'Terminer la leçon' : 'Continuer'}
          </button>
        ) : (
          <button type="button" class="btn" disabled={!draft} onClick={() => draft && submit(draft)}>
            Vérifier
          </button>
        )}
      </footer>
    </div>
  );
}
