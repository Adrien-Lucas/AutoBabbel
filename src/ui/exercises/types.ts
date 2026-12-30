import type { Answer, ExerciseResult } from '../../domain/types';

export interface ExerciseProps<E> {
  exercise: E;
  /** Present once the exercise is graded: the view is then read-only. */
  result?: ExerciseResult;
  /** The answer is being graded by the AI: input is frozen meanwhile. */
  busy?: boolean;
  /** Reports the answer being composed, or `null` while it is incomplete. */
  /** A first attempt that was wrong, when the exercise allows a second one. */
  retry?: Answer;
  onDraft: (answer: Answer | null) => void;
  /** Submits an answer without going through the Check button. */
  onSubmit: (answer: Answer) => void;
}
