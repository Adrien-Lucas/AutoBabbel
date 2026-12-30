import { t } from '../i18n';
import { langs } from '../lang/langs';

/**
 * Where the recordings come from: FLEURS (Google, CC BY 4.0) for every language, and for Swedish also
 * NST (Nordic Language Technology, published by Språkbanken, CC0).
 */
export const audioCredit = (): string =>
  langs().target === 'sv'
    ? t('Enregistrements : corpus FLEURS (Google), licence CC BY 4.0, et corpus NST (Språkbanken), domaine public.')
    : t('Enregistrements : corpus FLEURS (Google), licence CC BY 4.0, et Tatoeba (tatoeba.org) : {auteurs}.', { auteurs: TATOEBA[langs().target] ?? '' });

/** The people who recorded the Tatoeba sentences used, with the licence each chose. */
const TATOEBA: Partial<Record<string, string>> = {
  fr: 'vlecomte (CC BY-SA 4.0), Adrien_FR, Aiji, Phoenix, sacredceltic (CC BY-NC 4.0)',
  en: 'amychang, ASV, cajunesque, JK_Summerlin, NurseMeeks, rul, Them (CC BY 4.0); BE, cblanken, Delian, Gosum, pencil, RB, rdgscratch, rhys_mcg, samir_t, Susan1430 (CC BY-NC 4.0); Auride (CC BY-SA 4.0)',
};
