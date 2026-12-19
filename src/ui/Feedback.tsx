import { describeExpected, describeGiven } from '../domain/describe';
import type { ExerciseResult, GradedExercise } from '../domain/types';
import { Icon } from './Icon';

const TITLES = {
  correct: 'Bravo !',
  accent: 'Presque !',
  wrong: 'Pas tout à fait',
} as const;

/** Verdict, correction and rule shown once an exercise is graded. */
export function Feedback({ exercise, result }: { exercise: GradedExercise; result: ExerciseResult }) {
  const { verdict } = result.evaluation;
  return (
    <div class="feedback" role="status" data-verdict={verdict}>
      <h3>
        <Icon name={verdict === 'correct' ? 'check' : 'cross'} />
        {TITLES[verdict]}
      </h3>
      {verdict === 'accent' && <p>Attention aux accents : å, ä et ö comptent.</p>}
      {verdict !== 'correct' &&
        (exercise.type === 'matching' ? (
          <p>
            Tu as hésité sur : <span class="answer">{describeGiven(exercise, result.answer)}</span>
          </p>
        ) : (
          <p>
            Bonne réponse : <span class="answer" lang="sv">{describeExpected(exercise)}</span>
          </p>
        ))}
      {exercise.explanation && <p>{exercise.explanation}</p>}
    </div>
  );
}
