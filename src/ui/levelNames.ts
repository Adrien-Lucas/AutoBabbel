import type { Sub, Trend } from '../domain/levels';
import { t } from '../i18n';

/** A sub-level's name, in the app's language. */
export function subName(sub: Sub): string {
  switch (sub) {
    case 'reading':
      return t('Compréhension écrite');
    case 'listening':
      return t('Compréhension orale');
    case 'rules':
      return t('Maîtrise des règles');
    case 'writing':
      return t('Expression écrite');
  }
}

export function trendName(trend: Trend): string {
  switch (trend) {
    case 'strong_up':
      return t('↗ forte hausse');
    case 'up':
      return t('↗ légère hausse');
    case 'flat':
      return t('→ stable');
    case 'down':
      return t('↘ en baisse');
  }
}
