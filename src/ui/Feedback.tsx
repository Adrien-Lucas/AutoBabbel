import { langs } from '../lang/langs';
import { clock } from '../domain/news';
import { inline, Markdown } from './Markdown';
import { describeExpected, describeGiven } from '../domain/describe';
import { normalize } from '../domain/grading';
import { isOpen, type ExerciseResult, type GradedExercise } from '../domain/types';
import { Icon } from './Icon';

const TITLES = {
  correct: 'Bravo !',
  accent: 'Presque !',
  partial: 'Pas mal !',
  wrong: 'Pas tout à fait',
  pending: 'Réponse enregistrée',
  skipped: 'Exercice passé',
} as const;

/** Verdict, correction and rule shown once an exercise is graded. */
export function Feedback({ exercise, result }: { exercise: GradedExercise; result: ExerciseResult }) {
  const { verdict, corrected, comments = [] } = result.evaluation;
  /** Nothing is revealed about an answer that was not corrected. */
  const shown = verdict !== 'pending' && verdict !== 'skipped';
  const given = describeGiven(exercise, result.answer);
  // An open answer shows the learner's own text corrected, not the model answer.
  const correction = isOpen(exercise) ? (corrected ?? describeExpected(exercise)) : describeExpected(exercise);
  const changed = correction !== '' && normalize(correction) !== normalize(given);

  return (
    <div class="feedback" role="status" data-verdict={verdict}>
      <h3>
        {shown && <Icon name={verdict === 'correct' ? 'check' : 'cross'} />}
        {TITLES[verdict]}
      </h3>
      {verdict === 'pending' && <p>Elle sera corrigée à la fin de la leçon, si l’IA est joignable.</p>}
      {verdict === 'skipped' && <p>Il ne compte pas dans ton score{exercise.audio ? ', et cet enregistrement ne te sera plus proposé' : ''}.</p>}
      {verdict === 'accent' && <p>Attention aux accents : å, ä et ö comptent.</p>}
      {exercise.type === 'dictation' && verdict === 'partial' && <p>Presque tout y est.</p>}

      {exercise.type === 'matching' && verdict === 'wrong' && (
        <p>
          Tu as hésité sur : <span class="answer">{given}</span>
        </p>
      )}
      {exercise.news && shown && (
        <p>
          Résumé de Sveriges Radio : <span class="answer" lang={langs().target}>{exercise.news.summary}</span>
        </p>
      )}
      {exercise.news?.transcript && shown && (
        <details class="transcript">
          <summary>Transcription automatique</summary>
          <p class="small">Écrite par une machine : les noms et les chiffres peuvent être faux.</p>
          {exercise.news.transcript.map((s) => (
            <p key={s.start} lang={langs().target}>
              <span class="transcript-time">{clock(s.start)}</span> {s.text}
            </p>
          ))}
        </details>
      )}
      {exercise.audio && shown && (
        <p>
          Tu as entendu : <span class="answer" lang={langs().target}>{exercise.audio.text}</span>
          {exercise.type === 'dictation' && exercise.translation && <span class="muted"> — {exercise.translation}</span>}
        </p>
      )}
      {exercise.type !== 'matching' && exercise.type !== 'dictation' && shown && changed && (verdict !== 'correct' || isOpen(exercise)) && (
        <p>
          {exercise.type === 'free_writing' || exercise.type === 'conversation' ? 'Version corrigée : ' : 'Bonne réponse : '}
          <span class="answer" lang={langs().target}>{correction}</span>
        </p>
      )}

      {comments.length > 0 ? (
        <ul class="comments">
          {comments.map((c) => (
            <li key={c}>{inline(c)}</li>
          ))}
        </ul>
      ) : (
        shown && exercise.explanation && <Markdown text={exercise.explanation} />
      )}
    </div>
  );
}
