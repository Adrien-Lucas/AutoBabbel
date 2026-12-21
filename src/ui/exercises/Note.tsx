import type { NoteExercise } from '../../domain/types';
import { Markdown } from '../Markdown';

export function NoteView({ exercise }: { exercise: NoteExercise }) {
  return (
    <article class="note-card">
      <span class="eyebrow muted">{exercise.prompt || 'À retenir'}</span>
      <h2>{exercise.title}</h2>
      <Markdown text={exercise.body} />
      {exercise.examples.length > 0 && (
        <ul class="examples">
          {exercise.examples.map((e) => (
            <li key={e.sv}>
              <b lang="sv">{e.sv}</b>
              <span>{e.fr}</span>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
