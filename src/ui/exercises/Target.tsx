import { genderOf } from '../../domain/gender';
import { langs } from '../../lang/langs';

/** A word of the language learned; a noun's article takes the colour of its gender. */
export function Target({ text }: { text: string }) {
  const g = genderOf(text, langs().target);
  if (!g) return <>{text}</>;
  const cut = text.trimStart().indexOf(' ');
  return (
    <>
      <span class={`g${g.gender}`}>{text.trimStart().slice(0, cut)}</span>
      {text.trimStart().slice(cut)}
    </>
  );
}
