/**
 * The languages the app knows: each can be learned, and each can be the
 * language of the app itself, in which the tutor explains.
 */
export const LANGS = ['sv', 'en', 'fr'] as const;
export type Lang = (typeof LANGS)[number];

export const isLang = (value: unknown): value is Lang => LANGS.includes(value as Lang);

/** What a lesson is written between: the language learned and the learner's own. */
export interface Langs {
  target: Lang;
  native: Lang;
}

export const DEFAULT_LANGS: Langs = { target: 'sv', native: 'fr' };

let current: Langs = DEFAULT_LANGS;

/** The pair in use. Set once the settings are read, and again when the learner switches. */
export const langs = (): Langs => current;

export function setLangs(next: Langs): void {
  current = next;
}

/** The first language that can be learned from this one: any but itself. */
export const firstOther = (native: Lang): Lang => LANGS.find((l) => l !== native) ?? 'sv';

/** The languages on offer to someone whose own language is this one. */
export const learnable = (native: Lang): Lang[] => LANGS.filter((l) => l !== native);
