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
} as const;

/** Verdict, correction and rule shown once an exercise is graded. */
export function Feedback({ exercise, result }: { exercise: GradedExercise; result: ExerciseResult }) {
  const { verdict, corrected, comments = [] } = result.evaluation;
  const given = describeGiven(exercise, result.answer);
  // An open answer shows the learner's own text corrected, not the model answer.
  const correction = isOpen(exercise) ? (corrected ?? describeExpected(exercise)) : describeExpected(exercise);
  const changed = correction !== '' && normalize(correction) !== normalize(given);

  return (
    <div class="feedback" role="status" data-verdict={verdict}>
      <h3>
        {verdict !== 'pending' && <Icon name={verdict === 'correct' ? 'check' : 'cross'} />}
        {TITLES[verdict]}
      </h3>
      {verdict === 'pending' && <p>Elle sera corrigée à la fin de la leçon, si l’IA est joignable.</p>}
      {verdict === 'accent' && <p>Attention aux accents : å, ä et ö comptent.</p>}
      {exercise.type === 'dictation' && verdict === 'partial' && <p>Presque tout y est.</p>}

      {exercise.type === 'matching' && verdict === 'wrong' && (
        <p>
          Tu as hésité sur : <span class="answer">{given}</span>
        </p>
      )}
      {exercise.news && verdict !== 'pending' && (
        <p>
          Résumé de Sveriges Radio : <span class="answer" lang="sv">{exercise.news.summary}</span>
        </p>
      )}
      {exercise.news?.transcript && verdict !== 'pending' && (
        <details class="transcript">
          <summary>Transcription automatique</summary>
          <p class="small">Écrite par une machine : les noms et les chiffres peuvent être faux.</p>
          {exercise.news.transcript.map((s) => (
            <p key={s.start} lang="sv">
              <span class="transcript-time">{clock(s.start)}</span> {s.text}
            </p>
          ))}
        </details>
      )}
      {exercise.audio && verdict !== 'pending' && (
        <p>
          Tu as entendu : <span class="answer" lang="sv">{exercise.audio.text}</span>
          {exercise.type === 'dictation' && exercise.translation && <span class="muted"> — {exercise.translation}</span>}
        </p>
      )}
      {exercise.type !== 'matching' && exercise.type !== 'dictation' && verdict !== 'pending' && changed && (verdict !== 'correct' || isOpen(exercise)) && (
        <p>
          {exercise.type === 'free_writing' || exercise.type === 'conversation' ? 'Version corrigée : ' : 'Bonne réponse : '}
          <span class="answer" lang="sv">{correction}</span>
        </p>
      )}

      {comments.length > 0 ? (
        <ul class="comments">
          {comments.map((c) => (
            <li key={c}>{inline(c)}</li>
          ))}
        </ul>
      ) : (
        verdict !== 'pending' && exercise.explanation && <Markdown text={exercise.explanation} />
      )}
    </div>
  );
}
