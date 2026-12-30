import { learned, t } from '../../i18n';
import { langs } from '../../lang/langs';
import { useEffect, useRef, useState } from 'preact/hooks';
import { learnerTurns, type Line } from '../../domain/conversation';
import type { ConversationExercise } from '../../domain/types';
import { LetterKeys } from './LetterKeys';
import type { ExerciseProps } from './types';

interface Props extends ExerciseProps<ConversationExercise> {
  /** Asks the tutor for its next line, given the conversation so far. */
  onConverse?: (lines: Line[]) => Promise<string>;
}

/**
 * A written role play: the tutor speaks first, the learner replies a set
 * number of times, and the whole exchange is then sent for correction.
 */
export function ConversationView({ exercise, result, busy, onSubmit, onConverse }: Props) {
  const done = result?.answer.type === 'conversation' ? result.answer.lines : undefined;
  const [lines, setLines] = useState<Line[]>(done ?? [{ who: 'tutor', text: exercise.opening }]);
  const [text, setText] = useState('');
  const [waiting, setWaiting] = useState(false);
  const [failed, setFailed] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const shown = done ?? lines;
  const written = learnerTurns(shown);
  const over = done !== undefined || written >= exercise.turns;

  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'nearest' });
  }, [shown.length, waiting]);

  /** Gets the tutor's line after `said`, then hands the conversation over once the learner has had every turn. */
  const reply = async (said: Line[]) => {
    const last = learnerTurns(said) >= exercise.turns;
    setWaiting(true);
    setFailed(false);
    try {
      const next: Line[] = onConverse ? [...said, { who: 'tutor', text: await onConverse(said) }] : said;
      setLines(next);
      if (last) onSubmit({ type: 'conversation', lines: next });
    } catch {
      // The goodbye is a nicety: without it the conversation is still complete.
      if (last) onSubmit({ type: 'conversation', lines: said });
      else setFailed(true);
    } finally {
      setWaiting(false);
    }
  };

  const send = () => {
    const mine = text.trim();
    if (!mine || waiting || over) return;
    const said: Line[] = [...lines, { who: 'learner', text: mine }];
    setLines(said);
    setText('');
    void reply(said);
  };

  return (
    <div class="exercise">
      <h2 class="prompt">{exercise.prompt}</h2>
      <div class="scenario">
        <p>{exercise.scenario}</p>
        {exercise.goals.length > 0 && (
          <ul>
            {exercise.goals.map((g) => (
              <li key={g}>{g}</li>
            ))}
          </ul>
        )}
      </div>

      <div class="chat" role="log" aria-label={t('Conversation')}>
        {shown.map((line, i) => (
          <div class={`bubble ${line.who}`} key={i}>
            {line.who === 'tutor' && <span class="bubble-who">{exercise.partner}</span>}
            <p lang={langs().target}>{line.text}</p>
          </div>
        ))}
        {waiting && (
          <div class="bubble tutor typing" aria-label={t('Réponse en cours')}>
            <i />
            <i />
            <i />
          </div>
        )}
        <div ref={end} />
      </div>

      {failed && (
        <div class="confirm">
          <p class="banner error" role="alert">
            {t('La réponse n’est pas arrivée. Vérifie ta connexion.')}
          </p>
          <button type="button" class="btn ghost" onClick={() => reply(lines)}>
            {t('Réessayer')}
          </button>
        </div>
      )}

      {!over && !failed && (
        <div class="chat-input">
          <textarea
            ref={field}
            class="text-input area"
            lang={langs().target}
            rows={2}
            placeholder={t('Ta réplique, en {langue}', { langue: learned() })}
            aria-label={t('Ta réplique')}
            autocapitalize="sentences"
            autocomplete="off"
            spellcheck={false}
            value={text}
            disabled={waiting || busy === true}
            onInput={(e) => setText(e.currentTarget.value)}
          />
          <div class="chat-actions">
            <LetterKeys target={field} value={text} onChange={setText} />
            <span class="small muted" data-testid="turns-left">
              {exercise.turns - written > 1 ? t('{n} répliques restantes', { n: exercise.turns - written }) : t('{n} réplique restante', { n: exercise.turns - written })}
            </span>
          </div>
          <button type="button" class="btn" disabled={!text.trim() || waiting} onClick={send}>
            {t('Envoyer')}
          </button>
        </div>
      )}
    </div>
  );
}
