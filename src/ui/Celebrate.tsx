import { t } from '../i18n';
import { useEffect, useState } from 'preact/hooks';
import type { Reward } from '../domain/reward';
import { isMilestone } from '../domain/streak';
import { Confetti } from './Confetti';
import { Icon } from './Icon';
import { RewardCard } from './Reward';
import type { ReviewOffer } from './reviewOffer';
import { playSound } from './sounds';
import type { Revealed } from '../logic/words';
import { Touchable } from './WordSheet';
import './celebrate.css';

export { Verdict } from './Verdict';

/** Opens the end of a lesson on the streak: the flame lights up and the count goes up by one. */
export function StreakIntro({ streak, onContinue }: { streak: number; onContinue: () => void }) {
  const [shown, setShown] = useState(Math.max(0, streak - 1));
  useEffect(() => {
    const timer = setTimeout(() => setShown(streak), 900);
    return () => clearTimeout(timer);
  }, [streak]);
  const landed = shown === streak;
  const milestone = isMilestone(streak);

  return (
    <div class="celebrate" role="dialog" aria-label={t('Ta série')}>
      {landed && <Confetti pieces={milestone ? 110 : 45} />}
      <div class={`big-flame ${landed ? 'lit' : ''}`}>
        <i class="halo" />
        <Icon name="flame" size={132} />
      </div>
      <p class="streak-count" data-testid="streak-intro-count" aria-live="polite">
        <b key={shown}>{shown}</b>
        <span>{streak > 1 ? t('jours de suite') : t('jour de suite')}</span>
      </p>
      <p class="celebrate-line">
        {milestone ? t('Palier atteint : {n} jours !', { n: streak }) : streak === 1 ? t('Ta série commence aujourd’hui.') : t('Ta série continue. Bien joué !')}
      </p>
      <button type="button" class="btn" onClick={onContinue}>
        {t('Voir mon bilan')}
      </button>
    </div>
  );
}

interface UnboxProps {
  streak: number;
  /** Writes the reward of the day. */
  load: () => Promise<Reward | undefined>;
  sound: boolean;
  onDone: () => void;
  /** Words are waiting: offers to go on with a review once the reward is kept. */
  review?: ReviewOffer;
  /** Shows what a touched Swedish word of the reward means. */
  onReveal?: (word: string, context: string) => Promise<Revealed>;
}

/** The reward as a present to open: it shakes, bursts open, and the reward comes out. */
export function Unbox({ streak, load, sound, onDone, onReveal, review }: UnboxProps) {
  const [step, setStep] = useState<'closed' | 'opening' | 'open' | 'failed'>('closed');
  const [reward, setReward] = useState<Reward | undefined>();
  const [error, setError] = useState('');
  /** The reward is still being written: said after a moment, so that the wait is understood. */
  const [writing, setWriting] = useState(false);

  const open = async () => {
    if (step === 'opening' || step === 'open') return;
    setStep('opening');
    setWriting(false);
    const slow = setTimeout(() => setWriting(true), 1500);
    // The present shakes at least this long, and for as long as the reward takes to arrive.
    const shaken = new Promise((resolve) => setTimeout(resolve, 500));
    try {
      const got = await load();
      await shaken;
      if (!got) throw new Error('none');
      setReward(got);
      setStep('open');
      if (sound) playSound('done');
    } catch (e) {
      setError(e instanceof Error && e.name === 'AiError' ? e.message : t('La récompense n’a pas pu être écrite.'));
      setStep('failed');
    } finally {
      clearTimeout(slow);
    }
  };

  return (
    <div class="celebrate unbox" role="dialog" aria-label={t('Ta récompense')}>
      {step === 'open' && <Confetti pieces={isMilestone(streak) ? 120 : 70} />}
      {step !== 'open' && (
        <>
          <p class="celebrate-line">{streak > 1 ? t('Série de {n} jours : voici ton cadeau.', { n: streak }) : streak > 0 ? t('Série de {n} jour : voici ton cadeau.', { n: streak }) : t('Leçon bonus : voici ton cadeau.')}</p>
          <button type="button" class={`present ${step}`} aria-label={t('Ouvrir le cadeau')} disabled={step === 'opening'} onClick={() => void open()}>
            <i class="glow" />
            <i class="lid" />
            <i class="box" />
            <i class="ribbon" />
          </button>
          {step === 'closed' && <p class="muted">{t('Touche le cadeau pour l’ouvrir.')}</p>}
          {step === 'opening' && (
            <p class="muted" role="status">
              {writing ? t('Ton professeur écrit ta récompense : encore quelques secondes…') : t('Ça s’ouvre…')}
            </p>
          )}
          {step === 'failed' && (
            <>
              <p class="banner error" role="alert">
                {error} {t('Elle t’attend sur l’écran d’accueil.')}
              </p>
              <button type="button" class="btn" onClick={() => void open()}>
                {t('Réessayer')}
              </button>
              <button type="button" class="btn ghost" onClick={onDone}>
                {t('Plus tard')}
              </button>
            </>
          )}
        </>
      )}
      {step === 'open' && reward && (
        <>
          <Touchable class="unboxed" onReveal={onReveal}>
            <RewardCard reward={reward} />
          </Touchable>
          <button type="button" class="btn green" onClick={onDone}>
            {t('Ajouter à ma collection')}
          </button>
          {review && (
            <button type="button" class="btn ghost" data-testid="review-invite" onClick={review.start}>
              {review.count > 1 ? t('Ajouter, puis réviser {n} mots', { n: review.count }) : t('Ajouter, puis réviser 1 mot')}
            </button>
          )}
        </>
      )}
    </div>
  );
}
