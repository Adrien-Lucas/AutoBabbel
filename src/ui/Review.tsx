import { langs } from '../lang/langs';
import { useState } from 'preact/hooks';
import { LEVEL_NAMES, TOP_LEVEL, type Card, type Rating } from '../domain/review';
import { Icon } from './Icon';
import { playSound, unlockSound } from './sounds';
import './review.css';

interface Props {
  /** The words to review in this session. */
  cards: Card[];
  /** Records how well a word was known. Called once per word, on its first answer. */
  onRate: (card: Card, rating: Rating) => void;
  onExit: () => void;
  sound?: boolean;
}

/** How well a word is known: its level as dots, with its name. */
export function LevelDots({ level }: { level: number }) {
  return (
    <span class="level-dots" data-level={level} aria-label={`Niveau : ${LEVEL_NAMES[level]}`}>
      <span aria-hidden="true">
        {Array.from({ length: TOP_LEVEL }, (_, i) => (
          <i key={i} class={i < level ? 'on' : ''} />
        ))}
      </span>
      {LEVEL_NAMES[level]}
    </span>
  );
}

/**
 * A vocabulary review: one word at a time, recalled before the answer is
 * shown. A word that was not known comes back at the end of the session.
 */
export function Review({ cards, onRate, onExit, sound }: Props) {
  const [queue, setQueue] = useState(cards);
  const [shown, setShown] = useState(false);
  const [first, setFirst] = useState<Record<string, Rating>>({});
  const [finished, setFinished] = useState(0);
  const card = queue[0];
  const total = cards.length;

  if (!card) {
    const count = (r: Rating) => Object.values(first).filter((v) => v === r).length;
    const parts = [
      count('yes') > 0 ? `${count('yes')} ${count('yes') > 1 ? 'sus' : 'su'}` : '',
      count('unsure') > 0 ? `${count('unsure')} ${count('unsure') > 1 ? 'hésités' : 'hésité'}` : '',
      count('no') > 0 ? `${count('no')} à retravailler` : '',
    ].filter(Boolean);
    return (
      <div class="player">
        <main class="player-body review-end pop">
          <h1>Révision terminée</h1>
          <p data-testid="review-result">
            {total} {total > 1 ? 'mots revus' : 'mot revu'}
            {parts.length > 0 ? ` : ${parts.join(', ')}.` : '.'}
          </p>
          <button type="button" class="btn" onClick={onExit}>
            Terminer
          </button>
        </main>
      </div>
    );
  }

  // A word already well on its way is asked the hard way round: from French to Swedish.
  const toSwedish = card.level >= 2;
  const front = toSwedish ? card.native : card.target;
  const back = toSwedish ? card.target : card.native;
  const again = card.target in first;

  const answer = (rating: Rating) => {
    if (!again) {
      onRate(card, rating);
      setFirst({ ...first, [card.target]: rating });
    }
    if (sound) playSound(rating === 'no' ? 'wrong' : queue.length === 1 ? 'done' : rating === 'yes' ? 'correct' : 'almost');
    if (rating === 'no') {
      setQueue([...queue.slice(1), card]);
    } else {
      setFinished(finished + 1);
      setQueue(queue.slice(1));
    }
    setShown(false);
  };

  return (
    <div class="player">
      <header class="player-top">
        <button type="button" class="icon-btn" aria-label="Quitter la révision" onClick={onExit}>
          <Icon name="cross" />
        </button>
        <div class="bar" role="progressbar" aria-label="Progression" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((finished / total) * 100)}>
          <i style={{ width: `${(finished / total) * 100}%` }} />
        </div>
        <span class="review-count" data-testid="review-count">
          {Math.min(finished + 1, total)} / {total}
        </span>
      </header>
      <main class="player-body review" key={`${card.target}-${queue.length}-${finished}`}>
        {again ? <span class="level-dots">À retravailler</span> : <LevelDots level={card.level} />}
        <p class="muted">{toSwedish ? 'Comment dit-on en suédois ?' : 'Que veut dire ce mot ?'}</p>
        <p class="review-word" lang={toSwedish ? langs().native : langs().target}>
          {front}
        </p>
        {shown && (
          <p class="review-answer pop" lang={toSwedish ? langs().target : langs().native} data-testid="review-answer">
            {back}
          </p>
        )}
      </main>
      <footer class="player-foot">
        {shown ? (
          <div class="review-rate">
            <button type="button" class="btn ghost" onClick={() => answer('no')}>
              Je ne savais pas
            </button>
            <button type="button" class="btn amber" onClick={() => answer('unsure')}>
              J’ai hésité
            </button>
            <button type="button" class="btn green" onClick={() => answer('yes')}>
              Je savais
            </button>
          </div>
        ) : (
          <button
            type="button"
            class="btn"
            onClick={() => {
              if (sound) unlockSound();
              setShown(true);
            }}
          >
            Voir la réponse
          </button>
        )}
      </footer>
    </div>
  );
}
