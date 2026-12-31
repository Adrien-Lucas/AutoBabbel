import { t } from '../../i18n';
import { langs } from '../../lang/langs';
import type { ComponentType } from 'preact';
import type { NoteExercise, WordPair } from '../../domain/types';
import { Markdown } from '../Markdown';

/** `Board` draws the examples the tutor gave a picture to; it comes with the lesson player. */
export function NoteView({ exercise, Board }: { exercise: NoteExercise; Board?: ComponentType<{ pairs: WordPair[] }> }) {
  const shown = Board ? exercise.examples.filter((e) => e.image) : [];
  const listed = exercise.examples.filter((e) => !shown.includes(e));
  return (
    <article class="note-card">
      <span class="eyebrow muted">{exercise.prompt || t('À retenir')}</span>
      <h2>{exercise.title}</h2>
      <Markdown text={exercise.body} />
      {Board && shown.length > 0 && <Board pairs={shown} />}
      {listed.length > 0 && (
        <ul class="examples">
          {listed.map((e) => (
            <li key={e.target}>
              <b lang={langs().target}>{e.target}</b>
              <span>{e.native}</span>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
