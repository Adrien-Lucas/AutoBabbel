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
            const start = el?.selectionStart ?? value.length;
            const end = el?.selectionEnd ?? value.length;
            onChange(value.slice(0, start) + letter + value.slice(end));
            requestAnimationFrame(() => {
              el?.focus();
              el?.setSelectionRange(start + 1, start + 1);
            });
          }}
        >
          {letter}
        </button>
      ))}
    </div>
  );
}
