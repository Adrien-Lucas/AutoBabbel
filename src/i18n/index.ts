import { langs, type Lang } from '../lang/langs';

/**
 * The app's texts. French is written in the code and is its own key; the
 * other languages translate each French text, in dictionaries fetched only
 * when needed. A text missing from a dictionary shows in French.
 */
type Dict = Record<string, string>;

const dicts: Partial<Record<Lang, Dict>> = {};

/** Fetches the texts of a language. French needs nothing. */
export async function loadTexts(lang: Lang): Promise<void> {
  if (lang === 'fr' || dicts[lang]) return;
  dicts[lang] = lang === 'en' ? (await import('./en')).default : (await import('./sv')).default;
}

/** For tests and tools: sets the texts of a language directly. */
export function setTexts(lang: Lang, dict: Dict): void {
  dicts[lang] = dict;
}

/**
 * The text in the app's language. `{name}` marks are replaced by the values
 * given: `t('Série de {n} jours', { n: 3 })`.
 */
export function t(text: string, values?: Record<string, string | number>): string {
  const lang = langs().native;
  const found = lang === 'fr' ? text : (dicts[lang]?.[text] ?? text);
  return values ? found.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole)) : found;
}

const NAMES: Record<Lang, Record<Lang, string>> = {
  fr: { sv: 'suédois', en: 'anglais', fr: 'français' },
  en: { sv: 'Swedish', en: 'English', fr: 'French' },
  sv: { sv: 'svenska', en: 'engelska', fr: 'franska' },
};

/** The name of a language in the app's language, as it reads inside a sentence: « suédois », « Swedish », « svenska ». */
export const langName = (lang: Lang): string => NAMES[langs().native][lang];

/** The name of a language in that language itself, for a list of languages to choose from. */
export const OWN_NAME: Record<Lang, string> = { sv: 'Svenska', en: 'English', fr: 'Français' };

/** The name of the language being learned, in the app's language. */
export const learned = (): string => langName(langs().target);
/** The name of the app's own language, in itself. */
export const own = (): string => langName(langs().native);

const LOCALES: Record<Lang, string> = { fr: 'fr-FR', en: 'en-GB', sv: 'sv-SE' };

/** The locale dates and numbers are written in. */
export const locale = (): string => LOCALES[langs().native];

/**
 * A language name after « de » in French (« de suédois », « d’anglais »); the plain name in the other
 * app languages. For texts like t('Ta leçon {deLangue}', { deLangue: ofLearned() }).
 */
export function ofLang(lang: Lang): string {
  const name = langName(lang);
  if (langs().native !== 'fr') return name;
  return /^[aeiouyh]/i.test(name) ? `d’${name}` : `de ${name}`;
}
export const ofLearned = (): string => ofLang(langs().target);
