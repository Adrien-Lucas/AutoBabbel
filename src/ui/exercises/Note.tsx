import type { NoteExercise } from '../../domain/types';

export function NoteView({ exercise }: { exercise: NoteExercise }) {
  return (
    <article class="note-card">
      <span class="eyebrow muted">{exercise.prompt || 'À retenir'}</span>
      <h2>{exercise.title}</h2>
      <p>{exercise.body}</p>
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
