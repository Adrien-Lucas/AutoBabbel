import type { WordInput } from '../domain/word';
import { native, target } from '../lang/packs';

const T = () => target().name;
const N = () => native().name;

/** How a word that is not a thing gets a picture all the same. */
const STAND_IN = `Presque tout se montre. Pour un adjectif, un verbe abstrait ou une notion, donne une scène ou un objet concret qui l'évoque aussitôt, comme le ferait un imagier : « smal » (étroit) : wiki « Alley », picto « narrow » ; « brant » (raide) : « Cliff », « steep slope » ; « tillgänglig » (accessible) : « Wheelchair ramp », « accessible » ; « en försening » (un retard) : « Flight cancellation and delay », « late » ; « ett beslut » (une décision) : « Gavel », « decide ». Ne laisse les deux chaînes vides que pour un mot purement grammatical (article, pronom, préposition, conjonction) ou quand toute image induirait en erreur.`;

export const WORD_SCHEMA = {
  type: 'object',
  properties: {
    target: { type: 'string' },
    native: { type: 'string' },
    note: { type: 'string' },
    wiki: { type: 'string' },
    picto: { type: 'string' },
  },
  required: ['target', 'native', 'note', 'wiki', 'picto'],
  additionalProperties: false,
} as const;

export function wordPrompt(input: WordInput): string {
  return `Pendant sa leçon, l'élève (niveau ${input.level}) a touché un mot. S'il est en ${T()}, il veut en voir le sens ; s'il est en ${N()} (dans une consigne ou une explication), il veut savoir comment on le dit en ${T()}. Le mot ira dans sa liste de vocabulaire à réviser.

${JSON.stringify(input, null, 2)}

Réponds avec :
- target : le mot en ${T()} sous sa forme de dictionnaire, telle qu'on l'apprend : ${target().dictionary}. Pour un mot touché en ${N()}, c'est son équivalent en ${T()} le plus courant dans le sens qu'il a dans ce contexte. Si le mot fait partie d'une expression figée ou d'un verbe à particule dans ce contexte, donne l'expression entière. Si le mot n'a pas à être appris (nom propre, chiffre, mot-outil sans équivalent comme un article ou une préposition seule), mets une chaîne vide.
- native : sa traduction en ${N()} dans ce contexte, courte (un à quatre mots, deux sens séparés par une virgule au plus) ; pour un mot touché en ${N()}, ce mot lui-même sous sa forme de dictionnaire.
- note : une précision brève en ${N()} quand la forme rencontrée diffère de la forme de dictionnaire (un temps, un pluriel, une forme fléchie), qu'un piège mérite d'être signalé ou, pour un mot touché en ${N()}, qu'un autre mot ${T()} conviendrait dans un autre sens ; sinon une chaîne vide.
- wiki et picto : de quoi trouver une image du mot. wiki : le titre exact de l'article de Wikipédia en anglais sur la chose, dans ce sens précis (« Railway track », « Medical prescription », « Dog walking »). picto : un ou deux mots anglais simples pour chercher un pictogramme (« cough », « walk the dog »). ${STAND_IN}`;
}

export const PICTURES_SCHEMA = {
  type: 'object',
  properties: {
    words: {
      type: 'array',
      items: {
        type: 'object',
        properties: { target: { type: 'string' }, wiki: { type: 'string' }, picto: { type: 'string' } },
        required: ['target', 'wiki', 'picto'],
        additionalProperties: false,
      },
    },
  },
  required: ['words'],
  additionalProperties: false,
} as const;

export function picturesPrompt(words: { target: string; native: string }[]): string {
  return `L'application veut illustrer des mots ${T()} que l'élève a déjà appris, par une photo ou un pictogramme. Voici ces mots, chacun avec le sens dans lequel il l'a appris (JSON) :

${JSON.stringify(words)}

Réponds avec words : une entrée par mot, dans le même ordre, avec target recopié tel quel, et de quoi trouver son image :
- wiki : le titre exact de l'article de Wikipédia en anglais sur la chose, dans ce sens précis (« Railway track », « Medical prescription », « Dog walking »).
- picto : un ou deux mots anglais simples pour chercher un pictogramme (« cough », « walk the dog »).
${STAND_IN}`;
}
