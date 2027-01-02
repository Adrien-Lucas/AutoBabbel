import { t } from '../i18n';
import { langs } from '../lang/langs';
import type { ComponentChildren } from 'preact';
import { useBack } from '../logic/back';
import { useState } from 'preact/hooks';
import type { Revealed } from '../logic/words';
import { Picture } from './Picture';

export interface Picked {
  word: string;
  context: string;
}

const INTERACTIVE = 'button, input, textarea, select, a, label, summary, audio, [role="radio"], [role="button"], .sheet';

const WORD = /[\p{L}\p{M}]+(?:['’-][\p{L}\p{M}]+)*/gu;

/**
 * The word drawn under a point, found by measuring each word of the touched
 * element. Asking the browser for the caret position is not reliable here:
 * where text cannot be selected it answers with the end of the line.
 */
function wordUnder(root: Element, x: number, y: number): { word: string; node: Text } | undefined {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    for (const match of node.data.matchAll(WORD)) {
      range.setStart(node, match.index);
      range.setEnd(node, match.index + match[0].length);
      for (const r of range.getClientRects()) {
        if (x >= r.left - 2 && x <= r.right + 2 && y >= r.top - 2 && y <= r.bottom + 2) return { word: match[0], node };
      }
    }
  }
  return undefined;
}

/**
 * The word under a tap, with the passage around it: a word of the language
 * learned, to see what it means, or a word of an instruction or an explanation,
 * to see how it is said. Only text meant to be read counts: never a button, a
 * field or an answer option.
 */
export function pickWord(target: EventTarget | null, x: number, y: number): Picked | undefined {
  if (!(target instanceof Element) || target.closest(INTERACTIVE)) return undefined;
  // Text in the language learned, and what the teacher wrote in the learner's own: instructions and explanations.
  const zone = target.closest(`[lang="${langs().target}"], .md, .prompt, .explain, .touch`);
  if (!zone) return undefined;
  const hit = wordUnder(target, x, y);
  if (!hit || hit.word.length < 2) return undefined;
  const { word } = hit;
  const block = hit.node.parentElement?.closest('p, li, td, th, blockquote, h2, h3, h4') ?? zone;
  return { word, context: (block.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 300) };
}

interface Props {
  picked: Picked;
  onReveal: (word: string, context: string) => Promise<Revealed>;
  onClose: () => void;
}

/** Asks before showing what a touched word means: seeing it puts the word in the reviews. */
export function WordSheet({ picked, onReveal, onClose }: Props) {
  const [state, setState] = useState<'ask' | 'loading' | 'error'>('ask');
  useBack(true, onClose);
  const [shown, setShown] = useState<Revealed | null>(null);
  const [error, setError] = useState('');

  const reveal = async () => {
    setState('loading');
    try {
      setShown(await onReveal(picked.word, picked.context));
    } catch (e) {
      setError(e instanceof Error && e.name === 'AiError' ? e.message : t('La traduction n’a pas pu être obtenue. Réessaie.'));
      setState('error');
    }
  };

  return (
    <div class="sheet-back" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div class="sheet" role="dialog" aria-label={t('Le mot {mot}', { mot: picked.word })}>
        <p class="sheet-word" lang={langs().target}>
          {shown?.target || picked.word}
        </p>
        {shown ? (
          <>
            {shown.target ? (
              <>
                <Picture word={shown.target} hint={shown.image} native={shown.native} />
                <p class="sheet-meaning" data-testid="word-meaning">
                  {shown.native}
                </p>
                {shown.note && <p class="small">{shown.note}</p>}
                <p class="small muted">{shown.added ? t('Ajouté à tes révisions.') : t('Déjà dans tes révisions.')}</p>
              </>
            ) : (
              <p class="small">{t('Ce n’est pas un mot à apprendre : rien n’a été ajouté.')}</p>
            )}
            <button type="button" class="btn" onClick={onClose}>
              {t('Continuer')}
            </button>
          </>
        ) : (
          <>
            <p class="small">
              {state === 'error' ? error : t('Voir sa traduction ? Le mot sera ajouté à tes révisions.')}
            </p>
            <button type="button" class="btn" disabled={state === 'loading'} aria-busy={state === 'loading'} onClick={reveal}>
              {state === 'loading' ? t('Un instant…') : state === 'error' ? t('Réessayer') : t('Révéler')}
            </button>
            <button type="button" class="link" onClick={onClose}>
              {t('Annuler')}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Makes the Swedish text inside it touchable: a tap on a word offers to reveal
 * it. Without `onReveal` it is a plain container.
 */
export function Touchable({ onReveal, class: cls, children }: { onReveal?: (word: string, context: string) => Promise<Revealed>; class?: string; children: ComponentChildren }) {
  const [picked, setPicked] = useState<Picked | null>(null);
  return (
    <div
      class={cls}
      onClick={
        onReveal
          ? (e) => {
              const word = pickWord(e.target, e.clientX, e.clientY);
              if (word) setPicked(word);
            }
          : undefined
      }
    >
      {children}
      {picked && onReveal && <WordSheet key={`${picked.word}|${picked.context}`} picked={picked} onReveal={onReveal} onClose={() => setPicked(null)} />}
    </div>
  );
}
