import { genderChoices, genderOf } from '../domain/gender';
import { Target } from './exercises/Target';
import { learned, t } from '../i18n';
import { langs } from '../lang/langs';
import { useState } from 'preact/hooks';
import { levelName, TOP_LEVEL, type Card, type Rating } from '../domain/review';
import { Icon } from './Icon';
import { playSound, unlockSound } from './sounds';
import { Shown, usePicture } from './Picture';
import './review.css';

interface Props {
  /** The words to review in this session. */
  cards: Card[];
  /** Records how well a word was known. Called once per word, on its first answer. */
  onRate: (card: Card, rating: Rating) => void;
  onExit: () => void;
  sound?: boolean;
  /** Told each time the article of a noun is picked, right or wrong: the gender of nouns is a rule to track. */
  onGender?: (ok: boolean) => void;
}

/** How well a word is known: its level as dots, with its name. */
export function LevelDots({ level }: { level: number }) {
  return (
    <span class="level-dots" data-level={level} aria-label={t('Niveau : {niveau}', { niveau: levelName(level) })}>
      <span aria-hidden="true">
        {Array.from({ length: TOP_LEVEL }, (_, i) => (
          <i key={i} class={i < level ? 'on' : ''} />
        ))}
      </span>
      {levelName(level)}
    </span>
  );
}

/**
 * A vocabulary review: one word at a time, recalled before the answer is
 * shown. A word that was not known comes back at the end of the session.
 */
export function Review({ cards, onRate, onExit, sound, onGender }: Props) {
  const [queue, setQueue] = useState(cards);
  const [shown, setShown] = useState(false);
  const [first, setFirst] = useState<Record<string, Rating>>({});
  const [finished, setFinished] = useState(0);
  /** The article picked for the noun on screen, before its answer is shown. */
  const [article, setArticle] = useState<number | null>(null);
  /** The translation of a word asked from its picture alone, once the learner asked to see it. */
  const [hinted, setHinted] = useState(false);
  const card = queue[0];
  const picture = usePicture(card?.target, card?.image, card !== undefined, card?.native);
  const total = cards.length;

  if (!card) {
    const count = (r: Rating) => Object.values(first).filter((v) => v === r).length;
    const parts = [
      count('yes') > 1 ? t('{n} sus', { n: count('yes') }) : count('yes') > 0 ? t('{n} su', { n: count('yes') }) : '',
      count('unsure') > 1 ? t('{n} hésités', { n: count('unsure') }) : count('unsure') > 0 ? t('{n} hésité', { n: count('unsure') }) : '',
      count('no') > 0 ? t('{n} à retravailler', { n: count('no') }) : '',
    ].filter(Boolean);
    const detail = parts.join(', ');
    return (
      <div class="player">
        <main class="player-body review-end pop">
          <h1>{t('Révision terminée')}</h1>
          <p data-testid="review-result">
            {detail
              ? total > 1
                ? t('{n} mots revus : {detail}.', { n: total, detail })
                : t('{n} mot revu : {detail}.', { n: total, detail })
              : total > 1
                ? t('{n} mots revus.', { n: total })
                : t('{n} mot revu.', { n: total })}
          </p>
          <button type="button" class="btn" onClick={onExit}>
            {t('Terminer')}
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
  // A noun's article is picked first, whichever way the word is asked: its gender is learned with it.
  const noun = genderOf(card.target, langs().target);
  const articles = noun ? genderChoices(langs().target) : [];
  const missed = noun !== undefined && article !== null && article !== noun.gender;
  // A word well known is asked from its picture alone, without the learner's own language in between.
  const fromPicture = toSwedish && card.level >= 3 && !shown && !hinted;
  const wordless = fromPicture && picture !== null;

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
    setArticle(null);
    setHinted(false);
  };

  return (
    <div class="player">
      <header class="player-top">
        <button type="button" class="icon-btn" aria-label={t('Quitter la révision')} onClick={onExit}>
          <Icon name="cross" />
        </button>
        <div class="bar" role="progressbar" aria-label={t('Progression')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((finished / total) * 100)}>
          <i style={{ width: `${(finished / total) * 100}%` }} />
        </div>
        <span class="review-count" data-testid="review-count">
          {Math.min(finished + 1, total)} / {total}
        </span>
      </header>
      <main class="player-body review" key={`${card.target}-${queue.length}-${finished}`}>
        {again ? <span class="level-dots">{t('À retravailler')}</span> : <LevelDots level={card.level} />}
        <p class="muted">{toSwedish ? t('Comment dit-on en {langue} ?', { langue: learned() }) : t('Que veut dire ce mot ?')}</p>
        {picture && (toSwedish || shown) && <Shown picture={picture} class="review-pic" />}
        {wordless ? (
          picture && (
            <button type="button" class="link review-hint" onClick={() => setHinted(true)}>
              {t('Voir la traduction')}
            </button>
          )
        ) : (
          <p class="review-word" lang={toSwedish ? langs().native : langs().target}>
            {toSwedish ? front : noun && article === null ? `___ ${noun.noun}` : <Target text={front} />}
          </p>
        )}
        {shown && (
          <p class="review-answer pop" lang={toSwedish ? langs().target : langs().native} data-testid="review-answer">
            {toSwedish ? <Target text={back} /> : back}
          </p>
        )}
        {shown && card.plural && (
          <p class="review-plural" lang={langs().target}>{t('pluriel : {mot}', { mot: card.plural })}</p>
        )}
        {missed && (shown || !toSwedish) && (
          <p class="banner error" role="status">
            {t('L’article n’était pas le bon : ce mot reste à retravailler.')}
          </p>
        )}
      </main>
      <footer class="player-foot">
        {shown ? (
          <div class="review-rate">
            <button type="button" class="btn ghost" onClick={() => answer('no')}>
              {t('Je ne savais pas')}
            </button>
            <button type="button" class="btn amber" onClick={() => answer('unsure')}>
              {t('J’ai hésité')}
            </button>
            <button type="button" class="btn green" disabled={missed} onClick={() => answer('yes')}>
              {t('Je savais')}
            </button>
          </div>
        ) : noun && article === null ? (
          <>
            <p class="small muted">{t('D’abord son article :')}</p>
            <div class="review-rate two">
              {articles.map((choice, i) => (
                <button
                  key={choice}
                  type="button"
                  class="btn ghost"
                  lang={langs().target}
                  onClick={() => {
                    if (sound) unlockSound();
                    setArticle(i);
                    if (!again) onGender?.(i === noun.gender);
                    // Asked for its meaning, the word is first shown whole, with its article.
                    if (toSwedish) setShown(true);
                  }}
                >
                  <span class={`g${i}`}>{choice}</span>
                </button>
              ))}
            </div>
          </>
        ) : (
          <button
            type="button"
            class="btn"
            onClick={() => {
              if (sound) unlockSound();
              setShown(true);
            }}
          >
            {t('Voir la réponse')}
          </button>
        )}
      </footer>
    </div>
  );
}
