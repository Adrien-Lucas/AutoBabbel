import { useMemo, useState } from 'preact/hooks';
import { shuffledIndices } from '../../domain/shuffle';
import type { MatchingExercise } from '../../domain/types';
import type { ExerciseProps } from './types';

type Side = 'sv' | 'fr';

export function MatchingView({ exercise, result, onSubmit }: ExerciseProps<MatchingExercise>) {
  const count = exercise.pairs.length;
  const left = useMemo(() => shuffledIndices(count, `${exercise.id}:sv`), [exercise]);
  const right = useMemo(() => shuffledIndices(count, `${exercise.id}:fr`), [exercise]);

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
    const sv = side === 'sv' ? index : selected.index;
    const fr = side === 'fr' ? index : selected.index;
    setSelected(null);
    if (sv === fr) {
      const next = [...matched, sv];
      setMatched(next);
      setShake(null);
      if (next.length === count) onSubmit({ type: 'matching', mistakes });
    } else {
      setMistakes([...mistakes, [sv, fr]]);
      setShake([sv, fr]);
    }
  };

  const cell = (side: Side, index: number) => {
    const isMatched = matched.includes(index);
    const isSelected = selected?.side === side && selected.index === index;
    const isShaking = shake !== null && shake[side === 'sv' ? 0 : 1] === index;
    return (
      <button
        key={`${side}${index}`}
        type="button"
        class={`choice ${isMatched ? 'matched' : ''} ${isShaking ? 'shake' : ''}`}
        lang={side === 'sv' ? 'sv' : undefined}
        aria-pressed={isSelected}
        disabled={locked || isMatched}
        data-side={side}
        onClick={() => tap(side, index)}
      >
        {exercise.pairs[index]![side]}
      </button>
    );
  };

  return (
    <>
      <h2 class="prompt">{exercise.prompt}</h2>
      <div class="match">
        {left.map((sv, row) => [cell('sv', sv), cell('fr', right[row]!)])}
      </div>
    </>
  );
}
