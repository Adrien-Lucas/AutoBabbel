import { DEMO_LESSONS } from '../ai/demo-lessons';
import { grade } from '../domain/grading';
import type { Answer, Exercise, ExerciseResult, GradedExercise } from '../domain/types';
import { parseLesson } from '../domain/validate';
import { ExerciseView } from './exercises/ExerciseView';
import { Feedback } from './Feedback';

const noop = () => {};

const lesson = parseLesson(structuredClone(DEMO_LESSONS[0]), { day: '2026-01-05', level: 'A1' }).lesson;
const pick = <T extends Exercise['type']>(type: T, nth = 0) =>
  lesson.exercises.filter((e) => e.type === type)[nth] as Extract<Exercise, { type: T }>;

function result(exercise: GradedExercise, answer: Answer): ExerciseResult {
  return { answer, evaluation: grade(exercise, answer) };
}

function Case({ title, exercise, answer }: { title: string; exercise: Exercise; answer?: Answer }) {
  const res = answer && exercise.type !== 'note' ? result(exercise, answer) : undefined;
  return (
    <section data-case={title}>
      <h4>{title}</h4>
      <ExerciseView exercise={exercise} result={res} onDraft={noop} onSubmit={noop} />
      {res && exercise.type !== 'note' && (
        <div class={`player-foot ${res.evaluation.verdict}`}>
          <Feedback exercise={exercise} result={res} />
        </div>
      )}
    </section>
  );
}

/** Every exercise type in its main states, for visual review. Open with `#gallery`. */
export function Gallery() {
  const mc = pick('multiple_choice');
  const typed = pick('fill_blank', 1);
  const chips = pick('fill_blank', 0);
  const order = pick('word_order');
  const match = pick('matching');
  return (
    <div class="gallery">
      <Case title="note" exercise={pick('note', 1)} />
      <Case title="multiple choice" exercise={mc} />
      <Case title="multiple choice, correct" exercise={mc} answer={{ type: 'multiple_choice', choice: 0 }} />
      <Case title="multiple choice, wrong" exercise={pick('multiple_choice', 1)} answer={{ type: 'multiple_choice', choice: 2 }} />
      <Case title="fill blank, options" exercise={chips} />
      <Case title="fill blank, options, wrong" exercise={chips} answer={{ type: 'fill_blank', text: 'kommer' }} />
      <Case title="fill blank, typed" exercise={typed} />
      <Case title="fill blank, accent" exercise={typed} answer={{ type: 'fill_blank', text: 'fran' }} />
      <Case title="fill blank, correct" exercise={typed} answer={{ type: 'fill_blank', text: 'från' }} />
      <Case title="word order" exercise={order} />
      <Case title="word order, correct" exercise={order} answer={{ type: 'word_order', words: order.words }} />
      <Case title="word order, wrong" exercise={order} answer={{ type: 'word_order', words: ['Jag', 'heter', 'från'] }} />
      <Case title="matching" exercise={match} />
      <Case title="matching, with mistakes" exercise={match} answer={{ type: 'matching', mistakes: [[0, 1]] }} />
    </div>
  );
}
