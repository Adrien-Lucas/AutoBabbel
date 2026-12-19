import type { RefObject } from 'preact';

const LETTERS = ['å', 'ä', 'ö'];

interface Props {
  target: RefObject<HTMLInputElement | HTMLTextAreaElement | null>;
  value: string;
  onChange: (value: string) => void;
}

/** Keys for the letters a French keyboard lacks. They insert at the cursor. */
export function SwedishKeys({ target, value, onChange }: Props) {
  return (
    <div class="keys" aria-label="Lettres suédoises">
      {LETTERS.map((letter) => (
        <button
          key={letter}
          type="button"
          class="key"
          aria-label={`Insérer ${letter}`}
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
