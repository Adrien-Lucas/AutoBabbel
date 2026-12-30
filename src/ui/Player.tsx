import { t } from '../i18n';
import { useActiveTime } from './activeTime';
import type { Line } from '../domain/conversation';
import type { ConversationExercise } from '../domain/types';
import type { Revealed } from '../logic/words';
import { pickWord, WordSheet, type Picked } from './WordSheet';
import { playSound, soundFor, unlockSound } from './sounds';
import { useEffect, useRef, useState } from 'preact/hooks';
import { gradeLocally, PENDING, SKIPPED } from '../domain/grading';
import {
  advance,
  canAdvance,
  currentExercise,
  isLastExercise,
  progress,
  recordResult,
} from '../domain/progress';
import type { Answer, Evaluation, GradedExercise, LessonRecord } from '../domain/types';
import { ExerciseView } from './exercises/ExerciseView';
import { Feedback } from './Feedback';
import { Icon } from './Icon';

interface Props {
  record: LessonRecord;
  /** Called with every new state so it can be saved. */
  onRecord: (record: LessonRecord) => void;
  /** Asks the AI to grade an open answer. Rejects when it cannot. */
  onGrade: (exercise: GradedExercise, answer: Answer) => Promise<Evaluation>;
  /** Called when the last exercise is done. */
  onFinish: () => void;
  /** Plays a sound with each correction. */
  sound?: boolean;
  /** The tutor's next line in a conversation exercise. */
  onConverse?: (exercise: ConversationExercise, lines: Line[]) => Promise<string>;
  /** Explains a touched word and adds it to the reviews. Without it, words cannot be touched. */
  onReveal?: (word: string, context: string) => Promise<Revealed>;
  onExit: () => void;
  /** Label of the button after the last exercise. */
  finishLabel?: string;
  /** Overrides the progress bar (0 to 1), when more exercises will follow. */
  progressValue?: number;
}

const BUTTON_TONE: Record<string, string> = {
  correct: 'green',
  wrong: 'red',
  accent: 'amber',
  partial: 'amber',
};

