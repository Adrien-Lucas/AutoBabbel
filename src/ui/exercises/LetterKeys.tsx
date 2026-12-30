import { t } from '../../i18n';
import { target as target_ } from '../../lang/packs';
import type { RefObject } from 'preact';


interface Props {
  target: RefObject<HTMLInputElement | HTMLTextAreaElement | null>;
  value: string;
  onChange: (value: string) => void;
}

/** Keys for the letters of the language learned that a foreign keyboard lacks. They insert at the cursor. */
export function LetterKeys({ target, value, onChange }: Props) {
  const letters = target_().letters;
  // Kept even when empty: the row is one side of a two-column footer.
  if (letters.length === 0) return <span />;
  return (
    <div class="keys" aria-label={t('Lettres spéciales')}>
      {letters.map((letter) => (
        <button
          key={letter}
          type="button"
          class="key"
          aria-label={t('Insérer {lettre}', { lettre: letter })}
          // Keep the focus (and the phone keyboard) on the field.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            const el = target.current;
            if (!el) return onChange(value + letter);
            // Edit the field itself so the cursor lands right after the letter at once.
            el.setRangeText(letter, el.selectionStart ?? value.length, el.selectionEnd ?? value.length, 'end');
            el.focus();
            onChange(el.value);
          }}
        >
          {letter}
        </button>
      ))}
    </div>
  );
}
