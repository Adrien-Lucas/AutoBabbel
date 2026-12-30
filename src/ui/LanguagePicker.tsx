import { langName, t } from '../i18n';
import type { Lang } from '../lang/langs';

export const FLAGS: Record<Lang, string> = { sv: '🇸🇪', en: '🇬🇧', fr: '🇫🇷' };

/** The bubble in the corner of the home screen: the language being learned, and the way to change it. */
export function LanguageBubble({ lang, onOpen }: { lang: Lang; onOpen: () => void }) {
  return (
    <button type="button" class="lang-bubble" onClick={onOpen} aria-label={t('Langue apprise : {langue}. Changer', { langue: langName(lang) })}>
      <span class="flag" aria-hidden="true">
        {FLAGS[lang]}
      </span>
      <b>{lang.toUpperCase()}</b>
      <svg width="12" height="18" viewBox="0 0 12 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M2.500 6.500L6 3l3.500 3.500M2.500 11.500L6 15l3.500-3.500" />
      </svg>
    </button>
  );
}
