import { t } from '../i18n';
/** A review offered right after a lesson, when words are waiting. */
export interface ReviewOffer {
  count: number;
  start: () => void;
}

/** What the button that starts the offered review says. */
export function reviewLabel(count: number): string {
  return count > 1 ? t('Réviser {n} mots', { n: count }) : t('Réviser 1 mot');
}