export function Player({ record, onRecord: save, onGrade, onFinish, onExit, finishLabel, progressValue, sound, onReveal, onConverse }: Props) {
  const take = useActiveTime();
  /** Every save carries the time actively spent since the last one. */
  const onRecord = (next: LessonRecord) => save({ ...next, activeMs: (next.activeMs ?? 0) + take() });
  const done = progressValue ?? progress(record);
  const exercise = currentExercise(record);
  const [grading, setGrading] = useState(false);
  const [picked, setPicked] = useState<Picked | null>(null);
  // Draft and failed answer are tied to their exercise, so moving on can never
  // wipe an answer given to the next one.
  const [draftFor, setDraftFor] = useState<{ id: string; answer: Answer | null } | null>(null);
  /** A first attempt that was wrong, on an exercise that allows a second one. */
  const [retryFor, setRetryFor] = useState<{ id: string; answer: Answer } | null>(null);
  /** The answer the AI could not grade, kept so it can be retried or deferred. */
  const [failedFor, setFailedFor] = useState<{ id: string; answer: Answer } | null>(null);

  // A new exercise is read from its top: the recording to play is the first thing on a listening screen.
  const body = useRef<HTMLElement>(null);
  useEffect(() => {
    if (body.current) body.current.scrollTop = 0;
  }, [exercise?.id]);

  if (!exercise) return null;
  const id = exercise.id;
  const draft = draftFor?.id === id ? draftFor.answer : null;
  const failed = failedFor?.id === id ? failedFor.answer : null;
  const setDraft = (answer: Answer | null) => setDraftFor({ id, answer });
  const setFailed = (answer: Answer | null) => setFailedFor(answer ? { id, answer } : null);
  const result = exercise.type === 'note' ? undefined : record.results[exercise.id];
  const last = isLastExercise(record);
  const verdict = result?.evaluation.verdict;

  const submit = async (answer: Answer) => {
    if (exercise.type === 'note' || grading) return;
    const heard = (evaluation: Evaluation) => {
      const event = sound ? soundFor(evaluation.verdict) : undefined;
      if (event) playSound(event);
      return evaluation;
    };
    if (sound) unlockSound();
    if (exercise.type === 'word_order' && answer.type === 'word_order' && retryFor?.id === id) answer = { ...answer, tries: 2 };
    const local = gradeLocally(exercise, answer);
    // A sentence put in the wrong order gets one more attempt, with the misplaced words shown.
    if (local?.verdict === 'wrong' && exercise.type === 'word_order' && retryFor?.id !== id) {
      if (sound) playSound('wrong');
      return setRetryFor({ id, answer });
    }
    if (local) return onRecord(recordResult(record, answer, heard(local)));
    setGrading(true);
    setFailed(null);
    try {
      onRecord(recordResult(record, answer, heard(await onGrade(exercise, answer))));
    } catch {
      setFailed(answer);
    } finally {
      setGrading(false);
    }
  };
  const next = () => (last ? onFinish() : onRecord(advance(record)));

  return (
    <div
      class="player"
      onClick={
        onReveal
          ? (e) => {
              const word = pickWord(e.target, e.clientX, e.clientY);
              if (word) setPicked(word);
            }
          : undefined
      }
    >
      {picked && onReveal && <WordSheet key={`${picked.word}|${picked.context}`} picked={picked} onReveal={onReveal} onClose={() => setPicked(null)} />}
      <header class="player-top">
        <button type="button" class="icon-btn" aria-label={t('Quitter la leçon')} onClick={onExit}>
          <Icon name="cross" />
        </button>
        <div
          class="bar"
          role="progressbar"
          aria-label={t('Progression')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(done * 100)}
        >
          <i style={{ width: `${done * 100}%` }} />
        </div>
      </header>

      <main class="player-body" ref={body} data-exercise={exercise.id} data-type={exercise.type}>
        <ExerciseView
          key={exercise.id}
          exercise={exercise}
          result={result}
          busy={grading || failed !== null}
          retry={retryFor?.id === exercise.id ? retryFor.answer : undefined}
          onDraft={setDraft}
          onSubmit={submit}
          onConverse={onConverse}
          onSkip={() => onRecord(recordResult(record, { type: 'skipped' }, SKIPPED))}
        />
      </main>

      <footer class={`player-foot ${verdict ?? ''}`}>
        {exercise.type !== 'note' && result && (
          <Feedback
            key={exercise.id}
            exercise={exercise}
            result={result}
            onFixed={(fixed) => onRecord({ ...record, results: { ...record.results, [exercise.id]: { ...result, evaluation: { ...result.evaluation, fixed } } } })}
          />
        )}

        {canAdvance(record) ? (
          <button type="button" class={`btn ${BUTTON_TONE[verdict ?? ''] ?? ''}`} onClick={next}>
            {last ? (finishLabel ?? t('Terminer la leçon')) : t('Continuer')}
          </button>
        ) : failed ? (
          <>
            <p class="banner error" role="alert">
              {t('La correction n’a pas pu se faire. Vérifie ta connexion.')}
            </p>
            <button type="button" class="btn" onClick={() => submit(failed)}>
              {t('Réessayer')}
            </button>
            <button
              type="button"
              class="btn ghost"
              onClick={() => onRecord(recordResult(record, failed, PENDING))}
            >
              {t('Corriger plus tard')}
            </button>
          </>
        ) : exercise.type === 'conversation' && !grading ? (
          // A conversation is sent for correction by its last reply, not by a button.
          <p class="small muted">{t('La conversation sera corrigée en entier après ta dernière réplique.')}</p>
        ) : (
          <button type="button" class="btn" disabled={!draft || grading} onClick={() => draft && submit(draft)}>
            {grading && <span class="spinner" role="progressbar" aria-label={t('Correction en cours')} />}
            {grading ? t('Correction…') : t('Vérifier')}
          </button>
        )}
      </footer>
    </div>
  );
}
