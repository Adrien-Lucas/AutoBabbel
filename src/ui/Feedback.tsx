import { useState } from 'preact/hooks';
import { gradeText } from '../domain/grading';
import { newsSource } from '../domain/news';
import { t } from '../i18n';
import { langs } from '../lang/langs';
import { clock } from '../domain/news';
import { instructionsOf, passagesIn, sentencesOf } from '../domain/passages';
import { inline, Markdown } from './Markdown';
import { describeExpected, describeGiven, specialLetters } from '../domain/describe';
import { normalize } from '../domain/grading';
import { isOpen, type ExerciseResult, type GradedExercise } from '../domain/types';
import { gradeOf, parts, type Grade, type Parts } from '../domain/credit';
import { Icon } from './Icon';

/** The name a result goes by, from all right to all wrong. */
export const gradeTitle = (grade: Grade): string =>
  ({
    perfect: t('Bravo !'),
    near: t('Presque !'),
    good: t('Pas mal !'),
    half: t('À moitié juste'),
    weak: t('À retravailler'),
    wrong: t('Pas tout à fait'),
  })[grade];

/** « 3 trous justes sur 4 » : what an answer made of several pieces got right. */
export function partsLine({ right, total, unit }: Parts): string {
  const values = { n: right, total };
  if (unit === 'blanks') return t('{n} trous justes sur {total}', values);
  if (unit === 'articles') return t('{n} articles justes sur {total}', values);
  if (unit === 'words') return t('{n} mots sur {total} au bon endroit', values);
  return t('{n} paires sur {total} du premier coup', values);
}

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
const SCORES = ['message', 'grammar', 'vocabulary'] as const;
const scoreName = (key: (typeof SCORES)[number]): string => (key === 'message' ? t('Message') : key === 'grammar' ? t('Grammaire') : t('Vocabulaire'));
/** At most this many mistakes are offered to be fixed by hand: the step must stay short. */
const TO_FIX = 4;

interface Props {
  exercise: GradedExercise;
  result: ExerciseResult;
  /** Given while the lesson is played: the learner may fix their mistakes before seeing the answers. */
  onFixed?: (fixed: boolean[]) => void;
}

export function Feedback({ exercise, result, onFixed }: Props) {
  const { verdict, corrected, comments: allComments = [], faults = [], scores, fixed } = result.evaluation;
  // The first comments repeat the mistakes, which are shown one by one below.
  const comments = allComments.slice(faults.length);
  const hinted = faults.slice(0, TO_FIX).filter((f) => f.hint);
  const [tries, setTries] = useState<string[]>(() => hinted.map(() => ''));
  const [skipped, setSkipped] = useState(false);
  /** The answers stay hidden while the learner is trying to fix their own mistakes. */
  const fixing = onFixed !== undefined && hinted.length > 0 && fixed === undefined && !skipped;
  const check = () => {
    const done = faults.map((f) => {
      const at = hinted.indexOf(f);
      return at >= 0 && gradeText(tries[at] ?? '', [f.fix]) === 'correct';
    });
    onFixed?.(done);
  };
  /** Nothing is revealed about an answer that was not corrected. */
  const shown = verdict !== 'pending' && verdict !== 'skipped';
  const said = exercise.news?.transcript ? saidIn(exercise) : undefined;
  const given = describeGiven(exercise, result.answer);
  // An open answer shows the learner's own text corrected, not the model answer.
  const correction = isOpen(exercise) ? (corrected ?? describeExpected(exercise)) : describeExpected(exercise);
  const changed = correction !== '' && normalize(correction) !== normalize(given);
  const grade = gradeOf(exercise, result);
  const pieces = verdict === 'correct' ? undefined : parts(exercise, result);

  return (
    <div class="feedback" role="status" data-verdict={verdict} data-grade={shown ? grade : undefined}>
      <h3>
        {shown && <Icon name={verdict === 'correct' ? 'check' : 'cross'} />}
        {verdict === 'pending' ? t('Réponse enregistrée') : verdict === 'skipped' ? t('Exercice passé') : gradeTitle(grade)}
      </h3>
      {shown && pieces && <p class="parts">{partsLine(pieces)}</p>}
      {verdict === 'pending' && <p>{t('Elle sera corrigée à la fin de la leçon, si l’IA est joignable.')}</p>}
      {verdict === 'skipped' && <p>{exercise.audio ? t('Il ne compte pas dans ton score, et cet enregistrement ne te sera plus proposé.') : t('Il ne compte pas dans ton score.')}</p>}
      {verdict === 'accent' && <p>{specialLetters() ? t('Attention aux accents : {lettres} comptent.', { lettres: specialLetters() }) : t('Attention aux accents : ils comptent.')}</p>}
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
      {scores && (
        <ul class="scores" aria-label={t('Notes')}>
          {SCORES.map((key) => (
            <li key={key} data-testid={`score-${key}`}>
              <span>{scoreName(key)}</span>
              <span class="score-dots" aria-hidden="true">
                {[1, 2, 3, 4, 5].map((n) => (
                  <i key={n} class={n <= scores[key] ? 'on' : ''} />
                ))}
              </span>
              <b>{scores[key]}/5</b>
            </li>
          ))}
        </ul>
      )}
      {fixing && (
        <div class="fixes">
          <p class="fix-title">{t('Avant de voir la correction, réécris toi-même ces passages :')}</p>
          {hinted.map((f, i) => (
            <label key={i} class="fix">
              <span class="fix-quote" lang={langs().target}>{f.quote}</span>
              <span class="small">{f.hint}</span>
              <input
                class="text-input"
                type="text"
                lang={langs().target}
                autocomplete="off"
                autocapitalize="off"
                autocorrect="off"
                spellcheck={false}
                value={tries[i]}
                onInput={(e) => setTries(tries.map((v, j) => (j === i ? e.currentTarget.value : v)))}
              />
            </label>
          ))}
          <div class="fix-actions">
            <button type="button" class="btn small" disabled={tries.every((v) => !v.trim())} onClick={check}>
              {t('Vérifier mes corrections')}
            </button>
            <button type="button" class="link" onClick={() => setSkipped(true)}>
              {t('Voir la correction')}
            </button>
          </div>
        </div>
      )}
      {!fixing && faults.length > 0 && (
        <ul class="faults">
          {faults.map((f, i) => (
            <li key={i} class={fixed?.[i] ? 'mended' : ''}>
              <s lang={langs().target}>{f.quote}</s> → <b lang={langs().target}>{f.fix}</b>
              {fixed?.[i] && <span class="tag fixed">{t('corrigé par toi')}</span>}
              <span class="small">{f.rule}</span>
            </li>
          ))}
        </ul>
      )}
      {exercise.type !== 'matching' && exercise.type !== 'dictation' && exercise.type !== 'gender' && exercise.type !== 'cloze' && shown && !fixing && changed && (verdict !== 'correct' || isOpen(exercise)) && (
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
