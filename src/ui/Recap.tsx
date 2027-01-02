import { locale, t } from '../i18n';
import { langs } from '../lang/langs';
import { reviewLabel, type ReviewOffer } from './reviewOffer';
import { useEffect, useState } from 'preact/hooks';
import { loadPlayers } from './exercises/ExerciseView';
import type { Revealed } from '../logic/words';
import { pickWord, WordSheet, type Picked } from './WordSheet';
import { Confetti } from './Confetti';
import { isMilestone } from '../domain/streak';
import { describeExpected, describeQuestion } from '../domain/describe';
import { formatDay } from '../domain/day';
import { gradedExercises, score } from '../domain/progress';
import { counts, type LessonRecord } from '../domain/types';
import { gradeOf, parts, type Grade } from '../domain/credit';
import { gradeTitle, partsLine } from './Feedback';

const GRADES: Grade[] = ['perfect', 'near', 'good', 'half', 'weak', 'wrong'];
import { Icon } from './Icon';
import './grades.css';

interface Props {
  record: LessonRecord;
  onClose: () => void;
  closeLabel: string;
  /** Streak to celebrate, right after the lesson. */
  streak?: number;
  /** The lesson was just finished: celebrate. */
  celebrate?: boolean;
  /** Today's reward is still wrapped: opens it. */
  onGift?: () => void;
  /** Shows what a touched Swedish word means, as in a lesson. */
  onReveal?: (word: string, context: string) => Promise<Revealed>;
  /** Right after a lesson, when words are waiting: offers to go on with a review. */
  review?: ReviewOffer;
}


