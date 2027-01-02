import { useMemo, useState } from 'preact/hooks';
import { shuffledIndices } from '../../domain/shuffle';
import type { MatchingExercise } from '../../domain/types';
import type { Picture } from '../../logic/images';
import { Shown } from '../Picture';
import type { ExerciseProps } from './types';

type Side = 'target' | 'native';

/** `thumbs`: the picture of each pair, shown beside its translation. */
export function MatchingView({ exercise, result, onSubmit, thumbs }: ExerciseProps<MatchingExercise> & { thumbs?: (Picture | null)[] }) {
  const count = exercise.pairs.length;
  const left = useMemo(() => shuffledIndices(count, `${exercise.id}:target`), [exercise]);
  const right = useMemo(() => shuffledIndices(count, `${exercise.id}:native`), [exercise]);

  const locked = result !== undefined;
  const [matched, setMatched] = useState<number[]>(() => (locked ? left : []));
  const [selected, setSelected] = useState<{ side: Side; index: number } | null>(null);
  const [mistakes, setMistakes] = useState<[number, number][]>([]);
  const [shake, setShake] = useState<[number, number] | null>(null);

  const tap = (side: Side, index: number) => {
    if (locked || matched.includes(index)) return;
    if (!selected || selected.side === side) {
      setSelected({ side, index });
      setShake(null);
      return;
    }
    const target = side === 'target' ? index : selected.index;
    const native = side === 'native' ? index : selected.index;
    setSelected(null);
    if (target === native) {
      const next = [...matched, target];
      setMatched(next);
      setShake(null);
      if (next.length === count) onSubmit({ type: 'matching', mistakes });
    } else {
      setMistakes([...mistakes, [target, native]]);
      setShake([target, native]);
    }
  };

  const cell = (side: Side, index: number) => {
    const isMatched = matched.includes(index);
    const isSelected = selected?.side === side && selected.index === index;
    const isShaking = shake !== null && shake[side === 'target' ? 0 : 1] === index;
    return (
      <button
        key={`${side}${index}`}
        type="button"
        class={`choice ${isMatched ? 'matched' : ''} ${isShaking ? 'shake' : ''}`}
        lang={side === 'target' ? 'target' : undefined}
        aria-pressed={isSelected}
        disabled={locked || isMatched}
        data-side={side}
        onClick={() => tap(side, index)}
      >
        {side === 'native' && thumbs?.[index] && <Shown picture={thumbs[index]} credit={false} />}
        {exercise.pairs[index]![side]}
      </button>
    );
  };

  return (
    <>
      <h2 class="prompt">{exercise.prompt}</h2>
      <div class="match">
        {left.map((target, row) => [cell('target', target), cell('native', right[row]!)])}
      </div>
    </>
  );
}
