import { useEffect, useState } from 'preact/hooks';
import type { ImageHint, MatchingExercise, MultipleChoiceExercise, WordPair } from '../../domain/types';
import { t } from '../../i18n';
import { langs } from '../../lang/langs';
import type { Picture as Found } from '../../logic/images';
import { pictures, place, Shown } from '../Picture';
import { MatchingView } from './Matching';
import { MultipleChoiceView } from './MultipleChoice';
import { Target } from './Target';
import type { ExerciseProps } from './types';
import './pictures.css';

/** Looks several pictures up at once: `undefined` while waiting, then one entry per request. */
function usePictures(wanted: { word?: string; hint?: ImageHint; native?: string }[]): (Found | null)[] | undefined {
  const [found, setFound] = useState<(Found | null)[] | undefined>(undefined);
  const key = wanted.map((w) => `${w.word ?? ''}|${w.hint?.wiki ?? ''}|${w.hint?.picto ?? ''}|${w.native ?? ''}`).join('\n');
  useEffect(() => {
    let current = true;
    setFound(undefined);
    if (!pictures.on) {
      setFound(wanted.map(() => null));
      return;
    }
    // A picture that takes too long is done without.
    const late = setTimeout(() => current && setFound((now) => now ?? wanted.map(() => null)), 6000);
    void import('../../logic/images')
      .then((m) => Promise.all(wanted.map((w) => m.findPicture({ ...w, ...place() }))))
      .catch(() => wanted.map(() => null))
      .then((all) => current && setFound(all));
    return () => {
      current = false;
      clearTimeout(late);
    };
  }, [key]);
  return found;
}

/**
 * A multiple choice whose options are pictures. If one picture is missing,
 * the question is asked with its written options instead.
 */
export function PictureChoiceView(props: ExerciseProps<MultipleChoiceExercise>) {
  const { exercise, result, onDraft } = props;
  const found = usePictures((exercise.pictures ?? []).map((hint) => ({ hint })));
  const given = result?.answer.type === 'multiple_choice' ? result.answer.choice : null;
  const [choice, setChoice] = useState<number | null>(given);
  const locked = result !== undefined;
  /** A picture that was found but would not load. */
  const [broken, setBroken] = useState(false);

  if (!found) return <h2 class="prompt">{exercise.prompt}</h2>;
  if (broken || found.some((p) => !p)) return <MultipleChoiceView {...props} />;
  return (
    <>
      <h2 class="prompt">{exercise.prompt}</h2>
      {exercise.question && <div class="question" lang={langs().target}>{exercise.question}</div>}
      <div class="pic-choices" role="radiogroup" aria-label={exercise.prompt}>
        {exercise.options.map((option, i) => {
          const state = !locked ? '' : i === exercise.answer ? 'right' : i === choice ? 'bad' : '';
          return (
            <button
              key={option}
              type="button"
              role="radio"
              class={`pic-choice ${state}`}
              aria-label={locked ? option : t('Image {n}', { n: i + 1 })}
              aria-checked={choice === i}
              disabled={locked}
              onClick={() => {
                if (locked) return;
                setChoice(i);
                onDraft({ type: 'multiple_choice', choice: i });
              }}
            >
              <Shown picture={found[i]!} credit={false} onBroken={() => setBroken(true)} />
              {locked && <b>{option}</b>}
            </button>
          );
        })}
      </div>
      {locked && <p class="small muted">{[...new Set(found.map((p) => p!.credit))].join(' — ')}</p>}
    </>
  );
}

/** Words with their pictures, side by side. A word without a picture keeps its place. */
export function WordBoard({ pairs, blind = false }: { pairs: WordPair[]; blind?: boolean }) {
  const found = usePictures(pairs.map((p) => (p.image || blind ? { word: p.target, hint: p.image, native: p.native } : {})));
  return (
    <ul class="word-board">
      {pairs.map((pair, i) => {
        const picture = found?.[i];
        return (
          <li key={pair.target} class={picture ? '' : 'plain'}>
            {picture && <Shown picture={picture} credit={false} />}
            <b lang={langs().target}>
              <Target text={pair.target} />
            </b>
            <span>{pair.native}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** Matching pairs, each translation with the picture of its word when there is one. */
export function PictureMatchingView(props: ExerciseProps<MatchingExercise>) {
  const found = usePictures(props.exercise.pairs.map((p) => ({ word: p.target, hint: p.image, native: p.native })));
  return <MatchingView {...props} thumbs={found} />;
}