export function RecapScreen({ record, onClose, closeLabel, streak, celebrate, onReveal, onGift, review }: Props) {
  const [picked, setPicked] = useState<Picked | null>(null);
  // The board of the lesson's words comes with the lesson player's code.
  const [extra, setExtra] = useState<Awaited<ReturnType<typeof loadPlayers>> | undefined>(undefined);
  useEffect(() => void loadPlayers().then(setExtra, () => undefined), []);
  const Board = extra?.WordBoard;
  const { recap, lesson } = record;
  const { correct, total, points } = score(record);
  const shownPoints = points.toLocaleString(locale());
  // How many answers of each kind, from all right to all wrong.
  const grades = new Map<Grade, number>();
  for (const ex of gradedExercises(lesson)) {
    const result = record.results[ex.id];
    if (result && counts(result.evaluation.verdict)) grades.set(gradeOf(ex, result), (grades.get(gradeOf(ex, result)) ?? 0) + 1);
  }
  if (!recap) return null;
  const pendingCount = Object.values(record.results).filter((r) => r.evaluation.verdict === 'pending').length;

  return (
    <>
      {celebrate && <Confetti pieces={streak !== undefined && isMilestone(streak) ? 90 : 40} />}
      {picked && onReveal && <WordSheet key={`${picked.word}|${picked.context}`} picked={picked} onReveal={onReveal} onClose={() => setPicked(null)} />}
      <div
        class="screen"
        onClick={
          onReveal
            ? (e) => {
                const word = pickWord(e.target, e.clientX, e.clientY);
                if (word) setPicked(word);
              }
            : undefined
        }
      >
        <div>
          <p class="muted small">{formatDay(lesson.day)}</p>
          <h1 class="screen-title">{lesson.title}</h1>
        </div>

        <div class={`score ${correct === total ? 'perfect' : ''}`} aria-label={t('Score : {correct} sur {total}', { correct: shownPoints, total })}>
          <b>
            {shownPoints}
            <small> / {total}</small>
          </b>
          <span class="muted">{t('points')}</span>
        </div>
        {total > 0 && (
          <ul class="grades" data-testid="grades">
            {GRADES.filter((g) => grades.has(g)).map((g) => (
              <li key={g} class={g}>
                <b>{grades.get(g)}</b> {gradeTitle(g).replace(/\s*!$/, '')}
              </li>
            ))}
          </ul>
        )}

        <p data-testid="recap-summary">{recap.summary}</p>
        {pendingCount > 0 && (
          <p class="banner">
            {pendingCount > 1
              ? t('{n} réponses n’ont pas pu être corrigées et ne comptent pas dans le score.', { n: pendingCount })
              : t('Une réponse n’a pas pu être corrigée et ne compte pas dans le score.')}
          </p>
        )}
        {recap.source === 'local' && (
          <p class="banner">{t('Le bilan détaillé de l’IA n’a pas pu être généré. Voici l’essentiel.')}</p>
        )}

        {recap.mistakes.length > 0 && (
          <>
            <h2 class="section-title">{t('Tes erreurs')}</h2>
            {recap.mistakes.map((m) => (
              <article class="mistake" key={m.exerciseId}>
                <p class="q">{m.question}</p>
                {m.given && <p class={`given ${m.verdict === 'accent' || m.verdict === 'partial' ? 'near' : ''}`}>{m.given}</p>}
                <p class="expected" lang={langs().target}>{m.expected}</p>
                {m.explanation && <p class="why">{m.explanation}</p>}
              </article>
            ))}
          </>
        )}

        {recap.advice.length > 0 && (
          <>
            <h2 class="section-title">{t('Pour progresser')}</h2>
            <ul class="advice">
              {recap.advice.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </>
        )}

        {recap.weakPoints.length > 0 && (
          <>
            <h2 class="section-title">{t('À retravailler')}</h2>
            <div class="tags">
              {recap.weakPoints.map((w) => (
                <span class="tag" key={w}>{w}</span>
              ))}
            </div>
          </>
        )}

        {Board && lesson.vocabulary.length > 0 && (
          <>
            <h2 class="section-title">{t('Les mots de la leçon')}</h2>
            <Board pairs={lesson.vocabulary} blind />
          </>
        )}

        <details>
          <summary>{t('Toutes tes réponses')}</summary>
          <ul class="answers">
            {gradedExercises(lesson).map((ex) => {
              const evaluation = record.results[ex.id]?.evaluation;
              const ok = evaluation?.correct;
              const result = record.results[ex.id];
              const grade = result && counts(result.evaluation.verdict) ? gradeOf(ex, result) : undefined;
              const pieces = result && grade !== 'perfect' ? parts(ex, result) : undefined;
              const skipped = evaluation?.verdict === 'skipped';
              const pending = evaluation?.verdict === 'pending' || skipped;
              const answer = evaluation?.corrected ?? describeExpected(ex);
              return (
                <li key={ex.id}>
                  <span class={pending ? 'muted' : ok ? 'ok' : grade === 'weak' || grade === 'wrong' ? 'ko' : 'near'}>
                    <Icon name={ok ? 'check' : 'cross'} size={20} />
                  </span>
                  <span>
                    {describeQuestion(ex)}
                    {grade && grade !== 'perfect' && (
                      <span class={`tag grade ${grade}`}>
                        {gradeTitle(grade).replace(/\s*!$/, '')}
                        {pieces && ` · ${partsLine(pieces)}`}
                      </span>
                    )}
                    <br />
                    <b lang={langs().target}>{skipped ? t('Passé (audio inaudible)') : pending ? t('Non corrigé') : answer}</b>
                  </span>
                </li>
              );
            })}
          </ul>
        </details>
      </div>
      <footer class="player-foot">
        {onGift ? (
          <>
            <button type="button" class="btn gift" onClick={onGift}>
              <Icon name="gift" size={22} />
              {(streak ?? 0) > 0 ? t('Récupérer ma récompense de série !') : t('Récupérer ma récompense !')}
            </button>
            <button type="button" class="link" onClick={onClose}>
              {closeLabel}
            </button>
          </>
        ) : (
          <>
            {celebrate && streak === 1 && (
              <p class="recap-hint" data-testid="recap-hint">
                {t('Reviens demain : dès le 2ᵉ jour de série, chaque leçon t’offre une récompense.')}
              </p>
            )}
            {review ? (
              <>
                <p class="recap-hint" data-testid="review-invite">
                  {t('Une courte révision maintenant ancre les mots de la leçon.')}
                </p>
                <button type="button" class="btn" onClick={review.start}>
                  {reviewLabel(review.count)}
                </button>
                <button type="button" class="link" onClick={onClose}>
                  {closeLabel}
                </button>
              </>
            ) : (
              <button type="button" class="btn" onClick={onClose}>
                {closeLabel}
              </button>
            )}
          </>
        )}
      </footer>
    </>
  );
}
