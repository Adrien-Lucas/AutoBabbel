import { useEffect, useState } from 'preact/hooks';
import { changes, globalDown, globalUp, SUBS, type Assessment } from '../domain/levels';
import { t } from '../i18n';
import { Confetti } from './Confetti';
import { subName, trendName } from './levelNames';
import { playSound } from './sounds';
import { playShow, ROLL_SECONDS } from './showSounds';
import './celebrate.css';
import './verdict.css';

interface Props {
  assessment: Assessment;
  sound: boolean;
  onContinue: () => void;
}

/**
 * The end of a checkpoint lesson: a drum roll, then the tutor's verdict on the
 * learner's levels. A level gained is a celebration, the overall level gained
 * a bigger one; with nothing moved, the screen says where each is heading.
 */
export function Verdict({ assessment, sound, onContinue }: Props) {
  const [revealed, setRevealed] = useState(false);
  const moved = changes(assessment);
  const ups = moved.filter((m) => m.up);
  const first = assessment.before === undefined;
  const big = globalUp(assessment);
  const lost = globalDown(assessment) || (moved.length > 0 && ups.length === 0);
  const mood = big ? 'big' : ups.length > 0 ? 'up' : first ? 'first' : lost ? 'down' : 'steady';

  useEffect(() => {
    if (sound) playShow('drumroll');
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const timer = setTimeout(() => setRevealed(true), calm && !sound ? 600 : ROLL_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!revealed || !sound) return;
    // The crash of the drum roll rings first.
    const timer = setTimeout(() => (first && !big && ups.length === 0 ? playSound('done') : playShow(big ? 'fanfare' : ups.length > 0 ? 'levelup' : lost ? 'leveldown' : 'steady')), 350);
    return () => clearTimeout(timer);
  }, [revealed]);

  if (!revealed) {
    return (
      <div class="celebrate verdict roll" role="dialog" aria-label={t('Verdict du professeur')} onClick={() => setRevealed(true)}>
        <svg class="drum" viewBox="0 0 120 120" aria-hidden="true">
          <rect class="stick left" x="24" y="6" width="6" height="52" rx="3" />
          <rect class="stick right" x="90" y="6" width="6" height="52" rx="3" />
          <path d="M18 58v34c0 9 19 16 42 16s42-7 42-16V58z" fill="#d9622b" />
          <path d="M30 66l12 34M54 70l12 36M78 70l-8 36M96 64l-10 34" stroke="#fff" stroke-width="3" opacity=".7" fill="none" />
          <ellipse cx="60" cy="58" rx="42" ry="14" fill="#fff5e0" stroke="#ffc83d" stroke-width="5" />
        </svg>
        <p class="celebrate-line" aria-live="polite">{t('Roulement de tambour…')}</p>
        <p class="muted">{t('Ton professeur rend son verdict sur ton niveau.')}</p>
      </div>
    );
  }

  const title =
    mood === 'big'
      ? t('Niveau {niveau} !', { niveau: assessment.global })
      : mood === 'up'
        ? ups.length > 1
          ? t('Tu gagnes {n} niveaux !', { n: ups.length })
          : t('Tu gagnes un niveau !')
        : mood === 'first'
          ? t('Voici tes niveaux')
          : mood === 'down'
            ? t('Un niveau à reconsolider')
            : t('Tes niveaux se confirment');

  return (
    <div class={`celebrate verdict ${mood}`} role="dialog" aria-label={t('Verdict du professeur')} data-mood={mood}>
      {mood === 'big' && (
        <>
          <i class="rays" aria-hidden="true" />
          <Confetti pieces={220} />
          <Late after={1400}>
            <Confetti pieces={160} />
          </Late>
          <Late after={2800}>
            <Confetti pieces={120} />
          </Late>
          {[0, 1, 2, 3, 4].map((i) => (
            <i key={i} class={`firework f${i}`} aria-hidden="true" />
          ))}
        </>
      )}
      {mood === 'up' && <Confetti pieces={110} />}
      {mood === 'first' && <Confetti pieces={50} />}

      <h1 class="verdict-title pop" data-testid="verdict-title">{title}</h1>

      <div class="global" data-testid="verdict-global">
        {assessment.global !== assessment.globalBefore && <span class="was">{assessment.globalBefore}</span>}
        <b class="badge">{assessment.global}</b>
        <span class="global-label">{t('Niveau global')}</span>
      </div>

      <ul class="verdict-rows">
        {SUBS.map((sub, i) => {
          const move = moved.find((m) => m.sub === sub);
          return (
            <li key={sub} class={move ? (move.up ? 'moved up' : 'moved down') : first ? 'given' : ''} style={{ animationDelay: `${0.35 + i * (first || move ? 0.45 : 0.15)}s` }} data-testid={`verdict-${sub}`}>
              <span class="row-label">{subName(sub)}</span>
              {move ? (
                <span class="move">
                  <s>{move.from}</s>
                  <i aria-hidden="true">{move.up ? '▲' : '▼'}</i>
                  <b>{move.to}</b>
                </span>
              ) : (
                <span class="stay">
                  {!first && <small class={`trend ${assessment.trends[sub]}`}>{trendName(assessment.trends[sub])}</small>}
                  <b>{assessment.levels[sub]}</b>
                </span>
              )}
            </li>
          );
        })}
      </ul>

      {assessment.comment && <p class="verdict-comment">{assessment.comment}</p>}
      <button type="button" class="btn" onClick={onContinue}>
        {t('Voir mon bilan')}
      </button>
    </div>
  );
}

/** Shows its content after a delay: a second wave of the party. */
function Late({ after, children }: { after: number; children: preact.ComponentChildren }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setOn(true), after);
    return () => clearTimeout(timer);
  }, []);
  return on ? <>{children}</> : null;
}
