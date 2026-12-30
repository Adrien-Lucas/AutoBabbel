import { langs, type Lang } from './langs';

/**
 * What the app needs to know about a language to teach it. The texts are in
 * French because they are fragments of the instructions given to the AI,
 * which are written in French whatever the learner's own language.
 */
export interface Pack {
  code: Lang;
  /** « suédois » */
  name: string;
  /** Someone whose own language it is: « un francophone ». */
  speaker: string;
  /** The variety taught. */
  variety: string;
  /** Where it is spoken, as a subject for rewards: « la Suède ». */
  place: string;
  culture: string;
  /** Letters a foreign keyboard lacks, offered as keys under text fields. */
  letters: string[];
  /** How a word is written down to be learned. */
  dictionary: string;
  /** Article or particle a stored word may start with: « en bok », « to go ». */
  particle: RegExp;
  /** Labels of the error notebook, as examples for the AI. */
  weakExamples: string;
  /** Heading of the word list that ends a milestone reading. */
  wordsHeading: string;
  /** Sites a milestone reading may point to, besides YouTube, Wikipedia and a web search. */
  sites: { id: string; label: string; search: string }[];
  /** The news bulletin lessons may work on, when there is one. */
  news?: { program: string; describe: string };
  /** True when recordings of sentences exist for listening exercises. */
  clips: boolean;
}

export const PACKS: Record<Lang, Pack> = {
  sv: {
    code: 'sv',
    name: 'suédois',
    speaker: 'un suédophone',
    variety: 'le suédois standard actuel',
    place: 'la Suède',
    culture: 'culture suédoise',
    letters: ['å', 'ä', 'ö'],
    dictionary: 'nom au singulier indéfini avec son article ("en bok", "ett hus"), verbe à l\'infinitif avec "att" ("att gå"), adjectif à la forme de base',
    particle: /^(en|ett|att)\s+/i,
    weakExamples: '"articles en / ett", "ordre des mots V2"',
    wordsHeading: 'Ord att minnas',
    sites: [
      { id: 'svtplay', label: 'SVT Play', search: 'https://www.svtplay.se/sok?q=' },
      { id: 'radio', label: 'Sveriges Radio', search: 'https://sverigesradio.se/sok?query=' },
    ],
    news: {
      program: 'Klartext',
      describe: '« Klartext » de Sveriges Radio (cinq minutes d\'actualité en suédois simple, dit posément)',
    },
    clips: true,
  },
  en: {
    code: 'en',
    name: 'anglais',
    speaker: 'un anglophone',
    variety: "l'anglais standard actuel (orthographes britannique et américaine acceptées, sans les mélanger dans un même texte)",
    place: 'les pays anglophones',
    culture: 'cultures du monde anglophone',
    letters: [],
    dictionary: 'nom au singulier sans article ("book"), verbe à l\'infinitif avec "to" ("to go"), adjectif à la forme de base',
    particle: /^(to|a|an|the)\s+/i,
    weakExamples: '"present perfect / prétérit", "prépositions in / on / at"',
    wordsHeading: 'Words to remember',
    sites: [{ id: 'bbc', label: 'BBC', search: 'https://www.bbc.co.uk/search?q=' }],
    news: {
      program: 'Simple English News Daily',
      describe:
        '« NPR News Now » (cinq minutes d\'actualité américaine, anglais américain à vitesse normale, exigeant : à réserver à un élève qui peut suivre un débit naturel) et « Simple English News Daily » (sept minutes d\'actualité mondiale en anglais simple, dit posément) ; program dit lequel',
    },
    clips: true,
  },
  fr: {
    code: 'fr',
    name: 'français',
    speaker: 'un francophone',
    variety: 'le français standard actuel',
    place: 'la France et le monde francophone',
    culture: 'cultures francophones',
    letters: ['é', 'è', 'ê', 'à', 'ù', 'ç', 'â', 'î', 'ô', 'û', 'œ'],
    dictionary: 'nom au singulier avec son article indéfini ("un livre", "une maison"), verbe à l\'infinitif ("aller"), adjectif au masculin singulier',
    particle: /^(un|une|des|le|la|les|l['’]|se|s['’])\s*/i,
    weakExamples: '"accord du participe passé", "genre des noms"',
    wordsHeading: 'Mots à retenir',
    sites: [{ id: 'arte', label: 'Arte', search: 'https://www.arte.tv/fr/search/?q=' }],
    news: {
      program: 'Journal en français facile',
      describe: '« Journal en français facile » de RFI (dix minutes d\'actualité en français simple, dit posément)',
    },
    clips: true,
  },
};

/** The language being learned. */
export const target = (): Pack => PACKS[langs().target];
/** The learner's own language, in which everything is explained. */
export const native = (): Pack => PACKS[langs().native];

const vowel = (name: string) => /^[aeiouyhàâéèêîôû]/i.test(name);
/** « de suédois », « d'anglais ». */
export const of = (pack: Pack): string => (vowel(pack.name) ? `d'${pack.name}` : `de ${pack.name}`);
/** « le suédois », « l'anglais ». */
export const the = (pack: Pack): string => (vowel(pack.name) ? `l'${pack.name}` : `le ${pack.name}`);
