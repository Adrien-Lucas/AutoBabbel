import { useState } from 'preact/hooks';
import type { Card } from '../domain/review';
import { Icon } from './Icon';
import { playSound, unlockSound } from './sounds';

interface Props {
  /** The words to review in this session. */
  cards: Card[];
  /** Records whether a word was known. Called once per word, on its first answer. */
  onRate: (card: Card, known: boolean) => void;
  onExit: () => void;
  sound?: boolean;
}

/**
 * A vocabulary review: one word at a time, recalled before the answer is
 * shown. A word that was not known comes back at the end of the session.
 */
export function Review({ cards, onRate, onExit, sound }: Props) {
  const [queue, setQueue] = useState(cards);
  const [shown, setShown] = useState(false);
  const [missed, setMissed] = useState<string[]>([]);
  const [finished, setFinished] = useState(0);
  const card = queue[0];
  const total = cards.length;

  if (!card) {
    return (
      <div class="player">
        <main class="player-body review-end pop">
          <h1>Révision terminée</h1>
          <p>
            {total} {total > 1 ? 'mots revus' : 'mot revu'}
            {missed.length > 0 ? `, dont ${missed.length} à revoir demain.` : ', tous connus.'}
          </p>
          <button type="button" class="btn" onClick={onExit}>
            Terminer
          </button>
        </main>
      </div>
    );
  }

  // A well-known word is asked the hard way round: from French to Swedish.
  const toSwedish = card.box % 2 === 1;
  const front = toSwedish ? card.fr : card.sv;
  const back = toSwedish ? card.sv : card.fr;
  const again = missed.includes(card.sv);

  const answer = (known: boolean) => {
    if (!again) onRate(card, known);
    if (sound) playSound(known ? (queue.length === 1 ? 'done' : 'correct') : 'wrong');
    if (known) {
      setFinished(finished + 1);
      setQueue(queue.slice(1));
    } else {
      if (!again) setMissed([...missed, card.sv]);
      setQueue([...queue.slice(1), card]);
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
      </header>
      <main class="player-body review" key={`${card.sv}-${queue.length}-${finished}`}>
        <p class="muted">{toSwedish ? 'Comment dit-on en suédois ?' : 'Que veut dire ce mot ?'}</p>
        <p class="review-word" lang={toSwedish ? 'fr' : 'sv'}>
          {front}
        </p>
        {shown && (
          <p class="review-answer pop" lang={toSwedish ? 'sv' : 'fr'} data-testid="review-answer">
            {back}
          </p>
        )}
      </main>
      <footer class="player-foot">
        {shown ? (
          <div class="review-rate">
            <button type="button" class="btn ghost" onClick={() => answer(false)}>
              À revoir
            </button>
            <button type="button" class="btn green" onClick={() => answer(true)}>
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
