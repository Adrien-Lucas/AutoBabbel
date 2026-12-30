import { currentStreak, NO_STREAK, type Schedule } from '../domain/streak';
import { langName, t } from '../i18n';
import type { Lang } from '../lang/langs';
import { useBack } from '../logic/back';
import type { LanguageOverview } from '../storage/repo';
import { Icon } from './Icon';

export const FLAGS: Record<Lang, string> = { sv: '🇸🇪', en: '🇬🇧', fr: '🇫🇷' };

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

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

interface Props {
  current: Lang;
  overview: LanguageOverview[];
  today: string;
  schedule: Schedule;
  /** False while a lesson is being written: the language cannot change under it. */
  canSwitch: boolean;
  onPick: (lang: Lang) => void;
  onClose: () => void;
}

/** Where the learner stands in each language, to choose which one to work on. */
export function LanguagePicker({ current, overview, today, schedule, canSwitch, onPick, onClose }: Props) {
  useBack(true, onClose);
  return (
    <div class="sheet-back" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div class="sheet" role="dialog" aria-label={t('Langue apprise')}>
        <p class="sheet-word">{t('Quelle langue aujourd’hui ?')}</p>
        <p class="small muted">{t('Chaque langue garde ses leçons, son niveau, ses mots et sa série.')}</p>
        <ul class="lang-list">
          {overview.map((o) => {
            const streak = currentStreak(o.summary.streak ?? NO_STREAK, today, schedule);
            const lessons = o.summary.lessonsCompleted;
            return (
              <li key={o.lang}>
                <button
                  type="button"
                  class={`lang-row ${o.lang === current ? 'current' : ''}`}
                  aria-pressed={o.lang === current}
                  disabled={!canSwitch && o.lang !== current}
                  onClick={() => (o.lang === current ? onClose() : onPick(o.lang))}
                >
                  <span class="flag" aria-hidden="true">
                    {FLAGS[o.lang]}
                  </span>
                  <span class="lang-what">
                    <b>{capital(langName(o.lang))}</b>
                    <span class="muted small" data-testid={`lang-progress-${o.lang}`}>
                      {o.started
                        ? [
                            t('Niveau {niveau}', { niveau: o.level }),
                            lessons === 1 ? t('1 leçon') : t('{n} leçons', { n: lessons }),
                            o.words === 1 ? t('1 mot') : t('{n} mots', { n: o.words }),
                          ].join(' · ')
                        : t('Pas encore commencé')}
                    </span>
                  </span>
                  {streak > 0 && (
                    <span class="lang-streak" data-testid={`lang-streak-${o.lang}`} aria-label={streak === 1 ? t('Série de 1 jour') : t('Série de {n} jours', { n: streak })}>
                      <Icon name="flame" size={18} />
                      {streak}
                    </span>
                  )}
                  {o.lang === current && <Icon name="check" size={20} />}
                </button>
              </li>
            );
          })}
        </ul>
        {!canSwitch && <p class="small muted">{t('Une leçon est en cours d’écriture : attends qu’elle soit prête pour changer de langue.')}</p>}
        <button type="button" class="btn ghost" onClick={onClose}>
          {t('Fermer')}
        </button>
      </div>
    </div>
  );
}
