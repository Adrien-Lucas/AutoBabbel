import { useState } from 'preact/hooks';
import type { Revealed } from '../logic/words';
import { pickWord, WordSheet, type Picked } from './WordSheet';
import { Confetti } from './Confetti';
import { isMilestone } from '../domain/streak';
import { describeExpected, describeQuestion } from '../domain/describe';
import { formatDay } from '../domain/day';
import { gradedExercises, score } from '../domain/progress';
import type { LessonRecord } from '../domain/types';
import { Icon } from './Icon';
import type { Reward } from '../domain/reward';
import { RewardCard } from './Reward';

interface Props {
  record: LessonRecord;
  onClose: () => void;
  closeLabel: string;
  /** The reward of the lesson's day, if unlocked. */
  reward?: Reward;
  /** Streak to celebrate, right after the lesson. */
  streak?: number;
  /** The lesson was just finished: celebrate. */
  celebrate?: boolean;
  /** Today's reward is still wrapped: opens it. */
  onGift?: () => void;
  /** Shows what a touched Swedish word means, as in a lesson. */
  onReveal?: (word: string, context: string) => Promise<Revealed>;
}

export function RecapScreen({ record, onClose, closeLabel, reward, streak, celebrate, onReveal, onGift }: Props) {
  const [picked, setPicked] = useState<Picked | null>(null);
  const { recap, lesson } = record;
  const { correct, total } = score(record);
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

        <div class={`score ${correct === total ? 'perfect' : ''}`} aria-label={`Score : ${correct} sur ${total}`}>
          <b>
            {correct}
            <small> / {total}</small>
          </b>
          <span class="muted">bonnes réponses</span>
        </div>

        <p data-testid="recap-summary">{recap.summary}</p>
        {pendingCount > 0 && (
          <p class="banner">
            {pendingCount > 1
              ? `${pendingCount} réponses n’ont pas pu être corrigées et ne comptent pas dans le score.`
              : 'Une réponse n’a pas pu être corrigée et ne compte pas dans le score.'}
          </p>
        )}
        {recap.source === 'local' && (
          <p class="banner">Le bilan détaillé de l’IA n’a pas pu être généré. Voici l’essentiel.</p>
        )}

        {recap.mistakes.length > 0 && (
          <>
            <h2 class="section-title">Tes erreurs</h2>
            {recap.mistakes.map((m) => (
              <article class="mistake" key={m.exerciseId}>
                <p class="q">{m.question}</p>
                {m.given && <p class={`given ${m.verdict === 'accent' || m.verdict === 'partial' ? 'near' : ''}`}>{m.given}</p>}
                <p class="expected" lang="sv">{m.expected}</p>
                {m.explanation && <p class="why">{m.explanation}</p>}
              </article>
            ))}
          </>
        )}

        {recap.advice.length > 0 && (
          <>
            <h2 class="section-title">Pour progresser</h2>
            <ul class="advice">
              {recap.advice.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </>
        )}

        {recap.weakPoints.length > 0 && (
          <>
            <h2 class="section-title">À retravailler</h2>
            <div class="tags">
              {recap.weakPoints.map((w) => (
                <span class="tag" key={w}>{w}</span>
              ))}
            </div>
          </>
        )}

        {(reward || (streak ?? 0) > 0) && (
          <>
            <h2 class="section-title">Ta récompense</h2>
            {(streak ?? 0) > 0 && (
              <p class="streak-line" data-testid="recap-streak">
                <Icon name="flame" size={22} />
                Série de {streak} jour{(streak ?? 0) > 1 ? 's' : ''}
              </p>
            )}
            {reward && <RewardCard reward={reward} />}
          </>
        )}

        <details>
          <summary>Toutes tes réponses</summary>
          <ul class="answers">
            {gradedExercises(lesson).map((ex) => {
              const evaluation = record.results[ex.id]?.evaluation;
              const ok = evaluation?.correct;
              const skipped = evaluation?.verdict === 'skipped';
              const pending = evaluation?.verdict === 'pending' || skipped;
              const answer = evaluation?.corrected ?? describeExpected(ex);
              return (
                <li key={ex.id}>
                  <span class={pending ? 'muted' : ok ? 'ok' : 'ko'}>
                    <Icon name={ok ? 'check' : 'cross'} size={20} />
                  </span>
                  <span>
                    {describeQuestion(ex)}
                    <br />
                    <b lang="sv">{skipped ? 'Passé (audio inaudible)' : pending ? 'Non corrigé' : answer}</b>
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
              {(streak ?? 0) > 0 ? 'Récupérer ma récompense de série !' : 'Récupérer ma récompense !'}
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
      </footer>
    </>
  );
}
