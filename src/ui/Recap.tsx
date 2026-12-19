import { describeExpected, describeQuestion } from '../domain/describe';
import { formatDay } from '../domain/day';
import { gradedExercises, score } from '../domain/progress';
import type { LessonRecord } from '../domain/types';
import { Icon } from './Icon';

interface Props {
  record: LessonRecord;
  onClose: () => void;
  closeLabel: string;
}

export function RecapScreen({ record, onClose, closeLabel }: Props) {
  const { recap, lesson } = record;
  const { correct, total } = score(record);
  if (!recap) return null;

  return (
    <>
      <div class="screen">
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
        {recap.source === 'local' && (
          <p class="banner">Le bilan détaillé de l’IA n’a pas pu être généré. Voici l’essentiel.</p>
        )}

        {recap.mistakes.length > 0 && (
          <>
            <h2 class="section-title">Tes erreurs</h2>
            {recap.mistakes.map((m) => (
              <article class="mistake" key={m.exerciseId}>
                <p class="q">{m.question}</p>
                {m.given && <p class={`given ${m.verdict === 'accent' ? 'near' : ''}`}>{m.given}</p>}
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

        <details>
          <summary>Toutes tes réponses</summary>
          <ul class="answers">
            {gradedExercises(lesson).map((ex) => {
              const ok = record.results[ex.id]?.evaluation.correct;
              return (
                <li key={ex.id}>
                  <span class={ok ? 'ok' : 'ko'}>
                    <Icon name={ok ? 'check' : 'cross'} size={20} />
                  </span>
                  <span>
                    {describeQuestion(ex)}
                    <br />
                    <b lang="sv">{describeExpected(ex)}</b>
                  </span>
                </li>
              );
            })}
          </ul>
        </details>
      </div>
      <footer class="player-foot">
        <button type="button" class="btn" onClick={onClose}>
          {closeLabel}
        </button>
      </footer>
    </>
  );
}
