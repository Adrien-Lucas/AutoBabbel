import { formatDay } from '../../domain/day';
import type { Recall as Recalled } from '../../domain/repairs';
import { t } from '../../i18n';
import { langs } from '../../lang/langs';
import './recall.css';

/** Before a mistake is brought back: what was answered then, what it should have been, and why. */
export function Recall({ recall }: { recall: Recalled }) {
  if (!recall.given && !recall.expected && !recall.rule) return null;
  return (
    <aside class="recall" data-testid="recall">
      <b>{t('Rappel avant de répondre')}</b>
      {recall.given && (
        <p>
          {t('Le {jour}, tu avais répondu :', { jour: formatDay(recall.day) })} <s lang={langs().target}>{recall.given}</s>
        </p>
      )}
      {recall.expected && (
        <p>
          {t('Il fallait :')} <strong lang={langs().target}>{recall.expected}</strong>
        </p>
      )}
      {recall.rule && <p class="rule">{recall.rule}</p>}
    </aside>
  );
}
