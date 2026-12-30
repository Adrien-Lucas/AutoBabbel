import { newsSource } from '../domain/news';
import { t } from '../i18n';
import { langs } from '../lang/langs';
import { clock } from '../domain/news';
import { instructionsOf, passagesIn, sentencesOf } from '../domain/passages';
import { inline, Markdown } from './Markdown';
import { describeExpected, describeGiven, specialLetters } from '../domain/describe';
import { normalize } from '../domain/grading';
import { isOpen, type ExerciseResult, type GradedExercise } from '../domain/types';
import { Icon } from './Icon';

const titles = () =>
  ({
    correct: t('Bravo !'),
    accent: t('Presque !'),
    partial: t('Pas mal !'),
    wrong: t('Pas tout à fait'),
    pending: t('Réponse enregistrée'),
    skipped: t('Exercice passé'),
  }) as const;

/**
 * What the transcript holds for the passages an instruction points to, or the
 * whole transcript when it points to none.
 */
function saidIn(exercise: GradedExercise) {
  const news = exercise.news!;
  const transcript = news.transcript ?? [];
  const passages = passagesIn(instructionsOf(exercise), news.seconds, sentencesOf(transcript, news.seconds));
  if (passages.length === 0) return transcript;
  // A sentence belongs to a passage when it starts inside it, or is still being said when the passage starts.
  const inside = transcript.filter((s, i) => {
    const end = transcript[i + 1]?.start ?? news.seconds;
    return passages.some((p) => s.start < p.to && end > p.from + 0.5);
  });
  return inside.length > 0 ? inside : transcript;
}

/** Verdict, correction and rule shown once an exercise is graded. */
export function Feedback({ exercise, result }: { exercise: GradedExercise; result: ExerciseResult }) {
  const { verdict, corrected, comments = [] } = result.evaluation;
  /** Nothing is revealed about an answer that was not corrected. */
  const shown = verdict !== 'pending' && verdict !== 'skipped';
  const said = exercise.news?.transcript ? saidIn(exercise) : undefined;
  const given = describeGiven(exercise, result.answer);
  // An open answer shows the learner's own text corrected, not the model answer.
  const correction = isOpen(exercise) ? (corrected ?? describeExpected(exercise)) : describeExpected(exercise);
  const changed = correction !== '' && normalize(correction) !== normalize(given);

  return (
    <div class="feedback" role="status" data-verdict={verdict}>
      <h3>
        {shown && <Icon name={verdict === 'correct' ? 'check' : 'cross'} />}
        {titles()[verdict]}
      </h3>
      {verdict === 'pending' && <p>{t('Elle sera corrigée à la fin de la leçon, si l’IA est joignable.')}</p>}
      {verdict === 'skipped' && <p>{exercise.audio ? t('Il ne compte pas dans ton score, et cet enregistrement ne te sera plus proposé.') : t('Il ne compte pas dans ton score.')}</p>}
      {verdict === 'accent' && <p>{specialLetters() ? t('Attention aux accents : {lettres} comptent.', { lettres: specialLetters() }) : t('Attention aux accents : ils comptent.')}</p>}
      {exercise.type === 'dictation' && verdict === 'partial' && <p>{t('Presque tout y est.')}</p>}
      {exercise.type === 'word_order' && verdict === 'partial' && <p>{t('Réussi au deuxième essai.')}</p>}

      {exercise.type === 'matching' && verdict === 'wrong' && (
        <p>
          {t('Tu as hésité sur :')} <span class="answer">{given}</span>
        </p>
      )}
      {exercise.news && !said && shown && (
        <p>
          {t('Résumé de {source} :', { source: newsSource(exercise.news.id).name })} <span class="answer" lang={langs().target}>{exercise.news.summary}</span>
        </p>
      )}
      {said && shown && (
        <div class="transcript">
          <p class="small muted">{t('Transcription automatique du passage : les noms et les chiffres peuvent être faux.')}</p>
          {said.map((s) => (
            <p key={s.start} lang={langs().target}>
              <span class="transcript-time">{clock(s.start)}</span> {s.text}
            </p>
          ))}
        </div>
      )}
      {exercise.audio && shown && (
        <p>
          {t('Tu as entendu :')} <span class="answer" lang={langs().target}>{exercise.audio.text}</span>
          {exercise.type === 'dictation' && exercise.translation && <span class="muted"> — {exercise.translation}</span>}
        </p>
      )}
      {exercise.type !== 'matching' && exercise.type !== 'dictation' && exercise.type !== 'gender' && exercise.type !== 'cloze' && shown && changed && (verdict !== 'correct' || isOpen(exercise)) && (
        <p>
          {exercise.type === 'free_writing' || exercise.type === 'conversation' ? t('Version corrigée :') : t('Bonne réponse :')}{' '}
          <span class="answer" lang={langs().target}>{correction}</span>
        </p>
      )}

      {comments.length > 0 ? (
        <ul class="comments explain">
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
